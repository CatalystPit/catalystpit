// YEAR-TO-DATE, BETA AND HISTORICAL EXTREMES. Pure functions over bars. No I/O.
//
// ⚠️ THREE DEFECTS THIS FILE EXISTS FOR, EACH OF WHICH PUBLISHED A CONFIDENT WRONG NUMBER.
//
// 1. YTD MEASURED FROM THE WRONG END OF THE YEAR.
//
//        const ytdBase = arr.find((a) => a.date >= yearStart)?.close
//
//    That is the first close OF this year, not the close the year STARTED from. A security that
//    closed last year at 100 and has traded at 110 ever since reported +0.00% — its first bar of the
//    new year is 110, and 110/110 is 1. The move the whole measure exists to show was the one thing it
//    could not see. Year to date is measured from the PRIOR YEAR'S FINAL CLOSE.
//
// 2. BETA PAIRED RETURNS BY POSITION INSTEAD OF BY DATE.
//
//        const n = Math.min(rets.length, spyRet.length);
//        const r = rets.slice(-n), m = spyRet.slice(-n);
//
//    Return i of a ticker is only return i of SPY if both series have bars on exactly the same days.
//    A halt, a late listing, a missing vendor bar or a holiday one of them observed shifts every pair
//    after it, and the covariance is then computed between a stock's Tuesday and the market's Monday.
//    The variance made it worse: it was taken over SPY's WHOLE series while the covariance used the
//    last n, so numerator and denominator did not even describe the same window.
//
// 3. "ALL-TIME" MEANT "AS FAR BACK AS WE HAPPEN TO HOLD".
//
//        allTimeHigh: (last / Math.max(...closes) - 1) * 100
//
//    Over whatever the candle table contains, which for most securities is a vendor window of a few
//    years, not the security's life. The figure is useful and the word is not. It is now returned with
//    the coverage that produced it so a caller can say "since 2024-11-18" instead of "all time".

import { isTradingDay, previousTradingDay } from './market-session.mjs';

/** Absence-safe numeric read. `Number(null)` is 0 and 0 is finite, so absence is tested first. */
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Year-to-date return, measured from the prior year's final close.
 *
 * @param {Array<{date: string, close: number}>} bars chronological, oldest first.
 * @param {string} asOfYear four-digit year the measurement is "to date" within.
 * @returns {{pct: number|null, basis: string|null, reason: string|null}}
 *   `pct` null whenever it cannot be stated, with `reason` saying which case:
 *     'no_prior_close'  we hold no bar before 1 January, so there is no reference. A January IPO has
 *                       no year-to-date return — it has a return since listing, which is a different
 *                       measure and must not be published under this name.
 *     'no_current_close' nothing to compare.
 */
export function ytdReturn(bars, asOfYear) {
  const list = Array.isArray(bars) ? bars : [];
  if (!list.length) return { pct: null, basis: null, reason: 'no_current_close' };
  const yearStart = `${asOfYear}-01-01`;
  // ⚠️ THE LAST BAR STRICTLY BEFORE 1 JANUARY. Not the first bar on or after it — see defect 1.
  let base = null;
  for (const b of list) {
    if (String(b.date) < yearStart) base = b;
    else break;
  }
  const last = num(list[list.length - 1]?.close);
  if (last === null) return { pct: null, basis: null, reason: 'no_current_close' };
  const baseClose = num(base?.close);
  // ⚠️ null, NOT ZERO, AND NOT "SINCE THE FIRST BAR WE HAVE". A security that listed this year cannot
  // have a year-to-date return; reporting its since-listing return under this name overstates it.
  if (baseClose === null || baseClose <= 0) {
    return { pct: null, basis: null, reason: 'no_prior_close' };
  }
  return { pct: (last / baseClose - 1) * 100, basis: base.date, reason: null };
}

/**
 * Beta against a benchmark, with returns paired by the SAME completed daily interval.
 *
 * @param {Array<{date: string, close: number}>} bars the security, chronological.
 * @param {Map<string, number>|Array<{date: string, close: number}>} benchmark benchmark bars or a
 *   prepared start/end→return map from `returnsByDate`.
 * @param {object} [o]
 * @param {number} [o.minPairs=20] fewest aligned observations worth a figure.
 * @returns {{beta: number|null, pairs: number, reason: string|null}}
 */
export function alignedBeta(bars, benchmark, { minPairs = 20 } = {}) {
  const mkt = benchmark instanceof Map ? benchmark : returnsByDate(benchmark);
  const own = returnsByDate(bars);
  // A missing session invalidates both adjacent returns. Matching only their end dates would pair
  // a two-session stock move with a one-session benchmark move.
  const pairs = [];
  for (const [interval, r] of own) {
    const m = mkt.get(interval);
    if (m !== undefined) pairs.push([r, m]);
  }
  if (pairs.length < minPairs) {
    return { beta: null, pairs: pairs.length, reason: 'insufficient_overlap' };
  }
  const n = pairs.length;
  const rm = pairs.reduce((s, p) => s + p[0], 0) / n;
  const mm = pairs.reduce((s, p) => s + p[1], 0) / n;
  let cov = 0;
  let varM = 0;
  for (const [r, m] of pairs) { cov += (r - rm) * (m - mm); varM += (m - mm) * (m - mm); }
  // ⚠️ THE VARIANCE IS OVER THE SAME PAIRS AS THE COVARIANCE. Taking it over the benchmark's whole
  // series — as the previous version did — divides one window's covariance by another's variance.
  if (!(varM > 0)) return { beta: null, pairs: n, reason: 'benchmark_flat' };
  return { beta: cov / varM, pairs: n, reason: null };
}

// Session-boundary computations are shared across thousands of securities in one run.
const priorSessions = new Map();
const isoDay = v => v instanceof Date ? v.toISOString().slice(0,10) : String(v ?? '').slice(0,10);
const priorSession = d => {
  if (!priorSessions.has(d)) {
    if (priorSessions.size > 2000) priorSessions.clear();
    priorSessions.set(d, isTradingDay(d) ? previousTradingDay(d) : null);
  }
  return priorSessions.get(d);
};

/** One-session simple returns, keyed by BOTH endpoints. Never bridge a missing session. */
export function returnsByDate(bars) {
  const list = Array.isArray(bars) ? bars : [];
  const out = new Map();
  for (let i = 1; i < list.length; i++) {
    const start = isoDay(list[i - 1]?.date), end = isoDay(list[i]?.date);
    const prev = num(list[i - 1]?.close), cur = num(list[i]?.close);
    if (prev !== null && cur !== null && prev > 0 && cur > 0 && start === priorSession(end)) {
      out.set(start + '/' + end, cur / prev - 1);
    }
  }
  return out;
}

export const RANGE_52W_DAYS = 364;
let cachedWindow = null;

/** 52 calendar weeks ending on the specified completed US equity session, inclusive. */
export function completed52WeekSessions(through) {
  const end = isoDay(through);
  if (cachedWindow?.end === end) return cachedWindow;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end) || !isTradingDay(end)) return null;
  const start = new Date(Date.parse(end+'T12:00:00Z') - RANGE_52W_DAYS*86400000).toISOString().slice(0,10);
  const sessions = [];
  for (let t=Date.parse(start+'T12:00:00Z'); t<=Date.parse(end+'T12:00:00Z'); t+=86400000) {
    const d=new Date(t).toISOString().slice(0,10);
    if (isTradingDay(d)) sessions.push(d);
  }
  cachedWindow = { end, start, sessions: Object.freeze(sessions) };
  return cachedWindow;
}

/** A true high/low uses session wicks, not closing prices. Missing/invalid sessions mean unknown.
 *  A recent listing, suspended security, or incomplete provider history cannot establish this range.
 */
export function completed52WeekRange(bars, through) {
  const window=completed52WeekSessions(through);
  const missing={high:null,low:null,reason:'incomplete_history'};
  if (!window || !Array.isArray(bars)) return missing;
  const byDate=new Map();
  for (const b of bars) {
    const d=isoDay(b?.date);
    if (d<window.start || d>window.end) continue;
    if (byDate.has(d)) return missing;
    byDate.set(d,b);
  }
  let high=-Infinity,low=Infinity;
  for (const d of window.sessions) {
    const b=byDate.get(d), h=num(b?.high), l=num(b?.low);
    if (h===null || l===null || l<=0 || h<l) return missing;
    high=Math.max(high,h);low=Math.min(low,l);
  }
  return Number.isFinite(high)&&Number.isFinite(low) ? {high,low,reason:null} : missing;
}

/**
 * The highest and lowest close in the history we actually hold, with that coverage stated.
 *
 * ⚠️ IT DOES NOT CLAIM TO BE ALL TIME, and the caller must not either. `since` and `bars` are returned
 * so a surface can say "high since 2024-11-18 (523 sessions)" rather than implying we hold the
 * security's whole life. For most tickers the candle table holds a vendor window of a few years.
 */
export function extremeOverHistory(bars) {
  const list = (Array.isArray(bars) ? bars : []).filter((b) => num(b?.close) !== null && num(b.close) > 0);
  if (!list.length) return { high: null, low: null, since: null, bars: 0, pctFromHigh: null };
  const closes = list.map((b) => Number(b.close));
  const high = Math.max(...closes);
  const low = Math.min(...closes);
  const last = closes[closes.length - 1];
  return {
    high, low, since: String(list[0].date), bars: list.length,
    pctFromHigh: high > 0 ? (last / high - 1) * 100 : null,
  };
}

/**
 * Is there enough history for a window-based figure to mean what its name says?
 *
 * ⚠️ A 52-WEEK HIGH OVER NINE WEEKS IS A NINE-WEEK HIGH. Publishing it as the former is the defect;
 * the honest answers are "not yet established" or a stated shorter window, never a confident extreme.
 */
export const hasEstablishedWindow = (bars, sessions, tolerance = 0.9) =>
  (Array.isArray(bars) ? bars.length : 0) >= Math.floor(sessions * tolerance);
