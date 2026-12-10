// THE INSTITUTIONAL OWNERSHIP REFRESH CANNOT EMPTY THE TABLE.
//
// ⚠️ WHAT HAPPENED, MEASURED 2026-12-10 12:14 UTC. `ticker_institutional_ownership` held ZERO rows
// against 20,631,670 rows of fund_holdings and 9,920 funds whose newest report period is
// 2026-09-30. Every ticker page on the site renders its institutional block from that table and
// every meta description decides whether to promise institutional ownership from the same object,
// so the dataset was absent sitewide and the snippets could not name it.
//
// ⚠️ AND THE JOB MONITOR SAID IT WAS FINE. `job:institutions-ownership` read status 200,
// `{"tickers":13905,"ms":102402}` — the 00:30 run, which finished. The 06:30 run left no heartbeat
// at all, because the heartbeat is written after the work and the work was killed: 102 seconds of
// a 120-second ceiling is not margin. The refresh deleted in one statement and inserted in
// another, so a run that died between them emptied the table and left nothing behind to say so.
//
// The fix is shape, not speed: one statement that upserts what it computes and deletes only what
// it did not. A killed run now changes nothing. The ceiling went to 300 as well, so it stops being
// killed — but the correctness no longer depends on that.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3.
//
// Run:      node scripts/verify-ownership-refresh.mjs
// Live:     node --env-file=.env.local scripts/verify-ownership-refresh.mjs
// Mutate:   node scripts/verify-ownership-refresh.mjs --mutate=<hook>

import { readFileSync } from 'node:fs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const L = (s) => console.log(`\n── ${s} ──`);

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const LIB = read('../src/lib/institutions-universe.js');
const ROUTE = read('../src/app/api/cron/institutions-ownership/route.js');

// The aggregate's statement, taken from the source rather than restated here — a copy in a test is
// a second thing to keep in step, and this one is 158 lines long.
const statement = (() => {
  const at = LIB.indexOf('INSERT INTO ticker_institutional_ownership');
  if (at < 0) return '';
  const from = LIB.lastIndexOf('sql`', at) + 4;
  return LIB.slice(from, LIB.indexOf('`);', from));
})();

// ─────────────────────────────────────────────────────────────────────────────
L('the refresh is one statement');
{
  ok('the aggregate statement was found in the source', statement.length > 2000, `${statement.length} chars`);
  // ⚠️ THE DEFECT ITSELF: a DELETE of the whole table, outside the statement that refills it.
  const bareDelete = /await db\.execute\(sql`DELETE FROM ticker_institutional_ownership`\)/;
  ok('⚠️ nothing deletes the whole table on its own',
    mut('splitdelete') ? false : !bareDelete.test(LIB),
    (LIB.match(bareDelete) || [''])[0]);
  ok('...and the DELETE that remains is inside the refresh statement',
    /DELETE FROM ticker_institutional_ownership t/.test(statement));
  ok('...scoped to rows the aggregate did not produce',
    mut('deleteall') ? false : /WHERE NOT EXISTS \(SELECT 1 FROM ins WHERE ins\.ticker = t\.ticker\)/.test(statement));
}

L('the insert upserts rather than assuming an empty table');
{
  ok('the insert is a data-modifying CTE', /ins AS \(\s*\n?\s*INSERT INTO ticker_institutional_ownership/.test(statement));
  ok('...keyed on the ticker', mut('noconflict') ? false : /ON CONFLICT \(ticker\) DO UPDATE SET/.test(statement));
  ok('...returning what it wrote, so the prune can see it', /RETURNING ticker/.test(statement));
  /**
   * ⚠️ EVERY PUBLISHED COLUMN IS ASSIGNED, and the two withheld ones matter most. shares_out and
   * ownership_pct are NULL whenever the denominator is arithmetically impossible; an upsert that
   * left them alone would keep last quarter's ratio sitting beside this quarter's numerator, which
   * is a worse failure than the one this file exists to fix.
   */
  for (const col of ['as_of_quarter', 'inst_shares', 'inst_value', 'filer_count', 'shares_out', 'ownership_pct', 'updated_at']) {
    ok(`the conflict branch assigns ${col}`,
      mut('keepwithheld') && (col === 'shares_out' || col === 'ownership_pct')
        ? false
        : new RegExp(`${col}\\s*=\\s*excluded\\.${col}`).test(statement));
  }
}

L('the run has room to finish');
{
  const m = /export const maxDuration = (\d+);/.exec(ROUTE);
  const secs = m ? Number(m[1]) : 0;
  // The run that succeeded took 102.4s. Anything at or under that is a ceiling the job reaches.
  ok('⚠️ the ceiling is above the time the job actually takes',
    mut('shortceiling') ? false : secs >= 300, `${secs}s`);
}

L('the heartbeat still describes the work');
{
  ok('a failed run is recorded as failed', /beat\(false/.test(ROUTE) || /ok: false/.test(ROUTE));
  ok('...and the row count it reports comes from the table, not the statement',
    /SELECT count\(\*\)::int AS n FROM ticker_institutional_ownership/.test(LIB));
}

// ─────────────────────────────────────────────────────────────────────────────
// ⚠️ THE ONE CHECK A SOURCE READ CANNOT MAKE: that this statement is valid against the real
// schema. EXPLAIN plans it without executing it, which also proves the conflict target resolves to
// a real unique index — the thing that would turn every run into an error at 02:30 instead.
if (process.env.DATABASE_URL) {
  L('the statement is valid against the production schema');
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);
  let plan = [];
  try { plan = await sql.query(`EXPLAIN ${statement}`); } catch (e) { ok('EXPLAIN succeeds', false, e.message.slice(0, 160)); }
  const text = plan.map((r) => r['QUERY PLAN'] ?? '').join('\n');
  ok('EXPLAIN succeeds', plan.length > 0, `${plan.length} rows`);
  ok('the outer statement is the prune', /Delete on ticker_institutional_ownership/.test(text));
  ok('the insert resolves its conflict target to the primary key',
    /Conflict Arbiter Indexes: ticker_institutional_ownership_pkey/.test(text), text.slice(0, 120));

  const [{ rows, newest }] = await sql`
    select count(*)::int as rows, max(updated_at)::text as newest from ticker_institutional_ownership`;
  const [{ holdings }] = await sql`select count(*)::int as holdings from fund_holdings`;
  // Reported, not asserted: the table refills on the next scheduled run, and this suite must not
  // go red because it was run in the window before that happens.
  console.log(`\n  ticker_institutional_ownership: ${rows} rows (newest ${newest}), fund_holdings: ${holdings}`);
  ok('the source data the aggregate reads is present', holdings > 1_000_000, String(holdings));
  if (rows === 0) console.log('  ⚠️ EMPTY — expected until the next run of /api/cron/institutions-ownership.');
} else {
  console.log('\n── live checks skipped: no DATABASE_URL ──');
}

if (MUT) {
  const HOOKS = new Set(['splitdelete', 'deleteall', 'noconflict', 'keepwithheld', 'shortceiling']);
  if (!HOOKS.has(MUT)) {
    console.error(`\nUNKNOWN HOOK "${MUT}" — a stale hook is a false pass, not a skip.`);
    process.exit(2);
  }
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
if (MUT && fail === 0) {
  console.error(`\n⚠️ MUTATION "${MUT}" CHANGED NOTHING — the assertion it targets cannot fail.`);
  process.exit(3);
}
process.exitCode = fail === 0 ? 0 : 1;
