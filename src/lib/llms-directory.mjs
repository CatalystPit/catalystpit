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
  '/': 'Today\'s catalysts across the US market — the filings, disclosures and events of the current session, with each item linked to its source.',
  '/news': 'Market news grouped by the security it names, with the ticker pages for those securities linked from each story.',
  '/insiders': 'The latest SEC Form 4 insider transactions across every US-listed company, showing transaction date and filing date separately.',
  '/insiders/cluster-buys': 'Companies where three or more distinct insiders bought on the open market within the last 30 days, from Form 4 filings.',
  '/insiders/ceo-cfo-buying': 'Companies whose sitting CEO or CFO bought on the open market within the last 30 days, from Form 4 filings.',
  '/scan': 'What moved in the latest completed session set against the public evidence filed around it.',
  '/filings/material-8k': 'Companies that filed a material SEC 8-K on the latest filing day, grouped by disclosure category, with event date and filing date shown separately.',
  // ⚠️ ELEVEN ROOMS PR #11 PUT IN THE SITEMAP WITHOUT DESCRIBING. verify-llms-txt asserts this map's
  // keys are EXACTLY the paths in INDEXABLE_ROUTES, and it has been failing on main since that merge
  // — 22 described against 33 routes. The URLs are live and advertised to crawlers either way, so
  // the gap does not hide them; it just leaves an agent no way to tell what is behind them. Each
  // line below states what the page HOLDS and the screen's own published question.
  '/research/screens/unusual-volume': 'Stocks that traded at least twice their average volume in the last completed session, from the nightly screener snapshot.',
  '/research/screens/oversold': 'Stocks that closed the last completed session with a 14-day RSI at or below 30. A reading of exactly 0 is excluded: it means fourteen flat sessions, not an oversold stock.',
  '/research/screens/overbought': 'Stocks that closed the last completed session with a 14-day RSI at or above 70.',
  '/research/screens/near-52-week-high': 'Stocks within 5% of their 52-week high on above-average volume. Distinct from the new-highs table on /market-discovery, which requires the price to be AT or above the high.',
  '/research/screens/material-8k': 'Companies that recently filed a material current report (Form 8-K) with the SEC, as a screenable list with price and volume alongside.',
  '/research/screens/high-return-on-equity': 'Companies reporting a return on equity of at least 20%, from filed fundamentals.',
  '/research/screens/profitable-and-growing': 'Companies that are both profitable and growing revenue by at least 10%, from filed fundamentals.',
  '/research': 'Catalyst Pit original, dated filing research with direct evidence, source documents, calculations and the SEC Form 4 reading guide.',
  ...Object.fromEntries(FILING_STORIES.map(story => [storyPath(story), story.description])),
  '/pricing': 'Access and subscription plans, including differences in market data freshness and advertising.',
  '/research/hershey-trust-share-conversion-december-2026': 'Research note on the Hershey Trust share conversion of December 2026, with the filings it is built from.',
  '/research/berkshire-delta-december-2026': 'Research note on Berkshire Hathaway\'s disclosed Delta position in December 2026, with the Form 4 and 13F filings behind it.',
  '/filings/earnings-8k': 'Companies that filed quarterly results with the SEC in the last 14 days, from Form 8-K Item 2.02 (Results of Operations and Financial Condition), with the period reported, the filing date and a link to the filing on EDGAR. Reports already filed, not an estimated calendar.',
  '/etfs': 'Exchange-traded fund directory with completed-session returns and exact-series public SEC N-PORT disclosures when available. Holdings are historical, not real-time.',
  '/short-interest': 'Latest consolidated FINRA settlement report, market-wide short shares, volume, period changes and days to cover. Free-float percentages are unavailable.',
  '/heatmap/research': 'ETF price returns and equity factor-cohort heatmaps using the completed-session screener snapshot.',
  '/earnings-calendar': 'Recent SEC Form 8-K Item 2.02 earnings releases grouped by Eastern filing day, filterable by ticker or company. Look up up to 12 quarters and 10 years of reported revenue, basic and diluted EPS and net income with original SEC filing links; ticker-specific reporting dates are labeled estimates, not a confirmed future calendar. Analyst consensus is not available.',
  '/market-discovery': 'Fifteen ranked tables over the latest completed session: top gainers and losers, most active, unusual volume, new 52-week highs and lows, overbought and oversold by RSI, insider buying and cluster purchases, congressional buying, institutional accumulation, multiple-catalyst securities, reported earnings and upcoming ex-dividend dates. Every ranking is drawn from common stock above $1 averaging 100,000+ shares a day.',
  '/politicians': 'Members of the US House and Senate who have filed stock trade disclosures, with the securities each one disclosed.',
  '/institutions': 'Institutional managers filing SEC 13F reports, with the positions each disclosed at the most recent quarter end.',
  '/consensus': 'Securities where insider Form 4 activity and institutional 13F positioning point the same way, with the filing dates behind both.',
  '/dividends': 'Announced dividends across the market — ex-dividend date, payment date, amount and frequency. Declared events only, never estimated.',
  '/screener': 'Every US-listed security with its fundamentals, each figure derived from SEC XBRL company facts and traceable to the filing it came from.',
  '/heatmap': 'The largest US-listed securities sized by market capitalisation and coloured by return over one day, week, month or year.',
  '/markets': 'Index, sector and breadth readings for the latest completed US session.',
  '/fear-greed': 'A daily 0-100 Fear & Greed reading for US equities with every component scored and shown separately.',
  '/contact': 'How to reach CatalystPit, including the address used for SEC data requests.',
  '/privacy': 'Privacy policy: what CatalystPit stores about a visitor, what the advertising and analytics on the site collect, and how to opt out.',
  '/terms': 'Terms of service covering use of the site and of the filing data published on it.',
  '/disclaimer': 'Disclaimer: CatalystPit publishes data derived from public filings and does not give investment advice or recommend any security.',
  '/affiliates': 'Affiliate disclosure — which links on the site are affiliate links, and how CatalystPit is paid.',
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
    text: 'Research on one security: completed-session price performance, SEC-derived fundamentals, '
      + 'recent Form 4 insider transactions, 13F institutional ownership, congressional disclosures, '
      + 'recent SEC filings, short interest and declared dividends. Exists for every symbol we hold '
      + 'at least one of those datasets for; a symbol with a name and nothing else is served noindex '
      + 'and is not listed in the sitemap.',
  },
  {
    key: 'ticker-insiders',
    pattern: '/ticker/<SYMBOL>/insiders',
    example: '/ticker/NVDA/insiders',
    text: 'The full Form 4 filing history for one security, each row linked to the original document '
      + 'on sec.gov. Exists only where a security clears 15 filings from 3 distinct insiders; every '
      + 'other symbol permanently redirects to its ticker page.',
  },
  {
    key: 'politician',
    pattern: '/politicians/<BIOGUIDE_ID>',
    example: '/politicians/L000571',
    // ⚠️ THE SLUG IS A BIOGUIDE ID, AND SAYING SO IS THE WHOLE VALUE OF THIS LINE. The obvious guess
    // is a name slug — /politicians/nancy-pelosi — and it 404s. An agent that guesses it will cite a
    // URL that does not exist; one told the identifier can construct the right URL from the Biographical
    // Directory of the United States Congress, which is the same key the disclosures themselves use.
    text: 'One member of Congress: the securities they disclosed, the transaction and filing dates, '
      + 'and the delay between them. The path segment is the member\'s Bioguide ID (the identifier '
      + 'used by the Biographical Directory of the United States Congress), NOT a name slug — '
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
    '> Free US market research built from primary filings: SEC Form 4 insider transactions, SEC 13F',
    '> institutional holdings, US congressional trade disclosures, SEC 8-K material events and SEC',
    '> XBRL company facts. Every figure is traceable to the filing it was derived from.',
    '',
    '## Before citing anything here',
    '',
    '- **Prices are completed-session closes.** They come from a licensed daily series. There is no',
    '  quote, no last sale and no intraday value anywhere on this site. Do not cite CatalystPit as a',
    '  source for a current or real-time price.',
    '- **Each percentage names its own basis.** A return states the two closes and the two dates it',
    '  was computed from, and comparison baselines are counted in completed sessions rather than',
    '  calendar days.',
    '- **A Form 4 lags its transaction by up to two business days**, so transaction date and filing',
    '  date are shown separately and are not interchangeable.',
    '- **A 13F is a quarter-end snapshot**, filed up to 45 days later. It is not a current holding',
    '  and not a transaction. Coverage of the most recent quarter stays incomplete while filings',
    '  arrive.',
    '- **The newest insider filing day is withheld from anonymous readers** until the next session',
    '  close. A page read without a signed-in account may show fewer filings than the site holds.',
    '- **A missing figure is missing on purpose.** Where a value cannot be derived from a filing it',
    '  is omitted and the reason is stated on the page, rather than estimated or filled in. Absence',
    '  of a number here is not evidence that the number is zero.',
    '',
    '## There is no public API',
    '',
    `- \`/api/\` is disallowed in [robots.txt](${canonical('/robots.txt')}) and its endpoints are`,
    '  account-gated. They are not a feed and should not be fetched. The HTML pages below are the',
    '  citable surface.',
  ].join('\n');
}

/** The rooms, in the editorial order INDEXABLE_ROUTES already states. */
function roomSection() {
  const lines = ['## Rooms', ''];
  for (const { path } of INDEXABLE_ROUTES) {
    const text = ROOM_SUMMARY[path];
    // ⚠️ SKIPPED, NOT STUBBED. A route with no description reaches this only if the suite's key-set
    // assertion was removed; emitting the bare path with no explanation would be the undescribed URL
    // that assertion exists to prevent, so it is left out entirely.
    if (text) lines.push(bullet(path, text));
  }
  return lines.join('\n');
}

/** The machine-readable indexes an agent should use instead of guessing URLs. */
function indexSection() {
  return [
    '## Machine-readable indexes',
    '',
    bullet('/sitemap.xml', 'Every indexable URL on the site, with a real last-modified date where '
      + 'one exists. Rebuilt daily.'),
    bullet('/sitemap-insiders.xml', 'The per-security insider filing-history pages only, as a '
      + 'separate file.'),
    bullet('/robots.txt', 'Crawl directives. Everything not disallowed there is allowed, including '
      + 'for AI crawlers.'),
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
  return `${[preamble(), roomSection(), indexSection(), citationSection()].join('\n\n')}\n`;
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



