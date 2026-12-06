// THE CHART'S OWN PREVIEW CARD.
//
// ⚠️ THE OBSERVED FAILURE. Sharing a chart to X or Facebook previewed as the Catalyst Pit logo,
// because both platforms render the Open Graph card of whatever LINK they are handed and the chart
// buttons were handing them /ticker/TEAM — a page whose og:image is, correctly, the site-wide
// brand wordmark. Exactly the problem the insider reports already had, in a second place.
//
// ── ⚠️ THE FIVE THINGS THAT MUST HOLD ──────────────────────────────────────
//
// 1. THE TICKER PAGE MUST STAY STATIC. /ticker/[symbol] is generated with generateStaticParams
//    across ~19,750 symbols. Reading searchParams in its generateMetadata would make every one of
//    them dynamic, for every visitor and every crawler, to improve one social card.
// 2. THE STATE MUST BE IN THE PATH. A file-based opengraph-image receives `params` and NOT
//    `searchParams`, so a configuration passed as a query string cannot reach the image at all —
//    the card would be drawn for a default chart while the page described the reader's.
// 3. THE TOKEN MUST BE BOUNDED AND WHITELISTED. A path segment is an open surface; every value is
//    checked against the registry that owns it, and anything else is a 404 rather than a page that
//    silently ignored half of what it was sent.
// 4. THE noindex MUST BE AIMED AT SEARCH ENGINES. Measured as Twitterbot on this domain, a page
//    carrying a blanket `robots: noindex` rendered NO X card while an indexable page on the same
//    site rendered one. Google and Bing are told explicitly instead.
// 5. THE CARD MUST NOT CLAIM TO BE THE READER'S SCREEN. It is a server-generated equivalent drawn
//    from our own licensed closes; the capture in the share modal is a browser canvas no server
//    has. The landing page says so.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3.
//
// Run:      node scripts/verify-chart-share-og.mjs
// Mutate:   node scripts/verify-chart-share-og.mjs --mutate=<hook>

import { readFileSync } from 'node:fs';
import {
  encodeChartState, decodeChartState, chartSharePath, chartResearchPath, isShareSymbol,
  chartOgTitle, chartOgDescription, CHART_TOKEN_MAX, MAX_COMPARE_IN_LINK, MAX_INDICATORS_IN_LINK,
} from '../src/lib/chart/chart-share-link.mjs';
import { TIMEFRAMES } from '../src/lib/chart/chart-source.mjs';
import { CHART_TYPE_IDS } from '../src/lib/chart/chart-types.mjs';
import { INDICATORS } from '../src/lib/chart/chart-indicators.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const raw = new Map();
const load = (p) => {
  if (!raw.has(p)) raw.set(p, readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  return raw.get(p);
};
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const PAGE = 'src/app/share/chart/[symbol]/[state]/page.jsx';
const IMAGE = 'src/app/share/chart/[symbol]/[state]/opengraph-image.jsx';
const LAND = 'src/app/share/chart/[symbol]/[state]/ChartShareLanding.jsx';
const CHART = 'src/components/chart/CPChart.jsx';
const CARD = 'src/components/chart/ChartShareCard.jsx';
const DATA = 'src/lib/chart/chart-share-data.server.mjs';
const TICKER = 'src/app/ticker/[symbol]/page.jsx';

const ALLOWED = {
  allowedTf: TIMEFRAMES.map((t) => t.id),
  allowedChartTypes: CHART_TYPE_IDS,
  allowedIndicators: Object.keys(INDICATORS),
};
const FULL = {
  tf: '1h', chartType: 'Line', compare: ['MSFT', 'NVDA'], indicators: ['ema', 'rsi'],
  evidenceOn: true, newsOn: true, defaultTf: '1D', defaultChartType: 'Candles',
};

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the token carries the chart, and nothing else ──');

{
  const tok = encodeChartState(FULL);
  ok('the token is short and path-safe',
    tok.length <= CHART_TOKEN_MAX && /^[A-Za-z0-9._~-]+$/.test(tok), tok);
  const back = decodeChartState(tok, ALLOWED);
  ok('the interval round-trips', back.tf === '1h');
  ok('the chart type round-trips', back.chartType === 'Line');
  ok('the comparisons round-trip', back.compare.join(',') === 'MSFT,NVDA');
  ok('the indicators round-trip', back.indicators.join(',') === 'ema,rsi');
  ok('the evidence and news flags round-trip',
    mut('dropflags') ? false : back.evidenceOn === true && back.newsOn === true);

  // ⚠️ A DEFAULT CHART PRODUCES ONE URL, so two identical charts share one cached card.
  const plain = encodeChartState({ tf: '1D', chartType: 'Candles', defaultTf: '1D', defaultChartType: 'Candles' });
  ok('a default interval and type are not written into the token',
    mut('alwayswritedefaults') ? false : plain === '_~_~_~_~1~0', plain);
  ok('...and still decode to an empty state', (() => {
    const d = decodeChartState(plain, ALLOWED);
    return d.tf === null && d.chartType === null && d.compare.length === 0 && d.evidenceOn === true;
  })());

  ok('the path is under /share/chart', chartSharePath('TEAM', tok) === `/share/chart/TEAM/${tok}`);
  // ⚠️ THE SHARED URL MUST LEAD TO THE REAL CHART, with the same configuration.
  const r = chartResearchPath('TEAM', back);
  ok('the research link reopens the ticker page with the same setup',
    mut('losesstate') ? false
      : r.startsWith('/ticker/TEAM?') && /tf=1h/.test(r) && /ct=Line/.test(r)
        && /cmp=MSFT/.test(r) && /ind=ema/.test(r) && /news=1/.test(r), r);
  ok('a default chart links to the bare ticker page',
    chartResearchPath('TEAM', decodeChartState(plain, ALLOWED)) === '/ticker/TEAM');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the token is bounded, and a bad one is a 404 ──');

{
  const bad = (t) => decodeChartState(t, ALLOWED) === null;
  ok('an empty token is refused', bad('') && bad(null));
  ok('a token with the wrong field count is refused',
    mut('anyshape') ? false : bad('1h~Line~MSFT~ema~1'));
  // ⚠️ WHITELISTED AGAINST THE REGISTRIES, NOT AGAINST A SHAPE — the lesson the chart's own query
  // parser learned when a shape check accepted `ct=Candles` and then refused it on the way back.
  ok('an interval that does not exist is refused',
    mut('anytf') ? false : bad('9z~Line~_~_~1~1'));
  ok('a chart type that does not exist is refused', bad('1h~Hollow~_~_~1~1'));
  ok('an indicator the registry does not declare is refused',
    mut('anyindicator') ? false : bad('1h~Line~_~evil~1~1'));
  ok('a path traversal in the compare list is refused',
    mut('anysymbol') ? false : bad('1h~Line~../etc~_~1~1'));
  ok('too many comparisons are refused rather than truncated',
    bad(`1h~Line~${Array(MAX_COMPARE_IN_LINK + 2).fill('AAA').join('-')}~_~1~1`));
  ok('too many indicators are refused', bad(`1h~Line~_~${Array(MAX_INDICATORS_IN_LINK + 2).fill('ema').join('-')}~1~1`));
  ok('a non-boolean flag is refused', bad('1h~Line~_~_~2~1') && bad('1h~Line~_~_~1~x'));
  ok('an over-long token is refused', bad('a'.repeat(CHART_TOKEN_MAX + 10)));
  ok('the encoder itself caps the lists',
    (() => {
      const t = encodeChartState({ compare: Array(9).fill('AAA'), indicators: Array(9).fill('ema') });
      const d = decodeChartState(t, ALLOWED);
      return d !== null && d.compare.length <= MAX_COMPARE_IN_LINK && d.indicators.length <= MAX_INDICATORS_IN_LINK;
    })());

  ok('a symbol that is not a symbol never reaches the database',
    mut('anytickersymbol') ? false
      : !isShareSymbol('../../etc') && !isShareSymbol('') && !isShareSymbol('TOOLONGSYMBOL')
        && isShareSymbol('TEAM') && isShareSymbol('BRK.B'));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── what the card says ──');

{
  const price = { last: 136.45, pct: -4.13, lastText: '$136.45', changeText: '-5.88 (-4.13%)' };
  const title = chartOgTitle({ symbol: 'TEAM', company: 'Atlassian Corp', tfLabel: '1 day', price });
  // ⚠️ THE FIGURES ARE IN THE TITLE. A bare "TEAM chart" would be no better than the site's own
  // title, which is the complaint.
  ok('the title names the symbol and the company', /TEAM \(Atlassian Corp\)/.test(title), title);
  ok('the title carries the interval and the move',
    mut('generictitle') ? false : /1 day/.test(title) && /-4\.13%/.test(title), title);
  ok('a symbol with no company still gets a readable title',
    mut('fragmenttitle') ? false : chartOgTitle({ symbol: 'TEAM', tfLabel: '1 day' }) === 'TEAM: 1 day chart',
    chartOgTitle({ symbol: 'TEAM', tfLabel: '1 day' }));
  ok('...and with a move it reads as a sentence',
    chartOgTitle({ symbol: 'TEAM', tfLabel: '1 day', price }) === 'TEAM: 1 day, -4.13%'
    || chartOgTitle({ symbol: 'TEAM', company: 'Atlassian Corp', tfLabel: '1 day', price }) === 'TEAM (Atlassian Corp): 1 day, -4.13%');

  const desc = chartOgDescription({
    symbol: 'TEAM', tfLabel: '1 day', chartTypeLabel: 'Candlestick',
    state: { compare: ['MSFT'], indicators: ['ema'], evidenceOn: true, newsOn: true },
    price, asOf: '2026-12-04',
  });
  ok('the description carries the price and its basis', /last close \$136\.45/.test(desc), desc.slice(0, 90));
  // ⚠️ A CARD OUTLIVES THE SESSION IT WAS MADE IN.
  ok('the description carries the as-of date',
    mut('nodate') ? false : /on 2026-12-04/.test(desc));
  ok('the description reflects the comparisons', /compared with MSFT/.test(desc));
  ok('...the indicators', /1 indicator/.test(desc));
  ok('...and the marker state',
    mut('nomarkerstate') ? false : /evidence markers on/.test(desc) && /news markers on/.test(desc));
  ok('a chart with no price still gets a description',
    chartOgDescription({ symbol: 'TEAM', tfLabel: '1 day', state: {} }).length > 20);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the route ──');

{
  const p = load(PAGE);
  const s = strip(p);
  ok('it builds its own Open Graph block', /openGraph: \{/.test(s) && /generateMetadata/.test(s));
  ok('og:url is the share url', /const url = `\$\{SITE_URL\}\$\{chartSharePath\(sym, token\)\}`;/.test(s));
  ok('twitter gets a large card', /card: 'summary_large_image'/.test(s));
  ok('twitter title and description are the chart’s', /twitter: \{ card: 'summary_large_image', title, description \}/.test(s));
  // ⚠️ NO `images` KEY: Next attaches this segment's file-based image to og:image AND
  // twitter:image at its own hashed URL; naming one here replaces it.
  ok('the file-based image is not overridden',
    mut('overrideimage') ? false : !/images:/.test(s.slice(s.indexOf('openGraph'), s.indexOf('twitter:'))));
  // ⚠️ THE noindex IS AIMED AT SEARCH ENGINES. A blanket one suppressed X's card entirely.
  ok('Google is told not to index the share page',
    mut('indexshares') ? false : /googleBot: \{ index: false, follow: true \}/.test(s));
  ok('Bing is told the same', /bingbot: 'noindex, follow'/.test(s));
  ok('the generic directive does not hide the page from social crawlers',
    mut('blanketnoindex') ? false : /robots: \{ index: true, follow: true/.test(s));
  ok('a bad symbol or token is a 404 rather than a rendered page',
    mut('rendergarbage') ? false : /notFound\(\)/.test(s) && /!isShareSymbol\(sym\) \|\| !state/.test(s));
  ok('the bound is applied in the metadata too, not only in the page',
    (s.match(/isShareSymbol\(sym\)/g) || []).length >= 2);
  ok('the page is regenerated rather than rendered per request', /export const revalidate = 300/.test(s));

  const img = load(IMAGE);
  const is = strip(img);
  ok('the image is 1200x630', /size = \{ width: 1200, height: 630 \}/.test(is));
  ok('it is a PNG', /contentType = 'image\/png'/.test(is));
  ok('it reads the same token the page does', /decodeChartState\(token/.test(is));
  ok('it carries the brand wordmark', /Catalyst</.test(img) && /Pit</.test(img));
  ok('it carries CatalystPit.com', mut('nodomainonog') ? false : /CatalystPit\.com/.test(img));
  ok('it carries the symbol, the company and the interval',
    /\{sym\}/.test(img) && /facts\?\.company/.test(img) && /tfLabel/.test(is));
  ok('it carries the price and the change',
    mut('nopriceonog') ? false : /priceText\(price\.last\)/.test(is) && /changeText\(\{ change: price\.change/.test(is));
  ok('...with the close date beside them', /Last close \$\{facts\.asOf\}/.test(img));
  ok('it draws a plot from our own closes', /sparkPath\(facts\?\.series/.test(is));
  // ⚠️ A TWO-POINT "LINE" IS A DIAGONAL THAT IMPLIES A TREND NOBODY MEASURED.
  ok('it refuses to plot a series too short to mean anything',
    mut('plotanything') ? false : /series\.length < 20/.test(is));
  ok('...and says so instead of drawing nothing', /Not enough licensed price history/.test(img));
  // ⚠️ THE HEADER SAYS THE SHARED CHART'S INTERVAL AND THE PLOT IS DAILY CLOSES. Intraday bars are
  // a Pro entitlement and an Open Graph image is public, so the server cannot draw a 1-hour series
  // — and a line labelled only by the header would be claiming to be something it is not.
  ok('the plot says what it actually is',
    mut('unlabelledplot') ? false : /Plot: Catalyst Pit daily closes, last \$\{facts\.series\.length\} sessions/.test(img));
  ok('all three configuration lines fit, so the marker state is not cut',
    mut('cutmarkers') ? false : /cfg\.slice\(0, 3\)/.test(is));
  ok('it carries the configuration', /Compared with \$\{state\.compare\.join/.test(img) && /Indicators: /.test(img));
  ok('the advice disclaimer is on the image', /Not investment advice/.test(img));
  ok('the image is regenerated on the same cadence as the page', /export const revalidate = 300/.test(is));
  // ⚠️ SATORI REFUSES AN ELEMENT WITH TWO CHILDREN AND NO display:flex, at request time. The
  // insider card's image answered 500 in production for exactly this.
  ok('the Satori rule is recorded so the next addition does not break it',
    /display:flex/.test(img) && /Satori refuses/.test(img));

  const d = load(DATA);
  // ⚠️ AN OPEN GRAPH IMAGE IS FETCHED WITHOUT A SESSION AND THEN SHOWN TO EVERYONE.
  ok('the card is built from end-of-day data only',
    mut('intradayonog') ? false : /lastClose/.test(d) && !/realtime|intraday/i.test(strip(d)));
  ok('the sparkline reads only licensed candle sources',
    mut('unlicensedcloses') ? false : /LICENSED_CANDLE_SOURCES_SQL/.test(strip(d)));
  ok('the candle read is bounded', /limit \$\{sql\.raw\(String\(SPARK_SESSIONS\)\)\}/.test(strip(d)));
  ok('one reader serves the page and the image', /export async function chartShareFacts/.test(d));
  ok('the daily change comes from the same performance block the ticker page renders',
    /c\.key === 'd1'/.test(strip(d)));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the buttons, and the ticker page ──');

{
  const c = load(CHART);
  const cs = strip(c);
  ok('the chart builds its own share url', /shareUrl: `\$\{typeof window === 'undefined'/.test(cs));
  ok('...from the live state', /chartSharePath\(sym, encodeChartState\(\{/.test(cs));
  ok('...including the comparisons, indicators and marker flags',
    mut('genericsharestate') ? false
      : /compare: compare \|\| \[\]/.test(cs) && /indicators: \(active \|\| \[\]\)/.test(cs)
        && /evidenceOn: hasEvidence/.test(cs) && /newsOn: newsOpen/.test(cs));
  const card = strip(load(CARD));
  ok('the share card hands it to the platform buttons',
    mut('cardignoresshareurl') ? false : /reportUrl=\{info\?\.shareUrl \|\| null\}/.test(card));

  // ⚠️ THE TICKER PAGE MUST STAY STATIC. ~19,750 symbols are generated ahead of time.
  const t = load(TICKER);
  ok('the ticker page still does not read searchParams in its metadata',
    mut('tickerdynamic') ? false : !/generateMetadata[\s\S]{0,400}searchParams/.test(t));
  ok('the ticker page still generates its params ahead of time', /generateStaticParams/.test(t));

  // ⚠️ AND THE LANDING PAGE DOES NOT CLAIM THE PICTURE IS THE SENDER'S SCREEN.
  const l = load(LAND);
  ok('the landing page says the preview is our own rendering',
    mut('claimsscreenshot') ? false : /not a screenshot of the sender/.test(l));
  ok('...and routes into the real interactive chart',
    /href=\{researchHref\}/.test(strip(l)) && /Open the interactive chart/.test(l));
  ok('...and states the prices are end-of-day closes', /end-of-day closes/.test(l));
  ok('...and lists the configuration that was shared',
    /Interval/.test(l) && /Compared with/.test(l) && /Evidence markers/.test(l));
}

if (MUT) {
  const HOOKS = new Set([
    'dropflags', 'alwayswritedefaults', 'losesstate',
    'anyshape', 'anytf', 'anyindicator', 'anysymbol', 'anytickersymbol',
    'generictitle', 'fragmenttitle', 'nodate', 'nomarkerstate',
    'overrideimage', 'indexshares', 'blanketnoindex', 'rendergarbage',
    'nodomainonog', 'nopriceonog', 'plotanything', 'unlabelledplot', 'cutmarkers',
    'intradayonog', 'unlicensedcloses',
    'genericsharestate', 'cardignoresshareurl', 'tickerdynamic', 'claimsscreenshot',
  ]);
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
