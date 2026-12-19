// ─────────────────────────────────────────────────────────────────────────────
// THE ~19,750 TICKER URLs WERE UNCACHEABLE, AND ONE QUERY PARAMETER WAS WHY
//
// Measured on production at 41668bf7, as Googlebot:
//
//   /insiders      200   public, max-age=0, must-revalidate      x-vercel-cache: HIT   (age 4,235)
//   /ticker/AAPL   200   private, no-cache, no-store, max-age=0  x-vercel-cache: MISS
//   /ticker/AAPL   200   (immediate repeat of the same URL)      x-vercel-cache: MISS
//
// A 60-URL spread across our own sitemap measured p50 673ms / p90 1,356ms / max 2,387ms, against
// 210ms for the prerendered homepage. Every crawl of every ticker page reached the origin and
// rendered from scratch, and the response told every intermediary not to store it.
//
// The cause was NOT a missing header. A `headers()` entry in next.config was tried on 2026-11-24
// and measured not to take: for a dynamically rendered route the framework's own Cache-Control is
// applied last and wins. The cause was that the route WAS dynamic, and the one thing making it
// dynamic was Page() awaiting `searchParams` to carry `?tab=` across the lowercase→uppercase 308.
//
// Adding `export const revalidate` on its own was measured first and changes nothing whatsoever —
// the build output lists no Revalidate for the route and `next start` still answers
// `private, no-cache, no-store` on a second identical request. So the decision moved to middleware,
// which sees the query string for free.
//
// This file asserts the parts that can go wrong silently:
//   · the redirect decision itself, as a pure function (it is now the only copy)
//   · that the page did not quietly go back to reading searchParams
//   · that `revalidate` is a LITERAL, which Next requires and silently ignores otherwise
//   · that the redirect answers BEFORE Clerk, so a Clerk failure cannot take it down
//   · that nothing per-viewer is in the render that is now SHARED between visitors
//
// With --base <url> it also measures a running server, which is the only assertion that actually
// proves the cache works. With --mutate it breaks each of those guarantees in turn and fails if the
// suite does not notice.
//
//   node scripts/verify-ticker-cache.mjs
//   node scripts/verify-ticker-cache.mjs --base http://127.0.0.1:3310
//   node scripts/verify-ticker-cache.mjs --mutate
// ─────────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tickerCanonicalRedirect } from '../src/lib/ticker-url-redirect.mjs';
import { TICKER_TABS, tickerPath, normalizeSymbol } from '../src/lib/ticker-symbol.mjs';
import { tickerTabEnabled } from '../src/lib/feature-availability.mjs';

const args = process.argv.slice(2);
const QUIET = args.includes('--quiet');
const MUTATE = args.includes('--mutate');
const BASE = (() => { const i = args.indexOf('--base'); return i >= 0 ? args[i + 1] : null; })();

let passed = 0;
const failures = [];
const ok = (label, cond) => { if (cond) passed++; else failures.push(label); };
const L = (s) => { if (!QUIET) console.log('\n' + s); };

const SRC = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
const noComments = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

const PAGE = 'src/app/ticker/[symbol]/page.jsx';
const MW = 'src/middleware.ts';
const MOD = 'src/lib/ticker-url-redirect.mjs';

// ── 1. the decision, as a pure function ──────────────────────────────────────
L('1. the canonicalising decision');
{
  ok('a lowercase symbol redirects to uppercase',
    tickerCanonicalRedirect({ pathname: '/ticker/aapl' }) === '/ticker/AAPL');
  ok('a mixed-case symbol redirects to uppercase',
    tickerCanonicalRedirect({ pathname: '/ticker/AaPl' }) === '/ticker/AAPL');
  // ⚠️ THE CASE THAT MUST RETURN NOTHING. If a canonical URL produced a redirect, every ticker page
  // on the site would be an infinite loop — and it would be a loop that the ISR cache then stored.
  ok('⚠️ an already-canonical symbol does NOT redirect',
    tickerCanonicalRedirect({ pathname: '/ticker/AAPL' }) === null);
  ok('a dotted share class is canonicalised, not rewritten',
    tickerCanonicalRedirect({ pathname: '/ticker/brk.b' }) === '/ticker/BRK.B');
  ok('a hyphenated preferred is canonicalised, not rewritten',
    tickerCanonicalRedirect({ pathname: '/ticker/bac-pl' }) === '/ticker/BAC-PL');
  ok('a digit-bearing symbol survives', tickerCanonicalRedirect({ pathname: '/ticker/bf.a' }) === '/ticker/BF.A');

  // ⚠️ NO REDIRECT CHAINS. Feeding the answer back in must be a no-op, or a crawler walks a chain.
  for (const raw of ['aapl', 'AaPl', 'brk.b', 'bac-pl']) {
    const to = tickerCanonicalRedirect({ pathname: `/ticker/${raw}` });
    ok(`${raw}: the target is itself canonical`,
      !!to && tickerCanonicalRedirect({ pathname: to.split('?')[0] }) === null);
  }
}

// ── 2. tabs ──────────────────────────────────────────────────────────────────
L('2. real tabs survive the hop, nothing else does');
{
  for (const t of [...TICKER_TABS].filter((t) => t !== 'overview' && tickerTabEnabled(t))) {
    ok(`tab=${t} preserved`, tickerCanonicalRedirect({ pathname: '/ticker/aapl', tab: t }) === `/ticker/AAPL?tab=${t}`);
  }
  ok('overview is dropped (the default view is not a second URL)',
    tickerCanonicalRedirect({ pathname: '/ticker/aapl', tab: 'overview' }) === '/ticker/AAPL');
  for (const junk of ['', ' ', 'TAB', 'news;drop', '../../etc', 'insider ', null, undefined, '__proto__']) {
    ok(`tab=${JSON.stringify(junk)} dropped`,
      tickerCanonicalRedirect({ pathname: '/ticker/aapl', tab: junk }) === '/ticker/AAPL');
  }
  // ⚠️ A TAB THAT IS SWITCHED OFF LANDS ON OVERVIEW, not on an empty panel. This is the guarantee
  // verify-feature-availability.mjs also pins, from the other side.
  const disabled = [...TICKER_TABS].filter((t) => t !== 'overview' && !tickerTabEnabled(t));
  for (const t of disabled) {
    ok(`⚠️ disabled tab=${t} does not survive`,
      tickerCanonicalRedirect({ pathname: '/ticker/aapl', tab: t }) === '/ticker/AAPL');
  }
  if (!disabled.length) ok('(no tab is currently switched off — the rule is still asserted above)', true);
}

// ── 3. what must be left to the page ─────────────────────────────────────────
L('3. what middleware must NOT answer');
{
  // ⚠️ A SEGMENT NO SYMBOL CAN BE READ FROM IS A 404 ON THE BRANDED PAGE. Answering it here would
  // either invent a target or turn a 404 into a redirect, and the 404 is deliberate: an arbitrary
  // string must not look like a security.
  for (const junk of ['', '-', '.', 'a'.repeat(11), 'AAPL!', 'AA PL', 'aa/pl']) {
    ok(`⚠️ /ticker/${JSON.stringify(junk)} is left to the page`,
      tickerCanonicalRedirect({ pathname: `/ticker/${junk}` }) === null);
  }
  ok('a malformed percent-escape is left to the page',
    tickerCanonicalRedirect({ pathname: '/ticker/%E0%A4%A' }) === null);
  for (const p of ['/', '/insiders', '/news', '/ticker', '/tickers/aapl', '/ticker/aapl/', '/ticker/aapl/news']) {
    ok(`${p} is not this route`, tickerCanonicalRedirect({ pathname: p }) === null);
  }
  for (const bad of [null, undefined, 42, {}, []]) {
    ok(`a ${typeof bad} pathname is refused`, tickerCanonicalRedirect({ pathname: bad }) === null);
  }
  ok('no argument at all is refused', tickerCanonicalRedirect() === null);

  // ⚠️ A GUARD NO BEHAVIOUR CAN CURRENTLY DISTINGUISH, KEPT ANYWAY, PINNED IN SOURCE.
  // A mutation run deleted the one-segment shape check and every assertion above stayed green:
  // today the grammar does the work, because normalizeSymbol refuses a slash and
  // /ticker/aapl%2Fnews decodes to exactly the same refusal. It stays because what makes it
  // redundant lives in ANOTHER FILE. The day a symbol is allowed to contain a slash, this is the
  // line that keeps /ticker/a/b from being read as one symbol — and source is the only place that
  // can hold a guard whose whole value is in a change that has not happened yet.
  ok('the one-segment shape check is still there', /rest\.includes\(\'\/\'\)/.test(SRC(MOD)));
}

// ── 4. one definition, not two ───────────────────────────────────────────────
L('4. the grammar is reused, not re-implemented');
{
  const mod = SRC(MOD);
  ok('it imports normalizeSymbol and tickerPath from the grammar module',
    /import \{ normalizeSymbol, tickerPath \} from '\.\/ticker-symbol\.mjs'/.test(mod));
  ok('it imports tickerTabEnabled from the availability module',
    /import \{ tickerTabEnabled \} from '\.\/feature-availability\.mjs'/.test(mod));
  // ⚠️ EDGE-SAFE BY CONSTRUCTION. This module is imported by middleware, which runs on the edge
  // runtime: a database client, `server-only`, or anything from node: would break every request on
  // the site, not just a ticker page.
  ok('it imports canonicalSymbol from the verified alias table',
    /import \{ canonicalSymbol \} from '\.\/ticker-alias\.mjs'/.test(mod));
  /**
   * ⚠️ EDGE-SAFE TRANSITIVELY, WHICH IS WHAT THE ALLOW-LIST WAS STANDING IN FOR.
   *
   * This used to assert `imports.length === 2` against two names. That is a proxy for the real
   * property — middleware runs on the edge runtime, so a database client, `server-only` or any
   * `node:` builtin reachable from here breaks EVERY request on the site — and the proxy went red
   * when a third pure module was added while the property itself was untouched. Worse, it would
   * have stayed green if one of the two allowed modules had later grown a `node:` import.
   *
   * So the check now follows the imports one level and tests each file, which is the claim.
   */
  const imports = [...noComments(mod).matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  ok('⚠️ every import is a local, relative module',
    imports.length > 0 && imports.every((i) => i.startsWith('./')), imports.join(' '));
  const unsafe = /server-only|from 'node:|require\('node:|@neondatabase|drizzle|process\.env\.DATABASE_URL/;
  ok('⚠️ no database, no server-only, no node builtins', !unsafe.test(mod));
  // ⚠️ A MODULE THIS CANNOT READ IS A FAILURE, NOT A SKIP. The first version of this resolved the
  // relative import against the wrong base, every read threw, the catch swallowed it and the
  // assertion passed green while testing nothing — verified by planting a `@neondatabase/serverless`
  // import in ticker-alias.mjs and watching it stay green. SRC takes repo-relative paths, so the
  // import has to be resolved against the module's own directory first.
  const dir = MOD.slice(0, MOD.lastIndexOf('/') + 1);
  const unreadable = [];
  const dirty = imports.filter((i) => {
    try { return unsafe.test(SRC(dir + i.replace(/^\.\//, ''))); }
    catch { unreadable.push(i); return false; }
  });
  ok('⚠️ every import was actually read, or this assertion is testing nothing',
    unreadable.length === 0, unreadable.join(' '));
  ok('⚠️ ...and none of its imports drags one in either',
    dirty.length === 0, dirty.join(' '));
  // The symbol rules live in one place. A second regex here is how the two come to disagree about
  // what a symbol is — which is the whole reason verify-ticker-urls.mjs could stay unchanged.
  ok('⚠️ it does not carry its own idea of a valid symbol',
    !/A-Z0-9/.test(noComments(mod).replace(/const PREFIX[^\n]*/, '')));
}

// ── 5. the page is cacheable, and stays cacheable ────────────────────────────
L('5. the page is cacheable, and stays cacheable');
{
  const page = SRC(PAGE);
  // ⚠️ A LITERAL. Next's static analysis accepts an imported identifier here and then SILENTLY
  // IGNORES it — the exact trap the homepage work hit with HOME_CACHE_SECONDS.
  ok('⚠️ revalidate is exported as a numeric literal', /^export const revalidate = \d+;$/m.test(page));
  const n = Number((page.match(/^export const revalidate = (\d+);$/m) || [])[1]);
  ok('revalidate matches the six-hour window of the bundle it renders from', n === 21600);
  // ⚠️ AND THE LINE THAT ACTUALLY TURNED THE CACHE ON. `revalidate` by itself was measured to do
  // nothing at all: no dynamicRoutes entry, route printed `ƒ`, second request still no-store. A
  // dynamic segment joins the incremental cache only once generateStaticParams exists. It looks
  // like dead code, which is exactly why it needs an assertion and a mutation.
  ok('⚠️ generateStaticParams exists', /export async function generateStaticParams\(\)/.test(page));
  ok('⚠️ …and returns an empty list, so the build does not render ~19,750 pages',
    /export async function generateStaticParams\(\) \{ return \[\]; \}/.test(page));
  ok('the page does not enumerate the symbol universe at build time',
    !/knownSymbols/.test(noComments(page)));

  // The built manifest is the build’s own answer to the same question, so read it when there is one.
  try {
    const man = JSON.parse(readFileSync(new URL('../.next/prerender-manifest.json', import.meta.url), 'utf8'));
    ok('⚠️ the build registers /ticker/[symbol] as an incrementally cached route',
      Object.keys(man.dynamicRoutes || {}).includes('/ticker/[symbol]'));
  } catch {
    ok('(no build on disk — the manifest assertion is skipped, not passed)', true);
  }
  // ⚠️ THE ONE LINE THE WHOLE FIX DEPENDS ON. Reading searchParams anywhere in this file opts the
  // route out of static rendering for EVERY request, including the ones that never redirect.
  ok('⚠️ the page does not read searchParams', !/searchParams/.test(noComments(page)));
  // The backstop now canonicalises the share-class spelling as well as the casing, so it compares
  // against canonicalSymbol(sym) rather than sym. Still one 308, still from the page.
  ok('the backstop 308 is still there',
    /if \(raw !== canonicalSym\) permanentRedirect\(tickerPath\(canonicalSym\)\);/.test(page));
  ok('a malformed segment is still a 404', /if \(!sym\) notFound\(\);/.test(page));

  // ⚠️ THE RENDER IS NOW SHARED BETWEEN VISITORS, so anything per-viewer in it would be served to
  // the wrong person. This is the same argument that made the homepage shareable.
  const clean = noComments(page);
  for (const api of ['auth(', 'cookies(', 'headers(', 'currentUser(']) {
    ok(`⚠️ no ${api}) in the cached render`, !clean.includes(api));
  }
  ok('only the public half of the bundle still crosses to the client',
    /ssr=\{view\}/.test(page) && /bundle\?\.public/.test(page));
  // ⚠️ AND NO PER-VIEWER DATA SOURCE IS EVEN IMPORTED. The copy on this page legitimately
  // contains the words "Stock Price" and "stock quote" — what must not be here is a module that
  // resolves either one for a particular person, because the render is now shared.
  const serverImports = [...clean.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  ok('⚠️ no entitlement or quote module is imported into the shared render',
    !serverImports.some((i) => /entitlement|quotes?$|market-data|pricing/.test(i)));
}

// ── 6. the redirect answers before Clerk ─────────────────────────────────────
L('6. middleware order');
{
  const mw = SRC(MW);
  ok('middleware imports the decision', /tickerCanonicalRedirect/.test(mw));
  ok('it reads the tab from the query string', /searchParams\.get\('tab'\)/.test(mw));
  ok('⚠️ the 308 is permanent, not temporary', /NextResponse\.redirect\(new URL\(to, req\.url\), 308\)/.test(mw));
  const clean = noComments(mw);
  const atRedirect = clean.indexOf('tickerCanonicalRedirect(');
  const atClerk = clean.indexOf('withClerk(req');
  // ⚠️ ORDER IS THE POINT. The decision is a pure function of the URL — no session, no cookie, no
  // network — so it must not be able to fail because Clerk did. A missing or domain-locked
  // CLERK_SECRET_KEY makes clerkMiddleware throw on every path, which is exactly what happens on a
  // developer machine, and the ticker redirect has to keep working through it.
  ok('⚠️ the ticker redirect is decided BEFORE clerkMiddleware runs',
    atRedirect > 0 && atClerk > atRedirect);
  ok('clerkMiddleware still handles everything else', /return withClerk\(req, event\);/.test(clean));

  // Nothing about the protected-route behaviour may have changed.
  ok('the protected routes are unchanged', /'\/account\(\.\*\)'/.test(mw) && /'\/watchlist\(\.\*\)'/.test(mw));
  ok('the signed-out redirect still carries path + query',
    /redirect_url', req\.nextUrl\.pathname \+ req\.nextUrl\.search/.test(mw));
  ok('the matcher is unchanged', /\/\(api\|trpc\)\(\.\*\)/.test(mw));
}

// ── 7. nothing unrelated was touched ─────────────────────────────────────────
L('7. what must not have moved');
{
  // ⚠️ BOTH OF THESE WERE PASSING ON PROSE RATHER THAN ON CODE, which is this codebase's recurring
  // assertion bug: a check written as "the word X appears / does not appear in the file" goes green
  // or red for whatever the comments happen to say. The convention here is to write down what was
  // measured and why, so the banned or required token is MORE likely to be in a comment than in the
  // code. Both now read comment-stripped source and test the property instead of the spelling.
  //
  // · the sitemap one asserted /knownSymbols\(\)/ and kept passing after the sitemap moved to
  //   indexableSymbols() — the function name survived only in the note explaining the move, so the
  //   assertion was green while the thing it named had been gone for weeks.
  // · the robots one asserted that the string 'ticker' appears NOWHERE in robots.js. What it means
  //   is that no DISALLOW rule covers a ticker path, and a comment mentioning ticker pages turned
  //   it red on a change that touched no rule at all.
  const sitemapCode = noComments(SRC('src/app/sitemap.js'));
  ok('the sitemap derives its ticker set from the same gate the route indexes on',
    /indexableSymbols\(\)/.test(sitemapCode) && !/knownSymbols\(\)/.test(sitemapCode));
  const robotsCode = noComments(SRC('src/app/robots.js'));
  const disallow = (robotsCode.match(/disallow:\s*\[([\s\S]*?)\]/) || [])[1] || '';
  const rules = [...disallow.matchAll(/'([^']*)'/g)].map((m) => m[1]);
  ok('robots.txt still allows the ticker pages',
    rules.length > 0 && !rules.some((r) => /ticker/i.test(r)), rules.join(' '));
  ok('…and the sub-page path is not disallowed either',
    !rules.some((r) => /insider/i.test(r)), rules.join(' '));
  ok('the self-canonical is still set per symbol',
    /alternates: \{ canonical: url \}/.test(SRC(PAGE)));
  ok('the indexability gate is untouched',
    // ⚠️ THE PROPERTY, NOT THE IDENTIFIER. This pinned the name `isKnownSymbol` and would go red
    // when the route moved to symbolExistence() — the tri-state the soft-404 fix needed — though
    // the gate it guards was intact. What must hold is that the route still asks the existence
    // probe at all, and that the probe still asks security_identity.
    /\b(symbolExistence|isKnownSymbol)\(/.test(SRC(PAGE)) && /EXISTS \(SELECT 1 FROM security_identity/.test(SRC('src/lib/ticker-resolve.server.mjs')));
  ok('the grammar module still has no imports at all',
    !/^import /m.test(SRC('src/lib/ticker-symbol.mjs')));
}

// ── 8. a running server, which is the only real proof ────────────────────────
if (BASE) {
  L(`8. measured against ${BASE}`);
  // ⚠️ TWO VOCABULARIES FOR ONE FACT. `next start` answers Next’s own headers:
  //   s-maxage=3600, stale-while-revalidate=...   +  x-nextjs-cache: MISS|HIT
  // Vercel rewrites them at the edge into:
  //   public, max-age=0, must-revalidate          +  x-nextjs-prerender: 1  +  x-vercel-cache: MISS|HIT
  // Both say the page is cached and shared. Reading only one set makes this section report a
  // regression against production that is not there.
  const head = async (p) => {
    const r = await fetch(BASE + p, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1) CatalystPit-Verify/1.0' } });
    const cc = r.headers.get('cache-control') || '';
    return {
      status: r.status,
      cc,
      noStore: /no-store/.test(cc),
      shared: /s-maxage=\d+/.test(cc) || !!r.headers.get('x-nextjs-prerender'),
      cache: r.headers.get('x-nextjs-cache') || r.headers.get('x-vercel-cache') || '',
      loc: r.headers.get('location') || '',
    };
  };
  // First request populates, second must be served from the cache.
  const first = await head('/ticker/AAPL');
  const second = await head('/ticker/AAPL');
  ok('a canonical ticker page answers 200', first.status === 200 && second.status === 200);
  ok('⚠️ it is no longer private/no-store', !second.noStore);
  ok('⚠️ it is served as a shared, prerendered document', second.shared);
  const hit = /HIT|STALE|PRERENDER/.test(second.cache) || /HIT|STALE|PRERENDER/.test((await head('/ticker/AAPL')).cache);
  // ⚠️ BYPASS IS NOT A FAILURE. It is what the edge answers at a revalidation boundary, so one
  // retry separates "the cache is off" from "the window just turned over".
  ok('⚠️ a repeat of the identical request is served from the cache', hit);
  const low = await head('/ticker/aapl');
  ok('a lowercase URL still 308s', low.status === 308);
  ok('…to the uppercase URL', /\/ticker\/AAPL$/.test(low.loc));

  // ⚠️ THE CACHE IS KEYED BY PATH. If the 308 were cached, these two would have to agree, and one
  // of the two readers would be sent to the wrong tab.
  const a = await head('/ticker/aapl?tab=news');
  const b = await head('/ticker/aapl?tab=insider');
  ok('?tab=news survives the hop', /\/ticker\/AAPL\?tab=news$/.test(a.loc));
  ok('⚠️ ?tab=insider is not answered with the cached news redirect', /\/ticker\/AAPL\?tab=insider$/.test(b.loc));
  const tracked = await head('/ticker/aapl?utm_source=x&ref=y');
  ok('tracking parameters are dropped', /\/ticker\/AAPL$/.test(tracked.loc));

  const nf = await head('/ticker/AA%20PL');
  ok('a malformed symbol is still a 404', nf.status === 404);

  // Nothing else regressed.
  const home = await head('/');
  ok('the homepage is still prerendered', home.status === 200 && home.shared && !home.noStore);
  const ins = await head('/insiders');
  ok('/insiders is still prerendered', ins.status === 200 && ins.shared && !ins.noStore);
}

if (!QUIET) {
  if (failures.length) { console.log('\nFAILED:'); failures.forEach((f) => console.log('  - ' + f)); }
  console.log(`\n${passed} passed, ${failures.length} failed`);
}

// ── mutation run ─────────────────────────────────────────────────────────────
// Green assertions prove nothing until breaking the thing they are about turns them red.
if (MUTATE) {
  const FILES = { PAGE, MW, MOD };
  const originals = Object.fromEntries(Object.values(FILES).map((f) => [f, SRC(f)]));
  const path = (rel) => new URL('../' + rel, import.meta.url);
  const restore = () => { for (const [f, s] of Object.entries(originals)) writeFileSync(path(f), s); };

  const mutations = [
    ['generateStaticParams deleted, which silently un-caches the route', PAGE,
      (s) => s.replace('export async function generateStaticParams() { return []; }', '')],
    ['generateStaticParams enumerates 19,750 symbols at build time', PAGE,
      (s) => s.replace('export async function generateStaticParams() { return []; }',
        "import { knownSymbols } from '../../../lib/ticker-resolve.server.mjs';\nexport async function generateStaticParams() { return (await knownSymbols()).map((symbol) => ({ symbol })); }")],
    ['revalidate removed entirely', PAGE, (s) => s.replace(/export const revalidate = 21600;/, '')],
    ['revalidate is an imported identifier, which Next ignores', PAGE,
      (s) => s.replace('export const revalidate = 21600;', 'const SIX_HOURS = 21600;\nexport const revalidate = SIX_HOURS;')],
    ['revalidate shortened to a value nobody chose', PAGE, (s) => s.replace('= 21600;', '= 60;')],
    ['the page reads searchParams again', PAGE,
      (s) => s.replace('export default async function Page({ params }) {', 'export default async function Page({ params, searchParams }) {\n  const sp = await searchParams;')],
    ['the backstop 308 is deleted', PAGE, (s) => s.replace('if (raw !== sym) permanentRedirect(tickerPath(sym));', '')],
    ['the 404 for a malformed segment is deleted', PAGE, (s) => s.replace('if (!sym) notFound();', '')],
    ['the page resolves auth on the server', PAGE,
      (s) => s.replace('const bundle = await getTickerSeoBundle(sym);', 'const u = await auth();\n  const bundle = await getTickerSeoBundle(sym);')],
    ['eligibility crosses to the client', PAGE, (s) => s.replace('ssr={view}', 'ssr={bundle}')],
    ['the redirect answers AFTER Clerk', MW,
      (s) => s.replace('export default function middleware(req, event) {',
        'export default async function middleware(req, event) {\n  const early = await withClerk(req, event);\n  if (early) return early;')],
    ['the redirect becomes temporary', MW, (s) => s.replace('req.url), 308)', 'req.url), 307)')],
    ['middleware stops reading the tab', MW, (s) => s.replace("tab: req.nextUrl.searchParams.get('tab'),", 'tab: undefined,')],
    ['the protected-route redirect loses its query', MW,
      (s) => s.replace('req.nextUrl.pathname + req.nextUrl.search', 'req.nextUrl.pathname')],
    ['a canonical URL redirects to itself', MOD, (s) => s.replace('if (raw === sym) return null;', '')],
    ['an unreadable segment is redirected instead of 404d', MOD, (s) => s.replace('if (!sym) return null;', 'if (!sym) return PREFIX;')],
    ['a disabled tab survives the hop', MOD, (s) => s.replace('tickerTabEnabled(tab) ? tab : undefined', 'tab')],
    ['deeper paths are treated as symbols', MOD, (s) => s.replace("if (!rest || rest.includes('/')) return null;", 'if (!rest) return null;')],
    ['every path is treated as a ticker path', MOD, (s) => s.replace('!pathname.startsWith(PREFIX)', 'false')],
    ['the module grows its own symbol regex', MOD,
      (s) => s.replace("const sym = normalizeSymbol(raw);", "const sym = /^[A-Z0-9.-]{1,10}$/.test(raw.toUpperCase()) ? raw.toUpperCase() : null;")],
    ['the module reaches for the database', MOD,
      (s) => s.replace("import { tickerTabEnabled } from './feature-availability.mjs';", "import { tickerTabEnabled } from './feature-availability.mjs';\nimport { db } from './db';")],
    ['the percent-decode stops being guarded', MOD,
      (s) => s.replace('try { raw = decodeURIComponent(rest); } catch { return null; }', 'raw = decodeURIComponent(rest);')],
  ];

  let caught = 0;
  console.log('\n── mutations ──');
  for (const [label, file, fn] of mutations) {
    const before = originals[file];
    const after = fn(before);
    if (after === before) { console.log(`  NOT APPLIED  ${label}`); continue; }
    writeFileSync(path(file), after);
    let red = false;
    try {
      execFileSync(process.execPath, [new URL(import.meta.url).pathname.replace(/^\//, ''), '--quiet'], { stdio: 'pipe' });
    } catch { red = true; }
    restore();
    if (red) { caught++; console.log(`  caught       ${label}`); }
    else console.log(`  SURVIVED     ${label}`);
  }
  restore();
  console.log(`\n${caught}/${mutations.length} mutations caught`);
  if (caught !== mutations.length) process.exitCode = 1;
}

if (failures.length) process.exitCode = 1;
