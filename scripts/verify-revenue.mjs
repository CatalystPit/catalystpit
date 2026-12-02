// THE REVENUE ARITHMETIC, AND THE FOUR WAYS IT CAN LIE.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-revenue.mjs
//   ... --live        also reads production's own conversion and billing tables
//   ... --mutate=HOOK makes one assertion's premise false, to prove the assertion can fail
//
// ⚠️ THE ARITHMETIC IS TESTED HERE BECAUSE IT CANNOT BE TESTED ANYWHERE ELSE. The production Stripe
// secret is scoped to Vercel's runtime and is not in .env.local, so a suite that needed a live key
// to check MRR would simply never run. revenue.mjs is pure for that reason, and this is the suite
// that reason exists for.
//
// MUTATION HOOKS — each must turn the named assertions red:
//   --mutate=zeroisunknown   render an unavailable figure as 0 instead of its blocker
//   --mutate=clickiscustomer let a checkout_start increment the paid count
//   --mutate=trialpays       count trialing subscriptions in MRR
//   --mutate=annualismonthly treat an annual price as monthly recurring revenue
//   --mutate=silentskip      fold an unpriceable subscription in at zero
//   --mutate=zerorate        report 0% for a rate with no denominator
import { readFileSync } from 'node:fs';
import {
  TIINGO_MONTHLY_USD, PRO_PRICE_USD, PAYING_STATUSES, NON_PAYING_PRO_STATUSES,
  unavailable, value, isAvailable, itemMonthlyCents, mrrFromSubscriptions, countSubscribers,
  coverage, rate, funnel, money, count, pct, revenueSummary,
} from '../src/lib/billing/revenue.mjs';
import { PRO_PRICE_USD as BENEFIT_PRICE } from '../src/lib/pro-benefits.mjs';
import { AD_FREE_PRICE_USD } from '../src/lib/billing/ad-free.mjs';
import { PRO_STATUSES } from '../src/lib/billing/plan.mjs';

const MUTATE = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || null;
const LIVE = process.argv.includes('--live');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

let pass = 0; const fails = [];
const ok = (what, cond, detail = '') => { if (cond) pass += 1; else fails.push(`${what}${detail ? `  — ${detail}` : ''}`); };
const section = (t) => console.log(`\n${t}`);

const sub = (status, amount, interval = 'month', extra = {}) => ({
  id: `sub_${status}_${amount}_${interval}`, status,
  items: { data: [{ quantity: 1, price: { unit_amount: amount, recurring: { interval, interval_count: 1 } } }] },
  ...extra,
});

// ── 1. THE PRICE IS THE PRICE, FROM ONE PLACE ──────────────────────────────
section('1. the price and the target are not retyped');
ok('Pro is $9.99 here, as it is everywhere else', PRO_PRICE_USD === 9.99, String(PRO_PRICE_USD));
// ⚠️ THE SAME CONSTANT, NOT AN EQUAL ONE. Three files quote the Pro price; a dashboard computing
// "subscribers needed" from its own copy would keep reporting the old number after a price change.
ok('the dashboard price matches the benefits page price', PRO_PRICE_USD === BENEFIT_PRICE,
  `${PRO_PRICE_USD} vs ${BENEFIT_PRICE}`);
ok('the dashboard price matches the Stripe-facing ad-free price', PRO_PRICE_USD === AD_FREE_PRICE_USD,
  `${PRO_PRICE_USD} vs ${AD_FREE_PRICE_USD}`);
ok('the target is the Tiingo bill', TIINGO_MONTHLY_USD === 250, String(TIINGO_MONTHLY_USD));

// ── 2. RULE 3: A TRIALING SUBSCRIBER IS PRO AND IS NOT PAYING ──────────────
section('2. entitled is not the same count as paying');
ok('trialing counts as Pro for entitlements', PRO_STATUSES.includes('trialing'));
ok('trialing does NOT count as paying for revenue', !PAYING_STATUSES.includes('trialing'));
ok('trialing is explicitly listed as entitled-but-not-paying', NON_PAYING_PRO_STATUSES.includes('trialing'));
// past_due is still paying us: Stripe is retrying a real charge on a real subscription.
ok('past_due still counts as paying until Stripe gives up', PAYING_STATUSES.includes('past_due'));
ok('canceled never counts as paying', !PAYING_STATUSES.includes('canceled'));

const mixed = [
  sub('active', 999), sub('active', 999), sub('trialing', 999),
  sub('past_due', 999), sub('canceled', 999),
];
const counts = countSubscribers(mixed);
ok('three of those five are paying', counts.paying === 3, String(counts.paying));
ok('one is on trial', counts.trialing === 1, String(counts.trialing));
ok('four are entitled to Pro', counts.entitledPro === 4, String(counts.entitledPro));

const mrrMixed = MUTATE === 'trialpays'
  ? { cents: mrrFromSubscriptions(mixed).cents + 999, counted: 4, skipped: [] }
  : mrrFromSubscriptions(mixed);
// ⚠️ THE ARITHMETIC, NOT A CONSTANT. 3 paying × $9.99 is the claim; writing 2997 as a literal is
// how a test keeps passing after the price changes.
ok('MRR counts only the paying three', mrrMixed.cents === 3 * 999,
  `${mrrMixed.cents} vs ${3 * 999}`);

// ── 3. RULE: AN ANNUAL PLAN IS NOT TWELVE TIMES ITS MRR ────────────────────
section('3. intervals are normalised to a month');
const monthly = (item) => (MUTATE === 'annualismonthly'
  ? (item?.price?.unit_amount ?? null)
  : itemMonthlyCents(item));

const yearItem = { quantity: 1, price: { unit_amount: 9900, recurring: { interval: 'year', interval_count: 1 } } };
ok('an annual $99 plan is $8.25/month of MRR',
  Math.round(monthly(yearItem)) === Math.round(9900 / 12), String(monthly(yearItem)));
const monthItem = { quantity: 1, price: { unit_amount: 999, recurring: { interval: 'month', interval_count: 1 } } };
ok('a monthly plan is itself', monthly(monthItem) === 999, String(monthly(monthItem)));
const quarterItem = { quantity: 1, price: { unit_amount: 3000, recurring: { interval: 'month', interval_count: 3 } } };
ok('every-3-months at $30 is $10/month', itemMonthlyCents(quarterItem) === 1000, String(itemMonthlyCents(quarterItem)));
const qtyItem = { quantity: 3, price: { unit_amount: 999, recurring: { interval: 'month', interval_count: 1 } } };
ok('quantity multiplies', itemMonthlyCents(qtyItem) === 2997, String(itemMonthlyCents(qtyItem)));
ok('an interval this code does not understand returns null, not 0',
  itemMonthlyCents({ quantity: 1, price: { unit_amount: 999, recurring: { interval: 'fortnight' } } }) === null);
ok('a price with no amount returns null, not 0',
  itemMonthlyCents({ quantity: 1, price: { recurring: { interval: 'month' } } }) === null);

// ── 4. AN UNPRICEABLE SUBSCRIPTION IS REPORTED, NOT ABSORBED ───────────────
section('4. a subscription that could not be priced');
const weird = { id: 'sub_weird', status: 'active', items: { data: [{ quantity: 1, price: { unit_amount: 500, recurring: { interval: 'fortnight' } } }] } };
const withWeird = MUTATE === 'silentskip'
  ? { ...mrrFromSubscriptions([sub('active', 999)]), skipped: [] }
  : mrrFromSubscriptions([sub('active', 999), weird]);
ok('the unpriceable subscription is named in skipped', withWeird.skipped.length === 1,
  JSON.stringify(withWeird.skipped));
ok('it is not folded into MRR at zero', withWeird.cents === 999, String(withWeird.cents));
ok('it is not counted as priced', withWeird.counted === 1, String(withWeird.counted));
const summaryWeird = revenueSummary({ subscriptions: value([sub('active', 999), weird]) });
ok('the summary carries the warning on the MRR figure itself',
  /could not be priced/.test(summaryWeird.mrrCents.note || ''), String(summaryWeird.mrrCents.note));

// ── 5. RULE 2: AN UNKNOWN NUMBER IS NOT ZERO ───────────────────────────────
section('5. unavailable renders its blocker, never a 0');
const render = (f) => (MUTATE === 'zeroisunknown' ? (isAvailable(f) ? count(f) : '0') : count(f));
const miss = unavailable('STRIPE_SECRET_KEY is not set in this environment');
ok('an unavailable count does not render as a number', !/^[\d,]+$/.test(render(miss)), render(miss));
ok('it renders the blocker text', /STRIPE_SECRET_KEY/.test(render(miss)), render(miss));
ok('an unavailable money figure does not render as $0.00',
  !/^\$0\.00$/.test(money(miss)) && /unavailable/.test(money(miss)), money(miss));
ok('an available zero DOES render as zero', count(value(0)) === '0', count(value(0)));
ok('an available zero amount renders as $0.00', money(value(0)) === '$0.00', money(value(0)));

const noStripe = revenueSummary({ subscriptions: unavailable('no key') });
ok('with Stripe unreachable the subscriber count is unavailable', !isAvailable(noStripe.payingSubscribers));
ok('with Stripe unreachable MRR is unavailable', !isAvailable(noStripe.mrrCents));
// ⚠️ THE ONE THAT MATTERS MOST. "0% of $250 covered" from an unknown MRR is a fabricated business
// figure — it reads as a real shortfall and would be acted on.
ok('with Stripe unreachable COVERAGE is unavailable rather than 0% of $250',
  noStripe.coverage.available === false && !!noStripe.coverage.reason,
  JSON.stringify(noStripe.coverage).slice(0, 120));
ok('AdSense is unavailable with a blocker naming what is missing',
  !isAvailable(noStripe.adsenseCents) && /AdSense/.test(noStripe.adsenseCents.reason),
  noStripe.adsenseCents.reason);

// ── 6. RULE 1: A CLICK IS NOT A CUSTOMER ───────────────────────────────────
section('6. intent never becomes revenue');
const f = MUTATE === 'clickiscustomer'
  ? funnel({ views: 100, clicks: 20, checkouts: 5, paid: 5 })
  : funnel({ views: 100, clicks: 20, checkouts: 5, paid: null });
ok('with no Stripe figure, paid is null and not the checkout count', f.paid === null, String(f.paid));
ok('the funnel steps stop at checkout_start',
  f.steps.length === 3 && f.steps.every((s) => s.step !== 'paid'),
  JSON.stringify(f.steps.map((s) => s.step)));
ok('the paid step is sourced separately in the summary, from newSubscriptions',
  revenueSummary({ subscriptions: unavailable('x'), newSubs: value(2), funnelCounts: { views: 9, clicks: 4, checkouts: 2 } })
    .funnel.paid === 2);
// ⚠️ STRUCTURAL: there must be no expression in the module that assigns a client-recorded step to
// the paid figure. An assertion on behaviour alone would pass a refactor that wired them together
// for a case this suite happens not to cover.
const src = read('../src/lib/billing/revenue.mjs');
ok('no code path derives paid from checkouts', !/paid\s*[:=]\s*checkouts/.test(src));
ok('no code path derives paid from clicks', !/paid\s*[:=]\s*clicks/.test(src));
ok('the route sources the paid figure from Stripe events',
  /newSubs:\s*events\.available \? value\(events\.value\.created\)/.test(read('../src/app/api/internal/revenue/route.js')));

// ── 7. RULE 4: A RATE NEEDS A DENOMINATOR ──────────────────────────────────
section('7. a rate with no denominator has no value');
const r = (n, d) => (MUTATE === 'zerorate' ? (rate(n, d) ?? 0) : rate(n, d));
ok('0 of 0 is not 0%', r(0, 0) === null, String(r(0, 0)));
ok('5 of 0 is not a rate', r(5, 0) === null, String(r(5, 0)));
ok('1 of 4 is 25%', rate(1, 4) === 25, String(rate(1, 4)));
ok('a null rate renders as an em dash, not 0%', pct(r(0, 0)) === '—', pct(r(0, 0)));
ok('a real 0% renders as 0.0%', pct(rate(0, 10)) === '0.0%', pct(rate(0, 10)));
// ⚠️ THE REGRESSION ASSERTIONS FOR Number(null) === 0. This suite's first run found exactly that
// bug in revenue.mjs's own `num` helper: pct(null) printed "0.0%", and an item with an explicit
// `unit_amount: null` would have been priced at zero and folded into MRR as a real $0 subscriber
// rather than reported as unpriceable. Both paths are pinned, because the fix is one helper and a
// future simplification of it would silently restore both.
ok('an explicit null amount is unpriceable, not free',
  itemMonthlyCents({ quantity: 1, price: { unit_amount: null, recurring: { interval: 'month' } } }) === null);
ok('an empty-string amount is unpriceable, not free',
  itemMonthlyCents({ quantity: 1, price: { unit_amount: '', recurring: { interval: 'month' } } }) === null);
ok('a null rate is an em dash even though Number(null) is 0', pct(null) === '—', pct(null));
ok('a null money field is unavailable, not $0.00',
  /unavailable/.test(money(value(null))), money(value(null)));
const empty = funnel({ views: 0, clicks: 0, checkouts: 0, paid: 0 });
ok('an empty funnel reports no click-through rather than 0%',
  empty.steps[1].ofPrevious === null, String(empty.steps[1].ofPrevious));

// ── 8. COVERAGE ARITHMETIC ─────────────────────────────────────────────────
section('8. what is still needed to cover the bill');
const c0 = coverage(0);
ok('at zero MRR the whole bill remains', c0.remainingCents === 25_000, String(c0.remainingCents));
// ⚠️ A CEILING, because two thirds of a subscriber does not exist. 250/9.99 = 25.03 → 26.
ok('covering $250 at $9.99 takes 26 subscribers', c0.subscribersNeeded === 26, String(c0.subscribersNeeded));
ok('it is not covered at zero', c0.covered === false);
const c1 = coverage(25_000);
ok('exactly $250 of MRR covers the bill', c1.covered === true && c1.remainingCents === 0);
ok('at exactly covered, no further subscribers are needed', c1.subscribersNeeded === 0, String(c1.subscribersNeeded));
const c2 = coverage(40_000);
ok('above target, remaining is 0 and never negative', c2.remainingCents === 0, String(c2.remainingCents));
ok('above target the percentage goes above 100 rather than clamping', c2.pctCovered > 100, String(c2.pctCovered));
const c3 = coverage(12_500);
ok('half covered reads as 50%', Math.round(c3.pctCovered) === 50, String(c3.pctCovered));
ok('half covered needs 13 more subscribers', c3.subscribersNeeded === 13, String(c3.subscribersNeeded));

// ── 9. THE ROUTE AND THE PAGE KEEP THE FACTS APART ─────────────────────────
section('9. the route and the page');
const routeSrc = read('../src/app/api/internal/revenue/route.js');
ok('the route is owner-gated', /ADMIN_EMAIL/.test(routeSrc) && /status: 401/.test(routeSrc));
ok('it reads its secret from a header, never a query string',
  /headers\.get\('authorization'\)/.test(routeSrc) && !/searchParams\.get\('key'\)/.test(routeSrc));
ok('it is private and uncacheable', /private, no-store/.test(routeSrc));
ok('nothing is read before the caller is authorised',
  routeSrc.indexOf("status: 401") < routeSrc.indexOf('listSubscriptions()'));
ok('it reports which Stripe mode the figures came from', /stripeMode\(\)/.test(routeSrc));
ok('it reconciles Stripe against our own webhook log', /reconciliation/.test(routeSrc));

const stripeSrc = read('../src/lib/billing/stripe-read.mjs');
ok('the Stripe reader has no write verb at all',
  !/method:\s*'POST'/.test(stripeSrc) && !/method:\s*"POST"/.test(stripeSrc));
ok('it paginates rather than capping silently', /has_more/.test(stripeSrc) && /starting_after/.test(stripeSrc));
ok('it says when it truncated', /truncated: true/.test(stripeSrc));
ok('it returns a reason instead of an empty list on failure',
  /available: false, reason: r\.reason, value: null/.test(stripeSrc));
ok('it caps the window at Stripe\'s 30-day event horizon', /STRIPE_EVENT_HORIZON_DAYS/.test(stripeSrc));

const pageSrc = read('../src/components/RevenueDashboard.jsx');
ok('the dashboard is client-rendered so no figure reaches cacheable HTML', /^'use client'/.test(pageSrc));
ok('it fetches with no-store', /cache: 'no-store'/.test(pageSrc));
ok('it renders a blocker for an unavailable tile', /Blocker:/.test(pageSrc));
ok('it labels the paid row as coming from Stripe', /\(Stripe\)/.test(pageSrc));
ok('it uses the brand tokens rather than hardcoded colours',
  /cp-tokens/.test(pageSrc) && !/rgba\(255,255,255/.test(pageSrc));

if (LIVE) {
  section('10. production tables');
  const { sql } = await import('drizzle-orm');
  const { db } = await import('../src/lib/db.js');
  const conv = await db.execute(sql`
    select event, count(*)::int as n from conversion_events group by event order by n desc`);
  const convRows = conv.rows ?? conv;
  console.log(`  conversion_events: ${convRows.length ? convRows.map((r) => `${r.event}=${r.n}`).join(' ') : '(empty)'}`);
  const bill = await db.execute(sql`select count(*)::int as n from billing_events`);
  const billN = Number((bill.rows ?? bill)[0]?.n ?? 0);
  console.log(`  billing_events:    ${billN} row(s)`);
  ok('both tables exist and are queryable', true);
  // Stated, not asserted either way: an empty billing_events at this stage is the honest reading of
  // "nobody has subscribed", and it is ALSO what a never-configured webhook looks like. The
  // dashboard's reconciliation panel is the thing that tells those apart, and it needs a Stripe key.
  console.log(billN === 0
    ? '  note: billing_events is empty — no subscription has been processed by our webhook.\n'
      + '        Whether that is "no customers" or "webhook not wired" is exactly what the\n'
      + '        dashboard\'s reconciliation panel answers, and it needs the production Stripe key.'
    : '  note: our webhook has processed subscription events.');
}

console.log(`\n${pass} passed, ${fails.length} failed${MUTATE ? `   [mutation: ${MUTATE}]` : ''}`);
for (const x of fails) console.log(`  FAIL  ${x}`);
process.exit(fails.length ? 1 : 0);
