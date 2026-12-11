// SEARCH DISCOVERY, MEASURED FROM THE CDN REQUEST LOG — NOT FROM THE SITEMAP.
//
// Run: node scripts/measure-search-discovery.mjs [hours]        (default 24, max 720)
//
// ── ⚠️ WHAT THIS EXISTS TO STOP US SAYING ──────────────────────────────────
//
// "The sitemap publishes 3,565 insider sub-pages" is a statement about our own file. It is not
// evidence that one of them has been crawled, and it is nowhere near evidence that one has been
// indexed. The brief for this work says it in one line — do not treat successful sitemap publication
// as indexing success — and this script is the cheapest honest alternative available, because the
// Search Console property for catalystpit.com is DNS-verified but has NO API credentials, so
// impressions, clicks, CTR and queries cannot be read from here by anyone or anything.
//
// What CAN be read is every request the edge served: path, status, cache result and the client's
// user-agent string. That answers "has Google fetched this page", which is the question that comes
// before indexing and the one we were guessing at.
//
// ── ⚠️ A USER-AGENT IS A CLAIM, NOT AN IDENTITY, AND IT CAUGHT US OUT ──────
//
// Vercel's request records carry no client IP, so Googlebot cannot be verified by reverse DNS the
// way Google documents. That matters here for a specific reason: our own production verification
// used to send `Mozilla/5.0 (compatible; Googlebot/2.1; ...)` deliberately, to see what a crawler
// sees. On 2026-12-11 that put 64 requests in the log that looked exactly like Googlebot crawling
// the new sub-pages, when the real Googlebot had not fetched a single one.
//
// Two things separate them, and this script prints both rather than silently picking one:
//
//   · OUR OWN UA. Verification now identifies itself (VERIFY_UA below). Those requests are
//     reported in their own row and excluded from every crawler total.
//   · THE EDGE REGION. A burst of hundreds of hits in six minutes on one edge region, when the same
//     agent's other traffic is spread evenly across a different one, is a local script. The report
//     prints hits per region per agent so that shape is visible instead of inferred.
//
// Anything still ambiguous is labelled unverified. A number that might be our own traffic is worth
// less than no number at all.
//
// ── ⚠️ Mediapartners-Google IS NOT Googlebot ───────────────────────────────
//
// It is the AdSense crawler. It fetches pages to decide which ads to place and contributes NOTHING
// to the index. On 2026-12-11 it made 591 requests to this site, 26 of them to ticker pages, while
// the real Googlebot made 8 page requests in the same 24 hours. Counted together they would have
// read as healthy Google crawling. They are counted apart.

import { spawnSync } from 'node:child_process';

const HOURS = Math.min(720, Math.max(1, Number(process.argv[2] || 24)));
const SITE = /catalystpit\.com$/;

/** The UA our own production checks send. Excluded from every crawler figure in this report. */
const VERIFY_UA = /CatalystPit-Verify|WindowsPowerShell|PowerShell\/|curl\/|node-fetch|undici/i;

// ⚠️ ORDER MATTERS AND THE FIRST FOUR ROWS ARE WHY. Mediapartners and AdsBot both contain the string
// "Google" and the smartphone Googlebot UA contains "Chrome" and "Safari"; a loose pattern tested in
// the wrong order silently merges the AdSense crawler into the index crawler.
const AGENTS = [
  ['Mediapartners-Google (AdSense, NOT the index)', /Mediapartners-Google/i],
  ['AdsBot-Google (ad landing pages)', /AdsBot-Google/i],
  ['Googlebot-Image', /Googlebot-Image/i],
  ['Google-InspectionTool (URL Inspection)', /Google-InspectionTool/i],
  ['GoogleOther', /GoogleOther/i],
  // ⚠️ "Mobile Safari" AND "Googlebot" TOGETHER, NOTHING LOOSER. Google crawls pages almost
  // entirely with the smartphone agent; the bare desktop string is mostly its robots.txt fetcher —
  // and is also what our own spoofed checks used to send. A pattern that matched 'Googlebot/2.1'
  // up to a closing paren matched BOTH, which reported 64 of our own requests as the index crawler.
  ['Googlebot smartphone (page crawler)', /Mobile Safari.*Googlebot/i],
  ['Googlebot desktop / robots fetcher', /Googlebot/i],
  ['Bingbot', /bingbot/i],
  ['Applebot', /Applebot/i],
  ['YandexBot', /Yandex/i],
  ['DuckDuckBot', /DuckDuckBot|DuckAssistBot/i],
  ['GPTBot (OpenAI training)', /GPTBot/i],
  ['OAI-SearchBot (ChatGPT search index)', /OAI-SearchBot/i],
  ['ChatGPT-User (a person asked ChatGPT)', /ChatGPT-User/i],
  ['ClaudeBot', /ClaudeBot|Claude-Web|Claude-User|anthropic/i],
  ['PerplexityBot', /PerplexityBot|Perplexity-User/i],
  ['Amazonbot', /Amazonbot/i],
  ['AhrefsBot (SEO tool, no index)', /AhrefsBot/i],
  ['SemrushBot (SEO tool, no index)', /Semrush/i],
  ['facebookexternalhit', /facebookexternalhit|meta-external/i],
  ['Twitterbot', /Twitterbot/i],
  ['other declared bot', /bot\b|crawler|spider|slurp|scrape|http-client|python-requests|Go-http|axios/i],
];

const SEARCH_INDEX = new Set([
  'Googlebot smartphone (page crawler)',
  'Googlebot desktop / robots fetcher',
  'Google-InspectionTool (URL Inspection)',
  'Bingbot',
  'Applebot',
  'YandexBot',
  'DuckDuckBot',
]);
const AI_SURFACE = new Set([
  'GPTBot (OpenAI training)', 'OAI-SearchBot (ChatGPT search index)',
  'ChatGPT-User (a person asked ChatGPT)', 'ClaudeBot', 'PerplexityBot',
]);

const classify = (ua) => {
  if (!ua) return 'no user-agent';
  if (VERIFY_UA.test(ua)) return 'OUR OWN verification traffic';
  for (const [name, re] of AGENTS) if (re.test(ua)) return name;
  return 'browser-shaped UA';
};

/** Pull every request record in the window, paging through the API's 10,000-per-page cap. */
function pull(query) {
  const out = [];
  let next = null, pages = 0;
  for (;;) {
    const args = ['vercel', 'logs', 'requests', '--limit', '10000', '--json', '--non-interactive'];
    if (next) args.push('--next', next);
    else {
      args.push('--since', `${HOURS}h`);
      if (query) args.push('--query', query);
    }
    const r = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', args,
      { encoding: 'utf8', shell: true, maxBuffer: 1 << 29 });
    if (r.status !== 0 && !r.stdout) {
      console.error('  vercel logs failed: ' + String(r.stderr || '').split('\n')[0]);
      return { rows: out, complete: false };
    }
    let summary = null;
    for (const line of (r.stdout || '').split('\n')) {
      if (!line) continue;
      let o; try { o = JSON.parse(line); } catch { continue; }
      if (o.type === 'request') out.push(o.data);
      else if (o.type === 'summary') summary = o;
    }
    pages++;
    if (!summary?.pagination?.hasMore) return { rows: out, complete: true };
    if (pages >= 40) return { rows: out, complete: false };
    next = summary.pagination.next;
  }
}

const pad = (s, n) => String(s).padEnd(n);
const rpad = (s, n) => String(s).padStart(n);

function agentTable(rows, title) {
  const by = new Map();
  for (const r of rows) {
    const a = classify(r.clientUserAgent);
    if (!by.has(a)) by.set(a, { hits: 0, urls: new Set(), statuses: new Map(), regions: new Map(), first: r.timestamp, last: r.timestamp });
    const e = by.get(a);
    e.hits++;
    e.urls.add(r.requestPath);
    e.statuses.set(r.httpStatus, (e.statuses.get(r.httpStatus) || 0) + 1);
    e.regions.set(r.edgeNetworkRegion, (e.regions.get(r.edgeNetworkRegion) || 0) + 1);
    if (r.timestamp < e.first) e.first = r.timestamp;
    if (r.timestamp > e.last) e.last = r.timestamp;
  }
  console.log('\n' + title);
  console.log('  ' + pad('agent', 46) + rpad('hits', 6) + rpad('urls', 7) + '  statuses            edge regions');
  console.log('  ' + '-'.repeat(46 + 6 + 7 + 38));
  for (const [a, e] of [...by].sort((x, y) => y[1].urls.size - x[1].urls.size || y[1].hits - x[1].hits)) {
    const st = [...e.statuses].sort((p, q) => q[1] - p[1]).map(([s, n]) => s + '×' + n).join(' ');
    const rg = [...e.regions].sort((p, q) => q[1] - p[1]).slice(0, 3).map(([s, n]) => (s || '?') + '×' + n).join(' ');
    console.log('  ' + pad(a, 46) + rpad(e.hits, 6) + rpad(e.urls.size, 7) + '  ' + pad(st, 20) + rg);
  }
  for (const [a, e] of by) {
    if (a === 'OUR OWN verification traffic' || e.hits < 20) continue;
    const times = rows.filter((r) => classify(r.clientUserAgent) === a)
      .map((r) => Date.parse(r.timestamp)).sort((x, y) => x - y);
    const windowMs = 10 * 60 * 1000;
    let best = 0;
    for (let i = 0, j = 0; i < times.length; i++) {
      while (times[i] - times[j] > windowMs) j++;
      best = Math.max(best, i - j + 1);
    }
    const topRegionShare = Math.max(...e.regions.values()) / e.hits;
    if (best / e.hits > 0.6 && topRegionShare > 0.95) {
      console.log(`  ⚠️ ${a}: ${best} of ${e.hits} hits fell inside one 10-minute window on one`
        + ' edge region — a burst, not a steady crawl. Some real agents do work a queue that way'
        + " (GPTBot and the AdSense crawler both do), so this is a prompt to check the agent against"
        + ' the ones our own scripts send, not a verdict. Our spoofed Googlebot checks look exactly'
        + ' like this.');
    }
  }
  return by;
}

// ────────────────────────────────────────────────────────────────────────────

console.log(`SEARCH DISCOVERY — last ${HOURS}h of CDN request records on catalystpit.com`);
console.log('Source: Vercel CDN request log (path, status, cache, user-agent). No Search Console.');

const INSIDERS_ROUTE = '/ticker/[symbol]/insiders';
const TICKER_ROUTE = '/ticker/[symbol]';

const ins = pull(`route:"${INSIDERS_ROUTE}"`);
const tic = pull(`route:"${TICKER_ROUTE}"`);
const insRows = ins.rows.filter((r) => SITE.test(r.requestHostname || ''));
const ticRows = tic.rows.filter((r) => SITE.test(r.requestHostname || ''));

const span = (rows) => {
  if (!rows.length) return 'no requests in the window';
  const t = rows.map((r) => r.timestamp).sort();
  return t[0] + '  ->  ' + t[t.length - 1];
};
console.log('\n  insider sub-page requests observed over: ' + span(insRows)
  + (ins.complete ? '' : '   ⚠️ PAGING INCOMPLETE'));
console.log('  canonical ticker requests observed over:  ' + span(ticRows)
  + (tic.complete ? '' : '   ⚠️ PAGING INCOMPLETE'));

// ⚠️ TRACKED SEPARATELY, WHICH IS THE WHOLE POINT. The sub-pages are 3,565 URLs inside a site of
// 15,730; folded into one total their crawl rate is invisible.
const a1 = agentTable(insRows, `=== ${INSIDERS_ROUTE} — ${insRows.length} requests, ${new Set(insRows.map((r) => r.requestPath)).size} distinct URLs`);
const a2 = agentTable(ticRows, `=== ${TICKER_ROUTE} — ${ticRows.length} requests, ${new Set(ticRows.map((r) => r.requestPath)).size} distinct URLs`);

// ── the headline: how much of each set has a real search crawler actually fetched ──
const SUBPAGE_TOTAL_HINT = 'run scripts/measure-ticker-coverage.mjs for the current denominator';
function reach(by, label) {
  const idx = new Set(), ai = new Set();
  for (const [a, e] of by) {
    if (SEARCH_INDEX.has(a)) for (const u of e.urls) idx.add(u);
    if (AI_SURFACE.has(a)) for (const u of e.urls) ai.add(u);
  }
  const g = by.get('Googlebot smartphone (page crawler)');
  const gd = by.get('Googlebot desktop / robots fetcher');
  console.log(`\n  ${label}`);
  console.log(`    distinct URLs fetched by ANY search-index crawler: ${idx.size}`);
  console.log(`    distinct URLs fetched by Googlebot specifically:   ${(g?.urls.size ?? 0) + (gd?.urls.size ?? 0)}`
    + `   (smartphone ${g?.urls.size ?? 0}, desktop/robots ${gd?.urls.size ?? 0})`);
  console.log(`    distinct URLs fetched by an AI answer engine:      ${ai.size}`);
  return { idx, ai };
}
console.log('\n=== REACH (distinct URLs, not requests)');
reach(a1, INSIDERS_ROUTE);
reach(a2, TICKER_ROUTE);
console.log(`\n  denominator: ${SUBPAGE_TOTAL_HINT}`);

// ── has Google read the sitemap since the new URLs shipped? ─────────────────
//
// ⚠️ THIS IS THE DISCOVERY GATE, AND IT IS EASY TO ASSUME RATHER THAN CHECK. A URL set that Google
// has never read a sitemap for, and whose only other entry point is an internal link on a page
// Google fetches rarely, is not "waiting to be indexed" — it has not been offered yet.
for (const path of ['/sitemap.xml', '/sitemap-insiders.xml', '/robots.txt']) {
  const got = pull(`requestPath:"${path}"`);
  const rows = got.rows.filter((r) => SITE.test(r.requestHostname || ''));
  const google = rows.filter((r) => /Googlebot/i.test(r.clientUserAgent || '') && !VERIFY_UA.test(r.clientUserAgent || ''));
  console.log(`\n=== ${path} — ${rows.length} fetches, ${google.length} with a Googlebot UA`);
  for (const r of google.sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1)).slice(-12)) {
    console.log(`    ${r.timestamp}  ${r.httpStatus}  ${r.edgeNetworkRegion}  ${r.requestHostname}`);
  }
  if (!google.length) console.log('    NOT FETCHED by anything claiming to be Googlebot in this window.');
}

// ── crawl waste: non-200 served to a search crawler ────────────────────────
console.log('\n=== non-200 responses served to a search-index crawler');
for (const [label, rows] of [[INSIDERS_ROUTE, insRows], [TICKER_ROUTE, ticRows]]) {
  const bad = rows.filter((r) => r.httpStatus !== 200 && SEARCH_INDEX.has(classify(r.clientUserAgent)));
  const by = new Map();
  for (const r of bad) by.set(r.httpStatus + ' ' + r.requestPath, (by.get(r.httpStatus + ' ' + r.requestPath) || 0) + 1);
  console.log(`  ${label}: ${bad.length} of ${rows.filter((r) => SEARCH_INDEX.has(classify(r.clientUserAgent))).length} crawler requests`);
  for (const [k, n] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log('    ' + rpad(n, 4) + '  ' + k);
  // A 308 on this route is the thin-symbol gate answering correctly, not a fault. A 404 is not.
  const notFound = bad.filter((r) => r.httpStatus === 404);
  if (notFound.length) {
    console.log('    ⚠️ 404s, which the gate should never produce for a symbol we hold:');
    for (const r of notFound.slice(0, 10)) console.log('       ' + r.requestPath + '  ' + (r.clientUserAgent || '').slice(0, 50));
  }
}

console.log(`
=== WHAT THIS REPORT CANNOT TELL YOU, AND NOTHING ELSE AVAILABLE HERE CAN EITHER

  · IMPRESSIONS, CLICKS, CTR and AVERAGE POSITION. These exist only in Search Console. The
    catalystpit.com property is DNS-verified; it has no API credentials and no service account, so
    no script in this repository can read them. An export by the account owner is the only source.
  · WHICH QUERIES reached which page, and therefore query intent per page.
  · WHETHER A FETCHED PAGE WAS INDEXED. A crawl is a prerequisite, not a result. Only the Sitemaps
    and Page-Indexing reports in Search Console answer this — which is why /sitemap-insiders.xml
    exists and why it needs submitting there once.
  · WHETHER A REQUEST CLAIMING TO BE GOOGLEBOT REALLY WAS. No client IP in these records means no
    reverse-DNS check. Read the edge-region column before believing a burst.
`);
