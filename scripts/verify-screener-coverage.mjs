// SCREENER COVERAGE: every filter the UI offers must be backed by a column that actually holds data.
//
// A filter whose column is entirely null does not fail — it silently matches nothing, which looks
// identical to "no stocks meet your criteria". Found this way on 2026-09-15: inst_own_pct was
// declared in the schema, offered in screener-filters as "Inst Own %", and null for all 17,643 rows,
// while ticker_institutional_ownership held the number for 14,232 tickers and was rebuilt nightly.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-screener-coverage.mjs
//
// The hook is required: this suite IMPORTS the filter registry rather than pattern-matching it, and
// that module resolves extensionless paths the way Next does.

import { readFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const section = (s) => console.log('\n' + s);
const n = (x) => Number(x).toLocaleString('en-US');
// The fiscal growth SQL columns have an explicit underscore before the interval;
// generic camelCase conversion alone would silently skip those two offered filters.
const columnAliases = { salesGrowth3y: 'sales_growth_3y', salesGrowth5y: 'sales_growth_5y', epsGrowth3y:'eps_growth_3y', epsGrowth5y:'eps_growth_5y' };
const snake = (s) => columnAliases[s] ?? s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()).replace(/(\d+)/g, '$1');

// Filters offered in the UI that are KNOWN to have no source wired yet. Each is a real gap, tracked
// rather than silently tolerated: anything that appears here must be a deliberate, recorded decision,
// and anything NEW failing this test is a filter that has just gone dead.
const KNOWN_UNSOURCED = new Set([
  'forward_pe',        // no forward-estimate provider in V1
  'peg',               // needs forward_pe
  'insider_own_pct',   // no insider-ownership source in V1
  // ⚠️ p_cash AND perf_5y WERE REMOVED FROM THIS LIST BECAUSE THEY STOPPED BEING TRUE. Section 3
  // exists to catch exactly that and did: p_cash now has 4,122 rows (the SEC ingest populates cash)
  // and perf_5y 2,934 (stored candles accumulated past five years). Both are offered. A "known gap"
  // list is only useful while every entry is still a gap.
  //
  // The entries below are the ones the SEC pipeline genuinely cannot fill; each is also switched off
  // in screener-filters.js, where the per-filter reason is written out.
  'eps_growth_this_yr',// forward-looking; no estimate source
  'float_shares',      // free float is not an SEC-published fact, and is not shares outstanding
  'short_float',       // divides by float, so null wherever float is
]);
// ⚠️ BACKED BY A WRITER THIS RELEASE SHIPS, AND STILL EMPTY IN PRODUCTION UNTIL IT DEPLOYS.
//
// An entry here is neither a tolerated gap (KNOWN_UNSOURCED) nor a dead filter. It is a column whose
// writer is PROVEN IN THIS TREE by a behavioural suite, and whose production rows arrive at the first
// rebuild after the deploy — which a pre-merge gate reading production cannot see however long it
// waits. The distinction matters because the two states need opposite responses: a dead filter is a
// defect to fix, and this is a defect already fixed, waiting on a cron.
//
//   rel_vol   measured on production 2026-12-20: 0 of 18,354 rows. It was 2,438 the day before.
//
//     ROOT CAUSE, AND IT IS NOT "THE CRON WAS LATE". The deployed rebuild writes rel_vol from the
//     TECHNICALS pass alone — `tk?.relVol`, with no fallback, and `excluded.rel_vol` rather than a
//     coalesce in the upsert — and that pass is capped at maxCandleTickers and abandoned at
//     PHASE_WALLS.technicals. So the column has only ever held whatever slice of the market the pass
//     reached before its clock ran out: 2,438 rows one night, zero the next, with no error anywhere.
//     Market Discovery's Unusual Volume panel and home-discovery's `where rel_vol >= 2` read this
//     column, so the panel empties with it — and the old assertion, "at least some data", passed
//     happily at 13% coverage.
//
//     THE FIX IS IN THIS RELEASE. rel_vol is computed for every security with a bar on the latest
//     completed session, inside licensedEod()'s single aggregate, by the shared sessionVolume()
//     authority: no chunk cap, no time wall, same number for every consumer.
//
//     PROVEN BEHAVIOURALLY, AND DELIBERATELY NOT HERE. verify-rebuild-write-path runs the REAL
//     rebuild against a disposable Postgres and asserts rel_vol is written for a current security,
//     cleared for a stale one, and restored when its bars come back. This suite reads production, so
//     it can only ever report what last night's run managed; the assertions below therefore check
//     that the proof still exists and still runs, so an entry here cannot come to point at coverage
//     that has quietly gone.
//
//     WHEN IT CLEARS. The first 08:30 UTC rebuild after the deploy populates the column, section 2
//     passes on the data itself, and this entry then describes nothing and comes out.
const PENDING_REBUILD = new Map([
  ['rel_vol', { proof: 'verify-rebuild-write-path.mjs' }],
  // Temporary until first authorized archive/rebuild; remove immediately on
  // production verification. Each field is exercised by the actual write path.
  ...['ev_ebitda','roic','eps_growth_3y','eps_growth_5y'].map(c=>[c,{proof:'verify-rebuild-write-path.mjs'}]),
]);

// Legitimately sparse because the underlying EVENT is rare, not because the wiring is broken.
const LEGITIMATELY_SPARSE = new Set([
  'congress_net_90d', 'congress_buy_90d', 'consensus_score', 'float_shares', 'short_float',
  'days_to_cover', 'eps_growth_5y', 'sales_growth_5y', 'eps_growth_this_yr', 'roic',
  'breaking_today', 'news_category', 'candlestick', 'pattern', 'ipo_date', 'dividend_yield',
  'payout_ratio', 'perf_3y', 'company', 'beta',
]);

section('1. the filter registry parses');
// ⚠️ THE REGISTRY IS IMPORTED, NOT PATTERN-MATCHED. This read the source with
// /^\s{2}(\w+):\s+r\(/ and treated EVERY range filter as offered — but what the UI offers is
// `available === true`, which the module decides at the bottom of the file in lists the regex never
// saw. The two agreed by luck while one provider filled everything; when the SEC pipeline replaced
// it and nine filters were correctly switched OFF, this suite went on calling them dead and offered.
// An approximation of the contract is not the contract.
// ⚠️ A FETCHER THAT RETURNS NULL FOR A FIELD MUST NOT OVERWRITE IT. fetchDetail hardcodes
// `assetType: null, country: null, ipoDate: null` — the SEC and Tiingo sources carry none of the
// three — and the meta upsert wrote those nulls straight over the stored labels. The nightly cron
// therefore consumed the classification a few thousand rows a night while reporting success: Stock
// 4,545 -> 756, FUND 246 -> 4. Each of these three must be coalesced, exactly as `name` already was.
{
  const sd = await readFile(new URL('../src/lib/screener-data.js', import.meta.url), 'utf8');
  for (const f of ['asset_type', 'country', 'ipo_date', 'name']) {
    ok(`⚠️ the meta upsert preserves ${f} when the fetcher cannot supply it`,
      sd.includes(`coalesce(excluded.${f}, screener_meta.${f})`),
      `excluded.${f} is written unconditionally — a null fetch erases the stored value`);
  }
}

const { FILTERS } = await import('../src/lib/screener-filters.js');
const offered = Object.entries(FILTERS).filter(([, f]) => f.available && f.col).map(([k]) => k);
const hidden = Object.entries(FILTERS).filter(([, f]) => !f.available && f.col).map(([k]) => k);
console.log(`  filters offered as functional: ${offered.length} · deliberately hidden: ${hidden.length}`);
ok('the registry was read', offered.length > 20, offered.length + ' offered');
const keys = offered;

if (!process.env.DATABASE_URL) { console.log('\n(live sections skipped — no DATABASE_URL)'); }
else {
  const sql = neon(process.env.DATABASE_URL);
  const cols = new Set((await sql.query(
    `select column_name from information_schema.columns where table_name='screener_stocks'`))
    .map((r) => r.column_name));
  const [tot] = await sql.query('select count(*)::int c from screener_stocks');

  section('2. no filter is backed by an entirely empty column');
  const backed = keys.map(snake).filter((c) => cols.has(c));
  const annualCols=['p_fcf','fcf_fiscal_year_end','sales_growth_3y','sales_growth_5y','revenue_fiscal_year_end'];
  ok('all five released fiscal-metric storage columns exist',annualCols.every(c=>cols.has(c)));
  ok('all three released fiscal filters are actually checked', ['p_fcf','sales_growth_3y','sales_growth_5y'].every(c=>backed.includes(c)));
  const fiscalIntegrity = annualCols.every(c=>cols.has(c)) ? [
    "count(*) filter (where p_fcf is not null and (p_fcf<=0 or p_fcf>='Infinity'::double precision or fcf_fiscal_year_end is null or fcf_fiscal_year_end>current_date))::int bad_pfcf",
    "count(*) filter (where (sales_growth_3y is not null or sales_growth_5y is not null) and (revenue_fiscal_year_end is null or revenue_fiscal_year_end>current_date or sales_growth_3y < -100 or sales_growth_5y < -100 or sales_growth_3y >= 'Infinity'::double precision or sales_growth_5y >= 'Infinity'::double precision))::int bad_fiscal_growth"
  ] : [];
  const sel = [...backed.map((c) => `count(*) filter (where "${c}" is not null)::int "${c}"`), ...fiscalIntegrity].join(', ');
  const [r] = await sql.query(`select ${sel} from screener_stocks`);
  if (fiscalIntegrity.length) ok('released annual metrics have valid values and fiscal dates',r.bad_pfcf===0&&r.bad_fiscal_growth===0,JSON.stringify({pfcf:r.bad_pfcf,growth:r.bad_fiscal_growth}));
  const dead = [];
  for (const c of backed) {
    if (KNOWN_UNSOURCED.has(c)) continue;
    if (r[c] === 0 && PENDING_REBUILD.has(c)) continue;   // see PENDING_REBUILD — writer proven, data pending
    if (r[c] === 0) dead.push(c);
  }
  for (const c of dead) console.log('    DEAD: ' + c + ' is offered as a filter and is null for every row');
  ok('every offered filter has at least some data', dead.length === 0, dead.join(', '));

  // ⚠️ AND THE PENDING ENTRIES OWE THEIR PROOF, EVERY RUN. An entry that silently loses the suite
  // behind it becomes an exemption with nothing holding it up, which is exactly the shape of defect
  // KNOWN_UNSOURCED's own comment was written against. Both halves are checked: the proof asserts
  // the column, and the gate still runs the proof.
  const release = await readFile(new URL('./verify-release.mjs', import.meta.url), 'utf8');
  for (const [c, p] of PENDING_REBUILD) {
    const have = r[c] ?? 0;
    console.log(`    PENDING: ${c} — ${n(have)} rows in production; the writer ships in this release`
      + (have > 0 ? ' and HAS NOW LANDED — remove this entry' : ''));
    const proof = await readFile(new URL('./' + p.proof, import.meta.url), 'utf8');
    ok(`⚠️ ${c} is still asserted by ${p.proof}`, proof.includes(c), 'the behavioural proof no longer names it');
    ok(`⚠️ …and that suite still runs in the gate`, release.includes(p.proof),
      'verify-release no longer schedules it');
  }

  section('3. the tracked gaps are still hidden, and still empty');
  // Queried DIRECTLY, not via the offered-filter list. Once these were hidden they left `backed`,
  // which silently made this section report zero — the guard has to outlive the hiding.
  const tracked = [...KNOWN_UNSOURCED].filter((c) => cols.has(c));
  const tsel = tracked.map((c) => `count(*) filter (where "${c}" is not null)::int "${c}"`).join(', ');
  const [tr] = await sql.query(`select ${tsel} from screener_stocks`);
  for (const c of tracked) console.log('    ' + c.padEnd(18) + n(tr[c]) + ' rows populated');
  ok('none has been quietly wired without being un-hidden', tracked.every((c) => tr[c] === 0),
    tracked.filter((c) => tr[c] > 0).join(', ') + ' now has data — re-offer it or drop it from the list');
  // And none of them may be offered to a user while still empty.
  const offeredButEmpty = tracked.filter((c) => backed.includes(c));
  ok('none of them is offered as a filter', offeredButEmpty.length === 0, offeredButEmpty.join(', '));

  section('4. institutional ownership reaches the screener');
  const [io] = await sql.query(`select count(*) filter (where inst_own_pct is not null)::int have,
      count(*) filter (where inst_own_pct > 100)::int impossible,
      count(*) filter (where inst_own_pct < 0)::int negative,
      max(inst_own_pct) hi from screener_stocks`);
  const [roll] = await sql.query('select count(*)::int c from ticker_institutional_ownership');
  console.log('  rollup rows ' + n(roll.c) + '  ->  screener rows populated ' + n(io.have)
    + ' (' + (100 * io.have / tot.c).toFixed(1) + '%)');
  ok('it is populated at all', io.have > 0, 'the filter matches nothing');
  ok('a meaningful share of the rollup reaches the screener', io.have > roll.c * 0.5,
    n(io.have) + ' of ' + n(roll.c));
  // Institutions cannot hold more than the shares outstanding. Anything above 100% is a wrong
  // denominator, and 570 such rows existed in the rollup when this was wired.
  ok('no impossible ownership percentage is published', io.impossible === 0, n(io.impossible) + ' over 100%');
  ok('none is negative', io.negative === 0);
  ok('the maximum is plausible', io.hi <= 100, 'max ' + io.hi);

  section('5. headline columns are populated');
  // ⚠️ fund_net_qoq's FLOOR DROPPED FROM 50% TO 15%, AND THE COLUMN GOT BETTER, NOT WORSE.
  //
  // It used to be populated for 13,995 of 18,056 rows — 78% — because a filer that had not yet
  // submitted its 13F for the current quarter was scored as having sold its entire position. Every
  // ticker got a number, and the number was wrong: the column's range was -6,194..+8, and exactly
  // one row in the market scored >= 2.
  //
  // It is now computed only across managers who reported BOTH quarters, and is NULL where no such
  // manager covers the ticker — 3,401 rows, 18.8%. A null is "nobody comparable has reported yet",
  // which is the truth while a quarter fills. The floor exists to catch the column disappearing
  // entirely, so it is set below the trough of that cycle rather than at the old fictional level;
  // coverage climbs as 13F filings arrive and should sit far above this for most of each quarter.
  for (const [c, floor] of [['price', 50], ['volume', 70], ['rsi14', 30], ['sma200', 30],
    ['fund_net_qoq', 15], ['perf_1y', 30], ['perf_6m', 30]]) {
    const [x] = await sql.query(`select count(*) filter (where ${c} is not null)::int v from screener_stocks`);
    const pct = 100 * x.v / tot.c;
    ok(`${c} above ${floor}% (${pct.toFixed(1)}%)`, pct > floor, n(x.v) + ' of ' + n(tot.c));
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
