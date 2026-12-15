// THE AUDIENCE SCORECARD — real visitors, verified crawlers, and an explicit list of
// what cannot be measured from here.
//
// Run: node scripts/measure-audience.mjs [days]        (default 7)
//
// ── ⚠️ WHY THIS EXISTS ALONGSIDE measure-search-discovery.mjs ──────────────
//
// That script answers "has Google fetched this page" from the CDN request log, where the
// only evidence of who is asking is a user-agent string — a claim, not an identity. This
// one answers "did a person arrive, and from where", and it uses two sources that script
// cannot:
//
//   1. `vercel firewall traffic` — Vercel resolves a verified bot by IP, not by UA. On
//      2026-12-12 that was checked against Google's own published ranges: every request
//      it labelled googlebot came from 66.249.65.192/27 or 66.249.73.192/27, which are in
//      googlebot.json. A UA-matching script CANNOT make that distinction and was fooled by
//      our own spoofed checks.
//   2. `vercel metrics vercel.analytics.page_view.count` — Web Analytics, which is
//      client-side JS. Bots and curl/PowerShell checks do not execute it, so this is the
//      closest thing to a human count this project has.
//
// ── ⚠️ THE ONE NUMBER HERE THAT IS NOT TRUSTWORTHY, AND WHY ────────────────
//
// `(not set)` referrer traffic is NOT "direct visits". Our own browser-driven verification
// (scripts/lib/cdp.mjs drives real Chrome) executes page JS and therefore FIRES Web
// Analytics, from a US IP, reporting as "Chrome". It cannot be told apart from a real
// direct visit by any dimension this API exposes.
//
// Referral-attributed traffic IS trustworthy, because our scripts send no Referer header:
// nothing we run can manufacture a facebook.com or google.com referrer. So every
// conclusion below is drawn from the referred subset, and the unreferred total is printed
// as a ceiling, never as an audience figure.

import { spawnSync } from 'node:child_process';

const DAYS = Math.min(30, Math.max(1, Number(process.argv[2] || 7)));
const SINCE = `${DAYS}d`;

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
// ⚠️ THE --data PAYLOAD GOES OVER STDIN, NOT THE COMMAND LINE, AND BOTH HALVES MATTER.
// `npx.cmd` on Windows cannot be executed without a shell, so shell:true is required —
// but a shell re-parses the JSON payload's quotes and braces and the CLI then reports no
// rows rather than an error. `--data -` reads the query from stdin, so the JSON never
// touches the command line and both constraints are satisfied at once.
const run = (args, input) => {
  const r = spawnSync(npx, args, {
    encoding: 'utf8', shell: true, maxBuffer: 1 << 28, input: input ?? undefined,
  });
  if (!r.stdout) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
};

const pad = (s, n) => String(s).padEnd(n);
const rpad = (s, n) => String(s).padStart(n);
const num = (v) => Number(v || 0).toLocaleString('en-US');

console.log('='.repeat(76));
console.log(`CATALYSTPIT AUDIENCE SCORECARD — last ${DAYS} days`);
console.log('Sources: Vercel Web Analytics (human page views) + Vercel Firewall (IP-verified bots)');
console.log('Generated:', new Date().toISOString());
console.log('='.repeat(76));

// ── 1. HUMANS ─────────────────────────────────────────────────────────────
const totalQ = JSON.stringify({
  metrics: {
    visitors: { metric: 'vercel.analytics.page_view.count', aggregation: 'unique', dimensions: ['visitorId'] },
    views: { metric: 'vercel.analytics.page_view.count', aggregation: 'count' },
  },
  outputs: ['visitors', 'views'],
});
const tot = run(['vercel', 'metrics', '--data', '-', '--since', SINCE, '--json'], totalQ);
const t = tot?.summary?.[0] ? { visitors: tot.summary[0].visitors, views: tot.summary[0].views } : null;
console.log('\n1. PEOPLE');
if (t) {
  console.log('   unique visitors      :', rpad(num(t.visitors), 9));
  console.log('   page views           :', rpad(num(t.views), 9));
  console.log('   pages per visitor    :', rpad((t.views / t.visitors).toFixed(2), 9),
    '  <- engagement. Above ~2.0 means people are reading a second page.');
} else {
  console.log('   UNAVAILABLE — `vercel metrics` returned no parseable totals.');
  console.log('   Re-run manually:  npx vercel metrics --data \'<query>\' --since ' + SINCE);
}

// ── 2. WHERE THEY CAME FROM ───────────────────────────────────────────────
const refQ = JSON.stringify({
  metrics: {
    visitors: { metric: 'vercel.analytics.page_view.count', aggregation: 'unique', dimensions: ['visitorId'] },
    views: { metric: 'vercel.analytics.page_view.count', aggregation: 'count' },
  },
  outputs: ['visitors', 'views'],
  groupBy: ['referrerHostname'],
});
const ref = run(['vercel', 'metrics', '--data', '-', '--since', SINCE, '--json'], refQ);
console.log('\n2. WHERE THEY CAME FROM   (referred traffic is the trustworthy subset)');
const rows = ref?.summary || [];
if (rows.length) {
  const GROUPS = [
    ['SEARCH  google', /^(www\.)?google\.|googlequicksearchbox|^google\.com$/i],
    ['SEARCH  bing', /bing\.com|msn\.com/i],
    ['SEARCH  duckduckgo', /duckduckgo/i],
    ['SOCIAL  facebook', /facebook\.com$|^m\.facebook|^l\.facebook|^lm\.facebook/i],
    ['SOCIAL  x / twitter', /^t\.co$|twitter\.com|^x\.com$/i],
    ['SOCIAL  reddit', /reddit\.com/i],
    ['AI      chatgpt/perplexity', /chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai/i],
    ['OWN     catalystpit', /catalystpit\.com/i],
  ];
  // ⚠️ THE FOUR CHANNELS THE BRIEF ASKS FOR, COUNTED SEPARATELY FROM EVERYTHING ELSE.
  // Facebook, X, Google and Bing are the weekly scorecard. Everything else still prints, because a
  // referrer we did not expect is the most interesting row on the page, but these four are the ones
  // that get compared week over week.
  const HEADLINE = ['SOCIAL  facebook', 'SOCIAL  x / twitter', 'SEARCH  google', 'SEARCH  bing'];
  const bucket = new Map();
  let unref = { views: 0, visitors: 0 };
  for (const r of rows) {
    const host = r.referrerHostname ?? '';
    const views = Number(r.views ?? 0);
    const visitors = Number(r.visitors ?? 0);
    if (!host) { unref = { views, visitors }; continue; }
    const hit = GROUPS.find(([, re]) => re.test(host));
    const key = hit ? hit[0] : `OTHER   ${host}`;
    const e = bucket.get(key) || { views: 0, visitors: 0 };
    e.views += views; e.visitors += visitors;
    bucket.set(key, e);
  }
  console.log('   ' + pad('source', 30) + rpad('views', 8) + rpad('visitors', 10));
  console.log('   ' + '-'.repeat(48));
  let refViews = 0;
  for (const [k, v] of [...bucket].sort((a, b) => b[1].views - a[1].views)) {
    console.log('   ' + pad(k, 30) + rpad(num(v.views), 8) + rpad(num(v.visitors), 10));
    refViews += v.views;
  }
  console.log('   ' + '-'.repeat(48));
  console.log('   ' + pad('TOTAL REFERRED (trustworthy)', 30) + rpad(num(refViews), 8));
  console.log('\n   CONFIRMED REFERRAL VISITORS — the weekly number');
  let headVisitors = 0;
  for (const k of HEADLINE) {
    const v = bucket.get(k) || { views: 0, visitors: 0 };
    headVisitors += v.visitors;
    console.log('   ' + pad('  ' + k.split(/\s+/).slice(1).join(' '), 30) + rpad(num(v.visitors), 8) + '  visitors');
  }
  console.log('   ' + pad('  FACEBOOK + X + GOOGLE + BING', 30) + rpad(num(headVisitors), 8) + '  visitors');

  // ── PER-SOURCE CHANGE, MEASURED RATHER THAN REMEMBERED ───────────────────
  //
  // ⚠️ A SNAPSHOT CANNOT SHOW A TREND, AND QUOTING LAST WEEK FROM MEMORY IS HOW A ROUNDED NUMBER
  // BECOMES A FACT. Each run with --record appends one line to docs/audience-history.jsonl and
  // prints the delta against the previous recorded run of the SAME window length. Comparing a
  // 7-day run to a 30-day one would be meaningless, so it does not.
  //
  // ⚠️ A DELTA IS NOT AN ATTRIBUTION. The rolling window moves every hour, so two runs a day apart
  // share six days of traffic; a few visitors of movement is the window sliding, not a result. No
  // post has been published, so nothing here can be credited to one.
  try {
    const { readFileSync, appendFileSync, existsSync } = await import('node:fs');
    const HIST = 'docs/audience-history.jsonl';
    const row = { ts: new Date().toISOString(), days: DAYS,
      visitors: t ? t.visitors : null, views: t ? t.views : null,
      facebook: (bucket.get('SOCIAL  facebook') || { visitors: 0 }).visitors,
      x: (bucket.get('SOCIAL  x / twitter') || { visitors: 0 }).visitors,
      google: (bucket.get('SEARCH  google') || { visitors: 0 }).visitors,
      bing: (bucket.get('SEARCH  bing') || { visitors: 0 }).visitors,
      total: headVisitors };
    const prior = existsSync(HIST)
      ? readFileSync(HIST, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
        .filter((r) => r.days === DAYS).pop()
      : null;
    if (prior) {
      const d = (k) => { const v = row[k] - prior[k]; return (v > 0 ? '+' : '') + v; };
      console.log(`\n   CHANGE BY SOURCE since the previous ${DAYS}-day run (${prior.ts.slice(0, 16)}Z)`);
      console.log('   ' + pad('  facebook', 30) + rpad(d('facebook'), 8)
        + pad('  google', 12) + rpad(d('google'), 8));
      console.log('   ' + pad('  x / twitter', 30) + rpad(d('x'), 8)
        + pad('  bing', 12) + rpad(d('bing'), 8));
      console.log('   ' + pad('  TOTAL', 30) + rpad(d('total'), 8)
        + '   (window slides hourly — small moves are the window, not a result)');
    }
    if (process.argv.includes('--record')) {
      appendFileSync(HIST, JSON.stringify(row) + '\n');
      console.log(`   recorded to ${HIST}`);
    } else {
      console.log('   (pass --record to append this run to docs/audience-history.jsonl)');
    }
  } catch (e) {
    console.log(`   history unavailable: ${e.message}`);
  }
  console.log('   ' + pad('(not set) — see note', 30) + rpad(num(unref.views), 8) + rpad(num(unref.visitors), 10));
  console.log('      ^ mixes real direct visits with our own headless-Chrome verification,');
  console.log('        which fires Web Analytics and cannot be filtered out. Treat as a ceiling.');
  // ⚠️ THE OBVIOUS FILTER WAS TRIED AND IS WORTHLESS HERE. Grouping this same metric by
  // isBot / botStatus / botCategory on 2026-12-12 returned ONE row: isBot="false", empty status,
  // empty category, every visitor in it. Vercel's bot classification never fires on this dataset,
  // because anything that does not execute client JS never reaches Web Analytics in the first
  // place — and our own Chrome-driven verification does execute it. So there is no server-side
  // exclusion to apply, and the referred subset above is the ONLY way to exclude our own testing.
} else {
  console.log('   UNAVAILABLE — no parseable referrer rows returned.');
}

// ── 3. VERIFIED CRAWLERS ──────────────────────────────────────────────────
console.log('\n3. VERIFIED CRAWLERS   (Vercel resolves these by IP, not user-agent)');
const bots = ['googlebot', 'bingbot', 'gptbot', 'perplexitybot', 'claudebot', 'ahrefsbot'];
console.log('   ' + pad('bot', 18) + rpad('requests', 10) + '  allow/challenge');
console.log('   ' + '-'.repeat(48));
for (const b of bots) {
  const o = run(['vercel', 'firewall', 'traffic', 'inspect', 'bot', b, '--since', SINCE, '--json']);
  if (!o || typeof o.total !== 'number') { console.log('   ' + pad(b, 18) + rpad('n/a', 10)); continue; }
  const s = o.stats || {};
  console.log('   ' + pad(b, 18) + rpad(num(o.total), 10)
    + '  ' + num(s.allow || 0) + ' / ' + num(s.challenge || 0));
}

// ── 4. WHAT GOOGLE SPENT ITS CRAWL ON ─────────────────────────────────────
const gb = run(['vercel', 'firewall', 'traffic', 'inspect', 'bot', 'googlebot',
  '--since', SINCE, '--group-by', 'path', '--limit', '100', '--json']);
console.log('\n4. WHAT GOOGLE SPENT ITS CRAWL ON');
if (gb?.breakdown?.groups?.length) {
  const C = { asset: 0, robots: 0, sitemap: 0, page: 0 };
  const isAsset = (p) => p.startsWith('/_next/') || /\.(js|css|woff2?|png|svg|ico|jpg|webp)$/.test(p);
  for (const r of gb.breakdown.groups) {
    const p = r.value, n = r.total;
    if (isAsset(p)) C.asset += n;
    else if (p === '/robots.txt') C.robots += n;
    else if (p.includes('sitemap')) C.sitemap += n;
    else C.page += n;
  }
  const seen = C.asset + C.robots + C.sitemap + C.page;
  const pc = (v) => (100 * v / seen).toFixed(1) + '%';
  console.log('   static JS/CSS assets :', rpad(num(C.asset), 7), rpad(pc(C.asset), 8));
  console.log('   /robots.txt          :', rpad(num(C.robots), 7), rpad(pc(C.robots), 8));
  console.log('   sitemaps             :', rpad(num(C.sitemap), 7), rpad(pc(C.sitemap), 8));
  console.log('   HTML PAGES           :', rpad(num(C.page), 7), rpad(pc(C.page), 8),
    ' <- the only bucket that can ever rank');
  console.log('   (top 100 paths =', num(seen), 'of', num(gb.total), 'total requests)');
} else {
  console.log('   UNAVAILABLE — firewall breakdown returned nothing.');
}

// ── 5. WHAT CANNOT BE MEASURED FROM HERE ──────────────────────────────────
console.log('\n5. NOT MEASURABLE FROM THIS REPO — do not estimate these');
console.log('   · Impressions, CTR, average position, and per-query data.');
console.log('     Google Search Console only. The property is DNS-verified with NO API');
console.log('     credentials, so an owner export is the single source. Referral-attributed');
console.log('     google.com visits in section 2 are a LOWER BOUND on organic clicks, not a');
console.log('     substitute: a referrer is stripped on many Android and iOS in-app browsers.');
console.log('   · Indexed-vs-discovered counts, per sitemap. Search Console Sitemaps report only.');
console.log('   · Anything about Bing visibility. There is still no Bing Webmaster Tools');
console.log('     property, and section 3 shows Bingbot crawls far harder than Googlebot.');
console.log('   · Time on page / scroll depth. Web Analytics page views carry no duration,');
console.log('     so "engaged visitor" is approximated by pages-per-visitor and nothing else.');
console.log('\n' + '='.repeat(76));
