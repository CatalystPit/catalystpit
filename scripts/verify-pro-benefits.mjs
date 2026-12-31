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
  WATCHLIST_LIMIT, WATCHLIST_LISTS_LIMIT, INTRADAY_INTERVALS, chartIntervalAllowed, marketDataAccess,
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
ok('only ad-free is sold', shown.length===1&&shown[0].id==='ad-free');
ok('each claim has a label, a detail and a provenance', shown.every(b=>b.label&&b.detail&&b.provenance));
ok('every label has explanatory detail', shown.every(b=>String(b.detail).length>25));
ok('intraday access is shared by signed-in free and Pro', INTRADAY_INTERVALS.length>0&&INTRADAY_INTERVALS.every(i=>chartIntervalAllowed('free',i)&&chartIntervalAllowed('pro',i)));
ok('portfolio capacity is shared', MAX_PORTFOLIOS_PRO===MAX_PORTFOLIOS_FREE);
ok('watchlists have the same limits', WATCHLIST_LIMIT.pro===WATCHLIST_LIMIT.free&&WATCHLIST_LISTS_LIMIT.pro===WATCHLIST_LISTS_LIMIT.free);
ok('the ad-only offer never sells a watchlist difference', mut('sellnothing')?false:!shown.some(b=>b.id==='watchlist-size'));
ok('price speed still differs subject to licensing', marketDataAccess('pro')==='realtime'&&marketDataAccess('free')==='delayed');
ok('price speed is not an upsell claim', mut('sellrealtime')?false:!shown.some(b=>b.id==='realtime-prices'));
ok('every candidate names the rule behind the claim', allBenefitCandidates().every(c=>typeof c.provenance==='string'&&c.provenance.length>10));
ok('all candidates are limited to ads', allBenefitCandidates().length===1&&allBenefitCandidates()[0].id==='ad-free');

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
for (const forbidden of ['headers.get(\'x-forwarded-for\')', 'referer', 'ip']) {
  ok(`the endpoint does not record ${forbidden}`, !new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(route));
}
ok('user agent is classified, not persisted raw', /classifyConversionSource\(request.headers.get\('user-agent'\)\)/.test(route) && /insert into conversion_events \(event, surface, user_id, tier, source\)/.test(route));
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
  mut('swallow403') ? false : /json\?\.error === 'sign_in_required'/.test(chart));
ok('…and gets its own state rather than "data unavailable"', /setStatus\('gated'\)/.test(chart));
ok('the refusal names the free alternative', /gate\?\.allowed/.test(chart));
ok('…and hands the reader back a chart they can have', /setTf\(DEFAULT_TIMEFRAME\)/.test(chart));
ok('the generic error state still exists for real failures', /Chart data unavailable/.test(chart));

console.log('— 7. every purchase surface derives its claims, none types them —');
//
// ⚠️ THE HOMEPAGE WAS SELLING ONE OF THE FOUR THINGS PRO ACTUALLY GIVES. Its pricing card carried a
// hardcoded three-line list, all of it about advertising — written when ad-free WAS the product, and
// left behind when Pro gained intraday charts, licensed real-time prices and ten portfolios. The
// most-visited page on the site therefore understated the offer, which is the mirror image of
// overselling it and just as wrong: a reader declines a purchase on a false impression.
//
// So the assertion is structural, on every surface that names a benefit: the list comes from
// proBenefits(), which reads the live entitlement rules, and is not a literal that can go stale
// while every test stays green.
const home = strip(await readFile('src/components/CatalystPit.jsx', 'utf8'));
ok('the homepage pricing card derives its benefit list', /proBenefits\(\)\.map/.test(home));
ok('…and imports it from the single source', /from "\.\.\/lib\/pro-benefits\.mjs"/.test(home));
ok('…and no longer carries the ad-only hardcoded list',
  !/No ads while your membership is active/.test(home));
ok('…and still says the research is free, which is the claim that stops it overselling',
  /All market intelligence remains free/.test(home));
// ⚠️ AND IT STILL MUST NOT GENERALISE REAL-TIME. The benefit's own text is the guard: it is phrased
// as what the licence allows, because callerRealtimeAccess legitimately falls back to delayed.
// The claim is withheld today, so this guard is dormant — and it stays, because the day somebody
// puts it back the only safe way to word it is still with the hedge.
const rt = proBenefits().find((b) => /real-time/i.test(b.label));
ok('the real-time claim is conditioned on the licence, not promised outright',
  !rt || /licence allows/i.test(rt.label), rt?.label);
ok('the benefits the product sells are all derived',
  proBenefits().length===1&&proBenefits()[0].id==='ad-free',
  JSON.stringify(proBenefits().map((b) => b.label)));
// ⚠️ AND NO SURFACE REINTRODUCES IT IN PROSE. The card derives its bullets, but the ticker page
// passes a hand-written `reason` string, which the derivation cannot reach — it carried the same
// hedge until 2026-12-03 and is exactly where this would quietly come back.
for (const [name, src] of [['the homepage card', home], ['the upsell component', upsell],
  ['the ticker page', await readFile('src/app/ticker/[symbol]/TickerPage.jsx', 'utf8')]]) {
  ok(`${name} does not sell real-time in hand-written copy`,
    !/real-?time prices/i.test(strip(src)),
    (strip(src).match(/.{0,40}real-?time prices.{0,40}/i) || [])[0]);
}

const ticker = strip(await readFile('src/app/ticker/[symbol]/TickerPage.jsx', 'utf8'));
ok('the highest-intent research page carries the prompt', /<ProUpsell surface="ticker"/.test(ticker));
ok('…exactly once', (ticker.match(/<ProUpsell/g) || []).length === 1,
  String((ticker.match(/<ProUpsell/g) || []).length));

// ⚠️ ONE DECLINE SILENCES EVERY SURFACE. A per-surface dismissal still meets the reader on the next
// page, which is the behaviour the brief forbids — so the key carries no surface in it.
ok('declining is stored once for all surfaces, not per surface',
  /DISMISS_KEY = 'cp:upsell:declined'/.test(upsell) && !/DISMISS_KEY.*\$\{surface\}/.test(upsell));
ok('the decline is honoured before anything renders', /&& !declined/.test(upsell));
ok('it starts declined so nothing flashes at a reader who already said no',
  /useState\(true\)/.test(upsell));
ok('the billing card ignores the decline, because a reader there is asking',
  /IGNORES_DISMISSAL = new Set\(\['account'\]\)/.test(upsell));
// ⚠️ EVERY ACCESS, NOT "AT LEAST TWO". localStorage throws outright when site data is blocked, so
// one unguarded read takes the whole page down for that reader. Checked per occurrence: each one
// must have a `try` opened close in front of it. (The first version of this assertion counted
// matches of a loose pattern and failed while the code was correct — a test of itself.)
const lsHits = [...upsell.matchAll(/localStorage\.(get|set|remove)Item/g)];
ok('localStorage is used at all', lsHits.length >= 2, String(lsHits.length));
ok('every localStorage access is inside a try',
  lsHits.every((m) => /try\s*\{[^}]*$/.test(upsell.slice(Math.max(0, m.index - 160), m.index))),
  lsHits.filter((m) => !/try\s*\{[^}]*$/.test(upsell.slice(Math.max(0, m.index - 160), m.index)))
    .map((m) => upsell.slice(m.index - 40, m.index + 30)).join(' | '));

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
process.exit(fail ? 1 : 0);
