// ─────────────────────────────────────────────────────────────────────────────
// TECHNICAL INDEXING READINESS, PER URL, AGAINST PRODUCTION.
//
// measure-ticker-surface.mjs asks what a crawler RECEIVES from a fixed cohort of ticker pages.
// This asks the prior question for the pages a crawler must get through first: does the URL answer
// 200, does it say index, does it name itself as canonical, is it in our own sitemap, and can an
// intermediary keep the answer. Those five are the difference between "we published research" and
// "a crawler can afford to come back".
//
//   node scripts/measure-indexing-surface.mjs
//   node scripts/measure-indexing-surface.mjs --agent Chrome
//   node scripts/measure-indexing-surface.mjs --urls /institutions/citadel-advisors,/politicians/K000389
//   node scripts/measure-indexing-surface.mjs --twice      (second pass: ISR fills on the first)
//
// ⚠️ IT REPORTS READINESS, NEVER INDEXING. Nothing measurable from here tells us whether Google has
// indexed a URL — that answer lives in Search Console, which this account has no API credentials
// for. A green row means we have removed every blocker WE control. See the note at the foot.
//
// ── BASELINE, measured against production at d096a221, 2026-12-03, as Googlebot ──
//
//   url                                code  cc              edge   words  h1  canonical  robots
//   /                                   200  s-maxage=300    HIT     1631   1  self       -
//   /ticker/AAPL                        200  s-maxage=3600   HIT     1450   1  self       -
//   /ticker/NVDA                        200  s-maxage=3600   HIT     1430   1  self       -
//   /screener                           200  s-maxage=300    HIT     1142   1  self       -
//   /heatmap                            200  s-maxage=300    HIT      797   1  self       -
//   /institutions                       200  s-maxage=300    HIT     1412   1  self       -
//   /institutions/berkshire-hathaway    200  no-store        MISS     903   1  self       -
//   /politicians/C001055                200  no-store        MISS     905   1  self       -
//
// The two profile rows are the finding: `private, no-cache, no-store` with `x-vercel-cache: MISS`
// on every request, which is precisely the defect /ticker/[symbol] carried before dd09c1d7 — and
// those 903 words are the nav, the footer and a loading skeleton, because both profiles fetch
// their research in a mount effect. Neither URL is in sitemap.xml.
// ─────────────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const argOf = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const has = (name) => args.includes(name);
const BASE = argOf('--base', 'https://www.catalystpit.com').replace(/\/$/, '');

const AGENTS = {
  Googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  Bingbot: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  Chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Mobile: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};
const AGENT = AGENTS[argOf('--agent', 'Googlebot')] || AGENTS.Googlebot;

// The brief's eight representative pages, plus the two profile routes under investigation.
const DEFAULT_URLS = [
  '/', '/ticker/AAPL', '/ticker/NVDA', '/screener', '/heatmap', '/institutions',
  '/institutions/berkshire-hathaway', '/politicians/C001055',
];
const URLS = (argOf('--urls', '') || DEFAULT_URLS.join(',')).split(',').map((s) => s.trim()).filter(Boolean);

const readable = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&[a-z]+;|&#\d+;/gi, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const uniq = (html, re) => new Set([...html.matchAll(re)].map((m) => m[1])).size;

/** Compress the Cache-Control header to the one fact that decides whether an edge may keep it. */
function ccShape(cc) {
  if (!cc) return '(none)';
  if (/no-store/.test(cc)) return 'no-store';
  const m = /s-maxage=(\d+)/.exec(cc);
  if (m) return `s-maxage=${m[1]}`;
  if (/must-revalidate/.test(cc)) return 'must-revalidate';
  return cc.slice(0, 22);
}

async function look(path) {
  const t0 = Date.now();
  let r;
  try { r = await fetch(BASE + path, { headers: { 'user-agent': AGENT }, redirect: 'manual' }); }
  catch (e) { return { path, error: String(e.message || e).slice(0, 70) }; }
  const html = r.status >= 300 && r.status < 400 ? '' : await r.text();
  const body = readable(html);
  const canon = (html.match(/<link rel="canonical" href="([^"]*)"/i) || [])[1] || '';
  // ⚠️ COMPARED AS A PATH, NOT AS A FULL URL. The canonical always names the production host — that
  // is its job — so measuring it against a local base reported every correct canonical as pointing
  // elsewhere, which is how a measurement turns into twenty false blockers.
  const wantPath = path === '/' ? '/' : path;
  const canonSelf = () => {
    if (!canon) return '(none)';
    let p;
    try { p = new URL(canon).pathname; } catch { return canon; }
    return p.replace(/\/$/, '') === wantPath.replace(/\/$/, '') ? 'self' : canon;
  };
  return {
    path,
    status: r.status,
    ms: Date.now() - t0,
    location: r.headers.get('location') || '',
    bytes: html.length,
    words: body.split(' ').filter(Boolean).length,
    h1: (html.match(/<h1[\s>]/gi) || []).length,
    h2: (html.match(/<h2[\s>]/gi) || []).length,
    times: (html.match(/<time[\s>]/gi) || []).length,
    tables: (html.match(/<tbody/gi) || []).length,
    internalLinks: uniq(html, /href="(\/[^"#?]*)"/g),
    tickerLinks: uniq(html, /href="(\/ticker\/[^"#?]+)"/g),
    secLinks: uniq(html, /href="(https:\/\/[^"]*sec\.gov[^"]*)"/g),
    jsonLd: (html.match(/application\/ld\+json/gi) || []).length,
    // The meta tag is what Google reads; the header is what it reads FIRST, and a route can set
    // one without the other. Both, separately.
    metaRobots: (html.match(/<meta name="robots" content="([^"]*)"/i) || [])[1] || '',
    headerRobots: r.headers.get('x-robots-tag') || '',
    canonical: canonSelf(),
    cc: ccShape(r.headers.get('cache-control')),
    edge: r.headers.get('x-vercel-cache') || r.headers.get('x-nextjs-cache') || '-',
    // A skeleton is the signature of research fetched after hydration: a crawler that does not run
    // JavaScript sees this and nothing else, and one that does still waits for a round trip.
    skeleton: /cp-skel|aria-busy|Loading…|Loading\.\.\./i.test(html),
  };
}

const n = (v, w) => String(v).padStart(w);
const pad = (v, w) => String(v).padEnd(w);

/** URLs our own sitemap advertises, so "published" and "advertised" can be told apart. */
async function sitemapSet() {
  try {
    const r = await fetch(`${BASE}/sitemap.xml`, { headers: { 'user-agent': AGENT } });
    if (!r.ok) return null;
    const xml = await r.text();
    // ⚠️ BY PATHNAME, FOR THE SAME REASON THE CANONICAL IS. Sitemap entries carry the production
    // host whatever host served the file, so stripping BASE leaves a full URL when measuring a
    // local build — and every row then reads "absent from sitemap.xml" while the file lists it.
    return new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((m) => { try { return new URL(m[1]).pathname.replace(/\/$/, '') || '/'; } catch { return m[1]; } }));
  } catch { return null; }
}

console.log(`\n${BASE}   ${argOf('--agent', 'Googlebot')}   ${new Date().toISOString()}\n`);
const sm = await sitemapSet();
if (!sm) console.log('⚠️  sitemap.xml unreadable — the "sitemap" column is reported as ? rather than guessed\n');

const passes = has('--twice') ? 2 : 1;
let rows = [];
for (let p = 1; p <= passes; p += 1) {
  if (passes > 1) console.log(`── pass ${p} of ${passes} ${p === 1 ? '(ISR fills here after a deploy)' : '(the one to read)'}`);
  console.log('url                                code   ms  cache-control    edge   words  h1  h2 <time> tbody  links  tkr  sec  ld  canonical  robots        sitemap  skel');
  rows = [];
  for (const u of URLS) {
    const r = await look(u);
    rows.push(r);
    if (r.error) { console.log(`${pad(u, 34)} ERROR ${r.error}`); continue; }
    const inSm = !sm ? '?' : sm.has(u.replace(/\/$/, '') || '/') ? 'yes' : 'NO';
    const rob = [r.metaRobots && `meta:${r.metaRobots}`, r.headerRobots && `hdr:${r.headerRobots}`]
      .filter(Boolean).join(' ') || '-';
    console.log(
      `${pad(u, 34)}${n(r.status, 5)}${n(r.ms, 5)}  ${pad(r.cc, 15)}${pad(r.edge, 7)}${n(r.words, 6)}`
      + `${n(r.h1, 4)}${n(r.h2, 4)}${n(r.times, 6)}${n(r.tables, 6)}${n(r.internalLinks, 7)}${n(r.tickerLinks, 5)}`
      + `${n(r.secLinks, 5)}${n(r.jsonLd, 4)}  ${pad(r.canonical, 10)} ${pad(rob.slice(0, 13), 13)} ${pad(inSm, 7)}  ${r.skeleton ? 'YES' : '-'}`,
    );
    if (r.location) console.log(`${' '.repeat(34)}       → ${r.location}`);
  }
}

// ── The readiness verdict, stated as blockers rather than as a score ────────
const blockers = [];
for (const r of rows) {
  if (r.error) { blockers.push(`${r.path}: unreachable (${r.error})`); continue; }
  if (r.status !== 200) blockers.push(`${r.path}: HTTP ${r.status}${r.location ? ` → ${r.location}` : ''}`);
  if (/noindex/i.test(r.metaRobots) || /noindex/i.test(r.headerRobots)) blockers.push(`${r.path}: noindex`);
  if (r.canonical === '(none)') blockers.push(`${r.path}: no canonical link`);
  else if (r.canonical !== 'self') blockers.push(`${r.path}: canonical points elsewhere (${r.canonical})`);
  if (r.cc === 'no-store') blockers.push(`${r.path}: Cache-Control no-store — every crawl is an origin render`);
  if (sm && !sm.has(r.path.replace(/\/$/, '') || '/')) blockers.push(`${r.path}: absent from sitemap.xml`);
  if (r.words < 300) blockers.push(`${r.path}: ${r.words} crawlable words`);
}

console.log(`\n${blockers.length} technical blocker(s) across ${rows.length} URLs`);
for (const b of blockers) console.log(`  · ${b}`);

// ⚠️ THE LAST LINE IS THE IMPORTANT ONE, AND IT IS A LIMIT ON THIS SCRIPT RATHER THAN A RESULT.
// Zero blockers here means every obstacle under our control is gone. It does NOT mean a URL is
// indexed, ranked, or seen: no public endpoint reports that, Search Console has no API credentials
// on this account, and an IndexNow 200 is a receipt for a submission and nothing more.
console.log('\nreadiness ≠ indexing: this script measures only what we control. Google indexing is'
  + '\nobservable solely through Search Console, for which this account has no API credentials.');
