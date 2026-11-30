// SYMBOL COMPARISON: two or more securities on one chart, measured in percent from a shared start.
//
// ⚠️ A COMPARISON OVERLAY IS A STATEMENT ABOUT RELATIVE PERFORMANCE, AND THE ARITHMETIC DECIDES
// WHETHER THAT STATEMENT IS TRUE. Three things make it false, and each one is a decision here
// rather than in the renderer:
//
//   1. THE BASELINE. "+14% since when" is the whole claim. Both series must be measured from the
//      SAME instant, and that instant must be one both of them actually traded. Normalising each
//      series from its own first bar compares two different periods and reads as one.
//
//   2. THE CALENDAR. Two securities do not share a set of trading days. A foreign listing, a
//      halted stock, an IPO mid-range, a symbol that changed hands — each produces a series with
//      holes in the base's axis, or no bars at all before some date. Filling those holes with the
//      previous close invents a price on a day the security did not trade; dropping the day from
//      the BASE to make the two match invents a different chart than the one requested. So the
//      comparison emits a point only where it has a bar, and lets the line span the gap: the
//      renderer interpolating between two real points is drawing, not data.
//
//   3. INSUFFICIENT OVERLAP. A symbol with four bars inside a one-year window has no comparable
//      performance over that window, and a line drawn from four points across twelve months would
//      be read as one. It is refused, by name, with the reason — never silently drawn, never
//      silently dropped.
//
// Corporate actions are the provider's job and are already done: /api/chart-daily serves the
// adjusted series the chart already draws, so a split in the comparison symbol is handled by the
// same adjustment that handles one in the base. Nothing here re-adjusts, and nothing here
// synthesises a bar the provider did not send.

/** How many comparison symbols may be on one chart at once. */
export const MAX_COMPARE = 4;

/**
 * The minimum number of bars a comparison symbol must have INSIDE the base's range before a line
 * is drawn for it.
 *
 * Five, matching MIN_SESSIONS in chart-source.mjs: the same floor the chart already applies before
 * it will draw a price at all. A comparison is held to the base series' standard, not a lower one.
 */
export const MIN_OVERLAP_BARS = 5;

/**
 * Line colours for comparison series, in assignment order.
 *
 * Deliberately not the indicator palette: a comparison series is a different KIND of thing from a
 * moving average, and reusing the MA colours would put two unrelated meanings on one hue. Chosen
 * to stay distinguishable from each other, from the candle up/down colours, and under the most
 * common form of colour blindness (no red/green pair among them).
 */
export const COMPARE_COLORS = ['#2f6fd0', '#d08b2f', '#8b5cf6', '#0e9594'];

export const compareColor = (i) => COMPARE_COLORS[i % COMPARE_COLORS.length];

/** The dedicated price scale id, so percent never shares an axis with price. */
export const COMPARE_SCALE_ID = 'compare';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** A bar time as a comparable key. The two endpoints use UNIX seconds and 'YYYY-MM-DD' strings. */
const key = (t) => (typeof t === 'number' ? t : String(t));

/**
 * The reasons a comparison can decline to draw. Each is shown to the reader verbatim, so each says
 * what is missing rather than that something is.
 */
export const REFUSALS = {
  'no-bars': 'No price history was returned for this symbol.',
  'no-overlap': 'No trading days in common with the period shown.',
  'thin-overlap': 'Too few trading days in common with the period shown to measure performance.',
  'no-baseline': 'No usable opening price in the period shown.',
  'zero-baseline': 'The opening price in this period is zero, so percent change is undefined.',
};

export const refusalText = (code) => REFUSALS[code] || 'This symbol cannot be compared over the period shown.';

/**
 * The time range the comparison is measured over: the base series' own first and last bar.
 *
 * ⚠️ TAKEN FROM THE BASE, NOT FROM THE UNION. Adding a symbol must never change what the chart
 * says about the security the page is about — including its axis. A comparison symbol with deeper
 * history is clipped to the base's window; one with less gets a shorter line.
 */
export function baseRange(baseBars) {
  const bars = Array.isArray(baseBars) ? baseBars : [];
  if (!bars.length) return null;
  return { from: key(bars[0].time), to: key(bars[bars.length - 1].time), bars: bars.length };
}

/**
 * Percent-change series for one symbol, against the base's range.
 *
 * ⚠️ THE BASELINE IS THE FIRST BAR BOTH SERIES HAVE, which is not always the base's first bar.
 * A symbol that IPO'd halfway through a one-year window has no price at the window's start; the
 * honest baseline is the first session it did trade, and the line therefore starts there rather
 * than at 0% on the left edge. `baselineTime` is returned so the legend can say WHEN the
 * measurement starts, because a reader comparing a 6-month line against a 12-month line without
 * being told is being misled by a chart that is arithmetically correct.
 *
 * Returns `{ points, baselineTime, baselinePrice, overlap, refused }`. `refused` is a REFUSALS key
 * and, when set, `points` is empty — a refusal and a flat line are never the same answer.
 */
export function comparePercentSeries(baseBars, compareBars, { minOverlap = MIN_OVERLAP_BARS } = {}) {
  const empty = { points: [], baselineTime: null, baselinePrice: null, overlap: 0 };
  const range = baseRange(baseBars);
  if (!range) return { ...empty, refused: 'no-bars' };
  const cmp = Array.isArray(compareBars) ? compareBars : [];
  if (!cmp.length) return { ...empty, refused: 'no-bars' };

  // The base's times are the axis. A comparison bar at a time the base does not have would widen
  // the chart's range, which is the one thing a comparison may not do.
  const axis = new Set(baseBars.map((b) => key(b.time)));
  const inRange = cmp.filter((b) => axis.has(key(b.time)) && finite(b.close));
  if (!inRange.length) return { ...empty, refused: 'no-overlap' };
  if (inRange.length < minOverlap) return { ...empty, overlap: inRange.length, refused: 'thin-overlap' };

  const first = inRange[0];
  if (!finite(first.close)) return { ...empty, overlap: inRange.length, refused: 'no-baseline' };
  if (first.close === 0) return { ...empty, overlap: inRange.length, refused: 'zero-baseline' };

  const base = first.close;
  const points = inRange.map((b) => ({
    time: b.time,
    value: ((b.close - base) / base) * 100,
  }));
  return {
    points,
    baselineTime: first.time,
    baselinePrice: base,
    overlap: inRange.length,
    refused: null,
  };
}

/**
 * The BASE security's own percent-change series, so the two lines are measured the same way.
 *
 * ⚠️ WITHOUT THIS THE CHART COMPARES A PRICE TO A PERCENTAGE. The base is drawn as candles on a
 * price axis; a comparison drawn as percent on its own axis next to it invites exactly the reading
 * the overlay exists to prevent — two lines whose crossing means nothing. When comparison is on,
 * the base gets a percent line of its own, from the same baseline rule, on the same percent scale,
 * and the candles stay where they are for everything else the chart is for.
 *
 * The baseline is the base's first bar in range — which is also, by construction, the earliest
 * instant any comparison can be measured from.
 */
export function basePercentSeries(baseBars) {
  const bars = Array.isArray(baseBars) ? baseBars.filter((b) => finite(b?.close)) : [];
  if (!bars.length) return { points: [], baselineTime: null, baselinePrice: null, refused: 'no-bars' };
  const base = bars[0].close;
  if (base === 0) return { points: [], baselineTime: bars[0].time, baselinePrice: 0, refused: 'zero-baseline' };
  return {
    points: bars.map((b) => ({ time: b.time, value: ((b.close - base) / base) * 100 })),
    baselineTime: bars[0].time,
    baselinePrice: base,
    refused: null,
  };
}

/**
 * The legend figure for one series: its last percent value, and whether its measurement window is
 * shorter than the base's.
 *
 * `partial` is the honest part. A symbol measured from a later start has outperformed over a
 * DIFFERENT period, and the legend must say so rather than let two numbers sit side by side as
 * though they answered one question.
 */
export function compareLegend(symbol, series, { baseBaselineTime = null } = {}) {
  if (!series || series.refused) {
    return { symbol, refused: series?.refused ?? 'no-bars', text: refusalText(series?.refused), percent: null, partial: false };
  }
  const last = series.points[series.points.length - 1];
  const partial = baseBaselineTime != null && series.baselineTime != null
    && key(series.baselineTime) !== key(baseBaselineTime);
  return {
    symbol,
    refused: null,
    percent: last ? last.value : null,
    from: series.baselineTime,
    partial,
    overlap: series.overlap ?? series.points.length,
    text: null,
  };
}

/** `+12.4%` / `-3.0%`, or an em dash when there is no number. A sign is always shown. */
export function formatPercent(v, digits = 1) {
  if (!finite(v)) return '—';
  const s = v.toFixed(digits);
  return `${v > 0 ? '+' : ''}${s}%`;
}

/**
 * Add, remove and normalise the compare list.
 *
 * ⚠️ THE BASE SYMBOL CAN NEVER BE A COMPARISON OF ITSELF, and a duplicate is a no-op rather than a
 * second line. Both are reached in one click from a symbol search that does not know what the chart
 * is already showing.
 */
export function addCompare(list, symbol, baseSymbol, { max = MAX_COMPARE } = {}) {
  const sym = String(symbol || '').toUpperCase().trim();
  const base = String(baseSymbol || '').toUpperCase().trim();
  const cur = normaliseCompareList(list, base, { max });
  if (!sym || sym === base || cur.includes(sym)) return cur;
  if (cur.length >= max) return cur;
  return [...cur, sym];
}

export function removeCompare(list, symbol) {
  const sym = String(symbol || '').toUpperCase().trim();
  return (Array.isArray(list) ? list : []).filter((s) => String(s).toUpperCase() !== sym);
}

/**
 * The stored list, made safe to use.
 *
 * ⚠️ IT IS RE-VALIDATED ON READ, NOT ONLY ON WRITE. This list is persisted with the rest of the
 * chart's view state, so it outlives the code that wrote it: a saved layout can carry a symbol
 * that has since been delisted, a lowercase symbol from an older build, the base symbol itself
 * after the user navigated to that ticker, or — if the store is ever edited by hand — something
 * that is not a symbol at all. Every one of those becomes a request, and a request built from
 * unvalidated stored input is how a chart asks the API for something it should not.
 */
export function normaliseCompareList(list, baseSymbol, { max = MAX_COMPARE } = {}) {
  const base = String(baseSymbol || '').toUpperCase().trim();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const sym = String(raw || '').toUpperCase().trim();
    if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(sym)) continue;
    if (sym === base || out.includes(sym)) continue;
    out.push(sym);
    if (out.length >= max) break;
  }
  return out;
}
