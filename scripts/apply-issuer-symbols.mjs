// BACKFILL 5b — APPLY THE SYMBOL CORRECTIONS THE PRODUCTION RESOLVER RESOLVES, AND ONLY THOSE.
//
//   node --import ./scripts/lib/node-resolve-hook.mjs --env-file=.env.local \
//     scripts/apply-issuer-symbols.mjs            # plan only (default)
//   …same, plus --apply                           # write
//
// ⚠️ THIS IS A SEPARATE FILE FROM backfill-issuer-symbols.mjs ON PURPOSE. That script's header argues
// that a write path behind a flag is "one typo away from a production write", and it is right. So the
// read-only report stays read-only, and the write lives here, where the file name says what it does.
// Both ask the SAME production resolver the SAME question, so they cannot disagree about a row.
//
// ── WHAT IT WRITES, AND WHAT IT REFUSES TO TOUCH ─────────────────────────────────────────────────
//
//   40 rows   the resolver resolves by CIK -> ticker rewritten, old value kept in ticker_as_filed
//  459 rows   the resolver refuses -> NOT TOUCHED. Ambiguous share classes (230 of them Zillow:
//             the filings say Class C, Zillow's Class C trades as Z and ZG is Class A), CIKs absent
//             from SEC's company_tickers.json, and securities we do not carry. A wrong symbol that
//             LOOKS right is worse than one that is visibly broken.
//
// ⚠️ IDEMPOTENT VIA ticker_as_filed. A row that already carries a preserved original has been
// corrected; it is skipped. Re-running cannot overwrite the original with the correction, which would
// turn the rollback into a re-application.
//
// ── ROLLBACK ─────────────────────────────────────────────────────────────────────────────────────
//
//   update insider_trades set ticker = ticker_as_filed, ticker_as_filed = null
//    where ticker_as_filed is not null;
//
// Nothing else is written: no other column, no other table, no delete. The nightly screener rebuild
// re-derives every aggregate from insider_trades, so a rollback is fully reflected at the next run.
import { neon } from '@neondatabase/serverless';
import { resolveIssuerSymbol } from '../src/lib/issuer-symbol-resolve.mjs';
import { cikTickerClasses } from '../src/lib/sec-daily-index.mjs';
import { makeUniverseLookup } from '../src/lib/form4-reconcile.mjs';

const APPLY = process.argv.includes('--apply');
const s = neon(process.env.DATABASE_URL);
const query = async (text, params = []) => s.query(text, params);
const n = (x) => Number(x).toLocaleString('en-US');
const L = (t = '') => console.log(t);

L(`\n  mode: ${APPLY ? '⚠️  APPLY — this writes to production' : 'PLAN ONLY (default; --apply to write)'}`);

// drizzle/0037 must be in place: without the column there is nowhere to preserve the original, and a
// correction that cannot be undone is not one this script is willing to make.
const [col] = await s`select 1 from pg_attribute
  where attrelid = 'insider_trades'::regclass and attname = 'ticker_as_filed' and not attisdropped`;
if (!col) { console.error('\n  insider_trades.ticker_as_filed does not exist — apply drizzle/0037 first.\n'); process.exit(2); }

const rows = await s.query(`
  select id, ticker, issuer_cik, security_title, accession, ticker_as_filed
    from insider_trades
   where superseded_by is null and ticker !~ '^[A-Z][A-Z0-9.-]{0,9}$'
   order by ticker, id`);
const already = rows.filter((r) => r.ticker_as_filed != null);
const todo = rows.filter((r) => r.ticker_as_filed == null);
L(`  ${n(rows.length)} rows hold a value that is not a symbol · ${n(already.length)} already corrected · ${n(todo.length)} to consider\n`);

const cikClasses = await cikTickerClasses();
const inUniverse = makeUniverseLookup(query);

const byTarget = new Map();   // target ticker -> [row ids]
const refused = new Map();    // reject code -> count
for (const r of todo) {
  const got = await resolveIssuerSymbol({
    rawSymbol: r.ticker, issuerCik: r.issuer_cik, securityTitle: r.security_title, cikClasses, inUniverse,
  });
  if (got?.ticker) {
    if (!byTarget.has(got.ticker)) byTarget.set(got.ticker, []);
    byTarget.get(got.ticker).push(r.id);
  } else {
    const k = got?.reject || 'no resolution';
    refused.set(k, (refused.get(k) || 0) + 1);
  }
}

const planned = [...byTarget.values()].reduce((a, b) => a + b.length, 0);
L('── WOULD REWRITE ──');
for (const [t, ids] of [...byTarget].sort((a, b) => b[1].length - a[1].length)) {
  L(`  ${String(ids.length).padStart(4)} rows  → ${t}`);
}
L(`\n── LEFT AS FILED (${n(todo.length - planned)} rows) ──`);
for (const [k, c] of [...refused].sort((a, b) => b[1] - a[1])) L(`  ${String(c).padStart(4)} rows  ${k}`);

if (!APPLY) {
  L(`\n  PLAN ONLY — nothing written. ${n(planned)} rows would be rewritten, ${n(todo.length - planned)} left alone.`);
  L('  Rollback for the apply run is in this file\'s header.\n');
  process.exit(0);
}

// ── THE WRITE ───────────────────────────────────────────────────────────────────────────────────
//
// ⚠️ ONE STATEMENT PER TARGET, AND THE PRESERVATION IS IN THE SAME STATEMENT AS THE REWRITE. Writing
// ticker_as_filed in a separate pass would leave a window in which a row is corrected with no record
// of what it was — and that window is exactly where an interrupted run would stop.
//
// ⚠️ AND THE `ticker_as_filed is null` PREDICATE IS LOAD-BEARING, not decoration: it makes the
// statement a no-op against a row some earlier run already corrected, whatever this run believes.
let written = 0;
for (const [target, ids] of byTarget) {
  const res = await s.query(
    `update insider_trades set ticker_as_filed = ticker, ticker = $1
      where id = any($2::bigint[]) and ticker_as_filed is null`, [target, ids]);
  written += ids.length;
  L(`  wrote ${String(ids.length).padStart(4)} rows → ${target}`);
}

const [after] = await s.query(
  `select count(*)::int corrected from insider_trades where ticker_as_filed is not null`);
const [remaining] = await s.query(
  `select count(*)::int c from insider_trades
    where superseded_by is null and ticker !~ '^[A-Z][A-Z0-9.-]{0,9}$'`);
L(`\n  rows carrying a preserved original: ${n(after.corrected)}`);
L(`  rows still holding a non-symbol:     ${n(remaining.c)}  (the refusals, untouched by design)`);
L('  rollback: update insider_trades set ticker = ticker_as_filed, ticker_as_filed = null');
L('            where ticker_as_filed is not null;\n');
