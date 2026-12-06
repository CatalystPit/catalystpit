// ── THE SOCIAL CHART CARD: GEOMETRY, TEXT AND THE HONESTY RULES ────────────
//
// chart-export.mjs already composes the chart's own canvas, the drawing overlay and a caption into
// a PNG for "Save chart image…". That export is a UTILITY — the picture as it is on screen, at the
// size it is on screen. This module is a different object: a SOCIAL CARD at fixed platform sizes,
// with the brand, the company, the timeframe, a price line and the chart's current configuration
// written on it.
//
// ⚠️ IT REUSES THE SAME CAPTURE AND DOES NOT INVENT A SECOND CHART. The brief's preference is to
// capture the existing chart if it can be done safely, and it can: Lightweight Charts hands back
// its own canvas from takeScreenshot(), and our drawing layer IS a canvas. So the card is a frame
// around the real pixels the reader is looking at, including their indicators, their compare lines,
// their evidence markers and their drawings. Nothing is re-rendered from the data, which is the
// only way to be sure the image shows what they had on screen.
//
// ── ⚠️ FIVE THINGS A FINANCIAL CHART CARD MUST NOT DO ──────────────────────
//
// 1. CLAIM A PRICE IT DOES NOT HAVE. priceSummary returns null rather than a zero or a guess, and
//    the card omits the whole strip. "If a metric is unavailable, omit it rather than guess."
// 2. PRESENT A DELAYED PRICE AS LIVE. The entitlement that decides this already exists and is
//    already resolved on the chart: a realtime quote only drives the forming candle when
//    isRealtimeQuote() agrees AND the poll is not stale. The card states which of the three it is
//    — real-time, 15-minute delayed, or the last completed session's close — in words, every time.
// 3. CROP THE CHART TO FIT. The source canvas is wide (a desktop chart is around 2.4:1) and the
//    portrait frame is not. Scaling to COVER would cut candles off the left and right edges — the
//    newest bar among them. fitChart contains instead, and the letterbox is filled with the
//    chart's own background so it reads as the frame rather than as missing data.
// 4. SHOW A COMPARISON WHOSE HISTORY DOES NOT OVERLAP. compareLegend already marks a symbol whose
//    series begins inside the window as `partial`; a partial line has outperformed over a
//    DIFFERENT period, so the card carries the word and the date it actually starts from.
// 5. DROP THE LIBRARY'S ATTRIBUTION. Lightweight Charts' licence requires visible credit wherever
//    the chart is published, and a social image travels considerably further than the page does.
//
// No DOM. The drawing lives in components/chart/ChartShareCard.jsx, and the one import is the
// caption house style — itself pure and import-free — so the dash rule lives in a single place
// rather than in every sentence that could reintroduce it.
import { cleanCaption } from '../caption-style.mjs';

/**
 * The two platform frames.
 *
 * ⚠️ 1200x675 IS 16:9 AND IS THE LANDSCAPE DEFAULT, because it is what X and Facebook render in a
 * timeline without cropping. 1080x1350 is Instagram's portrait frame. Both are offered rather than
 * one being derived from the other: a layout that merely stretches between two aspect ratios puts
 * the chart in a letterbox on one of them.
 */
export const SHARE_FORMATS = Object.freeze({
  landscape: Object.freeze({ id: 'landscape', w: 1200, h: 675, label: 'X / Facebook', ratio: '16:9' }),
  portrait: Object.freeze({ id: 'portrait', w: 1080, h: 1350, label: 'Instagram', ratio: '4:5' }),
});

export const SHARE_FORMAT_IDS = Object.freeze(['landscape', 'portrait']);

/** The brand, as literal hex — see share-card-layout.mjs for why a canvas cannot take the tokens. */
export const SHARE_BRAND = Object.freeze({
  navBg: '#1E5C38',
  green: '#1E5C38',
  greenOnDark: '#5AB87A',
  ink: '#0C1410',
  text: '#1A2018',
  muted: '#5A6458',
  dim: '#8A9088',
  bg: '#F5F6F3',
  white: '#FFFFFF',
  border: '#E0E2DC',
  red: '#A83030',
  serif: "'Cormorant Garamond', Georgia, serif",
  sans: "'DM Sans', system-ui, sans-serif",
});

export const SHARE_FOOTER_NOTE = 'Chart and evidence from Catalyst Pit';

/**
 * Where each band sits in a given frame.
 *
 * ⚠️ DERIVED FROM THE FRAME, NOT TWO HARDCODED LAYOUTS. The bands keep their heights and the chart
 * takes whatever is left, so a change to one band cannot silently overlap the next in only one of
 * the two formats — which is exactly the kind of defect that is invisible until somebody posts it.
 */
export function shareFrame(formatId = 'landscape') {
  const f = SHARE_FORMATS[formatId] || SHARE_FORMATS.landscape;
  const pad = f.id === 'portrait' ? 44 : 36;
  const headerH = f.id === 'portrait' ? 118 : 92;
  const priceH = f.id === 'portrait' ? 86 : 64;
  const footerH = f.id === 'portrait' ? 118 : 86;
  const gap = 14;
  const top = headerH + priceH + gap;
  const bottom = f.h - footerH;
  const inner = f.w - pad * 2;
  const header = { x: 0, y: 0, w: f.w, h: headerH };
  const price = { x: pad, y: headerH + 8, w: inner, h: priceH };
  const footer = { x: 0, y: bottom, w: f.w, h: footerH };

  // ── ⚠️ TWO LAYOUTS, BECAUSE THE CHART IS NEARLY SQUARE AND ONE FRAME IS NOT ────────────────
  //
  // Measured on production: the ticker page's chart host is 664x540 at a 1440px viewport, and
  // narrower still with the News drawer open — the drawer takes its width FROM the chart rather
  // than covering it, which is deliberate. Contained inside a full-width landscape box of
  // 1128x329 that capture came out 404 wide, so 64% of a 1200x675 social card was empty.
  //
  // So landscape puts the configuration in a COLUMN beside the chart and gives the chart the whole
  // height between the price line and the footer: a 660x411 box, which the same capture fills to
  // 505x411. Portrait stays stacked, because there the full-width box is 992x830 and a 664x540
  // capture already fills it to 992x807.
  if (f.id === 'portrait') {
    // Sized for the four lines a fully-configured chart produces: a comparison contributes two
    // (its label and its per-symbol percentages), the indicators one, the markers one.
    const stateH = 170;
    const chartH = bottom - top - gap - stateH;
    return {
      format: f,
      pad,
      header,
      price,
      chart: { x: pad, y: top, w: inner, h: chartH },
      state: { x: pad, y: top + chartH + gap, w: inner, h: stateH },
      footer,
    };
  }
  // ── ⚠️ THE CHART TAKES THE WIDTH; THE COLUMN TAKES WHAT IS LEFT ───────────
  //
  // This was 660, sized for a capture that was 664x540 on screen and therefore filled only 505 of
  // it: the card was a third blank down its right-hand side, which is exactly what a reader
  // complained about. The capture is now taken at the card's own shape (see CPChart.openShare), so
  // the chart box is widened to match and the configuration column keeps only the 300px its four
  // possible lines actually need.
  const colGap = 24;
  const stateW = 300;
  const chartW = inner - stateW - colGap;
  const chartH = bottom - top - 10;
  return {
    format: f,
    pad,
    header,
    price,
    chart: { x: pad, y: top, w: chartW, h: chartH },
    state: { x: pad + chartW + colGap, y: top + 10, w: stateW, h: chartH - 10 },
    footer,
  };
}

/** Do two of the frame's regions overlap? Used by the suite; the two layouts differ in shape. */
export function regionsOverlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * Place a captured chart canvas inside a box WITHOUT cropping it.
 *
 * ⚠️ CONTAIN, NEVER COVER. The newest candle and the current price label are at the right-hand
 * edge of every chart in this product, and the left edge is where the period starts; cover would
 * remove one or both to fill a portrait frame. The letterbox is the honest cost and the caller
 * fills it with the chart's own background colour, so it reads as a mount rather than as a gap.
 */
export function fitChart(srcW, srcH, box) {
  const sw = Math.max(1, Number(srcW) || 1);
  const sh = Math.max(1, Number(srcH) || 1);
  const scale = Math.min(box.w / sw, box.h / sh);
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  return {
    x: Math.round(box.x + (box.w - w) / 2),
    y: Math.round(box.y + (box.h - h) / 2),
    w,
    h,
    scale,
    // True when the frame is a different shape from the capture, which is what the caller paints
    // the mount for.
    letterboxed: w < box.w || h < box.h,
  };
}

/**
 * A Lightweight Charts bar time → an ISO date, in New York.
 *
 * ⚠️ THREE SHAPES REACH THIS. The library accepts a 'YYYY-MM-DD' string (what our daily and longer
 * intervals use), a UTCTimestamp in SECONDS (intraday), and a {year,month,day} business-day
 * object. A card that formatted only the first would print "Invalid Date" on every intraday share,
 * and one that treated the seconds as milliseconds would date every intraday chart to 1970.
 *
 * The zone is America/New_York because a US session's bar belongs to the US trading day: an
 * intraday bar at 21:30 UTC is the same afternoon in New York, not the next morning.
 */
export function barDateIso(time) {
  if (time == null) return null;
  if (typeof time === 'string') return /^\d{4}-\d{2}-\d{2}/.test(time) ? time.slice(0, 10) : null;
  if (typeof time === 'object' && time.year && time.month && time.day) {
    const p = (n) => String(n).padStart(2, '0');
    return `${time.year}-${p(time.month)}-${p(time.day)}`;
  }
  const n = Number(time);
  if (!Number.isFinite(n) || n <= 0) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(n * 1000)).reduce((a, x) => (a[x.type] = x.value, a), {});
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * THE PRICE LINE, OR NOTHING.
 *
 * @param {object} o
 * @param {?number} o.price        a realtime price, when one is entitled and fresh
 * @param {?number} o.lastClose    the last completed bar's close
 * @param {?number} o.prevClose    the bar before it, for the change
 * @param {boolean} o.realtime     isRealtimeQuote() agreed AND the poll is not stale
 * @param {boolean} o.delayed      the history provider is a delayed feed
 * @param {?string} o.asOf         yyyy-mm-dd of the last bar
 * @returns {?{value:number, change:?number, pct:?number, basis:string, tone:string}}
 *
 * ⚠️ THREE DIFFERENT STATEMENTS, NEVER CONFLATED. "Real-time", "15-minute delayed" and "last
 * close" are three different claims about the same number, and which one is true is decided by an
 * entitlement this module does not get to override. A card that says nothing about which one it is
 * says the most flattering one by default.
 *
 * ⚠️ AND NO CHANGE WITHOUT A PREVIOUS CLOSE. A percentage needs two prices; inventing the second
 * from the same bar would produce a confident 0.00% on every card where history was short.
 */
export function priceSummary({ price, lastClose, prevClose, realtime = false, delayed = false, asOf = null }) {
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const live = realtime ? num(price) : null;
  const close = num(lastClose);
  const value = live ?? close;
  if (value == null) return null;
  const base = num(prevClose);
  const change = base == null ? null : value - base;
  const pct = base == null ? null : ((value - base) / base) * 100;
  const basis = live != null
    ? 'Real-time price'
    : delayed
      ? `15-minute delayed · last close${asOf ? ` ${asOf}` : ''}`
      : `Last close${asOf ? ` ${asOf}` : ''}`;
  return {
    value,
    change,
    pct,
    basis,
    tone: change == null ? 'flat' : change > 0 ? 'up' : change < 0 ? 'down' : 'flat',
  };
}

/** `+1.24 (+0.83%)`, or an empty string when there is no previous close to compare against. */
export function changeText(p, decimals = 2) {
  if (!p || p.change == null || p.pct == null) return '';
  const sign = p.change > 0 ? '+' : '';
  return `${sign}${p.change.toFixed(decimals)} (${sign}${p.pct.toFixed(2)}%)`;
}

/** A price, grouped, with enough decimals for a penny stock and not too many for an index. */
export function priceText(v) {
  // ⚠️ null IS CHECKED BEFORE Number(), BECAUSE Number(null) IS 0 AND 0 IS FINITE. Without this
  // line a missing price rendered as "$0.0000" — a figure, on a card, where there is none. The
  // suite caught it, which is the one failure mode this whole module exists to prevent.
  if (v == null || v === '') return '—';
  if (!Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  const d = n < 1 ? 4 : n < 10 ? 3 : 2;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

/**
 * THE CHART'S CONFIGURATION, AS THE LINES THAT GO ON THE CARD.
 *
 * ⚠️ EVERY ONE OF THESE IS READ FROM LIVE STATE, NOT FROM A DEFAULT. "Do not silently generate a
 * generic chart that ignores the live state" is the requirement, and the failure mode it describes
 * is a card that shows a daily candlestick with no overlays while the reader is looking at an
 * hourly chart with two comparisons and an EMA. Each entry is omitted when it is off, so the strip
 * reads as a description rather than as a checklist with blanks.
 */
export function chartStateLines({
  tfLabel, chartTypeLabel, compare = [], indicators = [], evidenceOn = false, evidenceCount = 0,
  newsOn = false, drawings = 0, extendedHours = false,
}) {
  const out = [];
  const head = [tfLabel, chartTypeLabel].filter(Boolean).join('  ·  ');
  if (head) out.push({ key: 'interval', label: head });
  if (compare.length) {
    out.push({
      key: 'compare',
      label: `Compared with ${compare.map((c) => c.symbol).filter(Boolean).join(', ')}`,
      // ⚠️ THE PARTIAL FLAG TRAVELS. A symbol whose history starts inside the window has
      // outperformed over a different period, and two percentages side by side read as one answer.
      detail: compare.map((c) => {
        const pct = Number.isFinite(Number(c.percent))
          ? `${Number(c.percent) > 0 ? '+' : ''}${Number(c.percent).toFixed(1)}%` : null;
        if (c.refused) return `${c.symbol}: ${c.text || 'no overlapping history'}`;
        return `${c.symbol} ${pct || '—'}${c.partial ? ' (partial history)' : ''}`;
      }).join('  ·  '),
    });
  }
  if (indicators.length) {
    out.push({ key: 'indicators', label: `Indicators: ${indicators.join(', ')}` });
  }
  const markers = [];
  if (evidenceOn) markers.push(evidenceCount > 0 ? `Evidence markers (${evidenceCount})` : 'Evidence markers');
  if (newsOn) markers.push('News markers');
  if (drawings > 0) markers.push(`${drawings} drawing${drawings === 1 ? '' : 's'}`);
  if (markers.length) out.push({ key: 'markers', label: markers.join('  ·  ') });
  if (extendedHours) out.push({ key: 'ext', label: 'Extended hours shown' });
  return out;
}

/**
 * THE SHAREABLE LINK.
 *
 * ⚠️ IT REOPENS THE CHART, AND IT DOES NOT MINT AN INDEXABLE URL. /ticker/[symbol] declares a
 * self-canonical to the bare path, so every one of these query strings resolves to the one
 * canonical page — the documented way to carry transient state in a URL without filling an index
 * with near-identical copies of the same research.
 *
 * Only what the reader actually chose is written: a default timeframe, no comparisons and no
 * indicators produce a bare /ticker/SYM.
 */
export function chartShareUrl(origin, symbol, {
  tf, compare = [], indicators = [], evidenceOn = false, newsOn = false, chartType = null,
  defaultTf = null, defaultChartType = null,
} = {}) {
  const base = `${String(origin || '').replace(/\/$/, '')}/ticker/${encodeURIComponent(String(symbol || '').toUpperCase())}`;
  const q = new URLSearchParams();
  if (tf && tf !== defaultTf) q.set('tf', String(tf));
  // ⚠️ THE DEFAULT IS PASSED IN, NOT GUESSED, AND GUESSING IT BROKE THE ROUND TRIP. This line read
  // `chartType !== 'candles'`, and the registry's id is 'Candles' with a capital C — so every link
  // ever copied carried `ct=Candles` even from a chart nobody had changed, and the parser's own
  // shape check (lower-case only) then refused it on the way back in. Measured on production:
  // "…/ticker/AAPL?ct=Candles&cmp=MSFT". The id and its default both come from the registry now.
  if (chartType && chartType !== defaultChartType) q.set('ct', String(chartType));
  const cmp = compare.map((c) => (typeof c === 'string' ? c : c?.symbol)).filter(Boolean);
  if (cmp.length) q.set('cmp', cmp.join(','));
  if (indicators.length) q.set('ind', indicators.join(','));
  // ⚠️ ONLY THE NON-DEFAULT STATE. Evidence markers are on by default, so `ev=1` would be on every
  // link ever copied and would tell the reader nothing; `ev=0` is the instruction that matters.
  if (!evidenceOn) q.set('ev', '0');
  if (newsOn) q.set('news', '1');
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** Parse what chartShareUrl wrote. Unknown values are dropped rather than guessed at. */
export function parseChartShareParams(search, {
  allowedTf = [], allowedIndicators = [], allowedChartTypes = [],
} = {}) {
  const p = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  const sym = (v) => /^[A-Za-z][A-Za-z0-9.\-]{0,9}$/.test(v);
  const tf = p.get('tf');
  const ind = (p.get('ind') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const out = {};
  if (tf && (allowedTf.length === 0 || allowedTf.includes(tf))) out.tf = tf;
  const cmp = (p.get('cmp') || '').split(',').map((s) => s.trim().toUpperCase()).filter(sym);
  if (cmp.length) out.compare = cmp.slice(0, 8);
  const keep = ind.filter((i) => allowedIndicators.length === 0 || allowedIndicators.includes(i));
  if (keep.length) out.indicators = keep.slice(0, 12);
  if (p.get('ev') === '0') out.evidenceOn = false;
  if (p.get('news') === '1') out.newsOn = true;
  // ⚠️ WHITELISTED AGAINST THE REGISTRY, NOT AGAINST A SHAPE. The shape check here was
  // /^[a-z-]{3,16}$/ and every real id starts with a capital ('Candles', 'Bars', 'Line'), so a
  // chart type never once survived the round trip. A list of the ids that exist cannot be wrong
  // about their spelling.
  const ct = p.get('ct');
  if (ct && allowedChartTypes.includes(ct)) out.chartType = ct;
  return out;
}

/**
 * A READY-TO-POST CAPTION.
 *
 * ⚠️ IT DESCRIBES THE CHART AND MAKES NO CALL ON THE STOCK. The shape the brief suggests is kept,
 * and what is deliberately not added is a view: no target, no rating, no "watch this". Two tags,
 * both describing the content rather than fishing for a feed.
 *
 * ⚠️ AND IT NEVER STATES A PRICE THE CARD DOES NOT SHOW. The price line comes from the same
 * priceSummary the card is drawn from, including its basis, so a caption cannot quote a live price
 * beside an image showing last Friday's close.
 */
export function chartShareCaption({
  symbol, company, tfLabel, price = null, stateLines = [], url,
}) {
  // ── ⚠️ SHORT, BECAUSE THE CHART ALREADY SAYS IT ───────────────────────────
  //
  // This used to list every indicator and every evidence marker: "Indicators: SMA 200, EMA 13,
  // EMA 8. Evidence markers (19), News markers." All of that is drawn ON the picture, labelled,
  // in the reader's own colours. Repeating it in the post is noise that reads as machine output
  // and buries the one line a reader actually needs.
  //
  // What survives is what the picture cannot say: which company, what kind of chart, that the
  // insider marks are insider marks, and where to go next.
  const lines = [];
  const who = company ? `${symbol} (${company})` : symbol;
  lines.push(`${who} stock chart${tfLabel ? `, ${tfLabel}` : ''}`);
  if (price) {
    lines.push('');
    lines.push(`${priceText(price.value)}${changeText(price) ? ` ${changeText(price)}` : ''}, ${price.basis}.`);
  }
  // One line about the markers, only when there are any — never a list of them.
  const markers = stateLines.find((l) => l.key === 'markers');
  if (markers && /Evidence/i.test(markers.label)) {
    lines.push('');
    lines.push('Insider buys and sells are marked directly on the chart.');
  }
  const compare = stateLines.find((l) => l.key === 'compare');
  if (compare) {
    lines.push('');
    lines.push(`${compare.label}.`);
  }
  // ── ⚠️ NO BARE DOMAIN ANYWHERE IN THIS CAPTION ────────────────────────────
  //
  // This line read "Explore the research at CatalystPit.com:" and that sentence was the bug. X
  // autolinks a bare domain exactly as it autolinks a full URL, and **it builds its card from the
  // FIRST link in the post** — so the post offered two destinations and X carded CatalystPit.com,
  // the homepage, whose Open Graph image is the brand wordmark.
  //
  // That is the "generic logo" that survived a correct og:image, a correct twitter:image and a
  // byte-verified upload. The image was never the problem; the link order was. Facebook is handed
  // its URL as a parameter rather than parsed out of prose, which is why it was always right.
  //
  // ⚠️ SO THE SENTENCE NAMES NO DOMAIN. Anything of the form foo.com in this caption is a second
  // destination; see lib/clickable-links.mjs, which the suites use to count them.
  lines.push('');
  lines.push('View the full chart and research:');
  lines.push(url);
  lines.push('');
  lines.push('Not investment advice.');
  lines.push('#stocks #stockmarket');
  return cleanCaption(lines.join('\n'));
}

/** SYMBOL_timeframe_format_YYYY-MM-DD.png — findable in a Downloads folder a week later. */
export function chartShareFilename(symbol, tfShort, formatId, when = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
  const safe = String(symbol || 'chart').replace(/[^A-Za-z0-9.\-]/g, '') || 'chart';
  const iv = String(tfShort || '').replace(/[^A-Za-z0-9]/g, '');
  return ['catalystpit', safe, iv, formatId, stamp].filter(Boolean).join('-') + '.png';
}
