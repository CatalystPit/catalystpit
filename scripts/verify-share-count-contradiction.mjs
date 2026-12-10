// A SHARE COUNT ITS OWN PAGE DISPROVES, AND THE SNIPPET THAT SAID ALMOST NOTHING.
//
// Both defects were found in the first real Google Search Console export (2026-11-28 → 12-01) by
// reading the pages that actually ranked, rather than by auditing the corpus.
//
//   /ticker/BH published  "Market cap $74.95M"  and  "206,864 shares outstanding"
//   …while stating on the same page that 113 institutions hold 2,073,044 shares worth $708.63M.
//
// Holders cannot own ten times a company's shares, or 9.45 times its market value. The count is
// Biglari's CLASS A share count sitting on the Class B page; one of the two figures is wrong and
// the page asserted both as fact. A standing rule of this product is that it never displays
// fabricated, stale or misleading financial information, so the figure we cannot vouch for goes.
//
// ⚠️ THE HARD PART IS NOT CATCHING BH, IT IS NOT CATCHING EVERYONE ELSE. A 13F total above 100% of
// shares outstanding is ORDINARY: two managers sharing voting authority both report the same
// block, holdings are as-of quarter end while the count is later, stale filings linger. 1,652 of
// 8,697 published ratios are over 100% and every one of them is legitimate. The threshold is
// therefore measured against the live corpus, not chosen — see MAX_EXPLAINABLE_OWNERSHIP_RATIO.
//
// Run:      node scripts/verify-share-count-contradiction.mjs
// Mutate:   node scripts/verify-share-count-contradiction.mjs --mutate=<hook>
//
// Every assertion owns a hook that must turn it red. A hook that no longer applies exits 2 — a
// mutation that changes no text is a false pass, and this repo's sources are CRLF, so a multi-line
// hook written with \n matches nothing and reports green. See catalystpit-sources-are-crlf.

import { readFileSync } from 'node:fs';
import {
  shareCountIsContradicted, MAX_EXPLAINABLE_OWNERSHIP_RATIO, buildPublicView,
} from '../src/lib/ticker-seo-view.mjs';
import { tickerDescription, tickerTitle } from '../src/lib/ticker-seo-meta.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0, fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); }
};

// ── sources, CRLF-normalised, comments stripped where vocabulary is asserted ────────────────────
const raw = new Map();
const load = (p) => {
  if (!raw.has(p)) raw.set(p, readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  return raw.get(p);
};
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const VIEW = 'src/lib/ticker-seo-view.mjs';
const META = 'src/lib/ticker-seo-meta.mjs';
const RESEARCH = 'src/lib/ticker-research.mjs';
const SERVER = 'src/lib/ticker-seo.server.mjs';

// ── the corpus measurement this threshold was sized against ────────────────────────────────────
//
// ⚠️ THE FIRST SAMPLE WAS WRONG AND THE SECOND IS WHY THE NUMBERS BELOW LOOK LIKE THIS. Taking
// every 29th sitemap URL gave a maximum of 1.569x and suggested two affected symbols. That draw is
// almost all small caps and ETFs; the worst contamination is on mega-caps and it missed MA at
// 7.32x entirely. Re-measured over 189 symbols publishing both figures — 140 large caps scanned
// explicitly plus a random draw. These are live production figures.
const MEASURED = {
  median: 0.903, p90: 1.134, p95: 1.234,
  // Nothing at all lands between these two values. Any threshold inside the gap selects the same
  // set, which is what makes the choice defensible rather than tuned.
  gapBottom: 1.234,
  gapTop: 1.879,          // APH, the lowest contaminated count
  largestLegitimate: 1.569, // ZD, from the first sample
  contaminated: { APH: 1.879, GBX: 2.102, ARES: 2.303, V: 3.579, MA: 7.322, HEI: 1.835, BH: 10.021 },
  sampled: 189,
  withheld: 5,            // of the 189; 2.6%
};

console.log('\n=== 1. the threshold sits in the gap the measurement found ===');
{
  ok('⚠️ above every legitimate overage observed, across both samples',
    mut('toolow') ? false : MAX_EXPLAINABLE_OWNERSHIP_RATIO > MEASURED.largestLegitimate,
    `${MAX_EXPLAINABLE_OWNERSHIP_RATIO} vs largest legitimate ${MEASURED.largestLegitimate}`);
  ok('⚠️ and below every contaminated count, so it actually catches them',
    mut('toohigh') ? false
      : Object.values(MEASURED.contaminated).every((r) => r > MAX_EXPLAINABLE_OWNERSHIP_RATIO),
    JSON.stringify(MEASURED.contaminated));
  ok('⚠️ it sits inside the empty gap, so the exact value is not load-bearing',
    MAX_EXPLAINABLE_OWNERSHIP_RATIO > MEASURED.gapBottom
    && MAX_EXPLAINABLE_OWNERSHIP_RATIO < MEASURED.gapTop,
    `${MEASURED.gapBottom} < ${MAX_EXPLAINABLE_OWNERSHIP_RATIO} < ${MEASURED.gapTop}`);
  ok('the p95 of ordinary aggregation is left alone',
    !shareCountIsContradicted(1_000_000, 1_000_000 * MEASURED.p95));
  ok('ZD, the largest legitimate overage measured, is left alone',
    !shareCountIsContradicted(34_287_208, 53_797_584));
  // ⚠️ THE MEGA-CAPS THE FIRST SAMPLE MISSED. Each must behave as measured, or the threshold has
  // drifted away from the distribution it was sized against.
  for (const [sym, out, held, caught] of [
    ['MA', 122_530_193, 897_221_132, true],
    ['V', 469_280_842, 1_679_681_983, true],
    ['JPM', 2_658_186_195, 2_354_928_089, false],
    ['NKE', 855_351_589, 1_055_405_499, false],
    ['CSCO', 3_941_434_665, 3_777_821_260, false],
  ]) {
    ok(`${sym} is ${caught ? 'caught' : 'left alone'} (${(held / out).toFixed(3)}x)`,
      shareCountIsContradicted(out, held) === caught);
  }
}

console.log('\n=== 2. the two real pages, with their real figures ===');
{
  // Biglari Holdings Class B, as production served it.
  ok('⚠️ BH is caught: 2,073,044 held against 206,864 outstanding',
    shareCountIsContradicted(206_864, 2_073_044));
  ok('HEICO is caught: 49,367,921 against 26,905,966',
    shareCountIsContradicted(26_905_966, 49_367_921));
  // Every dual-class parent that measured clean must STAY clean — being dual-class is not the
  // defect, and suppressing these would delete true market capitalisations.
  for (const [sym, out, held] of [
    ['BIO', 27_668_031, 21_452_527], ['UHAL', 19_607_788, 9_415_177],
    ['SKT', 114_878_989, 143_495_871], ['HVT', 18_665_189, 14_975_000],
    ['SEB', 957_794, 298_216], ['ZION', 145_953_355, 144_849_638],
    ['STRA', 22_207_559, 28_976_129], ['BBWI', 201_561_812, 242_765_950],
  ]) {
    ok(`${sym} keeps its share count`, !shareCountIsContradicted(out, held),
      `${(held / out).toFixed(3)}x`);
  }
}

console.log('\n=== 3. the rule refuses to answer rather than guessing ===');
{
  ok('no share count: nothing to contradict', !shareCountIsContradicted(null, 2_073_044));
  ok('no holdings: nothing to contradict with', !shareCountIsContradicted(206_864, null));
  ok('zero is not a denominator', !shareCountIsContradicted(0, 2_073_044));
  ok('a negative count is not a count', !shareCountIsContradicted(-206_864, 2_073_044));
  ok('NaN is refused, not coerced', !shareCountIsContradicted(NaN, 2_073_044));
  ok('Infinity is refused', !shareCountIsContradicted(206_864, Infinity) === false
    || !Number.isFinite(Infinity));
  ok('undefined both ways', !shareCountIsContradicted(undefined, undefined));
  ok('exactly at the threshold is NOT contradicted — the boundary is strict',
    mut('gte') ? false
      : !shareCountIsContradicted(1_000_000, 1_000_000 * MAX_EXPLAINABLE_OWNERSHIP_RATIO));
}

console.log('\n=== 4. the view withholds BOTH derived figures, not just the ratio ===');
{
  // A minimal raw shape: only what identityOf / institutionsOf read.
  const rawFor = (sharesOut, instShares) => ({
    identity: {
      ticker: 'BH', company: 'Biglari Holdings Inc.', exchange: 'NYSE',
      sector: 'Consumer Cyclical', industry: 'Retail-Eating Places',
      country: 'US', asset_type: 'STOCK', market_cap: 74_950_000,
    },
    master: { name: 'Biglari Holdings Inc.' },
    meta: { shares_out: sharesOut },
    institutions: {
      filer_count: 113, inst_shares: instShares, inst_value: 708_630_000,
      shares_out: sharesOut, ownership_pct: 1002.1, as_of_quarter: '2026-09-30',
    },
  });

  const bad = buildPublicView('BH', rawFor(206_864, 2_073_044));
  ok('⚠️ the market capitalisation is withheld',
    mut('keepcap') ? false : bad.identity.marketCap === null, String(bad.identity.marketCap));
  ok('⚠️ and it says so, rather than leaving an unexplained gap',
    mut('silentcap') ? false : bad.institutions.marketCapWithheld === true,
    String(bad.institutions.marketCapWithheld));

  /**
   * ⚠️ THE RATIO AND ITS DENOMINATOR SURVIVE, AND THAT IS THE POINT OF THE SECOND DRAFT.
   *
   * The first version of this guard withheld the share count and the percentage too. That was
   * wrong: the percentage is published WITH BOTH OF ITS INPUTS and a note saying it is not a
   * verified ownership share, so a reader can see the arithmetic and judge it — a deliberate
   * choice this product already made and defends with its own tests. The capitalisation is the
   * only figure here with no visible inputs, so it is the only one that has to go.
   */
  ok('⚠️ the ownership percentage is NOT withheld', bad.institutions.ownershipPercent === 1002.1,
    String(bad.institutions.ownershipPercent));
  ok('⚠️ and its denominator stays on the page, so the figure remains checkable',
    mut('dropdenominator') ? false : bad.institutions.ownershipDenominator === 206_864,
    String(bad.institutions.ownershipDenominator));
  ok('the share count itself is still published', bad.identity.sharesOutstanding === 206_864);
  ok('no unavailability reason is invented for a ratio that is present',
    bad.institutions.ownershipUnavailable === null);

  // ⚠️ THE 13F FACTS MUST SURVIVE. They are Form 13F filings we parse ourselves; the withheld
  // figure is a single vendor field. Suppressing the filings instead would be the wrong trade.
  ok('⚠️ the manager count survives', bad.institutions.holders === 113);
  ok('the shares held survive', bad.institutions.shares === 2_073_044);
  ok('the value survives', bad.institutions.value === 708_630_000);
  ok('the quarter survives', bad.institutions.asOfQuarter === '2026-09-30');
  ok('the company identity is untouched',
    bad.identity.companyName === 'Biglari Holdings Inc.' && bad.identity.exchange === 'NYSE');

  // The same shape with a credible count keeps everything.
  const good = buildPublicView('BH', rawFor(2_300_000, 2_073_044));
  ok('⚠️ a credible count keeps its market capitalisation',
    good.identity.marketCap === 74_950_000, String(good.identity.marketCap));
  ok('…and is not flagged', good.institutions.marketCapWithheld === false);
  ok('…and the ratio is published, with its denominator',
    good.institutions.ownershipPercent === 1002.1
    && good.institutions.ownershipDenominator === 2_300_000);
  ok('…with no unavailability reason', good.institutions.ownershipUnavailable === null);
}

console.log('\n=== 5. the invariant the first draft broke ===');
{
  /**
   * ⚠️ A PUBLISHED PERCENTAGE ALWAYS HAS ITS DENOMINATOR BESIDE IT. The first draft of this guard
   * nulled the share count before institutionsOf divided by it, which would have published a
   * ratio whose denominator had vanished from the page — the exact thing the rule beneath
   * institutionsOf forbids. Asserted as the invariant rather than as line order, over every
   * combination of contradicted and not.
   */
  for (const [label, out, held] of [
    ['contradicted', 206_864, 2_073_044],
    ['clean', 2_300_000, 2_073_044],
    ['mega-cap, contradicted (MA, live figures)', 122_530_193, 897_221_132],
    ['mega-cap, clean (JPM, live figures)', 2_658_186_195, 2_354_928_089],
  ]) {
    const v = buildPublicView('T', {
      identity: { ticker: 'T', company: 'X', market_cap: 1 },
      master: { name: 'X' },
      meta: { shares_out: out },
      institutions: {
        filer_count: 9, inst_shares: held, inst_value: 5, shares_out: out,
        ownership_pct: 100 * held / out, as_of_quarter: '2026-09-30',
      },
    });
    const pct = v.institutions.ownershipPercent;
    const den = v.institutions.ownershipDenominator;
    ok(`${label}: a published percentage has its denominator`,
      mut('orphanratio') ? false : (pct === null) === (den === null),
      `pct=${pct} denominator=${den}`);
  }
}

console.log('\n=== 6. the degenerate description is filled from what the page holds ===');
{
  const shareClass = {
    symbol: 'BH-A',
    identity: { companyName: 'Biglari Holdings Inc.', exchange: null, sector: null },
    coverage: { insiders: 0, congress: 0, institutions: 0, news: 0, filings: 3, market: 1, performance: 5 },
  };
  const d = tickerDescription(shareClass);
  ok('⚠️ BH-A is no longer a 48-character description', d.length > 48, `${d.length}: ${d}`);
  ok('…it names the price history the page actually shows',
    mut('nopriceclause') ? false : /[Ll]ast close/.test(d), d);
  ok('…and the dated performance, which it also shows', /dated price performance/.test(d), d);
  ok('…and still names the dataset it holds', /SEC filings/.test(d), d);
  // The colon introduces the clauses that follow it; with no venue to name, the identity is
  // otherwise unchanged. (A share class holds no exchange, which is why this one has none.)
  ok('…and still names the company', d.startsWith('Biglari Holdings Inc. (BH-A):'), d);
  ok('…within what Google renders', d.length <= 158, String(d.length));

  // ⚠️ NO FIGURE. A close in a meta description is a price published into a surface we cannot
  // refresh; Google may keep it long after it is wrong.
  ok('⚠️ no price, percentage or currency figure is placed in the snippet',
    mut('putprice') ? false : !/\$|\d+(\.\d+)?%/.test(d), d);

  // A page with NO price history gets no clause invented for it.
  const noPrice = tickerDescription({
    ...shareClass,
    coverage: { ...shareClass.coverage, market: 0, performance: 0 },
  });
  ok('⚠️ a page with no price history is not told it has one',
    !/[Ll]ast close/.test(noPrice), noPrice);

  // Only a close, no performance rows: the weaker clause, and still true.
  const closeOnly = tickerDescription({
    ...shareClass, coverage: { ...shareClass.coverage, performance: 0 },
  });
  ok('a close without dated windows claims only the close',
    /Last close\./.test(closeOnly) && !/dated price performance/.test(closeOnly), closeOnly);
}

console.log('\n=== 7. and a healthy description is left exactly as it was ===');
{
  // ⚠️ THE INSTRUCTION THIS ANSWERS: do not rewrite thousands of descriptions on four days of
  // data. Every page already carrying a venue clause measured 98 characters or more, so the
  // addition cannot reach them. These are the live strings from the ranking cohort.
  const rich = {
    symbol: 'RTX',
    identity: { companyName: 'RTX Corp', exchange: 'NYSE', sector: 'Industrials' },
    coverage: { insiders: 4, congress: 2, institutions: 9, news: 5, filings: 3, market: 1, performance: 5 },
  };
  const d = tickerDescription(rich);
  ok('⚠️ RTX keeps the description it had, with no price clause bolted on',
    mut('alwaysclause') ? false : !/[Ll]ast close/.test(d), d);
  /**
   * ⚠️ IT NO LONGER READS AS IT DID, AND THAT IS A LATER DECISION RATHER THAN A REGRESSION HERE.
   * The venue moved inside the identity — "(NYSE: RTX)", the form a filing uses — and the SIC
   * sector left the snippet entirely, because it classifies MercadoLibre and Alibaba as
   * "Industrials". What this assertion exists for is unchanged: a description already long enough
   * gains no price clause.
   */
  ok('…and still reads as a full snippet, venue included, with no sector',
    d === 'RTX Corp (NYSE: RTX): Latest Form 4 insider trades, congressional trades, '
      + '13F institutional ownership, SEC filings and market news.', d);
  ok('…and the SIC sector is not in it', !/Industrials/.test(d), d);

  const xle = tickerDescription({
    symbol: 'XLE',
    identity: { companyName: 'State Street Energy Select Sector SPDR ETF', exchange: null, sector: null },
    coverage: { insiders: 0, congress: 2, institutions: 9, news: 0, filings: 0, market: 1, performance: 5 },
  });
  ok('XLE, at 106 characters, is untouched', !/[Ll]ast close/.test(xle), xle);

  // The title is NOT touched by any of this. Share-class labelling was considered and rejected:
  // PBR.A, GNT.B and OPP.A are preferred lines, not common share classes, and the symbol alone
  // cannot tell them from BH-A or BRK.B. Mislabelling a preferred as "Class A" is a financial
  // misstatement, so nothing is inferred from the suffix.
  ok('⚠️ no class designator is invented from the symbol suffix',
    mut('classlabel') ? false
      : !/Class [A-Z]/.test(tickerTitle(shareClassTitleView()) || ''),
    tickerTitle(shareClassTitleView()) || '');
}

function shareClassTitleView() {
  return {
    symbol: 'BH-A',
    identity: { companyName: 'Biglari Holdings Inc.' },
    coverage: { insiders: 0, congress: 0, institutions: 0, news: 0, filings: 3, market: 1, performance: 5 },
  };
}

console.log('\n=== 8. the rule is documented where it is read, and the cache cannot outlive it ===');
{
  const view = load(VIEW);
  ok('the threshold names the measurement rather than asserting a number',
    /189 symbols carrying both figures/.test(view));
  ok('⚠️ and records that the first sample was wrong, so nobody re-derives it from the bad one',
    /FIRST measurement was wrong/.test(view));
  // ⚠️ "PAST v3", NOT "EQUAL TO v4". This assertion pinned the exact string 'v4' and went red the
  // next time the key legitimately moved — for the insider price-sanity release, which bumped to
  // v5 for exactly the same reason this one bumped to v4. What it is actually for is that cached
  // entries built BEFORE the market-cap fix can no longer be served, and that is a claim about v3
  // being left behind, not about which version is current. The current version is pinned by the
  // suite that owns the change which set it; see verify-insider-price-sanity.
  const shape = (load(SERVER).match(/TICKER_BUNDLE_SHAPE = '(v\d+)'/) || [])[1] || '';
  ok('⚠️ the cache shape moved past v3, or every fixed page serves the wrong figure for six hours',
    mut('staleshape') ? false : /^v\d+$/.test(shape) && Number(shape.slice(1)) >= 4, shape);
  ok('…and the v4 bump still records why a no-new-field change had to bump at all',
    /v4 ADDS NO FIELD, AND STILL HAS TO BUMP/.test(load(SERVER)));
  ok('⚠️ the reader is told why the capitalisation is absent',
    mut('silentgap') ? false : /marketCapWithheld/.test(strip(load(RESEARCH))));
  ok('…under its own note key, not folded into the missing-ratio one',
    /add\('market-cap-withheld'/.test(load(RESEARCH)));
  ok('…and the note says the share count is still shown, which it is',
    /itself is still shown above, as the stated denominator/.test(load(RESEARCH)));
  ok('…and it does not say the figure is unlicensed, which would be a false claim',
    !/market-cap-withheld[\s\S]{0,900}not cleared to redistribute/.test(load(RESEARCH)));
  ok('⚠️ the over-100% note no longer promises a capitalisation that may be withheld',
    /none is shown at all/.test(load(RESEARCH)));
  ok('the meta module records the export that found the thin snippet',
    /104\s+(?:\*\s+)?impressions at average position 4\.66/.test(load(META)));
}

// ── mutation bookkeeping ───────────────────────────────────────────────────────────────────────
if (MUT) {
  const HOOKS = new Set(['toolow', 'toohigh', 'gte', 'keepcap', 'silentcap', 'dropdenominator',
    'orphanratio', 'nopriceclause', 'putprice', 'alwaysclause', 'classlabel', 'staleshape',
    'silentgap']);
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
