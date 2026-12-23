// THE TICKER PAGE'S SERVER-RENDERED PAYLOAD.
//
//   node --env-file=.env.local scripts/verify-ticker-ssr.mjs            # bundle + metadata behaviour
//   BASE=http://localhost:3123 node --env-file=.env.local scripts/verify-ticker-ssr.mjs
//   BASE=https://www.catalystpit.com node scripts/verify-ticker-ssr.mjs --live-only
//
// ⚠️ WHAT WAS WRONG. The body of /ticker/[symbol] was client-rendered end to end: the first HTML
// carried a grey skeleton and every fact about the company arrived from /api/ticker after hydration.
// A crawler that runs no JavaScript received a nav, a footer and two rectangles, for ~20,500
// advertised URLs.
//
// So the assertions that matter are about the RAW RESPONSE — fetched, not rendered — and about the
// STRINGS the metadata says. Both are checked against real symbols chosen for the situations that
// differ: a clean large cap, the two tickers whose names used to be SIC descriptions, a share class
// with a dot, a small cap, a recent listing, a symbol we know ONLY through its filings, and a symbol
// we know nothing about.
import { getTickerBundle } from '../src/lib/ticker-seo.mjs';
import { tickerTitle, tickerTitleMeta, tickerDescription, tickerStructuredData, identityLabel, companyLabel } from '../src/lib/ticker-seo-meta.mjs';
import { shortCompanyName } from '../src/lib/company-name.mjs';
import { buildPublicView } from '../src/lib/ticker-seo-view.mjs';
import { canonicalSiteUrl } from '../src/lib/seo.js';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
// Source assertions read comment-stripped code: a sentence explaining an absence must not be
// able to satisfy a check for the thing it says is absent.
const noComments = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const ok = (n, c, d = '') => { if (c) { pass++; } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
const BASE = process.env.BASE || '';
const LIVE_ONLY = process.argv.includes('--live-only');

// AAPL/MSFT/NVDA: clean. XOM/ZTS: the two the SIC fallback used to rename. BRK.B: the dotted share
// class our resolver actually holds. AACG: small cap. NWCL: recent listing. LBTY: filings-only —
// 114 Form 4s, no screener_stocks row at all. ZZZZZZ: not a security.
const CASES = ['AAPL', 'MSFT', 'NVDA', 'XOM', 'ZTS', 'SIRI', 'BRK.B', 'AACG', 'NWCL', 'LBTY'];
const UNKNOWN = 'ZZZZZZ';

const bundles = new Map();
if (!LIVE_ONLY) {
  for (const s of [...CASES, UNKNOWN]) bundles.set(s, (await getTickerBundle(s))?.public || null);
}

if (!LIVE_ONLY) {
  L('every representative symbol resolves an identity we can render');
  for (const s of CASES) {
    const v = bundles.get(s);
    ok(`${s} has a company name`, !!v?.identity?.companyName, JSON.stringify(v?.identity ?? null));
  }
  ok(`${UNKNOWN} resolves no identity at all`, !bundles.get(UNKNOWN)?.identity);

  L('⚠️ a symbol known only through its filings still has a name');
  {
    // The regression this pins: identity came only from screener_stocks, which has no row for LBTY.
    // 2,816 sitemap-shaped symbols were in that position — advertised, crawled, and unable to say
    // who they were while security_identity held the name from their own Form 4.
    const v = bundles.get('LBTY');
    ok('LBTY is named from the security master', v?.identity?.companyName === 'Liberty Global Ltd.', String(v?.identity?.companyName));
    ok('...with no screener listing facts invented to go with it',
      v.identity.exchange === null && v.identity.sector === null && v.identity.marketCap === null,
      JSON.stringify(v.identity));
    ok('...and the master alone never fabricates a symbol', v.identity.symbol === 'LBTY');
  }

  L('⚠️ an SIC description can never become the company name');
  {
    // The live corpus is clean, so a clean corpus cannot be the test. These are synthetic rows in
    // exactly the shape the bug produced — the name character-identical to another descriptive column
    // on its own row — fed through the real view model, from BOTH possible sources.
    const contaminated = (over) => buildPublicView('TEST', {
      identity: { ticker: 'TEST', company: 'PHARMACEUTICAL PREPARATIONS', exchange: 'NYSE',
        sector: 'Healthcare', industry: 'PHARMACEUTICAL PREPARATIONS', country: 'USA',
        asset_type: 'Stock', market_cap: 1e9 },
      ...over,
    });
    ok('a screener name equal to its own industry is refused',
      contaminated({}).identity.companyName === null);
    ok('⚠️ ...and so is a MASTER name equal to it, which is the new source',
      contaminated({ master: { name: 'PHARMACEUTICAL PREPARATIONS', source: 'provider' } }).identity.companyName === null,
      'the new master path bypassed the contamination gate');
    ok('...while the rest of the identity survives',
      contaminated({}).identity.sector === 'Healthcare' && contaminated({}).identity.exchange === 'NYSE');
    const clean = contaminated({ master: { name: 'Zoetis Inc.', source: 'form4' } });
    ok('a real master name is used even when the screener copy is contaminated',
      clean.identity.companyName === 'Zoetis Inc.');
    // Sector, country and asset type are the other columns the same bug wrote.
    for (const [col, val] of [['sector', 'Healthcare'], ['country', 'USA'], ['asset_type', 'Stock']]) {
      const v = buildPublicView('TEST', { identity: { ticker: 'TEST', company: val, [col]: val } });
      ok(`a name equal to its own ${col} is refused`, v.identity.companyName === null, String(v.identity.companyName));
    }
  }

  L('metadata speaks from the same object the page renders');
  for (const s of CASES) {
    const v = bundles.get(s);
    const name = v.identity.companyName;
    const title = tickerTitle(v);
    const desc = tickerDescription(v);
    /**
     * ⚠️ THE NAME IN A STRING IS THE DISPLAY NAME, NOT THE STORED ONE. The stored string is an
     * EDGAR registrant record — "BANK OF AMERICA CORP /DE/", "MICROSOFT CORP" — and these three
     * renderings now show the label company-name.mjs derives from it. The agreement being
     * asserted is unchanged; what agreement MEANS is one display name, not one raw column.
     */
    const shown = companyLabel(v);
    const short = shortCompanyName(shown);
    ok(`${s} title carries the company name and the symbol`,
      (title.includes(shown) || title.includes(short)) && title.includes(s), title);
    ok(`${s} description carries the same name`, desc.includes(shown), desc);
    ok(`${s} description fits a search result`, desc.length <= 158, `${desc.length} chars`);
    // ⚠️ THE AGREEMENT IS THE POINT. One object, three renderings; they cannot name two companies.
    // The title may drop the legal form to make room for a category, so the shared prefix is the
    // short name — which is the strongest statement that still holds of both.
    ok(`${s} title and description agree on identity`,
      title.startsWith(short) && desc.startsWith(short) && desc.includes(s),
      `${title} | ${desc}`);
    ok(`${s} publishes no EDGAR registrant artifact`,
      !/\/\s*(?:NEW|[A-Z]{2})\s*\/?\s*\(/.test(title) && !/\/\s*(?:NEW|[A-Z]{2})\s*\/?\s*\(/.test(desc),
      `${title} | ${desc}`);
    ok(`${s} is not shouting`, !/[A-Z]{5,}\s+[A-Z]{3,}/.test(`${title} ${desc}`.replace(/\(.*?\)/g, '')),
      `${title} | ${desc}`);
    ok(`${s} names the venue in the filing's own form, and no SIC sector`,
      !/ on [A-Z]+ · /.test(desc), desc);
  }

  L('⚠️ the description promises only datasets we actually hold');
  {
    const bare = buildPublicView('TEST', { identity: { ticker: 'TEST', company: 'Test Co', exchange: 'NYSE' } });
    const d = tickerDescription(bare);
    ok('a page with no rows advertises no datasets',
      !/insider|congress|institutional|filings|news/i.test(d), d);
    // ⚠️ THE VENUE LIVES IN THE IDENTITY NOW — "(NYSE: TEST)", the form a filing uses — and the
    // SIC sector is gone from the snippet entirely. It put MercadoLibre and Alibaba in
    // "Industrials" on production, in the first clause a searcher read.
    ok('...and still states who it is', d.includes('Test Co (NYSE: TEST)'), d);
    const insOnly = buildPublicView('TEST', {
      identity: { ticker: 'TEST', company: 'Test Co', exchange: 'NYSE' },
      insiderRecent: [{ executive: 'A', action: 'BUY', filing_date: '2026-01-01' }],
    });
    ok('a page with only insider rows names only insider trades',
      /insider trades\.$/.test(tickerDescription(insOnly)), tickerDescription(insOnly));
    ok('nothing at all yields NO description rather than a bare symbol',
      tickerDescription(buildPublicView('TEST', {})) === null,
      String(tickerDescription(buildPublicView('TEST', {}))));
  }

  L('⚠️ no claim about the security, in any string');
  {
    // Wording a financial page must never generate on its own authority.
    const BANNED = /\b(buy|sell|hold|best|top|undervalued|overvalued|outperform|underperform|forecast|prediction|predicted|target price|should you|worth buying|strong|bullish|bearish|rating|recommend)\b/i;
    for (const s of CASES) {
      const v = bundles.get(s);
      const both = `${tickerTitle(v)} ${tickerDescription(v)}`;
      // "Insider & Congress Trades" contains "Trades", not a verb about what a reader should do.
      ok(`${s} strings make no recommendation or performance claim`,
        !BANNED.test(both.replace(/insider trades|congressional trades|Congress Trades/gi, '')), both);
    }
  }

  L('structured data states facts, or is absent');
  {
    const URL_ = 'https://www.catalystpit.com/ticker/AAPL';
    const ld = tickerStructuredData(bundles.get('AAPL'), URL_);
    ok('a named common stock gets a Corporation', ld?.['@type'] === 'Corporation');
    ok('...carrying only name, tickerSymbol and url',
      JSON.stringify(Object.keys(ld).sort()) === JSON.stringify(['@context', '@type', 'name', 'tickerSymbol', 'url']),
      Object.keys(ld).join(','));
    // ⚠️ NOTHING FABRICATED. Every one of these properties exists in the vocabulary and every one
    // would be invented here.
    const flat = JSON.stringify(ld);
    for (const prop of ['aggregateRating', 'ratingValue', 'offers', 'price', 'review', 'priceRange', 'tickerPrice'])
      ok(`no ${prop} in the structured data`, !flat.includes(prop));
    const etf = buildPublicView('TEST', { identity: { ticker: 'TEST', company: 'Some ETF', asset_type: 'ETS' } });
    ok('⚠️ an ETF is NOT declared a Corporation', tickerStructuredData(etf, URL_) === null);
    const unnamed = buildPublicView('TEST', { identity: { ticker: 'TEST', asset_type: 'Stock' } });
    ok('a security we cannot name gets no structured data', tickerStructuredData(unnamed, URL_) === null);
    ok('an unknown symbol gets none', tickerStructuredData(bundles.get(UNKNOWN), URL_) === null);
  }

  L('⚠️ no market-data provider is reachable from the SSR identity path');
  {
    // Against SOURCE, transitively: a fetch anywhere in this graph would put a vendor on the critical
    // path of the HTML response, so a provider outage would become a site outage and a crawl of
    // 20,500 URLs would become a metered bill.
    const files = ['../src/lib/ticker-seo.mjs', '../src/lib/ticker-seo-view.mjs',
      '../src/lib/ticker-seo-meta.mjs', '../src/lib/ticker-seo.server.mjs'];
    for (const f of files) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8')
        .split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*|--)/.test(l)).join('\n');
      ok(`${f.split('/').pop()} performs no fetch`, !/\bfetch\s*\(/.test(src));
      ok(`${f.split('/').pop()} names no market-data vendor`,
        !/finnhub|polygon|tiingo|alphavantage|iexcloud|fmp/i.test(src));
    }
    // And the route imports the bundle, not the vendor-backed API handler.
    const page = readFileSync(new URL('../src/app/ticker/[symbol]/page.jsx', import.meta.url), 'utf8');
    ok('⚠️ the route reads the bundle through the server-only guard',
      /from '\.\.\/\.\.\/\.\.\/lib\/ticker-seo\.server\.mjs'/.test(page));
    ok('the route does not call /api/ticker on the server', !/api\/ticker/.test(page));
  }

  L('⚠️ only the public half crosses to the client');
  {
    const page = readFileSync(new URL('../src/app/ticker/[symbol]/page.jsx', import.meta.url), 'utf8');
    ok('the page passes bundle.public, never the bundle', /ssr=\{view\}/.test(page) && /bundle\?\.public/.test(page));
    /**
     * ⚠️ TIGHTENED, NOT RELAXED. This asserted that the word "eligibility" does not appear in the
     * route at all, which was a fine proxy while nothing read it. generateMetadata now does — the
     * indexability rule needs it — and metadata is computed on the server and emitted as a <meta>
     * directive, which is not the boundary this guard is about.
     *
     * The boundary is the COMPONENT TREE: anything handed to a client component is serialized into
     * the RSC payload and crawled, and `.eligibility` describes our own coverage. So the check is
     * now on the JSX — the only place a prop can be passed — plus the explicit shape of the one
     * prop that carries bundle data.
     */
    const jsx = page.slice(page.lastIndexOf('return ('));
    ok('⚠️ eligibility is never handed to a component',
      !/eligibility/.test(jsx), jsx.match(/.{0,60}eligibility.{0,40}/)?.[0]);
    ok('⚠️ the only bundle prop is the public view', /ssr=\{view\}/.test(jsx) && !/ssr=\{bundle/.test(jsx));
    ok('⚠️ eligibility is read only where metadata is built',
      page.indexOf('eligibility') > page.indexOf('export async function generateMetadata')
      && page.indexOf('eligibility') < page.indexOf('export default async function Page'));
  }

  L('⚠️ hydration cannot replace our identity with the vendor\'s');
  {
    // /api/ticker's resolveValidity falls back to the bare SYMBOL as the "name" whenever the provider
    // has no profile for a ticker. Without this merge, LBTY's page would server-render
    // "Liberty Global Ltd." and then hydrate to "LBTY".
    const tp = readFileSync(new URL('../src/app/ticker/[symbol]/TickerPage.jsx', import.meta.url), 'utf8');
    ok('the rendered name prefers the server identity',
      /name: displayCompanyName\(ssr\.identity\.companyName\) \|\| data\.name/.test(tp),
      'the vendor name would win and could be the bare symbol');
    // The heading, the title and the JSON-LD all read the same display name, so a reader who
    // clicks "Bank of America Corp." does not land on "BANK OF AMERICA CORP /DE/".
    ok('...and shows it as a label rather than an EDGAR record',
      /const companyName = displayCompanyName\(id\.companyName\);/.test(tp)
      && !/>\{id\.companyName\}</.test(tp));
    ok('...and exchange/industry fall back to it rather than to nothing',
      /exchange: data\.exchange \|\| ssr\.identity\.exchange/.test(tp)
      && /industry: data\.industry \|\| ssr\.identity\.industry/.test(tp));
    // ⚠️ THE CONDITION, NOT ITS EXACT TEXT. This pinned `if (loading) return <TickerSeoShell …>;`
    // and went red when the guard grew two more terms — the behaviour it exists to protect was
    // never lost. An assertion that fails on correct code stops being read.
    ok('⚠️ the SSR shell is what the loading state renders, not a skeleton',
      /if \(loading[^)]*\) return <TickerSeoShell symbol=\{symbol\} ssr=\{ssr\} \/>;/.test(tp));
    ok('...and the Suspense fallback too, so the streamed shell is not blank',
      /<Suspense fallback=\{<TickerSeoShell symbol=\{symbol\} ssr=\{ssr\} \/>\}>/.test(tp));
    ok('⚠️ a symbol the vendor cannot price keeps the identity we hold',
      /ssr\?\.identity \? <TickerSeoShell symbol=\{symbol\} ssr=\{ssr\} \/> : <NotFound/.test(tp));
    ok('the shell degrades to the old skeleton when we hold no identity',
      /if \(!id\) return <LoadingShell \/>;/.test(tp));

    // ⚠️ THE HEADING MUST SURVIVE HYDRATION, AND GOOGLEBOT RUNS JAVASCRIPT. Measured in headless
    // Chrome: the server shell headed the page with an h1, the client page replaced it with a div of
    // spans, and the hydrated DOM — the version actually indexed — had NO h1 at all. Both renderers
    // emit exactly one, carrying the same symbol and name.
    const h1s = tp.match(/<h1[\s>]/g) || [];
    ok('⚠️ both the shell and the hydrated Hero head the page with an h1', h1s.length === 2, `${h1s.length} h1 element(s)`);
    // Each block is non-greedy, so it ends at its OWN closing tag rather than the next one in the file.
    const blocks = tp.match(/<h1[\s\S]*?<\/h1>/g) || [];
    ok('⚠️ ...and neither heading holds the Alert or Watchlist control',
      blocks.length === 2 && blocks.every((b) => !/AlertToggle|WatchlistStar/.test(b)),
      'the buttons were inside the heading text a crawler reads');
    ok('...and both name the symbol', blocks.every((b) => /\{symbol\}|\{data\.symbol\}/.test(b)));
  }

  L('⚠️ the canonical host is enforced, not merely defaulted');
  {
    // Production ran with NEXT_PUBLIC_SITE_URL=https://catalystpit.com while the apex 307s to www, so
    // every canonical, the sitemap, robots Host and every Open Graph url nominated a redirect. The
    // default here was ALREADY www and its comment already said why; a default is not a guarantee.
    ok('⚠️ the apex is rewritten to www', canonicalSiteUrl('https://catalystpit.com') === 'https://www.catalystpit.com');
    ok('⚠️ ...however it is spelled', canonicalSiteUrl('http://catalystpit.com/') === 'https://www.catalystpit.com'
      && canonicalSiteUrl('https://catalystpit.com/some/path') === 'https://www.catalystpit.com');
    ok('http on the canonical host is upgraded', canonicalSiteUrl('http://www.catalystpit.com') === 'https://www.catalystpit.com');
    ok('an unset or unusable value falls back to www',
      canonicalSiteUrl(undefined) === 'https://www.catalystpit.com' && canonicalSiteUrl('not a url') === 'https://www.catalystpit.com');
    // ⚠️ AND IT IS NOT A BLANKET "ADD www" RULE. A preview must keep its own identity, or every
    // preview deploy would claim to be the canonical site.
    ok('⚠️ localhost is left alone', canonicalSiteUrl('http://localhost:3000') === 'http://localhost:3000');
    ok('⚠️ a preview host is left alone', canonicalSiteUrl('https://cp-git-x.vercel.app') === 'https://cp-git-x.vercel.app');
  }

  L('⚠️ a 13F ticker string is not evidence that a page has content');
  {
    // fund_holdings.ticker is filer-supplied and carries mutual-fund classes, foreign ordinaries,
    // warrants, rights, units and currency pairs. Removing the raw table while keeping its AGGREGATE
    // was the inconsistency this pins: verified on the deployed site, /ticker/ABIOEUR and
    // /ticker/BYNDEUR were indexable, named nothing, and existed only as a rollup row.
    const res = readFileSync(new URL('../src/lib/ticker-resolve.server.mjs', import.meta.url), 'utf8');
    const code = res.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    ok('⚠️ fund_holdings is not probed', !/fund_holdings/.test(code));
    /**
     * ⚠️ THIS ASSERTION WAS "the rollup is not probed AT ALL", AND IT IS NOW STRICTER RATHER THAN
     * LOOSER. The property it protects is unchanged: a filer-supplied ticker STRING must never be
     * the reason a page is advertised. What changed is that the rollup is now probed for the
     * indexability rule, so a blanket absence check would have had to be deleted — and deleting it
     * would leave nothing watching the thing that actually matters.
     *
     * So it asserts the two guards that make the probe safe instead, and each is independently
     * sufficient to have excluded ABIOEUR and BYNDEUR:
     *
     *   the NAME JOIN — those two named nothing, which is the gate they failed; and
     *   the FILER FLOOR — twenty independent filers agreeing a symbol is real, not one line item.
     *
     * Measured: 7,359 named symbols hold a rollup row and none of the four first-party datasets,
     * and they are preferred shares, SPAC units and ADRs — several with a single filer.
     */
    const instProbe = /ticker_institutional_ownership([\s\S]{0,160})/.exec(code);
    ok('⚠️ the rollup is probed only with a corroborating filer floor',
      !instProbe || /filer_count >= \$\{MIN_CORROBORATING_FILERS\}/.test(instProbe[1]),
      instProbe?.[1]?.slice(0, 100));
    ok('⚠️ ...and never with a bare filer_count > 0',
      !/ticker_institutional_ownership[\s\S]{0,160}filer_count > 0/.test(code));
    ok('⚠️ ...and the floor is corroboration, not a tuning knob set here',
      !/MIN_CORROBORATING_FILERS\s*=/.test(code), 'the constant is redefined in this file');
    ok('⚠️ ...and only ever intersected with a named symbol',
      !instProbe || /security_identity WHERE name IS NOT NULL/.test(code));
    // The sources that DO count, each because the page prints something from it.
    for (const t of ['security_identity', 'screener_stocks', 'insider_trades', 'eightk_filings',
      'congress_trades', 'ticker_daily_candles'])
      ok(`${t} counts as content`, new RegExp(t).test(code));
    // The probe and the sitemap must read the SAME sources, or robots and the file disagree.
    const probeBlock = (/const probe = unstable_cache\([\s\S]*?\n\);/.exec(code) || [''])[0];
    // Scoped to knownSymbols' OWN body: tickerLastModified declares a `sources` array too, and
    // matching the first one compared the universe against the lastmod queries.
    const known = code.slice(code.indexOf('export async function knownSymbols'));
    const bulkBlock = (/const sources = \[[\s\S]*?\];/.exec(known) || [''])[0];
    const tables = (b) => [...new Set([...b.matchAll(/FROM (\w+)/g)].map((m) => m[1]))].sort().join(',');
    ok('⚠️ the per-symbol probe and the sitemap read the same tables',
      tables(probeBlock) === tables(bulkBlock), `${tables(probeBlock)} vs ${tables(bulkBlock)}`);
    // The page still RENDERS the institutional aggregate — it is supporting content, not a claim.
    const tp = readFileSync(new URL('../src/app/ticker/[symbol]/TickerPage.jsx', import.meta.url), 'utf8');
    ok('⚠️ ...while the page still renders the aggregate as supporting content',
      /INSTITUTIONAL OWNERSHIP/.test(tp));
  }

  L('⚠️ the title names only the categories this page has');
  {
    // Every ticker used to be titled "· Stock Price, News, Insider & Congress Trades" whether or not
    // it held one insider filing or one headline.
    const view = (over) => buildPublicView('TEST', { identity: { ticker: 'TEST', company: 'Test Co' }, ...over });
    const bare = tickerTitle(view({}));
    ok('a page with nothing enumerates nothing', bare === 'Test Co (TEST) · Overview', bare);
    const insOnly = tickerTitle(view({ insiderRecent: [{ executive: 'A', filing_date: '2026-01-01' }] }));
    ok('⚠️ a page with only insider rows says only Insider Trades',
      insOnly === 'Test Co (TEST) Research & Insider Trades', insOnly);
    ok('⚠️ ...and does NOT claim congress, news or filings',
      !/Congress|News|SEC Filings/.test(insOnly), insOnly);
    const withMkt = tickerTitle(view({ candle: { date: '2026-01-02', close: 5 } }));
    ok('Stock Price appears only where we hold price history',
      withMkt === 'Test Co (TEST) Price' && !/Price/.test(bare), withMkt);
    /**
     * ⚠️ AND ONLY WHERE WE HOLD NOTHING ELSE. MEASURED against Search Console through 2026-12-07:
     * CMG, MELI, CATO, BABA and BH-A drew 4,530 impressions and ZERO clicks between them, at
     * average positions 8.75, 6.86, 5.29, 7.99 and 2.98. Every one of their titles ended
     * "· Stock Price", because price was unshifted to the front of the category list and the
     * length budget is spent left to right.
     *
     * The SERPs were read the same day: "CMG stock" returns Google's own finance panel and then
     * twenty price quotes — Yahoo, TradingView, Robinhood, Seeking Alpha, CNN, Morningstar,
     * stockanalysis.com, Barchart, Stockopedia. A result at 8.75 promising the same thing as the
     * panel at position zero has no reason to be clicked.
     */
    const priceAndInsiders = tickerTitle(view({
      candle: { date: '2026-01-02', close: 5 }, insiderRecent: [{ executive: 'A' }],
    }));
    ok('⚠️ a page with research does NOT lead with the price the SERP already answers',
      !/Stock Price/.test(priceAndInsiders) && /Insider Trades/.test(priceAndInsiders), priceAndInsiders);
    // The real cohort, with the real names: the whole point is that the category now fits.
    const cmg = tickerTitle(buildPublicView('CMG', {
      identity: { ticker: 'CMG', company: 'CHIPOTLE MEXICAN GRILL INC', exchange: 'NYSE' },
      candle: { date: '2026-01-02', close: 5 }, insiderRecent: [{ executive: 'A' }],
    }));
    ok('⚠️ ...and the legal form is what gets dropped to make room for it',
      cmg === 'Chipotle Mexican Grill (CMG) Research & Insider Trades', cmg);
    const all = tickerTitle(view({
      insiderRecent: [{ executive: 'A' }], congress: [{ representative: 'B' }],
      institutions: { filer_count: 3 }, news: [{ headline: 'H' }], filings: [{ filing_url: 'https://www.sec.gov/x' }],
      candle: { date: '2026-01-02', close: 5 },
    }));
    /**
     * ⚠️ THE CAP IS A LENGTH NOW, NOT A COUNT, AND THIS ASSERTION IS STRICTER FOR IT.
     *
     * It used to require exactly three categories and a title under eighty characters. Measured on
     * production, eighty was already twenty past what Google renders: the cohort ran 78 to 102
     * characters including the brand suffix the layout appends, so the tail of every one of 11,811
     * titles was being discarded. tickerTitle now adds categories while the FINISHED title — brand
     * included — still fits, so the count is a property of the company's name rather than a
     * constant, and what this checks is the budget rather than a number of commas.
     */
    const withBrand = `${all} · CatalystPit`;
    ok('⚠️ a full title fits what a search result renders, brand suffix included',
      withBrand.length <= 62, `${withBrand.length}: ${withBrand}`);
    ok('...and still enumerates at least one category when there is room',
      /Research & Insider Trades/.test(all), all);
    ok('...never more than three', (all.match(/ & /g) || []).length <= 3, all);
    ok('...and the identity is first', all.startsWith('Test Co (TEST) '), all);
    // A name that leaves no room keeps the name and drops the list, rather than a fragment of it.
    const longName = tickerTitle(buildPublicView('TEST', {
      identity: { ticker: 'TEST', company: 'A Company With A Genuinely Very Long Registered Name Incorporated' },
      candle: { date: '2026-01-02', close: 5 },
      insiderRecent: [{ executive: 'A' }],
    }));
    ok('⚠️ a name longer than the budget carries no category list at all',
      !longName.includes('·'), longName);
    ok('...and is still the identity, not a truncation',
      longName === 'A Company With A Genuinely Very Long Registered Name Incorporated (TEST)', longName);
  }

  L('⚠️ 4,665 titles named nothing the page held, and the brand suffix was why');
  {
    /**
     * MEASURED 2026-12-11 across the whole indexable corpus (11,997 pages) by running the real
     * tickerTitleMeta over real coverage counts: 4,665 — 38.9% — published the company name alone.
     * Cognizant (five datasets), Marsh & McLennan, Reinsurance Group of America and Kratos Defense
     * were all titled with nothing but their name, because name + " · Insider Trades" exceeded the
     * 48 characters left once " · CatalystPit" took its 14.
     *
     * The fix spends the brand instead. These assertions pin the PROPERTY — a clause is whole or
     * absent, the name always leads, and the finished title fits — not the specific strings.
     */
    const named = (company, over) => buildPublicView('TEST', {
      identity: { ticker: 'TEST', company }, ...over,
    });
    const research = { insiderRecent: [{ executive: 'A', filing_date: '2026-01-01' }] };

    // 43 characters of identity: no room for a category inside 48, ample inside 62.
    const mid = tickerTitleMeta(named('Reinsurance Group of America Inc.', research));
    ok('⚠️ a mid-length name now names the research it holds',
      /Insider Trades/.test(mid.text), mid.text);
    ok('...and the brand suffix is what paid for it', mid.absolute === true, String(mid.absolute));
    ok('...so the FINISHED title is what ships, brand included or not',
      (mid.absolute ? mid.text : `${mid.text} · CatalystPit`).length <= 62,
      `${mid.text.length}: ${mid.text}`);
    ok('...and the identity still leads', mid.text.startsWith('Reinsurance Group of America'), mid.text);

    // A name that fits WITH the brand must not drop it — the change is targeted, not sitewide.
    const shortName = tickerTitleMeta(named('Test Co', research));
    ok('⚠️ a name that already had room keeps the brand suffix',
      shortName.absolute === false && shortName.text === 'Test Co (TEST) Research & Insider Trades', shortName.text);

    // The property the previous rule protected: never a fragment of a category.
    const clauseIsWhole = (m) => {
      if (!m.text.includes(' · ') && !m.text.includes(' & ')) return true;
      const tail = m.text.includes(' & ') ? m.text.split(' & ').slice(1).join(' & ') : m.text.split(' · ').slice(1).join(' · ');
      return tail.split(', ').every((c) => ['Insider Trades', 'Congress Trades',
        'Institutional Holdings', 'SEC Filings', 'News', 'Stock Price', 'Stock Overview'].includes(c));
    };
    ok('⚠️ no category is ever truncated mid-clause', clauseIsWhole(mid) && clauseIsWhole(shortName), mid.text);

    // Irreducible: a registered name longer than the whole budget gets no clause at all, and is
    // marked absolute so the brand cannot push the NAME itself further into truncation.
    const huge = tickerTitleMeta(named('A Company With A Genuinely Very Long Registered Name Incorporated', research));
    ok('⚠️ a name longer than the budget still carries no category',
      !huge.text.includes(' · '), huge.text);
    ok('...and drops the brand so the name survives truncation whole',
      huge.absolute === true, String(huge.absolute));
    ok('...and is the name, not a truncation of it',
      huge.text === 'A Company With A Genuinely Very Long Registered Name Incorporated (TEST)', huge.text);

    // Back-compat: every caller that wanted a plain string still gets one.
    ok('tickerTitle still returns a plain string', typeof tickerTitle(named('Test Co', research)) === 'string');
    ok('...and it is the same text tickerTitleMeta carries',
      tickerTitle(named('Reinsurance Group of America Inc.', research)) === mid.text);
    ok('tickerTitleMeta returns null where there is no identity at all',
      tickerTitleMeta({ coverage: {} }) === null);

    /**
     * ⚠️ AND THE ROUTE HAS TO HONOUR `absolute`, OR THE CHANGE INVERTS ITSELF: the root layout's
     * `%s · CatalystPit` template would re-append the 14 characters the title just spent, putting
     * it over budget and truncating away the clause this whole section exists to add. Asserted
     * against comment-stripped source so a sentence mentioning the word cannot carry it.
     */
    const pageSrc = noComments(readFileSync(new URL('../src/app/ticker/[symbol]/page.jsx', import.meta.url), 'utf8'));
    ok('the route reads tickerTitleMeta, not just the string form',
      /tickerTitleMeta\(view\)/.test(pageSrc));
    ok('⚠️ ...and passes { absolute } through to metadata when it is set',
      /titleMeta\?\.absolute\s*\?\s*\{\s*absolute:\s*title\s*\}\s*:\s*title/.test(pageSrc));
    ok('⚠️ the brand is not lost from the page, only from the <title>',
      /openGraph:\s*\{\s*title:\s*`\$\{title\} · \$\{SITE_NAME\}`/.test(pageSrc)
      && /twitter:[\s\S]{0,120}title:\s*`\$\{title\} · \$\{SITE_NAME\}`/.test(pageSrc));
  }

  L('⚠️ institutional ownership reaches the initial HTML, as an aggregate');
  {
    const tp = readFileSync(new URL('../src/app/ticker/[symbol]/TickerPage.jsx', import.meta.url), 'utf8');
    ok('the shell renders the institutional block', /INSTITUTIONAL OWNERSHIP/.test(tp));
    ok('...from the bundle\'s aggregate', /const inst = ssr\.institutions;/.test(tp));
    // ⚠️ AGGREGATE ONLY. Per-fund positions come from 9.2M rows of CUSIP-resolved 13F work and must
    // never reach a crawlable page.
    const block = (/INSTITUTIONAL OWNERSHIP[\s\S]{0,1800}/.exec(tp) || [''])[0];
    ok('⚠️ no per-fund position is rendered', !/\b(fund|filer_name|filerName|holdings\.map|positions)\b/.test(block));
    const v = bundles.get('AAPL');
    ok('the bundle carries the aggregate for a large cap', (v?.institutions?.holders ?? 0) > 0, JSON.stringify(v?.institutions));
    ok('...and never a list of funds', !Array.isArray(v?.institutions));
  }

  L('the SSR payload stays small');
  for (const s of ['AAPL', 'XOM', 'LBTY']) {
    const bytes = JSON.stringify(bundles.get(s)).length;
    ok(`${s} serializes small enough to sit in HTML`, bytes < 12000, `${bytes} bytes`);
  }
}

// ── the raw response, if a server was given ─────────────────────────────────
if (BASE) {
  L(`RAW INITIAL HTML from ${BASE} — no JavaScript executed`);
  const get = async (path) => {
    const r = await fetch(`${BASE}${path}`, { redirect: 'manual' });
    return { status: r.status, location: r.headers.get('location'), html: r.status === 200 ? await r.text() : '' };
  };
  const text = (h) => h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');
  const meta = (h, re) => (re.exec(h) || [])[1] || null;

  // ⚠️ THE ORIGIN IS DERIVED, NOT HARDCODED. It differs by environment — production self-canonicalises
  // to https://catalystpit.com, a preview and the dev server to something else — and an assertion that
  // spelled one host in failed against a correct deployment while proving nothing about the property
  // that matters. What matters is that EVERY page agrees on ONE origin and that each canonical is its
  // own bare uppercase path; a www/non-www split is exactly what that catches.
  const probe = await get(`/ticker/${CASES[0]}`);
  const ORIGIN = (meta(probe.html, /<link rel="canonical" href="(https?:\/\/[^/"]+)/) || '');
  ok('the site states a canonical origin', /^https:\/\/[^/]+$/.test(ORIGIN), ORIGIN);
  const expect = (path) => `${ORIGIN}${path}`;

  // ⚠️ A CANONICAL MUST NOT POINT AT A URL THAT REDIRECTS AWAY. Found live: production emits
  // canonical https://catalystpit.com/... for every page, and the apex 307s to www — so the URL we
  // nominate as canonical is one Google cannot fetch without a hop, on all ~20,500 ticker URLs plus
  // the sitemap, robots Host and every Open Graph url. seo.js already defaults to the www host and
  // says why; NEXT_PUBLIC_SITE_URL is set in the Vercel production environment to the apex and
  // overrides it. The fix is that variable, not this code — and this assertion is what notices.
  {
    const r = await fetch(`${ORIGIN}/ticker/${CASES[0]}`, { redirect: 'manual' });
    ok('⚠️ the canonical origin serves the page itself, not a redirect to another host',
      r.status === 200, `${ORIGIN} -> HTTP ${r.status} ${r.headers.get('location') || ''}`);
  }

  for (const s of CASES) {
    const { status, html } = await get(`/ticker/${encodeURIComponent(s)}`);
    ok(`${s} answers 200`, status === 200, String(status));
    if (status !== 200) continue;
    const body = text(html);
    const v = bundles.get(s);
    const name = v?.identity?.companyName;
    // 1 — the symbol is in the initial HTML, as a heading.
    const h1 = (/<h1[\s\S]*?<\/h1>/.exec(html) || [''])[0];
    ok(`${s} initial HTML has ONE h1 naming the security`,
      (html.match(/<h1[\s>]/g) || []).length === 1 && text(h1).includes(s), text(h1));
    // 2 — the company name is in the initial HTML.
    if (name && !LIVE_ONLY) {
      ok(`${s} company name is in the initial HTML`, body.includes(name), name);
      ok(`${s} ...and in the h1 beside the symbol`, text(h1).includes(name), text(h1));
      // 4 — metadata uses the same identity as the body.
      ok(`${s} <title> names the same company as the h1`, (meta(html, /<title>([^<]*)<\/title>/) || '').includes(name));
      ok(`${s} meta description names the same company`,
        (meta(html, /<meta name="description" content="([^"]*)"/) || '').includes(name));
    }
    // 3 — basic company content, where we have it.
    if (v?.identity?.exchange && !LIVE_ONLY) {
      ok(`${s} exchange and sector are in the initial HTML`,
        body.includes(v.identity.exchange) && (!v.identity.sector || body.includes(v.identity.sector)));
    }
    // 5 — canonical, uppercase, self.
    ok(`${s} canonical is the bare uppercase URL`,
      meta(html, /<link rel="canonical" href="([^"]*)"/) === expect(`/ticker/${s}`),
      String(meta(html, /<link rel="canonical" href="([^"]*)"/)));
    // 6 — a known ticker is indexable.
    ok(`${s} is indexable`, !/noindex/.test(meta(html, /<meta name="robots" content="([^"]*)"/) || ''));

    // ⚠️ SETTING openGraph IN A ROUTE DELETES THE FILE-BASED IMAGE. Measured on the running app,
    // /ticker/ZTS carried no og:image and no twitter:image while still declaring
    // twitter:card=summary_large_image — the blank card X renders. There is no per-ticker image and
    // inventing 20,000 of them is not the fix; naming the one brand image is.
    ok(`${s} carries the brand social image`,
      /\/opengraph-image/.test(meta(html, /<meta property="og:image" content="([^"]*)"/) || ''),
      String(meta(html, /<meta property="og:image" content="([^"]*)"/)));
    ok(`${s} ...and the card that promises one has one`,
      !/summary_large_image/.test(meta(html, /<meta name="twitter:card" content="([^"]*)"/) || '')
      || /\/opengraph-image/.test(meta(html, /<meta name="twitter:image" content="([^"]*)"/) || ''));
    // Social strings must not diverge from the page's own identity.
    if (!LIVE_ONLY && v?.identity?.companyName) {
      ok(`${s} og:title and og:url match the page`,
        (meta(html, /<meta property="og:title" content="([^"]*)"/) || '').includes(v.identity.companyName)
        && meta(html, /<meta property="og:url" content="([^"]*)"/) === expect(`/ticker/${s}`));
    }
  }

  L('SEO safety, unchanged');
  {
    const unk = await get(`/ticker/${UNKNOWN}`);
    ok('an unknown symbol still answers 200', unk.status === 200, String(unk.status));
    ok('⚠️ an unknown symbol is noindex', /noindex/.test(meta(unk.html, /<meta name="robots" content="([^"]*)"/) || ''));
    ok('⚠️ ...and makes no claim: no heading, no company, no structured data',
      !/<h1[\s>]/.test(unk.html) && !/"@type":"Corporation"/.test(unk.html));

    const lower = await get('/ticker/aapl');
    ok('⚠️ lowercase is a 308 to the uppercase URL',
      lower.status === 308 && /\/ticker\/AAPL$/.test(lower.location || ''), `${lower.status} ${lower.location}`);

    const qp = await get('/ticker/AAPL?ref=twitter');
    ok('⚠️ a query parameter does not create a second canonical',
      meta(qp.html, /<link rel="canonical" href="([^"]*)"/) === expect('/ticker/AAPL'),
      String(meta(qp.html, /<link rel="canonical" href="([^"]*)"/)));
    const tab = await get('/ticker/AAPL?tab=insider');
    ok('...nor does a tab', meta(tab.html, /<link rel="canonical" href="([^"]*)"/) === expect('/ticker/AAPL'),
      String(meta(tab.html, /<link rel="canonical" href="([^"]*)"/)));

    const junk = await get('/ticker/.....');
    ok('a malformed segment is still a 404', junk.status === 404, String(junk.status));

    // ⚠️ THE CONTAMINATION CHECK, AGAINST THE LIVE RESPONSE. XOM and ZTS are the two symbols whose
    // names WERE their SIC descriptions. If that ever regresses, it regresses into crawlable markup.
    for (const [s, sic] of [['XOM', 'PETROLEUM REFINING'], ['ZTS', 'PHARMACEUTICAL PREPARATIONS']]) {
      const { html } = await get(`/ticker/${s}`);
      const h1 = text((/<h1[\s\S]*?<\/h1>/.exec(html) || [''])[0]);
      ok(`${s} heading is the company, not its SIC description`, !h1.includes(sic), h1);
      ok(`${s} <title> is the company, not its SIC description`,
        !(meta(html, /<title>([^<]*)<\/title>/) || '').includes(sic));
      ok(`${s} Corporation name is the company, not its SIC description`,
        !new RegExp(`"name":"${sic}"`).test(html));
    }
  }
} else {
  console.log('\n(no BASE given — raw-HTML assertions skipped; set BASE to run them)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
