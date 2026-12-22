'use client';
import TickerAuthLink from '../TickerAuthLink';
import { buildDailyResearch } from '../../lib/chart/daily-research.mjs';
import { Fragment, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useTheme, useRealtimeQuotes, isRealtimeQuote } from '../../lib/cp-shared';
import {
  DEFAULT_TIMEFRAME, timeframe, timeframesByGroup, unavailableReason, isIntraday,
  supportsExtendedHours, barsUrl, normalizeBars, refreshIntervalMs, diffBars, isValidSymbol, initialBarsFor,
  sessionKeyFor, isPublicDailyBarsUrl,
} from '../../lib/chart/chart-source.mjs';
import { chartOptions, palette, indicatorColor, CHART_ATTRIBUTION, CHART_ATTRIBUTION_HREF } from '../../lib/chart/chart-theme.mjs';
import { createSessionShading } from '../../lib/chart/session-shading.mjs';
import {
  MAX_COMPARE, COMPARE_SCALE_ID, compareColor, comparePercentSeries, basePercentSeries,
  compareLegend, formatPercent, refusalText, addCompare, removeCompare, normaliseCompareList,
} from '../../lib/chart/chart-compare.mjs';

/**
 * ONE DOWNLOAD PER UNDERLYING SERIES, shared across the intervals folded from it.
 *
 * 1W, 1M, 3M and 1Y all request the same thing — the security's full daily history — and differ only
 * in how `normalizeBars` folds it. Without this, walking along the timeframe row would re-download
 * eleven thousand daily candles four times over.
 *
 * Keyed on the URL, so it reuses a payload only when the request is genuinely identical, and never
 * across symbols. Short-lived and capped: this is a tab-local convenience, not a data store, and the
 * live-bar refresh path deliberately bypasses it.
 */
const PAYLOAD_TTL_MS = 5 * 60 * 1000;
const PAYLOAD_MAX = 8;
const payloadCache = new Map();   // url -> { at, json }

async function fetchPayload(url, { fresh = false } = {}) {
  // Daily history is identical for every access tier. Intraday history is not: never reuse a
  // prior authenticated payload after a sign-out or entitlement change.
  const publicDaily = isPublicDailyBarsUrl(url);
  if (publicDaily && !fresh) {
    const hit = payloadCache.get(url);
    if (hit && Date.now() - hit.at < PAYLOAD_TTL_MS) return hit.json;
  }
  const r = await fetch(url, { cache: 'no-store' });
  const json = await r.json();
  // A failed or empty payload is not worth remembering; caching it would pin the error for a while.
  if (publicDaily && r.ok && json && !json.error) {
    payloadCache.set(url, { at: Date.now(), json });
    if (payloadCache.size > PAYLOAD_MAX) payloadCache.delete(payloadCache.keys().next().value);
  }
  return json;
}
import { INDICATORS, computeIndicator, indicatorLabel, indicatorAvailability,
  seriesColorValue, primaryColorValue,
} from '../../lib/chart/chart-indicators.mjs';
import { resolvePaneShares, applyPaneShares, readPaneShares, manualPaneChanges } from '../../lib/chart/chart-panes.mjs';
import {
  loadIndicators, saveIndicators, loadView, saveView, DEFAULT_VIEW, DEFAULT_ACTIVE,
  loadToolDefaults, saveToolDefaults, rememberToolDefaults,
  // ⚠️ THE SAME COERCION THE STORED PAYLOAD GOES THROUGH, reused for the indicator ids a shared
  // link carries — so a hand-edited URL cannot introduce an indicator the registry does not
  // declare, a parameter it refuses or a colour it cannot resolve.
  __coerceInstance,
} from '../../lib/chart/chart-settings.mjs';
import { loadDrawings, saveDrawings } from '../../lib/chart/chart-drawing-store.mjs';
import { setChartScope, currentChartScope } from '../../lib/chart/chart-scope.mjs';
import { useUser } from '@clerk/nextjs';
import {
  DEFAULT_STYLE, sanitizeStyle, cloneDrawing, moveDrawing, createDrawing, reorderDrawing,
} from '../../lib/chart/chart-drawings.mjs';
import { emptyHistory, record, undo, redo, canUndo, canRedo } from '../../lib/chart/chart-history.mjs';
import { composeExport, captionFor, exportFilename } from '../../lib/chart/chart-export.mjs';
// ── THE SOCIAL SHARE CARD ──────────────────────────────────────────────────
// A DIFFERENT OBJECT FROM "Save chart image…", which is why it is a separate module rather than a
// flag on composeExport: that export is the picture at the size it is on screen, and this is a
// fixed-size branded card carrying the symbol, the company, the price basis and the chart's
// configuration. Both capture the SAME pixels — chart.takeScreenshot() plus our drawing overlay —
// so the card can never show a chart the reader was not looking at.
import {
  priceSummary, chartStateLines, chartShareUrl, barDateIso, shareFrame,
} from '../../lib/chart/chart-share.mjs';
import ChartShareCard from './ChartShareCard';
import {
  resolveTypedTimeframe, shouldOpenQuickTimeframe, shouldOpenSymbolSearch, isTypingTarget, QUICK_TIMEFRAME_TIMEOUT_MS,
} from '../../lib/chart/chart-quick-timeframe.mjs';
import IndicatorBrowser from './IndicatorBrowser';
import { Dropdown, MenuItem, MenuLabel, Popover, ToolButton, VectorIcon } from './ChartUI';
import SymbolSearch from './SymbolSearch';
import ChartLegend from './ChartLegend';
import DrawingManager from './DrawingManager';
import DrawingSettings from './DrawingSettings';
import { CHART_TYPES, chartTypeOf } from '../../lib/chart/chart-types.mjs';
import DrawingLayer from './DrawingLayer';
import DrawingToolbar from './DrawingToolbar';
import { barsKey, getBars, putBars } from '../../lib/chart/chart-bar-cache.mjs';
import TickerNewsBody from '../terminal/TickerNews';
import EvidenceCard from './EvidenceCard';
import EvidenceMarkerLegend from './EvidenceMarkerLegend';
import { buildEvidenceMarkers, evidenceAtBar, TIER_SIZE, barEpoch, layoutMarkerLabels, evidenceLegendInline } from '../../lib/chart/evidence-markers.mjs';
// ⚠️ THE EXPORT'S LABELS ONLY. The live marker policy — shapes, sides, colours, sizes, the promoted
// text — is evidence-markers.mjs's and is untouched; this adds words to the IMAGE, where there is
// no hover to explain an arrow. See share-marker-labels.mjs.
import { planShareLabels, shareLegend } from '../../lib/chart/share-marker-labels.mjs';
// The chart's own shareable URL: state encoded into a path, so the file-based opengraph-image for
// that route can read it. See chart-share-link.mjs for why a query string cannot work.
import { encodeChartState } from '../../lib/chart/chart-share-link.mjs';
import {
  defaultVisibility, loadVisibility, saveVisibility, filterEvidence,
  allFamiliesOn, visibleFamilyCount,
} from '../../lib/chart/evidence-visibility.mjs';
import DrawingRail from './DrawingRail';
import ChartMenu, { viewMenuItems, evidenceMenuItems } from './ChartMenu';

// CATALYST PIT PRICE CHART — TradingView Lightweight Charts v5, on our own licensed data.
//
// The chart knows nothing about vendors. It asks chart-source for a URL, hands back the payload for
// normalisation, and draws what it gets; swapping the market-data provider is an edit in that module
// and not in this file. See src/lib/chart/chart-source.mjs.
//
// STRUCTURED FOR WHAT COMES NEXT. Series are created through addOverlay/removeOverlay against a
// registry of pure indicator functions, and Lightweight Charts v5 panes are addressable by index, so
// SMA/EMA/VWAP land on the price pane and RSI/MACD/ATR get their own without this component
// changing shape. Drawing tools attach to the same chart instance through its plugin API.

// US Eastern for every viewer: a market chart is read in market time, not the reader's.
const ET_HHMM = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const ET_FULL = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const businessDayToDate = (t) => (t && typeof t === 'object')
  ? new Date(Date.UTC(t.year, t.month - 1, t.day))
  : (typeof t === 'string' ? new Date(`${t}T00:00:00Z`) : null);
const fmtTime = (time, intraday) => {
  if (intraday && typeof time === 'number') return `${ET_FULL.format(new Date(time * 1000))} ET`;
  const d = businessDayToDate(time);
  return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
};
// The other granularities the time axis asks for, all in market time for the same reason.
const ET_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' });
const ET_MONTH = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short' });
const ET_YEAR = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric' });
const ET_HMS = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

/**
 * A TIME-AXIS LABEL, AT THE GRANULARITY THE AXIS ASKED FOR.
 *
 * ⚠️ THE OLD FORMATTER IGNORED THE ONE ARGUMENT THAT MATTERS. It was
 *
 *     (t) => (typeof t === 'number' ? ET_HHMM.format(new Date(t * 1000)) : null)
 *
 * so every tick on an intraday chart came out as a time of day — including the ticks Lightweight
 * Charts had chosen to be a DAY, a MONTH or a YEAR boundary. Scroll an intraday chart across several
 * sessions and the axis read 09:30 … 09:30 … 09:30, with nothing to say which day any of them was.
 * `tickMarkType` is exactly how the library says "this one is a day transition"; it was thrown away.
 *
 * ⚠️ AND IT STILL DOES NOT DECIDE HOW MANY TICKS THERE ARE. The library generates the ticks and their
 * weights from the visible range, the chart width and the bar spacing; this only renders the label for
 * one. Zooming in still produces finer marks and zooming out coarser ones, on every timeframe, with no
 * per-timeframe special case anywhere.
 *
 * A non-numeric time is a daily/business-day bar. Those return null so the library's own formatter
 * handles them — it already prints the month-and-year landmarks a daily chart wants, and it cannot be
 * shifted by a timezone because a business day has no time of day to shift.
 */
// Exported for verification only — the suite drives it with each TickMarkType the library can ask for.
export const tickLabel = (TickMarkType) => (t, tickMarkType) => {
  if (typeof t !== 'number') return null;          // business day → native formatting
  const d = new Date(t * 1000);
  switch (tickMarkType) {
    case TickMarkType.TimeWithSeconds: return ET_HMS.format(d);
    case TickMarkType.Time: return ET_HHMM.format(d);
    // ⚠️ THE ONE THAT WAS BROKEN: a day boundary inside an intraday chart.
    case TickMarkType.DayOfMonth: return ET_DAY.format(d);
    case TickMarkType.Month: return ET_MONTH.format(d);
    case TickMarkType.Year: return ET_YEAR.format(d);
    default: return null;
  }
};

/**
 * How much room the News drawer takes from the chart.
 *
 * ⚠️ ONE NUMBER, USED TWICE. The drawer's width and the chart's right inset must be the same value,
 * or the chart is resized to a width the drawer does not actually occupy — leaving either a gap or,
 * worse, candles still hidden underneath it.
 */
const NEWS_DRAWER_W = 320;

export default function CPChart({
  symbol,
  initialTimeframe = DEFAULT_TIMEFRAME,
  height = 0,            // floor only; the parent normally supplies the height
  showToolbar = true,
  transparent = false,
  onSymbolResolved = null,
  // WHO OWNS THE SYMBOL. Unset (the Terminal case) the chart owns it: the in-panel search changes
  // this panel and nothing else. Provided (the ticker page) the HOST owns it, because there the
  // symbol is the whole page — a chart quietly showing a different ticker from the headlines and
  // financials around it would be worse than no search at all.
  onSymbolPick = null,
  // EVIDENCE TIMELINE. Canonical objects from the Market Evidence Engine, already classified,
  // deduped and integrity-checked. The chart does NOT fetch them and does NOT interpret them — the
  // host owns the query so the chart stays a renderer, and so the timeline and What Changed can
  // never disagree about what a filing means.
  evidence = null,
  // ⚠️ THE COMPANY NAME IS THE HOST'S TO KNOW, NOT THE CHART'S. CPChart is a renderer: it holds
  // bars, not a security master, and the ticker page already has the resolved name beside the
  // headlines. Passed in rather than fetched here, and OMITTED from the share card when absent —
  // a Terminal panel has no name to give and must not invent one.
  company = null,
  // Seeds the chart from a shared link: { tf, compare[], indicators[], evidenceOn, newsOn,
  // chartType }. Absent (the Terminal case, and an ordinary visit) nothing changes and the
  // reader's own saved settings are used exactly as before.
  initialShared = null,
  onDailyResearch = null, // optional ticker-page snapshot, same completed 1D bars
  preferenceSlot = null, // immutable per mounted workspace panel; original ticker preference keys otherwise
  refreshEnabled = true, // only the selected workspace panel polls; regular ticker behavior unchanged
  onTimeframeChange = null,

}) {
  const theme = useTheme();
  const [tf, setTf] = useState(initialTimeframe);
  useEffect(() => { onTimeframeChange?.(tf); }, [tf, onTimeframeChange]);

  /**
   * THE SYMBOL THIS PANEL IS SHOWING.
   *
   * Local state seeded from the prop, NOT the prop itself, so the in-chart symbol search can put
   * this panel on a different ticker from the rest of the workspace without navigating the app or
   * republishing to the Terminal symbol bus. A selection arriving from OUTSIDE still wins: when the
   * prop changes, link groups and click-to-load behave exactly as they did.
   */
  const [sym, setSym] = useState(symbol);
  useEffect(() => { setSym(symbol); }, [symbol]);

  const [status, setStatus] = useState('loading');   // loading | ready | empty | error | gated
  // ⚠️ "CHART DATA UNAVAILABLE" WAS A FALSE STATEMENT ON EVERY INTRADAY REQUEST FROM A FREE READER.
  //
  // /api/chart-intraday answers an unentitled request with 403 and a body that says exactly what
  // happened — `error: 'pro_required'`, `reason: 'intraday_chart'`, and `allowedIntervals` naming
  // the eight daily-and-longer intervals that ARE free. The client read none of it: the 403 fell
  // through to the generic error state, so a reader who clicked 5m was told the data did not exist.
  // It does exist; it is a Pro entitlement. Telling them the truth is both more honest and the
  // highest-intent moment in the product to offer the upgrade.
  const [gate, setGate] = useState(null);            // { reason, allowed[] } | null
  const [meta, setMeta] = useState(null);
  /**
   * THE LEGEND READOUT. One object, set once per crosshair move rather than three separate
   * setStates — a crosshair fires on every pointer move and three renders per move is three times
   * the work for one visual result.
   *
   * `cursor` is what the pointer is over; `tail` is the last bar, which is what the legend shows
   * when the pointer is off the chart. Both carry the PREVIOUS close, because change and percent
   * are measured against it.
   */
  const [cursor, setCursor] = useState(null);
  const [tail, setTail] = useState(null);
  // True when the user has scrolled back in time, which is when an offer to jump to the latest bar
  // is useful and not before.
  const [scrolledBack, setScrolledBack] = useState(false);
  const [focusIndicator, setFocusIndicator] = useState(null);
  const [managerOpen, setManagerOpen] = useState(false);
  // The right-click menu's position, in VIEWPORT coordinates, or null when it is closed. The
  // position IS the open state: a context menu without a point has nowhere to be.
  const [menuAt, setMenuAt] = useState(null);
  // The price-scale menu is a SECOND menu at the same cursor: right-clicking the scale asks about
  // the scale, not about the chart, which is what every platform does.
  const [scaleMenuAt, setScaleMenuAt] = useState(null);
  // A note being written, or edited. { points } while new, { id } while editing.
  const [noteDraft, setNoteDraft] = useState(null);
  const [noteText, setNoteText] = useState('');
  // Bumped on Escape, which tells the drawing layer to drop a measurement or a half-placed shape.
  const [clearSignal, setClearSignal] = useState(0);
  /**
   * TYPE-A-TIMEFRAME. `null` when closed; otherwise what has been typed so far plus any refusal to
   * show. The box is the only place raw digits are captured, and it opens only when the keystroke
   * was not already going to a field that wanted it.
   */
  const [quickTf, setQuickTf] = useState(null);
  // {text,n} — the letter that started a type-to-search, and a counter so the same first
  // letter twice in a row still re-opens the box. Null until the first keystroke.
  const [symbolSeed, setSymbolSeed] = useState(null);
  /**
   * WHAT EACH TOOL WAS LAST USED WITH.
   *
   * Drawing a second trend line should not mean choosing the colour, the width and the extensions
   * again. Read on mount like the rest of the saved state, updated whenever a drawing's settings
   * change, and applied to the next drawing of that type. Keyed by tool, so editing a Fibonacci's
   * levels never changes what a rectangle looks like.
   */
  // ── ⚠️ WHOSE CHART IS THIS ────────────────────────────────────────────────
  //
  // Chart state used to be read once on mount from a browser-global key, which meant two things
  // went wrong together: the KEY belonged to the device rather than the account, and the LOAD
  // never ran again. Sign out, sign into a second account on the same machine, and the chart —
  // still mounted, still holding the first account's React state — showed one customer's trend
  // lines and indicators to another.
  //
  // `scope` is the answer to "who is this", and it is a DEPENDENCY of every loader below. While
  // Clerk is still resolving it is null, the stores refuse to read or write, and the chart shows
  // defaults; the moment it resolves, everything reloads under the right namespace.
  const { isLoaded: authLoaded, user } = useUser();
  const [scope, setScope] = useState(() => currentChartScope());
  const requestScope = !authLoaded ? null : (user?.id ? 'u:' + user.id : 'anon');
  const requestScopeRef = useRef(requestScope);
  requestScopeRef.current = requestScope;
  useEffect(() => {
    const { scope: next, changed } = setChartScope(user?.id ?? null, { resolved: authLoaded });
    if (changed || next !== scope) setScope(next);
  }, [authLoaded, user?.id, scope]);

  const [toolDefaults, setToolDefaults] = useState({});
  // ⚠️ KEYED ON SCOPE, NOT ON MOUNT. Same for every loader below it.
  useEffect(() => { setToolDefaults(loadToolDefaults(preferenceSlot)); }, [scope]);
  // Saved selections are read once on mount rather than at module scope: localStorage does not exist
  // during server rendering, and reading it in the initial state would make the first client render
  // disagree with the server's.
  const [active, setActive] = useState([]);
  const [indicatorLegend, setIndicatorLegend] = useState([]);

  // View options and drawings, both persisted. Loaded on mount for the same reason the indicators
  // are: localStorage does not exist during server rendering.
  const [view, setView] = useState(DEFAULT_VIEW);
  // ── SYMBOL COMPARISON ───────────────────────────────────────────────────────
  //
  // The list, each symbol's bars, and the legend rows the reader sees — including the rows for
  // symbols that could NOT be compared, which is the part a comparison feature usually omits.
  //
  // ⚠️ THE LIST IS RE-NORMALISED AGAINST THE CURRENT SYMBOL, NOT JUST LOADED. The same saved view
  // is used on every ticker page, so a layout saved while reading AAPL carries MSFT — and opening
  // it on MSFT would otherwise draw MSFT against itself, a flat 0% line presented as a comparison.
  const [compare, setCompare] = useState([]);
  const [compareRows, setCompareRows] = useState([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareDraft, setCompareDraft] = useState('');
  const compareBarsRef = useRef(new Map());        // SYMBOL -> normalised bars
  const compareRef = useRef([]);
  const compareRowsRef = useRef([]);
  useEffect(() => { compareRef.current = compare; }, [compare]);
  useEffect(() => { compareRowsRef.current = compareRows; }, [compareRows]);
  const [drawings, setDrawings] = useState([]);
  const [activeTool, setActiveTool] = useState(null);
  /**
   * THE SELECTION IS A LIST, not an id.
   *
   * Shift-clicking adds to it, the object tree can select several, and a drag moves all of them at
   * once. Everything that used to act on "the selected drawing" now acts on the list, which is what
   * makes a bulk action a single change — and therefore a single undo step.
   */
  const [selectedIds, setSelectedIds] = useState([]);
  const [settingsId, setSettingsId] = useState(null);
  const [drawStyle, setDrawStyle] = useState(DEFAULT_STYLE);
  const [fullscreen, setFullscreen] = useState(false);
  const [chartReady, setChartReady] = useState(0);   // bumps when the chart instance exists
  // The evidence card: { items, x, y } for the marker the user clicked, or null.
  const [markerDetail, setMarkerDetail] = useState(null);
  /** The transient one, shown while the pointer is over a bar that carries evidence. */
  const [markerHover, setMarkerHover] = useState(null);
  // Read inside the chart's own subscription, which is created once and must not close over stale state.
  const pinnedRef = useRef(false);
  pinnedRef.current = !!markerDetail;
  /**
   * RESPONSIVE ON THE CHART'S OWN WIDTH, not the viewport.
   *
   * A Terminal panel is resized independently of the window, so a media query would report "desktop"
   * for a 280px-wide panel. Measuring the element is the only thing that answers the real question:
   * is there room for these controls?
   */
  const [toolbarWidth, setToolbarWidth] = useState(9999);
  // Two thresholds, both measured against the CHART's width rather than the window's. `narrow`
  // shrinks the wordy controls and collapses the drawing rail; `overflowed` is where even those no
  // longer fit, and the lower-priority controls move into the ⋯ menu.
  /**
   * ⚠️ THE THRESHOLD IS THE COST OF WHAT IS ACTUALLY RENDERED, NOT A CONSTANT.
   *
   * It was a flat 460px, chosen when the toolbar carried Indicators and Evidence. Two things made
   * that wrong. News was added, so the real cost went up — and Evidence is only rendered when the
   * host SUPPLIES evidence, which the Terminal's chart does not, so on the surface where the
   * complaint came from the toolbar was being measured against 86px it was never going to spend.
   * The result was word labels collapsing to bare glyphs at widths where all three would have fit
   * comfortably: "Indicators 4" beside an unreadable ▤.
   *
   * So the cost is added up from the controls that will exist. A control that is not rendered does
   * not reserve room, which is the whole difference between measuring the toolbar and guessing it.
   */
  // ⚠️ share IS IN THIS MAP, AND LEAVING IT OUT WOULD HAVE BEEN THE SAME BUG TWICE. The toolbar
  // decides how many labelled buttons fit by adding these widths up; a new button that is not
  // counted makes the row overflow before `narrow` or `overflowed` notice, which is exactly how
  // Politicians and Institutions ended up clipped outside the clip rect and unclickable.
  const ACTION_W = { indicators: 92, evidence: 86, news: 72, share: 74 };
  /** Symbol, timeframe, chart type and the right-hand group — present at every width. */
  const TOOLBAR_FIXED_W = 238;
  const hasEvidence = Array.isArray(evidence) && evidence.length > 0;
  const labelledCost = TOOLBAR_FIXED_W + ACTION_W.indicators + ACTION_W.news + ACTION_W.share
    + (hasEvidence ? ACTION_W.evidence : 0);
  const showEvidenceLegend = Array.isArray(evidence);
  const inlineEvidenceLegend = showEvidenceLegend && evidenceLegendInline(toolbarWidth, labelledCost);
  const narrow = toolbarWidth < labelledCost;
  const overflowed = toolbarWidth < 330;
  const [browserOpen, setBrowserOpen] = useState(false);

  // Derived BEFORE the refs below, which read chartType during their own initialisation.
  const intraday = isIntraday(tf);
  const chartType = view.chartType;
  const extended = view.extended;

  const hostRef = useRef(null);
  const lwcRef = useRef(null);
  const chartRef = useRef(null);
  const priceRef = useRef(null);
  const volumeRef = useRef(null);
  const overlaysRef = useRef([]);            // every indicator series currently on the chart

  // ── evidence markers ───────────────────────────────────────────────────────
  // THE LIFECYCLE PROBLEM, STATED: draw() removes the price series and builds a new one on every
  // redraw. In Lightweight Charts v5 a SeriesMarkers plugin is OWNED BY ITS SERIES and dies with
  // it, so a plugin handle captured before a redraw is a handle to a destroyed object. Calling
  // setMarkers() on it is at best a no-op and at worst throws.
  //
  // The fix is to make the plugin's validity a question we can always answer: remember WHICH SERIES
  // the plugin was attached to. If that is not the series currently on the chart, the plugin is
  // gone and we build a new one. That single identity check covers every case the brief lists —
  // redraw, ticker switch, timeframe switch, chart-type change — without any of them being
  // special-cased, and makes attaching to a destroyed series structurally impossible.
  const markersApiRef = useRef(null);        // the SeriesMarkers plugin handle
  const shadingRef = useRef(null);           // the extended-hours background primitive
  const markersSeriesRef = useRef(null);     // the series that handle belongs to
  const evidenceRef = useRef([]);            // current canonical evidence
  const markerMapRef = useRef(new Map());    // groupKey -> evidence[], for the detail card
  const evidenceBuiltRef = useRef(null);     // the last buildEvidenceMarkers result, for the share card
  const markerLabelFrameRef = useRef(0);
  const markerLabelSignatureRef = useRef('');

  // Which evidence families are drawn. DISPLAY STATE ONLY — it filters the evidence already in
  // memory and never causes a fetch. Held in a ref as well as state because applyEvidenceMarkers
  // runs from draw(), outside the render that owns the state.
  const [evidenceVis, setEvidenceVis] = useState(defaultVisibility);
  const evidenceVisRef = useRef(evidenceVis);
  // key -> the indicator's FIRST plot, so the legend can read its value under the cursor. Kept in a
  // ref and not in state: it holds live series objects, which are not React data.
  const legendSeriesRef = useRef(new Map());
  // What the lower panes were last sized to — { keys, shares } — so a separator drag can be told
  // apart from the sizes the chart itself applied.
  const paneAppliedRef = useRef(null);
  const activeRef = useRef([]);
  const tfRef = useRef(initialTimeframe);
  const volumeOnRef = useRef(true);
  // Why Volume is not drawing, when it is on and cannot. Set during draw(), read by drawIndicators a
  // few lines later so the legend can say it — Volume is the chart's own series, so it has no overlay
  // entry of its own to carry the reason.
  const volumeReasonRef = useRef(null);
  const barsRef = useRef([]);
  /**
   * WHICH SYMBOL barsRef.current ACTUALLY DESCRIBES.
   *
   * ⚠️ WITHOUT THIS, "the bars in memory" AND "the symbol on screen" ARE DIFFERENT FACTS between a
   * ticker change and the moment its fetch resolves — and anything that writes to the bars during
   * that gap writes the new symbol's numbers into the old symbol's candles. The realtime overlay
   * did exactly that. The bars are replaced asynchronously; this says whose they are right now.
   */
  const barsSymRef = useRef(null);
  // The current symbol, readable from inside an async callback that closed over an older render.
  const symRef = useRef(null);
  /**
   * time -> index, rebuilt whenever the bars are.
   *
   * The crosshair handler needs the PREVIOUS bar's close on every pointer move, and it used to find
   * it by scanning the bar list backwards — five thousand comparisons per mouse move on a five-year
   * daily chart, for one number. Built once per load instead.
   */
  const barIndexRef = useRef(new Map());
  const kindRef = useRef('daily');
  const themeRef = useRef(theme);
  const typeRef = useRef(chartType);
  themeRef.current = theme;
  typeRef.current = chartType;
  activeRef.current = active;
  tfRef.current = tf;
  symRef.current = sym;

  const volumeOn = active.some((a) => a.id === 'volume');
  // Assigned AFTER the const it reads: a `const` is hoisted but not initialised, so touching it
  // above its declaration is a TDZ throw, not a stale value.
  volumeOnRef.current = volumeOn;

  // ⚠️ RELOADED WHEN THE ACCOUNT CHANGES, NOT ONLY ON MOUNT. The previous user's selections are
  // cleared before the next user's are read, so nothing carries across through React state even
  // though the component never unmounted.
  useEffect(() => {
    if (!scope) { setActive(DEFAULT_ACTIVE.map((d) => ({ ...d }))); setView({ ...DEFAULT_VIEW }); return; }
    setActive(loadIndicators(preferenceSlot));
    setView(loadView(preferenceSlot));
  }, [scope]);

  // DRAWINGS ARE PER SYMBOL: reloaded whenever the symbol changes, and the selection is dropped
  // because the drawing it referred to belongs to a different chart now.
  // ⚠️ SCOPE IS A DEPENDENCY ALONGSIDE THE SYMBOL. A drawing belongs to one account AND one
  // symbol; changing either has to reload, and an account change must not leave the outgoing
  // user's shapes on screen.
  useEffect(() => {
    setDrawings(scope ? loadDrawings(sym, preferenceSlot) : []);
    setSelectedIds([]);
    setActiveTool(null);
    // THE HISTORY IS PER SYMBOL. Undoing into a stack of another symbol's drawings would paste them
    // onto this chart, so the stack is dropped when the symbol changes rather than carried over.
    historyRef.current = emptyHistory();
    setHistTick((t) => t + 1);

    // ⚠️ THE PRICE SCALE IS PER SYMBOL AND NOTHING WAS RESETTING IT. draw() fits the TIME scale on
    // every load and never touches the price axis, so a range left over from the previous security
    // survived the switch — SPY's ~$770 axis with AAPL's ~$343 candles pinned to the bottom edge,
    // or off-screen entirely. Manual scaling turns autoScale off, and it stayed off across symbols
    // because nothing said the question had changed.
    //
    // Switching security is exactly the moment a retained range stops meaning anything, so
    // autoscale is restored here. It is not restored on a timeframe change or a refresh, where a
    // user's chosen range is still about the chart in front of them.
    try {
      chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
      setView((v) => (v.autoScale ? v : { ...v, autoScale: true }));
    } catch { /* chart not mounted yet — the first draw autoscales anyway */ }

    // The bars in memory still belong to the PREVIOUS symbol until the new fetch lands. Saying so
    // is what stops the realtime overlay writing this symbol's price into them.
    barsSymRef.current = null;
    // ⚠️ SCOPE IS HERE FOR THE SAME REASON sym IS: a different account is a different set of
    // drawings, and leaving the outgoing user's on screen is the bug this fix exists for.
  }, [sym, scope]);

  const drawingsDirty = useRef(false);
  useEffect(() => {
    if (!drawingsDirty.current) return;
    saveDrawings(sym, drawings, preferenceSlot);
  }, [drawings, sym]);

  /**
   * UNDO / REDO, per chart panel.
   *
   * The stack lives in a ref rather than in state so the undo and redo callbacks never change
   * identity — they are bound to the chart's keydown handler, and a callback that changed on every
   * edit would re-bind the listener on every edit. A counter bumps alongside it purely so the
   * toolbar buttons re-render enabled or disabled.
   *
   * Both refs mirror current state so a callback can read "what is on the chart right now" without
   * being rebuilt when it changes.
   */
  const drawingsRef = useRef([]);
  drawingsRef.current = drawings;
  const viewRef = useRef(view);
  viewRef.current = view;
  const selectedIdsRef = useRef([]);
  selectedIdsRef.current = selectedIds;
  const historyRef = useRef(emptyHistory());
  const [histTick, setHistTick] = useState(0);
  const bumpHistory = useCallback(() => setHistTick((t) => t + 1), []);

  /**
   * Every drawing change goes through here, which is what makes the history complete: create,
   * delete, move, resize, clone, lock, hide and restyle all land in one place.
   *
   * The tag coalesces a gesture — a drag passes one token for its whole duration, so the hundred
   * changes a pointer-move produces collapse into the single undo step a user expects.
   */
  const updateDrawings = useCallback((next, tag = null) => {
    drawingsDirty.current = true;
    const prev = drawingsRef.current;
    const resolved = typeof next === 'function' ? next(prev) : next;
    historyRef.current = record(historyRef.current, prev, tag);
    bumpHistory();
    setDrawings(resolved);
  }, [bumpHistory]);

  /**
   * Move the selected drawing by N screen pixels.
   *
   * Converted to a PRICE delta through the series' own scale, so a pixel means a pixel whatever the
   * chart is showing — and to a TIME delta through the bar list, because a horizontal nudge has to
   * land on a bar exactly as a drag does.
   *
   * Returns false when it could not act, so the key event falls through to whatever else wants it
   * rather than being silently swallowed.
   */
  const nudgeSelected = useCallback((key, steps) => {
    const series = priceRef.current;
    const chart = chartRef.current;
    // EVERY unlocked drawing in the selection moves, by one delta measured from the first — the same
    // rule a group drag follows, so the keyboard and the pointer agree.
    const ids = new Set(selectedIdsRef.current);
    const targets = drawingsRef.current.filter((x) => ids.has(x.id) && !x.locked);
    const target = targets[0];
    if (!series || !chart || !target) return false;

    if (key === 'ArrowUp' || key === 'ArrowDown') {
      // Price per pixel, read off the live scale rather than assumed.
      const mid = series.priceToCoordinate(target.points[0].price);
      if (mid == null) return false;
      const a1 = series.coordinateToPrice(mid);
      const a2 = series.coordinateToPrice(mid - steps);
      if (a1 == null || a2 == null) return false;
      const dPrice = (a2 - a1) * (key === 'ArrowUp' ? 1 : -1);
      updateDrawings((ds) => ds.map((x) => (ids.has(x.id) ? moveDrawing(x, { dPrice }) : x)), null);
      return true;
    }

    // HORIZONTAL NUDGE NEEDS A NUMERIC TIME. Daily bars carry a date string, which cannot take an
    // arithmetic delta — the same limitation a drag has, and moveDrawing refuses it there too.
    const list = barsRef.current;
    if (!list.length || typeof target.points[0].time !== 'number') return false;
    const i = list.findIndex((x) => x.time === target.points[0].time);
    if (i < 0) return false;
    const j = Math.max(0, Math.min(list.length - 1, i + (key === 'ArrowRight' ? steps : -steps)));
    const dTime = list[j].time - list[i].time;
    if (!dTime) return false;
    updateDrawings((ds) => ds.map((x) => (ids.has(x.id) ? moveDrawing(x, { dTime }) : x)), null);
    return true;
  }, [updateDrawings]);

  /**
   * Commit the note being written.
   *
   * An EMPTY note is not created, and clearing an existing one deletes it — a blank label on a chart
   * is an invisible object the user then has to hunt for in the object tree to get rid of.
   */
  const commitNote = useCallback(() => {
    const text = noteText.trim();
    if (noteDraft?.id) {
      if (text) updateDrawings((ds) => ds.map((d) => (d.id === noteDraft.id ? { ...d, text } : d)));
      else updateDrawings((ds) => ds.filter((d) => d.id !== noteDraft.id));
    } else if (noteDraft?.points && text) {
      const made = createDrawing('text', noteDraft.points, drawStyle, drawingsRef.current, { text });
      if (made) { updateDrawings([...drawingsRef.current, made]); setSelectedIds([made.id]); }
    }
    setNoteDraft(null); setNoteText('');
  }, [noteDraft, noteText, drawStyle, updateDrawings]);

  /** Replace the selection, or add to and remove from it when the gesture is additive. */
  const selectDrawing = useCallback((id, additive = false) => {
    setSelectedIds((prev) => {
      if (id == null) return [];
      if (!additive) return [id];
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  }, []);

  /** Move one drawing through the z-order. The array IS the order, so this is an array move. */
  const reorder = useCallback((id, where) => {
    updateDrawings((ds) => reorderDrawing(ds, id, where));
  }, [updateDrawings]);

  /**
   * A bulk action over the whole selection, applied as ONE change.
   *
   * That is the point: one call to updateDrawings means one history entry, so hiding nine drawings
   * is undone by one Ctrl+Z rather than nine.
   */
  const bulkAction = useCallback((what) => {
    const ids = new Set(selectedIdsRef.current);
    if (!ids.size) return;
    updateDrawings((ds) => {
      if (what === 'delete') return ds.filter((d) => !ids.has(d.id));
      if (what === 'front' || what === 'back') {
        // Applied one at a time in order so the group keeps its internal stacking rather than being
        // reversed by each move landing on top of the last.
        let out = ds;
        const ordered = ds.filter((d) => ids.has(d.id));
        for (const d of (what === 'front' ? ordered : [...ordered].reverse())) {
          out = reorderDrawing(out, d.id, what);
        }
        return out;
      }
      const patch = what === 'hide' ? { visible: false }
        : what === 'show' ? { visible: true }
          : what === 'lock' ? { locked: true }
            : what === 'unlock' ? { locked: false } : null;
      if (!patch) return ds;
      return ds.map((d) => (ids.has(d.id) ? { ...d, ...patch } : d));
    });
    if (what === 'delete') setSelectedIds([]);
  }, [updateDrawings]);

  /**
   * Save the chart as a PNG.
   *
   * Composes the library's own canvas with our drawing overlay and a caption — see chart-export.
   * NOTHING OUTSIDE THE CHART IS CAPTURED: not the Terminal panel's chrome, not other panels, not
   * the rest of the app. That is a privacy property as much as a tidiness one, because an exported
   * image is the thing that gets pasted into a chat.
   */
  const exportPng = useCallback(() => {
    const chart = chartRef.current;
    const host = hostRef.current;
    if (!chart || !host) return;
    let shot = null;
    try { shot = chart.takeScreenshot(); } catch { shot = null; }
    if (!shot) return;
    const overlay = host.parentElement?.querySelector('canvas[data-cp-drawings]') || null;
    const pal = palette(themeRef.current);
    const canvas = composeExport({
      chartCanvas: shot,
      overlayCanvas: overlay,
      width: host.clientWidth,
      height: host.clientHeight,
      caption: captionFor({
        symbol: sym,
        interval: timeframe(tf)?.label ?? tf,
        chartType: chartTypeOf(view.chartType).label,
        delayed: meta?.delayed === true,
      }),
      background: pal.background,
      textColor: pal.textStrong,
      subColor: pal.text,
      attribution: CHART_ATTRIBUTION,
    });
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = exportFilename(sym, timeframe(tf)?.short ?? tf);
      a.click();
      // Revoked on the next turn of the loop: revoking synchronously can beat the download in some
      // browsers and produce an empty file.
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }, 'image/png');
  }, [sym, tf, view.chartType, meta]);

  const undoDrawings = useCallback(() => {
    const r = undo(historyRef.current, drawingsRef.current);
    if (!r) return;
    historyRef.current = r.history;
    drawingsDirty.current = true;
    // The selection is dropped: the drawing it pointed at may not exist in the restored state.
    setSelectedIds([]);
    setDrawings(r.state);
    bumpHistory();
  }, [bumpHistory]);

  const redoDrawings = useCallback(() => {
    const r = redo(historyRef.current, drawingsRef.current);
    if (!r) return;
    historyRef.current = r.history;
    drawingsDirty.current = true;
    setSelectedIds([]);
    setDrawings(r.state);
    bumpHistory();
  }, [bumpHistory]);

  // Duplicating goes through cloneDrawing so the id rules stay in the drawing model, and the copy is
  // selected immediately — it sits exactly on the original, so the selection is what tells the user
  // which one their next drag will move.
  const duplicateDrawing = useCallback((id) => {
    setDrawings((ds) => {
      const src = ds.find((d) => d.id === id);
      const copy = src ? cloneDrawing(src, ds) : null;
      if (!copy) return ds;
      drawingsDirty.current = true;
      setSelectedIds([copy.id]);
      return [...ds, copy];
    });
  }, []);

  const viewDirty = useRef(false);
  useEffect(() => {
    if (!viewDirty.current) return;
    saveView(view, preferenceSlot);
  }, [view]);
  const patchView = useCallback((next) => { viewDirty.current = true; setView((v) => ({ ...v, ...next })); }, []);

  // ⚠️ THE STORED LIST IS NEVER USED AS STORED. It is re-validated against the symbol on screen
  // every time either changes: chart-settings checks the SHAPE of each entry (it builds an API
  // request), and this checks its MEANING (a security cannot be compared with itself). Reading the
  // list straight out of storage is how a saved AAPL layout draws a flat 0% "MSFT vs MSFT" line.
  useEffect(() => {
    setCompare((cur) => {
      const next = normaliseCompareList(view.compare, sym);
      return next.length === cur.length && next.every((s, i) => s === cur[i]) ? cur : next;
    });
  }, [view.compare, sym]);

  const setCompareList = useCallback((next) => {
    setCompare(next);
    viewDirty.current = true;
    setView((v) => ({ ...v, compare: next }));
  }, []);

  /**
   * STABLE IDENTITIES for the props handed to the memoised children.
   *
   * The crosshair sets state on every pointer move, so this component re-renders constantly; an
   * inline arrow prop would be a new function each time and would defeat the memo on the drawing
   * rail and the drawing layer entirely.
   *
   * DECLARED AFTER patchView, AND THAT ORDERING IS load-bearing. A hook's dependency array is
   * evaluated EAGERLY during render, so listing `patchView` above its own `const` threw
   * "Cannot access 'patchView' before initialization" on the very first render — taking the whole
   * chart, and therefore the whole Terminal, into the error boundary. The callback bodies would have
   * been fine, because those only run later; it is the dependency array that reaches the temporal
   * dead zone.
   */
  const toggleShowDrawings = useCallback(() => patchView({ showDrawings: !viewRef.current.showDrawings }), [patchView]);
  const openManager = useCallback(() => setManagerOpen(true), []);
  const openSettingsFor = useCallback((id) => setSettingsId(id), []);
  const requestNote = useCallback((points, at) => { setNoteDraft({ points, at }); setNoteText(''); }, []);

  // Style edits apply to the SELECTION when there is one, and otherwise set the style of the next
  // drawing — which is how every charting tool behaves and avoids a separate edit mode.
  const applyStyle = useCallback((patch) => {
    setDrawStyle((prev) => {
      const next = sanitizeStyle({ ...prev, ...patch });
      // A style chosen with a tool armed is that tool's style from now on — the same rule the
      // settings dialog follows, so the two cannot disagree about what "last used" means.
      if (activeTool) {
        setToolDefaults((prevMap) => {
          const map = rememberToolDefaults(prevMap, { type: activeTool, style: next });
          saveToolDefaults(map, preferenceSlot);
          return map;
        });
      }
      // Restyling applies to EVERY selected drawing, in one change — recolouring six lines is one
      // action and one undo step, not six.
      if (selectedIds.length) {
        const ids = new Set(selectedIds);
        updateDrawings((ds) => ds.map((d) => (ids.has(d.id) ? { ...d, style: next } : d)));
      }
      return next;
    });
  }, [selectedIds, updateDrawings, activeTool]);

  // EVERY path that changes drawings goes through updateDrawings, or it is not in the history.
  // These two used to call setDrawings directly, which meant a delete could not be undone at all.
  /**
   * WHERE THE SELECTION IS ON SCREEN, reported by the drawing layer after each paint.
   *
   * ⚠️ THE CHART DOES NOT COMPUTE THIS. Only the layer holds the projection, and a second one here
   * would be a second opinion about where a drawing is — wrong on exactly the frames that matter,
   * during a drag or a zoom. Null whenever nothing is selected, which is also what hides the bar.
   */
  /**
   * THE CHART'S OWN NEWS DRAWER.
   *
   * ⚠️ A SIBLING OVERLAY, NOT A REPLACEMENT. The chart host stays mounted underneath the whole time
   * — opening and closing this never unmounts the Lightweight Charts instance, so the candles, the
   * indicators, the drawings, the interval and the zoom are all exactly where they were. A drawer
   * that swapped out the chart would have to rebuild every one of those on close.
   */
  const [newsOpen, setNewsOpen] = useState(false);
  // ⚠️ CLOSED WHEN THE SYMBOL CHANGES ON ITS OWN. A drawer left open across a symbol switch is
  // fine — it re-points, which is what a trader wants — but it must never be left open showing a
  // ticker the chart is no longer on, which the body's own render guard also refuses.
  useEffect(() => { if (!sym) setNewsOpen(false); }, [sym]);

  const [selBox, setSelBox] = useState(null);

  /**
   * ONE DISMISSAL PATH FOR EVERY PIECE OF SELECTED-DRAWING UI.
   *
   * The toolbar and its colour popover are not two problems. The popover renders inside the toolbar, so
   * unmounting the toolbar unmounts the portal in the same commit — which is why this clears STATE rather
   * than asking each control to close itself. Nothing here waits for a pointerdown, a visualViewport
   * event or an observer callback to tidy up afterwards.
   */
  const dismissDrawingUI = useCallback(() => {
    setSelBox(null);
    setSelectedIds([]);
  }, []);

  /**
   * OUTER SCROLL DISMISSES THE DRAWING UI; CHART INTERACTION DOES NOT.
   *
   * ⚠️ WHY LISTENING ON window WAS NOT ENOUGH, ON ANY PLATFORM. A `scroll` event does not bubble. It is
   * dispatched at the element that scrolled, and it reaches window only if window IS that element — the
   * document scrolling. Capture phase does deliver an ancestor's scroll to a window listener, but only
   * for elements in that propagation path, and the two previous attempts leaned on window and
   * visualViewport to infer scrolling they could not actually observe. Whichever container the mobile
   * layout scrolls, neither was hearing it.
   *
   * So the listener goes where the scrolling happens: walk up from the chart's own host through every
   * ancestor, and bind to each one, plus the document and window as the outer fallbacks. That is
   * structural — it does not care which element the layout chose to make scrollable, or which platform
   * chose it.
   *
   * ⚠️ THE EXCEPTION IS BY ORIGIN, NOT BY PLATFORM. A scroll whose target is the chart host or anything
   * inside it belongs to the chart, so it is ignored: pan, pinch, wheel zoom, dragging a drawing and
   * selecting one all stay working. Everything else is the page moving out from under the chart.
   */
  useEffect(() => {
    if (!selBox) return undefined;
    const host = hostRef.current;
    if (!host) return undefined;

    const onScroll = (e) => {
      // A scroll from the chart's own surface is chart interaction, not the page leaving.
      const t = e.target;
      if (t === host || (t && typeof t.contains === 'function' && host.contains(t))) return;
      // A canvas or element inside the chart that is not an ancestor of the host either.
      if (t instanceof Node && host.contains(t)) return;
      dismissDrawingUI();
    };

    // Every ancestor between the chart and the document, then the document and window.
    const targets = [];
    for (let el = host.parentElement; el; el = el.parentElement) targets.push(el);
    if (typeof document !== 'undefined') targets.push(document);
    targets.push(window);

    const opts = { capture: true, passive: true };
    for (const t of targets) t.addEventListener('scroll', onScroll, opts);
    return () => { for (const t of targets) t.removeEventListener('scroll', onScroll, opts); };
  }, [selBox, dismissDrawingUI]);

  // Symbol and timeframe changes take the floating controls with them — the drawing they described
  // either no longer exists or is no longer the one on screen.
  useEffect(() => { dismissDrawingUI(); }, [sym, tf, dismissDrawingUI]);

  /**
   * A patch to the single selected drawing, through the history like every other change.
   *
   * ⚠️ NOT setDrawings. A lock, a label or a hide made outside updateDrawings would not be undoable,
   * which is the defect that once made delete permanent.
   */
  const patchSelected = useCallback((patch) => {
    const ids = new Set(selectedIdsRef.current);
    if (!ids.size) return;
    updateDrawings((ds) => ds.map((d) => (ids.has(d.id) ? { ...d, ...patch } : d)));
  }, [updateDrawings]);

  const deleteSelected = useCallback(() => {
    if (!selectedIds.length) return;
    const ids = new Set(selectedIds);
    updateDrawings((ds) => ds.filter((d) => !ids.has(d.id)));
    setSelectedIds([]);
  }, [selectedIds, updateDrawings]);

  const clearAllDrawings = useCallback(() => {
    // Through updateDrawings, so "delete all" is one undo away — which is exactly the action a user
    // is most likely to want back.
    updateDrawings([]);
    setSelectedIds([]);
  }, [updateDrawings]);

  // Persist whatever the user lands on. Skips the pre-load empty state so a first paint cannot
  // overwrite a saved set with nothing.
  const persisted = useRef(false);
  useEffect(() => {
    if (!persisted.current) { if (active.length) persisted.current = true; return; }
    saveIndicators(active, preferenceSlot);
  }, [active]);

  // ── draw the cached bars in the currently selected shape ──
  const draw = useCallback(() => {
    const chart = chartRef.current, lwc = lwcRef.current;
    if (!chart || !lwc) return;
    const bars = barsRef.current;
    const p = palette(themeRef.current);

    if (priceRef.current) {
      chart.removeSeries(priceRef.current);
      priceRef.current = null;
      // The markers plugin belonged to that series and has just died with it. Forgetting the handle
      // here is what stops a later setMarkers() from touching a destroyed object.
      markersApiRef.current = null;
      markersSeriesRef.current = null;
    }
    // FROM THE REGISTRY. Adding Heikin Ashi or Bars later is an entry in chart-types.mjs; this stays.
    const ct = chartTypeOf(typeRef.current);
    priceRef.current = chart.addSeries(lwc[ct.series], {
      ...ct.options(p),
      // The current-price line and its axis label: what the last trade was, without hunting for it.
      priceLineVisible: true, priceLineWidth: 1, priceLineStyle: 2, lastValueVisible: true,
    });
    priceRef.current.setData(bars.map(ct.map));

    // EXTENDED-HOURS SHADING. Attached here, not in an effect, because the price series is
    // destroyed and rebuilt on every draw() — a primitive attached anywhere else would be holding
    // a dead series and silently stop painting after the first chart-type or timeframe change.
    //
    // ⚠️ INTRADAY ONLY. A daily bar spans every session at once, so shading it would be a claim
    // about a clock the bar does not have. Degrades silently on an older build without primitives,
    // in the same spirit as the markers plugin below.
    shadingRef.current = null;
    if (typeof priceRef.current.attachPrimitive === 'function') {
      try {
        const shading = createSessionShading(() => palette(themeRef.current).sessionExtended);
        priceRef.current.attachPrimitive(shading);
        shading.setEnabled(isIntraday(tfRef.current));
        // The primitive gets the RAW bars, not ct.map's output: Heikin Ashi rewrites OHLC but the
        // timestamps are what decide the session, and they survive every chart type unchanged.
        shading.setBars(bars);
        shadingRef.current = shading;
      } catch { /* no primitive support → chart renders unshaded rather than not at all */ }
    }
    // VOLUME, on its own invisible scale pinned to the bottom so it never rescales price.
    // Volume is a toggle in the same menu as everything else; the chart owns the series because it
    // needs its own pinned scale, but the user's choice decides whether it exists.
    // ⚠️ THE SAME QUESTION, ASKED THE SAME WAY. Volume is the chart's own series rather than an
    // overlay, so it used to have its own inline test and its own silent failure. It now consults
    // indicatorAvailability like everything else, and the reason reaches the legend through
    // volumeReasonRef — which is how "Volume is on but the chart is blank" became a sentence.
    const volumeReason = volumeOnRef.current
      ? indicatorAvailability('volume', bars, {}, { intraday: kindRef.current === 'intraday' })
      : null;
    volumeReasonRef.current = volumeReason ? volumeReason.reason : null;
    const hasVolume = volumeOnRef.current && !volumeReason;
    if (volumeRef.current) { chart.removeSeries(volumeRef.current); volumeRef.current = null; }
    if (hasVolume) {
      volumeRef.current = chart.addSeries(lwc.HistogramSeries, {
        priceFormat: { type: 'volume' }, priceScaleId: 'cp-volume', priceLineVisible: false, lastValueVisible: false,
      });
      chart.priceScale('cp-volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 }, borderVisible: false });
      volumeRef.current.setData(bars.map((b) => ({
        time: b.time, value: Number(b.volume) || 0,
        color: b.close >= b.open ? p.volumeUp : p.volumeDown,
      })));
    }
    drawIndicators();
    // AFTER the series exists, because the plugin attaches to it. Placed here rather than in an
    // effect so that markers and bars are always painted in the same frame — an effect would show
    // one redraw's worth of bars with the previous redraw's markers.
    applyEvidenceMarkers();

    // THE DATASET IS NOT THE VIEWPORT. A weekly or monthly series carries the security's whole
    // history — two and a half thousand weekly candles for a 1980 issuer — and fitting all of it
    // into the frame renders a grey smear nobody can read. Each interval opens on a useful recent
    // stretch instead, and the rest is there to scroll back through. A series already shorter than
    // that stretch just fits.
    const want = initialBarsFor(tfRef.current);
    if (want && bars.length > want) {
      chart.timeScale().setVisibleLogicalRange({ from: bars.length - want, to: bars.length - 1 });
    } else {
      chart.timeScale().fitContent();
    }
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Put the current evidence on the current series.
   *
   * IDEMPOTENT AND SAFE TO CALL AT ANY TIME. It reattaches when the series has been replaced,
   * updates in place when it has not, and does nothing at all when there is no series yet — so a
   * redraw, an evidence refetch and a race between the two all converge on the same state instead
   * of stacking duplicate plugins.
   */
  function applyEvidenceMarkers() {
    const lwc = lwcRef.current, series = priceRef.current;
    if (!lwc || !series) return;
    // createSeriesMarkers arrived in v5. Degrade silently rather than break the chart for everyone
    // if the dependency is ever rolled back.
    if (typeof lwc.createSeriesMarkers !== 'function') return;

    // The visibility filter sits HERE, between the loaded evidence and the marker builder. Grouping,
    // the density cap, public-time placement and the reaction all continue to operate on whatever
    // survives it, so a hidden family changes what is drawn and nothing else.
    const built = buildEvidenceMarkers(
      filterEvidence(evidenceRef.current, evidenceVisRef.current),
      barsRef.current,
      { theme: themeRef.current },
    );
    markerMapRef.current = built.byKey;
    // ⚠️ THE WHOLE BUILD IS KEPT, NOT ONLY THE LOOKUP. The share card has to put words next to the
    // arrows it exports, which needs each group's time, side and colour as well as its records —
    // and rebuilding it at capture time would be a second call to buildEvidenceMarkers that could
    // disagree with the one on screen if the evidence or the visibility changed in between.
    evidenceBuiltRef.current = built;

    const visibleMarkers = viewportMarkers(built.markers);
    markerLabelSignatureRef.current = markerLabelSignature(visibleMarkers);
    try {
      if (markersApiRef.current && markersSeriesRef.current === series) {
        // Same series as last time: the plugin is still alive, so update it in place. This is the
        // path that guarantees a resize or a prop change cannot create a second set of markers.
        markersApiRef.current.setMarkers(visibleMarkers);
        return;
      }
      markersApiRef.current = lwc.createSeriesMarkers(series, visibleMarkers);
      markersSeriesRef.current = series;
    } catch {
      // A marker whose time is not a real data point is the usual cause. Losing the timeline is
      // acceptable; taking the price chart down with it is not.
      markersApiRef.current = null;
      markersSeriesRef.current = null;
    }
  }

  function markerLabelSignature(markers) {
    return JSON.stringify(markers.map(m => [m.id, m.text]));
  }

  function viewportMarkers(markers) {
    const ts = chartRef.current?.timeScale();
    if (!ts) return markers;
    try { return layoutMarkerLabels(markers, time => ts.timeToCoordinate(time), ts.width(), evidenceVisRef.current?.congressLabels); }
    catch { return markers; }
  }

  // Zoom, pan and resize reveal readable labels without rebuilding evidence,
  // creating a plugin, or fetching data. A range change caused by setMarkers
  // itself is harmless: apply only if the visible text changed.
  function scheduleMarkerLabels() {
    if (markerLabelFrameRef.current) return;
    markerLabelFrameRef.current = requestAnimationFrame(() => {
      markerLabelFrameRef.current = 0;
      const plugin = markersApiRef.current;
      if (!plugin || markersSeriesRef.current !== priceRef.current || !evidenceBuiltRef.current) return;
      const markers = viewportMarkers(evidenceBuiltRef.current.markers);
      const signature = markerLabelSignature(markers);
      if (signature === markerLabelSignatureRef.current) return;
      try { plugin.setMarkers(markers); markerLabelSignatureRef.current = signature; } catch { /* series replaced */ }
    });
  }

  /**
   * Draw every active indicator.
   *
   * REBUILT WHOLESALE on each call rather than diffed. An indicator's plot count can change with its
   * settings — Bollinger is three lines, MACD is three plots across two types — so tracking which
   * series belongs to which plot across a settings change is a bookkeeping problem with no upside.
   * Series creation is cheap; the expensive thing is the data, and that is already in memory.
   *
   * Separate-pane indicators get their own Lightweight Charts v5 pane via the paneIndex argument.
   * Panes are allocated in order and torn down together, so removing the middle one cannot leave a
   * hole that the next render draws into.
   */
  function drawIndicators() {
    const chart = chartRef.current, lwc = lwcRef.current;
    if (!chart || !lwc) return;
    const bars = barsRef.current;
    const th = themeRef.current;

    // PANE SIZES SURVIVE A REDRAW. A redraw tears every lower pane down, so a separator the user has
    // dragged since the last one is read NOW, while those panes still exist, and saved as a share of
    // the plot. The rebuilt panes are then sized from shares — see chart-panes.mjs for why pixel
    // heights compounded and made RSI open at half the chart.
    capturePaneDrags();
    for (const s of overlaysRef.current) { try { chart.removeSeries(s); } catch { /* already gone */ } }
    overlaysRef.current = [];
    legendSeriesRef.current = new Map();
    // Drop the extra panes too, highest index first so the remaining indices stay valid.
    const panes = chart.panes();
    for (let i = panes.length - 1; i >= 1; i -= 1) { try { chart.removePane(i); } catch { /* ignore */ } }

    if (!bars.length) { paneAppliedRef.current = null; return; }
    const ctx = { intraday: kindRef.current === 'intraday', sessionKey: sessionKeyFor(tfRef.current) };
    let paneIndex = 0;
    const lowerKeys = [];                                   // one per lower pane, top to bottom
    const legendOut = [];

    // ⚠️ VOLUME GETS A LEGEND ROW ONLY WHEN IT CANNOT DRAW. Drawn, it is the histogram at the foot of
    // the chart and needs no row — that is why it never had one. Undrawable, it needs the one thing it
    // never had: a reader-facing sentence explaining that the Indicators count includes something the
    // chart is not showing, and why.
    if (volumeOnRef.current && volumeReasonRef.current) {
      legendOut.push({
        key: 'volume',
        label: INDICATORS.volume.label,
        color: palette(th).volumeUp,
        visible: true,
        unavailable: volumeReasonRef.current,
      });
    }

    for (const entry of activeRef.current) {
      const def = INDICATORS[entry.id];
      if (!def || def.builtin) continue;                    // volume is the chart's own series
      if (entry.visible === false) continue;                // parked, but its settings are kept
      // ⚠️ AN INDICATOR THAT CANNOT DRAW NOW SAYS SO, instead of being skipped in silence. Three
      // different situations used to look identical from outside — VWAP on a daily chart, Volume on a
      // feed that carries none, and a 200-period average on a 60-bar series — and all three left the
      // Indicators button counting an indicator the chart never drew. indicatorAvailability answers
      // once, here, and the same answer is handed to the legend below.
      const unavailable = indicatorAvailability(entry.id, bars, entry.params, ctx);
      if (unavailable) {
        legendOut.push({
          key: entry.key || entry.id,
          label: indicatorLabel(entry.id, entry.params),
          color: indicatorColor(th, primaryColorValue(entry.id, entry)),
          visible: entry.visible !== false,
          unavailable: unavailable.reason,
        });
        continue;
      }
      const { plots, guides } = computeIndicator(entry.id, bars, entry.params, ctx);
      // A belt-and-braces guard: availability said yes, so an empty result here would be a bug in the
      // computation rather than a data limit, and it must not be reported to the reader as a limit.
      if (!plots.length || plots.every((pl) => !pl.data.length)) continue;

      const separate = def.pane === 'separate';
      if (separate) { paneIndex += 1; lowerKeys.push(entry.key || entry.id); }
      const target = separate ? paneIndex : 0;

      let firstSeries = null;
      for (const plot of plots) {
        if (!plot.data.length) continue;
        // The INSTANCE's colour wins. Two EMAs differ only by their settings, so the colour has to
        // belong to the instance rather than to the indicator, or a ribbon would be one flat hue.
        //
        // ⚠️ AND EVERY PLOT ASKS SEPARATELY NOW. This used to read
        //     (plots.length === 1 && entry.color != null) ? entry.color : baseIdx
        // so Bollinger Bands and MACD ignored the chosen colour outright — the settings panel offered
        // a control that did nothing for them. seriesColorValue answers per plot key, with the
        // instance-wide colour applying only where there is one series to apply it to, so a
        // three-series indicator keeps three distinct hues unless the user sets them individually.
        const color = indicatorColor(th, seriesColorValue(entry.id, entry, plot.key));
        const series = plot.type === 'histogram'
          ? chart.addSeries(lwc.HistogramSeries, {
            color, priceLineVisible: false, lastValueVisible: false,
            priceFormat: { type: 'price', precision: 4, minMove: 0.0001 },
          }, target)
          : chart.addSeries(lwc.LineSeries, {
            color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: separate,
            crosshairMarkerVisible: false,
          }, target);
        // A signed histogram (MACD) reads as up/down, not as one colour.
        series.setData(plot.signed
          ? plot.data.map((d) => ({ ...d, color: d.value >= 0 ? palette(th).volumeUp : palette(th).volumeDown }))
          : plot.data);
        overlaysRef.current.push(series);
        if (!firstSeries) firstSeries = series;
      }
      // The legend shows ONE number per indicator: its primary plot. Bollinger's three bands would
      // be three numbers for one row, and the middle band is the one that answers "where is it".
      if (firstSeries) legendSeriesRef.current.set(entry.key || entry.id, firstSeries);

      // Reference levels — RSI's 30/50/70, MACD's zero. Attached to the pane's first series so they
      // move with it, and drawn flat because that is all they are.
      if (separate && guides?.length && overlaysRef.current.length) {
        const host = overlaysRef.current[overlaysRef.current.length - plots.filter((pl) => pl.data.length).length];
        for (const level of guides) {
          try {
            host.createPriceLine({ price: level, color: palette(th).grid, lineWidth: 1, lineStyle: 2, axisLabelVisible: true });
          } catch { /* a guide is decoration; never fail the chart for one */ }
        }
      }
      legendOut.push({
        key: entry.key || entry.id,
        label: indicatorLabel(entry.id, entry.params),
        color: indicatorColor(th, primaryColorValue(entry.id, entry)),
        visible: entry.visible !== false,
      });
    }
    // ── SYMBOL COMPARISON ─────────────────────────────────────────────────────
    //
    // ⚠️ PERCENT GETS ITS OWN AXIS, AND THE BASE JOINS IT. Drawing a comparison line on the price
    // scale puts "+18%" and "$214.30" on one axis, where the point at which two lines cross means
    // nothing at all and looks like it means everything. So when comparison is on, the base is
    // drawn a second time as a percent line on the percent scale, from the same baseline rule, and
    // the candles stay exactly where they are for everything else the chart is for.
    //
    // The series live in overlaysRef, so the existing teardown at the top of draw() removes them
    // with the indicators and no second lifecycle is introduced.
    const cmpList = compareRef.current;
    if (cmpList.length) {
      const baseSeries = basePercentSeries(bars);
      const rows = [];
      if (!baseSeries.refused && baseSeries.points.length) {
        const s = chart.addSeries(lwc.LineSeries, {
          color: palette(th).text,
          lineWidth: 1.5,
          priceScaleId: COMPARE_SCALE_ID,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: false,
          priceFormat: { type: 'custom', formatter: (v) => formatPercent(v) },
        }, 0);
        s.setData(baseSeries.points);
        overlaysRef.current.push(s);
        rows.push({
          ...compareLegend(barsSymRef.current || symRef.current, baseSeries, { baseBaselineTime: baseSeries.baselineTime }),
          color: palette(th).text, isBase: true,
        });
      }
      cmpList.forEach((cs, i) => {
        const series = comparePercentSeries(bars, compareBarsRef.current.get(cs) || []);
        const color = compareColor(i);
        // ⚠️ A REFUSED SYMBOL STILL GETS A ROW. The reader asked for it; "no trading days in common
        // with the period shown" is an answer, and a chip that silently stops drawing is not. See
        // REFUSALS in chart-compare.mjs for why each reason is its own sentence.
        if (series.refused) { rows.push({ symbol: cs, color, refused: series.refused, text: refusalText(series.refused), percent: null, partial: false }); return; }
        const s = chart.addSeries(lwc.LineSeries, {
          color,
          lineWidth: 1.5,
          priceScaleId: COMPARE_SCALE_ID,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: false,
          priceFormat: { type: 'custom', formatter: (v) => formatPercent(v) },
        }, 0);
        s.setData(series.points);
        overlaysRef.current.push(s);
        rows.push({ ...compareLegend(cs, series, { baseBaselineTime: baseSeries.baselineTime }), color });
      });
      try {
        chart.priceScale(COMPARE_SCALE_ID).applyOptions({
          visible: true, scaleMargins: { top: 0.1, bottom: volumeOnRef.current ? 0.26 : 0.1 },
        });
      } catch { /* the scale appears with its first series; options are presentation only */ }
      setCompareRows(rows);
    } else if (compareRowsRef.current.length) {
      setCompareRows([]);
    }

    // EVERY lower pane, whatever the study — RSI, MACD, ATR and anything added later go through the
    // same allocation, once the full set is known, because each pane's default depends on how many.
    sizePanes(lowerKeys);
    setIndicatorLegend(legendOut);
  }

  /** The plot's height: the panes' own, once laid out; the host's before the first layout. */
  function plotHeightNow() {
    let sum = 0;
    try { for (const pane of chartRef.current?.panes?.() || []) sum += Number(pane.getHeight()) || 0; } catch { /* optional */ }
    if (sum > 0) return sum;
    return Math.max(0, (hostRef.current?.clientHeight || 0) - 28);
  }

  /** Record any separator the user dragged since panes were last sized, as a saved share. */
  function capturePaneDrags() {
    const chart = chartRef.current;
    if (!chart) return;
    const changed = manualPaneChanges(paneAppliedRef.current, readPaneShares(chart));
    if (!Object.keys(changed).length) return;
    const next = { ...(viewRef.current?.paneShares || {}), ...changed };
    // Written through to the ref at once, so a redraw in this same tick sizes from the drag rather
    // than from a view React has not re-rendered yet.
    viewRef.current = { ...viewRef.current, paneShares: next };
    patchView({ paneShares: next });
    paneAppliedRef.current = { ...paneAppliedRef.current, shares: readPaneShares(chart) };
  }

  /** Size the price pane and the given lower panes: a saved share where there is one, else the default. */
  function sizePanes(keys) {
    const chart = chartRef.current;
    if (!chart) return;
    const shares = resolvePaneShares(keys, viewRef.current?.paneShares, plotHeightNow());
    const written = applyPaneShares(chart, shares);
    paneAppliedRef.current = written ? { keys: [...keys], shares: readPaneShares(chart) } : null;
  }

  // ── create once; never rebuilt on theme or timeframe change (that would lose zoom/pan) ──
  useEffect(() => {
    let disposed = false;
    let chart = null;
    let detachPanes = null;
    (async () => {
      const lwc = await import('lightweight-charts');
      if (disposed || !hostRef.current) return;
      lwcRef.current = lwc;
      chart = lwc.createChart(hostRef.current, {
        autoSize: true,
        ...chartOptions(themeRef.current, { intraday: isIntraday(tf), transparent }),
        localization: {
          timeFormatter: (t) => fmtTime(t, typeof t === 'number'),
        },
        timeScale: {
          ...chartOptions(themeRef.current, { intraday: isIntraday(tf), transparent }).timeScale,
          tickMarkFormatter: tickLabel(lwc.TickMarkType),
        },
      });
      chartRef.current = chart;
      setChartReady((n) => n + 1);

      // THE CROSSHAIR FEEDS THE LEGEND, AND NOTHING ELSE.
      //
      // There used to be a floating box following the cursor repeating the time, price and volume.
      // It is gone: the time and price are already on the crosshair's own axis labels, and every
      // other number is in the top-left legend, so the box was a third copy that covered candles and
      // sat where no charting platform puts one.
      // ── EVIDENCE DETAIL: HOVER TO READ, CLICK TO PIN ────────────────────────
      //
      // This was click-only, and the reasoning was sound as far as it went: the crosshair already
      // owns hover for the legend, and a card appearing on EVERY mouse move over a dense chart is
      // unusable. But that argument only holds for every bar. A bar carrying evidence is rare — a
      // handful on a five-year chart — so a card that appears only on those cannot flicker, and a
      // marker you have to guess is clickable is a marker that explains nothing, which is what a
      // reader hovering one and getting silence actually experienced.
      //
      // ⚠️ A PIN BEATS A HOVER. Once clicked the card stays until dismissed, so a reader can move
      // the pointer into it to follow a source link without it evaporating on the way.
      chart.subscribeClick((param) => {
        if (!param?.time || !param.point) { setMarkerDetail(null); return; }
        const items = evidenceAtBar(markerMapRef.current, param.time);
        if (!items.length) { setMarkerDetail(null); return; }
        setMarkerHover(null);
        setMarkerDetail({ items, x: param.point.x, y: param.point.y });
      });

      chart.subscribeCrosshairMove((param) => {
        const off = !param.point || param.point.x < 0 || param.point.y < 0 || !param.time;
        // ⚠️ ONLY WHERE THERE IS SOMETHING TO SAY, and never over a pinned card.
        if (pinnedRef.current) { /* a click wins until it is dismissed */ }
        else if (off) setMarkerHover(null);
        else {
          const hits = evidenceAtBar(markerMapRef.current, param.time);
          setMarkerHover(hits.length ? { items: hits, x: param.point.x, y: param.point.y, hover: true } : null);
        }
        // OFF THE CHART IS NOT "NO DATA". The legend falls back to the last bar, so the chart always
        // carries its numbers instead of going blank the moment the pointer leaves.
        if (off) { setCursor(null); return; }
        const pv = param.seriesData?.get(priceRef.current);
        const vv = volumeRef.current ? param.seriesData?.get(volumeRef.current) : null;
        if (!pv) { setCursor(null); return; }
        const o = pv.open, h = pv.high, l = pv.low, c = pv.close ?? pv.value;
        // The PREVIOUS bar's close, for the change and percent. Found by time rather than by index
        // because param carries no index, and the bars are already sorted and deduplicated.
        const bars = barsRef.current;
        const idx = barIndexRef.current.get(param.time);
        const prev = (idx > 0) ? bars[idx - 1].close : null;
        const values = {};
        for (const [key, series] of legendSeriesRef.current) {
          const d = param.seriesData?.get(series);
          const v = d?.value ?? d?.close;
          if (Number.isFinite(v)) values[key] = v;
        }
        setCursor({ bar: { o, h, l, c, v: vv?.value ?? null }, prevClose: prev, values });
      });
      // FOLLOW THE POINTER, DO NOT SNAP TO IT. The library defaults to magnet mode, which jumps the
      // crosshair onto the nearest OHLC; every platform a trader arrives from keeps that off until a
      // drawing tool asks for it. Set from the library's own enum rather than the literal 0.
      try { chart.applyOptions({ crosshair: { mode: lwc.CrosshairMode.Normal } }); } catch { /* optional */ }

      // "You have scrolled back in time" — the condition for offering a jump to the latest bar.
      // Compared against the bar count rather than a time, so it holds on every timeframe.
      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        scheduleMarkerLabels();
        const n = barsRef.current.length;
        if (!range || !n) { setScrolledBack(false); return; }
        setScrolledBack(range.to < n - 1.5);
      });

      // PANE SIZES FOLLOW THE USER AND THE PANEL.
      //   A separator drag has no event of its own, so it is read when the pointer is released —
      //   on the window, because a drag can end outside the chart.
      //   An outer resize (a Terminal panel dragged taller or shorter, a window resize) keeps every
      //   share, and the defaults are re-applied so a short plot lifts its lower panes to a readable
      //   height without taking the price pane below its floor. The panel's own resizing is only
      //   observed here, never touched.
      const onRelease = () => capturePaneDrags();
      window.addEventListener('pointerup', onRelease);
      let frame = 0;
      const ro = typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => {
            scheduleMarkerLabels();
            if (!chartRef.current || !paneAppliedRef.current) return;
            capturePaneDrags();
            sizePanes(paneAppliedRef.current.keys);
          });
        })
        : null;
      if (ro && hostRef.current) ro.observe(hostRef.current);
      detachPanes = () => {
        window.removeEventListener('pointerup', onRelease);
        cancelAnimationFrame(frame);
        if (ro) ro.disconnect();
      };

      if (barsRef.current.length) draw();
    })();
    return () => {
      disposed = true;
      if (detachPanes) detachPanes();
      if (markerLabelFrameRef.current) cancelAnimationFrame(markerLabelFrameRef.current);
      markerLabelFrameRef.current = 0;
      if (chart) chart.remove();
      chartRef.current = null; priceRef.current = null; volumeRef.current = null;
      overlaysRef.current = []; lwcRef.current = null;
      // The plugin died with the chart. Dropping the handles keeps a late callback from resurrecting
      // a reference to a removed series, which is the shape most "chart works until you navigate"
      // leaks take.
      markersApiRef.current = null; markersSeriesRef.current = null;
      markerMapRef.current = new Map();
    };
    // Created once for the life of the component. Symbol, timeframe and theme are applied to the
    // live instance below rather than by recreating it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore the saved family preferences once, on mount, the same way indicators and view are.
  // Changing symbol or timeframe must not reset the user's choices, which is why this is keyed on
  // mount rather than on either of those.
  useEffect(() => { setEvidenceVis(loadVisibility()); }, [scope]);

  // A visibility change re-filters and re-applies IN PLACE. The series is untouched, so
  // applyEvidenceMarkers takes its setMarkers path: one live plugin, no recreation, no refetch —
  // `evidence` is not a dependency here and nothing in this effect can trigger a request.
  const visReady = useRef(false);
  useEffect(() => {
    evidenceVisRef.current = evidenceVis;
    if (chartRef.current && priceRef.current) applyEvidenceMarkers();
    // The card may be showing an item whose family has just been hidden.
    setMarkerDetail(null);
    // Skips the first run so the mount-time restore cannot overwrite a stored preference with the
    // default before it has been read.
    if (!visReady.current) { visReady.current = true; return; }
    saveVisibility(evidenceVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evidenceVis]);

  // ── evidence: applied to the live series, never by rebuilding the chart ──
  //
  // Evidence and bars arrive independently — the host refetches evidence when the symbol or range
  // changes, while bars load on their own schedule. Whichever lands second calls the same
  // idempotent apply, so there is no ordering requirement between them and no race to lose.
  useEffect(() => {
    evidenceRef.current = Array.isArray(evidence) ? evidence : [];
    // Stale evidence from the previous ticker must never sit on the new one's candles. The host
    // clears `evidence` on a symbol change, and this runs on that clear as well as on arrival.
    setMarkerDetail(null);
    if (chartRef.current && priceRef.current) applyEvidenceMarkers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evidence, chartReady]);

  // ── price-scale mode: applied to the live chart, never by rebuilding it ──
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !lwcRef.current) return;
    chart.priceScale('right').applyOptions({
      mode: view.logScale ? lwcRef.current.PriceScaleMode.Logarithmic : lwcRef.current.PriceScaleMode.Normal,
      autoScale: view.autoScale,
      // Inversion is a first-class price-scale option in the library, so it is applied here with the
      // rest rather than being faked by negating the data — which would break every indicator, every
      // drawing anchor and the legend at once.
      invertScale: view.invertScale === true,
    });
  }, [view.logScale, view.autoScale, view.invertScale, chartReady]);

  /** Fit the data back into the frame and clear any manual scaling the user has done. */
  const resetView = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.timeScale().fitContent();
    chart.priceScale('right').applyOptions({ autoScale: true });
    viewDirty.current = true;
    setView((v) => ({ ...v, autoScale: true }));
  }, []);

  /**
   * KEYBOARD SHORTCUTS, scoped to the chart.
   *
   * Bound on the chart's own container rather than the document: a Terminal workspace can hold
   * several charts, and a global listener would act on all of them at once. Typing in an input is
   * always left alone.
   */
  const rootRef = useRef(null);

  // The threshold is where the full toolbar stops fitting, measured rather than guessed: below it
  // the wordy controls collapse into one menu and the rail becomes a single button.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width ?? 0;
      if (w > 0) setToolbarWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const onKey = (e) => {
      const t = e.target;
      // One definition of "this keystroke belongs to a field", shared with the quick-timeframe gate,
      // and it now covers contenteditable as well as the three form tags.
      if (isTypingTarget(t)) return;
      // A BARE DIGIT OPENS THE TIMEFRAME BOX. Checked before the letter shortcuts so it cannot be
      // shadowed by one, and gated on the target not being a field — typing "5" into the symbol
      // search or an indicator's period must reach that input, not the chart.
      if (shouldOpenQuickTimeframe(e, t)) {
        e.preventDefault();
        setQuickTf({ text: e.key, error: null });
        return;
      }

      // A BARE LETTER STARTS A SYMBOL SEARCH — type-to-search, the way a terminal does.
      //
      // ⚠️ ONLY WHERE THIS CHART OWNS ITS SYMBOL. `onSymbolPick` provided means the HOST owns it,
      // which is the ticker page: there the symbol is the whole page, and a keystroke silently
      // re-pointing the chart at another company while the headlines and financials around it stay
      // put would be worse than no shortcut. Unset is the Terminal panel, where the chart owning
      // its own symbol is the entire point. Same distinction the in-panel search already draws, so
      // this adds no second notion of who is in charge.
      //
      // ⚠️ IT SHADOWS r / l / f / c. Those were reset-view, log-scale, fullscreen and chart-type as
      // bare keys. A terminal where typing the first letter of a ticker toggles the chart type is
      // the behaviour being replaced; all four remain one click away in the menus, and neither the
      // drawing shortcuts (Escape, Delete, arrows, undo/redo) nor anything modified is touched.
      //
      // The panel scoping is free: this listener is bound to THIS chart's focusable root, so the
      // keystroke reaches the panel the user last clicked and no other.
      if (!onSymbolPick && shouldOpenSymbolSearch(e, t)) {
        e.preventDefault();
        setSymbolSeed((s) => ({ text: e.key.toUpperCase(), n: (s?.n || 0) + 1 }));
        return;
      }

      const mod = e.ctrlKey || e.metaKey;

      // UNDO / REDO. Bound on the chart element, so this never steals the browser's undo from a
      // text field elsewhere in the app, and two chart panels undo independently.
      if (mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) redoDrawings(); else undoDrawings();
        return;
      }
      if (mod && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); redoDrawings(); return; }
      if (mod) return;                       // leave every other modified key to the browser

      // NUDGE. Arrow keys move the selected drawing by a pixel, shift by ten — a PIXEL step rather
      // than a price step, because the same nudge then feels identical at every zoom level and on
      // every symbol, whether the price is 3 or 3000.
      if (selectedIds.length && e.key.startsWith('Arrow')) {
        const moved = nudgeSelected(e.key, e.shiftKey ? 10 : 1);
        if (moved) { e.preventDefault(); return; }
      }

      if (e.key === 'Escape') {
        setActiveTool(null); setSelectedIds([]); setClearSignal((n) => n + 1);
        if (fullscreen) setFullscreen(false);
      }
      else if (e.key === 'Delete' || e.key === 'Backspace') { if (selectedIds.length) { e.preventDefault(); deleteSelected(); } }
      else if (e.key === 'r' || e.key === 'R') resetView();
      else if (e.key === 'l' || e.key === 'L') patchView({ logScale: !view.logScale });
      else if (e.key === 'f' || e.key === 'F') setFullscreen((v) => !v);
      else if (e.key === 'c' || e.key === 'C') patchView({ chartType: view.chartType === 'Candles' ? 'Line' : 'Candles' });
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [selectedIds, deleteSelected, resetView, patchView, view.logScale, view.chartType, fullscreen, setQuickTf,
    undoDrawings, redoDrawings, nudgeSelected, onSymbolPick]);

  // ── theme: applied to the live chart, then the series are recoloured ──
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions(chartOptions(theme, { intraday, transparent }));
    if (barsRef.current.length) draw();
  }, [theme, intraday, transparent, draw]);

  // ── chart type: rebuild the price series in the newly chosen shape ─────────
  //
  // ⚠️ THE BUG THIS FIXES, AND WHY IT LOOKED LIKE A DROPDOWN PROBLEM. Selecting Line or Area set
  // view.chartType, the menu showed the new selection, and the chart went on drawing candles.
  // Everything downstream was already correct: chart-types.mjs carries a real series constructor
  // and mapper for all three, draw() removes the old series and adds the registry's one, and the
  // realtime path maps every tick through chartTypeOf(typeRef.current).map(). What was missing was
  // the trigger. draw() is a useCallback([]) reading typeRef, so its identity never changes, and
  // the only effects that call it depend on theme/intraday/transparent and on sym/tf/extended.
  // chartType appeared in exactly one dependency array in the file — the PNG export callback's.
  // So the series was built once, on mount, in whatever shape was selected then, and never again.
  //
  // ⚠️ AND THE VIEWPORT IS CARRIED ACROSS BY HAND, BECAUSE draw() DELIBERATELY RESETS IT. draw()
  // ends by setting a useful opening range for the timeframe — right when a symbol or interval
  // loads, wrong when a trader who has zoomed into last March switches to a line. So the logical
  // range is read before the rebuild and restored after it. This is scoped to a type change only;
  // the load path keeps its existing reset.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !barsRef.current.length) return;
    let range = null;
    try { range = chart.timeScale().getVisibleLogicalRange(); } catch { range = null; }
    draw();
    if (range) {
      // A restore that throws must not leave the chart blank — the redraw above already happened,
      // and losing the zoom is a far smaller failure than losing the series.
      try { chart.timeScale().setVisibleLogicalRange(range); } catch { /* keep draw()'s range */ }
    }
  }, [view.chartType, draw]);

  /** The symbol a load is for. Trivial, but it keeps the cache branch and the fetch branch honest
   *  about answering for the SAME security — the race the comment below describes. */
  const forSymEarly = (s) => s;
  const loadSequence = useRef(0);
  // No authenticated series can survive an account transition in a still-mounted chart.
  const clearForAccountChange = useRef(draw);
  clearForAccountChange.current = draw;
  useEffect(() => {
    ++loadSequence.current;
    if (barsRef.current.length || compareBarsRef.current.size) {
      barsRef.current = []; barsSymRef.current = null; barIndexRef.current = new Map();
      compareBarsRef.current = new Map(); setCompareRows([]);
      setTail(null); setCursor(null); setMeta(null); setGate(null); setStatus('loading');
      clearForAccountChange.current();
    }
  }, [requestScope]);

  // ── load bars for the current symbol + timeframe ──
  const load = useCallback(async ({ incremental = false } = {}) => {
    if (scope !== requestScope) return;
    // Completed-session candles are public for every tier. If Clerk is unreachable, retain
    // public research without reading account preferences or requesting entitled intraday data.
    if (!requestScope && isIntraday(tf)) {
      ++loadSequence.current;
      barsRef.current = []; barsSymRef.current = null; barIndexRef.current = new Map();
      compareBarsRef.current = new Map(); setCompareRows([]);
      setTail(null); setCursor(null); setMeta(null);
      setGate({reason: 'Account status is unavailable. Daily history remains available.', allowed: ['1D']});
      setStatus('gated'); onDailyResearch?.(null); draw();
      return;
    }
    const forScope = requestScope;
    const sequence = ++loadSequence.current;
    if (!incremental) onDailyResearch?.(null);
    if (!isValidSymbol(sym)) { setStatus('error'); return; }
    const url = barsUrl(sym, tf, { session: extended ? 'extended' : 'regular' });
    if (!url) { setStatus('error'); return; }
    const cacheKey = barsKey(sym, tf, extended ? 'extended' : 'regular');

    // ── ⚠️ A SERIES THIS TAB ALREADY HAS DOES NOT NEED A ROUND TRIP ──────────
    //
    // QQQ -> AAPL -> NVDA -> QQQ is the most common movement in a Terminal, and the fourth step
    // re-fetched a series this tab had held complete seconds earlier. The request is not slow, but
    // it is a network round trip standing between a click and a chart, every time.
    //
    // ⚠️ AND IT IS NEVER SERVED STALE. chart-bar-cache refuses an entry older than the bar it
    // describes — twenty seconds intraday — so this can only short-circuit a series that is still
    // current. Anything older falls through to the fetch below exactly as before. A refresh is
    // still issued either way; what the cache removes is the BLANK, not the update.
    // Normalized bars must follow the same boundary as the payload cache: only public daily
    // history may be reused, and a live overlay must never mutate the shared cache.
    const cached = !incremental && !isIntraday(tf) ? getBars(cacheKey) : null;
    if (cached) {
      setMeta(cached.meta);
      kindRef.current = cached.meta.kind;
      barsRef.current = cached.bars.map(b => ({ ...b }));
      barsSymRef.current = forSymEarly(sym);
      barIndexRef.current = new Map(cached.bars.map((b, i) => [b.time, i]));
      shadingRef.current?.setBars(cached.bars);
      const lb = cached.bars[cached.bars.length - 1];
      setTail({
        bar: { o: lb.open, h: lb.high, l: lb.low, c: lb.close, v: lb.volume },
        prevClose: cached.bars.length > 1 ? cached.bars[cached.bars.length - 2].close : null,
      });
      chartRef.current?.applyOptions({ timeScale: { timeVisible: cached.meta.kind === 'intraday' } });
      draw();
      setStatus('ready');
      if (onDailyResearch && tf === '1D') onDailyResearch(buildDailyResearch(cached.bars, cached.meta, sym));
    } else if (!incremental) setStatus('loading');
    // ⚠️ WHICH SYMBOL THIS REQUEST IS FOR, CAPTURED BEFORE THE AWAIT. Switching quickly —
    // SPY → AAPL → NVDA — leaves several requests in flight, and they resolve in whatever order
    // the network decides. Without this, a slow SPY response landing after NVDA has been selected
    // overwrites NVDA's candles with SPY's and the chart quietly shows the wrong security under
    // the right name.
    const forSym = sym;
    try {
      const json = await fetchPayload(url, { fresh: incremental });
      if (sequence !== loadSequence.current || forScope !== requestScopeRef.current || forSym !== symRef.current || tf !== tfRef.current) return; // never publish another symbol/interval
      // THE ENTITLEMENT REFUSAL, READ RATHER THAN SWALLOWED. See the note on `gate` above.
      if (json?.error === 'sign_in_required') {
        setGate({ reason: json.reason ?? null, allowed: Array.isArray(json.allowedIntervals) ? json.allowedIntervals : [] });
        barsRef.current = [];
        barsSymRef.current = forSym;
        setStatus('gated');
        onDailyResearch?.(null);
        return;
      }
      setGate(null);
      const { bars, meta: m } = normalizeBars(json, tf);
      setMeta(m);
      kindRef.current = m.kind;
      if (!bars.length) {
        barsRef.current = [];
        barsSymRef.current = forSym;
        setStatus(json?.error ? 'error' : 'empty');
        onDailyResearch?.(null);
        return;
      }
      // INCREMENTAL WHERE POSSIBLE. A full setData() resets the user's zoom and pan, so a refresh
      // that only appends or updates the live bar is applied through update() instead.
      // ⚠️ A DELTA IS ONLY MEANINGFUL AGAINST THE SAME SECURITY. diffBars against another symbol's
      // bars would describe the difference between two different companies, so an incremental
      // refresh that crosses a symbol change is treated as a full load.
      const sameSymbol = barsSymRef.current === forSym;
      const delta = incremental && sameSymbol ? diffBars(barsRef.current, bars) : null;
      barsRef.current = bars;
      barsSymRef.current = forSym;
      barIndexRef.current = new Map(bars.map((b, i) => [b.time, i]));
      // Bounded and short-lived — see chart-bar-cache for why both of those matter in a tab that
      // stays open all day.
      if (m.kind === 'daily') putBars(cacheKey, bars.map(b => ({ ...b })), m);
      // ⚠️ THE INCREMENTAL PATH MUST FEED THE PRIMITIVE TOO. An append that only went to the price
      // series would leave the shading describing the previous refresh's bars, so the band would
      // stop short of the live edge and creep further behind on every poll.
      shadingRef.current?.setBars(bars);
      // The at-rest readout: the last bar, and the close before it for the change.
      const lastBar = bars[bars.length - 1];
      setTail({
        bar: { o: lastBar.open, h: lastBar.high, l: lastBar.low, c: lastBar.close, v: lastBar.volume },
        prevClose: bars.length > 1 ? bars[bars.length - 2].close : null,
      });
      if (delta && priceRef.current) {
        for (const b of delta) {
          priceRef.current.update(chartTypeOf(typeRef.current).map(b));
          if (volumeRef.current && Number(b.volume) > 0) {
            const p = palette(themeRef.current);
            volumeRef.current.update({ time: b.time, value: Number(b.volume), color: b.close >= b.open ? p.volumeUp : p.volumeDown });
          }
        }
      } else {
        chartRef.current?.applyOptions({ timeScale: { timeVisible: m.kind === 'intraday' } });
        draw();
      }
      setStatus('ready');
      if (onDailyResearch && tf === '1D') onDailyResearch(buildDailyResearch(bars, m, sym));
      if (onSymbolResolved) onSymbolResolved(sym);
    } catch {
      if (sequence !== loadSequence.current || forScope !== requestScopeRef.current || forSym !== symRef.current || tf !== tfRef.current) return;
      setStatus('error');
      onDailyResearch?.(null);
    }
  }, [sym, tf, extended, draw, onSymbolResolved, onDailyResearch, scope, requestScope]);

  useEffect(() => { load(); }, [load]);

  // ── load the comparison symbols ─────────────────────────────────────────────
  //
  // ⚠️ THE SAME ENDPOINT, THE SAME TIMEFRAME, THE SAME SESSION AS THE BASE. `barsUrl` is the only
  // door to price history in this component, and a comparison symbol goes through it unchanged —
  // so a comparison inherits the base's licensed source, its entitlement, its adjusted prices and
  // its "this interval is not servable" answer. Reaching for a second feed here, or asking for a
  // different interval than the base is drawn at, would be comparing two different measurements.
  //
  // ⚠️ AND A FAILED SYMBOL IS NOT A FAILED CHART. Each fetch settles independently; one 404 costs
  // its own line and its own legend row, with the reason, and leaves the base series untouched.
  useEffect(() => {
    if (scope !== requestScope || (!requestScope && isIntraday(tf))) return undefined;
    if (!compare.length) {
      if (compareBarsRef.current.size) { compareBarsRef.current = new Map(); draw(); }
      setCompareRows([]);
      return undefined;
    }
    let alive = true;
    const forSym = sym;
    (async () => {
      const next = new Map();
      await Promise.all(compare.map(async (cs) => {
        const url = barsUrl(cs, tf, { session: extended ? 'extended' : 'regular' });
        if (!url) { next.set(cs, []); return; }
        try {
          const json = await fetchPayload(url);
          next.set(cs, normalizeBars(json, tf).bars);
        } catch { next.set(cs, []); }
      }));
      // The base may have changed while these were in flight; a comparison belongs to one base.
      if (!alive || requestScope !== requestScopeRef.current || forSym !== symRef.current) return;
      compareBarsRef.current = next;
      draw();
    })();
    return () => { alive = false; };
  }, [compare, sym, tf, extended, draw, scope, requestScope]);

  // The indicator set, its settings, or the theme changed: recompute and redraw. Bars are already in
  // memory, so this never refetches.
  useEffect(() => {
    if (!chartRef.current || !barsRef.current.length) return;
    draw();
  }, [active, theme, draw]);

  // ── REALTIME OVERLAY ────────────────────────────────────────────────────────
  //
  // The historical bars stay exactly where they come from — a delayed historical source, which is
  // why this chart said DELAYED and why enabling the realtime entitlement changed nothing here.
  // The entitled live price is a SEPARATE fact, and this merges it onto the bar still forming.
  //
  // ⚠️ NO VENDOR IS NAMED IN THIS FILE, DELIBERATELY, and my first draft of these comments broke
  // that — verify-chart asserts the component never mentions one. The boundary is the point: the
  // chart asks the market-data layer for a price and never learns who supplied it.
  //
  // ⚠️ IT UPDATES THE BAR IN PROGRESS; IT NEVER CREATES ONE. Appending a candle would mean
  // inventing a bar boundary for whatever timeframe is selected, and a fabricated 5-minute candle
  // built from price ticks is not a candle. The forming bar's CLOSE follows the latest tick and
  // its HIGH/LOW stretch to the extremes seen; when a real new bar exists, the polling refresh
  // above brings it from the source with genuine OHLC and this starts extending that one instead.
  //
  // ⚠️ AND IT NEVER TOUCHES VOLUME. There is no defensible consolidated intraday volume in this
  // entitlement (measured at 0.17%–0.40% of the tape), so the bar keeps whatever volume its
  // source gave it. A live candle whose price is current and whose volume is not is honest; one
  // with a volume number assembled from venue prints is not.
  const { quotes: liveQuotes, stale: liveStale } = useRealtimeQuotes(refreshEnabled && requestScope && scope === requestScope && sym && (!preferenceSlot || isIntraday(tf)) ? [sym] : []);
  const liveQuote = liveQuotes?.[String(sym || '').toUpperCase()];
  // Realtime is the SERVER's verdict, never inferred from the number moving.
  const liveIsRealtime = refreshEnabled && requestScope && scope === requestScope && (!preferenceSlot || isIntraday(tf)) && isRealtimeQuote(liveQuote) && !liveStale;
  const livePrice = liveIsRealtime && Number.isFinite(Number(liveQuote?.price)) ? Number(liveQuote.price) : null;

  useEffect(() => {
    if (livePrice == null) return;
    // ⚠️ THE BARS MUST BELONG TO THE SYMBOL THIS PRICE IS ABOUT, AND THIS GUARD WAS MISSING.
    //
    // This is the bug that broke the price scale on a ticker change. On SPY → AAPL the quote poll
    // re-keys immediately and /api/quotes answers in ~200ms, while the chart payload is larger and
    // lands later. For that gap barsRef.current still held SPY's candles — and the overlay wrote
    // AAPL's ~343 into the last SPY bar as its new LOW. That one bar then spanned 343 to 775, the
    // axis autoscaled to fit it, and AAPL's real candles arrived pinned to the bottom edge.
    //
    // The price was right and the bars were right; only the pairing was wrong. A quote may only
    // touch bars that are known to be the same security.
    if (barsSymRef.current !== symRef.current) return;
    const bars = barsRef.current;
    if (!bars.length || !priceRef.current) return;
    const last = bars[bars.length - 1];
    if (!last) return;

    const close = livePrice;
    const high = Math.max(Number(last.high), close);
    const low = Math.min(Number(last.low), close);
    // Nothing to redraw if the tick is inside the bar and equal to the last close.
    if (close === last.close && high === last.high && low === last.low) return;

    const merged = { ...last, close, high, low };
    bars[bars.length - 1] = merged;
    try {
      priceRef.current.update(chartTypeOf(typeRef.current).map(merged));
    } catch { /* a series mid-teardown must not take the panel down */ }
    // Keep the readout in step with the candle it describes.
    setTail({
      bar: { o: merged.open, h: merged.high, l: merged.low, c: merged.close, v: merged.volume },
      prevClose: bars.length > 1 ? bars[bars.length - 2].close : null,
    });
  }, [livePrice]);

  // ── polling refresh. There is no stream to subscribe to; see REALTIME in chart-source.mjs ──
  useEffect(() => {
    if (!refreshEnabled) return undefined;
    const ms = refreshIntervalMs(tf);
    if (!ms) return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;   // no work in a background tab
      load({ incremental: true });
    }, ms);
    return () => clearInterval(id);
  }, [tf, load, refreshEnabled]);

  // ── ⚠️ THE SOCIAL SHARE CARD, DEFINED HERE AND NOT BESIDE exportPng ───────────────────────────
  //
  // It reads livePrice, liveIsRealtime, tail, compareRows, indicatorLegend, newsOpen and drawings —
  // every one of which is declared further up this function than exportPng is. A useCallback whose
  // DEPENDENCY ARRAY names a `const` declared later in the same scope throws a ReferenceError at
  // render time, not at call time, so placing this next to the other export would have broken the
  // chart on mount rather than when the button was pressed.
  const [shareOpen, setShareOpen] = useState(false);
  const [shareCapture, setShareCapture] = useState(null);

  /**
   * CAPTURE WHAT IS ON SCREEN, THEN OPEN THE CARD.
   *
   * ⚠️ THE SAME CAPTURE "Save chart image…" USES. chart.takeScreenshot() returns the library's own
   * canvas and our drawing layer is a canvas beside it; composeExport composites the two with no
   * caption. So the card frames the real pixels — the reader's interval, their indicators, their
   * compare lines, their evidence markers, their drawings — rather than redrawing a lookalike from
   * the data, which would be a second chart implementation whose divergences nobody could see.
   *
   * ⚠️ AND IT CAPTURES NOTHING ELSE ON THE PAGE. Only the chart's canvases are read, so a Terminal
   * panel's chrome, a neighbouring panel, a watchlist or a signed-in account's name cannot reach an
   * image that is about to be posted publicly.
   */
  /**
   * ── WHERE EACH EVIDENCE MARKER LANDED, AND WHAT IT SAYS ───────────────────
   *
   * A shared image has no hover, so an insider arrow on it is unexplained decoration. This reads
   * the positions back out of the live chart at capture time and hands them to the card, which
   * draws the words. The live chart is not touched: same markers, same colours, same sizes.
   *
   * ⚠️ COORDINATES COME FROM THE CHART, NOT FROM ARITHMETIC OVER THE BARS. timeToCoordinate and
   * priceToCoordinate are the library's own mapping, including whatever pan and zoom the reader
   * has applied — which is also what makes this honest about the VISIBLE range: a marker scrolled
   * off the edge returns null and simply has no label, rather than being drawn at a guessed x.
   *
   * ⚠️ AND THE Y IS THE BAR'S OWN HIGH OR LOW, matching the side the marker was placed on. Using
   * the close would float a belowBar label into the candle it belongs under.
   */
  const markerOverlay = useCallback(() => {
    const chart = chartRef.current;
    const series = priceRef.current;
    const built = evidenceBuiltRef.current;
    if (!chart || !series || !built?.markers?.length) return { markerCandidates: [], markerLegend: [] };
    const bars = barsRef.current || [];
    const barByTime = new Map(bars.map((b) => [typeof b.time === 'number' ? b.time : String(b.time), b]));
    const ts = chart.timeScale();
    const groups = [];
    for (const m of built.markers) {
      const items = built.byKey?.get(m.id) || [];
      if (!items.length) continue;
      const bar = barByTime.get(typeof m.time === 'number' ? m.time : String(m.time));
      if (!bar) continue;
      let x = null; let y = null;
      try { x = ts.timeToCoordinate(m.time); } catch { x = null; }
      try {
        y = series.priceToCoordinate(m.position === 'belowBar' ? bar.low : bar.high);
      } catch { y = null; }
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      groups.push({
        x, y,
        position: m.position,
        color: m.color,
        family: items[0]?.family,
        // The group's direction, as evidence-markers settled it: a bar carrying both a purchase and
        // a sale is 'mixed' and must not be called either.
        direction: items.length > 1 && items.some((e) => e.direction !== items[0].direction)
          ? 'mixed' : items[0]?.direction,
        items,
        // The canonical attention tag the chart already used to size this marker — not a second
        // significance rule invented for the export.
        prominent: Number(m.size) > TIER_SIZE.routine,
        epoch: barEpoch(m.time) ?? 0,
      });
    }
    // ⚠️ THE CANDIDATES ARE HANDED OVER UNPLANNED, AND THAT IS THE FIX FOR A REAL COLLISION. The
    // first version chose the labels HERE, in the chart's own CSS pixels, and the card then drew
    // them scaled into its frame — a 409px-tall landscape box showing a 540px chart compresses
    // every planned gap by 0.76, so chips that cleared each other by 110px landed 83px apart and
    // overlapped. Measured on production: three chips on TEAM drew over one another.
    //
    // Only the card knows its scale, and the two formats do not share one, so the plan belongs
    // there. This stays responsible for what it alone can know: where each marker actually is.
    return {
      markerCandidates: groups.slice(0, 200),
      markerLegend: shareLegend(groups),
    };
  }, []);

  const openShare = useCallback(() => {
    const chart = chartRef.current;
    const host = hostRef.current;
    let capture = null;
    if (chart && host) {
      // ── ⚠️ CAPTURED WIDER THAN THE CHART IS ON SCREEN, OR THE CARD IS A THIRD EMPTY ──────────
      //
      // The chart host is 664x540 on a 1440px viewport: aspect 1.23. A 1200x675 social card is
      // aspect 1.78. Contained — and it must be contained, because covering crops candles off both
      // ends — the capture fills 503 of 1128 usable pixels and 55% of the card's width is blank.
      // No arrangement of the frame fixes that; it is the capture's own shape.
      //
      // So the chart is briefly resized to the card's shape, screenshotted, and put back. The
      // VISIBLE LOGICAL RANGE IS SAVED AND RESTORED AROUND THE RESIZE, which is what makes this
      // honest: the reader's own bars are shown, the same first bar to the same last bar, drawn
      // across more pixels. Widening without restoring the range would reveal extra history the
      // reader had not chosen to look at.
      //
      // ⚠️ AND IT IS SKIPPED WHEN THERE ARE DRAWINGS. The drawing overlay is a separate canvas that
      // does not re-render inside this synchronous block, and composeExport stretches it over the
      // chart; the price scale does not scale with the plot, so a restored trendline would drift a
      // few per cent toward the right edge. A reader's own drawing landing in the wrong place is a
      // worse defect than a wide margin, so a chart with drawings keeps the narrower capture.
      // ⚠️ ONCE PER FORMAT, BECAUSE ONE CAPTURE CANNOT SERVE TWO ASPECTS. Landscape's chart box is
      // 804x409 and portrait's is 992x830: 1.97 against 1.20. A single capture sized for one
      // letterboxes badly in the other — capturing everything at landscape's shape would have left
      // the Instagram card 31% empty down its height, trading one blank margin for another.
      const hasDrawings = (drawingsRef.current?.length || 0) > 0;
      const w0 = host.clientWidth;
      const h0 = host.clientHeight;
      const range0 = (() => {
        try { return chart.timeScale().getVisibleLogicalRange(); } catch { return null; }
      })();
      const restore = () => {
        try {
          chart.resize(w0, h0);
          if (range0) chart.timeScale().setVisibleLogicalRange(range0);
        } catch { /* the next layout pass corrects it */ }
      };

      const captureAt = (aspect) => {
        const targetW = Math.round(h0 * aspect);
        let resized = false;
        if (!hasDrawings && Math.abs(targetW - w0) > 24) {
          try {
            chart.resize(targetW, h0);
            // ⚠️ THE READER'S OWN BARS, NOT MORE OF THEM. Widening without restoring the logical
            // range reveals history they did not choose to look at, which the brief forbids.
            if (range0) chart.timeScale().setVisibleLogicalRange(range0);
            resized = true;
          } catch { resized = false; }
        }
        let shot = null;
        try { shot = chart.takeScreenshot(); } catch { shot = null; }
        const capW = resized ? targetW : w0;
        if (!shot) { if (resized) restore(); return null; }
        const overlay = host.parentElement?.querySelector('canvas[data-cp-drawings]') || null;
        const pal = palette(themeRef.current);
        const composed = composeExport({
          chartCanvas: shot,
          overlayCanvas: overlay,
          width: capW,
          height: h0,
          // No caption: the card writes the symbol, interval and source itself, in the brand's
          // own type, and a second caption strip inside the frame would say it twice.
          caption: null,
          background: pal.background,
          textColor: pal.textStrong,
          subColor: pal.text,
          attribution: null,
        });
        if (!composed) { if (resized) restore(); return null; }
        {
          const made = {
            canvas: composed,
            width: composed.width,
            height: composed.height,
            // ⚠️ THE CSS SIZE AS WELL AS THE PIXEL SIZE, because the marker coordinates below are in
            // CSS pixels and the composed canvas is devicePixelRatio times larger. Without both, a
            // label would land at a third of its marker's position on a retina capture.
            cssWidth: capW,
            cssHeight: h0,
            background: pal.background,
            // ⚠️ THE PRICE SCALE'S WIDTH, so a marker chip is clamped to the PLOT and not to the
            // canvas. Without it a chip at the right-hand edge is painted across the price labels:
            // measured on CRESY, "Insider Sell $123K" sat over 16.00, 15.00 and 14.00.
            axisRight: (() => {
              try { return Number(chart.priceScale('right').width()) || 0; } catch { return 0; }
            })(),
            // ⚠️ markerOverlay() RUNS WHILE THE CHART IS STILL AT CAPTURE SIZE. Its coordinates
            // come from timeToCoordinate/priceToCoordinate, which answer for the CURRENT width;
            // reading them after the restore below would place every chip at 0.68 of its bar.
            ...markerOverlay(),
          };
          // ⚠️ PUT IT BACK BEFORE ANYTHING ELSE CAN PAINT, and before the next capture measures
          // anything. Every resize and its restore bracket a single synchronous block, so the
          // reader never sees the chart change width.
          if (resized) restore();
          return made;
        }
      };

      // ⚠️ THE ASPECTS COME FROM THE FRAME ITSELF, so a change to the card layout cannot leave the
      // capture shaped for the old one. shareFrame is the single definition of both chart boxes.
      const aspectOf = (id) => {
        const box = shareFrame(id).chart;
        return box.w / box.h;
      };
      const byFormat = {
        landscape: captureAt(aspectOf('landscape')),
        portrait: captureAt(aspectOf('portrait')),
      };
      restore();
      capture = byFormat.landscape || byFormat.portrait
        ? { ...(byFormat.landscape || byFormat.portrait), byFormat }
        : null;
    }
    setShareCapture(capture);
    setShareOpen(true);
  }, []);

  /**
   * EVERY FIGURE AND EVERY FLAG ON THE CARD, READ FROM LIVE STATE.
   *
   * ⚠️ NOT FROM DEFAULTS, which is the failure the brief names: a card showing a daily candlestick
   * with no overlays while the reader is looking at an hourly chart with two comparisons and an
   * EMA. compareRows, indicatorLegend, evidenceVis, newsOpen and drawings are the SAME values the
   * legend and the chips are rendered from.
   */
  const shareInfo = useMemo(() => {
    const tfMeta = timeframe(tf);
    const bars = barsRef.current || [];
    const lastBar = bars.length ? bars[bars.length - 1] : null;
    const price = priceSummary({
      price: livePrice,
      lastClose: tail?.bar?.c ?? null,
      prevClose: tail?.prevClose ?? null,
      realtime: liveIsRealtime,
      // The DELAYED claim is the chart's own, resolved by the entitlement, and this must not
      // disagree with the footer: a live price is not delayed because its history came from a
      // delayed source.
      delayed: !liveIsRealtime && meta?.delayed === true,
      asOf: barDateIso(lastBar?.time ?? null),
    });
    // compareRows carries the BASE symbol as well as the comparisons; only the others belong on a
    // "compared with" line.
    const comparisons = (compareRows || []).filter((r) => r && r.symbol && r.symbol !== sym);
    const indicatorNames = (indicatorLegend || [])
      .filter((l) => l.visible !== false && !l.unavailable)
      .map((l) => l.label)
      .filter(Boolean);
    const evidenceOn = hasEvidence && evidenceVis?.enabled !== false;
    const visibleEvidence = evidenceOn
      ? filterEvidence(evidence || [], evidenceVis).length
      : 0;
    return {
      symbol: sym,
      company: company || null,
      tfLabel: tfMeta?.label ?? tf,
      tfShort: tfMeta?.short ?? tf,
      chartTypeLabel: chartTypeOf(chartType).label,
      price,
      attribution: CHART_ATTRIBUTION,
      // ⚠️ THE STATE TOKEN, NOT A FINISHED URL. The share URL is only known once the composed PNG
      // has been uploaded, because its id is that image's own content hash — the card a platform
      // renders IS the reader's export, not a drawing of it. The modal does the upload and builds
      // the URL from what comes back. See lib/chart/chart-share-store.server.mjs.
      shareState: encodeChartState({
        tf,
        chartType,
        compare: compare || [],
        indicators: (active || []).filter((a) => a.visible !== false).map((a) => a.id),
        evidenceOn: hasEvidence ? evidenceVis?.enabled !== false : true,
        newsOn: newsOpen,
        defaultTf: initialTimeframe,
        defaultChartType: DEFAULT_VIEW.chartType,
      }),
      stateLines: chartStateLines({
        tfLabel: tfMeta?.label ?? tf,
        chartTypeLabel: chartTypeOf(chartType).label,
        compare: comparisons,
        indicators: indicatorNames,
        evidenceOn,
        evidenceCount: visibleEvidence,
        newsOn: newsOpen,
        drawings: (drawings || []).filter((d) => d.visible !== false).length,
        extendedHours: extended === true && supportsExtendedHours(tf),
      }),
    };
  }, [sym, company, tf, chartType, livePrice, liveIsRealtime, tail, meta, compareRows,
    indicatorLegend, evidenceVis, evidence, hasEvidence, newsOpen, drawings, extended]);

  const shareLink = useMemo(() => chartShareUrl(
    typeof window === 'undefined' ? 'https://www.catalystpit.com' : window.location.origin,
    sym,
    {
      tf,
      chartType,
      compare: (compare || []),
      indicators: (active || []).filter((a) => a.visible !== false).map((a) => a.id),
      evidenceOn: hasEvidence ? evidenceVis?.enabled !== false : true,
      newsOn: newsOpen,
      defaultTf: initialTimeframe,
      // The registry's own default, so an unchanged chart type adds no parameter — and so the id
      // written here is the id the parser accepts back. See chartShareUrl.
      defaultChartType: DEFAULT_VIEW.chartType,
    },
  ), [sym, tf, chartType, compare, active, evidenceVis, hasEvidence, newsOpen, initialTimeframe]);

  /**
   * ── ⚠️ SEEDING THE CHART FROM A SHARED LINK ───────────────────────────────
   *
   * A copied share link carries the interval, the comparisons, the indicators and whether the
   * evidence and news markers were on, so the person who opens it sees the chart that was shared
   * rather than their own saved layout. `initialShared` is parsed by the HOST (the ticker page) and
   * is null everywhere else, so a Terminal panel and an ordinary visit are untouched.
   *
   * ⚠️ IT RUNS ONCE, AND IT RUNS AFTER THE STORED SETTINGS ARE LOADED. The effect that reads
   * localStorage is keyed on `scope`, which resolves asynchronously; an earlier seeding would be
   * overwritten the moment the account resolved. Effects run in declaration order, so this one is
   * declared here, at the foot of the component, deliberately — and the ref makes it a one-shot, so
   * a later sign-in restores the reader's OWN layout rather than re-imposing the link's.
   *
   * ⚠️ AND IT NEVER WRITES THE LINK'S STATE TO STORAGE AS THE DEFAULT. Only `compare` goes through
   * setView, because the compare list is re-validated against the symbol from view.compare on every
   * change and a value held outside it would be reverted on the next render. The rest is React
   * state: open a link, look at it, and the reader's own saved chart is still theirs next visit.
   */
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !initialShared || !scope) return;
    seeded.current = true;
    const s = initialShared;
    if (s.tf && timeframe(s.tf)) setTf(s.tf);
    if (s.chartType && CHART_TYPES.some((t) => t.id === s.chartType)) {
      setView((v) => ({ ...v, chartType: s.chartType }));
    }
    if (Array.isArray(s.compare) && s.compare.length) {
      const next = normaliseCompareList(s.compare, sym).slice(0, MAX_COMPARE);
      if (next.length) { viewDirty.current = true; setView((v) => ({ ...v, compare: next })); }
    }
    if (Array.isArray(s.indicators) && s.indicators.length) {
      // Built through the SAME coercion the stored payload goes through, so a hand-edited link
      // cannot smuggle in an indicator the registry does not declare or a parameter it refuses.
      const built = [];
      for (const id of s.indicators) {
        const inst = __coerceInstance({ id }, built);
        if (inst && !built.some((e) => e.id === inst.id)) built.push(inst);
      }
      if (built.length) setActive(built);
    }
    if (s.evidenceOn === false) setEvidenceVis((v) => ({ ...(v || {}), enabled: false }));
    if (s.newsOn === true) setNewsOpen(true);
  }, [initialShared, scope, sym]);

  const p = palette(theme);
  const canExtend = supportsExtendedHours(tf);
  // The control appears only where evidence is actually supplied — a Terminal chart with no host
  // query must not grow a menu that governs nothing.
  const btn = (label, active, onClick, key) => (
    <button key={key ?? label} onClick={onClick} type="button"
      style={{
        background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px 9px', borderRadius: 4,
        fontFamily: "'DM Sans',sans-serif", fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0,
        color: active ? p.textStrong : p.text, fontWeight: active ? 700 : 400,
        borderBottom: active ? `2px solid ${p.up}` : '2px solid transparent',
      }}>{label}</button>
  );

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      style={{
        display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, outline: 'none',
        // FULLSCREEN IS A FIXED OVERLAY, not the browser Fullscreen API. That API takes the whole
        // tab, which is wrong inside a Terminal workspace where the chart is one panel among
        // several, and some browsers refuse it without a user gesture. A positioned overlay keeps
        // the rest of the app addressable and behaves identically in both hosts.
        ...(fullscreen ? {
          position: 'fixed', inset: 0, zIndex: 200, background: p.background, padding: 12,
        } : null),
      }}>
      {/* TOP TOOLBAR — chart-level controls only. Drawing tools live on the left rail; the
          indicator controls live behind the Indicators button rather than spilling across here. */}
      {showToolbar && (
        // SYMBOL → TIMEFRAME → CHART TYPE → INDICATORS, hard left, then the view controls pushed
        // right. That is the order a trader's hand already knows, and it is why the symbol is the
        // first control rather than a label in the panel's title bar: the thing you change most
        // often should be the thing nearest where you are looking.
        //
        // NOWRAP, NEVER TWO ROWS. A second toolbar row steals chart height, which is the one thing
        // a panel has least of. When the panel is too narrow, lower-priority controls move into the
        // ⋯ menu instead — symbol, timeframe and chart type always survive.
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '0 2px 6px',
          flexWrap: 'nowrap', minWidth: 0, flexShrink: 0 }}>
          <SymbolSearch theme={theme} symbol={sym} onPick={onSymbolPick || setSym} seed={symbolSeed}
            width={narrow ? 64 : 84} />

          <div style={{ width: 1, height: 16, background: p.border, margin: '0 4px', flexShrink: 0 }} />

          {/* TIMEFRAME → CHART TYPE → INDICATORS → the rest, in that order.

              ONE COMPACT CONTROL, AT EVERY WIDTH, showing the selected interval. The row of nine
              buttons it replaces could not survive the registry growing to twenty intervals — it
              already consumed the whole toolbar at panel widths a user actually drags to, and
              minutes and hours would have made that three rows. The short label ("15m", "YTD") is
              the selection; the full name is in the menu, where it is being read.

              Grouped from the registry, so a new interval appears under its own heading with no
              change here, and the menu scrolls rather than overflowing (Popover caps its height
              against the window). */}
          <Dropdown theme={theme} width={210} menuLabel="Timeframe"
            title={`Timeframe — ${timeframe(tf)?.label ?? tf}`}
            label={timeframe(tf)?.short ?? tf} buttonWidth={44}>
            {timeframesByGroup().map((g) => (
              <Fragment key={g.id}>
                <MenuLabel theme={theme}>{g.label}</MenuLabel>
                {g.items.map((t) => {
                  // An interval the current provider cannot serve is shown but NOT selectable, with
                  // the reason on hover. Hiding it would misrepresent the product; enabling it would
                  // mean drawing candles we do not have.
                  const why = unavailableReason(t.id);
                  return (
                    <MenuItem key={t.id} theme={theme} active={t.id === tf} disabled={!!why}
                      title={why || undefined} onClick={() => setTf(t.id)}
                      right={why ? 'n/a' : undefined}>{t.label}</MenuItem>
                  );
                })}
              </Fragment>
            ))}
          </Dropdown>

          {/* ONE chart-type control, rendered from the registry — adding Heikin Ashi later puts it
              in this menu with no toolbar change, and nothing unsupported is ever listed.

              ICON ONLY, AT EVERY WIDTH. The selected type is shown by its icon, never by its name:
              a permanent "Candlestick" in the toolbar spends horizontal room on something the user
              picked and can already see in the chart, and it would grow again with every longer name
              added later. The name belongs in the menu, where it is read; the tooltip carries the
              purpose on hover.

              The menu itself is a portalled popover anchored under this icon (ChartUI's Popover), so
              it overlays the chart and is clipped by the window rather than by the Terminal panel. */}
          <Dropdown theme={theme} width={180} menuLabel="Chart type"
            title={`Chart type — ${chartTypeOf(chartType).label}`}
            label={<VectorIcon shapes={chartTypeOf(chartType).shapes} glyph={chartTypeOf(chartType).glyph} />}>
            {CHART_TYPES.map((t) => (
              <MenuItem key={t.id} theme={theme} active={t.id === chartType}
                onClick={() => patchView({ chartType: t.id })}
                left={<VectorIcon shapes={t.shapes} glyph={t.glyph} />}>{t.label}</MenuItem>
            ))}
          </Dropdown>

          {/* The prominent Indicators button. Everything about indicators lives behind it. */}
          {!overflowed && (
            <ToolButton theme={theme} width={narrow ? 30 : 92} title="Indicators"
              active={browserOpen || active.length > 0} onClick={() => setBrowserOpen(true)}>
              {narrow ? 'ƒ' : (
              <>
                <span>ƒ</span><span>Indicators</span>
                {/* The count sits in a FIXED-WIDTH slot. Letting it widen the button shifted every
                    control to its right the moment an indicator was added or removed. */}
                <span style={{ width: 10, textAlign: 'right', opacity: active.length ? 1 : 0 }}>
                  {active.length || ''}
                </span>
              </>
            )}
            </ToolButton>
          )}

          {/* COMPARE. In the spirit of Indicators: one control, everything behind it. Hidden at
              the narrowest widths for the same reason Indicators is — a second toolbar row costs
              chart height, which is the one thing this surface cannot spend. The chips themselves
              render over the chart, where the lines they describe are. */}
          {!overflowed && (
            <ToolButton theme={theme} width={narrow ? 30 : 88} title="Compare symbols"
              active={compareOpen || compare.length > 0} onClick={() => setCompareOpen((o) => !o)}>
              {narrow ? '⇄' : (
                <>
                  <span>⇄</span><span>Compare</span>
                  <span style={{ width: 10, textAlign: 'right', opacity: compare.length ? 1 : 0 }}>
                    {compare.length || ''}
                  </span>
                </>
              )}
            </ToolButton>
          )}

          {/* EVIDENCE VISIBILITY. One control, in the spirit of Indicators — four permanent
              switches across the toolbar would crowd out everything else. Rendered only when the
              host actually supplies evidence, so the Terminal's charts do not grow a menu that
              controls nothing. */}
          {!overflowed && hasEvidence && (
            <Dropdown theme={theme} title="Evidence" menuLabel="Evidence markers"
              width={236} buttonWidth={narrow ? 30 : 86}
              active={!allFamiliesOn(evidenceVis)}
              label={narrow ? '◆' : (
                <>
                  <span>◆</span><span>Evidence</span>
                  <span style={{ width: 10, textAlign: 'right', opacity: allFamiliesOn(evidenceVis) ? 0 : 1 }}>
                    {allFamiliesOn(evidenceVis) ? '' : visibleFamilyCount(evidenceVis)}
                  </span>
                </>
              )}>
              {evidenceMenuItems({ theme, vis: evidenceVis, onChange: setEvidenceVis })}
            </Dropdown>
          )}

          {/* NEWS — the fast inspection of the ticker being analysed, next to the two other
              things a reader asks of a chart they are looking at. It opens a drawer over the chart
              rather than a panel beside it, because the question is about THIS chart's symbol and
              the answer is wanted for a moment. The persistent panel still exists in + Add panel
              for anyone who wants one open all day. */}
          {!overflowed && (
            <ToolButton theme={theme} width={narrow ? 30 : 72} title="News for this ticker"
              active={newsOpen} onClick={() => setNewsOpen((v) => !v)}>
              {narrow ? '▤' : (<><span>▤</span><span>News</span></>)}
            </ToolButton>
          )}

          {/* SHARE — beside Compare, Evidence and News, because it is a question about THIS chart
              in the state it is in, which is what those three also are. It captures first and
              opens the card second, so what is framed is what was on screen when it was pressed.

              ⚠️ IT IS ALSO IN THE OVERFLOW MENU BELOW. The rule this file already states twice:
              resizing a panel may MOVE an action, it may not REMOVE one — News and then Compare
              were each dropped outright below the threshold, which took a capability away from
              every phone. The same openShare, not a second implementation. */}
          {!overflowed && (
            <ToolButton theme={theme} width={narrow ? 30 : 74} title="Share this chart"
              active={shareOpen} onClick={openShare}>
              {narrow ? '↗' : (<><span>↗</span><span>Share</span></>)}
            </ToolButton>
          )}

          {/* The actual marker legend belongs in the unused desktop toolbar space.
              On a narrower chart it wraps below the controls, never over candles. */}
          {inlineEvidenceLegend && <EvidenceMarkerLegend theme={theme} inline />}
          {/* Everything from here is pushed to the right-hand end of the same toolbar. */}
          <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
            {overflowed
              // THE OVERFLOW MENU, not a second row. Indicators leads it because it is the first
              // thing dropped and the first thing wanted back. The view rows are the SAME rows the
              // settings menu renders — shared, not copied, so the two cannot drift apart.
              ? (
                <Dropdown theme={theme} title="More chart controls" menuLabel="More chart controls"
                  align="right" width={198} label="⋯">
                  <MenuItem theme={theme} role="menuitem" left="ƒ"
                    active={active.length > 0} onClick={() => setBrowserOpen(true)}
                    right={active.length ? String(active.length) : undefined}>Indicators</MenuItem>
                  {/* ⚠️ RESIZING A PANEL MAY MOVE AN ACTION. IT MAY NOT REMOVE ONE.
                      News was dropped outright below the overflow threshold — the button simply
                      stopped rendering — so dragging a Terminal panel narrow took a capability away
                      rather than relocating it. Indicators and the evidence rows were already
                      here; this is the same action, not a second one: the SAME setNewsOpen toggling
                      the SAME drawer, which is why it also reads as active when the drawer is open. */}
                  <MenuItem theme={theme} role="menuitemcheckbox" left="▤"
                    active={newsOpen} closeOnPick={false}
                    onClick={() => setNewsOpen((v) => !v)}
                    right={newsOpen ? 'Open' : undefined}>News</MenuItem>
                  {/* ⚠️ THE SAME RULE NEWS NEEDED, BROKEN AGAIN BY A NEWER CONTROL — and measured in
                      a real browser rather than argued about: at 390×844, Compare's button was not
                      in the DOM at all, so symbol comparison was unreachable on a phone while being
                      fully present in the bundle. `overflowed` is 330px, and a phone chart is under
                      it, which means EVERY phone. The comment four rows up already states the rule:
                      resizing may MOVE an action, it may not REMOVE one.

                      The SAME setCompareOpen toggling the SAME box — not a second implementation —
                      and the chips and add-field render on `compareOpen`, which never consulted
                      `overflowed`, so they appear here exactly as they do on a wide toolbar. */}
                  <MenuItem theme={theme} role="menuitemcheckbox" left="⇄"
                    active={compareOpen || compare.length > 0} closeOnPick={false}
                    onClick={() => setCompareOpen((v) => !v)}
                    right={compare.length ? String(compare.length) : undefined}>Compare</MenuItem>
                  {/* The same openShare the wide toolbar calls — see the note on the Share button:
                      a narrow panel may relocate this action but may not remove it. */}
                  <MenuItem theme={theme} role="menuitem" left="↗" onClick={openShare}>Share chart…</MenuItem>
                  {/* The SAME rows the wide toolbar renders, so the two cannot drift apart — the
                      established pattern here for the view rows below. */}
                  {hasEvidence && evidenceMenuItems({ theme, vis: evidenceVis, onChange: setEvidenceVis })}
                  <MenuItem theme={theme} role="menuitemcheckbox" active={fullscreen}
                    closeOnPick={false} onClick={() => setFullscreen((v) => !v)}
                    right={fullscreen ? 'On' : 'Off'}>Fullscreen</MenuItem>
                  {viewMenuItems({ theme, view, canExtend, onPatch: patchView, onReset: resetView })}
                </Dropdown>
              )
              : (
                <>
                  <ChartMenu theme={theme} view={view} canExtend={canExtend}
                    onPatch={patchView} onReset={resetView} />
                  {btn(fullscreen ? '⤢' : '⛶', fullscreen, () => setFullscreen((v) => !v), 'full')}
                </>
              )}
          </span>
        </div>
      )}

      {showToolbar && showEvidenceLegend && !inlineEvidenceLegend && <EvidenceMarkerLegend theme={theme} inline={false} />}
      {!intraday && (meta?.priceContinuity?.possibleBreaks > 0 || meta?.priceContinuity?.usable === false) && (
        <div role="status" style={{ flexShrink: 0, margin: '3px 0', padding: '4px 8px', fontSize: 11, color: p.text, border: `1px solid ${p.border}`, borderRadius: 4 }}>
          {meta.priceContinuity.lastBreak ? `Large historical price change on ${meta.priceContinuity.lastBreak}. Check news or corporate actions before interpreting returns across it.` : 'Historical quotes may be too small or inconsistent for reliable return comparisons.'}
        </div>
      )}

      {/* THE RAIL IS A SIBLING OF THE CHART, NOT AN OVERLAY. Sitting beside it means it can never
          cover a candle, a price label or the time axis — which is exactly what a floating palette
          does in a small Terminal panel. The chart takes the remaining width and autosizes. */}
      <div style={{ display: 'flex', flex: 1, minHeight: height || 0, gap: 0 }}>
        {showToolbar && (
          <DrawingRail
            theme={theme} activeTool={activeTool} onPick={setActiveTool}
            selected={selectedIds.length > 0} onDelete={deleteSelected}
            count={drawings.length} showDrawings={view.showDrawings}
            onToggleShow={toggleShowDrawings}
            onClearAll={clearAllDrawings}
            onOpenManager={openManager}
            onUndo={undoDrawings} onRedo={redoDrawings}
            canUndo={canUndo(historyRef.current)} canRedo={canRedo(historyRef.current)}
            compact={narrow}
          />
        )}

        <div style={{ position: 'relative', flex: 1, minWidth: 0, minHeight: 0 }}
          // THE CHART GETS ITS OWN CONTEXT MENU. Suppressed only over the chart surface, so the
          // browser's menu still works everywhere else in the app — including on the toolbar, where
          // "copy" and "inspect" are sometimes genuinely wanted.
          onContextMenu={(e) => {
            e.preventDefault();
            // WHICH MENU depends on where the click landed. Inside the right-hand price scale the
            // question is about the scale; over the plot it is about the chart. The scale's width
            // is read from the live chart rather than assumed, because it grows with the price.
            const box = e.currentTarget.getBoundingClientRect();
            let scaleW = 0;
            try { scaleW = chartRef.current?.priceScale('right').width() ?? 0; } catch { scaleW = 0; }
            const onScale = scaleW > 0 && (e.clientX - box.left) > (box.width - scaleW);
            if (onScale) setScaleMenuAt({ x: e.clientX, y: e.clientY });
            else setMenuAt({ x: e.clientX, y: e.clientY });
          }}>
        {/* ⚠️ THE DRAWER TAKES ROOM FROM THE CHART; IT DOES NOT COVER IT.
            As an overlay it sat on top of the right-hand side — which is exactly where the newest
            candles and the current price label are, so opening News hid the one thing a trader has
            News open to react to. Shrinking this box instead makes the chart's own autoSize observer
            resize the series: the newest bar stays at the right edge of what is left, the price
            label comes with it, and closing restores the full width. No remount, no refetch, and
            the indicators, drawings and evidence markers are all redrawn from state they never lost.
            The drawing canvas lives in the same box so it can never drift out of register. */}
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: newsOpen ? NEWS_DRAWER_W : 0,
          transition: 'right 120ms ease' }}>
          <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />

        {/* Drawings live on a canvas over the chart, sharing its scales. Mounted once the chart
            instance exists — chartReady is what says so. */}
        {/* ⚠️ MAGNET IS PINNED OFF BELOW, NOT READ FROM THE VIEW. Its control is gone from the UI, and
            a saved view carrying magnet: true would otherwise snap every anchor for ever with nothing
            left to turn it off. The snapping code itself is untouched — this is the one place that
            asks for it, so passing false is the whole switch, and restoring the control is putting
            view.magnet back in one prop. */}
        {chartReady > 0 && chartRef.current && priceRef.current && (
          <DrawingLayer
            chart={chartRef.current} series={priceRef.current} theme={theme}
            symbol={sym} bars={barsRef.current}
            drawings={drawings} onChange={updateDrawings}
            activeTool={activeTool} onToolUsed={() => setActiveTool(null)}
            selectedIds={selectedIds} onSelect={selectDrawing}
            onOpenSettings={openSettingsFor}
            visible={view.showDrawings} style={drawStyle} magnet={false}
            clearSignal={clearSignal} toolDefaults={toolDefaults}
            onRequestText={requestNote}
            onSelectionBox={setSelBox}
          />
        )}
        </div>

        {/* ⚠️ THE FLOATING TOOLBAR FOR THE SELECTED DRAWING — a sibling of the canvas inside the
            same relative box, so its coordinates ARE the canvas's coordinates and no offset
            arithmetic stands between the two. It replaces the rail's "Selected drawing" panel
            entirely; there is no second path to those controls. Shown for one selection: the
            controls are drawing-type aware, and a mixed selection has no single type to be aware
            of — restyling several at once still works from the rail, and the count is stated here
            so a user can see the toolbar is speaking for one of them. */}
        {selBox && selectedIds.length > 0 && (
          <DrawingToolbar
            theme={theme}
            drawing={drawings.find((d) => d.id === selectedIds[0]) || null}
            extraCount={selectedIds.length - 1}
            box={selBox.box} plot={selBox.plot}
            onStyle={applyStyle} onPatch={patchSelected}
            onDelete={deleteSelected} onOpenSettings={openSettingsFor}
          />
        )}

        {/* ⚠️ THE NEWS DRAWER — ABSOLUTE, OVER THE CHART, AND THE CHART IS STILL THERE.
            It shares the relative box with the canvas rather than replacing it, so closing it
            reveals the same chart instance with the same zoom, the same drawings and the same
            indicators. Nothing about the chart is torn down or rebuilt by this. */}
        {newsOpen && (
          <div style={{
            position: 'absolute', right: 0, top: 0, bottom: 0, zIndex: 7,
            width: NEWS_DRAWER_W,
            display: 'flex', flexDirection: 'column',
            background: palette(theme).background,
            borderLeft: `1px solid ${palette(theme).border}`,
            boxShadow: '-6px 0 18px rgba(0,0,0,0.18)',
          }}
            // The chart canvas below reads pointer events for drawing and panning; a click in the
            // drawer is not a click on the chart.
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
          >
            <TickerNewsBody symbol={sym} compact onClose={() => setNewsOpen(false)} />
          </div>
        )}

        {/* The evidence detail, anchored to the marker that was clicked. */}
        <EvidenceCard
          detail={markerDetail || markerHover}
          theme={theme}
          onClose={() => { setMarkerDetail(null); setMarkerHover(null); }}
          hostWidth={hostRef.current?.clientWidth || 0}
          hostHeight={hostRef.current?.clientHeight || 0}
        />

        {/* THE LEGEND. Symbol, interval, O/H/L/C, change and every indicator's value, always
            populated — from the crosshair when the pointer is on the chart, from the last bar when
            it is not. See ChartLegend. */}
        {status === 'ready' && (cursor || tail) && (
          <ChartLegend
            theme={theme} symbol={sym}
            intervalLabel={timeframe(tf)?.short ?? tf}
            chartTypeLabel={chartTypeOf(chartType).label}
            // The DELAYED badge answers the same question as the footer and must not disagree with
            // it: a live price is not delayed just because its history came from a delayed source.
            delayed={!liveIsRealtime && meta?.delayed === true}
            bar={(cursor || tail).bar} prevClose={(cursor || tail).prevClose}
            compact={narrow}
            // THE STUDIES THEMSELVES ARE UNTOUCHED by this flag — it reaches only the legend rows.
            // The plots, the guides and the separate RSI/MACD panes are built in redrawIndicators,
            // which never reads it.
            indicatorsCollapsed={view.legendCollapsed === true}
            onToggleIndicators={() => patchView({ legendCollapsed: !viewRef.current.legendCollapsed })}
            indicators={indicatorLegend.map((l) => ({ ...l, value: cursor?.values?.[l.key] ?? null }))}
            onToggleIndicator={(key) => setActive((list) => list.map(
              (a) => (a.key === key ? { ...a, visible: a.visible === false } : a)))}
            onSettingsIndicator={(key) => { setFocusIndicator(key); setBrowserOpen(true); }}
            onRemoveIndicator={(key) => setActive((list) => list.filter((a) => a.key !== key))}
          />
        )}

        {/* ── COMPARISON CHIPS AND THE ADD BOX ───────────────────────────────────
            One row per symbol on the chart, in the line's own colour, with its percent change over
            the period shown — and a row for every symbol that could NOT be compared, carrying the
            reason. `partial` is the honest bit: a symbol whose history starts inside the window has
            outperformed over a DIFFERENT period, and two numbers side by side would otherwise read
            as an answer to one question.

            Positioned under the legend and over the chart, so the figures sit beside the lines they
            describe, and sized in the same small type the legend uses so it reads on a phone. */}
        {(compareOpen || compareRows.length > 1) && (
          <div style={{
            position: 'absolute', left: 8, top: compareOpen ? 86 : 74, zIndex: 7,
            maxWidth: 'min(92%, 320px)', display: 'flex', flexDirection: 'column', gap: 4,
            pointerEvents: 'auto',
          }}>
            {compareOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const next = addCompare(compare, compareDraft, sym);
                  if (next !== compare) setCompareList(next);
                  setCompareDraft('');
                }}
                style={{ display: 'flex', gap: 4, alignItems: 'center' }}
              >
                <input
                  value={compareDraft}
                  onChange={(e) => setCompareDraft(e.target.value.toUpperCase().slice(0, 10))}
                  placeholder={compare.length >= MAX_COMPARE ? `${MAX_COMPARE} maximum` : 'Add symbol'}
                  disabled={compare.length >= MAX_COMPARE}
                  aria-label="Add a symbol to compare"
                  autoFocus
                  style={{
                    width: 112, fontSize: 11, padding: '4px 6px', borderRadius: 4,
                    border: `1px solid ${palette(theme).grid}`, background: palette(theme).background,
                    color: palette(theme).text, outline: 'none',
                  }}
                />
                <button type="submit" disabled={!compareDraft || compare.length >= MAX_COMPARE}
                  style={{
                    fontSize: 11, padding: '4px 8px', borderRadius: 4, cursor: 'pointer',
                    border: `1px solid ${palette(theme).grid}`, background: palette(theme).background,
                    color: palette(theme).text,
                  }}>Add</button>
                <button type="button" onClick={() => { setCompareOpen(false); setCompareDraft(''); }}
                  aria-label="Close compare" title="Close"
                  style={{
                    fontSize: 11, padding: '4px 7px', borderRadius: 4, cursor: 'pointer',
                    border: `1px solid ${palette(theme).grid}`, background: palette(theme).background,
                    color: palette(theme).text,
                  }}>×</button>
              </form>
            )}
            {compareRows.map((row) => (
              <div key={row.symbol + (row.isBase ? ':base' : '')} style={{
                display: 'flex', alignItems: 'center', gap: 6, fontSize: 11,
                background: palette(theme).background, border: `1px solid ${palette(theme).grid}`,
                borderRadius: 4, padding: '3px 6px', color: palette(theme).text,
              }}>
                <span style={{ width: 9, height: 2, background: row.color, flex: '0 0 auto' }} />
                <span style={{ fontWeight: 600 }}>{row.symbol}</span>
                {row.refused ? (
                  <span style={{ opacity: 0.75 }}>{row.text}</span>
                ) : (
                  <>
                    <span>{formatPercent(row.percent)}</span>
                    {/* ⚠️ NOT A WARNING ICON — A PERIOD. "from 2026-06-11" is the only thing that
                        makes this row's number comparable to the one above it. */}
                    {row.partial && <span style={{ opacity: 0.7 }}>from {String(row.from)}</span>}
                  </>
                )}
                {!row.isBase && (
                  <button type="button" title={`Remove ${row.symbol}`} aria-label={`Remove ${row.symbol}`}
                    onClick={() => setCompareList(removeCompare(compare, row.symbol))}
                    style={{
                      marginLeft: 'auto', border: 'none', background: 'transparent', cursor: 'pointer',
                      color: palette(theme).text, opacity: 0.6, fontSize: 12, lineHeight: 1, padding: '0 2px',
                    }}>×</button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* THE TIMEFRAME BOX. Small, centred over the chart, and gone the moment it is done with —
            it is a keystroke accelerator, not a dialog. */}
        {quickTf && (
          <QuickTimeframe
            theme={theme}
            state={quickTf}
            onChange={setQuickTf}
            onCommit={(id) => { setTf(id); setQuickTf(null); }}
            onClose={() => setQuickTf(null)}
          />
        )}

        {/* SCROLL TO THE LATEST BAR. Appears only once the user has scrolled away from it, sits
            clear of the time axis, and is the one control on the chart surface itself. */}
        {status === 'ready' && scrolledBack && (
          <button type="button" title="Scroll to the most recent bar"
            aria-label="Scroll to the most recent bar"
            onClick={() => { try { chartRef.current?.timeScale().scrollToRealTime(); } catch { /* no-op */ } }}
            style={{
              position: 'absolute', right: 58, bottom: 26, zIndex: 6, width: 22, height: 22,
              display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
              borderRadius: '50%', cursor: 'pointer', fontSize: 11, lineHeight: 1,
              background: p.tooltipBg, border: `1px solid ${p.tooltipBorder}`, color: p.text,
              boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
            }}>›</button>
        )}

        {status === 'loading' && (
          <div style={{ position: 'absolute', inset: 0, borderRadius: 6, background: p.background, opacity: 0.85,
            animation: 'cp-pulse 1.5s ease-in-out infinite' }} />
        )}
        {status === 'empty' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: p.text, fontSize: 13, fontStyle: 'italic' }}>No price history for this range</div>
        )}
        {/* ⚠️ A REFUSAL, NAMED — AND THE FREE ALTERNATIVE OFFERED IN THE SAME BREATH. The reader
            asked for an interval their plan does not include; the chart says so, switches them back
            with one click, and only then mentions Pro. An upgrade prompt that does not also hand
            back something usable is a dead end dressed as an offer. */}
        {status === 'gated' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 10,
            alignItems: 'center', justifyContent: 'center', padding: 16, textAlign: 'center' }}>
            <div style={{ color: p.text, fontSize: 13, fontWeight: 600 }}>
              {timeframe(tf)?.short ?? tf} charts require a free account
            </div>
            <div style={{ color: p.text, opacity: 0.75, fontSize: 12, maxWidth: 360, lineHeight: 1.5 }}>
              Daily and longer charts are free, with every indicator and drawing tool.
              Sign in to view intraday intervals.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              {gate?.allowed?.includes(DEFAULT_TIMEFRAME) && (
                <button type="button" onClick={() => setTf(DEFAULT_TIMEFRAME)}
                  style={{ cursor: 'pointer', background: 'transparent', border: `1px solid ${p.border}`,
                    borderRadius: 5, padding: '6px 12px', color: p.text, fontSize: 12 }}>
                  Back to {timeframe(DEFAULT_TIMEFRAME)?.short ?? DEFAULT_TIMEFRAME}
                </button>
              )}
              <TickerAuthLink symbol={sym} href="/sign-in"
                style={{ background: '#5AB87A', color: '#fff', borderRadius: 5, padding: '6px 12px',
                  fontSize: 12, fontWeight: 600, textDecoration: 'none' }}>
                Sign in
              </TickerAuthLink>
            </div>
          </div>
        )}
        {status === 'error' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 8,
            alignItems: 'center', justifyContent: 'center', color: p.text, fontSize: 13 }}>
            <span style={{ fontStyle: 'italic' }}>Chart data unavailable</span>
            <button type="button" onClick={() => load()} style={{ cursor: 'pointer', background: 'transparent',
              border: `1px solid ${p.border}`, borderRadius: 4, padding: '3px 10px', color: p.text, fontSize: 11 }}>Retry</button>
          </div>
        )}

      </div>

      </div>{/* rail + chart row */}

      <DrawingManager
        open={managerOpen} onClose={() => setManagerOpen(false)}
        theme={theme} symbol={sym} drawings={drawings} selectedIds={selectedIds}
        onSelect={selectDrawing} onChange={updateDrawings}
        onDuplicate={duplicateDrawing} onClearAll={() => { clearAllDrawings(); setManagerOpen(false); }}
        onSettings={(id) => { setManagerOpen(false); setSettingsId(id); }}
        onReorder={reorder} onBulk={bulkAction}
      />

      {/* ONE SETTINGS DIALOG for whichever drawing is open — what it shows is decided by what that
          TOOL declares it supports, so a new tool needs no change here. */}
      <DrawingSettings
        open={!!settingsId} onClose={() => setSettingsId(null)} theme={theme}
        drawing={drawings.find((d) => d.id === settingsId) || null}
        onChange={(next) => {
          updateDrawings((ds) => ds.map((d) => (d.id === next.id ? next : d)), `settings:${next.id}`);
          // The settings a user just chose become that tool's defaults, so the next one starts here.
          setToolDefaults((prev) => { const map = rememberToolDefaults(prev, next); saveToolDefaults(map, preferenceSlot); return map; });
        }}
      />

      {/* THE CHART CONTEXT MENU — opens AT THE CURSOR, over the chart, and lists only actions this
          chart actually supports. Built on the same portalled Popover as every other chart menu, so
          it cannot be clipped by the Terminal panel and it dismisses identically. */}
      <Popover theme={theme} open={!!menuAt} point={menuAt} onClose={() => setMenuAt(null)}
        width={212} label="Chart actions">
        <MenuItem theme={theme} role="menuitem" disabled={!canUndo(historyRef.current)}
          onClick={undoDrawings} right="Ctrl+Z">Undo</MenuItem>
        <MenuItem theme={theme} role="menuitem" disabled={!canRedo(historyRef.current)}
          onClick={redoDrawings} right="Ctrl+Y">Redo</MenuItem>
        <MenuItem theme={theme} role="menuitem" onClick={resetView}>Reset view</MenuItem>
        {scrolledBack && (
          <MenuItem theme={theme} role="menuitem"
            onClick={() => { try { chartRef.current?.timeScale().scrollToRealTime(); } catch { /* no-op */ } }}>
            Scroll to latest bar
          </MenuItem>
        )}
        <MenuItem theme={theme} role="menuitem" left="ƒ" onClick={() => setBrowserOpen(true)}
          right={active.length ? String(active.length) : undefined}>Add indicator…</MenuItem>
        <MenuLabel theme={theme}>Scale</MenuLabel>
        <MenuItem theme={theme} role="menuitemcheckbox" active={!!view.logScale} closeOnPick={false}
          onClick={() => patchView({ logScale: !view.logScale })}
          right={view.logScale ? 'Log' : 'Linear'}>Price scale</MenuItem>
        <MenuItem theme={theme} role="menuitemcheckbox" active={!!view.autoScale} closeOnPick={false}
          onClick={() => patchView({ autoScale: !view.autoScale })}
          right={view.autoScale ? 'On' : 'Off'}>Auto scale</MenuItem>
        {canExtend && (
          <MenuItem theme={theme} role="menuitemcheckbox" active={!!view.extended} closeOnPick={false}
            onClick={() => patchView({ extended: !view.extended })}
            right={view.extended ? 'On' : 'Off'}>Extended hours</MenuItem>
        )}
        {selectedIds.length > 0 && (
          <>
            <MenuLabel theme={theme}>
              {selectedIds.length > 1 ? `${selectedIds.length} selected` : 'Selected drawing'}
            </MenuLabel>
            {selectedIds.length === 1 && (
              <MenuItem theme={theme} role="menuitem"
                onClick={() => setSettingsId(selectedIds[0])}>Settings…</MenuItem>
            )}
            <MenuItem theme={theme} role="menuitem" onClick={() => bulkAction('front')}>Bring to front</MenuItem>
            <MenuItem theme={theme} role="menuitem" onClick={() => bulkAction('back')}>Send to back</MenuItem>
            {selectedIds.length === 1 && (
              <>
                <MenuItem theme={theme} role="menuitem"
                  onClick={() => reorder(selectedIds[0], 'forward')}>Bring forward</MenuItem>
                <MenuItem theme={theme} role="menuitem"
                  onClick={() => reorder(selectedIds[0], 'backward')}>Send backward</MenuItem>
              </>
            )}
            <MenuItem theme={theme} role="menuitem" onClick={() => bulkAction('lock')}>Lock</MenuItem>
            <MenuItem theme={theme} role="menuitem" onClick={deleteSelected}>Delete</MenuItem>
          </>
        )}
        <MenuLabel theme={theme}>Drawings</MenuLabel>
        <MenuItem theme={theme} role="menuitemcheckbox" active={view.showDrawings !== false} closeOnPick={false}
          onClick={() => patchView({ showDrawings: !view.showDrawings })}
          right={view.showDrawings === false ? 'Hidden' : 'Shown'}>Show drawings</MenuItem>
        <MenuItem theme={theme} role="menuitem" onClick={() => setManagerOpen(true)}
          right={drawings.length ? String(drawings.length) : undefined}>Manage drawings…</MenuItem>
        <MenuLabel theme={theme}>View</MenuLabel>
        <MenuItem theme={theme} role="menuitem" onClick={exportPng}>Save chart image…</MenuItem>
        {/* Two different things, deliberately both here: the plain PNG at the size it is on screen,
            and the branded social card at platform sizes with the caption and the link. */}
        <MenuItem theme={theme} role="menuitem" onClick={openShare}>Share chart…</MenuItem>
        <MenuItem theme={theme} role="menuitemcheckbox" active={fullscreen} closeOnPick={false}
          onClick={() => setFullscreen((v) => !v)}
          right={fullscreen ? 'On' : 'Off'}>Fullscreen</MenuItem>
      </Popover>

      {/* THE PRICE-SCALE MENU. Right-clicking the right-hand scale asks about the SCALE, which is a
          different question from the one the chart menu answers. Only options Lightweight Charts
          supports directly are here — there is no half-working entry. */}
      <Popover theme={theme} open={!!scaleMenuAt} point={scaleMenuAt} onClose={() => setScaleMenuAt(null)}
        width={196} label="Price scale">
        <MenuLabel theme={theme}>Price scale</MenuLabel>
        <MenuItem theme={theme} role="menuitemcheckbox" active={!!view.autoScale} closeOnPick={false}
          onClick={() => patchView({ autoScale: !view.autoScale })}
          right={view.autoScale ? 'On' : 'Off'}>Auto scale</MenuItem>
        <MenuItem theme={theme} role="menuitemcheckbox" active={!!view.logScale} closeOnPick={false}
          onClick={() => patchView({ logScale: !view.logScale })}
          right={view.logScale ? 'Log' : 'Linear'}>Logarithmic</MenuItem>
        <MenuItem theme={theme} role="menuitemcheckbox" active={!!view.invertScale} closeOnPick={false}
          onClick={() => patchView({ invertScale: !view.invertScale })}
          right={view.invertScale ? 'On' : 'Off'}>Invert scale</MenuItem>
        <MenuItem theme={theme} role="menuitem" onClick={resetView}>Reset scale</MenuItem>
      </Popover>

      {/* THE NOTE EDITOR. A note is placed, then written — an empty label on the chart is an
          invisible object the user would have to hunt for to remove, so nothing is created until
          there is something to show. Anchored at the chart so it cannot be clipped by the panel. */}
      <Popover theme={theme} open={!!noteDraft}
        point={noteDraft?.at || null} anchorRef={noteDraft?.at ? null : rootRef}
        onClose={() => { setNoteDraft(null); setNoteText(''); }}
        width={248} label="Note text">
        <MenuLabel theme={theme}>{noteDraft?.id ? 'Edit note' : 'New note'}</MenuLabel>
        <div style={{ padding: '2px 6px 7px' }}>
          <input
            ref={(el) => { if (el) el.focus(); }}
            value={noteText} onChange={(e) => setNoteText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); commitNote(); }
            }}
            placeholder="Note…" aria-label="Note text" autoComplete="off"
            style={{ width: '100%', boxSizing: 'border-box', background: 'transparent', color: p.textStrong,
              border: `1px solid ${p.border}`, borderRadius: 5, padding: '7px 9px',
              fontFamily: "'DM Sans',sans-serif", fontSize: 12.5 }} />
          <div style={{ display: 'flex', gap: 6, marginTop: 7 }}>
            <button type="button" onClick={commitNote}
              style={{ flex: 1, background: 'transparent', border: `1px solid ${p.up}`, borderRadius: 4,
                cursor: 'pointer', padding: '4px 0', color: p.textStrong,
                fontFamily: "'DM Sans',sans-serif", fontSize: 11 }}>
              {noteDraft?.id ? 'Save' : 'Add note'}
            </button>
            <button type="button" onClick={() => { setNoteDraft(null); setNoteText(''); }}
              style={{ flex: 1, background: 'transparent', border: `1px solid ${p.border}`, borderRadius: 4,
                cursor: 'pointer', padding: '4px 0', color: p.text,
                fontFamily: "'DM Sans',sans-serif", fontSize: 11 }}>Cancel</button>
          </div>
        </div>
      </Popover>

      <IndicatorBrowser
        open={browserOpen} onClose={() => { setBrowserOpen(false); setFocusIndicator(null); }}
        focusKey={focusIndicator}
        theme={theme} intraday={intraday} active={active} onChange={setActive}
      />

      {/* Apache-2.0 attribution — required, and asserted by scripts/verify-chart.mjs */}
      <div style={{ paddingTop: 6, fontFamily: "'DM Sans',sans-serif", fontSize: 10, color: p.text, letterSpacing: '0.3px' }}>
        {/* ⚠️ THE LABEL DESCRIBES THE PRICE ON SCREEN, NOT THE SOURCE OF THE HISTORY. It read
            meta.delayed, which is the HISTORICAL source's flag and is constant for that feed —
            so an entitled user watching a live price was told it was 15 minutes old.
            When a verified realtime quote is driving the forming candle, that is what it says;
            otherwise the historical caveat stands exactly as before. A Free user never reaches
            the first branch, because the server never stamps their quote realtime. */}
        {liveIsRealtime ? 'Real-time price · ' : (meta?.delayed === true ? '15-min delayed · ' : '')}
        {extended && canExtend ? 'Extended hours · ' : ''}
        {/* Stated only on a long interval, where a reader is judging the length of the record: the
            refresh failed, so this start date is a floor rather than the security's inception. */}
        {meta?.providerStale && meta?.earliest && !intraday ? `History from ${meta.earliest} · not refreshed · ` : ''}
        <a href={CHART_ATTRIBUTION_HREF} target="_blank" rel="noopener noreferrer"
          style={{ color: 'inherit', textDecoration: 'none' }}>{CHART_ATTRIBUTION}</a>
      </div>

      {/* The share card. Mounted only while open, so the second canvas it draws on exists for the
          seconds it is being looked at and costs a chart that is merely being read nothing. */}
      {shareOpen && (
        <ChartShareCard
          info={shareInfo}
          capture={shareCapture}
          url={shareLink}
          dark={theme === 'dark'}
          onClose={() => { setShareOpen(false); setShareCapture(null); }}
        />
      )}
    </div>
  );
}

/**
 * The type-a-timeframe box.
 *
 * Autofocused, so the digit that opened it is followed straight into the field and the next
 * keystrokes are ordinary typing rather than more global shortcuts. Enter applies, Escape cancels,
 * Backspace on an empty box closes it, and an abandoned box closes itself — a stray keypress should
 * not leave something sitting on the chart.
 */
function QuickTimeframe({ theme, state, onChange, onCommit, onClose }) {
  const p = palette(theme);
  const timer = useRef(null);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(onClose, QUICK_TIMEFRAME_TIMEOUT_MS);
    return () => clearTimeout(timer.current);
  }, [state.text, onClose]);

  const commit = () => {
    const result = resolveTypedTimeframe(state.text);
    // A TIMEFRAME THE FEED CANNOT SERVE IS REFUSED WITH ITS REASON, never applied silently.
    if (!result.ok) { onChange({ ...state, error: result.reason || 'Not a timeframe' }); return; }
    onCommit(result.id);
  };

  return (
    <div style={{
      position: 'absolute', left: '50%', top: 14, transform: 'translateX(-50%)', zIndex: 8,
      background: p.tooltipBg, border: `1px solid ${state.error ? p.down : p.tooltipBorder}`,
      borderRadius: 7, boxShadow: '0 8px 28px rgba(0,0,0,0.24)', padding: '7px 9px',
      display: 'flex', flexDirection: 'column', gap: 3, minWidth: 128,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 9.5, color: p.text, letterSpacing: '0.5px' }}>
          TIMEFRAME
        </span>
        <input
          ref={(el) => { if (el) el.focus(); }}
          value={state.text}
          inputMode="numeric"
          onChange={(e) => onChange({ text: e.target.value.replace(/[^0-9]/g, '').slice(0, 4), error: null })}
          onKeyDown={(e) => {
            // Stopped here so the chart's own shortcuts do not also see these keys.
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            else if (e.key === 'Backspace' && !state.text) { e.preventDefault(); onClose(); }
          }}
          aria-label="Timeframe in minutes"
          style={{
            width: 54, background: 'transparent', color: p.textStrong, border: 'none', outline: 'none',
            fontFamily: "'DM Sans',sans-serif", fontSize: 15, fontWeight: 700, textAlign: 'right',
          }}
        />
        <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: p.text }}>min</span>
      </div>
      <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 9.5, color: state.error ? p.down : p.text, opacity: state.error ? 1 : 0.75 }}>
        {state.error || 'Enter to apply · Esc to cancel'}
      </div>
    </div>
  );
}
