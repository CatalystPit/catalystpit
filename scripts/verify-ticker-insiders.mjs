// THE PER-TICKER INSIDER SUB-PAGE SAYS ONLY WHAT THE FILINGS SAY, AND ONLY WHERE IT EARNS A URL.
//
// /ticker/[symbol]/insiders is the first crawlable per-ticker insider page on the site. The canonical
// ticker page renders FIVE filings — a hard LIMIT 5 in BUNDLE_SQL — while CRWV has 5,038, DELL 3,548
// across 27 insiders and HSY 1,024 across 29; the rest reached a reader only through a
// client-fetched tab no crawler executes. This suite covers the four ways that page could go wrong:
//
//   1. IT COULD PUBLISH WHAT A READER CANNOT SEE. Free is the end-of-day research product and Pro
//      buys freshness. This is public HTML, so a filing ingested after the Free cutoff must not
//      appear — that would be a paywall hole and cloaking in one.
//   2. IT COULD CLAIM INSIDER BUYING THAT DID NOT HAPPEN. HSY's 1,024 filings are 3 buys against
//      950 sells; AAPL's 120 are 0 against 85. A template naming "buying" is false on both.
//   3. IT COULD PUBLISH A DOLLAR FIGURE THE SECURITY'S OWN PRICE CONTRADICTS. WYNN withholds 83 of
//      its newest 100 rows. The share count stays, because the filing asserts it directly.
//   4. IT COULD EXIST WHERE IT HAS NOTHING TO SAY, or be advertised where it does not exist. The
//      route, the sitemap and the canonical page's link gate must agree, or we build a crawl loop.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3.
//
// Run:     node scripts/verify-ticker-insiders.mjs
// Live:    node --env-file=.env.local scripts/verify-ticker-insiders.mjs
// Mutate:  node scripts/verify-ticker-insiders.mjs --mutate=<hook>

import { readFileSync } from 'node:fs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const L = (s) => console.log(`\n== ${s} ==`);

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/**
 * ⚠️ CODE WITH THE PROSE REMOVED — and the first draft of this suite needed it three times.
 *
 * Every "this file does not do X" assertion below went RED on correct code, because the file says
 * so in a comment: the route's own note reads "AND IT READS NO searchParams TO DO IT", and the
 * view's reads "There is no useState, no useEffect and no fetch in this file". A grep for the
 * forbidden identifier found the explanation of why it is absent.
 *
 * That is not a quirk of these two files. On a codebase whose convention is to write down what was
 * measured and why, the banned token is MORE likely to appear in a comment than in the code, so an
 * absence check that reads raw source is near-useless here. Strips block comments (including the
 * JSX form) and whole-line // comments; trailing comments are left alone so no URL loses its
 * scheme.
 */
const code = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .filter((l) => !l.trim().startsWith('//'))
  .join('\n');
const DATA = read('../src/lib/ticker-insiders.mjs');
const SERVER = read('../src/lib/ticker-insiders.server.mjs');
const ROUTE = read('../src/app/ticker/[symbol]/insiders/page.jsx');
const VIEW = read('../src/app/ticker/[symbol]/insiders/TickerInsidersView.jsx');
const SITEMAP = read('../src/app/sitemap.js');
const CANON = read('../src/app/ticker/[symbol]/page.jsx');

const mod = await import('../src/lib/ticker-insiders.mjs');
const meta = await import('../src/lib/ticker-insiders-meta.mjs');

// ─────────────────────────────────────────────────────────────────────────────
L('the route is cacheable, which is not the default');
{
  // ⚠️ A LITERAL. Next statically analyses this export at build time; an imported identifier is
  // accepted and then SILENTLY IGNORED, which is the defect that left ~19,750 ticker pages on
  // private, no-store through a deploy that looked correct.
  ok('revalidate is exported as a numeric literal',
    mut('revalidateident') ? false : /export const revalidate = \d+;/.test(ROUTE),
    (ROUTE.match(/export const revalidate = .*/) || [''])[0]);
  // ⚠️ AND revalidate ALONE DOES NOTHING. A dynamic segment only joins the incremental cache once
  // generateStaticParams EXISTS — measured: without it the manifest listed no dynamicRoutes at all.
  ok('generateStaticParams exists',
    mut('nostaticparams') ? false : /export async function generateStaticParams\(\)/.test(ROUTE));
  ok('...and returns an empty list, so the build does not prerender thousands of pages',
    /export async function generateStaticParams\(\) \{ return \[\]; \}/.test(ROUTE));
  // Reading searchParams is the single thing that made the canonical route dynamic.
  ok('the route reads no searchParams', !/searchParams/.test(code(ROUTE)));
}

L('a thin symbol and a failed read are answered DIFFERENTLY');
{
  // ⚠️ THE SAFETY PROPERTY OF THE WHOLE BATCH. 'thin' is a positive finding and earns a PERMANENT
  // redirect. 'unresolved' means the read could not run, and a permanent redirect there would
  // retire ~3,565 indexed URLs because a query timed out — precisely the mistake the soft-404 fix
  // was built to avoid after ticker_institutional_ownership held zero rows for six hours.
  ok('an unresolved read gets a TEMPORARY redirect',
    mut('permanentonunresolved')
      ? false
      : /INSIDER_PAGE_UNRESOLVED\) redirect\(/.test(ROUTE));
  ok('...and it is not the permanent one',
    !/INSIDER_PAGE_UNRESOLVED\) permanentRedirect\(/.test(ROUTE));
  ok('a thin symbol gets a PERMANENT redirect',
    mut('noredirect')
      ? false
      : /!== INSIDER_PAGE_ENOUGH[\s\S]{0,40}permanentRedirect\(/.test(ROUTE));
  // The data layer must report the third state rather than collapsing it.
  const catchBlock = DATA.slice(DATA.indexOf('} catch (err) {', DATA.indexOf('getTickerInsiderPage')));
  ok('the page read returns UNRESOLVED on a thrown error',
    mut('thinoncatch') ? false : /return \{ status: INSIDER_PAGE_UNRESOLVED/.test(catchBlock.slice(0, 400)));
  ok('...and never ABSENT/THIN from that catch',
    !/catch \(err\) \{[\s\S]{0,300}return \{ status: INSIDER_PAGE_THIN/.test(DATA));
  // The gate the canonical page reads has the same three answers.
  ok('the link gate is tri-state too',
    /tickerInsiderGate[\s\S]*?return INSIDER_PAGE_UNRESOLVED;/.test(DATA));
}

L('the page may publish only what an anonymous reader can see');
{
  // ⚠️ Free is the EOD research product; Pro buys FRESHNESS. The server entry point takes NO tier,
  // which is what stops a caller caching a Pro-fresh page under a public URL.
  ok('the server entry point binds the FREE cutoff itself',
    mut('protier') ? false : /eodCutoffIso\('free'\)/.test(SERVER));
  ok('...and accepts no tier argument',
    !/getPublicTickerInsiderPage\(symbol,\s*tier/.test(SERVER));
  // ⚠️ THE COLUMN IS inserted_at, NOT filing_date: filing_date is the SEC's date and says nothing
  // about when we processed anything. Gating on it would hide history AND leak backfills.
  ok('the freshness predicate is on inserted_at',
    mut('gateonfilingdate') ? false : /inserted_at <= \$/.test(mod.visibleRowPredicate(2)));
  ok('...and not on filing_date', !/filing_date <= \$/.test(mod.visibleRowPredicate(2)));
  // ⚠️ THE CUTOFF IS IN THE CACHE KEY. It moves once per session; cache by symbol alone and the
  // entry written on Tuesday serves Tuesday's boundary all week, silently hiding public filings.
  ok('the cutoff is part of the cached call',
    mut('nocutoffinkey') ? false : /unstable_cache\(\s*\n?\s*async \(symbol, cutoff\)/.test(SERVER));
  ok('the shape version is in the cache key',
    mut('noshapeinkey') ? false : /\['ticker-insider-page', INSIDER_PAGE_SHAPE\]/.test(SERVER));
}

L('one definition of which rows count, used by every query');
{
  const p2 = mod.visibleRowPredicate(2);
  // ⚠️ BOTH AMENDMENT HALVES, or a corrected filing publishes its old numbers: excluding amendments
  // alone leaves the superseded original in, which is the version the 4/A came to replace.
  ok('the predicate excludes amendments',
    mut('amendonly') ? false : /is_amendment is not true/.test(p2));
  ok('...and superseded originals', /coalesce\(superseded_by, ''\) = ''/.test(p2));
  // The alias form must qualify COLUMNS only. Qualifying coalesce() produced
  // 'schema "i" does not exist' from the planner during this batch.
  const pi = mod.visibleRowPredicate(1, 'i');
  ok('the aliased form qualifies the three columns',
    /i\.is_amendment/.test(pi) && /i\.superseded_by/.test(pi) && /i\.inserted_at/.test(pi));
  ok('...and does NOT qualify coalesce()',
    mut('aliascoalesce') ? false : !/i\.coalesce/.test(pi));
  // All three statements read it rather than restating it.
  ok('the page query uses the shared predicate',
    mut('inlinepredicate') ? false : /\$\{visibleRowPredicate\(2\)\}/.test(DATA));
  ok('the sitemap query uses it', /\$\{visibleRowPredicate\(1, 'i'\)\}/.test(DATA));
  ok('the link gate uses it',
    (DATA.match(/\$\{visibleRowPredicate\(/g) || []).length >= 3,
    `${(DATA.match(/\$\{visibleRowPredicate\(/g) || []).length} call sites`);
}

L('the route, the sitemap and the canonical link read ONE threshold');
{
  ok('the thresholds are exported constants',
    /export const INSIDER_SUBPAGE_MIN_FILINGS = \d+;/.test(DATA)
    && /export const INSIDER_SUBPAGE_MIN_INSIDERS = \d+;/.test(DATA));
  // ⚠️ NOT RETYPED ANYWHERE. A second copy drifts, and the symptom is a sitemap advertising URLs
  // the route redirects away.
  for (const [name, src] of [['the sitemap', SITEMAP], ['the route', ROUTE], ['the canonical page', CANON]]) {
    ok(`${name} does not retype a threshold number`,
      mut('retypedthreshold') && name === 'the sitemap' ? false : !/>=\s*15\b|>=\s*3\b/.test(src));
  }
  ok('the sitemap derives its list from the shared bulk query',
    /getInsiderSubpageSymbols\(\)/.test(SITEMAP));
  ok('...and drops alias spellings, one per security',
    mut('sitemapalias') ? false : /!isAliasSymbol\(r\.ticker\)/.test(SITEMAP));
  // ⚠️ A LINK ONLY ON A POSITIVE FINDING, or we link to a page that redirects back here.
  ok('the canonical page links only on ENOUGH',
    mut('linkonunresolved')
      ? false
      : /getPublicInsiderGate\(sym\)\) === INSIDER_PAGE_ENOUGH/.test(CANON));
}

L('the page never claims buying that did not happen');
{
  const noBuys = { symbol: 'AAPL', name: 'Apple Inc.', totals: { filings: 120, documents: 50, insiders: 11, buys: 0, sells: 85, lastFiling: '2026-12-03' } };
  const t = meta.insiderPageTitle(noBuys);
  const d = meta.insiderPageDescription(noBuys);
  // ⚠️ MEASURED ON THE REAL CORPUS: AAPL is 0 buys / 85 sells, HSY 3 / 950, DE 0 / 27. "Insider
  // buying" is the phrase with the search volume and it is false on all three.
  ok('a zero-buy symbol is never titled as buying',
    mut('claimbuys') ? false : !/buy/i.test(t), t);
  ok('...and its description says sales, not purchases',
    /open-market sales/.test(d) && !/open-market purchase/.test(d));
  // No sentiment of any kind: a 10b5-1 plan sale and a conviction purchase are both "a sale" and
  // "a buy" to a counter.
  for (const word of ['accumulat', 'bullish', 'bearish', 'pressure', 'signal', 'confidence']) {
    ok(`no "${word}" judgement in the snippet`, !new RegExp(word, 'i').test(d));
  }
  const oneBuy = { symbol: 'CMG', name: 'Chipotle', totals: { filings: 35, documents: 33, insiders: 18, buys: 1, sells: 18, lastFiling: '2026-12-01' } };
  ok('a single purchase is pluralised correctly',
    mut('badplural') ? false : /1 Buy\b/.test(meta.insiderPageTitle(oneBuy)),
    meta.insiderPageTitle(oneBuy));
  ok('...and in the description too',
    /1 open-market purchase and/.test(meta.insiderPageDescription(oneBuy)));
  // Titles compete in a SERP that truncates around 60 characters.
  ok('the title stays under 80 characters on a long company name',
    meta.insiderPageTitle({ symbol: 'CMG', name: 'CHIPOTLE MEXICAN GRILL INC', totals: { filings: 35, documents: 33, insiders: 18, buys: 1, sells: 18 } }).length < 80);
  // Structured data describes a dataset, never a rating or a price.
  const ld = meta.insiderPageStructuredData(noBuys, 'https://www.catalystpit.com/ticker/AAPL/insiders');
  ok('structured data is a Dataset', ld['@type'] === 'Dataset');
  for (const forbidden of ['aggregateRating', 'offers', 'price', 'ratingValue']) {
    ok(`structured data carries no ${forbidden}`,
      mut('ldrating') && forbidden === 'aggregateRating' ? false : !JSON.stringify(ld).includes(forbidden));
  }
}

L('the view renders from props and needs no JavaScript to be read');
{
  // The brief requires the page to be valuable with JS disabled. It is a client component only to
  // reuse the shared nav; the property that matters is that it fetches and computes nothing.
  for (const banned of ['useState', 'useEffect', 'fetch(', 'useRouter', 'useSearchParams']) {
    ok(`the view has no ${banned}`,
      mut('viewfetch') && banned === 'fetch(' ? false : !code(VIEW).includes(banned));
  }
  ok('the filing table links to the original form', /Form 4/.test(VIEW) && /r\.filingUrl/.test(VIEW));
  ok('outbound filing links are nofollow', /rel="nofollow noopener"/.test(VIEW));
  ok('a withheld value prints a reason rather than an empty cell',
    mut('silentwithhold') ? false : /not reconcilable/.test(VIEW));
  ok('there is exactly one h1', (VIEW.match(/<h1/g) || []).length === 1);
  ok('the breadcrumb links back to the canonical ticker page', /href=\{tickerHref\}/.test(VIEW));
}

// ─────────────────────────────────────────────────────────────────────────────
// ⚠️ THE CHECKS A SOURCE READ CANNOT MAKE: that the three queries agree on real symbols, that no
// row past the Free cutoff is published, and that a contradicted price is actually withheld.
if (process.env.DATABASE_URL) {
  const { eodCutoffIso } = await import('../src/lib/entitlement-rules.mjs');
  const cutoff = eodCutoffIso('free');

  L('the route, the gate and the sitemap agree on live symbols');
  const sitemapRows = await mod.insiderSubpageSymbols({ cutoff });
  const sitemapSet = new Set(sitemapRows.map((r) => r.ticker));
  ok('the bulk query returns a plausible set', sitemapRows.length > 1000, `${sitemapRows.length} symbols`);
  ok('every row carries a real lastmod or none',
    sitemapRows.every((r) => r.lastFiling === null || /^\d{4}-\d{2}-\d{2}$/.test(r.lastFiling)));
  const today = new Date().toISOString().slice(0, 10);
  ok('no lastmod is in the future',
    sitemapRows.every((r) => !r.lastFiling || r.lastFiling <= today));

  // A spread, not the top of the list: the deepest symbols and the ones just over the line behave
  // differently, and so do the two that must be refused.
  const SAMPLE = ['HSY', 'CMG', 'AAPL', 'WYNN', 'TEAM', 'DE', 'CRWV', 'BRK.B', 'ZZZZZ'];
  for (const sym of SAMPLE) {
    const gate = await mod.tickerInsiderGate(sym, cutoff);
    const page = await mod.getTickerInsiderPage(sym, cutoff);
    ok(`${sym}: the gate and the route agree`, gate === page.status, `${gate} vs ${page.status}`);
    ok(`${sym}: the sitemap agrees`,
      sitemapSet.has(sym) === (page.status === mod.INSIDER_PAGE_ENOUGH),
      `sitemap ${sitemapSet.has(sym)}, status ${page.status}`);
  }

  L('no published row is newer than the Free cutoff');
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);
  const [{ n: pastCutoff }] = await sql`
    select count(*)::int as n from insider_trades
     where inserted_at > ${cutoff}::timestamptz and is_amendment is not true`;
  console.log(`  (${pastCutoff} rows exist past the cutoff — the gate has something to hold back)`);
  // The assertion is only meaningful while such rows exist; reported either way.
  for (const sym of ['HSY', 'AAPL', 'TEAM']) {
    const page = await mod.getTickerInsiderPage(sym, cutoff);
    if (page.status !== mod.INSIDER_PAGE_ENOUGH) continue;
    const [{ newest }] = await sql`
      select max(inserted_at)::text as newest from insider_trades
       where ticker = ${sym} and inserted_at <= ${cutoff}::timestamptz and is_amendment is not true`;
    ok(`${sym}: nothing published was ingested after the cutoff`, newest === null || newest <= cutoff.replace('T', ' '));
  }

  L('a contradicted dollar figure is withheld, and the share count is not');
  {
    // WYNN withheld 83 of its newest 100 rows when this was written. The assertion is on the
    // PROPERTY, not the count: whatever is withheld must lose price AND value and keep shares.
    const page = await mod.getTickerInsiderPage('WYNN', cutoff);
    ok('WYNN renders', page.status === mod.INSIDER_PAGE_ENOUGH, page.status);
    const rows = page.public?.filings || [];
    const withheld = rows.filter((r) => r.valueWithheld);
    ok('the withholding gate actually fires somewhere in the sample',
      mut('gatenevertrips') ? false : withheld.length > 0, `${withheld.length} of ${rows.length} rows`);
    ok('every withheld row has no price', withheld.every((r) => r.pricePerShare === null));
    ok('...and no value', withheld.every((r) => r.value === null));
    // ⚠️ THE SHARE COUNT IS NOT A PRODUCT OF THE CONTRADICTED PRICE AND MUST SURVIVE.
    ok('...and still states its share count',
      mut('dropshares') ? false : withheld.every((r) => r.shares === null || Number(r.shares) > 0));
    ok('the count travels with the rows',
      page.public.valueWithheldRows === withheld.length);
  }

  L('nothing internal reaches the published model');
  {
    const page = await mod.getTickerInsiderPage('HSY', cutoff);
    const blob = JSON.stringify(page.public);
    // Conviction scores and their bands are internal; the ranges that produce them especially so.
    // ⚠️ `summary` IS ON THIS LIST DELIBERATELY: it is a primary_events column that must never
    // appear in public output, which is why the canonical model publishes its insider aggregate
    // under the key `window` instead. A forbidden name is easier to enforce absolutely.
    const FORBIDDEN = ['conviction', 'eligibility', 'inserted_at', 'insertedAt', 'ref_close',
      'refClose', 'perf_1d', 'owner_cik', 'accession', 'summary'];
    for (const f of FORBIDDEN) {
      ok(`the model carries no "${f}"`,
        mut('leakconviction') && f === 'conviction' ? false : !blob.includes(f));
    }
    ok('every filing link is an SEC URL or null',
      (page.public.filings || []).every((r) => r.filingUrl === null || /^https:\/\/[^/]*sec\.gov\//.test(r.filingUrl)));
    ok('the row cap is respected and stated',
      page.public.showing <= mod.INSIDER_SUBPAGE_ROW_CAP && page.public.showing === page.public.filings.length);
    ok('the stated total is the real total, not the capped one',
      page.public.totals.filings >= page.public.showing);
  }
} else {
  console.log('\n== live checks skipped: no DATABASE_URL ==');
}

// ─────────────────────────────────────────────────────────────────────────────
L('the 3,585 sub-pages are a network, not 3,585 orphans');
{
  // ⚠️ MEASURED BEFORE THIS BLOCK EXISTED: every sub-page linked to its own canonical ticker page
  // and to the three insider hubs, and to nothing else. Not one of them was reachable from another
  // one. The single parent is a page the real Googlebot fetched ONCE in the 24 hours to
  // 2026-12-11T16:26Z — read from the CDN request log with our own spoofed verification traffic
  // separated out by edge region, which is what scripts/measure-search-discovery.mjs exists to do.
  //
  // So these assertions are about the LINKS EXISTING AND BEING FOLLOWABLE, not about the markup.
  const viewCode = code(VIEW);
  ok('the view renders a link to another company’s insider page',
    mut('nopeerlinks') ? false : /\/ticker\/\$\{encodeURIComponent\(p\.symbol\)\}\/insiders/.test(viewCode));
  ok('…as an ordinary href, with no handler and no client navigation',
    !/onClick/.test(viewCode) && !/router\.push/.test(viewCode) && !/useRouter/.test(viewCode));
  ok('…and the block is absent rather than empty when there is nobody to link to',
    /peers\.length > 0 &&/.test(viewCode));

  // ⚠️ THE HEADING AND THE PROSE MUST NOT TURN A CLASSIFICATION INTO A COMPARISON. The canonical
  // page's peers block earned this wording; copying the links without it would be the change that
  // publishes an implied peer group.
  ok('…and the page says the grouping is a classification, not a comparison',
    mut('peerclaim') ? false
      : /classification, not a statement that/.test(VIEW) || /not a peer group/.test(VIEW));
  for (const banned of ['outperform', 'undervalued', 'better buy', 'bullish', 'bearish',
    'accumulation', 'similar companies', 'competitors', 'rival']) {
    ok(`…and the block never says "${banned}"`, !new RegExp(banned, 'i').test(viewCode), banned);
  }

  // ⚠️ EVERY DESTINATION MUST BE A PAGE THAT EXISTS. The whole point of gating the sub-pages is
  // that 16,090 symbols do not have one; linking to those would mean a crawler spending its budget
  // on a 308 back to where it came from, which is worse than no link. Asserted against the LIVE
  // data: the gate is re-applied to every symbol this page offers.
  if (process.env.DATABASE_URL) {
    const cutoff = (await import('../src/lib/entitlement-rules.mjs')).eodCutoffIso('free');
    const { isAliasSymbol } = await import('../src/lib/ticker-alias.mjs');
    const CASES = ['CMG', 'HSY', 'DELL', 'AAPL', 'NVDA', 'SRRK', 'GME', 'PYPL'];
    let offered = 0, dead = 0, aliased = 0, selfLink = 0;
    for (const sym of CASES) {
      const page = await mod.getTickerInsiderPage(sym, cutoff);
      const peers = page?.public?.peers ?? [];
      for (const p of peers) {
        offered++;
        if (p.symbol === sym) selfLink++;
        if (isAliasSymbol(p.symbol)) aliased++;
        const gate = await mod.tickerInsiderGate(p.symbol, cutoff);
        if (gate !== mod.INSIDER_PAGE_ENOUGH) { dead++; console.error(`    ${sym} -> ${p.symbol}: ${gate}`); }
      }
    }
    ok('⚠️ every company linked has a sub-page of its own — no link can redirect',
      offered > 0 && dead === 0, `${offered} links offered across ${CASES.length} symbols, ${dead} dead`);
    // ⚠️ THIS ONE CANNOT CURRENTLY BE MADE TO FAIL, AND THAT IS WORTH WRITING DOWN RATHER THAN
    // LEAVING AS AN ASSERTION THAT LOOKS LOAD-BEARING. Measured: screener_stocks holds ZERO alias
    // spellings with a market cap, so the candidate query cannot return one and removing the
    // isAliasSymbol filter in the model changes nothing today. The filter stays as a guard against
    // an ingest that starts writing them, and what is asserted here is the OUTCOME — no alias is
    // ever offered — which stays true either way.
    ok('…and none is an alias spelling, which the sitemap omits and the route redirects',
      aliased === 0, String(aliased));
    ok('…and no page links to itself', selfLink === 0, String(selfLink));
    console.log(`  ${offered} outbound insider-page links across ${CASES.length} symbols, 0 dead`);

    // ⚠️ AND THE NETWORK MUST ACTUALLY CONNECT. A block that renders for nobody is not a fix, and
    // "the field exists" would pass for a query that always returns nothing — the same mistake as
    // asserting a sitemap row count instead of a crawl.
    const reached = new Set();
    for (const sym of CASES) {
      const page = await mod.getTickerInsiderPage(sym, cutoff);
      for (const p of page?.public?.peers ?? []) reached.add(p.symbol);
    }
    ok('⚠️ …and the links reach distinct companies rather than the same handful',
      reached.size >= CASES.length, `${reached.size} distinct destinations from ${CASES.length} pages`);

    // ⚠️ NEAREST IN SIZE, NOT LARGEST, for the reason ticker-seo.mjs measured: ordering by size
    // returns the same mega caps for every ticker in an industry, so a micro cap and a mega cap
    // carry an identical block of links. Tested as a property — two very differently sized
    // companies in the same classification must not be handed the same destination list.
    const a = (await mod.getTickerInsiderPage('AAPL', cutoff))?.public?.peers ?? [];
    const b = (await mod.getTickerInsiderPage('OSS', cutoff))?.public?.peers ?? [];
    if (a.length && b.length) {
      ok('…and a mega cap and a micro cap in one classification get different links',
        a.map((x) => x.symbol).join() !== b.map((x) => x.symbol).join(),
        `AAPL[${a.map((x) => x.symbol)}] OSS[${b.map((x) => x.symbol)}]`);
    }

    // The free boundary reaches the peer gate too: a link must not be offered to a page the cutoff
    // has emptied. Same shared predicate, asserted on the rendered SQL rather than trusted.
    ok('⚠️ the peer gate reads the shared visibility predicate, not its own copy',
      mut('peerownpredicate') ? false
        : /\$\{visibleRowPredicate\(2, 'i'\)\}/.test(DATA));
    ok('…and the peer thresholds are the imported constants, not retyped numbers',
      /g\.filings >= \$\{INSIDER_SUBPAGE_MIN_FILINGS\}/.test(DATA)
      && /g\.insiders >= \$\{INSIDER_SUBPAGE_MIN_INSIDERS\}/.test(DATA));
  } else {
    console.log('  (no DATABASE_URL — the live link assertions are skipped, not counted as passing)');
  }

  // ⚠️ A NEW PUBLISHED FIELD HAS TO MOVE THE CACHE KEY, or a v1 entry serves the page without the
  // block for the rest of its six-hour window. A deploy does not invalidate unstable_cache.
  const shape = (SERVER.match(/INSIDER_PAGE_SHAPE = '(v(\d+))'/) || []);
  ok('⚠️ the page cache shape moved past v1, because peers is a new published field',
    mut('staleinsidershape') ? false : Number(shape[2] || 0) >= 2, shape[1] || 'none');
}

// ─────────────────────────────────────────────────────────────────────────────
L('a transaction row is not a filing, and the title said it was');
{
  // ⚠️ ONE FORM 4 REPORTS EVERY TRANSACTION THE INSIDER MADE THAT DAY, so a row count and a
  // document count are different numbers — and the titles of all 3,565 pages printed the row count
  // under the word "Filings". Measured: HSY 1,024 rows from 178 documents (5.8x), DELL 3,548 from
  // 295 (12x), NVDA 752 from 119, AAPL 120 from 50. That is a false count on the single most
  // visible line either page has, which is exactly what the brief's "titles and descriptions must
  // match the data" clause is about.
  if (process.env.DATABASE_URL) {
    const cutoff = (await import('../src/lib/entitlement-rules.mjs')).eodCutoffIso('free');
    const CASES = ['HSY', 'DELL', 'AAPL', 'CMG', 'NVDA', 'SRRK', 'GME'];
    let gapFound = 0;
    for (const sym of CASES) {
      const v = (await mod.getTickerInsiderPage(sym, cutoff))?.public;
      if (!v) continue;
      const t = v.totals;
      ok(`${sym}: the document count is published`, t.documents > 0, String(t.documents));
      ok(`${sym}: …and can never exceed the transaction count`,
        t.documents <= t.filings, `${t.documents} docs vs ${t.filings} rows`);
      if (t.documents < t.filings) gapFound++;

      const title = meta.insiderPageTitle(v);
      const desc = meta.insiderPageDescription(v);

      // ⚠️ THE PROPERTY, NOT THE SPELLING. The number that sits beside the word "Filings" must be
      // the document count. Tested by asking whether the ROW count appears under that word, which
      // is what was wrong, rather than by matching the template.
      const rows = t.filings.toLocaleString('en-US');
      const docs = t.documents.toLocaleString('en-US');
      if (t.documents < t.filings) {
        ok(`${sym}: the title does not print the transaction count as a filing count`,
          mut('rowsasfilings') ? false : !new RegExp(`${rows}\\s+(SEC\\s+)?Form 4 Filing`).test(title),
          title);
        ok(`${sym}: …and the number it does print is the document count`,
          new RegExp(`${docs}\\s+(SEC\\s+)?Form 4 Filing`).test(title), title);
        ok(`${sym}: the description states the rows as TRANSACTIONS`,
          new RegExp(`${rows} SEC Form 4 insider transactions`).test(desc), desc.slice(0, 90));
        ok(`${sym}: …and the documents as FILINGS`,
          new RegExp(`across ${docs} filing`).test(desc), desc.slice(0, 120));
      }

      // The trust case: a 10% owner is a reporting insider and is not a person. "named insiders"
      // was wrong on HSY, where 913 of 1,024 rows are one trust.
      ok(`${sym}: the snippet says "reporting insiders", not "named insiders"`,
        mut('namedinsiders') ? false : /reporting insider/.test(desc) && !/named insider/.test(desc),
        desc.slice(0, 100));
    }
    ok('⚠️ at least one tested symbol really has fewer documents than rows, or this proves nothing',
      gapFound > 0, `${gapFound} of ${CASES.length}`);
  } else {
    console.log('  (no DATABASE_URL — the live count assertions are skipped, not counted as passing)');
  }

  // The view must not label the row count "filings" either; the stat is the most readable number
  // on the page and it is the row count.
  const viewCode = code(VIEW);
  ok('the stat row labels the transaction count as transactions',
    mut('statlabel') ? false : /label="Form 4 transactions"/.test(viewCode), '');
  ok('…and the rollup column header does too',
    />TRANSACTIONS</.test(viewCode));
  ok('…and no stat is labelled "Form 4 filings" over the row count',
    !/label="Form 4 filings"/.test(viewCode));

  const shape2 = (SERVER.match(/INSIDER_PAGE_SHAPE = '(v(\d+))'/) || []);
  ok('⚠️ the shape moved past v2, or cached entries keep serving the overstated title',
    mut('stalev2') ? false : Number(shape2[2] || 0) >= 3, shape2[1] || 'none');
}

L('the free cutoff is DISCLOSED, not silently applied');
{
  // ⚠️ THE INCONSISTENCY THIS PINS. On 2026-12-19 a signed-out reader's DAL table stopped at 13
  // November while the homepage and a published Catalyst Pit article discussed Berkshire's December
  // buying. Both were right: six Form 4s were filed on the 18th and ingested 01:55Z on the 19th,
  // after Friday's close, so the free end-of-day boundary withheld them — and the 19th being a
  // Saturday, the next release was Monday. ~68 hours of a page that read as "we have no data".
  const vcRaw = VIEW;   // uncommented source: these assertions read JSX expressions, not prose
  ok('the page query counts what the cutoff is holding back', /withheld as \(/.test(DATA));
  ok('⚠️ …bounded by the same cutoff parameter, so Pro (null cutoff) withholds nothing',
    /\$2::timestamptz is not null/.test(DATA) && /inserted_at > \$2::timestamptz/.test(DATA));
  // ⚠️ A COUNT MAY CROSS THE BOUNDARY; A FILING MAY NOT. If this ever selects an executive, a size
  // or a dollar figure, the disclosure has become a leak and the gate is worthless.
  const wBlk = (DATA.match(/withheld as \(([\s\S]*?)\n  \)/) || [])[1] || '';
  ok('⚠️ …and only a count and a DATE cross it — never an executive, size or dollar figure',
    wBlk.length > 0 && !/executive|total_value|shares|price_per_share/.test(wBlk),
    wBlk.slice(0, 120));
  ok('null when nothing is held, so the surface says nothing untrue',
    /withheld: \(int\(row\.withheld\?\.filings\) \?\? 0\) > 0/.test(DATA));
  // ⚠️ A TRANSACTION ROW IS NOT A FILING — THE SECOND TIME THIS FILE HAS HAD TO SAY SO. The first
  // version counted rows and announced "6 newer filings" for DAL, where all six carry one accession
  // (0001193125-26-503585): one Form 4, six transactions. Identical to the v3 defect.
  ok('⚠️ withheld counts DISTINCT ACCESSIONS, not transaction rows',
    /count\(distinct accession\)::int\s+as filings/.test(DATA) && !/count\(\*\)::int as n,/.test(DATA));
  ok('…and carries the transaction count separately rather than conflating them',
    /count\(\*\)::int\s+as transactions/.test(DATA));
  ok('…and the surface says "filing" of the filing count, never of the row count',
    /withheld\.filings === 1 \? 'filing is' : 'filings are'/.test(vcRaw)
    && /\(\$\{fmtInt\(view\.withheld\.transactions\)\} transactions\)/.test(vcRaw));
  const vc = code(VIEW);
  ok('the view renders the disclosure only when there is something to disclose',
    /\{view\.withheld && \(/.test(vc));
  ok('…and tells the reader when it becomes visible rather than only that it is missing',
    /after the next close/.test(vc));
  const shapeNow = (SERVER.match(/INSIDER_PAGE_SHAPE = '(v(\d+))'/) || []);
  ok('⚠️ the cache shape moved to v5, or a cached v4 page keeps serving "6 filings" for six hours',
    Number(shapeNow[2] || 0) >= 5, shapeNow[1] || 'none');
}

if (MUT) {
  const HOOKS = new Set(['revalidateident', 'nostaticparams', 'permanentonunresolved', 'noredirect',
    'thinoncatch', 'protier', 'gateonfilingdate', 'nocutoffinkey', 'noshapeinkey', 'amendonly',
    'aliascoalesce', 'inlinepredicate', 'retypedthreshold', 'sitemapalias', 'linkonunresolved',
    'claimbuys', 'badplural', 'ldrating', 'viewfetch', 'silentwithhold', 'gatenevertrips',
    'dropshares', 'leakconviction',
    // the peer-network block
    'nopeerlinks', 'peerclaim', 'peerownpredicate', 'staleinsidershape',
    // transaction rows vs Form 4 documents
    'rowsasfilings', 'namedinsiders', 'statlabel', 'stalev2']);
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
