// DOES THE QUERY THAT SHIPS ACTUALLY PARSE AND RUN? READ ONLY.
//
// ⚠️ THIS SUITE EXISTS BECAUSE THE ANSWER WAS NO, AND NOTHING SAID SO. The rebuild's copy of the
// staleness query ended its f4 CTE with `group by i.ticker)` and opened `own as (` with no comma
// between them: `syntax error at or near "own"`. The nightly rebuild would have failed on its first
// statement. Three separate scripts ran a hand-written reconstruction of the same query against a real
// database and all three passed, because a reconstruction is a different query. The benchmark even
// ordered the CTEs differently, which is exactly why its copy was valid.
//
// So this suite asserts two things a reconstruction cannot:
//
//   1. the text the rebuild sends is syntactically valid, by handing it to the real planner; and
//   2. the rebuild, the monitor, the audit and the benchmark all obtain it from ONE builder, so there
//      is no second copy left to diverge.
//
// EXPLAIN is used rather than execution for the parse check: it plans the statement — which is where
// a missing comma is caught — without touching a row.
import { neon } from '@neondatabase/serverless';
import { readFileSync } from 'node:fs';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { lastCompletedSession } from '../src/lib/market/market-session.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';
import { buildStaleCandlesQuery, staleRowToSignals, candleArchiveCoverage, candleCoverageNote } from '../src/lib/market/stale-candles.mjs';
import { classifyStaleness } from '../src/lib/market/volume-staleness.mjs';

const s = neon(process.env.DATABASE_URL);
let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};

// ── 1. Every caller uses the builder, and nobody keeps a copy ────────────────────────────────────
const CALLERS = [
  'src/lib/screener-data.js',
  'scripts/monitor-stale-securities.mjs',
  'scripts/audit-stale-candles.mjs',
  'scripts/benchmark-pr12-workload.mjs',
];
for (const f of CALLERS) {
  const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  ok(`${f} obtains the query from the builder`, src.includes('buildStaleCandlesQuery'));
  // ⚠️ THE TELL-TALE OF A SECOND COPY. Any caller that still writes the CTE list itself can drift
  // from the shipped text again, which is the entire failure this file is here to prevent.
  ok(`…and does not keep its own copy of the CTEs`,
    !/last_bar as \(\s*\n?\s*select/.test(src) && !src.includes('cik_now as ('),
    'a hand-written CTE list was found');
}

// ── 2. The shipped text parses ───────────────────────────────────────────────────────────────────
const counted = (await s.query(`
  select date::text as date, count(*)::int as n from ticker_daily_candles
   where source = any(${SRC}) and date <= '${lastCompletedSession()}'::date group by date order by date desc limit 30`))
  .map((r) => ({ date: r.date, n: Number(r.n) }));
const [latest] = pickSessionDates(counted, 1);
ok('a completed session is selected by quorum', !!latest, String(latest));

// The rebuild's own candidate derivation: every ticker with a candle, minus every ticker the snapshot
// priced. Reproduced here from the same two sets so the text under test is the text that ships.
const allT = (await s.query('select distinct ticker from ticker_daily_candles')).map((r) => r.ticker);
const priced = new Set((await s.query(`
  select ticker from ticker_daily_candles where source = any(${SRC}) and date = '${latest}'::date`))
  .map((r) => r.ticker));
const coverage = candleArchiveCoverage(allT, priced);
const { candidates } = coverage;
// The old <25% candidate assertion measured completion of the production append, not the
// work per lookup. Keep that exact alarm visible and failing in the production monitor.
// The scoped query now reads the newest licensed row using an indexed LIMIT 1 per symbol.
console.log(candleCoverageNote(coverage, latest));
ok('the snapshot has licensed bars and a nonempty archive', priced.size > 0 && coverage.total > 0);
// A completely priced universe has no production candidates. Still exercise the real SQL
// with a priced symbol so an empty candidate set cannot conceal a parser error.
const shipped = buildStaleCandlesQuery({ sessionDate: latest, candidates: candidates.length ? candidates : [...priced].slice(0, 1) });

// ⚠️ A BACKTICK IN A SQL COMMENT TERMINATES THE JAVASCRIPT TEMPLATE LITERAL THAT HOLDS IT. This
// codebase has been broken by that seven times now, twice while writing this very file, and the
// symptom is never the comment: the build fails somewhere else entirely, or — worse — the string
// silently ends early and `node --check` still reports the file as valid JavaScript. One assertion
// closes it for good, because the builder's output is the whole SQL text.
ok('the builder emits no backtick, which would have ended its own template literal',
  !shipped.includes('`'), shipped.includes('`') ? `at index ${shipped.indexOf('`')}` : '');
let planned = null;
try {
  planned = await s.query(`explain ${shipped}`);
  ok('⚠️ the EXACT text the rebuild sends is valid SQL', true, `${planned.length} plan rows`);
} catch (e) {
  ok('⚠️ the EXACT text the rebuild sends is valid SQL', false, String(e.message).slice(0, 160));
}
// And the unbounded form, which a standalone caller may still ask for.
try {
  await s.query(`explain ${buildStaleCandlesQuery({ sessionDate: latest, candidates: null })}`);
  ok('…and so is the unbounded form', true);
} catch (e) {
  ok('…and so is the unbounded form', false, String(e.message).slice(0, 160));
}

// ⚠️ MUTATION: PROVE THE PARSE CHECK CAN FAIL. A check that cannot go red is not a check — and the
// bug it exists for was a single missing comma BETWEEN TWO CTEs, so that is the mutation to make.
//
// ⚠️ AND THE FIRST ATTEMPT AT THIS MUTATION WAS ITSELF WRONG. It removed the newline after the LAST
// CTE, which needs no comma at all — the main SELECT follows it directly — so the "broken" variant
// planned successfully and the assertion reported that the check could not catch anything. The
// mutation has to land on a comma that is actually load-bearing.
const COMMA_BETWEEN_CTES = 'group by e.ticker),';   // ends f8k, before f4
ok('the mutation target exists in the shipped text', shipped.includes(COMMA_BETWEEN_CTES));
try {
  await s.query(`explain ${shipped.replace(COMMA_BETWEEN_CTES, 'group by e.ticker)')}`);
  ok('the parse check would catch a missing comma', false, 'a broken variant planned successfully');
} catch (e) {
  ok('the parse check would catch a missing comma', true, String(e.message).slice(0, 60));
}

// ── 3. The builder refuses what it cannot bind ───────────────────────────────────────────────────
const refuses = (label, args) => {
  try { buildStaleCandlesQuery(args); ok(label, false, 'it was accepted'); }
  catch { ok(label, true); }
};
refuses('a non-date session is refused', { sessionDate: '2026-13-99x', candidates: ['A'] });
refuses('an injected session is refused', { sessionDate: "2026-12-18'; drop table x; --", candidates: ['A'] });
refuses('an injected ticker is refused', { sessionDate: latest, candidates: ["A'; drop table x; --"] });
refuses('a non-string ticker is refused', { sessionDate: latest, candidates: [42] });
refuses('an empty candidate list is refused', { sessionDate: latest, candidates: [] });

// ── 4. It executes, and its rows classify ────────────────────────────────────────────────────────
const t0 = performance.now();
const rows = await s.query(shipped);
const ms = Math.round(performance.now() - t0);
ok('⚠️ the production SELECT executes against the live database', Array.isArray(rows), `${rows.length} rows in ${ms} ms`);
const candidateSet = new Set(candidates);
ok('every returned stale ticker is a distinct member of the complete candidate set',
  rows.every(r => candidateSet.has(r.ticker)) && new Set(rows.map(r => r.ticker)).size === rows.length,
  `${rows.length} classified of ${candidates.length} candidates`);
// Verify the actual indexed query against MAX(date) on a bounded mixed sample in ONE SQL
// statement/snapshot. Current symbols, stale symbols and a duplicate exercise the boundary.
const sample = [...candidates.slice(0, 64), ...[...priced].slice(0, 16)];
const scoped = buildStaleCandlesQuery({ sessionDate: latest, candidates: [...sample, sample[0]] });
// The builder above validates every symbol before interpolation here.
const sampleList = `ARRAY[${sample.map(t => `'${t}'`).join(',')}]::text[]`;
const comparison = await s.query(`with actual as (${scoped}), expected as (
  select c.ticker, max(c.date)::text as last_bar from ticker_daily_candles c
   where c.ticker = any(${sampleList}) and c.source = any(${SRC})
   group by c.ticker having max(c.date) < '${latest}'::date
), delta as (
  (select ticker,last_bar from actual except all select ticker,last_bar from expected)
  union all
  (select ticker,last_bar from expected except all select ticker,last_bar from actual)
) select count(*)::int as n from delta`);
ok('indexed latest-bar lookup exactly matches MAX(date), including a duplicate and current bars',
  Number(comparison[0].n) === 0, `${sample.length} sampled symbols, ${comparison[0].n} differences`);
ok('…and every row carries a usable gap', rows.every((r) => Number.isInteger(Number(r.gap_sessions))));
ok('…and every row is behind the session it was measured against',
  rows.every((r) => r.last_bar < latest));

const classed = rows.map((r) => ({
  ticker: r.ticker, row: r,
  staleness: classifyStaleness({ hasCurrentBar: false, baselineComplete: true, ...staleRowToSignals(r) }),
}));
const byClass = classed.reduce((m, r) => m.set(r.staleness, (m.get(r.staleness) || 0) + 1), new Map());
console.log(`\n  classification of the live rows:`);
for (const [k, n] of [...byClass].sort((a, b) => b[1] - a[1])) console.log(`    ${String(n).padStart(4)}  ${k}`);

// ── 5. Item 3.01 alone must NOT be a delisting ───────────────────────────────────────────────────
// ⚠️ THE CORRECTION THIS REVISION IS FOR. "Notice of Delisting or Failure to Satisfy a Continued
// Listing Rule or Transfer of Listing" is three events in one code, and a deficiency a company is
// still curing reads exactly like a completed removal.
const only301 = rows.filter((r) => r.item301_at && !r.form25_at && !r.item201_at);
ok('item 3.01 on its own never produces a delisting',
  only301.every((r) => r.delist_signal !== true),
  `${only301.length} securities have 3.01 and nothing else`
  + (only301.length ? ` — e.g. ${only301.slice(0, 5).map((r) => r.ticker).join(' ')}` : ''));
// ⚠️ AND THE DEFICIENCY FLAG IS NOT "A 3.01 EXISTS" — it is "a 3.01 landed around the time the bars
// stopped". The first version of this assertion accepted `last_bar > item301_at` as an alternative,
// which is satisfied by a deficiency filed ten months earlier and so asserted almost nothing. The flag
// tracks the same two-sided window the verdicts use, and nothing more.
const WIN = 20;
const dist = (a, b) => Math.abs((new Date(a) - new Date(b)) / 86400000);
const misreported = rows.filter((r) => r.item301_at
  && r.listing_deficiency !== (dist(r.last_bar, r.item301_at) <= WIN));
ok('…and the deficiency flag tracks the window, not the mere existence of a 3.01',
  misreported.length === 0,
  misreported.slice(0, 4).map((r) => `${r.ticker} 3.01@${r.item301_at} bar@${r.last_bar} (${dist(r.last_bar, r.item301_at)}d) flag=${r.listing_deficiency}`).join(' | '));

// 2.01 must be corroborated by the SAME issuer, near the SAME date.
const by201 = rows.filter((r) => r.delist_kind === 'acquisition');
ok('every acquisition verdict has corroboration within the window',
  by201.every((r) => {
    const d = (a, b) => Math.abs((new Date(a) - new Date(b)) / 86400000);
    return (r.item301_at && r.cik_301 === r.cik_201 && d(r.item301_at, r.item201_at) <= 30)
      || (r.item501_at && d(r.item501_at, r.item201_at) <= 30)
      || (r.form25_at && r.cik_25 === r.cik_201 && d(r.form25_at, r.item201_at) <= 30);
  }), `${by201.length} acquisition verdicts`);
// ── 5b. EVERY FILING BELONGS TO THE ISSUER BEHIND THE TICKER TODAY ──────────────────────────────
// ⚠️ THE CHECK USED TO BE PER-BRANCH, AND ONE BRANCH DID NOT HAVE IT: item 5.01 could corroborate a
// 2.01 while belonging to a different issuer. It is now an inner join in each item CTE, so this holds
// for EVERY item in the row, not only the one the verdict happened to use.
for (const [label, col] of [['Form 25', 'cik_25'], ['item 3.01', 'cik_301'], ['item 2.01', 'cik_201']]) {
  const present = rows.filter((r) => r[col] != null);
  ok(`every ${label} in the result is filed by the ticker's current CIK`,
    present.every((r) => r[col] === r.cik_now), `${present.length} rows carry one`);
}
// ⚠️ AND A MISSING IDENTIFIER MUST YIELD NO EVIDENCE AT ALL, rather than passing as a match.
ok('no removal verdict exists without a current CIK to tie it to',
  rows.filter((r) => r.delist_signal === true).every((r) => r.cik_now != null));

// ── 5c. REPEATED FILINGS OF ONE ITEM CODE ───────────────────────────────────────────────────────
// ⚠️ EZRA FILED ITEM 2.01 FOUR TIMES. `order by filed_at` took the first — 2026-09-16, 69 days from
// its last bar — and the twenty-day window then correctly rejected it, losing the real event to an
// older unrelated filing of the same code. The selection is now the filing NEAREST the last bar.
const repeats = await s.query(`
  select e.ticker, count(*)::int n, min(e.filed_at)::date::text first, max(e.filed_at)::date::text last
    from eightk_filings e
   where ',' || e.items || ',' like '%,2.01,%'
     and e.ticker = any(ARRAY[${rows.map((r) => `'${r.ticker}'`).join(',') || `''`}]::text[])
   group by e.ticker having count(*) > 1`);
ok('the result set contains securities with repeated filings of one item', repeats.length > 0,
  repeats.map((r) => `${r.ticker}x${r.n}`).join(' '));
for (const rep of repeats) {
  const row = rows.find((r) => r.ticker === rep.ticker);
  const dist = (a, b) => Math.abs((new Date(a) - new Date(b)) / 86400000);
  // The chosen filing must be no further from the last bar than the earliest one was.
  ok(`${rep.ticker}: the 2.01 chosen is the one nearest its last bar, not the earliest`,
    dist(row.item201_at, row.last_bar) <= dist(rep.first, row.last_bar),
    `chose ${row.item201_at} (${dist(row.item201_at, row.last_bar)}d) over ${rep.first} (${dist(rep.first, row.last_bar)}d), last bar ${row.last_bar}`);
}

// ── 5d. REASSIGNED TICKERS ──────────────────────────────────────────────────────────────────────
// ⚠️ A TICKER REASSIGNED TO A NEW ISSUER INHERITS THE OLD ISSUER'S FILING HISTORY, and that history
// says nothing about the new security. Three tickers in the table carry filings from two CIKs.
const multiCik = await s.query(`
  select ticker, count(distinct cik)::int ciks, string_agg(distinct cik, ' ') list
    from eightk_filings group by ticker having count(distinct cik) > 1`);
ok('tickers with filings from more than one CIK exist to test against', multiCik.length > 0,
  multiCik.map((r) => `${r.ticker}(${r.ciks})`).join(' '));
for (const m of multiCik) {
  const row = rows.find((r) => r.ticker === m.ticker);
  if (!row) { console.log(`  ....  ${m.ticker} has a current bar — not in the stale set`); continue; }
  const others = m.list.split(' ').filter((c) => c !== row.cik_now);
  ok(`${m.ticker}: no evidence is taken from the ${others.length} CIK(s) that are not current`,
    [row.cik_25, row.cik_301, row.cik_201].filter(Boolean).every((c) => !others.includes(c)),
    `current ${row.cik_now}, also filed under ${others.join(' ')}`);
}

// ── 6. The successor rule cannot fire on a security that traded today ────────────────────────────
const changed = classed.filter((r) => r.staleness === 'symbol_changed');
ok('every symbol-change verdict names its successor',
  changed.every((r) => typeof r.row.successors === 'string' && r.row.successors.length > 0),
  changed.length ? `${changed.length}: ${changed.slice(0, 6).map((r) => `${r.ticker}->${r.row.successors}`).join(' ')}` : 'none');
ok('…and no successor is a share class of the ticker it replaces',
  changed.every((r) => r.row.successors.split(' ').every((x) =>
    !x.startsWith(r.ticker) && !r.ticker.startsWith(x)
    && !(x.length >= 4 && r.ticker.length >= 4 && x.slice(0, 4) === r.ticker.slice(0, 4)))));
// A same-CIK filing under another ticker can legitimately occur while both securities
// still trade (share classes, warrants, or multiple listings). The old probe counted
// these raw coincidences, not actual verdicts, and could fail even when the shipped
// query correctly excluded every current security. Use them as adversarial inputs
// instead; run the exact shipped builder, including its current-bar exclusion.
const crossTickerCurrent = await s.query(`
  with cur as (select distinct ticker from ticker_daily_candles
                where source = any(${SRC}) and date = '${latest}'::date),
  cik_now as (select distinct on (e.ticker) e.ticker, e.cik from eightk_filings e
               join cur on cur.ticker = e.ticker order by e.ticker, e.filed_at desc)
  select distinct cn.ticker from cik_now cn
   join eightk_filings e2 on e2.cik = cn.cik and e2.ticker <> cn.ticker
   where e2.filed_at::date > '${latest}'::date order by cn.ticker limit 64`);
const currentProbe = [...new Set([...crossTickerCurrent.map(r => r.ticker), ...[...priced].slice(0, 16)])];
ok('current-bar negative control has a nonempty sample', currentProbe.length > 0,
  `${currentProbe.length} current symbols; ${crossTickerCurrent.length} cross-ticker filing candidates`);
const currentActual = buildStaleCandlesQuery({ sessionDate: latest, candidates: currentProbe });
const falsePositives = await s.query(`
  with actual as (${currentActual})
  select distinct a.ticker from actual a
   join ticker_daily_candles c on c.ticker = a.ticker
   where c.source = any(${SRC}) and c.date = '${latest}'::date`);
ok('…and the shipped rule matches nothing in the current-bar probe',
  falsePositives.length === 0, `${falsePositives.length} actual false positives: ${falsePositives.map(r => r.ticker).join(' ')}`);

console.log(failures ? `\n  ${failures} FAILURE(S)\n` : `\n  the shipped query parses, executes and classifies\n`);
process.exit(failures ? 1 : 0);
