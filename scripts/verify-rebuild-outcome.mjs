// WHAT THE FIRST REBUILD AFTER THE DEPLOY ACTUALLY STORED.
//
//   node --env-file=.env.local scripts/verify-rebuild-outcome.mjs
//
// ── WHY THIS IS A SEPARATE CHECK ─────────────────────────────────────────────────────────────────
//
// ⚠️ THREE OF THIS RELEASE'S CORRECTIONS ARE INVISIBLE AT DEPLOY TIME. The code ships; the numbers
// arrive when the crons next run — the screener rebuild at 08:30 UTC and backfillTechnicals at 08:50.
// Until then production serves the previous run's values, and every green suite in the gate says
// nothing about them, because they all read either the working tree or yesterday's table.
//
// So this reads the STORED VALUES and nothing else. It is the only check entitled to say these three
// are fixed in production.
//
//   rel_vol              was 0 of 18,354 rows (2,438 the day before) because the deployed rebuild
//                        wrote it from the technicals pass alone — capped at maxCandleTickers and
//                        abandoned at PHASE_WALLS.technicals, with excluded.rel_vol and no fallback.
//                        It is now one aggregate over the licensed session via sessionVolume().
//   rsi14                the screener column and the chart drew different numbers (WMT 23.51 vs
//                        42.44, an 18.93-point disagreement). One authority now: rsiLatest().
//   insider aggregation  insider_value_withheld and insider_econ_duplicates are new columns; a null
//                        means "not yet measured", so they are only meaningful after a run.
//
// ⚠️ AND IT REFUSES TO PASS BEFORE THE RUN. A check that reads a table written by a job that has not
// happened is not a passing check — it is a check asking the wrong question. DEPLOYED_AT below is the
// gate: every assertion is skipped, loudly, until screener_stocks was written after it.
import { neon } from '@neondatabase/serverless';
import { rsiLatest } from '../src/lib/chart/chart-indicators.mjs';
import { LICENSED_CANDLE_SOURCES } from '../src/lib/licensing/providers.mjs';

// The production deployment of 868a829 (PR #13). A rebuild at or before this wrote the OLD code's
// values, whatever they look like.
const DEPLOYED_AT = '2026-12-20T12:21:14Z';

const sql = neon(process.env.DATABASE_URL);
let failures = 0, skipped = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const skip = (label, why) => { skipped++; console.log(`  --    ${label}  ${why}`); };
const n = (x) => Number(x).toLocaleString('en-US');

// ── HAS THE REBUILD RUN SINCE THE DEPLOY? ───────────────────────────────────────────────────────
const [stamp] = await sql`select max(updated_at) as newest, count(*)::int as rows from screener_stocks`;
const newest = stamp.newest ? new Date(stamp.newest) : null;
const ran = !!newest && newest > new Date(DEPLOYED_AT);
console.log(`\n  deployed            ${DEPLOYED_AT}`);
console.log(`  screener_stocks     ${n(stamp.rows)} rows, last written ${newest ? newest.toISOString() : 'never'}`);
console.log(`  rebuild since deploy ${ran ? 'YES' : 'NO — the figures below are the OLD code\'s'}\n`);

if (!ran) {
  skip('every stored-value assertion', 'the rebuild has not run since the deploy — NOT a pass');
  console.log(`\n  ${skipped} CHECK(S) COULD NOT RUN. Re-run after the 08:30 UTC rebuild.\n`);
  process.exit(2);   // ⚠️ NOT 0. "Not yet measurable" must not read as "verified".
}

// ── 1. RELATIVE VOLUME ──────────────────────────────────────────────────────────────────────────
console.log('1. relative volume is computed for the whole market, not a slice');
const [rv] = await sql`select count(*)::int total,
    count(volume)::int have_volume, count(rel_vol)::int have_rel,
    count(*) filter (where volume is not null and rel_vol is null)::int missing_rel
  from screener_stocks`;
console.log(`   volume ${n(rv.have_volume)} · rel_vol ${n(rv.have_rel)} of ${n(rv.total)} rows`);
// The guarantee is per-security, not market-wide: wherever this run published a volume and a complete
// 30-session baseline, the ratio is published too. A security inside a tolerated vendor gap publishes
// neither, by policy, so the floor is set against the rows that DO carry a volume.
ok('rel_vol is published wherever a current volume is', rv.have_rel > rv.have_volume * 0.9,
  `${n(rv.have_rel)} of ${n(rv.have_volume)} rows with a volume (${(100 * rv.have_rel / rv.have_volume).toFixed(1)}%)`);
ok('…and it is no longer a slice of the market', rv.have_rel > rv.total * 0.5,
  `${(100 * rv.have_rel / rv.total).toFixed(1)}% of all rows — it was 0.0% on 2026-12-20 and 13.3% the day before`);
// A ratio is volume over its own baseline; a stored value that does not satisfy that is not this one.
const [rvSane] = await sql`select count(*)::int bad from screener_stocks
  where rel_vol is not null and (rel_vol <= 0 or avg_vol is null or avg_vol <= 0
    or abs(rel_vol - volume / nullif(avg_vol, 0)) > 0.01)`;
ok('⚠️ every stored ratio equals this run\'s volume over this run\'s average', Number(rvSane.bad) === 0,
  `${n(rvSane.bad)} rows where it does not`);
// And the surface that reads it.
const [unusual] = await sql`select count(*)::int c from screener_stocks where rel_vol >= 2 and price >= 1`;
ok('…so Market Discovery\'s Unusual Volume panel has a board again', Number(unusual.c) > 0,
  `${n(unusual.c)} securities at 2x or more`);

// ── 2. RSI ──────────────────────────────────────────────────────────────────────────────────────
console.log('\n2. the screener RSI is the number the chart draws');
// ⚠️ RECOMPUTED FROM THE CANDLES WITH THE SHIPPED AUTHORITY, not re-derived here. A second
// implementation would be the defect this release removed.
const sample = await sql`select ticker, rsi14 from screener_stocks
  where rsi14 is not null and price >= 1 order by market_cap desc nulls last limit 12`;
let worst = { t: null, d: 0 };
for (const row of sample) {
  const bars = await sql`select close from (
      select date, close from ticker_daily_candles
       where ticker = ${row.ticker} and source = any(${LICENSED_CANDLE_SOURCES}) and close > 0
       order by date desc limit 400) s order by date asc`;
  const mine = rsiLatest(bars.map((b) => Number(b.close)), 14);
  if (mine == null) continue;
  const d = Math.abs(mine - Number(row.rsi14));
  if (d > worst.d) worst = { t: row.ticker, d, stored: Number(row.rsi14), computed: mine };
}
ok('⚠️ the stored RSI matches the chart authority across the largest names', worst.d <= 0.5,
  worst.t ? `worst disagreement ${worst.t} ${worst.d.toFixed(2)} points (stored ${worst.stored?.toFixed(2)} vs ${worst.computed?.toFixed(2)}); WMT was 18.93 before` : 'no comparable sample');

// ── 3. INSIDER AGGREGATION ──────────────────────────────────────────────────────────────────────
console.log('\n3. the insider net says what it left out');
const [ins] = await sql`select count(*)::int total,
    count(insider_net_90d)::int have_net,
    count(insider_value_withheld)::int have_withheld,
    count(insider_econ_duplicates)::int have_dups,
    coalesce(sum(insider_value_withheld), 0)::int sum_withheld,
    coalesce(sum(insider_econ_duplicates), 0)::int sum_dups
  from screener_stocks`;
console.log(`   net ${n(ins.have_net)} · withheld column ${n(ins.have_withheld)} · duplicates column ${n(ins.have_dups)}`);
ok('the coverage columns are written, not left null', Number(ins.have_withheld) > 0 && Number(ins.have_dups) > 0,
  `${n(ins.have_withheld)} / ${n(ins.have_dups)} rows populated`);
ok('…and they travel with the net', Number(ins.have_withheld) >= Number(ins.have_net) * 0.95,
  `${n(ins.have_withheld)} coverage rows vs ${n(ins.have_net)} nets`);
console.log(`   filings whose dollars were withheld: ${n(ins.sum_withheld)} · restatements of a counted transaction: ${n(ins.sum_dups)}`);
// ⚠️ NEITHER TOTAL MAY BE ZERO MARKET-WIDE. Both defects are measured and present in the data; a zero
// here means the gating silently stopped being applied, which is how the $9.9bn warrant exercise
// reached the public screener in the first place.
ok('⚠️ the gating is still being applied market-wide', Number(ins.sum_withheld) > 0,
  `${n(ins.sum_withheld)} withheld figures`);

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  relative volume, RSI and insider coverage are verified in the stored values\n');
process.exit(failures ? 1 : 0);
