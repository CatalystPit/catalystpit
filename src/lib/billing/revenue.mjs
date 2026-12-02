// WHAT THE BUSINESS ACTUALLY EARNS, AND WHAT IT DOES NOT KNOW.
//
// The first commercial target is simple: cover the Tiingo subscription. That makes one number the
// headline — recurring revenue against a fixed monthly cost — and makes every other number on the
// dashboard a step towards it or an explanation of why it is not moving.
//
// ⚠️ THIS FILE IS PURE SO IT CAN BE TESTED WITHOUT A STRIPE KEY, which is not a convenience: the
// production Stripe secret is not available outside Vercel's runtime (per-environment env vars),
// so the only way the arithmetic gets tested at all is to keep it here, away from the fetches.
//
// ── THE FOUR RULES A REVENUE NUMBER CAN LIE IN ─────────────────────────────
//
// ⚠️ 1. A CLICK IS NOT A CUSTOMER. upsell_click and checkout_start are intent; a Stripe
// subscription is revenue. They are reported in the same view because the funnel is the point, and
// they are never added together, never phrased as "conversions", and the paid count never comes
// from a client-side event. `paidConversions` is sourced from Stripe or from the webhook log and
// from nowhere else.
//
// ⚠️ 2. AN UNKNOWN NUMBER IS NOT ZERO. "0 subscribers" and "we cannot reach Stripe" look identical
// in a tile that renders a number, and the second one is an outage being read as a business result.
// Every figure here is either a value or `unavailable(reason)` carrying the exact blocker, and
// `money()`/`count()` render the reason rather than a 0.
//
// ⚠️ 3. A TRIALING SUBSCRIBER IS PRO AND IS NOT PAYING. plan.mjs counts 'trialing' as Pro, which is
// correct for entitlements and wrong for revenue: a trial contributes nothing this month. Active-paying
// and Pro-entitled are therefore two different counts, reported separately, and MRR comes only
// from the first.
//
// ⚠️ 4. A RATE NEEDS A DENOMINATOR THAT EXISTS. Zero upsell views is not a 0% click-through, it is
// no measurement — the same rule the portfolio math holds for a zero cost basis.

export const TIINGO_MONTHLY_USD = 250;
export const PRO_PRICE_USD = 9.99;

/** Statuses that are paying us this month. Deliberately NOT plan.mjs's PRO_STATUSES. */
export const PAYING_STATUSES = Object.freeze(['active', 'past_due']);
/** Entitled to Pro but contributing nothing to MRR. */
export const NON_PAYING_PRO_STATUSES = Object.freeze(['trialing']);

/** A figure we could not obtain, with the reason a reader can act on. */
export const unavailable = (reason) => ({ available: false, reason: String(reason || 'unknown') });
/** A figure we did obtain. */
export const value = (v, note = null) => ({ available: true, value: v, note });
export const isAvailable = (f) => !!(f && f.available === true);

/**
 * ⚠️ ABSENCE IS CHECKED BEFORE CONVERSION, AND THE FIRST VERSION OF THIS DID NOT.
 *
 * `Number(null)` is 0 and `Number('')` is 0, and both are finite — so a bare
 * `Number.isFinite(Number(v))` guard turns a MISSING figure into a real zero. It is the trap
 * chart-source.mjs already documents for prices, and it reached three of this file's rules at once:
 * `pct(null)` printed "0.0%" where a rate had no denominator (rule 4), and a subscription item with
 * an explicit `unit_amount: null` would have been priced at 0 and quietly folded into MRR instead
 * of being reported as unpriceable (the rule 2 case that understates revenue). Caught by
 * verify-revenue.mjs asserting that a null rate renders as an em dash.
 */
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * One subscription item's contribution to MONTHLY recurring revenue, in cents.
 *
 * ⚠️ NORMALISED FROM THE PRICE'S OWN INTERVAL, NOT ASSUMED MONTHLY. An annual plan at $99 is
 * $8.25/month of MRR, and counting its $99 as monthly overstates revenue by 12×. `interval_count`
 * is honoured too — Stripe allows "every 3 months", which is a third of its amount per month.
 *
 * Returns null for anything whose interval cannot be read, so the caller can report it as skipped
 * rather than silently contributing nothing.
 */
export function itemMonthlyCents(item) {
  const price = item?.price ?? item?.plan ?? null;
  const amount = num(price?.unit_amount ?? price?.amount);
  if (amount == null) return null;
  const qty = num(item?.quantity) ?? 1;
  const rec = price?.recurring ?? price ?? {};
  const interval = String(rec.interval || '').toLowerCase();
  const count = Math.max(1, num(rec.interval_count) ?? 1);
  const perMonth = { day: 365 / 12, week: 52 / 12, month: 1, year: 1 / 12 }[interval];
  if (perMonth == null) return null;
  return (amount * qty * perMonth) / count;
}

/**
 * Monthly recurring revenue across a list of Stripe subscriptions.
 *
 * ⚠️ IT REPORTS WHAT IT COULD NOT PRICE. A subscription whose items carry an interval this code
 * does not understand is counted in `skipped`, never folded in at zero — an MRR that quietly omits
 * a paying customer is the most expensive kind of wrong number here, because it understates the
 * one figure the business is steering by.
 */
export function mrrFromSubscriptions(subs) {
  const list = Array.isArray(subs) ? subs : [];
  let cents = 0, counted = 0;
  const skipped = [];
  for (const s of list) {
    if (!PAYING_STATUSES.includes(String(s?.status))) continue;
    const items = s?.items?.data ?? s?.items ?? [];
    let sub = 0, bad = false;
    for (const it of items) {
      const c = itemMonthlyCents(it);
      if (c == null) { bad = true; break; }
      sub += c;
    }
    if (bad || !items.length) { skipped.push(s?.id ?? '(no id)'); continue; }
    // A 100%-off coupon is a real $0 subscriber: counted as a subscriber, contributing nothing.
    cents += sub; counted += 1;
  }
  return { cents: Math.round(cents), counted, skipped };
}

/** Subscribers by the two senses that matter: paying us, and entitled to Pro. */
export function countSubscribers(subs) {
  const list = Array.isArray(subs) ? subs : [];
  const paying = list.filter((s) => PAYING_STATUSES.includes(String(s?.status)));
  const trialing = list.filter((s) => NON_PAYING_PRO_STATUSES.includes(String(s?.status)));
  const pastDue = paying.filter((s) => String(s?.status) === 'past_due');
  const cancelling = paying.filter((s) => s?.cancel_at_period_end === true);
  return {
    paying: paying.length,
    trialing: trialing.length,
    pastDue: pastDue.length,
    // ⚠️ A SUBSCRIBER WHO HAS ALREADY CANCELLED IS STILL PAYING THIS MONTH AND IS LEAVING. Folding
    // them into "active" hides churn that has already been decided; excluding them understates
    // this month's revenue. Both numbers are shown.
    cancellingAtPeriodEnd: cancelling.length,
    entitledPro: paying.length + trialing.length,
  };
}

/**
 * How much recurring revenue is still needed to cover the data bill, and how many subscribers that
 * is at the current price.
 *
 * ⚠️ `subscribersNeeded` IS A CEILING, because two thirds of a subscriber does not exist. And it is
 * computed from the ACTUAL price constant rather than from a number typed into a dashboard, so it
 * cannot drift from what is being charged.
 */
export function coverage(mrrCents, { targetUsd = TIINGO_MONTHLY_USD, priceUsd = PRO_PRICE_USD } = {}) {
  const targetCents = Math.round(targetUsd * 100);
  const mrr = Math.max(0, Math.round(num(mrrCents) ?? 0));
  const remaining = Math.max(0, targetCents - mrr);
  return {
    targetCents,
    mrrCents: mrr,
    remainingCents: remaining,
    covered: mrr >= targetCents,
    pctCovered: targetCents > 0 ? (mrr / targetCents) * 100 : null,
    subscribersNeeded: Math.ceil(remaining / Math.round(priceUsd * 100)),
  };
}

/**
 * A funnel rate, or null when there is nothing to divide by.
 *
 * Rule 4: zero views is not a 0% rate. A dashboard that prints 0% over an empty denominator reads
 * as "the prompt is failing" when the truth is "the prompt has not been shown".
 */
export function rate(numerator, denominator) {
  const n = num(numerator), d = num(denominator);
  if (n == null || d == null || d <= 0) return null;
  return (n / d) * 100;
}

/**
 * The three client-recorded funnel steps plus the one server-recorded outcome, as a funnel.
 *
 * ⚠️ THE PAID STEP IS PASSED IN SEPARATELY AND IS NEVER DERIVED FROM THE OTHERS. That separation is
 * rule 1 expressed in the type: there is no code path by which a checkout_start can increment
 * `paid`.
 */
// ⚠️ `excludedBots` AND `unclassified` TRAVEL WITH THE FUNNEL AND ARE NEVER ADDED TO IT.
//
// The three step counts are rows whose caller did not identify itself as a machine. Two other
// populations exist and both are facts worth seeing: requests that said they were crawlers, and
// rows written before the table could tell. Carrying them here rather than dropping them is what
// makes the headline number defensible — a reader can see the counted figure, see how much machine
// traffic arrived at the same prompt, and see exactly how many rows predate the distinction.
//
// Measured on production when this was written: 38 rows, all `upsell_view` on `ticker`, all
// anonymous, differing in nothing but their timestamps. Twenty were a harness and nothing stored
// could say which twenty — so they are reported as unclassified and have not been deleted.
export function funnel({
  views = 0, clicks = 0, checkouts = 0, paid = null, excludedBots = null, unclassified = null,
} = {}) {
  const steps = [
    { step: 'upsell_view', label: 'Upgrade prompts shown', count: views, ofPrevious: null },
    { step: 'upsell_click', label: 'Upgrade clicks', count: clicks, ofPrevious: rate(clicks, views) },
    { step: 'checkout_start', label: 'Checkout starts', count: checkouts, ofPrevious: rate(checkouts, clicks) },
  ];
  return {
    steps,
    // null, not 0, when the paid figure is unknown — the dashboard then shows the blocker.
    paid: paid == null ? null : Number(paid),
    paidOfCheckouts: paid == null ? null : rate(paid, checkouts),
    endToEnd: paid == null ? null : rate(paid, views),
    // ⚠️ A USER AGENT IS A CLAIM, NOT A FACT, and the wording has to stay that careful: `views`
    // means "did not say it was a machine", which is enough to keep obvious crawlers out of a
    // conversion rate and is not a verified count of human beings.
    counts: {
      basis: 'requests whose user agent did not identify a crawler, fetcher or monitor',
      excludedBots,
      unclassified,
    },
  };
}

/** `$1,234.56`, or the blocker when the figure is unavailable. */
export function money(field, { cents = true } = {}) {
  if (!isAvailable(field)) return field?.reason ? `unavailable — ${field.reason}` : 'unavailable';
  const v = num(field.value);
  if (v == null) return 'unavailable — not a number';
  const dollars = cents ? v / 100 : v;
  return `$${dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A whole count, or the blocker. Never renders an unknown as 0. */
export function count(field) {
  if (!isAvailable(field)) return field?.reason ? `unavailable — ${field.reason}` : 'unavailable';
  const v = num(field.value);
  return v == null ? 'unavailable — not a number' : v.toLocaleString('en-US');
}

/** `12.3%`, or an em dash when the rate has no denominator. */
export function pct(v, digits = 1) {
  const n = num(v);
  return n == null ? '—' : `${n.toFixed(digits)}%`;
}

/**
 * Assemble the dashboard payload from whatever each source could supply.
 *
 * Every argument is a `value()`/`unavailable()` field, so a missing source degrades one tile and
 * leaves the rest of the view meaningful — rather than the whole page erroring, which is how a
 * dashboard stops being looked at.
 */
export function revenueSummary({
  subscriptions,          // field: array of Stripe subscriptions
  newSubs,                // field: count over the window
  cancellations,          // field: count over the window
  adsense,                // field: earnings in cents
  funnelCounts,           // { views, clicks, checkouts } from conversion_events
  webhookRecorded,        // field: count of rows our own webhook wrote
  windowDays = 30,
} = {}) {
  const subs = isAvailable(subscriptions) ? subscriptions.value : null;
  const counts = subs ? countSubscribers(subs) : null;
  const mrr = subs ? mrrFromSubscriptions(subs) : null;

  const mrrField = mrr ? value(mrr.cents, mrr.skipped.length
    ? `${mrr.skipped.length} subscription(s) could not be priced and are NOT included`
    : null) : unavailable(subscriptions?.reason ?? 'Stripe not reachable');

  const cov = coverage(mrr ? mrr.cents : 0);
  const paid = isAvailable(newSubs) ? newSubs.value : null;

  return {
    windowDays,
    payingSubscribers: counts ? value(counts.paying) : unavailable(subscriptions?.reason ?? 'Stripe not reachable'),
    trialing: counts ? value(counts.trialing) : unavailable(subscriptions?.reason ?? 'Stripe not reachable'),
    pastDue: counts ? value(counts.pastDue) : unavailable(subscriptions?.reason ?? 'Stripe not reachable'),
    cancellingAtPeriodEnd: counts ? value(counts.cancellingAtPeriodEnd) : unavailable(subscriptions?.reason ?? 'Stripe not reachable'),
    entitledPro: counts ? value(counts.entitledPro) : unavailable(subscriptions?.reason ?? 'Stripe not reachable'),
    mrrCents: mrrField,
    newSubscriptions: newSubs ?? unavailable('not read'),
    cancellations: cancellations ?? unavailable('not read'),
    adsenseCents: adsense ?? unavailable('no AdSense API access'),
    coverage: {
      ...cov,
      // ⚠️ WHEN MRR IS UNAVAILABLE, COVERAGE IS UNAVAILABLE — not "0% of $250". Reporting a
      // shortfall computed from an unknown MRR would be a fabricated business figure.
      available: isAvailable(mrrField),
      reason: isAvailable(mrrField) ? null : mrrField.reason,
    },
    funnel: funnel({ ...funnelCounts, paid }),
    // The cross-check that no amount of looking at Stripe can answer: did OUR side see it?
    webhookRecorded: webhookRecorded ?? unavailable('not read'),
    unpriced: mrr ? mrr.skipped : [],
  };
}
