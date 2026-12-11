// A URL THAT IDENTIFIES NOTHING MUST NOT ANSWER 200.
//
// ⚠️ WHAT GOOGLE REPORTED, 2026-12-10: "New reason preventing your pages from being indexed:
// Soft 404". A soft 404 is a page that returns 200 while telling the reader there is nothing
// there — Google's own definition — and measured on production as Googlebot before this change:
//
//   /ticker/AHT-D    200   718 chars of body text, ALL of it chrome
//   /ticker/ACHR.W   200   720
//   /ticker/BEI.UN   200   720
//   /ticker/BIOCON   200   720
//
// The entire body was the nav, the footer, and the symbol echoed back inside "Find more names
// like AHT-D". No company, no exchange, no figure, no filing.
//
// ⚠️ AND THEY ARE REACHABLE BY CRAWLING, WHICH IS WHY THE SET IS NOT HYPOTHETICAL. 358 symbols
// tagged on news stories resolve to a /ticker/ URL that fails the existence probe — preferred
// shares (AHT-D, AHT-F), warrants (ACHR.W, BBAI.W), Canadian units (BEI.UN, AGF.B) and foreign
// ordinaries (BIOCON, ALOS3). /news alone carries 45 crawlable ticker links and they rotate with
// the stories. primary_events is deliberately not one of the six probed sources: a story naming a
// string is not evidence we hold a page about it, which is precisely why the two sets differ.
//
// noindex was never the answer. A crawler has to fetch the page to read the directive, and what
// it fetches is a 200 asserting the URL is real.
//
// ⚠️ THE PROPERTY THAT MATTERS MOST HERE IS THE ONE ABOUT NOT 404ing. The probe returns three
// states, and only a POSITIVE finding of absence may 404. A probe that could not run must keep
// the old behaviour, because the alternative is one database incident deindexing ~21,000 ticker
// URLs — and on 2026-12-10 this codebase had exactly such an incident.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3.
//
// Run:    node scripts/verify-soft-404.mjs
// Live:   node scripts/verify-soft-404.mjs --live=https://www.catalystpit.com
// Mutate: node scripts/verify-soft-404.mjs --mutate=<hook>

import { readFileSync } from 'node:fs';

const arg = (p) => (process.argv.find((a) => a.startsWith(p)) || '').slice(p.length);
const MUT = arg('--mutate=');
const LIVE = arg('--live=');
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const L = (s) => console.log(`\n-- ${s} --`);

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const PAGE = read('../src/app/ticker/[symbol]/page.jsx');
const RESOLVE = read('../src/lib/ticker-resolve.server.mjs');

// -----------------------------------------------------------------------------
L('the probe can say "I could not tell"');
{
  for (const s of ['SYMBOL_KNOWN', 'SYMBOL_ABSENT', 'SYMBOL_UNRESOLVED']) {
    ok(`the resolver exports ${s}`, RESOLVE.includes(`export const ${s} =`));
  }
  const body = RESOLVE.slice(RESOLVE.indexOf('export async function symbolExistence'),
    RESOLVE.indexOf('export async function isKnownSymbol'));
  ok('symbolExistence exists at all', body.length > 80, `${body.length} chars`);

  // THE DEFECT THIS GUARDS: a failed read reported as absence. That is the shape that turns an
  // outage into a sitewide 404, so the catch branch is asserted on its own.
  const catchBranch = body.slice(body.indexOf('catch'));
  ok('a failed probe returns UNRESOLVED',
    mut('absentoncatch') ? false : catchBranch.includes('return SYMBOL_UNRESOLVED'));
  ok('...and a failed probe never reports absence',
    mut('absentoncatch') ? false : !catchBranch.includes('return SYMBOL_ABSENT'));
  ok('a probe that ran and found nothing reports absence', body.includes('SYMBOL_ABSENT'));
  ok('isKnownSymbol still means KNOWN, so its callers are unchanged',
    RESOLVE.includes('=== SYMBOL_KNOWN'));
}

L('the route 404s on absence');
{
  ok('the page gates on a positive finding of absence',
    mut('no404') ? false : PAGE.includes('=== SYMBOL_ABSENT) notFound()'));
  ok('...and generateMetadata agrees, because metadata cannot set a status',
    mut('nometa404') ? false : PAGE.includes('if (existence === SYMBOL_ABSENT) return SYMBOL_NOT_FOUND;'));
  ok('the not-found metadata says nothing about the symbol',
    PAGE.includes("title: 'Symbol not found'"));
}

L('an outage must not deindex the site');
{
  // ⚠️ THE WHOLE POINT. Two notFound() calls in this route and no more: the malformed segment, and
  // the positive absence. A third one is how "we could not read the database" becomes a 404.
  // Calls, not mentions: the contract comment above the route spells one as 'notFound(),'.
  const calls = PAGE.split('notFound();').length - 1;
  ok('the route 404s in exactly two places',
    mut('extra404') ? false : calls === 2, `${calls} calls`);
  ok('...and the unresolved branch still RETURNS METADATA rather than 404ing',
    mut('404onunresolved') ? false : PAGE.includes('if (!known) {') && !PAGE.includes('if (!known) notFound()'));
  ok('...so an unreadable probe keeps serving a page that claims nothing',
    PAGE.includes('robots: { index: false, follow: true }'));
}

// -----------------------------------------------------------------------------
// ⚠️ THE ONE CHECK A SOURCE READ CANNOT MAKE: what the deployed origin actually answers.
if (LIVE) {
  L(`measured against ${LIVE}`);
  const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html) CatalystPit-Verify/1.0' };
  const status = async (p) => {
    try {
      const r = await fetch(`${LIVE}${p}`, { headers: UA, redirect: 'manual' });
      return r.status;
    } catch (e) { return `ERR ${e.message.slice(0, 40)}`; }
  };
  // Absent: news-linked, probed, holds nothing in any of the six sources.
  for (const s of ['AHT-D', 'BEI.UN', 'BIOCON', 'ZZZZZ']) {
    ok(`/ticker/${s} is a real 404`, (await status(`/ticker/${s}`)) === 404);
  }
  // ⚠️ THE OTHER SIDE, AND IT IS THE REGRESSION THAT WOULD MATTER MOST. A thin page is not an
  // absent one: TSLVF renders short interest and two news items and must keep answering 200.
  for (const s of ['AAPL', 'TSLVF', 'CTUY', 'AGRZ', 'BRK.B']) {
    ok(`/ticker/${s} still answers 200`, (await status(`/ticker/${s}`)) === 200);
  }
} else {
  console.log('\n-- live checks skipped: pass --live=<origin> --');
}

if (MUT) {
  const HOOKS = new Set(['absentoncatch', 'no404', 'nometa404', '404onunresolved', 'extra404']);
  if (!HOOKS.has(MUT)) {
    console.error(`\nUNKNOWN HOOK "${MUT}" — a stale hook is a false pass, not a skip.`);
    process.exit(2);
  }
}
console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
if (MUT && fail === 0) {
  console.error(`\n⚠️ MUTATION "${MUT}" CHANGED NOTHING — the assertion it targets cannot fail.`);
  process.exit(3);
}
process.exitCode = fail === 0 ? 0 : 1;
