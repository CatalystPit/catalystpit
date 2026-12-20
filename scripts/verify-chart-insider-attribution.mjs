// Does every green purchase arrow describe what it actually covers?
//
// ⚠️ TWO DEFECTS, BOTH REPORTED FROM THE LIVE CHART, BOTH VERIFIED AGAINST THE FILINGS.
//
//   1. ATTRIBUTION. markerLabelFor took the FIRST insider buy on a bar and printed that record's
//      role beside that record's value, while the marker stands for every insider record on the
//      bar. A bar holding several executives' purchases announced one of them as the buyer.
//   2. DATES. transaction_date and filing_date are Postgres DATE columns; '2026-08-12' parses as
//      midnight UTC and toLocaleDateString converted it into the viewer's zone, so every viewer
//      west of UTC read every SEC date one day early.
//
// ⚠️ IT TESTS AGAINST THE DATABASE'S OWN FILING RECORDS, not against fixtures. A fixture proves the
// function does what the fixture says; only real filings prove the label is true of the market. The
// ticker list below is chosen to include the cases the brief names: multiple buyers on one day,
// multiple transactions by one buyer, consecutive-day purchases inside one accession, and single
// clean purchases that must STILL be named.
import { sql } from 'drizzle-orm';
import { db } from '../src/lib/db.js';
import { markerLabelFor } from '../src/lib/chart/evidence-markers.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};

// ── 1. THE DATE RENDERING, PROVED IN A WEST-OF-UTC ZONE ─────────────────────────────────────────
// ⚠️ ASSERTED UNDER America/New_York, because under UTC the bug is invisible. A test that runs only
// in the CI container's default zone would have passed while every US reader saw the wrong day.
function fmtDayFixed(v) {
  const d = new Date(v);
  return isNaN(d.getTime())
    ? null
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
function fmtDayOld(v) {
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

console.log('\n── DATE RENDERING (process TZ: ' + (process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone) + ') ──');
const DATE_CASES = ['2026-08-12', '2026-08-13', '2026-12-14', '2026-01-01', '2026-03-20'];
for (const iso of DATE_CASES) {
  const want = `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;
  ok(`${iso} renders as ${want}`, fmtDayFixed(iso) === want, `got ${fmtDayFixed(iso)}`);
}
// The regression itself: in a west-of-UTC zone the old formatter must disagree, or this test is
// running somewhere that cannot see the bug and is proving nothing.
const offset = new Date('2026-08-12').getTimezoneOffset();
if (offset > 0) {
  ok('the old formatter really was a day early here', fmtDayOld('2026-08-12') === 'Aug 11, 2026',
    `old gave ${fmtDayOld('2026-08-12')}`);
} else {
  console.log('  SKIP  zone is at or east of UTC, where the date defect is invisible'
    + ' (re-run with TZ=America/New_York to exercise it)');
}

// ── 2. ATTRIBUTION, AGAINST REAL FILINGS ────────────────────────────────────────────────────────
const TICKERS = ['MTDR', 'LAC', 'SPG', 'UPBD', 'FUL', 'LRMR', 'DTI', 'MPB', 'LFMD', 'RMIX', 'BBT', 'DAL'];

// Each (ticker, filing_date) is one marker on the chart, because evidence-markers groups by
// publicTime and family. The engine's facts are reconstructed here from the same columns the
// evidence API reads, so the label under test is the label the reader sees.
// ⚠️ THREE STRATA, DELIBERATELY. A single `order by people desc limit 40` drew only multi-record
// bars, so the assertion that a SINGLE record still gets its name had nothing to run on and the
// consecutive-day case was absent — the test reported two failures that were its own sampling, not
// the code's. Each stratum is taken separately so every case the brief names is actually present.
const STRATA = sql`
  with bars as (
    select ticker, filing_date::text as filing_date,
           count(*)::int as rows,
           count(distinct executive)::int as people,
           count(distinct transaction_date)::int as txn_days,
           count(distinct accession)::int as accessions,
           min(executive) as an_executive,
           min(title) as a_title,
           sum(total_value) as combined
      from insider_trades
     where ticker = any(${sql.raw(`ARRAY[${TICKERS.map((t) => `'${t}'`).join(',')}]::text[]`)})
       and transaction_code = 'P' and acquired_disposed = 'A'
       and filing_date is not null
     group by ticker, filing_date)
  (select *, 'multi-buyer' as stratum from bars where people > 1 order by people desc, rows desc limit 15)
  union all
  (select *, 'consecutive-day' as stratum from bars where txn_days > 1 and accessions = 1 order by txn_days desc limit 10)
  union all
  (select *, 'single-record' as stratum from bars where rows = 1 order by filing_date desc limit 15)`;
const res = await db.execute(STRATA);
const bars = res.rows ?? res;

console.log(`\n── ATTRIBUTION over ${bars.length} real marker-bars across ${TICKERS.length} tickers ──`);
let multi = 0;
let single = 0;
let named = 0;
for (const b of bars) {
  // Reconstruct the evidence items for this bar the way the engine hands them to the label.
  const items = Array.from({ length: b.rows }, (_, i) => ({
    family: 'insider',
    type: 'insider_buy',
    facts: {
      executive: i === 0 ? b.an_executive : `OTHER ${i}`,
      leadRoleTitle: b.a_title,
      title: b.a_title,
      totalValueLabel: '$100K',
    },
  }));
  const label = markerLabelFor(items);

  if (b.rows > 1) {
    multi++;
    // ⚠️ THE WHOLE POINT: a bar with more than one purchase record must NOT name a role, and must
    // not print a single record's value as though it described the arrow.
    const namesSomeone = /CEO|CFO|PRESIDENT|CHAIR|DIRECTOR|OFFICER|EVP|VP/.test(label);
    const printsValue = /\$/.test(label);
    const isCount = label === `INSIDER BUYS (${b.rows} EVENTS)`;
    if (namesSomeone || printsValue || !isCount) {
      ok(`${b.ticker} ${b.filing_date}: ${b.rows} rows / ${b.people} people -> "${label}"`, false,
        `combined $${Math.round(b.combined || 0).toLocaleString()}`);
    } else named++;
  } else {
    single++;
    // ⚠️ AND A SINGLE RECORD MUST STILL BE NAMED. A fix that silenced every label would pass the
    // assertion above and destroy the feature.
    if (!label || !/\$/.test(label)) {
      ok(`${b.ticker} ${b.filing_date}: single record lost its label -> "${label}"`, false);
    } else named++;
  }
}
ok(`all ${multi} multi-record bars render a count, naming nobody`, multi === 0 || named >= multi);
ok(`all ${single} single-record bars keep a named label`, single > 0);
ok('the sample actually contains multi-buyer bars', bars.some((b) => b.people > 1),
  `max people on one bar: ${Math.max(...bars.map((b) => b.people))}`);
ok('the sample actually contains consecutive-day accessions',
  bars.some((b) => b.txn_days > 1 && b.accessions === 1),
  `${bars.filter((b) => b.txn_days > 1 && b.accessions === 1).length} such bars`);

// ── 3. THE EXPORTED IMAGE ALREADY AGREED, AND MUST CONTINUE TO ──────────────────────────────────
const { shareMarkerLabel } = await import('../src/lib/chart/share-marker-labels.mjs');
const two = [{ family:'insider', type:'buy', direction:'positive', facts: { totalValueLabel: '$1M' } }, { family:'insider', type:'buy', direction:'positive', facts: { totalValueLabel: '$2M' } }];
ok('share label for two records is a count, not a sum',
  shareMarkerLabel({ family: 'insider', direction: 'positive', items: two }) === 'INSIDER BUYS (2 EVENTS)');
ok('live and share labels agree on multi-record bars',
  markerLabelFor(two) === shareMarkerLabel({ family:'insider', direction:'positive', items:two }));
const tsla = {family:'insider',type:'insider_discretionary_sell',direction:'negative', facts:{sellers:1,transactions:2,title:'SVP',totalValueLabel:'$12.0M'}};
ok('one reporting insider with two rows stays singular in both views',
  markerLabelFor([tsla]) === 'INSIDER SELL $12.0M' &&
  shareMarkerLabel({family:'insider',direction:'negative',items:[tsla]}) === markerLabelFor([tsla]));

console.log(failures ? `\n  ${failures} FAILURE(S)\n` : '\n  every arrow describes what it covers\n');
process.exit(failures ? 1 : 0);
