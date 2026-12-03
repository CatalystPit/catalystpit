// ─────────────────────────────────────────────────────────────────────────────
// WHAT A CRAWLER RECEIVES FROM ONE TICKER PAGE, PER SYMBOL, BEFORE AND AFTER.
//
// measure-crawl-surface.mjs answers the same question for the twelve ROOMS and samples the ticker
// universe at random. This answers it for a FIXED COHORT, which is what a before/after comparison
// needs: a random sample moves between runs, so a change in the average cannot be attributed to the
// change in the code. The cohort is chosen for the situations that differ rather than for size —
// a mega cap with every dataset, an index ETF whose only fact is institutional ownership, a
// micro cap with a handful of Form 4s, a symbol we know only through its filings, and a symbol we
// know nothing about at all.
//
//   node scripts/measure-ticker-surface.mjs
//   node scripts/measure-ticker-surface.mjs --base http://127.0.0.1:3310
//   node scripts/measure-ticker-surface.mjs --symbols AAPL,SPY --agent Chrome
//
// ⚠️ MEASURE TWICE AFTER A DEPLOY. The ticker route is ISR with a one-hour window and the cache is
// per symbol, so the first request for each URL after a deploy is a MISS and renders at the origin.
// A single pass reports 0 of N cached and that is correct rather than a regression.
//
// ── BASELINE, measured against production at 65b6f7c6, 2026-12-03T01:31Z, as Googlebot ──
//
//   symbol   code  words  intLinks  tkLinks  <time>  h1  h2  tbody  secLinks
//   AAPL      200    384        13        0      18   1   0      0         3
//   MSFT      200    402        13        0      20   1   0      0         3
//   NVDA      200    370        13        0      18   1   0      0         3
//   BRK.B     200    223        13        0       8   1   0      0         0
//   SPY       200    342        13        0       9   1   0      0         0
//   QQQ       200    294        13        0       5   1   0      0         0
//   VOO       200    162        13        0       2   1   0      0         0
//   RFL       200    341        13        0      14   1   0      0         3
//   CLYD      200    240        13        0      12   1   0      0         3
//   AACG      200    218        13        0       6   1   0      0         0
//   LBTY      200    222        13        0       9   1   0      0         0
//   ZZZZZZ    200     85        13        0       0   0   0      0         0   (noindex, correctly)
//
//   median words 294   median internal links 13   median <time> 9   median h2 0   median tbody 0
//
// ⚠️ THE THREE NUMBERS THAT MATTER IN THAT TABLE ARE ZEROS. THIRTEEN internal links on every single
// page, and it is thirteen on every single page because all thirteen are the site nav and the
// footer — not one of them is research about this company. ZERO links to another security, on the
// route that is 97% of our crawlable surface, which makes every one of these pages a leaf of the
// link graph. And ZERO h2 elements, so a page with seven labelled sections had no structure a parser
// could see.
//
// Titles in that run ran 78 to 102 characters including the brand suffix the layout appends, against
// the ~60 a search result renders — so the tail of every one of 11,811 titles was discarded.
// ─────────────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const argOf = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const BASE = argOf('--base', 'https://www.catalystpit.com').replace(/\/$/, '');

const AGENTS = {
  Googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  Bingbot: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  GPTBot: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.1; +https://openai.com/gptbot',
  PerplexityBot: 'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  ClaudeBot: 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  Chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};
const AGENT = AGENTS[argOf('--agent', 'Googlebot')] || AGENTS.Googlebot;

/**
 * THE COHORT, and why each symbol is in it.
 *
 * AAPL/MSFT/NVDA  mega caps: every dataset populated, SEC fundamentals present.
 * BRK.B           the dotted share class, which the URL grammar and the resolver both treat specially.
 * SPY/QQQ         index ETFs: no insider filings, no 8-K, no congressional trades by the fund itself.
 * VOO             an ETF whose ONLY first-party fact is institutional ownership — the thinnest page
 *                 the indexability rule still admits, and therefore the one that decides whether
 *                 "at least one fact" is a page worth having.
 * RFL/CLYD/AACG   micro caps with a handful of Form 4s between them.
 * LBTY            known only through its own filings: 114 Form 4s and no screener_stocks row.
 * ZZZZZZ          not a security. Must stay noindex and must not acquire confident content.
 */
const COHORT = (argOf('--symbols', '') || 'AAPL,MSFT,NVDA,BRK.B,SPY,QQQ,VOO,RFL,CLYD,AACG,LBTY,ZZZZZZ')
  .split(',').map((s) => s.trim()).filter(Boolean);

const readable = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&[a-z]+;|&#\d+;/gi, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const uniq = (html, re) => new Set([...html.matchAll(re)].map((m) => m[1])).size;

async function look(symbol) {
  const path = `/ticker/${encodeURIComponent(symbol)}`;
  const t0 = Date.now();
  let r;
  try { r = await fetch(BASE + path, { headers: { 'user-agent': AGENT }, redirect: 'manual' }); }
  catch (e) { return { symbol, error: String(e.message || e).slice(0, 70) }; }
  const html = await r.text();
  const body = readable(html);
  return {
    symbol,
    status: r.status,
    ms: Date.now() - t0,
    bytes: html.length,
    words: body.split(' ').filter(Boolean).length,
    // Internal research links EXCLUDING the nav and footer is not separable from the outside, so
    // both totals are printed: the nav contributes a constant, and the delta is what moved.
    internalLinks: uniq(html, /href="(\/[^"#?]*)"/g),
    tickerLinks: uniq(html, /href="(\/ticker\/[^"#?]+)"/g),
    secLinks: uniq(html, /href="(https:\/\/[^"]*sec\.gov[^"]*)"/g),
    times: (html.match(/<time[\s>]/gi) || []).length,
    h1: (html.match(/<h1[\s>]/gi) || []).length,
    h2: (html.match(/<h2[\s>]/gi) || []).length,
    tables: (html.match(/<tbody/gi) || []).length,
    jsonLd: (html.match(/application\/ld\+json/gi) || []).length,
    noindex: /name="robots" content="[^"]*noindex/i.test(html),
    edge: r.headers.get('x-vercel-cache') || r.headers.get('x-nextjs-cache') || '-',
    noStore: /no-store/.test(r.headers.get('cache-control') || ''),
    title: (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '',
    description: (html.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || '',
    canonical: (html.match(/<link rel="canonical" href="([^"]*)"/i) || [])[1] || '',
  };
}

const n = (v, w) => String(v).padStart(w);

console.log(`\n${BASE}   ${argOf('--agent', 'Googlebot')}   ${new Date().toISOString()}\n`);
console.log('symbol     code   ms   bytes  words  intLinks  tkLinks  <time>  h1  h2  tbody  secLinks  ld  cache     noindex');
const rows = [];
for (const s of COHORT) {
  const r = await look(s);
  rows.push(r);
  if (r.error) { console.log(`${s.padEnd(10)} ERROR ${r.error}`); continue; }
  console.log(
    `${r.symbol.padEnd(10)}${n(r.status, 4)}${n(r.ms, 5)}${n(r.bytes, 8)}${n(r.words, 7)}`
    + `${n(r.internalLinks, 10)}${n(r.tickerLinks, 9)}${n(r.times, 8)}${n(r.h1, 4)}${n(r.h2, 4)}`
    + `${n(r.tables, 7)}${n(r.secLinks, 10)}${n(r.jsonLd, 4)}  ${(r.edge + '        ').slice(0, 9)} ${r.noindex}`,
  );
}

const good = rows.filter((r) => !r.error && r.status === 200);
const med = (xs) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };
console.log(`\nmedian words ${med(good.map((r) => r.words))}   median internal links ${med(good.map((r) => r.internalLinks))}`
  + `   median <time> ${med(good.map((r) => r.times))}   median h2 ${med(good.map((r) => r.h2))}`);
console.log(`cached ${good.filter((r) => r.edge === 'HIT').length} of ${good.length}`
  + `   no-store ${good.filter((r) => r.noStore).length}`
  + `   p50 ${med(good.map((r) => r.ms))}ms`);

console.log('\n── titles, descriptions and canonicals ──');
for (const r of rows) {
  if (r.error) continue;
  console.log(`${r.symbol.padEnd(8)} t${n(r.title.length, 4)}  ${r.title}`);
  console.log(`         d${n(r.description.length, 4)}  ${r.description}`);
  console.log(`         canonical ${r.canonical}`);
}
