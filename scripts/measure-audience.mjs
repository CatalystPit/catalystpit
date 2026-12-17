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
//
// ── ⚠️ A REFERRER IS NOT A CHANNEL: FACEBOOK HERE IS BOUGHT TRAFFIC ────────
//
// Corrected 2026-12-16, after the owner confirmed Facebook visitors come from PAID Meta
// advertising. Until then this script summed Facebook with Google, Bing and X into one
// "CONFIRMED REFERRAL VISITORS" headline, and every report built on it presented bought
// clicks as audience growth. Facebook is now reported on its own, outside the baseline,
// and labelled PAID? because no dimension available here can separate a paid click from
// an organic one — see the long note at the GROUPS table for what was tested and ruled out.
//
// Two numbers therefore exist and must never be added together in a growth claim:
//   ORGANIC BASELINE  search + AI engines + X + other earned referrers.
//   PAID/UNATTRIBUTED Facebook, whose paid share is unknown rather than estimated.
//
// Section 3's crawler counts are NOT traffic. A GPTBot fetch is a robot reading a page, and
// it belongs to the same family of mistakes: it is printed to show what is being crawled,
// never to imply a visitor.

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
  // AI engines are listed FIRST so a host like gemini.google.com is never swallowed by the
  // google search pattern below it.
  const GROUPS = [
    ['AI      chatgpt', /chatgpt\.com|openai\.com/i],
    ['AI      perplexity', /perplexity\.ai/i],
    ['AI      claude', /claude\.ai/i],
    ['AI      gemini', /gemini\.google\.com|bard\.google\.com/i],
    ['AI      copilot', /copilot\.microsoft\.com/i],
    ['AI      grok', /grok\.com|^x\.ai$/i],
    ['SEARCH  google', /^(www\.)?google\.|googlequicksearchbox|^google\.com$/i],
    ['SEARCH  bing', /^(www\.)?bing\.com|msn\.com/i],
    ['SEARCH  duckduckgo', /duckduckgo/i],
    ['PAID?   facebook', /facebook\.com$|^m\.facebook|^l\.facebook|^lm\.facebook/i],
    ['SOCIAL  x / twitter', /^t\.co$|twitter\.com|^x\.com$/i],
    ['SOCIAL  reddit', /reddit\.com/i],
    ['OWN     catalystpit', /catalystpit\.com/i],
  ];
  // ── ⚠️ FACEBOOK IS NOT IN THE ORGANIC BASELINE, AND IS NOT CALLED ORGANIC ────────────────
  //
  // The owner confirmed on 2026-12-16 that Facebook traffic comes from PAID Meta advertising.
  // Every earlier scorecard counted those visitors in a "FACEBOOK + X + GOOGLE + BING" headline
  // alongside organic search, which reported bought traffic as audience growth. It is split out
  // here and labelled PAID?, with the question mark meaning exactly what it says: this script
  // CANNOT tell a paid click from an organic one. Proven, not assumed — grouping this same metric
  // by utmSource, utmCampaign, utmMedium and queryString on 2026-12-17 returned a single
  // "(not set)" row covering all 651 views, the same answer those queries give for os, browser and
  // pathname: dimensions the API accepts and this project does not populate. The CDN request log
  // carries requestPath without its query string and is retained for hours, not weeks, so the
  // split cannot be recovered after the fact either.
  //
  // So the paid share is UNATTRIBUTED, never estimated. The host split below is printed as a
  // signal and must not be read as a measurement.
  const ORGANIC = ['SEARCH  google', 'SEARCH  bing', 'SEARCH  duckduckgo', 'SOCIAL  x / twitter',
    'SOCIAL  reddit', 'AI      chatgpt', 'AI      perplexity', 'AI      claude', 'AI      gemini',
    'AI      copilot', 'AI      grok'];
  const HEADLINE = ORGANIC;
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
  // ── THE ORGANIC BASELINE — the number the 90-day mission is actually judged on ──────────
  console.log('\n   ORGANIC REFERRAL VISITORS — the weekly number (NO paid traffic in here)');
  let headVisitors = 0;
  for (const k of HEADLINE) {
    const v = bucket.get(k) || { views: 0, visitors: 0 };
    if (!v.visitors) continue;                       // don't pad the list with zeroes
    headVisitors += v.visitors;
    console.log('   ' + pad('  ' + k.split(/\s+/).slice(1).join(' '), 30) + rpad(num(v.visitors), 8) + '  visitors');
  }
  const aiVisitors = ORGANIC.filter((k) => k.startsWith('AI'))
    .reduce((a, k) => a + (bucket.get(k)?.visitors ?? 0), 0);
  console.log('   ' + '-'.repeat(48));
  console.log('   ' + pad('  ORGANIC BASELINE', 30) + rpad(num(headVisitors), 8) + '  visitors');
  console.log('   ' + pad('  of which AI answer engines', 30) + rpad(num(aiVisitors), 8) + '  visitors');

  // ── PAID, STATED SEPARATELY AND NEVER ADDED TO THE LINE ABOVE ─────────────────────────
  const fb = bucket.get('PAID?   facebook') || { views: 0, visitors: 0 };
  console.log('\n   PAID / UNATTRIBUTED — Meta advertising, excluded from the baseline');
  console.log('   ' + pad('  facebook (all hosts)', 30) + rpad(num(fb.visitors), 8) + '  visitors');
  const fbHosts = rows.filter((r) => /facebook/i.test(r.referrerHostname || ''))
    .sort((a, b) => b.views - a.views);
  for (const r of fbHosts) {
    // l./lm. are Facebook's outbound link shim, which organic posts and comments tend to use;
    // a bare facebook.com/m.facebook.com referrer is more typical of an ad. A TENDENCY, NOT A TEST:
    // both hosts appear for both kinds of click, so this never becomes a paid/organic number.
    const shim = /^l\.|^lm\./i.test(r.referrerHostname) ? '  (link shim — more often organic)' : '';
    console.log('   ' + pad(`    ${r.referrerHostname}`, 30) + rpad(num(r.visitors), 8) + `  visitors${shim}`);
  }
  console.log('   ' + pad('  paid share of these', 30) + rpad('UNKNOWN', 8)
    + '  no utm/query dimension exists — see the note in this file');
  console.log(`   ${'-'.repeat(48)}`);
  console.log('   ' + pad('  ORGANIC + PAID', 30) + rpad(num(headVisitors + fb.visitors), 8)
    + '  visitors  <- never quote this as growth');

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
    // `total` is the ORGANIC baseline and excludes facebook, which is recorded beside it as paid.
    // Rows written before 2026-12-17 have facebook INSIDE total; they are kept rather than rewritten,
    // because a measurement history that gets edited is no longer a measurement history. The
    // `organic` key is what later runs compare, and its absence marks the pre-correction rows.
    const row = { ts: new Date().toISOString(), days: DAYS,
      visitors: t ? t.visitors : null, views: t ? t.views : null,
      facebook_paid: (bucket.get('PAID?   facebook') || { visitors: 0 }).visitors,
      x: (bucket.get('SOCIAL  x / twitter') || { visitors: 0 }).visitors,
      google: (bucket.get('SEARCH  google') || { visitors: 0 }).visitors,
      bing: (bucket.get('SEARCH  bing') || { visitors: 0 }).visitors,
      ai: aiVisitors,
      organic: headVisitors,
      total: headVisitors };
    const prior = existsSync(HIST)
      ? readFileSync(HIST, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
        .filter((r) => r.days === DAYS).pop()
      : null;
    if (prior) {
      const d = (k) => {
        if (prior[k] == null) return 'n/a';          // pre-correction row: the key did not exist
        const v = row[k] - prior[k]; return (v > 0 ? '+' : '') + v;
      };
      console.log(`\n   CHANGE BY SOURCE since the previous ${DAYS}-day run (${prior.ts.slice(0, 16)}Z)`);
      console.log('   ' + pad('  google', 30) + rpad(d('google'), 8)
        + pad('  bing', 12) + rpad(d('bing'), 8));
      console.log('   ' + pad('  x / twitter', 30) + rpad(d('x'), 8)
        + pad('  ai engines', 12) + rpad(d('ai'), 8));
      console.log('   ' + pad('  ORGANIC BASELINE', 30) + rpad(d('organic'), 8)
        + '   (window slides hourly — small moves are the window, not a result)');
      console.log('   ' + pad('  facebook (paid, not growth)', 30) + rpad(d('facebook_paid'), 8));
      if (prior.organic == null) {
        console.log('   ^ "n/a" means the previous run predates the 2026-12-16 paid-traffic'
          + ' correction and counted Facebook inside its total.');
      }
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
console.log('   ⚠️ THESE ARE ROBOTS, NOT VISITORS. Crawl volume is not growth and must never be');
console.log('   reported as traffic, reach or audience. A training crawler (GPTBot, ClaudeBot) is');
console.log('   not even an AI-search fetch; AI-driven VISITS appear in section 2 under AI, or not');
console.log('   at all. Section 2 is the audience; this section is only what is being read.');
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
