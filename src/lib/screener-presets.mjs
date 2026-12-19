// ═══════════════════════════════════════════════════════════════════════════
//  THE SCREENER'S PRESETS — ONE DEFINITION, TWO CONSUMERS
// ═══════════════════════════════════════════════════════════════════════════
//
// These lived inside ScreenerClient.jsx, which was correct while the only thing that used them was
// a dropdown in that file. They are now also run on the SERVER, to publish a handful of named
// screens as crawlable research, and a second copy of a screen's conditions is the one thing that
// must not exist: the page would then state criteria in prose that the dropdown does not apply, and
// a reader clicking through would get a different list from the one they were shown.
//
// So: the conditions live here, the prose that describes them lives here beside them, and both the
// client dropdown and lib/screener-screens.mjs import this file. verify-screener-presets.mjs now
// imports it too, instead of regex-parsing the JSX it used to live in.
//
// ── ⚠️ EVERY EQUITY PRESET PINS assetType, AND THAT IS THE POINT OF THEM ────
//
// Until the asset classification was restored the screener could not tell a company from a warrant
// on that company, so "High Relative Volume" answered with SPAC rights and units — the instruments
// that move 200% on no volume — and a user had no way to exclude them. 369 warrants, 236 units and
// 106 rights sit in the universe. A preset that returns those is not a stock screen.
//
// ── ⚠️ AND A PRESET MUST ONLY NAME FILTERS THAT ARE AVAILABLE ──────────────
//
// A filter with no data behind it matches nothing, so one dead key silently empties the whole
// preset — which reads as "no stocks meet your criteria" rather than as a broken control. Nine
// filters went dead in a single afternoon when the fundamentals moved from the retired provider to
// SEC XBRL, so this is not hypothetical. verify-screener-presets.mjs checks every key here against
// the registry's own availability.

const EQUITY = { assetType: { eq: 'Stock' } };

/**
 * ⚠️ THE KEYS ARE THE VISIBLE DROPDOWN LABELS AND MUST NOT BE RENAMED CASUALLY. A saved screener
 * stores filters rather than a preset name, so a rename does not break saved work — but it does
 * break every bookmark, screenshot and support answer that names one.
 */
export const PRESETS = {
  // ── Catalyst Pit's own evidence, which is the differentiator ──
  'Insider Buying': { ...EQUITY, insiderBuy90d: { eq: true } },
  'Insider Accumulation': { ...EQUITY, insiderBuy90d: { eq: true }, insiderBuyers90d: { min: 2 } },
  'Congress Buying': { ...EQUITY, congressBuy90d: { eq: true } },
  'Institutional Accumulation': { ...EQUITY, fundNetQoq: { min: 2 } },
  'Material 8-K Filed': { ...EQUITY, hasMaterial8k: { eq: true } },
  // ⚠️ "MULTIPLE CONFIRMING CATALYSTS" MEANS SEVERAL INDEPENDENT SOURCES AGREEING, which is the one
  // thing a screener built on filings can do that a price screener cannot. Insiders buying, funds
  // adding and a material filing are three different disclosures by three different parties.
  // ⚠️ fundNetQoq >= 1, NOT >= 0. Zero is the score of a ticker where adds and trims cancelled, and
  // "institutions were indifferent" is not a confirming catalyst. It read as harmless until the
  // column was fixed: before that, `>= 0` matched 18 rows in the whole universe and this preset
  // returned nothing at all.
  'Multiple Catalysts': { ...EQUITY, insiderBuy90d: { eq: true }, fundNetQoq: { min: 1 }, hasMaterial8k: { eq: true } },

  // ── Technical ──
  'Unusual Volume': { ...EQUITY, relVol: { min: 2 } },
  'Oversold (RSI < 30)': { ...EQUITY, rsi14: { max: 30 } },
  'Overbought (RSI > 70)': { ...EQUITY, rsi14: { min: 70 } },
  'Momentum (above 200-day)': { ...EQUITY, priceVsSma200: { op: 'above' }, perf3m: { min: 10 } },
  'Breakout (near 52w high)': { ...EQUITY, near52wHigh: { pct: 5 }, relVol: { min: 1.5 } },

  // ── Fundamental, restored with the SEC XBRL pipeline ──
  'Profitable & Growing': { ...EQUITY, netMargin: { min: 5 }, revGrowthTtm: { min: 10 } },
  'High Return on Equity': { ...EQUITY, roe: { min: 20 } },
  'Low Leverage': { ...EQUITY, debtEquity: { max: 0.5 }, currentRatio: { min: 1.5 } },

  // ── And a way to find the instruments the others exclude, rather than only hiding them ──
  'Warrants & Rights': { assetType: { eq: 'WARRANT' } },
  ETFs: { assetType: { eq: 'ETF' } },
};

// ═══════════════════════════════════════════════════════════════════════════
//  THE SCREENS PUBLISHED AS RESEARCH
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ MEASURED ON PRODUCTION AS GOOGLEBOT AT 375364c8: /screener served 905 words and 50 ticker
// links — the fifty rows of the DEFAULT, UNFILTERED, UNSORTED-BY-ANY-QUESTION opening screen. That
// is real data and it answers nothing. LONA, LOOP, KYMR, RSG and forty-six others, in the order the
// default ranking happened to produce, on a page aimed at one of the highest-intent commercial
// phrases in the category.
//
// The INTENT lives in the presets, and the presets were `<option>` elements inside a `<select>`
// wired to an onClick. "Oversold stocks", "stocks insiders are buying", "unusual volume", "stocks
// near their 52-week high" — every one of those is a query somebody types, every one has a real
// answer in our table, and not one of those answers was reachable without a browser.
//
// ── ⚠️ WHY THIS IS A SECTION ON /screener AND NOT FIFTEEN NEW URLS ─────────
//
// Fifteen routes, one per preset, is the obvious move and it is the wrong one twice over. It is
// thin-page mass production — the thing the brief explicitly forbids and search engines explicitly
// penalise — and it would require the page to read searchParams on the server, which was REMOVED
// from this room on purpose: useSearchParams() makes Next bail the nearest Suspense boundary out of
// static rendering, and with `fallback={null}` around ScreenerClient that boundary emitted nothing
// at all. That is the entire explanation for the four words /screener once served a crawler.
//
// So the screens are published as dated, counted, linked research ON the screener page, each with a
// real `<a href>` into the interactive screener carrying its own filters. One statically regenerated
// URL, no searchParams on the server, and every screen one click from being manipulated.
//
// ── ⚠️ FOUR RULES ──────────────────────────────────────────────────────────
//
//   1. THE CRITERIA PROSE DESCRIBES THE FILTERS, AND THE SAME OBJECT PRODUCES BOTH. `criteria` is
//      the sentence; `PRESETS[name]` is the condition. They sit in one file so a reviewer can see
//      them disagree. verify-screener-screens.mjs asserts every number in the prose appears in the
//      conditions.
//   2. THE RANKING MUST ANSWER THE SCREEN'S OWN QUESTION. The default sort is net insider dollars,
//      which is the right ranking for "Insider Buying" and a meaningless one for "Oversold" — a
//      list of oversold names ordered by insider flow is not a list of the most oversold names.
//      Each screen names its own sort.
//   3. A SCREEN WITH NO MATCHES IS REPORTED AS EMPTY, NOT OMITTED. "Nothing is oversold today" is a
//      real and interesting answer. A screen whose QUERY FAILED is omitted, because that is a fact
//      about us. The two must never render the same.
//   4. SIX ROWS, NOT SIXTY. The point is to answer the question and show the evidence, then hand
//      over to the interactive screener. Publishing the full match list for fifteen screens would
//      be hundreds of ticker links on one page, which is padding whatever its provenance.
//
//   5. ⚠️ NO PUBLISHED SCREEN MAY FILTER OR SORT BY A PRO AGGREGATE FIELD, AND THIS RULE REMOVED
//      FOUR SCREENS FROM THE FIRST DRAFT OF THIS LIST. The four best ones, as it happens: Insider
//      Buying, Insider Accumulation, Congress Buying and Institutional Accumulation are the
//      product's differentiators and all four are illegal here.
//
//      The reasoning is subtle enough to be worth stating, because reading only half of it leads
//      straight to the wrong conclusion. /api/screener no longer STRIPS the aggregate columns —
//      "the aggregate fields are part of the public research product now" is a deliberate decision
//      recorded in the route, and the first draft of this work mistook it for a leak and was wrong.
//      What the route still enforces, through sanitizeFilters and sanitizeSort, is that a non-Pro
//      caller may not FILTER or ORDER the universe by them: seeing a number on a row is one thing,
//      and asking "which of the 18,056 have insider buying, ranked by how much" is the analysis
//      itself, read out through the result set.
//
//      A crawler is always a non-Pro caller. So a server-rendered screen built on a gated filter
//      would publish a query result that the API would refuse to the very same visitor one second
//      later — the cached page and the live request disagreeing about entitlement, which is the
//      exact failure the freshness rules in rooms-server.mjs are shaped to prevent.
//
//      Insider and congressional research is not lost; it has its own rooms, at /insiders and
//      /politicians, which are server-rendered and linked from here.

/**
 * The screens rendered as server-side research, in display order.
 *
 * `question` is what a reader is asking. `criteria` states the filter in words. `sort`/`dir` make
 * the ranking answer the question (rule 2). `columns` names the two or three numbers that justify
 * each row's inclusion — a row in an oversold screen has to show its RSI or the reader has to take
 * it on trust.
 */
// ── ⚠️ THE TRADABILITY FLOOR, AND WHY IT IS NOT A CONVENIENT TRUNCATION ────
//
// The first run of these screens against the real table published this as "the most oversold
// stocks": Cayson Acquisition Corp, Eureka Acquisition Corp and GalaxyEdge Acquisition Corp, all at
// RSI exactly 0, all with a 0.00% change. "Overbought" led with Aeon Acquisition I Corp at RSI
// exactly 100 and a 0.1% three-month return.
//
// None of those is a momentum extreme. An RSI of exactly 0 requires fourteen consecutive sessions
// with no up-close, and exactly 100 requires fourteen with no down-close — which is not what a
// rising or falling stock looks like, it is what a SPAC trust that accretes a cent a day and barely
// trades looks like. The arithmetic is right and the answer is useless, which is the worst
// combination to publish: a reader has no way to tell from the number that the screen misunderstood
// its own question.
//
// So each technical screen carries a FLOOR, stated in its own criteria sentence rather than applied
// quietly. It is the same reasoning the assetType pin above rests on — "a preset that returns those
// is not a stock screen" — extended from the instrument type to the instrument's liquidity.
//
//   avgVol >= 100,000   the security actually trades
//   price  >= $1        it is not a sub-dollar quote where one tick is a percentage move
//   RSI strictly inside 0-100 on the two RSI screens, because the endpoints are degenerate rather
//   than extreme
//
// ⚠️ AND THE FLOOR TRAVELS IN THE LINK. screenHref encodes the MERGED object, so the list a reader
// is shown here and the list they land on in the interactive screener are produced by identical
// conditions. A floor applied only on the server would make the page's own link disagree with it.
//
// ⚠️ THE DROPDOWN PRESETS ARE DELIBERATELY UNCHANGED. A reader who picks "Oversold (RSI < 30)" from
// the control gets the unfiltered 892 matches, which is the right behaviour for a tool someone is
// driving by hand — they can see the rows and add their own floor. The floor belongs to what we
// PUBLISH as an answer, which is a different act from what we let someone ask.
const TRADABLE = { avgVol: { min: 100000 }, price: { min: 1 } };

export const PUBLIC_SCREENS = [
  {
    slug: 'unusual-volume',
    name: 'Unusual Volume',
    heading: 'Stocks trading on unusual volume',
    question: 'Which stocks traded at least twice their average volume in the last completed session?',
    criteria: 'Common stock whose volume in the last completed session was at least 2x its own average volume, ranked by that multiple. Limited to securities averaging at least 100,000 shares a day and trading above $1. Warrants, units and rights are excluded: they are the instruments that top a relative-volume sort on almost no actual trading.',
    extra: TRADABLE,
    sort: 'relVol',
    dir: 'desc',
    columns: ['relVol', 'volume', 'changePct'],
  },
  {
    slug: 'oversold',
    name: 'Oversold (RSI < 30)',
    heading: 'Oversold stocks by RSI',
    question: 'Which stocks closed the last session with a 14-day RSI at or below 30?',
    criteria: 'Common stock with a 14-day Relative Strength Index at or below 30 as of the last completed session, ranked from the lowest RSI upward. Limited to securities averaging at least 100,000 shares a day and trading above $1, and excluding readings of exactly 0 — a reading of 0 requires fourteen sessions without a single up-close, which describes a security that barely trades rather than one that has fallen. RSI is computed from our own licensed daily closes. A low RSI measures recent price behaviour; it is not a recommendation and carries no view on the company.',
    extra: { ...TRADABLE, rsi14: { min: 0.01, max: 30 } },
    sort: 'rsi14',
    dir: 'asc',
    columns: ['rsi14', 'perf1m', 'changePct'],
  },
  {
    slug: 'overbought',
    name: 'Overbought (RSI > 70)',
    heading: 'Overbought stocks by RSI',
    question: 'Which stocks closed the last session with a 14-day RSI at or above 70?',
    criteria: 'Common stock with a 14-day Relative Strength Index at or above 70 as of the last completed session, ranked from the highest RSI downward. Limited to securities averaging at least 100,000 shares a day and trading above $1, and excluding readings of exactly 100 — a reading of 100 requires fourteen sessions without a single down-close, which describes an accreting trust rather than a stock that has run.',
    extra: { ...TRADABLE, rsi14: { min: 70, max: 99.99 } },
    sort: 'rsi14',
    dir: 'desc',
    columns: ['rsi14', 'perf3m', 'changePct'],
  },
  {
    slug: 'near-52-week-high',
    name: 'Breakout (near 52w high)',
    heading: 'Stocks near their 52-week high',
    question: 'Which stocks are within 5% of their 52-week high on above-average volume?',
    criteria: 'Common stock whose last close sits within 5% of its own 52-week high, with volume at least 1.5x its average, averaging at least 100,000 shares a day and trading above $1. Both the high and the average are computed from our own licensed daily bars, so the 52-week high is a measured close rather than an intraday print.',
    extra: TRADABLE,
    sort: 'perf3m',
    dir: 'desc',
    columns: ['perf3m', 'relVol', 'marketCap'],
  },
  {
    slug: 'material-8k',
    name: 'Material 8-K Filed',
    heading: 'Companies that have filed a material 8-K',
    // ⚠️ hasMaterial8k IS DELIBERATELY NOT A PRO AGGREGATE and screener-entitlement.mjs says why in
    // its own words: "the existence of a recent 8-K is a public SEC fact that the Pit Wire already
    // publishes". So this screen is legal where Insider Buying is not.
    question: 'Which companies have recently filed a material current report with the SEC?',
    criteria: 'Common stock with a material Form 8-K filed recently, classified from the filing’s own items rather than from a headline, ranked by market capitalization. Materiality is the classification our 8-K reader assigns; an item tier is not an ordering of importance between filings.',
    sort: 'marketCap',
    dir: 'desc',
    columns: ['marketCap', 'changePct', 'sector'],
  },
  {
    slug: 'high-return-on-equity',
    name: 'High Return on Equity',
    heading: 'Stocks with a high return on equity',
    question: 'Which companies report a return on equity above 20%?',
    criteria: 'Common stock reporting a return on equity of 20% or more, ranked by market capitalization. Return on equity is derived from SEC XBRL company facts — the figures in the companies’ own filings — not from a vendor estimate.',
    sort: 'marketCap',
    dir: 'desc',
    columns: ['roe', 'netMargin', 'marketCap'],
  },
  {
    slug: 'profitable-and-growing',
    name: 'Profitable & Growing',
    heading: 'Profitable companies with growing revenue',
    question: 'Which companies are both profitable and growing revenue by more than 10%?',
    criteria: 'Common stock with a net margin of 5% or more and trailing-twelve-month revenue growth above 10%, ranked by market capitalization. Both figures come from SEC XBRL company facts.',
    sort: 'marketCap',
    dir: 'desc',
    columns: ['netMargin', 'revGrowthTtm', 'marketCap'],
  },
];

/**
 * The conditions a published screen actually applies: its preset, with the screen's own floor
 * merged over the top.
 *
 * ⚠️ `extra` OVERRIDES A KEY WHOLE RATHER THAN MERGING INTO IT. The RSI screens replace the
 * preset's `{ max: 30 }` with `{ min: 0.01, max: 30 }`; a deep merge would be the same thing here
 * and would stop being the same thing the first time a floor needed to REMOVE a bound. One level,
 * stated plainly, is the behaviour the criteria sentences are written against.
 *
 * ⚠️ AND EVERY CALLER USES THIS — the server query, the href and the eligibility guard. Any one of
 * them reading PRESETS directly would publish a list, a link or a safety check built on different
 * conditions from the other two, which is the whole failure this file exists to prevent.
 */
export function screenConditions(screen) {
  const base = PRESETS[screen?.name];
  if (!base) return null;
  return { ...base, ...(screen.extra || {}) };
}

/** The conditions a published screen applies, by slug. */
export function screenFilters(slug) {
  const s = PUBLIC_SCREENS.find((x) => x.slug === slug);
  return s ? screenConditions(s) : null;
}

/**
 * The URL that opens a screen in the interactive screener.
 *
 * ⚠️ IT ENCODES THE SAME OBJECT THE SERVER QUERIED, so the list a reader is shown and the list they
 * land on are produced by the same conditions — floor included. The `f` parameter shape is
 * ScreenerClient's own: encodeURIComponent of the JSON, read once in its mount effect from
 * window.location.search. The double encoding is therefore correct and not a bug: URLSearchParams
 * decodes once on the way in and the component calls decodeURIComponent again.
 */
export function screenHref(screen) {
  // ⚠️ `screen.filters` FIRST, AND THIS IS A SHIPPED BUG, NOT A PRECAUTION.
  //
  // The server payload is built field by field in runPublicScreens, and the first version of it
  // named slug, name, heading, question, criteria, columns, sort, dir, total and rows — and NOT
  // `extra`. PublishedScreens then called screenHref on THAT object, so screenConditions found no
  // floor to merge and the link carried the bare preset. Measured on production: the criteria
  // sentence promised "averaging at least 100,000 shares a day" and "excluding readings of exactly
  // 0", and the link beside it opened a screen with neither. The page stated conditions it did not
  // hand over — precisely the divergence this file exists to prevent, arriving through a field that
  // was simply forgotten in a projection.
  //
  // So the payload now carries the conditions it actually queried and this function prefers them.
  // Re-deriving is the fallback for a raw PUBLIC_SCREENS entry; carrying them is stronger, because
  // the link is then built from the same object the rows came out of rather than from a second
  // computation that has to agree.
  //
  // ⚠️ AND THE SUITE MISSED IT BECAUSE IT TESTED THE WRONG OBJECT — screenHref against the
  // PUBLIC_SCREENS entries, which do have `extra`, instead of against the payload the component is
  // handed. verify-screener-screens now runs the link assertions over runPublicScreens' output.
  const f = screen?.filters || screenConditions(screen);
  if (!f) return '/screener';
  const p = new URLSearchParams();
  p.set('f', encodeURIComponent(JSON.stringify(f)));
  p.set('sort', screen.sort);
  p.set('dir', screen.dir);
  return `/screener?${p.toString()}`;
}

// ═══════════════════════════════════════════════════════════════════════════
//  PRESET PRESENTATION — THE SORT AND THE COLUMNS A PRESET IMPLIES
// ═══════════════════════════════════════════════════════════════════════════
//
// A preset is a QUESTION, and a question has an answer order. Until now PRESETS carried only the
// filters, and applyPreset() set only the filters — so "Unusual Volume" filtered relVol >= 2 and
// then handed back 268 rows ranked by insiderNet90d descending in the Overview table, which does
// not contain a relative-volume column at all. The screen was correct and unreadable: the user
// asked which stocks traded unusually, and the answer was ordered by something else entirely and
// did not show the number they asked about.
//
// ⚠️ THE SORT IS INHERITED FROM PUBLIC_SCREENS WHERE ONE EXISTS, AND THAT IS THE WHOLE POINT.
// Seven of these presets are also published as crawlable research, and those pages STATE their
// ranking in prose — "ranked by that multiple", "ranked from the lowest RSI upward". If the
// dropdown applied a different order, the research page and the screener it links to would
// disagree about the same named screen, which is the second-copy problem this file's header exists
// to prevent. So the published screen is the authority; only presets with no published counterpart
// define their own.
//
// ⚠️ EVERY SORT KEY HERE MUST EXIST IN SORT_MAP (lib/screener-filters.js). The client dropdown
// offers 11 of them and the server accepts 14; anything else is silently ignored and the request
// falls back, so an invented key would reproduce the very bug this fixes. fundNetQoq,
// congressBuy90d, insiderBuyers90d, roe and netMargin are NOT sortable on either side — where a
// preset's defining metric cannot be sorted, it is ranked by marketCap (the neutral ordering the
// entitlement layer already uses as its fallback) and the VIEW is what surfaces the metric.
const SCREEN_ORDER = Object.fromEntries(
  PUBLIC_SCREENS.map((s) => [s.name, { sort: s.sort, dir: s.dir }]),
);

/** Presentation for a preset name: { sort, dir, view }. */
export const PRESET_VIEW = Object.fromEntries(Object.entries({
  // ── evidence presets: the Ownership view is what carries insider, congress and 13F columns ──
  // ⚠️ insiderNet90d IS A GATED SORT. sanitizeSort() falls a non-Pro caller back to marketCap, so
  // the screener must SAY so rather than claim an order it did not apply — ScreenerClient reads the
  // route's `sortRefused` flag for exactly this. Ranking insider buying by dollars committed is the
  // correct answer for the tier that can have it; silently mislabelling it was the defect.
  'Insider Buying':             { sort: 'insiderNet90d', dir: 'desc', view: 'Ownership' },
  'Insider Accumulation':       { sort: 'insiderNet90d', dir: 'desc', view: 'Ownership' },
  'Congress Buying':            { sort: 'marketCap',     dir: 'desc', view: 'Ownership' },
  'Institutional Accumulation': { sort: 'marketCap',     dir: 'desc', view: 'Ownership' },
  'Multiple Catalysts':         { sort: 'insiderNet90d', dir: 'desc', view: 'Ownership' },
  'Material 8-K Filed':         { sort: 'marketCap',     dir: 'desc', view: 'News' },

  // ── technical ──
  'Unusual Volume':             { sort: 'relVol', dir: 'desc', view: 'Technical' },
  'Oversold (RSI < 30)':        { sort: 'rsi14',  dir: 'asc',  view: 'Technical' },
  'Overbought (RSI > 70)':      { sort: 'rsi14',  dir: 'desc', view: 'Technical' },
  'Momentum (above 200-day)':   { sort: 'perf3m', dir: 'desc', view: 'Performance' },
  'Breakout (near 52w high)':   { sort: 'relVol', dir: 'desc', view: 'Technical' },

  // ── fundamental. netMargin, roe and debtEquity are not sortable and debtEquity is not even a
  //    column, so these rank by size and let the Financial/Valuation columns carry the metric. ──
  'Profitable & Growing':       { sort: 'marketCap', dir: 'desc', view: 'Financial' },
  'High Return on Equity':      { sort: 'marketCap', dir: 'desc', view: 'Financial' },
  'Low Leverage':               { sort: 'marketCap', dir: 'desc', view: 'Valuation' },

  // ── the instruments the equity presets exclude ──
  'Warrants & Rights':          { sort: 'relVol',    dir: 'desc', view: 'Overview' },
  ETFs:                         { sort: 'marketCap', dir: 'desc', view: 'Overview' },
  // The published screen wins on sort and direction wherever one exists.
}).map(([name, own]) => [name, { ...own, ...(SCREEN_ORDER[name] || {}) }]));
