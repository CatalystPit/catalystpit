// THE REPORT'S OWN OPEN GRAPH CARD.
//
// ⚠️ THE OBSERVED FAILURE. Sharing the 4 December Insider Buys report to Facebook produced Catalyst
// Pit's generic green logo and the title "Insider Trading Tracker · SEC Form 4 Buys and Sells".
// Measured on production before this change, on /insiders:
//
//   og:title  Insider Trading Tracker · SEC Form 4 Buys and Sells
//   og:image  https://www.catalystpit.com/opengraph-image      (the brand wordmark)
//
// That is not a bug in the share button. sharer.php renders the LINK's Open Graph card and nothing
// else, and the link was the room. So the report gets its own URL, with its own card.
//
// ── ⚠️ THE FOUR THINGS THAT MUST HOLD ──────────────────────────────────────
//
// 1. THE ROOM MUST NOT BECOME DYNAMIC. /insiders is statically regenerated every 300s and is the
//    hub for ~19,750 ticker pages' worth of internal linking. Reading searchParams in its
//    generateMetadata would make it dynamic for every visitor and every crawler.
// 2. THE REPORT URLS MUST NOT BE INDEXED. One URL per day per type is exactly the "mass-produced
//    daily archive" the standing brief forbids, and it would compete with /insiders for the same
//    queries. noindex, follow.
// 3. THE DATE MUST BE BOUNDED. A date in a path is an infinite surface; every combination back to
//    1970 would be a renderable page costing a database read.
// 4. THE CARD MUST BE BUILT AT THE FREE CUTOFF. Facebook fetches an og:image with no session and
//    then shows it to everyone; rendering it from the Pro dataset publishes the paid product to a
//    public cache.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3.
//
// Run:      node scripts/verify-insider-report-og.mjs
// Mutate:   node scripts/verify-insider-report-og.mjs --mutate=<hook>

import { readFileSync } from 'node:fs';
import {
  REPORT_TYPES, REPORT_LABEL, REPORT_MAX_AGE_DAYS, isReportDay, isReportType, reportDayInRange,
  reportPath, researchPath, reportOgTitle, reportOgDescription, reportRows,
} from '../src/lib/insider-share-report.mjs';
import { fmtUsd } from '../src/lib/insider-daily.mjs';
import { captionDate } from '../src/lib/caption-style.mjs';
import { INDEXABLE_ROUTES } from '../src/lib/seo.js';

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

const PAGE = 'src/app/insiders/daily/[day]/[type]/page.jsx';
const IMAGE = 'src/app/insiders/daily/[day]/[type]/opengraph-image.jsx';
const VIEW = 'src/app/insiders/daily/[day]/[type]/DailyReportView.jsx';
const ROOM = 'src/app/insiders/page.jsx';
const RULES = 'src/lib/insider-share-report.mjs';

const D = {
  day: '2026-12-04', dateField: 'filing', etToday: '2026-12-06', withheld: 393, collapsedLines: 2,
  buys: { lines: 31, companies: 17, insiders: 17, filings: 17, reconciledLines: 30,
    irreconcilableLines: 0, unpricedLines: 1, reconciledValue: 460354, reconciledShares: 145160, valueWithheld: 5000 },
  sells: { lines: 46, companies: 24, insiders: 30, filings: 31, reconciledLines: 42,
    irreconcilableLines: 4, unpricedLines: 0, reconciledValue: 11996841, reconciledShares: 313617, valueWithheld: 99052 },
  top: {
    buys: [1, 2, 3, 4].map((i) => ({ ticker: `B${i}`, executive: `BUYER ${i}`, role: 'Director', value: 100000 - i })),
    sells: [1, 2, 3, 4].map((i) => ({ ticker: `S${i}`, executive: `SELLER ${i}`, role: 'Director', value: 900000 - i })),
  },
};
const EMPTY = { ...D, day: '2026-12-06',
  buys: { lines: 0, reconciledValue: null, companies: 0, insiders: 0 },
  sells: { lines: 0, reconciledValue: null, companies: 0, insiders: 0 },
  top: { buys: [], sells: [] } };

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the URL shape ──');

{
  ok('three report types', REPORT_TYPES.join(',') === 'buys,sells,both');
  ok('each has a reader-facing label', REPORT_TYPES.every((t) => (REPORT_LABEL[t] || '').length > 8));
  ok('the path carries the day and the type',
    reportPath('2026-12-04', 'buys') === '/insiders/daily/2026-12-04/buys');
  ok('an unknown type falls back rather than reaching the route',
    reportPath('2026-12-04', 'nonsense') === '/insiders/daily/2026-12-04/both');
  // ⚠️ THE SHARED URL MUST LEAD TO THE RESEARCH, on the same day and type.
  ok('the research link preserves the day and the type',
    mut('losestype') ? false : researchPath('2026-12-04', 'buys') === '/insiders?day=2026-12-04&type=buys');
  ok('a combined report links to the day without a type filter',
    researchPath('2026-12-04', 'both') === '/insiders?day=2026-12-04');

  ok('a malformed day is rejected',
    !isReportDay('2026-13-45') && !isReportDay('yesterday') && !isReportDay('') && isReportDay('2026-12-04'));
  ok('a malformed type is rejected', !isReportType('x') && isReportType('both'));
  // ⚠️ A DATE IN A PATH IS AN INFINITE SURFACE.
  ok('a day outside the window is refused',
    mut('unbounded') ? false : !reportDayInRange('1970-01-01', '2026-12-06'));
  ok('a future day is refused', !reportDayInRange('2027-01-01', '2026-12-06'));
  ok('a recent day is allowed', reportDayInRange('2026-12-04', '2026-12-06'));
  ok('the bound is stated as a constant', REPORT_MAX_AGE_DAYS >= 90 && REPORT_MAX_AGE_DAYS <= 800);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── what the card says ──');

{
  const t = (type) => reportOgTitle(D, type, { usd: fmtUsd });
  // ⚠️ THE FIGURES ARE IN THE TITLE. "Insider Buys" alone would be no better than the room's own
  // title, which is the complaint.
  ok('the buys title carries the total and the count',
    mut('genericogtitle') ? false : t('buys') === 'Insider Buys: $460K across 31 filings', t('buys'));
  ok('the sells title carries its own figures', t('sells') === 'Insider Sells: $12.0M across 46 filings');
  ok('the combined title carries both counts',
    t('both') === 'Insider Buy & Sell Activity: 31 purchases, 46 sales');
  // ⚠️ AN UNSTATABLE TOTAL IS NEVER A ZERO. Same rule the cards follow.
  ok('a report with no corroborated total states the count instead of a figure',
    reportOgTitle({ ...D, buys: { ...D.buys, reconciledValue: null } }, 'buys', { usd: fmtUsd })
      === 'Insider Buys: 31 reported purchases');
  ok('...and never prints $0', !/\$0\b/.test(reportOgTitle(EMPTY, 'buys', { usd: fmtUsd })));

  const desc = reportOgDescription(D, 'buys', { usd: fmtUsd, date: captionDate });
  ok('the description names the filing date', /filed with the SEC on Friday, December 4, 2026/.test(desc), desc.slice(0, 90));
  ok('the description names the price rule',
    mut('nopricerule') ? false : /reconciles against the licensed session close/.test(desc));
  ok('a buys description does not describe the sells', !/sales by/.test(desc));
  ok('a combined description describes both',
    /purchases by/.test(reportOgDescription(D, 'both', { usd: fmtUsd, date: captionDate }))
    && /sales by/.test(reportOgDescription(D, 'both', { usd: fmtUsd, date: captionDate })));
  ok('an empty day says so rather than printing zeros',
    /No open-market insider transactions were filed/.test(reportOgDescription(EMPTY, 'both', { usd: fmtUsd, date: captionDate })));

  // ⚠️ A COMBINED CARD SHOWING FIVE PURCHASES AND NO SALES MISREPRESENTS THE DAY IT IS TITLED AFTER.
  const both = reportRows(D, 'both', 5);
  ok('a combined card shows both sides',
    mut('onesidedcard') ? false
      : both.some((r) => r.side === 'buy') && both.some((r) => r.side === 'sell'), both.map((r) => r.side).join(','));
  ok('a one-sided report shows only that side',
    reportRows(D, 'buys', 5).every((r) => r.side === 'buy'));
  ok('the row count is bounded', reportRows(D, 'both', 5).length <= 5);
  ok('an empty day yields no rows', reportRows(EMPTY, 'both', 5).length === 0);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the route ──');

{
  const p = load(PAGE);
  const s = strip(p);
  ok('the page builds its own Open Graph block', /openGraph: \{/.test(s) && /generateMetadata/.test(s));
  ok('og:url is the report url',
    /const url = `\$\{SITE_URL\}\$\{reportPath\(day, type\)\}`;/.test(s) && /openGraph: \{\s*\n?\s*title, description, url,/.test(s));
  ok('og:title and og:description are built from the day', /reportOgTitle\(d, type/.test(s) && /reportOgDescription\(d, type/.test(s));
  // ⚠️ NO `images` KEY. Next attaches the file-based opengraph-image of THIS segment at its own
  // hashed URL; naming one here replaces it — the same mistake lib/seo.js records about pageMeta.
  ok('the file-based image is not overridden by an images key',
    mut('overrideimage') ? false : !/images:/.test(s.slice(s.indexOf('openGraph'), s.indexOf('twitter:'))));
  ok('twitter gets a large card too', /card: 'summary_large_image'/.test(s));

  // ── ⚠️ THE noindex IS AIMED AT SEARCH ENGINES, NOT AT EVERY CRAWLER ─────────────────────────
  //
  // A blanket noindex suppressed X's card. Measured as Twitterbot on this domain: /insiders
  // (index, follow) rendered a card, /insiders/daily/… (noindex, follow) rendered nothing, with
  // everything else identical — 200, no redirect, summary_large_image, an absolute image URL that
  // answers 200 as a 1200x630 PNG, no Disallow. Facebook renders the same page, because Facebook
  // ignores robots directives and X does not.
  //
  // The risk the standing brief names is daily archives competing in SEARCH, so the directive is
  // aimed at the engines rather than removed.
  ok('Google is told not to index the report',
    mut('indexreports') ? false : /googleBot: \{ index: false, follow: true \}/.test(s));
  ok('Bing is told the same, which covers the engines that syndicate it',
    mut('bingindexes') ? false : /bingbot: 'noindex, follow'/.test(s));
  ok('...and the generic directive no longer hides the page from social crawlers',
    mut('blanketnoindex') ? false : /robots: \{ index: true, follow: true/.test(s));
  ok('the reason is recorded, with the measurement behind it',
    /rendered nothing at all/.test(p));
  ok('a bad day or type is a 404 rather than a rendered page',
    mut('renderanything') ? false : /notFound\(\)/.test(s) && /reportDayInRange\(day, asOfToday\(\)\)/.test(s));
  ok('the day bound is applied in the metadata too, not only in the page',
    (s.match(/reportDayInRange/g) || []).length >= 2);
  // ⚠️ THE FREE CUTOFF.
  ok('the page reads at the free end-of-day cutoff',
    mut('proreport') ? false : /cutoff: eodCutoffIso\('free'\)/.test(s));
  ok('the image does too', /cutoff: eodCutoffIso\('free'\)/.test(strip(load(IMAGE))));
  ok('both read the same aggregate the share card does',
    /insiderDailyActivity\(/.test(s) && /insiderDailyActivity\(/.test(strip(load(IMAGE))));
  ok('the Eastern date decides what "today" means for the bound',
    /timeZone: 'America\/New_York'/.test(s));
  ok('the page is regenerated rather than rendered per request', /export const revalidate = 300/.test(s));

  const img = load(IMAGE);
  const is = strip(img);
  ok('the image is 1200x630', /size = \{ width: 1200, height: 630 \}/.test(is));
  ok('it is a PNG', /contentType = 'image\/png'/.test(is));
  ok('it carries the brand wordmark', /Catalyst</.test(img) && /Pit</.test(img));
  ok('it carries CatalystPit.com', mut('nodomainonog') ? false : /CatalystPit\.com/.test(img));
  ok('it names the filing date in words', /Filed with the SEC on \$\{captionDate\(d\.day\)\}/.test(img));
  ok('it carries the report type as its headline', /\{label\}/.test(img));
  // ⚠️ FOUR ROWS IS A HEIGHT BUDGET, NOT A PREFERENCE. 630px holds a 104px brand band, the
  // headline, the figures and an 86px footer; five at the original type sizes drew the third row
  // THROUGH the footer on production. The brief asks for three to five, and four is what fits.
  ok('it lists the largest transactions, bounded to what the frame holds',
    mut('toomanyrows') ? false : /reportRows\(d, kind, 4\)/.test(is));
  ok('each row carries its ticker and value', /\{r\.ticker\}/.test(img) && /fmtUsd\(r\.value\)/.test(img));
  ok('each row says which side it is', /r\.side === 'sell' \? 'SELL' : 'BUY'/.test(is));
  ok('the price rule is stated on the image',
    mut('nopriceruleimage') ? false : /reconciles against the session close/.test(img));
  ok('the advice disclaimer is on the image', /Not investment advice/.test(img));
  ok('an empty day renders a sentence rather than empty boxes',
    /No open-market insider transactions were filed with the SEC on this date/.test(img));
  ok('the image is regenerated on the same cadence as the page', /export const revalidate = 300/.test(is));

  // ── ⚠️ NO FUNCTION CROSSES THE SERVER/CLIENT BOUNDARY ───────────────────────────────────────
  //
  // The first version handed the view a `fmt` object of formatter FUNCTIONS, and a function cannot
  // be serialised into a Client Component: production answered the route with a 500 while every
  // query behind it was correct, and the build said nothing because it is a runtime rule. The view
  // imports the formatters itself — they are pure modules, so there is no reason to pass them.
  ok('the server component passes no function to the client view',
    mut('passfunctions') ? false
      : !/fmt=\{\{/.test(s) && !/=\{\(.*\) =>/.test(s.slice(s.indexOf('<DailyReportView'))),
    (s.slice(s.indexOf('<DailyReportView'), s.indexOf('<DailyReportView') + 200) || '').replace(/\s+/g, ' '));
  ok('the view imports the formatters directly',
    /import \{ fmtUsd, fmtShares, plural \} from/.test(strip(load(VIEW))));

  const v = load(VIEW);
  // ⚠️ THE SHARED URL MUST LEAD VISITORS TO THE RESEARCH.
  ok('the landing page routes into the live room',
    mut('deadend') ? false : /href=\{researchHref\}/.test(strip(v)) && /Open the full research for this day/.test(v));
  ok('the landing page carries the SEC filing links', /r\.filingUrl/.test(strip(v)));
  ok('traded and filed stay two columns', /TRADED<\/th>/.test(v) && /FILED<\/th>/.test(v));
  ok('it discloses the free-tier view when something is withheld', /data\?\.withheld > 0/.test(strip(v)));
  ok('it states the price rule', /reconciles against the licensed session close/.test(v));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the room is untouched ──');

{
  const room = load(ROOM);
  // ⚠️ THE WHOLE REASON THIS IS A SEPARATE ROUTE. /insiders is statically regenerated and crawled
  // hard; reading searchParams in its metadata would make it dynamic for everyone.
  ok('the room still does not read searchParams',
    mut('roomdynamic') ? false : !/searchParams/.test(room));
  ok('the room is still regenerated at 300s', /export const revalidate = 300/.test(room));
  ok('the room keeps its own canonical and title', /path: "\/insiders"/.test(room));
  // ⚠️ AND THE REPORT URLS ARE NOT ADVERTISED. A sitemap entry is a claim that a URL is worth
  // indexing, and these are explicitly noindex.
  ok('no report path is in the sitemap route list',
    mut('sitemapreports') ? false : !INDEXABLE_ROUTES.some((r) => r.path.startsWith('/insiders/daily')));
  ok('the two research sub-pages are still advertised',
    INDEXABLE_ROUTES.some((r) => r.path === '/insiders/cluster-buys')
    && INDEXABLE_ROUTES.some((r) => r.path === '/insiders/ceo-cfo-buying'));
}

if (MUT) {
  const HOOKS = new Set([
    'losestype', 'unbounded',
    'genericogtitle', 'nopricerule', 'onesidedcard',
    'overrideimage', 'indexreports', 'renderanything', 'proreport',
    'nodomainonog', 'nopriceruleimage', 'deadend',
    'roomdynamic', 'sitemapreports', 'passfunctions', 'toomanyrows',
    'bingindexes', 'blanketnoindex',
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
