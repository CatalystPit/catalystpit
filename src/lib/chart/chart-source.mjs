// THE CHART / MARKET-DATA BOUNDARY.
//
// Everything the chart knows about where bars come from lives in this file. The component asks for
// a symbol and a timeframe and receives one normalised shape; it never learns which vendor answered,
// which endpoint was called, or how a session is defined. Swapping Tiingo or Polygon for another
// provider — or putting a single unified bars endpoint in front of both — is an edit here and
// nowhere else.
//
// Pure. No React, no network calls of its own: it builds the request and normalises the response, so
// the whole contract is unit-testable without a browser or a key.
//
// WHAT ACTUALLY BACKS THIS TODAY (measured, not assumed):
//   daily      /api/chart-daily     Tiingo, cached in ticker_daily_candles. 1M 3M 6M YTD 1Y 5Y all.
//   intraday   /api/chart-intraday  Polygon aggregates at any MINUTE multiple, driven by the
//                                   registry below — the route reads the requested timeframe's own
//                                   bar multiplier and window rather than hard-coding two of them.
//
// Polygon's plan is 15-minute delayed, which the endpoint reports as meta.delayed, and the chart
// labels. There is no streaming source in this codebase — see REALTIME below.

import { aggregateBars } from './chart-aggregate.mjs';

/** One row, whatever the vendor. `time` follows Lightweight Charts' own convention. */
/** @typedef {{ time: number|string, open: number, high: number, low: number, close: number, volume: number|null }} Bar */

/**
 * THE TIMEFRAME REGISTRY.
 *
 * TWO INDEPENDENT THINGS, DECLARED SEPARATELY. A timeframe is a display WINDOW ("how much history is
 * on screen") and a bar RESOLUTION ("how wide is one candle"). Conflating them is what leads to
 * asking a vendor for a million one-minute bars to draw five years, so every entry states both:
 *
 *   barSeconds    the spacing of one bar — the resolution the provider must deliver
 *   window        how much history to show, as { sessions } intraday or { days | 'ytd' | 'all' }
 *
 * EVERY INTERVAL BUTTON NAMES THE CANDLE, not the window. 1m is a one-minute candle; 1D is one
 * trading day; 1W is one trading week; 1M, 3M and 1Y are one calendar month, quarter and year. A
 * trader who picks a timeframe gets candles of that width — which is the whole point, and which the
 * "days" group used to get wrong: each of those entries was a WINDOW of daily bars, so 1M meant "the
 * last month, drawn in daily candles" and produced about twenty-one candles instead of one.
 *
 * 1W / 1M / 3M / 1Y carry `aggregate`, and `normalizeBars` folds the daily series into those calendar
 * periods. They load the security's ENTIRE available history, because a yearly candle over a
 * one-year window is a single candle. 1D loads five years — comfortably past the three-year floor,
 * and far short of the eleven thousand daily bars a 1980 issuer would otherwise ship to the browser.
 *
 * 6M / YTD / All remain WINDOWS of daily candles: they answer "how much history", not "how wide is a
 * candle", and both questions are worth asking.
 *
 * DATASET IS NOT VIEWPORT. `initialBars` says how much of a loaded series to show first; the rest is
 * scrolled back through. Loading a decade and displaying a decade are different decisions.
 *
 * WHAT A PROVIDER ADAPTER NEEDS is entirely in `request`: for intraday, the bar multiplier in
 * minutes, how many trading sessions to keep, and how many calendar days to ask for (wider than the
 * sessions kept, so weekends and holidays still yield a full window). A new commercial feed supplies
 * those without this file — or the menu, or the chart — changing. Adding an interval is one entry.
 *
 * NOTHING HERE IS ASPIRATIONAL. An entry exists only when a real adapter can serve it; resolutions
 * we cannot yet produce are listed in PLANNED_TIMEFRAMES instead, so the roadmap lives in the code
 * without putting a row in the menu that would draw invented candles.
 */
export const TIMEFRAME_GROUPS = [
  { id: 'minutes', label: 'Minutes' },
  { id: 'hours',   label: 'Hours' },
  { id: 'days',    label: 'Days / longer timeframes' },
];

// Intraday entries are Polygon aggregates at an arbitrary MINUTE multiplier — 240 minutes is the
// four-hour bar, there is no separate hour endpoint. `sessions` is trading days kept; `lookbackDays`
// is the calendar span requested, always wider so a long weekend cannot shorten the window.
// ⚠️ THE SUB-5-MINUTE INTERVALS KEEP FIVE SESSIONS, NOT ONE. They were the only intervals that kept a
// single trading day, so both opened on today alone — before the open that is an empty chart, and
// minutes after it a handful of candles with nothing to read them against. Every other interval
// already kept multiple sessions; the minute group was the outlier, not the rule.
//
// ⚠️ AND lookbackDays GOES TO 9, NOT 5. It is a CALENDAR span covering a count of TRADING days,
// so five calendar days spans at most five weekdays and a single weekend leaves the window short.
// Nine is what 15m already uses to guarantee five sessions across a weekend or a holiday.
/**
 * HOW MUCH INTRADAY HISTORY AN INTERVAL GETS — derived, not declared.
 *
 * ⚠️ THE DEFECT THIS REPLACES. Every intraday entry used to carry its own hand-picked `sessions` and
 * `lookbackDays`, and the route then truncated the response to the last `sessions` trading days. A
 * count of SESSIONS is the wrong unit: the bars it yields collapse as the interval grows, because a
 * session holds 390 one-minute bars and one four-hour bar. Measured, that is exactly what happened —
 * 1m served 1,950 bars while 4h served 60, from the same "60 sessions" idea of generous. A
 * 200-period average was therefore impossible on eight of the twelve intervals, and scrolling back hit
 * a wall that had nothing to do with the data.
 *
 * ⚠️ AND THE WALL WAS ENTIRELY OURS. Measured against the upstream feed over a three-year window:
 * 1h returns 4,692 bars, 2h 2,346, 3h 1,564, 4h 1,052, and every interval of 30m or finer reaches the
 * provider's 10,000-bar-per-request ceiling. We were asking for a fraction of what was there.
 *
 * SO THE UNIT IS BARS, AND ONE FORMULA SERVES ALL TWELVE. An interval asks for TARGET_BARS, the
 * sessions needed to produce that many follow from how many of its bars fit in a session, and the
 * calendar span follows from that. Nothing is per-interval, so a new interval inherits the behaviour
 * and cannot be forgotten — which is the whole point: 1m and 4h differ only in `barMinutes`.
 */
const SESSION_MINUTES = 390;                 // 09:30–16:00 ET, the regular session
export const TARGET_BARS = 1000;
/**
 * A floor in SESSIONS as well, for the finest intervals only as a consequence of the arithmetic.
 *
 * 1,000 one-minute bars is two and a half trading days, which is a correct bar count and a poor
 * chart: before the open it would be yesterday and a stub. Five sessions is the same floor the minute
 * group already had, kept because it is about having several days to read against rather than about
 * any one interval.
 */
export const MIN_SESSIONS = 5;
/** Weekends and holidays, so a calendar span always covers the trading days it is meant to. */
const CALENDAR_SLACK = 1.45;
/** The provider returns at most this many bars for one request; asking for more is wasted span. */
export const UPSTREAM_MAX_BARS = 10_000;

/** How many bars of this size fit in one regular session. At least one: a 4-hour bar is 1. */
export const barsPerSession = (barMinutes) => Math.max(1, Math.floor(SESSION_MINUTES / barMinutes));

/**
 * The history one intraday interval should request: sessions to keep, and the calendar span to ask
 * for. Pure arithmetic on the bar size — the single place intraday depth is decided.
 */
export function intradayHistory(barMinutes, { targetBars = TARGET_BARS } = {}) {
  const perSession = barsPerSession(barMinutes);
  // Never ask for more than the provider will return in one response.
  const capped = Math.min(targetBars, UPSTREAM_MAX_BARS);
  // ⚠️ THE CAP IS APPLIED AFTER ROUNDING, NOT BEFORE. Sessions round UP to cover the target, so a
  // target already at the ceiling overshoots it: 10,000 one-minute bars is 25.6 sessions, and 26
  // sessions is 10,140 bars — past what a single response carries, which would silently truncate the
  // oldest end of the window. Clamping the SESSION count is what keeps the request inside one response.
  const maxSessions = Math.max(1, Math.floor(UPSTREAM_MAX_BARS / perSession));
  const sessions = Math.min(maxSessions, Math.max(MIN_SESSIONS, Math.ceil(capped / perSession)));
  const lookbackDays = Math.ceil(sessions * CALENDAR_SLACK) + 5;
  return { sessions, lookbackDays, barsWanted: sessions * perSession, barsPerSession: perSession };
}

const intra = (id, label, short, group, barMinutes) => {
  const { sessions, lookbackDays, barsWanted } = intradayHistory(barMinutes);
  return {
    id, label, short, group, kind: 'intraday', endpoint: 'intraday',
    barSeconds: barMinutes * 60,
    window: { sessions },
    request: { barMinutes, sessions, lookbackDays, barsWanted },
    extendedCapable: true,
  };
};

// Daily entries are Tiingo daily candles over a named range the daily route already understands.
const day = (id, label, short, window, range) => ({
  id, label, short, group: 'days', kind: 'daily', endpoint: 'daily',
  barSeconds: 86400,
  window,
  request: { range },
  extendedCapable: false,
});

// LONG INTERVALS ARE A RESOLUTION, NOT A WINDOW.
//
// "1 month" means one candle per calendar month, over everything the security has ever traded — the
// same way "5 minutes" means one candle per five minutes. It does NOT mean "the last month, drawn in
// daily candles", which is what these three entries used to mean and why 1M rendered ~21 candles of
// one day each instead of a single monthly candle.
//
// The provider has no native monthly, quarterly or yearly bars, so they are folded from the daily
// candles we already hold. The request therefore asks for `all` — the full available history — and
// `aggregate` names the calendar period each candle covers. `barSeconds` is the nominal width, used
// for spacing and labelling, not for bucketing: the buckets are calendar periods, and a calendar
// month is not 30 days.
const longInterval = (id, label, short, period, barSeconds, initialBars) => ({
  id, label, short, group: 'days', kind: 'aggregated', endpoint: 'daily',
  barSeconds,
  window: 'all',
  request: { range: 'all' },
  aggregate: period,
  initialBars,
  extendedCapable: false,
});

/**
 * HOW MANY BARS TO SHOW FIRST — which is not the same question as how many to LOAD.
 *
 * The dataset is the security's whole history; the viewport is a reading position inside it. Fitting
 * two and a half thousand weekly candles into eight hundred pixels renders a grey smear, so each
 * interval opens on a useful recent stretch and the rest is there to scroll back through.
 *
 * Null means "fit everything", which is right for a series that is already small.
 */
export const initialBarsFor = (id) => timeframe(id)?.initialBars ?? null;

export const TIMEFRAMES = [
  // ⚠️ NO PER-INTERVAL HISTORY NUMBERS ANY MORE. The bar size is the only thing that differs between
  // these twelve; the sessions to keep and the calendar span to request both follow from it through
  // intradayHistory(). That is what stopped 4h being served 60 bars while 1m got 1,950 from the same
  // notion of "enough", and it is why adding an interval needs nothing but its bar size.
  //     id      label          short  group      barMin
  intra('1m',  '1 minute',   '1m',  'minutes',    1),
  intra('2m',  '2 minutes',  '2m',  'minutes',    2),
  intra('3m',  '3 minutes',  '3m',  'minutes',    3),
  intra('5m',  '5 minutes',  '5m',  'minutes',    5),
  intra('10m', '10 minutes', '10m', 'minutes',   10),
  intra('15m', '15 minutes', '15m', 'minutes',   15),
  intra('30m', '30 minutes', '30m', 'minutes',   30),
  intra('45m', '45 minutes', '45m', 'minutes',   45),

  intra('1h',  '1 hour',     '1h',  'hours',     60),
  intra('2h',  '2 hours',    '2h',  'hours',    120),
  intra('3h',  '3 hours',    '3h',  'hours',    180),
  intra('4h',  '4 hours',    '4h',  'hours',    240),

  // ONE CANDLE PER TRADING DAY, and the default chart. Five years rather than the three-year floor
  // because the daily route already serves 5Y as a named range and the extra years cost one request
  // — but never the whole history: a daily series back to 1980 is eleven thousand bars in the
  // browser for a resolution nobody reads that far back at.
  day('1D',  '1 day',  '1D',  { days: 1825 }, '5Y'),
  // One candle per trading week / calendar month / quarter / year, over the full available history.
  longInterval('1W', '1 week',    '1W', 'week',      604800, 260),   // ~5 years of weeks
  longInterval('1M', '1 month',   '1M', 'month',    2592000, 120),   // ~10 years of months
  longInterval('3M', '3 months',  '3M', 'quarter',  7776000,  60),   // ~15 years of quarters
  day('6M',  '6 months', '6M',  { days: 180 }, '6M'),
  day('YTD', 'YTD',      'YTD', 'ytd',         'YTD'),
  longInterval('1Y', '1 year',    '1Y', 'year',    31536000, null), // decades fit fine
  day('All', 'All',      'All', 'all',         'all'),
];

// ONE CANDLE PER TRADING DAY is what a chart should open on, and '1D' now means exactly that.
//
// Nothing persists the chosen timeframe — chart-settings.mjs stores indicators, view options,
// favourites and tool defaults, and deliberately not this — so there is no saved preference for this
// default to override. If one is ever added, it belongs in that module and should win over this.
export const DEFAULT_TIMEFRAME = '1D';
const BY_ID = new Map(TIMEFRAMES.map((t) => [t.id, t]));

export const timeframe = (id) => BY_ID.get(id) || null;
export const isIntraday = (id) => timeframe(id)?.kind === 'intraday';
/** Extended hours are only meaningful on an intraday timeframe; a daily bar spans the whole day. */
export const supportsExtendedHours = (id) => timeframe(id)?.extendedCapable === true;

/** The menu's shape: groups in order, each with its entries, skipping any group left empty. */
export const timeframesByGroup = () => TIMEFRAME_GROUPS
  .map((g) => ({ ...g, items: TIMEFRAMES.filter((t) => t.group === g.id) }))
  .filter((g) => g.items.length > 0);

/**
 * WHAT TODAY'S ADAPTER CAN ACTUALLY SERVE.
 *
 * Declared rather than assumed, and checked against every entry, so the day a registry entry asks
 * for something the current feed cannot produce it is reported as unavailable instead of quietly
 * rendering whatever the endpoint happened to return.
 *
 *   intraday  Polygon aggregates: any minute multiple up to a day, bounded history.
 *   daily     Tiingo daily candles, at the named ranges the daily route implements.
 */
export const ADAPTER = {
  // ⚠️ maxSessions IS GONE. It declared a ceiling in the wrong unit — 60 sessions is 23,400
  // one-minute bars and 60 four-hour ones — and it was the number that made 4h shallow. The real
  // upstream ceilings are a per-request bar count and about three years of intraday history, both of
  // which live with the arithmetic that respects them.
  intraday: { minBarMinutes: 1, maxBarMinutes: 1440, maxBarsPerRequest: UPSTREAM_MAX_BARS },
  daily: { ranges: new Set(['1M', '3M', '6M', 'YTD', '1Y', '5Y', 'all']) },
};

/** Why a timeframe cannot be served right now, or null when it can. */
export function unavailableReason(id) {
  const tf = timeframe(id);
  if (!tf) return 'Unknown timeframe';
  if (tf.kind === 'intraday') {
    const { barMinutes, barsWanted } = tf.request;
    if (barMinutes < ADAPTER.intraday.minBarMinutes || barMinutes > ADAPTER.intraday.maxBarMinutes) {
      return 'Bar size not available from the current data provider';
    }
    // ⚠️ THE CEILING IS A BAR COUNT, NOT A SESSION COUNT. The old test compared sessions against 60,
    // which refused nothing our registry asked for and described no real provider limit. What the
    // provider actually caps is bars per response, and intradayHistory already clamps to it — so this
    // now guards the one thing that could still go wrong: an interval asking for more than one
    // response can carry.
    if (barsWanted > ADAPTER.intraday.maxBarsPerRequest) {
      return 'Intraday history is limited on the current data provider';
    }
    return null;
  }
  if (!ADAPTER.daily.ranges.has(tf.request.range)) return 'Range not available from the current data provider';
  return null;
}
export const isServable = (id) => unavailableReason(id) === null;

/**
 * Declared, not built — resolutions no endpoint can produce, written down here rather than being
 * discovered when somebody picks one from a menu.
 *
 * CURRENTLY EMPTY. Weekly, monthly, quarterly and yearly bars were all on this list; every one of
 * them is now a real interval in the registry, folded from daily candles by chart-aggregate.mjs. The
 * export stays, with its shape still enforced by the suite, because the next resolution we cannot
 * serve — ticks, seconds, or intraday history deeper than the current provider's — belongs here and
 * not in the menu.
 */
export const PLANNED_TIMEFRAMES = [];

// The daily route spells "all" in lowercase; the registry carries the exact spelling each range
// wants, so no id has to be translated on its way out.
const routeRange = (id) => timeframe(id)?.request?.range ?? id;

/** Same gate the API routes apply, so an unusable symbol never becomes a request. */
export const SYMBOL_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/;
export const isValidSymbol = (s) => SYMBOL_RE.test(String(s || '').toUpperCase().trim());

/**
 * Build the request URL for one symbol and timeframe.
 *
 * `session: 'extended'` is passed through to the intraday route, which decides whether it can honour
 * it. Asking for extended hours on a daily timeframe is not an error; it is simply meaningless, so
 * the parameter is omitted rather than sent and ignored.
 */
/**
 * ⚠️ `range` NARROWS A DAILY REQUEST, AND EXISTS FOR COST RATHER THAN FOR LOOKS.
 *
 * The daily timeframe's natural range is 5Y — right for the full chart, which can pan back through
 * all of it. A 3-month preview that shows ~62 candles would otherwise download ~1,250, on every
 * hover, for every ticker a cursor settles on. Measured on JAGX: 62 candles at range=3M against
 * 1,255 at the default.
 *
 * Only the DAILY endpoint honours it; an intraday timeframe already encodes its own range, so the
 * parameter is ignored there rather than silently changing the resolution. An unrecognised value
 * falls back to the timeframe's natural range instead of being forwarded — the route would default
 * it anyway, and guessing here would hide the mistake.
 */
const DAILY_RANGES = new Set(['1M', '3M', '6M', 'YTD', '1Y', '5Y', 'all']);

export function barsUrl(symbol, timeframeId, { session = 'regular', range = null } = {}) {
  const sym = String(symbol || '').toUpperCase().trim();
  const tf = timeframe(timeframeId);
  if (!tf || !isValidSymbol(sym)) return null;
  // A timeframe the current adapter cannot serve never becomes a request. Returning null here is
  // what stops an unavailable interval from being answered with whatever the endpoint falls back to
  // — the chart shows nothing rather than the wrong resolution wearing the right label.
  if (!isServable(timeframeId)) return null;
  const q = new URLSearchParams({ ticker: sym });
  if (tf.endpoint === 'intraday') {
    q.set('range', tf.id);
    if (session === 'extended' && tf.extendedCapable) q.set('session', 'extended');
    return `/api/chart-intraday?${q}`;
  }
  q.set('range', range && DAILY_RANGES.has(range) ? range : routeRange(tf.id));
  return `/api/chart-daily?${q}`;
}

// Keep the chart's public/entitled cache boundary at the same adapter that owns endpoint URLs.
export function isPublicDailyBarsUrl(url) {
  return typeof url === 'string' && url.startsWith('/api/chart-daily?');
}

// Number(null) is 0 and Number('') is 0, both finite — so a bare Number() check turns a MISSING
// price into a real one at zero, and a missing volume into "no volume traded". Absence is checked
// before conversion for exactly that reason.
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Normalise either endpoint's payload into one array of bars plus a meta block.
 *
 * The two routes disagree on almost everything — one returns `bars` keyed on UNIX seconds, the other
 * `candles` keyed on a date string — and that disagreement stops here. A row missing any of OHLC is
 * dropped rather than repaired: a chart that invents a price is worse than a chart with a gap.
 */
export function normalizeBars(payload, timeframeId) {
  const tf = timeframe(timeframeId);
  const intraday = tf?.kind === 'intraday';
  const raw = Array.isArray(payload?.bars) ? payload.bars
    : Array.isArray(payload?.candles) ? payload.candles
      : [];
  const bars = [];
  for (const r of raw) {
    const time = intraday ? num(r.time) : (r.date || r.time);
    const open = num(r.open), high = num(r.high), low = num(r.low), close = num(r.close);
    if (time == null || open == null || high == null || low == null || close == null) continue;
    bars.push({ time, open, high, low, close, volume: num(r.volume) });
  }
  // Ascending, and deduplicated on time: Lightweight Charts requires both and throws on either.
  bars.sort((a, b) => (typeof a.time === 'number' ? a.time - b.time : String(a.time).localeCompare(String(b.time))));
  const deduped = [];
  for (const b of bars) {
    if (deduped.length && deduped[deduped.length - 1].time === b.time) { deduped[deduped.length - 1] = b; continue; }
    deduped.push(b);
  }

  // A long interval folds those daily candles into calendar periods. It happens HERE, at the
  // provider boundary, so everything downstream — the series, the volume histogram, every indicator,
  // the crosshair readout — sees one monthly candle rather than a month of daily ones, without any
  // of them needing to know that an aggregation took place. When a provider one day serves native
  // monthly bars, this branch disappears and nothing above it changes.
  const out = tf?.aggregate ? aggregateBars(deduped, tf.aggregate) : deduped;

  return {
    bars: out,
    meta: {
      kind: intraday ? 'intraday' : 'daily',
      timeframe: tf?.id ?? null,
      // Delayed is asserted by the endpoint; it is never guessed here, and a missing value is
      // reported as unknown rather than as live.
      delayed: typeof payload?.meta?.delayed === 'boolean' ? payload.meta.delayed : null,
      source: payload?.meta?.source ?? null,
      session: payload?.meta?.session ?? 'regular',
      barSeconds: tf?.barSeconds ?? null,
      // The provider refresh failed, so this series is whatever was already stored — its start date
      // is a floor, not the security's inception. Never a claim about how much history exists.
      providerStale: payload?.meta?.providerStale === true,
      earliest: payload?.meta?.earliest ?? null,
      priceContinuity: !intraday ? payload?.meta?.priceContinuity ?? null : null,
      error: payload?.error ? String(payload.error) : null,
    },
  };
}

// The exchange calendar day, in market time. Every viewer sees the same boundary regardless of where
// they are, which is the only way a session-anchored figure can agree between two people.
const ET_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

/**
 * The session-boundary function for VWAP and anything else that resets each day.
 *
 * Returns null for a daily timeframe: a daily bar already spans a whole session, so there is no
 * boundary to find and a session-anchored indicator is not meaningful.
 *
 * The boundary is the ET CALENDAR DAY, not the 09:30 open. When the chart is showing extended hours,
 * the 04:00 pre-market bars belong to that day's session and are included — which is what a platform
 * anchored at 04:00 shows. When the chart is showing the regular session, those bars are not in the
 * data at all, so the same rule anchors at 09:30 without needing a second code path.
 */
export function sessionKeyFor(timeframeId) {
  if (!isIntraday(timeframeId)) return null;
  return (bar) => (typeof bar.time === 'number' ? ET_DAY.format(new Date(bar.time * 1000)) : String(bar.time));
}

/**
 * REALTIME.
 *
 * There is no streaming market-data source in this codebase: no WebSocket, no SSE, no push. The
 * intraday endpoint is a cached REST read of 15-minute-delayed Polygon aggregates. So the honest
 * refresh model is polling, and this is the one place that decides how often.
 *
 * Polling a delayed feed faster than the delay buys nothing but load, so the interval is tied to the
 * bar size rather than to how live the chart should feel. Returns null when there is nothing worth
 * re-fetching — a five-year daily chart does not change during a session.
 */
// ⚠️ THE POLL TRACKS THE PRICE, NOT THE BAR WIDTH.
//
// This was `max(60s, barSeconds)`, which polled the 15-minute chart every FIFTEEN MINUTES. That is
// the right cadence for "has a new bar closed" and the wrong one for "what is the current bar
// doing" — and it was the client half of the missing forming candle: the 15m bucket forming at
// 08:45 could not appear until the next poll, however fresh the server was.
//
// A forming bucket updates continuously whatever its width, so every intraday interval polls on
// the same clock. 60s is chosen against the SERVER cache (30s during live hours): fast enough that
// the visible candle is never more than about a minute and a half behind, slow enough that a chart
// left open costs one request a minute. Upstream cost does not scale with viewers — the server
// cache collapses them onto one vendor call per symbol+interval per TTL.
const INTRADAY_POLL_MS = 60_000;

export function refreshIntervalMs(timeframeId) {
  const tf = timeframe(timeframeId);
  if (!tf || tf.kind !== 'intraday') return null;
  return INTRADAY_POLL_MS;
}

/**
 * Fold a freshly fetched bar list into the one already drawn, returning only what changed.
 *
 * This is what makes a refresh incremental: Lightweight Charts' `update()` redraws a single bar,
 * where `setData()` rebuilds the series and throws away the user's zoom and pan. Returns the bars to
 * update in order, or null when the shape changed enough that a full reset is the honest answer.
 */
export function diffBars(prev, next) {
  if (!Array.isArray(prev) || !prev.length || !Array.isArray(next) || !next.length) return null;
  const prevLast = prev[prev.length - 1];
  const firstChanged = next.findIndex((b) => b.time > prevLast.time);
  // The tail bar can also move: the current session's candle updates in place until it closes.
  const tailUpdated = next.find((b) => b.time === prevLast.time);
  const appended = firstChanged >= 0 ? next.slice(firstChanged) : [];
  if (!tailUpdated && !appended.length) return null;           // nothing new
  if (next[0].time !== prev[0].time) return null;              // the window moved: reset, do not patch
  const changed = [];
  if (tailUpdated && (tailUpdated.close !== prevLast.close || tailUpdated.high !== prevLast.high
    || tailUpdated.low !== prevLast.low || tailUpdated.volume !== prevLast.volume)) changed.push(tailUpdated);
  changed.push(...appended);
  return changed.length ? changed : null;
}
