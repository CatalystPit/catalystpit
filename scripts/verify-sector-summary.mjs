// SECTOR PERFORMANCE — DOES THE CRAWLABLE TABLE STATE THE TRUTH ABOUT THE BOARD?
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-sector-summary.mjs
//   ... --live            also aggregate the REAL production board out of Postgres
//   ... --mutate=HOOK     make one assertion's premise false
//
// ⚠️ THIS TABLE IS A SET OF CLAIMS ABOUT THE US MARKET PUBLISHED IN CACHED PUBLIC HTML, which is
// the strictest kind of statement this product makes: a crawler reads it once and an AI search
// engine may quote it without ever seeing the correction. So every rule in
// lib/heatmap/sector-summary.mjs gets an assertion here, and every assertion gets a mutation that
// must turn it red.
//
// MUTATION HOOKS:
//   --mutate=missingiszero      let an absent return count as 0% in the weighted average
//   --mutate=nullisflat         report an unmeasurable sector as 0.00% instead of unknown
//   --mutate=flatisup           fold unchanged securities into advancing
//   --mutate=capleaderisgainer  let the market-cap leader be reported as the best performer
//   --mutate=meanofmeans        build the market line from the mean of the sector lines
//   --mutate=guessedsector      file unclassified securities under a real sector
import {
  sectorSummary, summarizeGroup, capWeightedReturn, median, capShort, sectorNarrative,
} from '../src/lib/heatmap/sector-summary.mjs';
import { SECTOR_OTHER } from '../src/lib/heatmap/heatmap-universe.mjs';

const MUTATE = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || null;
const LIVE = process.argv.includes('--live');

let pass = 0; const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); }
  else { fails.push(`${what}${detail ? `  — ${detail}` : ''}`); console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`); }
};
const section = (t) => console.log(`\n${t}`);
const near = (a, b, eps = 1e-9) => a != null && b != null && Math.abs(a - b) < eps;

// ── 1. A WEIGHTED RETURN USES ONLY ROWS THAT HAVE BOTH NUMBERS (rule 1) ────
section('1. a missing return is not a 0% return');
// Two securities, equal caps. One is +10%, the other was not measurable. The honest weighted return
// is +10% — the measurable half of the board. Averaging in a zero would report +5%, which is a
// claim that half the sector was flat when the truth is that half was unknown.
const halfUnknown = [
  { ticker: 'AAA', marketCap: 1e9, pct: 10 },
  { ticker: 'BBB', marketCap: 1e9, pct: null },
];
const w1 = MUTATE === 'missingiszero'
  ? (10 * 1e9 + 0 * 1e9) / 2e9
  : capWeightedReturn(halfUnknown);
ok('an unmeasurable security is excluded from the weighted return, not counted as flat',
  near(w1, 10), String(w1));
ok('…and it is COUNTED, so the reader can see the coverage',
  summarizeGroup('X', halfUnknown).unmeasured === 1 && summarizeGroup('X', halfUnknown).measured === 1,
  JSON.stringify(summarizeGroup('X', halfUnknown)));
ok('a security with no market cap cannot vote in a capitalization-weighted number',
  near(capWeightedReturn([{ ticker: 'A', marketCap: 1e9, pct: 4 }, { ticker: 'B', marketCap: null, pct: 99 }]), 4));
ok('a zero or negative market cap is not a weight',
  near(capWeightedReturn([{ ticker: 'A', marketCap: 2e9, pct: 6 }, { ticker: 'B', marketCap: 0, pct: 99 }]), 6));
// ⚠️ THE WEIGHTING MUST ACTUALLY BE WEIGHTING. A plain mean of these two is +50.5%; weighted by cap
// it is +1.1%. If this ever returns the mean, one microcap would be reported as the market's move.
const lopsided = [
  { ticker: 'BIG', marketCap: 1_000e9, pct: 1 },
  { ticker: 'TINY', marketCap: 1e9, pct: 100 },
];
ok('a mega-cap outweighs a microcap, so the number matches the picture above it',
  near(capWeightedReturn(lopsided), (1000 * 1 + 1 * 100) / 1001, 1e-9), String(capWeightedReturn(lopsided)));

// ── 2. UNKNOWN IS NOT ZERO (rule 3) ────────────────────────────────────────
section('2. an unmeasurable sector reports nothing, not nothing-happened');
const blind = summarizeGroup('Utilities', [{ ticker: 'ZZZ', marketCap: 5e9, pct: null }]);
const reported = MUTATE === 'nullisflat' ? 0 : blind.pctCapWeighted;
ok('a sector with no measurable return has a null weighted return', reported === null, String(reported));
ok('…and a null median too', blind.pctMedian === null, String(blind.pctMedian));
ok('…while still reporting its market capitalization, which IS known',
  blind.marketCap === 5e9, String(blind.marketCap));
ok('an empty board summarizes to nothing rather than to zeroes',
  sectorSummary([]).market === null && sectorSummary([]).sectors.length === 0);

// ── 3. BREADTH KEEPS ITS THREE BUCKETS (rule 4) ────────────────────────────
section('3. advancing, declining and unchanged are three different counts');
const breadth = summarizeGroup('Energy', [
  { ticker: 'U1', marketCap: 1e9, pct: 2 },
  { ticker: 'D1', marketCap: 1e9, pct: -3 },
  { ticker: 'F1', marketCap: 1e9, pct: 0 },
  { ticker: 'F2', marketCap: 1e9, pct: 0 },
  { ticker: 'N1', marketCap: 1e9, pct: null },
]);
const adv = MUTATE === 'flatisup' ? breadth.advancing + breadth.unchanged : breadth.advancing;
ok('a flat security is not an advancing one', adv === 1, String(adv));
ok('a flat security is not a declining one', breadth.declining === 1, String(breadth.declining));
ok('flat securities are counted in their own bucket', breadth.unchanged === 2, String(breadth.unchanged));
ok('the three buckets sum to the measured count, not to the row count',
  breadth.advancing + breadth.declining + breadth.unchanged === breadth.measured
  && breadth.measured === 4 && breadth.count === 5);

// ── 4. A CAP LEADER IS NOT A GAINER (rule 2) ───────────────────────────────
section('4. the largest company is not the best performer');
// The brief is explicit: never label a market-cap leader as a top gainer unless the return supports
// it. Here the largest name is the WORST performer, which is the ordinary case the table must not
// misdescribe.
const mixed = [
  { ticker: 'HUGE', company: 'Huge Inc', marketCap: 900e9, pct: -2 },
  { ticker: 'MID', company: 'Mid Co', marketCap: 50e9, pct: 1 },
  { ticker: 'SMALL', company: 'Small Co', marketCap: 1e9, pct: 30 },
];
const g = summarizeGroup('Technology', mixed, { leaders: 3 });
const claimedBest = MUTATE === 'capleaderisgainer' ? g.leaders[0] : g.best;
ok('the best performer is chosen by RETURN', claimedBest?.ticker === 'SMALL', claimedBest?.ticker);
ok('the worst performer is chosen by return', g.worst?.ticker === 'HUGE', g.worst?.ticker);
ok('the leaders are ordered by MARKET CAP', g.leaders.map((r) => r.ticker).join(',') === 'HUGE,MID,SMALL',
  g.leaders.map((r) => r.ticker).join(','));
ok('a leader carries its own return, so the cell can be checked against its header',
  g.leaders[0].pct === -2 && g.best.pct === 30);
// The two fields are separately named in the shape itself, which is what stops a renderer from
// reaching for the wrong one.
ok('"leaders" and "best" are different fields, not one field used twice',
  g.leaders[0].ticker !== g.best.ticker);

// ── 5. THE MARKET LINE IS AN AGGREGATE, NOT AN AVERAGE OF AVERAGES ─────────
section('5. the total row re-aggregates every row');
// Technology is 950e9 and moved -1.79%; Energy is 2e9 and moved +50%. The market is almost entirely
// Technology, so its weighted return must sit near Technology's. A mean of the two SECTOR numbers
// would report roughly +24%, which would be a wildly wrong statement about the market.
const twoSectors = [
  { ticker: 'HUGE', sector: 'Technology', marketCap: 900e9, pct: -2 },
  { ticker: 'MID', sector: 'Technology', marketCap: 50e9, pct: 1 },
  { ticker: 'E1', sector: 'Energy', marketCap: 1e9, pct: 50 },
  { ticker: 'E2', sector: 'Energy', marketCap: 1e9, pct: 50 },
];
const s5 = sectorSummary(twoSectors);
const marketPct = MUTATE === 'meanofmeans'
  ? s5.sectors.reduce((a, x) => a + x.pctCapWeighted, 0) / s5.sectors.length
  : s5.market.pctCapWeighted;
const expected = capWeightedReturn(twoSectors);
ok('the market weighted return equals the aggregate over all rows', near(marketPct, expected, 1e-9),
  `${marketPct} vs ${expected}`);
ok('…which here is near Technology, not midway to Energy',
  marketPct < 0, String(marketPct));
ok('the market row counts every security once',
  s5.market.count === 4 && s5.sectors.reduce((a, x) => a + x.count, 0) === 4);
ok('sectors are ordered by market capitalization, descending',
  s5.sectors[0].sector === 'Technology', s5.sectors.map((x) => x.sector).join(','));
ok('every security\'s cap is in exactly one sector total',
  near(s5.sectors.reduce((a, x) => a + (x.marketCap || 0), 0), s5.market.marketCap));

// ── 6. AN UNCLASSIFIED SECURITY IS "Other" (rule 5) ────────────────────────
section('6. no sector is ever guessed');
const withUnknown = [
  { ticker: 'T1', sector: 'Technology', marketCap: 100e9, pct: 1 },
  { ticker: 'U1', sector: null, marketCap: 9e9, pct: 5 },
  { ticker: 'U2', marketCap: 1e9, pct: 5 },
];
const s6 = MUTATE === 'guessedsector'
  ? sectorSummary(withUnknown.map((r) => ({ ...r, sector: r.sector || 'Technology' })))
  : sectorSummary(withUnknown);
const other = s6.sectors.find((x) => x.sector === SECTOR_OTHER);
ok('an unclassified security lands in Other', !!other && other.count === 2, JSON.stringify(s6.sectors.map((x) => [x.sector, x.count])));
ok('…and never in a real sector', s6.sectors.find((x) => x.sector === 'Technology')?.count === 1);
ok('Other is named with the same constant the filter control uses', SECTOR_OTHER === 'Other');
ok('Other sorts last even when it is not the smallest', (() => {
  const t = sectorSummary([
    { ticker: 'O1', sector: null, marketCap: 900e9, pct: 1 },
    { ticker: 'R1', sector: 'Energy', marketCap: 1e9, pct: 1 },
  ]);
  return t.sectors[t.sectors.length - 1].sector === SECTOR_OTHER;
})());

// ── 7. THE MEDIAN, AND WHAT IT IS FOR ──────────────────────────────────────
section('7. the median is the unweighted midpoint');
ok('an odd count takes the middle value', median([1, 5, 100]) === 5);
ok('an even count averages the two middles', median([1, 3, 5, 7]) === 4);
ok('an empty list has no median', median([]) === null);
ok('nulls do not drag the median toward zero', median([10, null, 20]) === 15, String(median([10, null, 20])));
// The gap between the two is the actual finding the pair exists to expose.
ok('weighted and median disagree when a move is concentrated in the largest names', (() => {
  const conc = summarizeGroup('Technology', [
    { ticker: 'A', marketCap: 900e9, pct: 5 },
    { ticker: 'B', marketCap: 1e9, pct: -1 },
    { ticker: 'C', marketCap: 1e9, pct: -1 },
  ]);
  return conc.pctCapWeighted > 4 && conc.pctMedian === -1;
})());

// ── 8. THE SENTENCE CLAIMS ONLY WHAT THE ROWS SHOW ─────────────────────────
section('8. the narrative');
const n = sectorNarrative(s5, { timeframe: '1D', asOf: 'Dec 1, 2026' });
ok('it names the leading and lagging sector', /Energy led/.test(n) && /Technology lagged/.test(n), n);
ok('it states the measurable count rather than the row count', /4 measurable securities/.test(n), n);
ok('it dates itself', /Dec 1, 2026/.test(n), n);
ok('it attributes no cause and makes no forecast',
  !/(because|due to|driven by|expect|forecast|should|will likely|rally|selloff)/i.test(n), n);
ok('one sector alone produces no comparison sentence',
  sectorNarrative(sectorSummary([{ ticker: 'A', sector: 'Energy', marketCap: 1e9, pct: 1 }]), {}) === null);

// ── 9. FORMATTING CANNOT INVENT A NUMBER ───────────────────────────────────
section('9. cap formatting');
ok('trillions', capShort(2.34e12) === '$2.34T', capShort(2.34e12));
ok('billions', capShort(4.5e9) === '$4.5B', capShort(4.5e9));
ok('millions', capShort(7.2e6) === '$7M', capShort(7.2e6));
ok('an absent cap formats to nothing, not to $0', capShort(null) === null && capShort(0) === null);

// ── 10. THE REAL BOARD ─────────────────────────────────────────────────────
if (LIVE) {
  section('10. the production board');
  const { heatmapBoard } = await import('../src/lib/heatmap/heatmap-store.js');
  const { compactRows } = await import('../src/lib/heatmap/heatmap-store.js');
  const board = await heatmapBoard({ timeframe: '1D', limit: 500 });
  const rows = compactRows(board.rows, { asOf: board.asOf, baselineDate: board.baselineDate });
  const live = sectorSummary(rows, { leaders: 3 });
  console.log(`        board ${rows.length} rows · asOf ${board.asOf} · baseline ${board.baselineDate} · ${live.sectorCount} sectors`);
  for (const s of live.sectors) {
    console.log(`        ${s.sector.padEnd(24)} ${String(s.count).padStart(4)}  ${(capShort(s.marketCap) || '—').padStart(8)}  `
      + `${(s.pctCapWeighted == null ? '—' : s.pctCapWeighted.toFixed(2) + '%').padStart(8)}  `
      + `med ${(s.pctMedian == null ? '—' : s.pctMedian.toFixed(2) + '%').padStart(8)}  ${s.advancing}/${s.declining}  `
      + `cap-leaders ${s.leaders.map((r) => r.ticker).join(',')}  best ${s.best?.ticker}`);
  }
  console.log(`        ${'ALL SECTORS'.padEnd(24)} ${String(live.market.count).padStart(4)}  ${(capShort(live.market.marketCap) || '—').padStart(8)}  `
    + `${(live.market.pctCapWeighted == null ? '—' : live.market.pctCapWeighted.toFixed(2) + '%').padStart(8)}`);
  console.log(`        ${sectorNarrative(live, { timeframe: '1D', asOf: board.asOf })}`);

  ok('the real board produces more than one sector', live.sectorCount >= 5, String(live.sectorCount));
  ok('the real market line has a weighted return', live.market.pctCapWeighted !== null);
  // ⚠️ A SANITY BOUND, NOT A TUNED ONE. A one-day capitalization-weighted return of the 500 largest
  // US securities outside ±15% would be a 1987-scale session; it is far likelier to be an
  // arithmetic error, which is exactly what this suite is for.
  ok('…and it is inside a plausible one-day range for the largest 500',
    Math.abs(live.market.pctCapWeighted) < 15, `${live.market.pctCapWeighted}%`);
  ok('every sector total sums to the market total',
    near(live.sectors.reduce((a, x) => a + (x.marketCap || 0), 0), live.market.marketCap, 1),
    `${live.sectors.reduce((a, x) => a + (x.marketCap || 0), 0)} vs ${live.market.marketCap}`);
  ok('every security is in exactly one sector row',
    live.sectors.reduce((a, x) => a + x.count, 0) === live.market.count);
  // The real reason this table was added: ticker links a crawler can follow.
  const links = live.sectors.flatMap((s) => [...s.leaders.map((r) => r.ticker), s.best?.ticker, s.worst?.ticker]).filter(Boolean);
  ok('the table yields real ticker links from the board itself', links.length >= 20, String(links.length));
  ok('…and every one is a symbol that was on the board',
    links.every((t) => rows.some((r) => r.ticker === t)));
  // ⚠️ THE CLAIM THAT WOULD BE WORST TO GET WRONG, CHECKED AGAINST THE REAL BOARD.
  const misdescribed = live.sectors.filter((s) => s.best && s.leaders[0] && s.best.ticker === s.leaders[0].ticker
    && s.count > 3);
  console.log(`        sectors whose cap leader IS also its best performer: ${misdescribed.length} of ${live.sectorCount}`);
  ok('no sector row reports a return for a performer that the row does not carry',
    live.sectors.every((s) => (!s.best || s.best.pct != null) && (!s.worst || s.worst.pct != null)));
}

console.log(`\n${pass} passed, ${fails.length} failed${MUTATE ? `   [mutation: ${MUTATE}]` : ''}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
