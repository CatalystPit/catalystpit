// ─────────────────────────────────────────────────────────────────────────────
// THE NINE BUSINESS METRICS, EACH WITH A VALUE OR A NAMED BLOCKER.
//
//   node --env-file=.env.local scripts/measure-business-outcomes.mjs
//
// ⚠️ THIS SCRIPT'S JOB IS TO REFUSE TO GUESS. Seven of the nine metrics the business runs on are
// not reachable from a session, and the failure mode they invite is an estimate presented as a
// measurement. Every row below is either a number this script computed, or the exact reason there
// is no number and the exact thing the owner would have to do to produce one. Nothing is
// interpolated, modelled or inferred from a proxy.
//
// ⚠️ AND AN IndexNow 200 IS NOT INDEXING. It is a receipt that a submission was accepted. Google
// does not participate in IndexNow at all; Bing does, and its reporting lives in a Webmaster Tools
// property this account has never created. A submission count belongs under "supply", never under
// "visibility".
//
// ── STATUS AS OF 2026-12-03, at commit ab9918aa ─────────────────────────────
//
//   measurable here    eligible URLs, crawler fetchability, IndexNow receipts
//   owner's browser    Google impressions/clicks, branded split, index coverage,
//                      organic landing pages, organic pageviews, AdSense earnings
//   does not exist     Bing Webmaster property, AI-citation telemetry, a user table
// ─────────────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const BASE = argOf('--base', 'https://www.catalystpit.com').replace(/\/$/, '');

const pad = (s, n) => String(s).padEnd(n);
const rows = [];
const metric = (name, value, how) => rows.push({ name, value, how });
const blocked = (name, why, unblock) => rows.push({ name, value: null, why, unblock });

// ── 1. Eligible URLs: ours to count, and the only half of "indexed vs eligible" we hold ──
let eligible = null;
try {
  const r = await fetch(`${BASE}/sitemap.xml`);
  const xml = await r.text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  const by = {};
  for (const p of locs) { const k = p.split('/')[1] || '(root)'; by[k] = (by[k] || 0) + 1; }
  eligible = { total: locs.length, byRoute: by };
  metric('URLs we advertise as worth crawling', `${locs.length} total`
    + ` — ${by.ticker || 0} ticker, ${by.institutions || 0} manager, ${by.politicians || 0} member,`
    + ` ${locs.length - (by.ticker || 0) - (by.institutions || 0) - (by.politicians || 0)} rooms and legal`,
  'counted from the live sitemap.xml');
} catch (e) {
  blocked('URLs we advertise as worth crawling', `sitemap unreadable: ${String(e.message).slice(0, 60)}`, 'none');
}

// ── 2. Crawler fetchability: READINESS, and it must not be read as citation ──
//
// ⚠️ WHAT THIS DOES AND DOES NOT SHOW. A 200 with real content to GPTBot means an answer engine
// CAN read the page. It says nothing whatever about whether any engine has cited it — that would
// need either a paid monitoring product or a human asking the question and reading the answer.
const AGENTS = {
  Googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  Bingbot: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  GPTBot: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.1; +https://openai.com/gptbot',
  ClaudeBot: 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  PerplexityBot: 'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  'Google-Extended': 'Mozilla/5.0 (compatible; Google-Extended)',
};
const PROBE = ['/ticker/AAPL', '/institutions/berkshire-hathaway', '/politicians/C001055', '/consensus'];
const fetchability = [];
for (const [name, ua] of Object.entries(AGENTS)) {
  const per = [];
  for (const path of PROBE) {
    try {
      const r = await fetch(BASE + path, { headers: { 'user-agent': ua } });
      const html = await r.text();
      const words = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).length;
      per.push(`${path.split('/')[1]}:${r.status}/${words}w`);
    } catch (e) { per.push(`${path.split('/')[1]}:ERR`); }
  }
  fetchability.push(`${pad(name, 16)} ${per.join('  ')}`);
}
metric('answer-engine fetchability (status/words)', `\n      ${fetchability.join('\n      ')}`,
  'live fetches as each declared user agent — readiness only, NOT citation');

// ── 3. robots: nothing we serve may be blocking an engine we want ──
try {
  const r = await fetch(`${BASE}/robots.txt`);
  const txt = await r.text();
  const disallows = (txt.match(/^Disallow:\s*\S+/gim) || []).map((s) => s.trim());
  const blocks = /GPTBot|ClaudeBot|PerplexityBot|Google-Extended|CCBot/i.exec(txt);
  metric('robots.txt', `${disallows.length} Disallow rules`
    + `${blocks ? `, and it names ${blocks[0]}` : ', and it names no AI crawler (so none is blocked)'}`,
  'read from the live file');
} catch { blocked('robots.txt', 'unreadable', 'none'); }

// ── 4–9. the metrics that are not reachable, each with its precise reason ──
blocked('Google impressions and clicks',
  'the Search Console domain property is DNS-verified but has NO API credentials on this account —'
  + ' no service-account JSON, no OAuth client, no refresh token, and no GOOGLE_* variable in any'
  + ' env file. DNS verification lets a person read the dashboard; it is not programmatic access.',
  'either paste a Search Console Performance export, or create a GCP service account, enable the'
  + ' Search Console API and add its address as a full user on the domain property.');

blocked('branded versus nonbranded queries',
  'the same Search Console blocker. A query-level split exists nowhere else: no public endpoint'
  + ' reports which queries reached a site, and a site: search cannot distinguish intent.',
  'the Search Console access above, then split the query export on the brand terms.');

blocked('indexed versus eligible URLs',
  'the eligible half is measured above. The INDEXED half is reported only by Search Console\'s'
  + ' Index Coverage report — a site: query is a sampled, throttled estimate Google itself warns'
  + ' against using as a count.',
  'the Search Console access above; URL Inspection answers it one URL at a time in the meantime.');

blocked('Bing discovery and indexing',
  'there is no Bing Webmaster Tools property at all — no msvalidate.01 meta on the live site, no'
  + ' BingSiteAuth.xml, no _bing DNS record. There is nothing to read because the site was never'
  + ' added. Our IndexNow submissions are accepted and we cannot see what Bing did with them.',
  'add the site at bing.com/webmasters — importing from Search Console is the fast path since the'
  + ' domain is already verified there — then an API key follows.');

blocked('verified AI citations',
  'no telemetry exists for this. An engine that cites a page does not tell the page, and the only'
  + ' honest methods are a human asking the question and reading the answer, or a paid monitoring'
  + ' product the brief rules out. Referral traffic from chatgpt.com, perplexity.ai and claude.ai'
  + ' IS recorded by Vercel Web Analytics, which is a weaker signal and still needs a token.',
  'ask the questions by hand and record what was actually returned, with the date; or add a Vercel'
  + ' API token to read the referrer breakdown.');

blocked('organic landing-page visits',
  'Vercel Web Analytics is installed and collecting (@vercel/analytics, <Analytics /> in the root'
  + ' layout), so the owner can read landing pages, referrers and countries in the dashboard. No'
  + ' VERCEL_API_TOKEN is present, so it is not readable from a session.',
  'add a Vercel API token with read access to the project.');

blocked('organic ad-supported pageviews',
  'this is the Analytics blocker above intersected with the AdSense one: it needs pageviews by'
  + ' landing page AND whether a slot was eligible and filled on each.',
  'the Vercel token above, plus the AdSense access below.');

blocked('real AdSense earnings',
  'no OAuth client, no refresh token and no ADSENSE_* variable exists. The AdSense Management API'
  + ' needs a Google account authorization that only the owner can grant.',
  'create an OAuth client for the AdSense Management API and store a refresh token, or paste a'
  + ' report export.');

blocked('organic registrations and subscriptions',
  'users live in Clerk, not in our database — the only user-shaped table here is pit_profiles, a'
  + ' public-profile opt-in holding 4 rows, which is not a registration count. Subscriptions live'
  + ' in Stripe. Neither has a credential in this environment, and the brief forbids changing'
  + ' Stripe.',
  'read both dashboards, or add a read-only Clerk secret and a Stripe restricted key — the owner\'s'
  + ' call, since it is new credential surface for a reporting convenience.');

// ── OUTPUT ─────────────────────────────────────────────────────────────────
console.log(`\nBUSINESS OUTCOMES — ${BASE} — ${new Date().toISOString()}\n${'═'.repeat(78)}`);
let have = 0;
for (const r of rows) {
  if (r.value !== null) {
    have += 1;
    console.log(`\n✓ ${r.name}\n    ${r.value}\n    (${r.how})`);
  }
}
console.log(`\n${'─'.repeat(78)}\nNOT MEASURABLE FROM THIS SESSION — ${rows.length - have} of ${rows.length}\n`);
for (const r of rows) {
  if (r.value !== null) continue;
  console.log(`✗ ${r.name}`);
  console.log(`    why:      ${r.why}`);
  console.log(`    unblock:  ${r.unblock}\n`);
}
console.log('⚠️  No number above was estimated, modelled or inferred from a proxy. Where there is no'
  + '\n    number there is a blocker, and the blocker is the result.');
