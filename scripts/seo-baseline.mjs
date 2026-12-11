// THE ORGANIC-SEARCH BASELINE, DATED, FROM DATA THAT EXISTS.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/seo-baseline.mjs
//   ... --json           machine-readable, for storing a dated snapshot
//
// ⚠️ A BASELINE IS ONLY USEFUL IF IT IS DATED AND REPEATABLE, which is why this is a script and not
// a paragraph in a report. Every number below is measured on the run, against production and against
// our own database, with no credential — so the same command in a month is a comparison rather than
// a fresh opinion.
//
// ⚠️ AND IT SEPARATES WHAT WE CAN MEASURE FROM WHAT WE CANNOT. The supply side — what we publish and
// what a crawler can read — is fully measurable here. The demand side is not measurable at all in
// this environment, and each blocked figure is named with its exact access blocker rather than
// shown as a zero. The brief's instruction for a new property is precisely this: establish the
// baseline from what exists and identify what is unavailable.
import { INDEXABLE_ROUTES } from '../src/lib/seo.js';
import { indexableSymbols, knownSymbols, tickerLastModified } from '../src/lib/ticker-resolve.server.mjs';
import { MIN_CORROBORATING_FILERS, INDEX_DATASETS } from '../src/lib/ticker-seo-view.mjs';
import { AI_SEARCH_QUESTIONS, AI_PLATFORMS } from '../src/lib/seo/ai-questions.mjs';
import { keyLocation, INDEXNOW_KEY } from '../src/lib/seo/indexnow.mjs';

const JSON_OUT = process.argv.includes('--json');
const BASE = 'https://www.catalystpit.com';
const GB = { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html) CatalystPit-Verify/1.0' };

const words = (h) => {
  const body = (h.match(/<body[^>]*>([\s\S]*)<\/body>/i) || [, h])[1];
  return body.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ')
    .split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;
};

const at = new Date().toISOString();
const out = { at, base: BASE };

// ── 1. THE INDEXABLE SURFACE ───────────────────────────────────────────────
const [indexable, known, lastMod] = await Promise.all([
  indexableSymbols(), knownSymbols(), tickerLastModified(),
]);
const set = new Set(indexable);
const changed = (days) => {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  let n = 0;
  for (const [t, d] of lastMod) if (set.has(t) && d >= cutoff) n += 1;
  return n;
};
out.surface = {
  indexableRooms: INDEXABLE_ROUTES.length,
  tickersKnown: known.length,
  tickersIndexable: set.size,
  tickersNoindex: known.length - set.size,
  indexableTotal: INDEXABLE_ROUTES.length + set.size,
  rule: `name AND one of ${INDEX_DATASETS.join('/')}, OR >= ${MIN_CORROBORATING_FILERS} corroborating 13F filers`,
  changedLast2Days: changed(2),
  changedLast7Days: changed(7),
  changedLast30Days: changed(30),
};

// ── 2. WHAT THE SITEMAP ACTUALLY ADVERTISES ────────────────────────────────
const xml = await (await fetch(`${BASE}/sitemap.xml`, { headers: GB })).text();
out.sitemap = {
  bytes: xml.length,
  urls: (xml.match(/<url>/g) || []).length,
  tickerUrls: (xml.match(/<loc>[^<]*\/ticker\//g) || []).length,
  withLastmod: (xml.match(/<lastmod>/g) || []).length,
  nonWwwLocs: (xml.match(/<loc>https:\/\/catalystpit\.com/g) || []).length,
  // ⚠️ THE FILE LAGS THE RULE BY UP TO A DAY — revalidate = 86400 — so a mismatch here right after a
  // deploy is the cache, not a defect. Reported rather than silently reconciled.
  matchesRuleNow: (xml.match(/<loc>[^<]*\/ticker\//g) || []).length === set.size,
};

// ── 3. WHAT A CRAWLER READS, PER ROOM ──────────────────────────────────────
out.rooms = [];
for (const { path } of INDEXABLE_ROUTES) {
  try {
    const r = await fetch(`${BASE}${path}`, { headers: GB });
    const h = await r.text();
    out.rooms.push({
      path, status: r.status, words: words(h),
      tickerLinks: (h.match(/href="\/ticker\//g) || []).length,
      timeElements: (h.match(/<time/g) || []).length,
      jsonLd: (h.match(/application\/ld\+json/g) || []).length,
      noindex: /<meta name="robots" content="[^"]*noindex/.test(h),
      titleLength: ((h.match(/<title>([^<]*)<\/title>/) || [])[1] || '').length,
    });
  } catch (e) { out.rooms.push({ path, error: String(e?.message || e).slice(0, 60) }); }
}

// ── 4. WHAT A CRAWLER READS ON A TICKER PAGE ───────────────────────────────
const sample = [...set].filter((_, i) => i % Math.max(1, Math.floor(set.size / 20)) === 0).slice(0, 20);
const tk = [];
for (const s of sample) {
  try {
    const r = await fetch(`${BASE}/ticker/${s}`, { headers: GB });
    const h = await r.text();
    tk.push({
      symbol: s, words: words(h), timeElements: (h.match(/<time/g) || []).length,
      secLinks: (h.match(/sec\.gov/g) || []).length,
      noindex: /<meta name="robots" content="[^"]*noindex/.test(h),
    });
  } catch { /* skip */ }
}
const nums = tk.map((x) => x.words).sort((a, b) => a - b);
out.tickerPages = {
  sampled: tk.length,
  wordsMin: nums[0] ?? null,
  wordsP50: nums[Math.floor(nums.length / 2)] ?? null,
  wordsMax: nums[nums.length - 1] ?? null,
  under100Words: tk.filter((x) => x.words < 100).length,
  withTimeElement: tk.filter((x) => x.timeElements > 0).length,
  withSecCitation: tk.filter((x) => x.secLinks > 0).length,
  // Any noindex inside the INDEXABLE set is drift between the rule and what is served.
  unexpectedNoindex: tk.filter((x) => x.noindex).map((x) => x.symbol),
};

// ── 5. DISCOVERY ───────────────────────────────────────────────────────────
const keyRes = await fetch(keyLocation(), { headers: GB }).catch(() => null);
out.discovery = {
  indexnowKeyServable: keyRes?.status === 200,
  indexnowKey: INDEXNOW_KEY,
  robotsTxt: (await (await fetch(`${BASE}/robots.txt`, { headers: GB })).text()).split('\n').length,
  bingProperty: 'UNAVAILABLE — no Bing Webmaster Tools property is registered',
};

// ── 6. WHAT CANNOT BE MEASURED HERE, AND WHY ───────────────────────────────
out.unavailable = {
  'indexed pages': 'Search Console API — needs a Google Cloud service account added as a property user',
  'impressions / clicks / CTR': 'Search Console API — same blocker',
  'queries and landing pages': 'Search Console API — same blocker',
  'branded vs nonbranded split': 'Search Console API — same blocker',
  'indexing errors': 'Search Console API — same blocker',
  'Bing visibility': 'no Bing Webmaster Tools property',
  'AdSense revenue': 'AdSense Management API — needs an OAuth client and refresh token',
  'organic registrations / Pro conversions': 'conversion_events stores no referrer by design, so '
    + 'organic cannot be separated from direct or social. Crediting SEO without that would be a guess.',
  'AI citations': `not observable from a server — the ${AI_SEARCH_QUESTIONS.length} questions in `
    + `lib/seo/ai-questions.mjs must be issued by hand to ${AI_PLATFORMS.join(', ')} and the answers read`,
};
out.aiQuestions = AI_SEARCH_QUESTIONS.length;

if (JSON_OUT) { console.log(JSON.stringify(out, null, 1)); process.exit(0); }

// ── human-readable ─────────────────────────────────────────────────────────
console.log(`\nCATALYST PIT · ORGANIC SEARCH BASELINE · ${at}\n`);
console.log('── indexable surface (measured from our own data) ──');
console.log(`  rooms                      ${out.surface.indexableRooms}`);
console.log(`  ticker pages indexable     ${out.surface.tickersIndexable.toLocaleString('en-US')}`);
console.log(`  ticker pages noindex       ${out.surface.tickersNoindex.toLocaleString('en-US')}  (known ${out.surface.tickersKnown.toLocaleString('en-US')})`);
console.log(`  rule                       ${out.surface.rule}`);
console.log(`  changed in last 2 / 7 / 30 days  ${out.surface.changedLast2Days} / ${out.surface.changedLast7Days} / ${out.surface.changedLast30Days}`);

console.log('\n── sitemap.xml as served ──');
console.log(`  URLs ${out.sitemap.urls.toLocaleString('en-US')} · ticker ${out.sitemap.tickerUrls.toLocaleString('en-US')} · lastmod ${out.sitemap.withLastmod.toLocaleString('en-US')} · ${(out.sitemap.bytes / 1e6).toFixed(2)} MB · non-www locs ${out.sitemap.nonWwwLocs}`);
if (!out.sitemap.matchesRuleNow) {
  console.log(`  NOTE: advertises ${out.sitemap.tickerUrls.toLocaleString('en-US')} vs ${out.surface.tickersIndexable.toLocaleString('en-US')} indexable — revalidate = 86400, so the file lags the rule by up to a day.`);
}

console.log('\n── what a crawler reads, per room (no JavaScript) ──');
console.log('  route           code  words  tkLinks  <time>  ld  title  noindex');
for (const r of out.rooms) {
  if (r.error) { console.log(`  ${r.path.padEnd(15)} ${r.error}`); continue; }
  console.log(`  ${r.path.padEnd(15)} ${String(r.status).padStart(4)} ${String(r.words).padStart(6)} ${String(r.tickerLinks).padStart(8)} ${String(r.timeElements).padStart(7)} ${String(r.jsonLd).padStart(3)} ${String(r.titleLength).padStart(6)}  ${r.noindex ? 'yes' : '-'}`);
}

console.log('\n── what a crawler reads on a ticker page ──');
console.log(`  sampled ${out.tickerPages.sampled} from the indexable set`);
console.log(`  words            min ${out.tickerPages.wordsMin}  p50 ${out.tickerPages.wordsP50}  max ${out.tickerPages.wordsMax}`);
console.log(`  under 100 words  ${out.tickerPages.under100Words} of ${out.tickerPages.sampled}`);
console.log(`  with <time>      ${out.tickerPages.withTimeElement} of ${out.tickerPages.sampled}`);
console.log(`  citing SEC.gov   ${out.tickerPages.withSecCitation} of ${out.tickerPages.sampled}`);
if (out.tickerPages.unexpectedNoindex.length) {
  console.log(`  ⚠️  indexable but served noindex: ${out.tickerPages.unexpectedNoindex.join(', ')}`);
}

console.log('\n── discovery ──');
console.log(`  IndexNow key servable      ${out.discovery.indexnowKeyServable ? 'yes' : 'NO'}  (${keyLocation()})`);
console.log(`  Bing                       ${out.discovery.bingProperty}`);

console.log('\n── NOT MEASURABLE HERE (each with its access blocker) ──');
for (const [k, v] of Object.entries(out.unavailable)) console.log(`  ${k}\n      ${v}`);
console.log(`\n  AI-search question set: ${out.aiQuestions} questions, 0 citations observed.`);
console.log('  No citation is reported because none has been observed.\n');
