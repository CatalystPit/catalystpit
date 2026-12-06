// ── A SHAREABLE URL FOR A CHART, SO X AND FACEBOOK HAVE SOMETHING TO PREVIEW ───────────────
//
// ⚠️ THE PROBLEM IS THE ONE THE INSIDER REPORTS ALREADY HAD. X and Facebook render the Open Graph
// card of whatever LINK they are handed, and the chart buttons were handing them /ticker/TEAM —
// a page whose og:image is, correctly, the site-wide brand wordmark. So a shared chart previewed
// as the Catalyst Pit logo.
//
// ⚠️ AND THE STATE HAS TO BE IN THE PATH, NOT IN A QUERY STRING. A file-based opengraph-image
// receives `params` and NOT `searchParams`, so a chart configuration passed as ?tf=1h&cmp=MSFT
// cannot reach the image at all — the card would be drawn for a default chart while the page
// beside it described the reader's. The token below is a path segment for exactly that reason.
//
// ── ⚠️ WHAT THE PREVIEW IMAGE IS, AND WHAT IT IS NOT ───────────────────────
//
// It is a SERVER-GENERATED EQUIVALENT, which is what the brief allows, and it is not the canvas
// capture from the share modal. It cannot be: that picture is drawn by Lightweight Charts inside
// the reader's browser, from their pan and zoom, and no server has it. Reproducing it would mean a
// second chart engine whose job is to look like the first.
//
// So the card is built from the SAME FACTS the modal's card carries — symbol, company, timeframe,
// chart type, last close and daily change, the comparisons, the indicators, the evidence and news
// state — over a sparkline drawn from our own licensed daily candles. The page says plainly that
// the full chart is one click away, and nothing claims the picture is the reader's own screen.
//
// Pure: no DOM, no database, no imports.

/** Field order in the token. Positional, so it stays short and reads in a URL. */
const FIELDS = ['tf', 'ct', 'cmp', 'ind', 'ev', 'news'];

/** The separator between fields, and the one inside a list. Neither needs URL escaping. */
const FIELD_SEP = '~';
const LIST_SEP = '-';

/** An empty field. A bare empty string would collapse two separators into one. */
const EMPTY = '_';

/**
 * Hard bounds, because a path segment is an open surface.
 *
 * ⚠️ EVERY ONE OF THESE IS A REFUSAL, NOT A TRUNCATION. A token carrying nine comparisons is not a
 * chart anybody configured; it is someone probing, and the honest answer is 404 rather than a
 * rendered page that silently ignored half of what it was sent.
 */
export const CHART_TOKEN_MAX = 140;
export const MAX_COMPARE_IN_LINK = 4;
export const MAX_INDICATORS_IN_LINK = 6;

const TOKEN_RE = /^[A-Za-z0-9._~-]{1,140}$/;
const SYMBOL_RE = /^[A-Z][A-Z0-9]*([.-][A-Z0-9]+)*$/;

const listOut = (xs) => (xs && xs.length ? xs.join(LIST_SEP) : EMPTY);
const listIn = (s) => (s === EMPTY || !s ? [] : s.split(LIST_SEP).filter(Boolean));

/**
 * Chart state → a path-safe token.
 *
 * Only what the reader actually chose is encoded; a default timeframe or chart type is written as
 * `_` so two identical charts produce one URL and therefore one cached card.
 */
export function encodeChartState({
  tf = null, chartType = null, compare = [], indicators = [],
  evidenceOn = true, newsOn = false, defaultTf = null, defaultChartType = null,
} = {}) {
  const parts = [
    tf && tf !== defaultTf ? String(tf) : EMPTY,
    chartType && chartType !== defaultChartType ? String(chartType) : EMPTY,
    listOut((compare || []).map((c) => (typeof c === 'string' ? c : c?.symbol))
      .filter(Boolean).map((s) => String(s).toUpperCase()).slice(0, MAX_COMPARE_IN_LINK)),
    listOut((indicators || []).filter(Boolean).map(String).slice(0, MAX_INDICATORS_IN_LINK)),
    // Evidence markers are ON by default, so the interesting value is 0.
    evidenceOn === false ? '0' : '1',
    newsOn === true ? '1' : '0',
  ];
  return parts.join(FIELD_SEP);
}

/**
 * A token → chart state, or null when it is not one we issued.
 *
 * ⚠️ WHITELISTED AGAINST THE REGISTRIES, NOT AGAINST A SHAPE. The same rule the chart's own query
 * parser learned: a shape check accepted `ct=Candles` and then refused it on the way back, because
 * the registry's ids are capitalised and the check was not. A list of the ids that exist cannot be
 * wrong about their spelling.
 */
export function decodeChartState(token, {
  allowedTf = [], allowedChartTypes = [], allowedIndicators = [],
} = {}) {
  const t = String(token || '');
  if (!TOKEN_RE.test(t)) return null;
  const parts = t.split(FIELD_SEP);
  if (parts.length !== FIELDS.length) return null;
  const [tf, ct, cmp, ind, ev, news] = parts;

  const out = { tf: null, chartType: null, compare: [], indicators: [], evidenceOn: true, newsOn: false };
  if (tf !== EMPTY) {
    if (allowedTf.length && !allowedTf.includes(tf)) return null;
    out.tf = tf;
  }
  if (ct !== EMPTY) {
    if (allowedChartTypes.length && !allowedChartTypes.includes(ct)) return null;
    out.chartType = ct;
  }
  const compare = listIn(cmp).map((s) => s.toUpperCase());
  if (compare.length > MAX_COMPARE_IN_LINK) return null;
  if (compare.some((s) => !SYMBOL_RE.test(s) || s.length > 10)) return null;
  out.compare = compare;

  const indicators = listIn(ind);
  if (indicators.length > MAX_INDICATORS_IN_LINK) return null;
  if (allowedIndicators.length && indicators.some((i) => !allowedIndicators.includes(i))) return null;
  out.indicators = indicators;

  if (ev !== '0' && ev !== '1') return null;
  if (news !== '0' && news !== '1') return null;
  out.evidenceOn = ev === '1';
  out.newsOn = news === '1';
  return out;
}

/** The share URL's path. Stable, so a platform caches the card against the configuration. */
export function chartSharePath(symbol, token) {
  return `/share/chart/${encodeURIComponent(String(symbol || '').toUpperCase())}/${token}`;
}

/** Where a reader goes from the card: the ticker page, with the same chart configuration. */
export function chartResearchPath(symbol, state) {
  const sym = String(symbol || '').toUpperCase();
  const q = new URLSearchParams();
  if (state?.tf) q.set('tf', state.tf);
  if (state?.chartType) q.set('ct', state.chartType);
  if (state?.compare?.length) q.set('cmp', state.compare.join(','));
  if (state?.indicators?.length) q.set('ind', state.indicators.join(','));
  if (state?.evidenceOn === false) q.set('ev', '0');
  if (state?.newsOn === true) q.set('news', '1');
  const s = q.toString();
  return s ? `/ticker/${encodeURIComponent(sym)}?${s}` : `/ticker/${encodeURIComponent(sym)}`;
}

/** Is this a symbol we will look up at all? Keeps a path segment from reaching the database. */
export const isShareSymbol = (s) => SYMBOL_RE.test(String(s || '').toUpperCase())
  && String(s).length <= 10;

/**
 * The card's title.
 *
 * ⚠️ THE PRICE AND THE MOVE ARE IN IT, because the title is what a card shows largest and it is
 * the line that survives every layout. "TEAM chart" alone would be no better than the site's own
 * title, which is the complaint.
 */
export function chartOgTitle({ symbol, company, tfLabel, price }) {
  const who = company ? `${symbol} (${company})` : symbol;
  const move = price && price.pct != null
    ? `${price.pct > 0 ? '+' : ''}${price.pct.toFixed(2)}%`
    : null;
  if (!tfLabel) return `${who} chart`;
  // ⚠️ "TEAM: 1 day" IS NOT A SENTENCE. With a move the interval qualifies it and reads as one;
  // without, the word "chart" has to do that work, or the title is a fragment on a social card.
  return move ? `${who}: ${tfLabel}, ${move}` : `${who}: ${tfLabel} chart`;
}

/**
 * The card's description. Names the configuration, so the text matches the chart being shared.
 *
 * ⚠️ AND IT NAMES THE AS-OF DATE. A card outlives the session it was made in; a price with no date
 * on it reads as "now" forever.
 */
export function chartOgDescription({ symbol, tfLabel, chartTypeLabel, state, price, asOf }) {
  const bits = [];
  if (price && price.last != null) {
    bits.push(`${symbol} last close ${price.lastText}${price.changeText ? ` ${price.changeText}` : ''}${asOf ? ` on ${asOf}` : ''}`);
  }
  const cfg = [];
  if (tfLabel) cfg.push(`${tfLabel} ${chartTypeLabel ? chartTypeLabel.toLowerCase() : 'chart'}`);
  if (state?.compare?.length) cfg.push(`compared with ${state.compare.join(', ')}`);
  if (state?.indicators?.length) cfg.push(`${state.indicators.length} indicator${state.indicators.length === 1 ? '' : 's'}`);
  if (state?.evidenceOn) cfg.push('evidence markers on');
  if (state?.newsOn) cfg.push('news markers on');
  if (cfg.length) bits.push(cfg.join(', '));
  bits.push('Open the full interactive chart on Catalyst Pit');
  return `${bits.join('. ')}.`;
}
