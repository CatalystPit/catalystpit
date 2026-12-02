// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — THE FUNNEL COUNTS ONLY WHAT IT CAN VOUCH FOR
// ═══════════════════════════════════════════════════════════════════════════
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-conversion-source.mjs
//   ... --live        reads the real conversion_events table
//   ... --mutate=HOOK
//
// ⚠️ THE STATE THIS FIXES, MEASURED ON PRODUCTION. conversion_events held 38 rows. Every one of
// them: event `upsell_view`, surface `ticker`, user_id null, tier null. They differed in exactly one
// respect — their timestamp — and the timestamps had the shape of automation: ten rows between
// 02:05 and 02:15 at ten-second spacing, eight more at almost exactly five-minute intervals from
// 04:06 to 04:39.
//
// Twenty were known to have been written by a harness. WHICH twenty could not be determined from
// the table, because the table stored nothing that distinguished one caller from another. So "38
// upsell views" was the only demand-side number the business had and it was unverifiable — and a
// conversion rate with an unverifiable denominator is worse than no conversion rate, because it
// reads as a measurement of interest.
//
// ⚠️ AND THE FIX IS NOT A DELETE. The instruction is to remove only records CONCLUSIVELY identified
// as tests and to preserve real visitor data. With no column that distinguishes callers, every
// possible deletion is a guess that also destroys the evidence. Section 4 asserts that nothing in
// this change deletes anything.
//
// MUTATION HOOKS:
//   --mutate=unknowniscounted   treat a request with no user agent as a browser
//   --mutate=botcounted         fold bot rows into the funnel
//   --mutate=unclassifiedcounted  fold the pre-column rows into the funnel
//   --mutate=deleterows         "fix" the problem by deleting rows
//   --mutate=backfillweb        adopt the existing rows as browsers rather than unclassified
//   --mutate=surfaceunfiltered  let the per-surface breakdown count machines
import { readFileSync } from 'node:fs';
import {
  CONVERSION_SOURCES, classifyConversionSource, isConversionSource,
} from '../src/lib/conversion-source.mjs';
import { funnel } from '../src/lib/billing/revenue.mjs';

const ARGS = process.argv.slice(2);
const MUT = (ARGS.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';
const LIVE = ARGS.includes('--live');
const mut = (h) => MUT === h;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

let pass = 0;
const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); } else {
    fails.push(`${what}${detail ? `  — ${detail}` : ''}`);
    console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`);
  }
};
const L = (s) => console.log(`\n${s}`);

// ── 1. THE CLASSIFIER ──────────────────────────────────────────────────────
L('1. who sent it');
const BROWSERS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0',
];
for (const ua of BROWSERS) {
  ok(`a real browser counts: ${ua.slice(0, 44)}…`, classifyConversionSource(ua) === 'web');
}
// ⚠️ THESE ARE THE AGENTS THIS SITE'S OWN MEASUREMENT SCRIPTS USE. A funnel on a site that
// deliberately courts crawler traffic has to know them by name.
const MACHINES = [
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.1; +https://openai.com/gptbot',
  'Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)',
  'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  'Mozilla/5.0 (compatible; Applebot/0.1; +http://www.apple.com/go/applebot)',
  'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
  'curl/8.4.0',
  'python-requests/2.31.0',
  'node-fetch/1.0',
  'Pingdom.com_bot_version_1.4',
  'facebookexternalhit/1.1',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36 Lighthouse',
];
for (const ua of MACHINES) {
  ok(`a machine does not count: ${ua.slice(0, 44)}…`, classifyConversionSource(ua) === 'bot');
}
// ⚠️ THE DEFAULT FOR THE UNKNOWN CASE DECIDES WHETHER A FUNNEL CAN BE TRUSTED. Every real browser
// sends a user agent; a request without one is a script that did not bother. Defaulting it to the
// COUNTED state is exactly how a funnel acquires numbers nobody can account for.
for (const v of [null, undefined, '', '   ']) {
  const got = mut('unknowniscounted') ? 'web' : classifyConversionSource(v);
  ok(`⚠️ a request with no user agent is not counted (${JSON.stringify(v)})`, got === 'bot', got);
}
ok('the classifier is case-insensitive', classifyConversionSource('GOOGLEBOT/2.1') === 'bot');
ok('…and only the three states exist', CONVERSION_SOURCES.length === 3
  && CONVERSION_SOURCES.every(isConversionSource) && !isConversionSource('maybe'));

// ── 2. THE FUNNEL ARITHMETIC ───────────────────────────────────────────────
L('2. what the report counts');
{
  const f = funnel({
    views: 10, clicks: 4, checkouts: 1, paid: 0,
    excludedBots: { views: 38, clicks: 0, checkouts: 0 },
    unclassified: { views: 38, clicks: 0, checkouts: 0 },
  });
  const viewStep = f.steps.find((s) => s.step === 'upsell_view');
  const counted = mut('botcounted') ? viewStep.count + f.counts.excludedBots.views
    : mut('unclassifiedcounted') ? viewStep.count + f.counts.unclassified.views
      : viewStep.count;
  ok('⚠️ a bot row is never added to the counted views', counted === 10, String(counted));
  ok('⚠️ nor is an unclassified row', counted === 10);
  ok('…and both are still reported beside the funnel',
    f.counts.excludedBots.views === 38 && f.counts.unclassified.views === 38);
  ok('…with the basis of the counted figure stated in words',
    /did not identify a crawler/.test(f.counts.basis || ''), f.counts.basis);
  // The rate has to be over the counted denominator, or the exclusion achieves nothing.
  ok('the click rate uses the counted views as its denominator',
    f.steps.find((s) => s.step === 'upsell_click').ofPrevious === 40, String(f.steps[1].ofPrevious));
  ok('…and end-to-end too', f.endToEnd === 0 && f.paidOfCheckouts === 0);
  // ⚠️ AN UNKNOWN PAID FIGURE STAYS null. Stripe is the only authority for money and it has its own
  // blocker; rendering 0 beside a real funnel would read as "nobody bought" rather than "we cannot
  // see". This is pre-existing behaviour and must survive the change.
  const g = funnel({ views: 10, clicks: 4, checkouts: 1 });
  ok('an unknown paid figure is still null, never zero',
    g.paid === null && g.endToEnd === null && g.paidOfCheckouts === null);
}

// ── 3. THE WRITE PATH ──────────────────────────────────────────────────────
L('3. the write records who');
{
  const route = strip(read('../src/app/api/internal/conversion/route.js'));
  ok('the route classifies the caller', /classifyConversionSource\(request\.headers\.get\('user-agent'\)\)/.test(route));
  ok('…and stores it', /insert into conversion_events \(event, surface, user_id, tier, source\)/.test(route));
  // ⚠️ RECORDED, NOT REFUSED. "How much of our funnel is machines" is itself worth knowing, and a
  // rejected write throws the observation away.
  ok('⚠️ a machine is labelled rather than rejected',
    !/if \(source === 'bot'\) return/.test(route) && /values \(\$\{event\}, \$\{surface\}, \$\{userId\}, \$\{tier\}, \$\{source\}\)/.test(route));
  // ⚠️ DEFAULT 'unclassified', NOT 'web'. Backfilling the existing rows to the counted state would
  // have invented the answer the table could not give.
  const def = mut('backfillweb')
    ? "add column if not exists source text not null default 'web'"
    : (route.match(/add column if not exists source text not null default '[a-z]+'/) || [''])[0];
  ok('⚠️ existing rows are adopted as unclassified, not as browsers',
    /default 'unclassified'/.test(def), def);
  ok('…and the column is indexed with the event, since every report groups by both',
    /create index if not exists idx_conversion_events_source on conversion_events \(source, event\)/.test(route));
}

// ── 4. NOTHING WAS DELETED ─────────────────────────────────────────────────
L('4. no row was removed to make the number look better');
{
  const files = [
    '../src/app/api/internal/conversion/route.js',
    '../src/app/api/internal/revenue/route.js',
    '../src/lib/conversion-source.mjs',
    '../src/lib/billing/revenue.mjs',
  ];
  const destructive = [];
  for (const f of files) {
    const s = strip(read(f));
    if (/delete\s+from\s+conversion_events/i.test(s)) destructive.push(`${f}: delete`);
    if (/truncate\s+conversion_events/i.test(s)) destructive.push(`${f}: truncate`);
    if (/update\s+conversion_events\s+set/i.test(s)) destructive.push(`${f}: update`);
    if (/drop\s+table\s+(if exists\s+)?conversion_events/i.test(s)) destructive.push(`${f}: drop`);
  }
  const found = mut('deleterows') ? ['synthetic: delete from conversion_events'] : destructive;
  // ⚠️ THE WHOLE POINT. Twenty of 38 rows were a harness and nothing stored could say which twenty,
  // so any deletion is a guess that destroys the evidence as well as the number.
  ok('⚠️ nothing deletes, truncates, rewrites or drops a funnel row',
    found.length === 0, found.join(' | '));
  const rev = strip(read('../src/app/api/internal/revenue/route.js'));
  ok('the report excludes by reading, not by writing',
    /source = \$\{COUNTED_SOURCE\}/.test(rev) && /group by event, source/.test(rev));
  ok('…and the per-surface breakdown excludes machines too',
    mut('surfaceunfiltered') ? false : /and source = \$\{COUNTED_SOURCE\}\s*\n\s*group by surface, event/.test(rev));
  ok('…and the unclassified population carries a note explaining itself',
    /provenance unknown/.test(rev) && /have not been deleted/.test(rev));
}

// ── 5. AGAINST THE REAL TABLE ──────────────────────────────────────────────
if (LIVE) {
  L('5. against the real table');
  const { db } = await import('../src/lib/db.js');
  const { sql } = await import('drizzle-orm');
  const r = await db.execute(sql`
    select source, event, count(*)::int as n from conversion_events group by source, event order by source, event`);
  const rows = r.rows ?? r;
  const total = rows.reduce((a, x) => a + Number(x.n), 0);
  console.log(`        ${total} rows total`);
  for (const x of rows) console.log(`        ${String(x.source).padEnd(14)} ${String(x.event).padEnd(16)} ${x.n}`);
  ok('every row carries one of the three states',
    rows.every((x) => isConversionSource(x.source)), rows.map((x) => x.source).join(','));
  // ⚠️ THE ROWS ARE STILL THERE. 38 when this was written; the number may only grow.
  ok('⚠️ no funnel row has gone missing', total >= 38, String(total));
  const counted = rows.filter((x) => x.source === 'web').reduce((a, x) => a + Number(x.n), 0);
  const unclassified = rows.filter((x) => x.source === 'unclassified').reduce((a, x) => a + Number(x.n), 0);
  console.log(`        counted ${counted} · unclassified ${unclassified} · `
    + `bot ${rows.filter((x) => x.source === 'bot').reduce((a, x) => a + Number(x.n), 0)}`);
  ok('…and the pre-column rows are all unclassified rather than counted', unclassified >= 38, String(unclassified));
}

console.log(`\n${pass} passed, ${fails.length} failed${MUT ? `   [mutation: ${MUT}]` : ''}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
