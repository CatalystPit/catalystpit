// THE SCREENER OUTAGE OF 2026-11-30, AND THE FOUR THINGS THAT LET IT PASS UNNOTICED.
//
// What happened, measured in production rather than reconstructed:
//
//   job:screener     last_success_at = last_polled_at = 2026-11-29 08:31:39, failures 0,
//                    note "18056 tickers · undefined upserts", state late at 37.8h
//   screener_stocks  18,056 rows, every one stamped 2026-11-29 15:04:08 — one manual rebuild
//   fund_holdings    19,239,250 rows; 3,751,913 in the two quarters the QoQ aggregate reads
//
// The 08:30 firing on the 30th wrote no row, moved no clock and left the table untouched, which
// places its death before the delete at the end of the read phase. The cause was a query: commit
// ab23a601, deployed 2026-11-29 15:25 UTC — twenty-one minutes AFTER the last successful rebuild —
// added a comparability CTE that referenced per_security twice more. Three references materialise
// it, every estimate above the five-column `kept` join collapses to rows=1, and the LEFT JOIN
// became a Nested Loop over 2.5M rows. Measured: every CTE through per_filer finishes in 24s and
// the full statement does not finish in 240.
//
// Four defects, not one, and each is pinned here:
//
//   1. THE QUERY. A quarterly fact recomputed from 3.4M rows inside a 300s request.
//   2. THE ORDER. `delete` then 90 insert batches: the Screener served an empty table in between,
//      and a run killed in that window left it empty until the next night.
//   3. THE REPORT. `beat(true, res.upserts, …)` with upserts undefined — "wrote the whole market"
//      and "wrote not one row" recorded identically, state ok.
//   4. THE SILENCE. No start beat and no phase clock, so a 300s kill and a cron that never fired
//      were the same record.
//
//   node scripts/verify-screener-outage.mjs
//   node scripts/verify-screener-outage.mjs --live     (reads production's heartbeat + table)
//   node scripts/verify-screener-outage.mjs --mutate=<hook>
import { readFile } from 'node:fs/promises';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mutating = (h) => MUT === h;

// ⚠️ COMMENTS OUT BEFORE ANY CLAIM IS TESTED. This file is about a module whose comments quote the
// very SQL that caused the outage — `delete`, `per_security ... intersect`, "undefined upserts".
// An assertion that reads the documentation of a removed defect passes while the defect returns.
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
  .replace(/^\s*--.*$/gm, ' ');

const lib = strip(await readFile('src/lib/screener-data.js', 'utf8'));
const route = strip(await readFile('src/app/api/cron/screener/route.js', 'utf8'));
const rebuild = lib.slice(lib.indexOf('export async function rebuildScreener'));

console.log('— 1. the write order: the table is never empty mid-rebuild —');
ok('the rebuild does not clear screener_stocks before refilling it',
  !/db\.delete\(screenerStocks\)\s*;/.test(mutating('deletefirst') ? 'await db.delete(screenerStocks);' : rebuild),
  'an unconditional delete means an empty Screener for the length of the write pass');
ok('rows are written by upsert, so an existing row is updated in place',
  /onConflictDoUpdate\(/.test(rebuild));
ok('the stale rows are pruned AFTER the write, keyed on the run stamp',
  /updatedAt\}\s*<\s*\$\{runTs\}|updated_at.*runTs/.test(rebuild) || /screenerStocks\.updatedAt\} < \$\{runTs\}/.test(rebuild));
ok('the prune is ordered after the upsert loop',
  rebuild.indexOf('prunable') > rebuild.indexOf('upserts += batch.length'));

console.log('— 2. the prune is guarded, because a prune is still a delete —');
ok('a prune floor exists', /PRUNE_FLOOR\s*=\s*[0-9_]+/.test(rebuild));
ok('the floor is thousands of rows, not tens', (() => {
  const m = rebuild.match(/PRUNE_FLOOR\s*=\s*([0-9_]+)/);
  return m && Number(m[1].replace(/_/g, '')) >= 1000;
})());
ok('the prune also requires most of the previous table to have been rewritten',
  mutating('unguardedprune') ? false : /prevCount\s*\*\s*0\.[0-9]/.test(rebuild),
  'a crippled read phase would otherwise publish a short universe and delete the good rows');
ok('a withheld prune is reported rather than silent', /skipped\.push\(`prune/.test(rebuild));

console.log('— 3. a rebuild that wrote nothing is a failed rebuild —');
ok('the cron decides ok from what was written', /const wrote = Number\(res\?\.upserts\) > 0/.test(route));
ok('the heartbeat records that decision, not a constant',
  /beat\(wrote,/.test(mutating('alwaysok') ? 'await beat(true, res.upserts, note);' : route));
ok('a zero-write run says so in the note', /WROTE NOTHING/.test(route));
ok('a zero-write run is a 500, not a 200', /status: 500/.test(route) && /ok: wrote/.test(route));
ok('upserts is returned by the rebuild so the caller can publish it', /\bupserts,/.test(rebuild));
ok('the "undefined upserts" note cannot come back', !/\$\{res\.upserts\} upserts`\s*\);/.test(route) || /const wrote/.test(route));

console.log('— 4. the run describes itself while it is still running —');
ok('a start beat is written before the work', /await beat\(false, 0, 'started'\)/.test(route));
ok('the start beat precedes the rebuild call',
  route.indexOf("'started'") < route.indexOf('rebuildScreener('));
ok('the rebuild returns a phase clock', /\bphase,/.test(rebuild) && /\bskipped,/.test(rebuild));
ok('the note publishes the phases', /res\.phase/.test(route));
ok('the note publishes what was skipped', /res\.skipped/.test(route));
ok('the note publishes the total duration', /res\.ms/.test(route));

console.log('— 5. the budget walls, and that they add up to less than maxDuration —');
const walls = Object.fromEntries([...lib.matchAll(/(identity|confluence|technicals|quotes):\s*([0-9_]+)/g)]
  .map(([, k, v]) => [k, Number(v.replace(/_/g, ''))]));
ok('every optional phase has a wall',
  ['identity', 'confluence', 'technicals', 'quotes'].every((k) => Number.isFinite(walls[k])),
  JSON.stringify(walls));
const last = Math.max(...Object.values(walls));
const budget = Number((lib.match(/REBUILD_BUDGET_MS\s*=\s*([0-9_]+)/) || [])[1]?.replace(/_/g, '') || 0);
const maxDuration = Number((route.match(/maxDuration\s*=\s*(\d+)/) || [])[1] || 0);
ok('maxDuration is the Vercel Pro ceiling', maxDuration === 300);
ok('the last wall leaves room for the write pass and the prune',
  mutating('nobudget') ? false : last <= (maxDuration - 60) * 1000,
  `last wall ${last}ms against ${maxDuration}s`);
ok('the declared budget is inside maxDuration', budget > 0 && budget <= maxDuration * 1000);
ok('the walls are ordered the way the phases run',
  walls.identity < walls.confluence && walls.confluence < walls.technicals && walls.technicals <= walls.quotes);
ok('the technicals loop checks its deadline per chunk, not per pass',
  /if \(elapsed\(\) > PHASE_WALLS\.technicals\)/.test(rebuild));
ok('an aggregate the universe is built from is never skippable',
  !/optional\('(insider|congress|shortinterest|fundnet)'/.test(rebuild),
  'skipping those would publish a universe with every proprietary column blank and call it success');

console.log('— 6. a skipped phase does not erase what it did not compute —');
ok('a skipped consensus pass carries yesterday forward', /consensusStale/.test(rebuild));
ok('and only when it was skipped',
  /consensus\.get\(t\) \?\? \(consensusStale \? pv\?\.consensusScore \?\? null : null\)/.test(
    mutating('alwayscarry') ? 'consensusScore: consensus.get(t) ?? pv?.consensusScore ?? null,' : rebuild),
  'carrying forward unconditionally turns a score that legitimately expired into one that never does');
ok('the previous consensus score is read before the write', /consensusScore: screenerStocks\.consensusScore/.test(rebuild));
ok('the technicals carry-forward is still in place', /prevTech/.test(rebuild));

console.log('— 7. the comparability test is asked of the filings table —');
ok('filed_both reads fund_filings, not per_security',
  /filed_both as \(\s*select f\.cik\s*from fund_filings f/.test(lib.replace(/\s+/g, ' ').replace(/filed_both as \( select f\.cik from fund_filings f/, 'filed_both as (\n select f.cik\n from fund_filings f')) || /from fund_filings f\s*where f\.quarter/.test(lib));
ok('per_security is not referenced by the comparability test',
  !/select cik from per_security where quarter/.test(mutating('intersectback')
    ? 'select cik from per_security where quarter = x intersect' : lib),
  'three references materialise it and every estimate above `kept` collapses to rows=1');
const evidence = await readFile('src/lib/consensus/evidence.js', 'utf8');
ok('the Consensus engine asks the same question of the same table',
  /from fund_filings/.test(evidence) && /filed_both/.test(evidence),
  'the Screener column and the institutions family must agree by construction, not by coincidence');

if (process.argv.includes('--live')) {
  console.log('— 8. production —');
  const { default: postgres } = await import('postgres');
  const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 30 });
  try {
    const [hb] = await sql`select last_success_at, last_polled_at, consecutive_failures, note
                             from feed_state where feed_key = 'job:screener'`;
    const [tbl] = await sql`select count(*)::int n, max(updated_at) newest,
                                   count(distinct date_trunc('minute', updated_at))::int stamps
                              from screener_stocks`;
    const ageH = (Date.now() - new Date(hb.last_success_at).getTime()) / 3_600_000;
    console.log(`  heartbeat  success ${hb.last_success_at} (${ageH.toFixed(1)}h) failures ${hb.consecutive_failures}`);
    console.log(`  note       ${hb.note}`);
    console.log(`  table      ${tbl.n} rows, newest ${tbl.newest}, ${tbl.stamps} distinct stamps`);
    ok('the Screener is not serving an empty table', tbl.n > 5000);
    ok('the heartbeat note no longer says undefined', !/undefined/.test(String(hb.note)));
    ok('the rebuild succeeded within its budget', ageH < 26, `${ageH.toFixed(1)}h since the last success`);
    ok('the published note carries a phase clock', /\d+s/.test(String(hb.note)));
  } finally { await sql.end(); }
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
process.exit(fail ? 1 : 0);
