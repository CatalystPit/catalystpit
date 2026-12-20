// SECTOR PERFORMANCE, AGGREGATED FROM THE BOARD THE PAGE ALREADY HAS.
//
// ⚠️ WHY THIS EXISTS. /heatmap is titled "US Market Performance by Sector" and served ZERO words of
// sector performance to a crawler. The board carries sector, market cap and return for 500
// securities and none of it reached the HTML.
//
// ⚠️ AND NOT FOR THE REASON EVERYONE ASSUMED, INCLUDING THIS FILE'S FIRST DRAFT AND THE COMPONENT'S
// OWN NAME. HeatmapCanvas is NOT a canvas — measured in a real browser against production, the page
// contains zero <canvas> elements. It is a DOM treemap, and the board contributes nothing crawlable
// for two separate reasons, each sufficient on its own:
//
//   1. THE LAYOUT WAITS ON A WIDTH ONLY A BROWSER HAS. Tile geometry is computed from a width
//      reported by a ResizeObserver, which does not exist during a server render — so `tiles` is
//      empty and the served markup contains no tiles at all, not even unpositioned ones.
//   2. A TILE IS A <button onClick>, NOT AN <a href>. Even after hydration, when all ~500 tiles do
//      exist in the DOM, the board holds zero links for a crawler to follow.
//
// The distinction matters because it changes the fix. If it really were a canvas the only option
// would be to add text; because it is deferred DOM, the tempting option is to turn 500 buttons into
// 500 anchors — which is precisely the "hundreds of ticker links for search engines" this work is
// not allowed to add. So the board stays an interactive control, and this module turns the SAME
// rows into a table that earns its links: the largest and the extreme names in each sector.
//
// ⚠️ IT ADDS NO DATA AND FETCHES NOTHING. Every number here is derived from rows the page already
// rendered. There is no second query, no second source and therefore no way for the table and the
// board to disagree — which is the whole reason it is an aggregate of the payload rather than its
// own SQL.
//
// ── THE FIVE RULES THIS ARITHMETIC KEEPS ───────────────────────────────────
//
// 1. A WEIGHTED RETURN USES ONLY ROWS THAT HAVE BOTH A CAP AND A RETURN. A row missing either is
//    excluded from the number and COUNTED in `unmeasured`. Treating an absent return as 0% would be
//    interpreting missing data as neutral evidence, which is the one thing this codebase never does.
//
// 2. A MARKET-CAP LEADER IS NEVER CALLED A GAINER. `leaders` is ordered by market capitalization and
//    `best`/`worst` by return; they are different fields with different labels because they answer
//    different questions. The largest company in a sector is routinely not its best performer, and a
//    table that blurred the two would be making a false claim about every one of them.
//
// 3. A SECTOR WITH NOTHING MEASURABLE RETURNS null, NOT 0. "We could not measure this" and "this did
//    not move" are different findings and the renderer prints them differently.
//
// 4. UNCHANGED IS ITS OWN BUCKET. Folding pct === 0 into advancing or declining would overstate
//    whichever one it was folded into, and breadth is the number a reader checks this table for.
//
// 5. AN UNCLASSIFIED SECTOR IS "Other", NEVER A GUESS. Same bucket, same name and same last-place
//    ordering the filter control already uses — one definition of "Other" on the page, not two.

import { SECTOR_OTHER } from './heatmap-universe.mjs';

const fin = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** The median of a numeric list. Even counts average the two middles. */
export function median(values) {
  const xs = (values || []).map(fin).filter((v) => v !== null).sort((a, b) => a - b);
  if (!xs.length) return null;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

/**
 * A capitalization-weighted return: sum(cap * pct) / sum(cap).
 *
 * ⚠️ THIS IS THE AGGREGATE THAT MATCHES THE PICTURE ABOVE IT. The board sizes every tile by market
 * cap, so a reader's impression of "how did Technology do" is already cap-weighted by the geometry.
 * An equal-weighted mean beside that treemap would disagree with the image for no stated reason —
 * one microcap at +600% would move it further than Apple. The median is reported alongside, because
 * the two together say something neither says alone: a wide gap between them IS the finding that
 * the sector's move is concentrated in its largest names.
 */
export function capWeightedReturn(rows) {
  let num = 0;
  let den = 0;
  for (const r of rows || []) {
    const cap = fin(r?.marketCap);
    const pct = fin(r?.pct);
    if (cap === null || pct === null || cap <= 0) continue;   // rule 1
    num += cap * pct;
    den += cap;
  }
  return den > 0 ? num / den : null;
}

const bucket = (r) => (r?.sector ? r.sector : SECTOR_OTHER);   // rule 5

/** One sector's row. Exported so the verifier can exercise it directly. */
export function summarizeGroup(sector, rows, { leaders = 3 } = {}) {
  const measured = rows.filter((r) => fin(r?.pct) !== null);
  const capped = rows.filter((r) => (fin(r?.marketCap) ?? 0) > 0);
  const byReturn = [...measured].sort((a, b) => fin(b.pct) - fin(a.pct)
    || String(a.ticker).localeCompare(String(b.ticker)));
  // ⚠️ BY CAP, AND SAID SO IN THE FIELD NAME. See rule 2.
  const byCap = [...capped].sort((a, b) => fin(b.marketCap) - fin(a.marketCap)
    || String(a.ticker).localeCompare(String(b.ticker)));
  const pick = (r) => (r ? { ticker: r.ticker, company: r.company ?? null, pct: fin(r.pct), marketCap: fin(r.marketCap) } : null);

  return {
    sector,
    count: rows.length,
    measured: measured.length,
    unmeasured: rows.length - measured.length,
    marketCap: capped.length ? capped.reduce((s, r) => s + fin(r.marketCap), 0) : null,
    capCovered: capped.length,
    pctCapWeighted: capWeightedReturn(rows),
    pctEqualWeighted: measured.length ? measured.reduce((sum, r) => sum + fin(r.pct), 0) / measured.length : null,
    pctMedian: median(measured.map((r) => r.pct)),          // rule 3 — null when nothing measured
    advancing: measured.filter((r) => fin(r.pct) > 0).length,
    declining: measured.filter((r) => fin(r.pct) < 0).length,
    unchanged: measured.filter((r) => fin(r.pct) === 0).length,   // rule 4
    leaders: byCap.slice(0, Math.max(0, leaders)).map(pick),
    best: byReturn.length ? pick(byReturn[0]) : null,
    worst: byReturn.length ? pick(byReturn[byReturn.length - 1]) : null,
  };
}

/**
 * Group the board by sector and aggregate each one.
 *
 * Ordered by total market capitalization, descending, with "Other" last — the same grammar as the
 * board itself, where the biggest share of the market occupies the most space. `Other` goes last
 * because it is a residual rather than a sector, exactly as sectorOptions() already places it.
 *
 * @returns {{sectors: Array, market: object|null, sectorCount: number}}
 */
export function sectorSummary(rows, { leaders = 3 } = {}) {
  const usable = (rows || []).filter((r) => r?.ticker);
  if (!usable.length) return { sectors: [], market: null, sectorCount: 0 };

  const groups = new Map();
  for (const r of usable) {
    const k = bucket(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }

  const sectors = [...groups.entries()].map(([sector, rs]) => summarizeGroup(sector, rs, { leaders }));
  sectors.sort((a, b) => {
    if ((a.sector === SECTOR_OTHER) !== (b.sector === SECTOR_OTHER)) return a.sector === SECTOR_OTHER ? 1 : -1;
    return (b.marketCap ?? -1) - (a.marketCap ?? -1) || a.sector.localeCompare(b.sector);
  });

  // The market line is the same aggregate over every row, NOT the mean of the sector rows — a mean
  // of weighted means weights each sector equally, which is a different and wrong number.
  const market = summarizeGroup('All sectors', usable, { leaders });

  return { sectors, market, sectorCount: sectors.length };
}

/** Compact market-cap text. Shared by the table and its summary line so they cannot diverge. */
export function capShort(v) {
  const n = fin(v);
  if (n === null || n <= 0) return null;
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n.toLocaleString('en-US')}`;
}

/**
 * One sentence of real research for the crawlable half: which sector led, which lagged, and how
 * broad the move was.
 *
 * ⚠️ IT STATES ONLY WHAT THE ROWS SUPPORT, and returns null rather than a sentence when they do not.
 * No adjectives about momentum, no cause attributed to any move, no forecast. "Technology led and
 * Energy lagged" is a fact about two numbers on the page; anything about WHY would be manufactured
 * financial commentary.
 */
export function sectorNarrative(summary, { timeframe, asOf } = {}) {
  const ranked = (summary?.sectors || []).filter((s) => s.pctCapWeighted !== null);
  if (ranked.length < 2 || !summary?.market) return null;
  const top = ranked.reduce((a, b) => (b.pctCapWeighted > a.pctCapWeighted ? b : a));
  const bottom = ranked.reduce((a, b) => (b.pctCapWeighted < a.pctCapWeighted ? b : a));
  const m = summary.market;
  const pct = (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
  const win = timeframe ? `${timeframe} ` : '';
  const when = asOf ? ` through the ${asOf} close` : '';
  const up = m.advancing;
  const down = m.declining;
  return `Across ${m.measured.toLocaleString('en-US')} measurable securities${when}, the `
    + `capitalization-weighted ${win}return was ${pct(m.pctCapWeighted)}, with ${up.toLocaleString('en-US')} `
    + `advancing and ${down.toLocaleString('en-US')} declining. ${top.sector} led at `
    + `${pct(top.pctCapWeighted)} and ${bottom.sector} lagged at ${pct(bottom.pctCapWeighted)}.`;
}
