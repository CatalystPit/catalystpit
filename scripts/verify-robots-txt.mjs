// WHAT /robots.txt SERVES, AND WHAT IT TELLS A CRAWLER TO DO WITH IT.
//
// Run: node scripts/verify-robots-txt.mjs [origin]      (default https://www.catalystpit.com)
//
// Pin every directive and sitemap URL so a crawl discovery change cannot
// accidentally make an authenticated route crawlable. The research sitemap is additive.
const ORIGIN = (process.argv[2] || 'https://www.catalystpit.com').replace(/\/$/, '');

const EXPECTED = [
  'User-Agent: *',
  'Allow: /',
  'Disallow: /api/',
  'Disallow: /account',
  'Disallow: /settings/',
  'Disallow: /watchlist',
  'Disallow: /portfolio',
  'Disallow: /admin',
  'Disallow: /sign-in',
  'Disallow: /sign-up',
  'Disallow: /u/',
  'Disallow: /go/',
  '',
  'Host: https://www.catalystpit.com',
  'Sitemap: https://www.catalystpit.com/sitemap.xml',
  'Sitemap: https://www.catalystpit.com/sitemap-insiders.xml',
  'Sitemap: https://www.catalystpit.com/sitemap-research.xml',
  'Sitemap: https://www.catalystpit.com/sitemap-catalysts.xml',
  'Sitemap: https://www.catalystpit.com/sitemap-events.xml',
  'Sitemap: https://www.catalystpit.com/sitemap-news.xml',
  'Sitemap: https://www.catalystpit.com/sitemap-industries.xml',
  '',
].join('\n');

let fails = 0;
const ok = (cond, label, detail) => {
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
  if (!cond) fails++;
};

// Asked for as Googlebot. The UA is a claim, not an identity — it cannot verify anything — but a
// response that varies by UA is itself a defect, so this is the UA whose answer actually matters.
const res = await fetch(`${ORIGIN}/robots.txt`, {
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
  redirect: 'manual',
});
const body = await res.text();
const cc = res.headers.get('cache-control') || '';

console.log(`\n/robots.txt on ${ORIGIN}`);
console.log(`  cache-control : ${cc}`);
console.log(`  x-vercel-cache: ${res.headers.get('x-vercel-cache') || '(none)'}  age=${res.headers.get('age') || '0'}`);
console.log(`  bytes         : ${Buffer.byteLength(body)}\n`);

ok(res.status === 200, 'status is 200', String(res.status));
ok((res.headers.get('content-type') || '').startsWith('text/plain'), 'content-type is text/plain',
  res.headers.get('content-type'));

// ── the directives, unchanged ──
ok(body === EXPECTED, 'body is byte-identical to the approved directives');
if (body !== EXPECTED) {
  const a = EXPECTED.split('\n'); const b = body.split('\n');
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) console.log(`        line ${i + 1}: expected ${JSON.stringify(a[i])} got ${JSON.stringify(b[i])}`);
  }
}
ok((body.match(/^Disallow: /gm) || []).length === (EXPECTED.match(/^Disallow: /gm) || []).length, 'exact approved Disallow count',
  String((body.match(/^Disallow: /gm) || []).length));
ok((body.match(/^Sitemap: /gm) || []).length === (EXPECTED.match(/^Sitemap: /gm) || []).length, 'all approved Sitemap lines present');
ok(/^Allow: \/$/m.test(body), 'Allow: / still present');
ok(!/^Disallow: \/_next/m.test(body), '/_next is NOT disallowed (the renderer needs it)');

// ── the header, which is the whole reason for the change ──
const maxAge = Number((cc.match(/(?:^|[\s,])max-age=(\d+)/) || [])[1] ?? NaN);
ok(Number.isFinite(maxAge) && maxAge >= 3600, 'max-age is at least 1 hour', `max-age=${maxAge}`);
ok(Number.isFinite(maxAge) && maxAge <= 86400, 'max-age is at most 24 hours (Google\'s own ceiling)',
  `max-age=${maxAge}`);
ok(!/must-revalidate/.test(cc), 'must-revalidate is gone — it is what forced the re-fetch');
ok(!/no-store|no-cache/.test(cc), 'not no-store / no-cache');
ok(/\bpublic\b/.test(cc), 'marked public so shared caches may store it');

console.log(fails === 0
  ? `\nAll checks passed. ${Buffer.byteLength(body)} bytes, cache-control: ${cc}\n`
  : `\n${fails} CHECK(S) FAILED\n`);
process.exitCode = fails === 0 ? 0 : 1;

