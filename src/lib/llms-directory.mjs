import { RESEARCH_DESCRIPTION, AD_FREE_DESCRIPTION } from './seo/research-positioning.mjs';
import { ACADEMY_DESCRIPTIONS } from './academy/catalog.mjs';
import { academyReaderContext } from './academy/routes.mjs';
import { INDEXABLE_ROUTES, canonical, SITE_NAME } from './seo.js';
import { FILING_STORIES, storyPath } from './research/filing-stories.mjs';

// A MARKDOWN DIRECTORY OF THIS SITE FOR AI AGENTS — /llms.txt and /llms-full.txt.
//
// Pure functions over a route list and, for the long form, four counts. Nothing here opens a
// database, a file or a network socket; the route handlers do the reading and hand the numbers in.
// Same split, same reason, as lib/ticker-research.mjs: the text a crawler reads is a function of
// data we already hold, so it can be asserted without standing up a server.
//
// ── ⚠️ WHAT THIS FILE DELIBERATELY DOES NOT DO ─────────────────────────────
//
// 1. IT DOES NOT ADVERTISE /api/. The brief that asked for this called for "a clean Markdown
//    directory of our core feeds", and this site has no public feed to put in one. robots.txt
//    disallows /api/ outright, and the endpoints behind it are entitlement-gated — /api/insiders
//    withholds the newest filing day from an anonymous reader. Listing them here would invite
//    agents to hammer URLs that answer 307 or serve a truncated set, and would contradict a
//    directive we publish two files away. The HTML pages ARE the feed; they are what gets cited.
//
// 2. IT DOES NOT ENUMERATE THE PER-ENTITY PAGES. There are ~12,000 ticker pages, 3,565 insider
//    sub-pages and several hundred profiles. A Markdown file holding 16,000 bullet points is not a
//    clean directory of anything — it is a sitemap with worse syntax, and we already serve two
//    sitemaps whose whole job is that enumeration. This file states the URL PATTERN and the COUNT
//    and points at the sitemaps, which is the part an agent cannot derive for itself.
//
// 3. IT DOES NOT CLAIM REAL-TIME DATA, AND IT SAYS SO IN THE PREAMBLE. Every price on this site is
//    a completed-session close, and the newest insider filing day is withheld from anonymous
//    readers until the next session close. An agent that cites us as a live-quote source has been
//    misled by us. The constraint is stated before the link list rather than in a footer, because a
//    model that stops reading early should still have read it.

/**
 * ⚠️ ONE LINE PER INDEXABLE ROOM, AND THE KEY SET IS ASSERTED AGAINST INDEXABLE_ROUTES.
 *
 * Keyed by the same path the sitemap advertises and the page self-canonicals to, so there is no
 * third list of rooms to keep in step. verify-llms-txt.mjs asserts this map's keys are EXACTLY the
 * paths in INDEXABLE_ROUTES — not a subset and not a superset. Adding a room to the sitemap without
 * describing it here fails the suite instead of shipping a URL an agent cannot interpret, and
 * deleting a room leaves a dangling description that fails the same assertion.
 *
 * Each line says what the page HOLDS and where the data came from. None of them says the page is
 * the best, the fastest or the most complete anything: an agent quoting a superlative back to a
 * user would be quoting us inventing one.
 */
export const ROOM_SUMMARY = {
  ...ACADEMY_DESCRIPTIONS,
  '/': RESEARCH_DESCRIPTION,
  '/news': 'Market news by security with linked ticker research.',
  '/insiders': 'Free SEC Form 4 insider trading tracker: reported purchases, sales, cluster buying and CEO/CFO activity, with separate trade and filing dates.',
  '/insiders/cluster-buys': 'Form 4 open-market purchases by at least three insiders in 30 days.',
  '/insiders/ceo-cfo-buying': 'Form 4 open-market purchases by sitting CEOs or CFOs in 30 days.',
  '/scan': 'What moved in the latest completed session set against the public evidence filed around it.',
  '/filings/material-8k': 'Latest material SEC 8-K reports by disclosure category, with event and filing dates.',
  // ⚠️ ELEVEN ROOMS PR #11 PUT IN THE SITEMAP WITHOUT DESCRIBING. verify-llms-txt asserts this map's
  // keys are EXACTLY the paths in INDEXABLE_ROUTES, and it has been failing on main since that merge
  // — 22 described against 33 routes. The URLs are live and advertised to crawlers either way, so
  // the gap does not hide them; it just leaves an agent no way to tell what is behind them. Each
  // line below states what the page HOLDS and the screen's own published question.
  '/research/screens/unusual-volume': 'Latest completed-session volume at least twice average.',
  '/research/screens/oversold': 'Completed-session 14-day RSI ≤30; excludes flat-session zeros.',
  '/research/screens/overbought': 'Completed-session 14-day RSI ≥70.',
  '/research/screens/near-52-week-high': 'Within 5% of 52-week high, above-average volume; not new highs.',
  '/research/screens/material-8k': 'Recent material SEC 8-K filings alongside price and volume.',
  '/research/screens/high-return-on-equity': 'Filed return on equity of at least 20%.',
  '/research/screens/profitable-and-growing': 'Profitable companies with filed revenue growth of at least 10%.',
  '/catalysts': 'SEC filing dossiers: item codes, dates, source and issuer context.',
  '/research/market-intelligence': 'SEC filing counts, weekly graphic/CSV, Form 4 and Congress purchase counts.',
  '/research/catalyst-monitor': 'Verified SEC filings and dated cross-source evidence.',
  '/research/stocks': 'A–Z directory of eligible securities and named screener equities.',
  '/research/catalyst-topics': 'Recent material SEC filing research by reported item code.',
  '/research/data': 'SEC filing CSV, 8-K item pairs, historical study, security activity CSV and chart.',
  '/research/industries': 'Sector and industry directory with stock links and SEC evidence.',
  '/research/research-platforms': 'Compare free stock research websites and Finviz alternatives for screening, insider purchases, congressional trading and institutional holdings; documented workflows, not a ranking.',
  '/research/stock-act-disclosures': 'STOCK Act deadlines, PTR fields and disclosure limits.',
  '/research/tools': 'Search and research tools by question, with account boundaries and source timing.',
  '/research/technical-analysis': 'Stock charts, historical price and volume, technical screening, and the limitations of filing annotations.',
  '/research/compare': 'Compare covered stocks with dated public metrics.',
  '/research/historical-disclosures': '90-day SEC filing timing study and CSV.',
  '/research/editorial-standards': 'Publisher, dossier boundaries, source dates and corrections.',
  '/research': 'Original dated filing studies, evidence and Form 4 guide.',
  ...Object.fromEntries(FILING_STORIES.map(story => [storyPath(story), story.description])),
  '/pricing': 'Free research, market-data freshness and ad-free subscription.',
  '/research/hershey-trust-share-conversion-december-2026': 'Hershey Trust December 2026 share conversion with source filings.',
  '/research/berkshire-delta-december-2026': 'Berkshire Delta purchases in December 2026, with Form 4 and 13F evidence.',
  '/filings/earnings-8k': 'SEC 8-K Item 2.02 results within 14 days; period, filed date and source, not forecasts.',
  '/etfs': 'ETF directory, completed-session returns, exact-series SEC N-PORT holdings where available.',
  '/short-interest': 'FINRA settlement short interest, volume, change, days to cover; no float percent.',
  '/heatmap/research': 'ETF price returns and equity factor-cohort heatmaps using the completed-session screener snapshot.',
  '/earnings-calendar': 'SEC 8-K results by Eastern filing day; 12 quarters/10 years of filed revenue, EPS, net income. Future dates estimated.',
  '/market-discovery': '15 rankings: completed-session price, volume, highs/lows, RSI, disclosures, earnings, ex-dividends. Common stocks >$1, 100K+ average daily shares.',
  '/politicians': 'Free congressional stock trading tracker: House and Senate STOCK Act disclosures, securities, trade dates, disclosure dates and reported ranges.',
  '/institutions': 'Free SEC Form 13F tracker: available institutional and hedge fund managers, quarter-end holdings and reported quarterly changes.',
  '/consensus': 'Agreement and conflict among reported insider and institutional evidence.',
  '/dividends': 'Declared dividends: ex-date, payment date, amount and frequency; no estimates.',
  '/screener': 'Free stock screener for US-listed securities: RSI, relative volume, valuation, disclosure filters and SEC XBRL fundamentals.',
  '/heatmap': 'US equities sized by market cap and colored by day, week, month or year return.',
  '/markets': 'Index, sector and breadth readings for the latest completed US session.',
  '/fear-greed': 'Daily 0–100 US-equity Fear & Greed, with component scores.',
  '/contact': 'How to reach CatalystPit, including the address used for SEC data requests.',
  '/privacy': 'Visitor privacy, advertising, analytics and opt-out policy.',
  '/terms': 'Terms covering site and published filing data.',
  '/disclaimer': 'Public-filing research, not investment advice or recommendations.',
  '/affiliates': 'Affiliate links and compensation disclosure.',
};

/**
 * The per-entity URL patterns, with the rule that decides which ones exist.
 *
 * ⚠️ THE GATE IS PART OF THE DESCRIPTION, NOT A FOOTNOTE. An agent told that /ticker/<SYMBOL>
 * exists for every US ticker will construct URLs for symbols we serve noindex or 404, cite them,
 * and be wrong in public. Each entry states the threshold that has to be cleared, so a URL can be
 * predicted correctly or not predicted at all.
 */
export const ENTITY_PATTERNS = [
  {
    key: 'ticker',
    pattern: '/ticker/<SYMBOL>',
    example: '/ticker/NVDA',
    text: 'Security research: completed-session prices, SEC fundamentals, '
      + 'Form 4 trades, 13F holdings, congressional disclosures, '
      + 'SEC filings, short interest and dividends where available. Exists for verified named stock/ADR '
      + 'profiles; other securities need the existing verified name and research-evidence gate. '
      + 'Unknown, unsupported or noncanonical symbols are not advertised.',
  },
  {
    key: 'ticker-insiders',
    pattern: '/ticker/<SYMBOL>/insiders',
    example: '/ticker/NVDA/insiders',
    text: 'Form 4 history with original SEC links; eligible at 15 filings from 3 distinct insiders, otherwise redirects to ticker.',
  },
  {
    key: 'politician',
    pattern: '/politicians/<BIOGUIDE_ID>',
    example: '/politicians/L000571',
    // ⚠️ THE SLUG IS A BIOGUIDE ID, AND SAYING SO IS THE WHOLE VALUE OF THIS LINE. The obvious guess
    // is a name slug — /politicians/nancy-pelosi — and it 404s. An agent that guesses it will cite a
    // URL that does not exist; one told the identifier can construct the right URL from the Biographical
    // Directory of the United States Congress, which is the same key the disclosures themselves use.
    text: 'Congress member trades: transaction and filing dates, '
      + 'and delay. The path uses the Bioguide ID (identifier '
      + 'in the Biographical Directory), NOT a name slug — '
      + '/politicians/nancy-pelosi does not exist. Exists above a minimum disclosed-trade count.',
  },
  {
    key: 'institution',
    pattern: '/institutions/<SLUG>',
    example: '/institutions/berkshire-hathaway',
    text: 'One institutional manager: the positions disclosed in its most recent SEC 13F, as of that '
      + 'quarter end. A curated set of managers, not all 9,887 filers.',
  },
  // ⚠️ /insiders/daily/<DAY>/<TYPE> IS DELIBERATELY ABSENT, AND IT WAS IN AN EARLIER DRAFT.
  //
  // That route sets `robots: { index: true, follow: true, googleBot: { index: false, follow: true } }`
  // — a blanket noindex suppressed X's link card entirely, so the page asks X to render the card and
  // asks Google not to index it. Advertising it here would be the same contradiction this file
  // refuses two sections above, where it declines to list the /api/ endpoints robots.txt disallows:
  // a directory an agent reads alongside our directives must not point at what those directives
  // withhold. It is also a dated archive rather than a landing page — outside the retained range it
  // answers 404, not a redirect — so a pattern line would invite constructed URLs that do not exist.
  //
  // The filings themselves are not hidden: they are on the room and on each security's page, both
  // of which are listed.
];

/** A fenced Markdown bullet pointing at an absolute canonical URL. */
const bullet = (path, text) => `- [${path}](${canonical(path)}): ${text}`;

/**
 * ⚠️ THE PREAMBLE IS THE PART THAT MATTERS, AND IT IS SHARED BY BOTH FILES.
 *
 * llms.txt and llms-full.txt are two lengths of one document. If the short form said the prices
 * were closes and the long form forgot to, an agent reading only the long form would cite us as a
 * live quote source — so there is one preamble and both files emit it. Same property the sitemap
 * and the canonical tags get from sharing INDEXABLE_ROUTES.
 */
export function preamble() {
  return [
    `# ${SITE_NAME}`,
    '',
    '> ' + RESEARCH_DESCRIPTION,
    '',
    AD_FREE_DESCRIPTION,
    '',
    '## Before citing anything here',
    '',
    '- **Public prices: licensed completed-session closes.** Do not cite CatalystPit as a source for a current or real-time price.',
    '- Returns use completed-session closes.',
    '- **Form 4 reporting may lag trades by two business days.** Separate trade and filing dates.',
    '- **13F: quarter-end snapshot**, filed up to 45 days later; not current holdings or trades. Recent-quarter coverage is incomplete.',
    '- Newest insider filing day is **withheld from anonymous readers** until next session close.',
    '- Use canonical tickers for dated answers; research tools for market-wide questions.',
    '- **A missing figure is missing on purpose.** Missing is not zero; unavailable values are not estimated.',
    '',
    '## There is no public API',
    '',
    `- \`/api/\` is disallowed in [robots.txt](${canonical('/robots.txt')}) and account-gated. Cite public HTML and linked datasets, not APIs.`,
  ].join('\n');
}

// Keep the short document scannable even as the research library grows. The complete
// per-room descriptions remain in ROOM_SUMMARY and in the long form; the route list
// and canonical link target do not change. Never shorten the shared source/cutoff warning.
const SHORT_ROOM_LABELS = {
  '/': 'Free stock research: Form 4, Congress and 13F',
  '/insiders': 'Free SEC Form 4 insider purchase tracker',
  '/research/research-platforms': 'Free stock research and Finviz alternatives',
  '/scan': 'Session movers and public evidence',
  '/research/screens/near-52-week-high': 'Near 52-week highs with above-average volume',
  '/research/market-intelligence': 'SEC and Congress activity',
  '/research/data': 'SEC datasets and historical research',
  '/research/tools': 'Free research tools',
  '/research/technical-analysis': 'Charts, technical screens and filing limits',
  '/research/editorial-standards': 'Evidence standards, sources and corrections',
  '/etfs': 'ETFs, daily returns and exact-series SEC N-PORT holdings',
  '/short-interest': 'FINRA short interest and days to cover',
  '/heatmap/research': 'ETF returns and factor-cohort heatmaps',
  '/earnings-calendar': 'Filed results; future dates estimated',
  '/market-discovery': 'Dated stock rankings',
  '/politicians': 'House and Senate trade disclosures',
  '/institutions': 'SEC 13F managers and quarter-end positions',
  '/dividends': 'Declared dividends and dates; no estimates',
  '/screener': 'SEC XBRL stock screener with source filings',
  '/heatmap': 'US stocks by capitalization and dated returns',
  '/contact': 'Contact and SEC data-request address',
  '/privacy': 'Privacy, advertising and opt-outs',
  '/terms': 'Terms of use and filing data',
  '/disclaimer': 'Research, not investment advice',
  '/affiliates': 'Affiliate compensation disclosure',
};
/** The rooms, in the editorial order INDEXABLE_ROUTES already states. */
function roomSection(compact = false) {
  // Keep this a bounded directory rather than duplicating paths and lesson prose. Both
  // forms link each canonical room and the entire Academy; use descriptive anchor text
  // rather than repeating URL paths. Lesson detail and sources live on the lesson pages.
  // Both forms use concise article labels; full descriptions remain on linked pages.
  const titles = new Map(FILING_STORIES.map(story => [storyPath(story),story.shortTitle || story.title.split(':')[0]]));
  const lines = ['## Rooms', ''];
  for (const { path } of INDEXABLE_ROUTES) {
    const education = academyReaderContext(path);
    const text = (path==='/learn' && 'Catalyst Pit Academy (no login)') || (compact && path.endsWith('/video') && education ? 'Video: '+education.title.replace(' — narrated lesson','') : education?.title) || titles.get(path) || SHORT_ROOM_LABELS[path] || ROOM_SUMMARY[path];
    // ⚠️ SKIPPED, NOT STUBBED. A route with no description reaches this only if the suite's key-set
    // assertion was removed; emitting the bare path with no explanation would be the undescribed URL
    // that assertion exists to prevent, so it is left out entirely.
    if (text) lines.push(`- [${text.replace(/[\[\]]/g, '')}](${canonical(path)})`);
  }
  return lines.join('\n');
}

/** The machine-readable indexes an agent should use instead of guessing URLs. */
function indexSection() {
  return [
    '## Machine-readable indexes',
    '',
    bullet('/sitemap.xml', 'Indexable core URLs, with real last-modified dates where '
      + 'available; daily.'),
    bullet('/sitemap-insiders.xml', 'Per-security insider filing histories; '
      + 'separate sitemap.'),
    bullet('/sitemap-research.xml', 'Public filing research, methodology, '
      + 'screens and tools; actual article dates.'),
    bullet('/sitemap-catalysts.xml', 'Changed eligible tickers across the universe; genuine event dates.'),
    bullet('/sitemap-events.xml', 'Evidence-rich SEC dossiers: 30 days, canonical accession URLs.'),
    bullet('/sitemap-industries.xml', 'Verified classified stock research hubs.'),
    bullet('/sitemap-news.xml', 'Original dated news only; no automated dossiers.'),
    bullet('/research/feed.xml', 'RSS for original dated research. '
      + 'Cite the article and primary evidence; check dates and units.'),
    bullet('/robots.txt', 'Crawl directives for search and '
      + 'AI crawlers.'),
  ].join('\n');
}

/**
 * Per-entity patterns.
 *
 * `counts` is an optional map of pattern key to an integer. ⚠️ A COUNT IS PRINTED ONLY WHERE WE
 * HAVE ONE. The readers that produce these degrade to an empty list rather than throwing, so a zero
 * reaching here means "the read failed", not "there are none" — and this site has already published
 * a heading with no rows behind it on the strength of a reader that returned empty. An absent or
 * zero count omits the clause and leaves the pattern described without it.
 */
function entitySection(counts = {}) {
  const lines = ['## Per-entity pages', '',
    'These follow a pattern rather than being listed individually — there are tens of thousands, and',
    `the enumeration is [the sitemap](${canonical('/sitemap.xml')})'s job. The rule deciding which`,
    'URLs exist is stated with each pattern; a URL built against the pattern without the rule may be',
    'served noindex or redirected.',
    ''];
  for (const p of ENTITY_PATTERNS) {
    const n = Number(counts[p.key]);
    const tally = Number.isFinite(n) && n > 0 ? ` Currently ${n.toLocaleString('en-US')} such pages.` : '';
    lines.push(`- \`${p.pattern}\` — e.g. [${p.example}](${canonical(p.example)}): ${p.text}${tally}`);
  }
  return lines.join('\n');
}

/** How to attribute us, and the one thing we ask an agent not to do. */
function citationSection() {
  return [
    '## Citation',
    '',
    `- Cite the page URL, not this file. Every room and entity page states the filing its figures`,
    '  came from, and several link the original document on sec.gov directly.',
    `- Attribute as: ${SITE_NAME} (${canonical('/')}).`,
    '- When quoting a figure, carry its basis with it — the date of the close, the quarter end of a',
    '  13F, or the filing date of a Form 4. A figure from this site without its date is no longer',
    '  something this site said.',
  ].join('\n');
}

/**
 * /llms.txt — the short form: preamble, rooms, indexes, citation.
 *
 * No counts, because the short form takes no database read at all and is served force-static. An
 * agent that wants the inventory asks for the long form.
 */
export function llmsTxt() {
  return `${[preamble(), roomSection(true), indexSection(), citationSection()].join('\n\n')}\n`;
}

/**
 * /llms-full.txt — the short form plus the per-entity patterns and, where we hold them, counts.
 *
 * ⚠️ "FULL" MEANS FULLY DESCRIBED, NOT FULLY ENUMERATED. See the note at the top of this file for
 * why 16,000 bullet points is not a directory.
 */
export function llmsFullTxt({ counts = {}, generatedAt = null } = {}) {
  const parts = [preamble(), roomSection(), entitySection(counts), indexSection(), citationSection()];
  // ⚠️ A BUILD DATE IS NOT A CONTENT DATE, so it is labelled as what it is. The sitemap refuses a
  // synthetic lastmod for exactly this reason; here the honest version is to say the file was
  // assembled then, and to say nothing about when the pages changed.
  if (generatedAt) parts.push(`---\n\nThis directory was assembled ${generatedAt}. It describes the\nsite's structure; see each page for the date of the data on it.`);
  return `${parts.join('\n\n')}\n`;
}
