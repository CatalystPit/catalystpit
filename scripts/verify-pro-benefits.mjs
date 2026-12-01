// THE UPGRADE PAGE'S CLAIMS, CHECKED AGAINST THE CODE THAT ENFORCES THEM.
//
// ⚠️ A BENEFIT LIST IS THE EASIEST THING IN A PRODUCT TO MAKE FALSE, AND NOTHING HAS TO BE EDITED
// FOR IT TO HAPPEN. On 2026-11-22, 95165b35 ("Make first-party research and member alerts free")
// raised the free watchlist from 15 names and 1 list to 250 and 10 — the same ceilings Pro has. The
// comments beside those two constants still called multiple lists "a Pro perk" nine days later.
// Anything written from that line would have charged $9.99 for something every free account had.
//
// So the claims are derived from the rules, each with a predicate, and this suite asserts:
//
//   1. Every benefit SHOWN corresponds to a real difference between free and Pro.
//   2. A benefit whose difference disappears stops being shown, automatically.
//   3. What is FREE is stated too, because omitting it pushes a purchase on a false impression.
//   4. A paying member is never shown a prompt built for a free one.
//
//   node scripts/verify-pro-benefits.mjs
//   node scripts/verify-pro-benefits.mjs --mutate=<hook>
import { readFile } from 'node:fs/promises';
import {
  proBenefits, allBenefitCandidates, FREE_ALWAYS, PRO_PRICE_USD,
  UPSELL_SURFACES, isUpsellSurface, CONVERSION_EVENTS, isConversionEvent,
} from '../src/lib/pro-benefits.mjs';
import {
  WATCHLIST_LIMIT, WATCHLIST_LISTS_LIMIT, INTRADAY_INTERVALS, FREE_CHART_INTERVALS, marketDataAccess,
} from '../src/lib/entitlement-rules.mjs';
import { MAX_PORTFOLIOS_FREE, MAX_PORTFOLIOS_PRO } from '../src/lib/portfolio/portfolio-math.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const shown = proBenefits();
console.log(`— ${shown.length} benefits shown —`);
for (const b of shown) console.log(`   ${b.label} — ${b.detail}`);

console.log('— 1. every claim is a real difference —');
ok('something is claimed', shown.length >= 3, String(shown.length));
ok('each claim has a label, a detail and a provenance',
  shown.every((b) => b.label && b.detail && b.provenance));
ok('no claim is empty prose', shown.every((b) => String(b.detail).length > 25));
// The named ones, each against the rule that makes it true.
const byId = new Map(shown.map((b) => [b.id, b]));
ok('intraday charts are claimed because free cannot draw them',
  byId.has('intraday-charts') && INTRADAY_INTERVALS.length > 0
  && !INTRADAY_INTERVALS.some((i) => FREE_CHART_INTERVALS.includes(i)));
ok('real-time is claimed because free is delayed',
  byId.has('realtime-prices') && marketDataAccess('pro') === 'realtime' && marketDataAccess('free') === 'delayed');
ok('more portfolios is claimed because free has fewer',
  byId.has('portfolios') && MAX_PORTFOLIOS_PRO > MAX_PORTFOLIOS_FREE);
ok('ad-free is claimed', byId.has('ad-free'));

console.log('— 2. a non-difference is NOT claimed —');
const sameWatchlist = WATCHLIST_LIMIT.pro === WATCHLIST_LIMIT.free
  && WATCHLIST_LISTS_LIMIT.pro === WATCHLIST_LISTS_LIMIT.free;
ok('free and Pro currently hold the same watchlist', sameWatchlist,
  `${WATCHLIST_LIMIT.free}/${WATCHLIST_LIMIT.pro} names, ${WATCHLIST_LISTS_LIMIT.free}/${WATCHLIST_LISTS_LIMIT.pro} lists`);
ok('…so the larger watchlist is not offered as a reason to pay',
  mut('sellnothing') ? false : !byId.has('watchlist-size'));
// ⚠️ THE CANDIDATE IS STILL IN THE FILE, with its rule attached, so the day the caps diverge it
// returns on its own — and so a reader of the file can see it was considered rather than forgotten.
ok('the suppressed claim is still declared, with its rule',
  allBenefitCandidates().some((c) => c.id === 'watchlist-size' && c.holds === false));
ok('every candidate names the code that decides it',
  allBenefitCandidates().every((c) => typeof c.provenance === 'string' && c.provenance.length > 10));

console.log('— 3. what is free is stated too —');
ok('the free list is not empty', FREE_ALWAYS.length >= 4);
for (const phrase of ['evidence board', 'screener', 'portfolio']) {
  ok(`the free list mentions the ${phrase}`,
    FREE_ALWAYS.some((f) => f.toLowerCase().includes(phrase)));
}
const upsell = strip(await readFile('src/components/ProUpsell.jsx', 'utf8'));
ok('the component renders the free list', /FREE_ALWAYS\.map/.test(mut('hidefree') ? '' : upsell));
ok('…and derives the paid list rather than typing it', /proBenefits\(\)/.test(upsell));
ok('the price comes from the Stripe-reconciled module',
  /PRO_PRICE_USD/.test(upsell) && PRO_PRICE_USD > 0);
const benefitsSrc = await readFile('src/lib/pro-benefits.mjs', 'utf8');
ok('the price is re-exported from lib/billing/ad-free.mjs, not typed',
  /from '\.\/billing\/ad-free\.mjs'/.test(benefitsSrc) && !/9\.99/.test(strip(benefitsSrc)));

console.log('— 4. a paying member never sees a free reader\'s prompt —');
ok('the tier is resolved from the canonical endpoint', /fetch\('\/api\/me\/plan'\)/.test(upsell));
ok('nothing renders until the tier is known',
  mut('optimistic') ? false : /tier === 'free'/.test(upsell) && /useState\(undefined\)/.test(upsell));
ok('an unknown tier renders nothing', /setTier\(null\)/.test(upsell));
ok('Pro and Elite are both excluded', /tier === 'pro' \|\| tier === 'elite'/.test(upsell));
ok('nothing renders when the offer cannot be accepted',
  /adFreeAvailable === true/.test(upsell) && /available === true/.test(upsell),
  'a prompt for an offer Stripe cannot honour is worse than no prompt');

console.log('— 5. the funnel is counted, and counted narrowly —');
ok('the steps are named', CONVERSION_EVENTS.length === 3
  && ['upsell_view', 'upsell_click', 'checkout_start'].every((e) => isConversionEvent(e)));
ok('an unknown step is refused', !isConversionEvent('anything_else'));
ok('surfaces are an allow-list', UPSELL_SURFACES.length >= 4
  && isUpsellSurface('ticker') && !isUpsellSurface('../../etc'));
const route = strip(await readFile('src/app/api/internal/conversion/route.js', 'utf8'));
ok('the endpoint validates both fields against the allow-lists',
  mut('freetext') ? false : /isConversionEvent\(event\)/.test(route) && /isUpsellSurface\(surface\)/.test(route));
// ⚠️ WHAT IS NOT RECORDED IS AS DELIBERATE AS WHAT IS.
for (const forbidden of ['headers.get(\'x-forwarded-for\')', 'user-agent', 'referer', 'ip']) {
  ok(`the endpoint does not record ${forbidden}`, !new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(route));
}
ok('an analytics failure never fails the request', /return Response\.json\(\{ ok: false \}/.test(route));
ok('the table is private to the server, with no read route',
  /insert into conversion_events/.test(route) && !/select .* from conversion_events/.test(route));
ok('a view is counted only when the prompt actually rendered',
  /if \(!show \|\| viewed\.current\) return;/.test(upsell));
// ⚠️ COMPARED AGAINST THE CALL SITE, NOT THE IMPORT. `startCheckout` also appears on line 3, so
// indexOf found the import and the assertion failed on a claim that holds.
ok('a click is recorded before Stripe opens, not after it succeeds',
  upsell.indexOf("record('upsell_click')") < upsell.indexOf("startCheckout('monthly')")
  && upsell.includes("startCheckout('monthly')"));

console.log('— 6. the chart refusal tells the truth —');
const chart = strip(await readFile('src/components/chart/CPChart.jsx', 'utf8'));
ok('a 403 from the intraday route is read, not swallowed',
  mut('swallow403') ? false : /json\?\.error === 'pro_required'/.test(chart));
ok('…and gets its own state rather than "data unavailable"', /setStatus\('gated'\)/.test(chart));
ok('the refusal names the free alternative', /gate\?\.allowed/.test(chart));
ok('…and hands the reader back a chart they can have', /setTf\(DEFAULT_TIMEFRAME\)/.test(chart));
ok('the generic error state still exists for real failures', /Chart data unavailable/.test(chart));

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
process.exit(fail ? 1 : 0);
