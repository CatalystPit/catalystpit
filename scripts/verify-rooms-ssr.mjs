// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — THE RESEARCH ROOMS PUBLISH THEIR RESEARCH, AND STAY CHEAP AND LICENSED
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ WHAT THIS SUITE IS GUARDING, IN ONE SENTENCE: the rooms behind the front door must publish
// their own research to a reader with no JavaScript, WITHOUT becoming dynamic, WITHOUT baking a
// licensed price into a shared cache, and WITHOUT serving one tier's freshness to everyone.
//
// The measurement it exists to answer, from production on 2026-11-24 as Googlebot with no JS:
//
//     route          words  /ticker links  <time>  tbody
//     /insiders        376              0       0      0
//     /politicians     264              0       0      1   ← a <table> with no rows in it
//     /consensus       163              0       0      0
//     /news            129              0       0      0
//
// Nine of twelve indexable rooms served the column headings and nothing underneath. The data was
// already in the cache and already public.
//
// ⚠️ FOUR KINDS OF ASSERTION, AND THEY ARE NOT INTERCHANGEABLE:
//
//   PUBLICATION  each page must actually read its room and hand the payload to the client, and the
//                client must actually START from it. A reader nobody calls publishes nothing.
//   CACHEABILITY the page must stay prerendered. An uncached fetch in a server component opts the
//                whole route out of static generation — measured twice in this repo — which would
//                mean paying a KV round-trip per visitor to win a crawler benefit. That is the one
//                trade this work is not allowed to make.
//   LICENSING    no price, no quote, no tape in shared HTML; and the FREE end-of-day cutoff on
//                every disclosure read, because cached HTML is served to everyone. An anonymous
//                caller was once served 48 insider rows past the Free cutoff by a route that
//                skipped this predicate.
//   NO SECOND DEFINITION  a rule that now has two callers must have ONE definition. Two copies of
//                NOT_SUPERSEDED is how a retracted filing comes back on one surface after being
//                fixed on the other, and /api/insiders was itself the consumer that got missed.
//
// ⚠️ AND WHAT IT CANNOT CHECK. Whether the rendered HTML contains those rows, and whether React
// KEEPS it, are browser questions. They are answered by driving a real browser against the built
// output — hydration complaints, the row count before the client's fetch returns and again after —
// not by string-matching source. See [[catalystpit-verify-client-rendered]]: the payload being
// right has already proved nothing about the page once in this codebase.

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
// ⚠️ LINE ENDINGS ARE NORMALISED HERE, AND THIS SUITE FAILED WITHOUT IT.
//
// This repo is checked out with core.autocrlf=true, so working-tree files carry CRLF — and several
// assertions below slice a function body with indexOf('\n}\n') to scope a check to one reader.
// Against CRLF that finds nothing, the slice comes back wrong, and the assertion reports a
// regression that is not there. It surfaced after a `git stash` round-trip rewrote these files with
// CRLF: two checks went red while the code they guard was untouched.
//
// It is NOT cosmetic. A check that passes only on an LF checkout is a check that fails for the next
// person on this repo's own default — the same class of defect as the suite that cried wolf against
// production. One normalisation, every assertion covered.
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
// Comments quote the code they explain, so an assertion that greps source must strip them first —
// three times in this repo a check has matched its own explanation and reported a false result.
const code = (rel) => read(rel)
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^[ \t]*\/\/.*$/gm, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

let pass = 0; const fails = [];
const L = (s) => console.log(s);
function ok(label, cond, detail) {
  if (cond) { pass++; L(`  ok    ${label}${detail ? `  — ${detail}` : ''}`); }
  else { fails.push(label); L(`  FAIL  ${label}${detail ? `  — ${detail}` : ''}`); }
}
// Mutation hooks: the harness sets VERIFY_MUTATE to force one assertion to the failing side, so a
// run can prove the assertion is load-bearing rather than vacuously true.
const mut = (k) => (process.env.VERIFY_MUTATE || '').split(',').includes(k);

/**
 * Render CrossSourceBoards to HTML over a given server payload, with no Next runtime and no Clerk.
 *
 * ⚠️ THE COMPONENT IS BUNDLED INSIDE node_modules ON PURPOSE. React stays external so the component
 * shares one React instance with the renderer, and node resolves a bare 'react' specifier only from
 * inside the package tree. Same arrangement verify-home-teaser uses, for the same reason.
 */
async function renderCrossSource(initial) {
  const { build } = await import('esbuild');
  const { renderToString } = await import('react-dom/server');
  const React = (await import('react')).default;
  const { pathToFileURL } = await import('node:url');

  const tmp = path.join(ROOT, 'node_modules', '.cache', 'cp-crosssource');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });

  const nextStub = path.join(tmp, 'next-stub.mjs');
  fs.writeFileSync(nextStub, `
export const useRouter = () => ({ push() {}, replace() {}, refresh() {}, prefetch() {}, back() {} });
export const usePathname = () => '/scan';
export const useSearchParams = () => new URLSearchParams();
export const useParams = () => ({});
export const redirect = () => {};
export const notFound = () => {};
export default {};
`);
  const clerkStub = path.join(tmp, 'clerk-stub.mjs');
  fs.writeFileSync(clerkStub, `
export const SignedIn = () => null;
export const SignedOut = ({ children }) => children ?? null;
export const UserButton = () => null;
export const useAuth = () => ({ isLoaded: true, isSignedIn: false, userId: null });
export const useUser = () => ({ isLoaded: true, isSignedIn: false, user: null });
export const useClerk = () => ({ signOut: async () => {}, openUserProfile: () => {} });
export const ClerkProvider = ({ children }) => children ?? null;
export default {};
`);

  const out = path.join(tmp, 'cross-source-boards.mjs');
  await build({
    entryPoints: [path.join(ROOT, 'src/components/scan/CrossSourceBoards.jsx')],
    bundle: true, format: 'esm', platform: 'node', outfile: out,
    jsx: 'automatic', loader: { '.js': 'jsx' },
    external: ['react', 'react-dom', 'react/jsx-runtime', 'server-only'],
    alias: {
      'next/navigation': nextStub, 'next/link': nextStub, 'next/image': nextStub,
      '@clerk/nextjs': clerkStub,
    },
    logLevel: 'silent', absWorkingDir: ROOT,
  });
  const mod = await import(pathToFileURL(out).href);
  const Boards = mod.default;
  if (typeof Boards !== 'function') throw new Error('CrossSourceBoards is not the default export');
  return renderToString(React.createElement(Boards, { initial }));
}

const srv = code('src/lib/rooms-server.mjs');

// The four rooms this change covers, with the prop each one threads and the client that takes it.
const ROOMS = [
  { route: '/news', page: 'src/app/news/page.jsx', reader: 'readNewsRoom', prop: 'initialData',
    client: 'src/components/NewsFeed.jsx', gated: false },
  { route: '/consensus', page: 'src/app/consensus/page.jsx', reader: 'readConsensusRoom', prop: 'initialBoard',
    client: 'src/app/consensus/ConsensusClient.jsx', gated: false },
  { route: '/insiders', page: 'src/app/insiders/page.jsx', reader: 'readInsidersRoom', prop: 'initialData',
    client: 'src/app/insiders/InsidersClient.jsx', gated: true },
  { route: '/politicians', page: 'src/app/politicians/page.jsx', reader: 'readPoliticiansRoom', prop: 'initialList',
    client: 'src/app/politicians/PoliticiansList.jsx', gated: true },
];

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 1. EVERY ROOM ACTUALLY PUBLISHES ITS RESEARCH ===');
for (const r of ROOMS) {
  const page = code(r.page);
  const client = code(r.client);

  ok(`${r.route} reads its room on the server`,
    mut('unwire') ? false : new RegExp(`${r.reader}\\s*\\(`).test(page)
      && /rooms-server\.mjs/.test(page));

  ok(`…and hands the payload to the client as ${r.prop}`,
    new RegExp(`${r.prop}=\\{`).test(page));

  ok(`…and the client's component signature accepts it`,
    new RegExp(`\\{[^)]*${r.prop}\\s*=\\s*null`).test(client));

  // ⚠️ THE STATE MUST START FROM THE PROP, NOT MERELY RECEIVE IT. A component that takes
  // initialData and still calls useState(null) renders the empty state on the server, which is the
  // original bug wearing the fix's clothes.
  ok(`…and its first state IS that payload, not null`,
    mut('usestatenull') ? false
      : new RegExp(`useState\\(\\s*${r.prop}`).test(client));

  // ⚠️ AND loading MUST NOT START true. Starting in the loading state with a full payload in hand
  // renders a skeleton over research that is already on screen — a visible regression traded for
  // an invisible gain.
  ok(`…and loading starts false when the server answered`,
    mut('loadingtrue') ? false
      : new RegExp(`useState\\(!${r.prop}\\)`).test(client));

  // ⚠️ THE FIRST FETCH MUST NOT RE-ENTER THE LOADING STATE EITHER. Every one of these components
  // refetches on mount, and each announced it with an unconditional setLoading(true) — which blanks
  // the server's rows for the length of a request that returns the same thing.
  ok(`…and the mount refetch does not flash the server render away`,
    mut('flash') ? false : r.route === '/news'
      // The news feed no longer re-enters loading at all. Refreshing is separate from initial load.
      ? !/setLoading\(\s*true\s*\)/.test(client) && /setRefreshing\(true\)/.test(client)
        && /setLoading\(false\)/.test(client)
      : /serverRendered/.test(client));
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 2. THE ROOMS STAY PREREGENERATED, NOT RENDERED PER REQUEST ===');
{
  const m = srv.match(/ROOM_CACHE_SECONDS\s*=\s*(\d+)/);
  ok('rooms-server declares one cache window', !!m, m?.[1]);
  const win = Number(m?.[1]);

  for (const r of ROOMS) {
    const page = code(r.page);
    // ⚠️ A LITERAL, NOT THE IMPORTED CONSTANT. Next statically analyses this export at build time;
    // an imported identifier is accepted and then SILENTLY IGNORED. That is exactly how 19,750
    // ticker pages stayed uncacheable through a deploy whose source looked correct.
    const lit = page.match(/export const revalidate = (\d+);/);
    ok(`${r.route} declares revalidate as a numeric literal`,
      mut('nolit') ? false : !!lit, lit?.[1]);
    ok(`…and it equals ROOM_CACHE_SECONDS`, Number(lit?.[1]) === win);
    ok(`…and the page is not force-dynamic`,
      !/export const dynamic\s*=\s*['"]force-dynamic['"]/.test(page));
  }

  // ⚠️ THE READ ITSELF DECIDES THIS, NOT THE PAGE. `cache: 'no-store'` inside a server component
  // reclassifies the route however the page is declared.
  ok('the KV read is cached for the window, not no-store',
    mut('nostore') ? false
      : /next: \{ revalidate: ROOM_CACHE_SECONDS \}/.test(srv) && !/no-store/.test(srv));

  // ⚠️ THE SAME RULE IN BOTH READERS, ASSERTED ACROSS FILES. lib/home-server.mjs keeps its own copy
  // of this function because verify-home-ssr pins that literal inside it, so the two cannot be
  // merged without failing a suite guarding the live homepage. What can be guaranteed is the RULE,
  // which is the property that actually matters — so it is checked in both files.
  const home = code('src/lib/home-server.mjs');
  ok('⚠️ and home-server follows the identical rule, so the two readers cannot drift',
    /next: \{ revalidate: HOME_CACHE_SECONDS \}/.test(home) && !/no-store/.test(home));

  // A regeneration is not a reader asking a question: it must never trigger derived work.
  ok('a page regeneration never schedules a rebuild',
    !/scheduleRebuild|claimRefreshAttempt/.test(srv));
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 3. NOTHING ABOUT THE VIEWER REACHES A SHARED COPY ===');
{
  // ⚠️ ONE auth() ANYWHERE IN THIS PATH WOULD MAKE EVERY ROOM DYNAMIC *AND* MAKE THE CACHED COPY A
  // LIE. The root layout avoids auth() deliberately so 141 pages can stay static.
  for (const forbidden of ['auth(', 'currentUser', 'cookies(', 'headers(', '@clerk']) {
    ok(`rooms-server never reads the session: no ${forbidden}`,
      mut('session') ? false : !srv.includes(forbidden));
  }
  for (const r of ROOMS) {
    const page = code(r.page);
    ok(`${r.route}'s page reads no session either`,
      !/auth\(|currentUser|cookies\(|headers\(/.test(page));
    // searchParams anywhere in a page opts the whole route out of static rendering, for every
    // request — including the ones that never reach the branch that reads it.
    ok(`…and reads no searchParams`, !/searchParams/.test(page));
  }
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 4. NO LICENSED MARKET DATA IN CACHED PUBLIC HTML ===');
{
  // Prices are resolved per viewer by /api/quotes, which fails closed. Baking one into shared HTML
  // is a licensing decision, and this change does not make it.
  for (const banned of ['ticker_tape', 'market_snapshot', 'api/quotes', 'marketDataAccess', 'isRealtime']) {
    ok(`rooms-server reads no market data: no ${banned}`,
      mut('prices') ? false : !srv.includes(banned));
  }
  // The news reader must say so positively rather than merely omitting it.
  ok('⚠️ and the news reader states that the tape is withheld',
    /tickers: null/.test(srv));
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 5. FREE-TIER FRESHNESS, FROM THE CANONICAL RULE ===');
{
  ok('the cutoff comes from the shared entitlement rules, not a local copy',
    /from '\.\/entitlement-rules\.mjs'/.test(srv) && /eodCutoffIso/.test(srv));

  // ⚠️ 'free' IS THE WHOLE POINT. eodCutoffIso returns null for Pro, meaning NO freshness limit —
  // correct for a Pro request, and a licensing leak in cached public HTML.
  ok("⚠️ and it is resolved for the FREE tier explicitly",
    mut('protier') ? false : /eodCutoffIso\('free'/.test(srv));

  // Every reader over a gated table must pass it. A reader that forgets serves the Pro dataset.
  for (const r of ROOMS.filter((x) => x.gated)) {
    const body = srv.slice(srv.indexOf(`export async function ${r.reader}`));
    const fn = body.slice(0, body.indexOf('\n}\n') + 1);
    ok(`${r.route}'s reader passes the free cutoff`,
      mut('nocutoff') ? false : /cutoff:\s*freeCutoff\(/.test(fn));
  }

  // ⚠️ AND THE STALENESS RUNS IN THE SAFE DIRECTION, WHICH IS WHY A CACHED CUTOFF IS SOUND.
  // The boundary only moves forward, so HTML generated at T and served at T+window shows a SUBSET
  // of what a visitor is entitled to by then. Asserted on the real rule rather than described.
  const { eodCutoffIso } = await import('../src/lib/entitlement-rules.mjs');
  const t0 = Date.parse('2026-11-24T18:00:00Z');
  const later = eodCutoffIso('free', t0 + 7 * 86400000);
  ok('the free cutoff never moves backwards over a week',
    new Date(later) >= new Date(eodCutoffIso('free', t0)));
  const guest = eodCutoffIso("guest", t0);
  ok("shared HTML keeps the guest cutoff and only authenticated feeds use member freshness",
    guest !== null && ["free","pro","elite"].every(t => eodCutoffIso(t, t0) === guest)
    && eodCutoffIso("member", t0) === null);
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 6. ONE DEFINITION, NOT TWO ===');
{
  // /news — the dedupe-then-compose pair.
  const newsRoute = code('src/app/api/news/route.js');
  const river = code('src/lib/news-river.mjs');
  ok('the news river is composed in one module',
    mut('tworiver') ? false
      : /composeRiver\(\{/.test(river) && !/composeRiver\(\{/.test(newsRoute));
  ok('…and both callers go through it',
    /buildNewsRiver/.test(newsRoute) && /buildNewsRiver/.test(srv));
  ok('…and the article display shape is shared, not re-mapped per caller',
    /normalizeArticles/.test(code('src/components/NewsFeed.jsx'))
      && /normalizeArticles/.test(srv)
      && /export function normalizeArticles/.test(code('src/lib/news-feed-view.mjs')));

  // ⚠️ normalizeArticles MUST TAKE THE CLOCK. `mins` is an AGE: computing it twice against two
  // different clocks is a guaranteed hydration mismatch, and a mismatch means React discards the
  // server's HTML while the page still looks correct to a human.
  ok('⚠️ and the article shape takes an explicit clock',
    mut('noclock') ? false
      : /export function normalizeArticles\(stories, \{ now = Date\.now\(\) \} = \{\} \)?/.test(
        code('src/lib/news-feed-view.mjs').replace(/\s+/g, ' ').replace(/ \)/g, ')'),
      ) || /normalizeArticles\(stories, \{ now/.test(code('src/lib/news-feed-view.mjs')));
  ok('…and the page passes one instant for the whole render',
    /now: Date\.now\(\)/.test(code('src/app/news/page.jsx')));

  // /insiders — the row rules.
  const insRoute = code('src/app/api/insiders/route.js');
  const insLib = code('src/lib/insider-queries.mjs');
  for (const name of ['TICKER_IS_A_SYMBOL', 'NOT_SUPERSEDED', 'ROW_VIEWS', 'enrichRows']) {
    ok(`${name} is defined in lib/insider-queries, not in the route`,
      mut('twoinsider') ? false
        : new RegExp(`export (const|async function|function) ${name}`).test(insLib)
          && !new RegExp(`^(const|async function|function) ${name}`, 'm').test(insRoute));
  }
  ok('…and the route imports them rather than keeping a copy',
    /insider-queries\.mjs/.test(insRoute));

  // /politicians — the member list and, critically, the freshness predicate.
  const polRoute = code('src/app/api/politicians/route.js');
  const polLib = code('src/lib/congress-overview.js');
  for (const name of ['ctCut', 'LIST_ORDER', 'listView']) {
    ok(`${name} is defined in lib/congress-overview, not in the route`,
      mut('twocongress') ? false
        : new RegExp(`export (const|async function) ${name}`).test(polLib)
          && !new RegExp(`^(const|async function) ${name}`, 'm').test(polRoute));
  }
  ok('⚠️ and ctCut — a licensing predicate — has exactly one definition',
    (polLib.match(/export const ctCut/g) || []).length === 1
      && !/const ctCut =/.test(polRoute));
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 7. EVERY READER FAILS SOFT, AND null IS NOT [] ===');
{
  for (const r of ROOMS) {
    const body = srv.slice(srv.indexOf(`export async function ${r.reader}`));
    const fn = body.slice(0, body.indexOf('\n}\n') + 1);
    // ⚠️ null MEANS "WE COULD NOT READ THIS" AND [] MEANS "THERE IS NOTHING", WHICH IS A CLAIM
    // ABOUT THE MARKET. A cache outage must cost a crawler the research and never cost a reader
    // the page — the client's own fetch still owns the outcome.
    ok(`${r.reader} returns null on failure, never a throw`,
      mut('failhard') ? false : /catch \{ return null; \}/.test(fn));
    ok(`…and null, not an empty answer, when there is nothing to publish`,
      /\? *[^:]*: null|: null;|return null/.test(fn));
    ok(`…and ${r.route}'s page cannot throw either`,
      /\.catch\(\(\) => null\)/.test(code(r.page)));
  }
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 8. THE BUILD AGREES (if a build is present) ===');
{
  const mf = path.join(ROOT, '.next/prerender-manifest.json');
  if (!fs.existsSync(mf)) {
    L('  --    no build output; run `next build` to include these checks');
  } else {
    const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
    const win = Number(srv.match(/ROOM_CACHE_SECONDS\s*=\s*(\d+)/)?.[1]);
    for (const r of ROOMS) {
      const entry = m.routes?.[r.route];
      ok(`${r.route} is registered as prerendered in the manifest`, !!entry);
      ok(`…with the declared revalidation window`,
        entry?.initialRevalidateSeconds === win, String(entry?.initialRevalidateSeconds));
    }
    // ⚠️ AND THE COMPLETED WORK IS UNTOUCHED. The ticker fix is the one dynamic route that must
    // still be in the incremental cache, and the homepage must still be prerendered.
    ok('⚠️ the ticker ISR fix is still in place', !!m.dynamicRoutes?.['/ticker/[symbol]']);
    ok('⚠️ and the homepage is still prerendered at its own window',
      m.routes?.['/']?.initialRevalidateSeconds === 300);
  }
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 9. /dividends IS CACHED NOW, AND ITS DAY BOUNDARY STILL SELF-HEALS ===');
{
  const page = code('src/app/dividends/page.jsx');
  const client = code('src/app/dividends/DividendsClient.jsx');

  // ⚠️ THIS ROOM WAS NEVER THE RENDERING PROBLEM — IT WAS THE COST. It already served 4,958 words
  // and 298 ticker links to a crawler, more than any other room, and paid four queries and a
  // 300-row render for EVERY request, with x-vercel-cache MISS on an immediate repeat.
  ok('/dividends is no longer force-dynamic',
    mut('forcedynamic') ? false
      : !/export const dynamic\s*=\s*['"]force-dynamic['"]/.test(page));
  const lit = page.match(/export const revalidate = (\d+);/);
  ok('…and declares a revalidation window as a literal', !!lit, lit?.[1]);
  ok('…equal to the other rooms', Number(lit?.[1]) === Number(srv.match(/ROOM_CACHE_SECONDS\s*=\s*(\d+)/)?.[1]));

  // ⚠️ THE ONE THING CACHING BROKE, AND IT HAD TO BE FIXED IN THE CLIENT. `today` is computed at
  // generation time, and DividendsClient deliberately does NOT refetch on mount — "the server
  // already rendered the opening week" — so for up to one window after UTC midnight a cached copy
  // would open on yesterday with nothing to correct it.
  ok('⚠️ the client re-asks when the cached day is no longer today',
    mut('noselfheal') ? false
      : /if \(!first\.current \|\| !initial\?\.from\) return;/.test(client)
        && /if \(today !== initial\.from\) setAnchor\(today\)/.test(client));

  // ⚠️ AND IT MUST NOT CLEAR `first` ITSELF, or the normal path pays a mount fetch it was written
  // to avoid — which is a performance regression introduced by a correctness fix.
  const heal = client.slice(client.indexOf('if (!first.current || !initial?.from) return;'));
  ok('…without clearing the flag that prevents a mount fetch in the normal case',
    !/first\.current = false/.test(heal.slice(0, heal.indexOf('}, [initial?.from]);'))));

  // The calendar stays one URL. A page per day or per ticker is index bloat, and was rejected.
  ok('…and it is still one route, not a URL per day', !fs.existsSync(path.join(ROOT, 'src/app/dividends/[date]')));
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 10. /institutions PUBLISHES THE LOGGED-OUT VIEW, CAPPED EXACTLY AS THE API CAPS IT ===');
{
  const page = code('src/app/institutions/page.jsx');
  const client = code('src/app/institutions/InstitutionsClient.jsx');
  const lib = code('src/lib/institutions-queries.mjs');
  const route = code('src/app/api/institutions/route.js');

  ok('/institutions reads its filings on the server',
    /readInstitutionsRoom\s*\(/.test(page) && /rooms-server\.mjs/.test(page));
  ok('…and hands them to the client', /initialLatest=\{/.test(page));
  ok('…whose first state IS that payload',
    mut('instnull') ? false : /useState\(initialLatest\)/.test(client));
  const lit = page.match(/export const revalidate = (\d+);/);
  ok('…at the shared window, as a literal',
    Number(lit?.[1]) === Number(srv.match(/ROOM_CACHE_SECONDS\s*=\s*(\d+)/)?.[1]), lit?.[1]);

  ok('13F data has no sign-in row limit on the server or API',
    !/\bpublicCap(?:Shared)?\b/.test([lib, route, srv].join(' ')));
  ok('the public filings feed and the directory stay bounded',
    /latestFilings\(25, cutoff\)/.test(srv) && /Math\.min\(100,/.test(route));

  // ⚠️ AND ffRel IS THE LICENSING PREDICATE FOR fund_filings — same rule as ctCut and
  // NOT_SUPERSEDED. One definition, both callers.
  ok('⚠️ ffRel — the 13F freshness boundary — has one definition',
    mut('twoffrel') ? false
      : /export const ffRel/.test(lib) && !/^const ffRel/m.test(route) && /institutions-queries\.mjs/.test(route));
  // ⚠️ AND THE CUTOFF MUST REACH BOTH 13F QUERIES, NOT JUST THE ONE THIS ONCE NAMED. The reader
  // now resolves it into a local and passes it to latestFilings AND latestActivity; an assertion
  // on the first call site alone would have passed while the second served the Pro dataset.
  {
    const body = srv.slice(srv.indexOf('export async function readInstitutionsRoom'));
    const fn = body.slice(0, body.indexOf('\n}\n') + 1);
    ok('…and the server render passes the free cutoff through it',
      mut('instcutoff') ? false
        : /const cutoff = freeCutoff\(/.test(fn)
          && /latestFilings\(25, cutoff\)/.test(fn)
          && /latestActivity\(\{ cutoff \}\)/.test(fn));
  }

  // The reader fails soft like every other.
  ok('readInstitutionsRoom returns null on failure',
    /export async function readInstitutionsRoom[\s\S]*?catch \{ return null; \}/.test(srv));

  // ⚠️ THE ONE THING SERVER-RENDERING THIS ROOM BROKE, AND IT WAS A PRE-EXISTING BUG.
  // LatestActivity shared ONE loading flag across two deliberately independent fetches, so the tab
  // whose data had not arrived fell through to its empty state: "No position changes disclosed in
  // the recent filing window." A claim about the market, made while we had simply not finished
  // asking. Always reachable whenever filings answered first; made certain — and baked into cached
  // HTML — by rendering filings on the server. Each tab must wait for its OWN data.
  ok('⚠️ each tab waits for its own data, so neither states a finding it has not got',
    mut('sharedloading') ? false
      : /const loading = tab === 'activity' \? activity == null : filings == null;/.test(client));
  ok('…and the shared flag that caused it is gone',
    !/const loading = activity == null && filings == null;/.test(client));
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 11. DATED EVIDENCE, FROM ONE IMPLEMENTATION ===');
{
  // ⚠️ AN AGE OR A BARE DATE IS UNREADABLE TO ANYTHING THAT DID NOT FETCH THE PAGE AT THAT MOMENT.
  // The rooms were measured with ZERO <time> elements against the homepage's twenty, on pages whose
  // whole subject is dated SEC disclosures.
  const news = code('src/components/NewsFeed.jsx');
  const newsCard = code('src/components/NewsStoryCard.jsx');
  const ins = code('src/app/insiders/InsidersClient.jsx');

  ok('the news room dates its rows through the shared StoryAge',
    mut('twotime') ? false : /<NewsStoryCard\b/.test(news) && /<StoryAge n=\{n\}/.test(newsCard) && !/<time /.test(news + newsCard));
  ok('…and the insider table dates its filings',
    mut('nodates') ? false : /<time dateTime=\{iso\}>/.test(ins));

  // ⚠️ THE ATTRIBUTE IS EMITTED ONLY WHEN THERE IS A DATE. An invented timestamp is worse than no
  // timestamp, so both implementations fall back to plain text rather than an empty attribute.
  ok('⚠️ neither invents a timestamp when the date is missing',
    /const iso = isoOrNull\(d\);/.test(ins) && /iso \? <time/.test(ins));

  // Build-output check: the HTML must actually carry them.
  const built = path.join(ROOT, '.next/server/app/insiders.html');
  if (!fs.existsSync(built)) L('  --    no build output; run `next build` to include this check');
  else {
    const tags = fs.readFileSync(built, 'utf8').match(/<time[^>]*>/gi) || [];
    const dated = tags.filter((t) => /datetime=/i.test(t)).length;
    // ⚠️ HTML ATTRIBUTE NAMES ARE CASE-INSENSITIVE, so React's `dateTime` serialises as an
    // attribute every parser reads as `datetime` — confirmed in a real browser, where
    // document.querySelectorAll('time[datetime]') finds them. A case-sensitive assertion here
    // would report zero and be wrong.
    ok('the built /insiders HTML carries dated evidence', tags.length > 0 && dated === tags.length,
      `${tags.length} <time>, ${dated} dated`);
  }
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 12. THE SECOND WAVE: SIX MORE ROOMS, ON THE CLOSING BASIS ONLY ===');
//
// ⚠️ THE MARKET-DATA DECISION THIS WAVE IMPLEMENTS, IN THE OWNER'S WORDS: "Guests and search
// crawlers receive licensed previous-session closing prices and publicly distributable historical
// research. Registered Free users receive licensed delayed market data. Pro subscribers receive
// the fastest licensed real-time data. Never put delayed or real-time subscriber-specific data
// into public server-rendered HTML."
//
// So these rooms divide into three kinds and the assertions differ by kind:
//   NO PRICES AT ALL  /markets (catalyst board), /fear-greed (a computed index)
//   CLOSING BASIS     /heatmap movers, /scan boards, /screener rows
//   DISCLOSURE ONLY   the institutional activity feed (13F position changes)
const WAVE2 = [
  { route: '/markets', page: 'src/app/markets/page.jsx', reader: 'readMarketsRoom',
    prop: 'initialSnap', client: 'src/app/markets/MarketsClient.jsx' },
  { route: '/fear-greed', page: 'src/app/fear-greed/page.jsx', reader: 'readFearGreedRoom',
    prop: 'initialData', client: 'src/app/fear-greed/FearGreedClient.jsx' },
  { route: '/heatmap', page: 'src/app/heatmap/page.jsx', reader: 'readMoversRoom',
    prop: 'initialMovers', client: 'src/app/heatmap/MarketHeatmapClient.jsx' },
  { route: '/scan', page: 'src/app/scan/page.jsx', reader: 'readScanRoom',
    prop: 'initialBoards', client: 'src/app/scan/ScanClient.jsx' },
  { route: '/screener', page: 'src/app/screener/page.jsx', reader: 'readScreenerRoom',
    prop: 'initialData', client: 'src/app/screener/ScreenerClient.jsx' },
];
{
  const win = Number(srv.match(/ROOM_CACHE_SECONDS\s*=\s*(\d+)/)?.[1]);
  for (const r of WAVE2) {
    const page = code(r.page);
    const client = code(r.client);
    ok(`${r.route} reads its room on the server`,
      mut('unwire2') ? false : new RegExp(`${r.reader}\\s*\\(`).test(page) && /rooms-server\.mjs/.test(page));
    ok(`…and hands it to the client as ${r.prop}`, new RegExp(`${r.prop}=\\{`).test(page));
    ok(`…whose first state IS that payload`,
      mut('usestatenull2') ? false
        : new RegExp(`useState\\(\\s*${r.prop}`).test(client)
          || new RegExp(`initial: ${r.prop}`).test(client));
    const lit = page.match(/export const revalidate = (\d+);/);
    ok(`…at the shared window, as a literal`, Number(lit?.[1]) === win, lit?.[1]);
    ok(`…and reads no session and no searchParams in the page`,
      !/auth\(|currentUser|cookies\(|headers\(|searchParams/.test(page));
  }

  // ⚠️ THE ENTITLEMENT OVERRIDE CAN ONLY NARROW, AND THAT IS THE WHOLE SAFETY ARGUMENT FOR /scan.
  // loadScanContext used to resolve callerHasRealtime() unconditionally; a cached page has no
  // caller, so it STATES the unentitled view instead. `=== false` is the entire gate: any other
  // value falls through to the real resolution, so no caller can grant itself realtime.
  const sp = code('src/lib/scan/board-payload.js');
  ok('⚠️ the scan entitlement override narrows and can never widen',
    mut('widenscan') ? false
      : /const realtime = stated === false \? false : await callerHasRealtime\(\);/.test(sp));
  ok('…and the server render states it rather than resolving one',
    /buildAllScanBoards\(\{ realtime: false \}\)/.test(srv));

  // ⚠️ THE MARKETS READER MUST NAME ITS KEYS RATHER THAN SPREAD THE BLOB, AND THIS ASSERTION
  // EXISTS BECAUSE A REAL MUTATION SLIPPED PAST THE SUITE. The reader's own comment claims that
  // naming the four arrays makes "no market data" STRUCTURAL rather than a promise — but spreading
  // `...snap` alongside them passed every check, and a future pit_snapshot that gains a `tape` or a
  // `marketSnap` would then publish prices into cached HTML on the next cron deploy. A claim in a
  // comment that nothing enforces is just a hope.
  const marketsFn = (() => {
    const b = srv.slice(srv.indexOf('export async function readMarketsRoom'));
    return b.slice(0, b.indexOf('\n}\n') + 1);
  })();
  ok('⚠️ the markets reader names its keys and never spreads the snapshot',
    mut('spreadsnap') ? false
      : /catalysts: pick\(snap\.catalysts\)/.test(marketsFn) && !/\.\.\.snap/.test(marketsFn));

  // ⚠️ AND THE MOVERS PATH IS EOD BY CONSTRUCTION, NOT BY A LABEL. marketMovers with realtime
  // false takes completedSessionMovers and makes no vendor call at all.
  ok('⚠️ the heatmap movers are read on the completed-session path',
    mut('rtmovers') ? false : /marketMovers\(\{ realtime: false, limit: 10 \}\)/.test(srv));
  ok('…and a non-eod freshness is refused outright rather than rendered',
    /if \(m\.freshness && m\.freshness !== 'eod'\) return null;/.test(srv));

  // ⚠️ THE SCREENER'S DEFAULT SORT MUST EQUAL THE CLIENT'S OWN useState DEFAULT, or the server
  // renders one ranking and the browser's first render produces another — a hydration mismatch,
  // which means React discards the server's HTML and the crawler's copy is the unchecked one.
  const sortLib = code('src/lib/screener-page.mjs').match(/SCREENER_DEFAULT_SORT = '([^']+)'/)?.[1];
  const sortClient = code('src/app/screener/ScreenerClient.jsx').match(/useState\('([a-zA-Z0-9]+)'\);\s*$/m);
  ok('⚠️ the screener server render opens on the same sort the client does',
    mut('sortdrift') ? false
      : sortLib === 'insiderNet90d' && /useState\('insiderNet90d'\)/.test(code('src/app/screener/ScreenerClient.jsx')),
    `lib=${sortLib}`);
  void sortClient;

  // ⚠️ AND THE BAILOUT THAT COST THAT PAGE ITS ENTIRE RENDER MUST NOT COME BACK. useSearchParams
  // makes Next bail the nearest Suspense boundary out of static rendering; with fallback={null}
  // around this component the boundary emitted NOTHING, which is the whole explanation for the four
  // words /screener served. It was read once, in a mount effect, where the browser's own URL does.
  ok('⚠️ /screener does not re-acquire the static-render bailout',
    mut('bailout') ? false : !/useSearchParams/.test(code('src/app/screener/ScreenerClient.jsx')));

  // Every indexable room needs exactly one h1. Two had NONE.
  for (const f of ['src/app/screener/ScreenerClient.jsx', 'src/app/fear-greed/FearGreedClient.jsx']) {
    ok(`${f.split('/').slice(-1)[0]} has a heading element at all`,
      mut('noh1') ? false : /<h1/.test(code(f)));
  }
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 13. ⚠️ NO DELAYED OR REAL-TIME DATA IN ANY CACHED PAGE ===');
{
  const dir = path.join(ROOT, '.next/server/app');
  if (!fs.existsSync(dir)) {
    L('  --    no build output; run `next build` to include these checks');
  } else {
    // ⚠️ THIS IS THE ASSERTION THE WHOLE WAVE TURNS ON, AND IT IS MADE AGAINST THE RENDERED BYTES
    // RATHER THAN THE SOURCE. Reading the readers tells you what was intended; reading the HTML
    // tells you what shipped. A prerendered page is served to everyone, so a single `delayed` or
    // `realtime` freshness marker in one is a licensing fault, not a cosmetic one.
    const ROOMS_HTML = ['index', 'markets', 'heatmap', 'fear-greed', 'scan', 'screener',
      'institutions', 'insiders', 'politicians', 'news', 'consensus', 'dividends'];
    let bad = [];
    let eodSeen = 0;
    for (const r of ROOMS_HTML) {
      const f = path.join(dir, r + '.html');
      if (!fs.existsSync(f)) continue;
      const h = fs.readFileSync(f, 'utf8');
      // The freshness markers as they appear in a serialized payload, in either quoting style.
      const rt = (h.match(/freshness[\\"':]{1,8}realtime/gi) || []).length;
      const dl = (h.match(/freshness[\\"':]{1,8}delayed/gi) || []).length;
      eodSeen += (h.match(/freshness[\\"':]{1,8}eod/gi) || []).length;
      if (rt || dl) bad.push(`${r}(realtime:${rt} delayed:${dl})`);
    }
    ok('⚠️ no prerendered room carries a realtime or delayed freshness marker',
      mut('leak') ? false : bad.length === 0, bad.join(' ') || 'none');
    // ⚠️ AND THE ABSENCE MUST NOT BE BECAUSE NOTHING IS LABELLED AT ALL. A page with no freshness
    // anywhere would pass the check above while telling a reader nothing about what they are
    // looking at — so at least one room must positively carry the completed-session label.
    ok('…and the closing basis IS positively labelled, not merely unlabelled',
      mut('nolabel') ? false : eodSeen > 0, `${eodSeen} eod markers`);
  }
}

L('\n=== 14. ⚠️ THE CROSS-SOURCE VIEWS ARRIVE WITH THE PAGE, NOT AFTER IT ===');
{
  // The same defect the three price boards were fixed for, on a section added after that work: six
  // screens of named companies and their contributing sources rendered only after JavaScript, so a
  // crawler on a priority room saw a heading with nothing under it, and a reader saw "Reading the
  // evidence board…" over content the page could have carried.
  const page = code('src/app/scan/page.jsx');
  const client = code('src/app/scan/ScanClient.jsx');
  const cross = code('src/components/scan/CrossSourceBoards.jsx');
  const win = Number(srv.match(/ROOM_CACHE_SECONDS\s*=\s*(\d+)/)?.[1]);

  ok('the page reads the views on the server', /readCrossSourceViews\(\)/.test(page));
  ok('⚠️ …in parallel with the boards, each falling back on its own',
    mut('serial') ? false
      : /Promise\.all\(\[[\s\S]*readScanRoom\(\)\.catch[\s\S]*readCrossSourceViews\(\)\.catch/.test(page));
  // The handover is two hops and they live in two files: the page passes the prop, the client
  // forwards it. The first version of this looked for both in the client and went red on correct
  // code — a test that reports on where it looked rather than on what shipped.
  ok('…and hands them to the client', /initialCrossSource=\{initialCrossSource\}/.test(page)
    && /initialCrossSource = null/.test(client)
    && /<CrossSourceBoards initial=\{initialCrossSource\}/.test(client));
  ok('⚠️ the component does not open in a loading state over a server payload',
    mut('crossflash') ? false : /loading: !initial/.test(cross) && /data: initial/.test(cross));
  // ⚠️ A FAILED REFRESH MUST NOT DELETE A GOOD BOARD. Replacing the payload with null on a later
  // error turns rows that are already correct and on screen into an error message.
  ok('⚠️ …and a failed refresh keeps the rows it already has',
    mut('dropdata') ? false : /s\.data\s*\?\s*\{ \.\.\.s, loading: false \}/.test(cross));

  // ⚠️ CACHED AT THE SHARED WINDOW, AND LEGITIMATELY SHARED. Every figure in this payload is a
  // public disclosure or a completed-session volume from our own candles — no quote, no snapshot,
  // no entitlement resolution — which is exactly why it may be baked into a page everyone reads.
  // Section 13 checks the rendered bytes for a freshness marker that would prove otherwise.
  ok('the server read is cached at the shared room window',
    /\['scan-cross-source'\]/.test(srv)
    && /revalidate: ROOM_CACHE_SECONDS, tags: \['scan-cross-source'\]/.test(srv), String(win));
  ok('⚠️ and resolves no entitlement and no quote on that path',
    !/callerHasRealtime|getQuotes|movementSnapshot/.test(code('src/lib/scan/cross-source-data.js')));
  // ⚠️ THE SERVER COPY IS SMALLER THAN THE CLIENT'S, ON PURPOSE AND BY MEASUREMENT. Six views at 15
  // rows serialise to 142.7 KB of flight data inside a 421.8 KB page, for five views the reader
  // cannot see on first paint; at 6 rows it is 59.5 KB. The client refetches the full set on
  // hydration, so the only thing the smaller copy costs is rows nobody has scrolled to yet.
  const ssrRows = Number(srv.match(/SSR_ROWS_PER_VIEW = (\d+)/)?.[1]);
  const clientRows = Number(cross.match(/cross-source\?limit=(\d+)/)?.[1]);
  ok('⚠️ the prerendered copy carries fewer rows than the client fetches',
    mut('fatssr') ? false : ssrRows > 0 && clientRows > 0 && ssrRows < clientRows,
    `ssr ${ssrRows} vs client ${clientRows}`);
  ok('…and still enough of them to index', ssrRows >= 5, String(ssrRows));
  ok('a degraded read renders nothing rather than an empty finding',
    /if \(!out \|\| out\.degraded\) return null/.test(srv.slice(srv.indexOf('readCrossSourceViews'))));

  // The rendered bytes, when a build is present: the section and its view names are in the HTML
  // whatever the board held, because they are the component's own chrome.
  const xhtml = path.join(ROOT, '.next/server/app/scan.html');
  if (!fs.existsSync(xhtml)) L('  --    no build output; run `next build` to include the byte check');
  else {
    const h = fs.readFileSync(xhtml, 'utf8');
    ok('⚠️ the section heading is in the prerendered HTML', /CROSS-SOURCE EVIDENCE/.test(h));
    const views = ['Independent sources agree', 'Independent sources disagree', 'Newly disclosed'];
    ok('…along with the view names a crawler can read',
      views.every((v) => h.includes(v)), views.filter((v) => !h.includes(v)).join(', ') || 'all present');
  }

  // ── THE ROW-LEVEL DISCLOSURE, FROM A DETERMINISTIC FIXTURE ──────────────────────────────────
  //
  // ⚠️ THIS ASSERTION USED TO READ THE BUILD'S BYTES, AND WAS REALLY A TEST OF THE BUILD MACHINE.
  // `an absence of filings` appears only once a ROW is on the board, and the board is a KV-cached
  // read of the published evidence: present in a local build, absent in CI, which has no KV binding
  // and a least-privilege role that cannot assemble one. So green meant "this machine held
  // production configuration" and red said nothing about the product — and handing CI a KV
  // credential to turn it green would have been buying a pass rather than earning one.
  //
  // What it should have asked is whether THE SHIPPED COMPONENT prints the sentence beside a named
  // absence. That is answered here by rendering it over a payload from the shipped builders —
  // crossSourceRow and buildCrossViews, with one disclosure family deliberately inactive — with no
  // database, no KV and no build. The preview check below asks the remaining question, of the
  // deployment rather than of the local .next directory.
  {
    const { crossSourceRow, buildCrossViews, CROSS_VIEWS } = await import('../src/lib/scan/cross-source.mjs');
    const fam = (o) => ({ trend: 'STABLE', descriptor: null, evidenceCount: 1, reasons: [], dates: {}, ...o });
    const insiders = fam({ family: 'insiders', label: 'Insiders', state: 'POSITIVE', active: true });
    const institutions = fam({ family: 'institutions', label: 'Institutions', state: 'POSITIVE', active: true });
    const row = crossSourceRow({
      ticker: 'FIXT',
      canonical: {
        state: 'POSITIVE_ALIGNMENT', stateLabel: 'Positive alignment', confidence: 'High',
        why: ['two independent sources'], coverage: { active: 2, total: 4 },
        drivers: [insiders, institutions], opposition: [], minorContrary: [], mixedFamilies: [],
        families: [
          insiders, institutions,
          // ⚠️ THE WHOLE POINT OF THE FIXTURE: a family that filed NOTHING. It must be printed as a
          // named gap with its reason, not omitted for a reader to mistake for agreement.
          fam({ family: 'congress', label: 'Congress', state: 'INACTIVE', active: false,
            inactiveReason: 'no disclosures in window' }),
          fam({ family: 'structure', label: 'Price structure', state: 'MIXED', active: false }),
        ],
      },
    }, { relVol: 2.4, relVolSession: '2026-12-18' });
    ok('the fixture row is built by the shipped row builder', !!row && row.gaps.length > 0,
      row ? `${row.gaps.length} gap(s)` : 'crossSourceRow returned null');

    const views = buildCrossViews([row], { limit: 15 });
    ok('…and qualifies for the first view, so the board is not empty by construction',
      (views[CROSS_VIEWS[0].id]?.rows || []).length === 1,
      `${views[CROSS_VIEWS[0].id]?.rows?.length ?? 0} rows on ${CROSS_VIEWS[0].id}`);

    const raw = await renderCrossSource({ views });
    // ⚠️ REACT'S TEXT SEPARATORS ARE REMOVED BEFORE ANY SENTENCE IS MATCHED. A server render emits
    // `<!-- -->` between a literal and an interpolation, so the gap line arrives as
    // `No current evidence from <!-- -->Congress<!-- --> — an absence of filings`. The first version
    // of this check read the sentence straight out of the markup and went red on correct output —
    // the same mistake as an assertion that pins a spelling. The separators are markup, not text.
    const html = raw.replace(/<!-- -->/g, '');
    ok('⚠️ the section heading renders without any configuration at all',
      /CROSS-SOURCE EVIDENCE/.test(html));
    ok('…and every view name is offered', CROSS_VIEWS.every((v) => html.includes(v.label)),
      CROSS_VIEWS.filter((v) => !html.includes(v.label)).map((v) => v.id).join(', ') || 'all present');
    ok('…and the server payload is rendered rather than a loading state',
      html.includes('FIXT') && !/Reading the evidence board/.test(html));
    // ⚠️ THE GAP MUST NAME THE FAMILY AND CARRY THE DISCLAIMER, in one sentence. Printing the name
    // without the disclaimer invites "Congress is out" to be read as a view about the company;
    // printing the disclaimer without the name tells a reader nothing they can check.
    ok('⚠️ …and the absence-is-not-evidence sentence travels with the row',
      mut('nogapline') ? false
        : /No current evidence from Congress — an absence of filings, not a view about the company\./.test(html));
  }

  // ── AND THE DEPLOYMENT ITSELF, WHEN ONE IS GIVEN ────────────────────────────────────────────
  //
  // The fixture proves the component. Only the served page proves the deployment, and that is what
  // the old byte check was reaching for; it just looked in .next instead of over the wire.
  if (!process.env.PREVIEW_URL) {
    L('  --    PREVIEW_URL unset — the served /scan is NOT checked here. A declared skip, not a pass.');
  } else {
    const url = new URL('/scan', process.env.PREVIEW_URL).href;
    let body = '', status = 0;
    // A fresh deployment's first request can land on a cold lambda; three attempts over six seconds
    // outlast that window without hiding a repeatable fault.
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(url, { headers: { 'user-agent': 'catalystpit-verify' } });
        status = res.status; body = await res.text();
        if (res.ok) break;
      } catch (e) { status = 0; body = String(e.message || e); }
      if (i < 2) await new Promise((r) => setTimeout(r, 3000));
    }
    ok(`the served /scan answers 200 (${url})`, status === 200, `status ${status}`);
    if (status === 200) {
      ok('⚠️ the served page carries the cross-source section', /CROSS-SOURCE EVIDENCE/.test(body));
      ok('⚠️ …with rows in the served bytes, not after JavaScript', /Open evidence/.test(body));
      ok('⚠️ …and the absence-is-not-evidence sentence beside them',
        /an absence of filings/.test(body));
    }
  }
}

// ───────────────────────────────────────────────────────────────────────────
L('\n=== 15. /POLITICIANS PUBLISHES ITS CONGRESS RESEARCH, NOT THE WORD "Loading." ===');
//
// ⚠️ THE ROSTER WAS NEVER THE PROBLEM. Measured on production as Googlebot: 4,184 words and 209
// member links — and ZERO ticker links, ZERO <time> elements and ZERO <h2> elements, with the word
// "Loading." five times. The member list was server-rendered by section 1 above; the three
// discovery panels and the transactions table were not, so the only research a crawler could read
// on a page titled "Congress Stock Trades" was a directory of names.
{
  const page = code('src/app/politicians/page.jsx');
  const list = code('src/app/politicians/PoliticiansList.jsx');
  const ov = code('src/app/politicians/CongressOverview.jsx');
  const ovRaw = read('src/app/politicians/CongressOverview.jsx');
  const route = code('src/app/api/congress-overview/route.js');
  const lib = code('src/lib/congress-overview.js');

  ok('the page reads the overview room on the server',
    mut('noovroom') ? false : /readCongressOverviewRoom\s*\(/.test(page));
  ok('…settled independently of the roster, so one failure does not cost the other',
    /Promise\.all\(\[/.test(page) && /readPoliticiansRoom/.test(page));
  ok('…and threaded to the panel through the list',
    /initialOverview=\{/.test(page) && /initialOverview\s*=\s*null/.test(list)
    && /initial=\{initialOverview\}/.test(list));
  // ⚠️ THE SAME RULE SECTION 1 ENFORCES FOR EVERY OTHER ROOM: a component that takes the payload
  // and still calls useState(null) renders the empty state on the server.
  ok('…and the panel first state IS that payload',
    mut('ovstatenull') ? false : /useState\(initial\)/.test(ov));
  ok('…and it does not refetch what the server just embedded',
    mut('ovrefetch') ? false : /serverRendered/.test(ov) && /if \(serverRendered\.current\) return/.test(ov));

  // ⚠️ ONE PAYLOAD BUILDER, NOT TWO. The payload carries the METHODOLOGY strings that state what
  // each number means, so a second copy would let the page and the API disagree about the meaning
  // of a figure — and one of the two would become the copy nobody updates.
  ok('the payload is built in the lib, by both callers',
    mut('twopayload') ? false
      : /export async function congressOverviewPayload/.test(lib)
        && /congressOverviewPayload\(/.test(route));
  ok('…and the route no longer assembles it inline',
    !/bestRecord:\s*\{/.test(route), 'the route still builds a bestRecord literal');
  ok('…while the range-only request still skips the two expensive panels',
    /section'?\)?\s*===\s*'traded'/.test(route) && /mostTradedStocks\(/.test(route));

  // ⚠️ NO FRESHNESS GATE IS COPIED IN, BECAUSE THERE IS NONE TO COPY. /api/congress-overview is
  // explicitly public and CDN-cached for every viewer; these are disclosure aggregates, not market
  // data. A cutoff argument here would be a second copy of a gate that does not exist.
  ok('the reader invents no entitlement gate',
    !/freeCutoff|eodCutoff|resolveUserTier/.test(srv.slice(
      srv.indexOf('readCongressOverviewRoom'), srv.indexOf('readCongressOverviewRoom') + 700)));
  // …and it matches the component's own mount request, or the panel would re-ask for a different
  // window and replace the server's rows with different numbers.
  ok('…and asks for the window the panel itself defaults to',
    /window: '3m', limit: 6/.test(srv) && /TRADED_DEFAULT = '3m'/.test(ovRaw));

  // ── THE THREE THINGS A CRAWLER COULD NOT READ ──────────────────────────
  //
  // ⚠️ THE SYMBOL IS A LINK AND THE REST OF THE ROW IS THE CHART SELECTOR. Most Traded used to be a
  // single <button onClick>, so the six symbols Congress trades most were unreachable even after
  // hydration — the same defect as the heatmap tiles. An <a> inside a <button> is invalid HTML and
  // making the whole row a link would break the chart below, whose only selector this panel is.
  ok('the most-traded symbols are real links',
    mut('nolink') ? false : ovRaw.includes('/ticker/${encodeURIComponent(t.ticker)}'));
  ok('…and the chart selection survives beside it',
    /onClick=\{\(\) => onSelectTicker\?\.\(t\.ticker\)\}/.test(ov));
  ok('…without nesting an anchor inside a button',
    !/<button[^>]*>[\s\S]{0,400}?<a /.test(ov));
  ok('the disclosure dates are machine-readable',
    mut('nodatetime') ? false : (ov.match(/<time dateTime=/g) || []).length >= 2,
    String((ov.match(/<time dateTime=/g) || []).length));
  ok('the panel titles are headings, not spans',
    mut('noheads') ? false : (ov.match(/<h2 style=\{headText\}>/g) || []).length === 3,
    String((ov.match(/<h2 style=\{headText\}>/g) || []).length));
  ok('…and the heading style carries a zero margin, so the visual is unchanged',
    /whiteSpace: 'nowrap',\s*margin: 0,/.test(ovRaw));

  // The rendered bytes, when a build is present.
  const phtml = path.join(ROOT, '.next/server/app/politicians.html');
  if (!fs.existsSync(phtml)) L('  --    no build output; run a build to include the byte check');
  else {
    const h = fs.readFileSync(phtml, 'utf8');
    const links = (h.match(/href="\/ticker\//g) || []).length;
    const times = (h.match(/<time/g) || []).length;
    const h2s = (h.match(/<h2/g) || []).length;
    const loading = (h.match(/Loading\./g) || []).length;
    L('        prerendered: ' + links + ' ticker links, ' + times + ' <time>, ' + h2s + ' <h2>, "Loading." x' + loading);
    ok('⚠️ the prerendered HTML has ticker links', links >= 5, String(links));
    ok('…and machine-readable dates', times >= 5, String(times));
    ok('…and a heading per panel', h2s >= 3, String(h2s));
    ok('…and the three panel titles a crawler can read',
      ['Most Traded Stocks', 'Best 30 Day Record', 'Late Filings'].every((t) => h.includes(t)));
    // ⚠️ THE ORIGINAL DEFECT, ASSERTED ON THE BYTES — AND THE EXACT REMAINDER NAMED.
    //
    // Five "Loading." placeholders were the whole research half of this page. Three remain, and
    // they are NOT the discovery panels: measured in the prerendered bytes, they are the Congress
    // Activity ticker rail and the All Transactions table, which appears twice (its header and its
    // empty body). Both still fetch client-side, because the market-wide transactions query lives
    // inline in a tier-gated route and copying its cutoff clause into a room reader is how a
    // freshness gate acquires a second, divergent implementation.
    //
    // So this is a CEILING, pinned at the measured number rather than relaxed to whatever passes:
    // the three panels must stay out of it, and anything that adds a fourth is a regression.
    ok('…and only the transactions table and ticker rail still say it', loading <= 3, String(loading));
  }
}

L(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { L('FAILED:'); fails.forEach((f) => L('  - ' + f)); process.exit(1); }
L('EVERY ROOM SSR CHECK PASSED');

