import { clerkClient } from '@clerk/nextjs/server';
import { verifySignature, planFromSubscriptions, PRO_STATUSES, SIGNATURE_TOLERANCE_SEC } from '../../../../lib/billing/plan.mjs';
import { recordBillingEvent } from '../../../../lib/billing/events';
import { recordJobRun } from '../../../../lib/job-heartbeat';

export { PRO_STATUSES, SIGNATURE_TOLERANCE_SEC };

export const runtime = 'nodejs';

// C5 — Stripe webhook. Verifies the signature against STRIPE_WEBHOOK_SECRET (no SDK), then stamps
// Clerk publicMetadata.plan so resolveUserTier reflects the subscription.
//
// ── ⚠️ THE EVENT TELLS US WHEN TO LOOK, NOT WHAT IS TRUE ────────────────────
//
// This used to read the status off the event body and write it straight to Clerk. That is correct
// only while events arrive in order, and they do not: Stripe retries with backoff, so a
// `customer.subscription.updated` carrying status `active` can land AFTER the
// `customer.subscription.deleted` that ended the very same subscription — and the late event would
// hand Pro back to someone who had already cancelled.
//
// So the event is now only a trigger. Entitlement is recomputed from an authoritative re-fetch of
// the customer's CURRENT subscriptions, which makes ordering irrelevant by construction:
//
//   * an old event replayed late reads the same live state as a new one — nothing to reorder
//   * a duplicate delivery recomputes the identical answer — idempotent for free
//   * a customer who cancels and later subscribes AGAIN comes back as Pro, because the new
//     subscription is live when we look. Timestamp bookkeeping alone would have had to be careful
//     not to strand them on Free forever; re-fetching cannot make that mistake.
//
// ⚠️ AND IT FAILS CLOSED-BUT-RETRYABLE. If the re-fetch fails we return 503 WITHOUT writing, so
// Stripe retries. Writing a guessed entitlement because one HTTP call failed is how a paying
// customer loses access at 3am.
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
const SECRET = process.env.STRIPE_SECRET_KEY;

/** Every subscription Stripe currently holds for this customer, any status. */
async function fetchSubscriptions(customerId) {
  const url = `https://api.stripe.com/v1/subscriptions?customer=${encodeURIComponent(customerId)}&status=all&limit=100`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${SECRET}` } });
  if (!r.ok) throw new Error(`subscriptions ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j?.data) || j.has_more || j.data.some(x => !x?.status)) throw new Error('subscriptions malformed');
  return j.data;
}

async function setPlan(userId, plan, customerId) {
  if (!userId) throw new Error('missing user');
  const meta = { publicMetadata: { plan } };                 // plan is client-readable
  if (customerId) meta.privateMetadata = { stripeCustomerId: customerId };  // server-only, for the billing portal
  const c = await clerkClient();
  const user = await c.users.getUser(userId);
  const linked = user.privateMetadata?.stripeCustomerId;
  if (linked && linked !== customerId) throw new Error('customer mismatch');
  await c.users.updateUserMetadata(userId, meta);
}

// Later subscription events carry a customer id but no client_reference_id → resolve the
// userId we stamped onto the customer's metadata at checkout.
async function userIdFromCustomer(customerId) {
  if (!customerId || !SECRET) throw new Error('missing customer or configuration');
  const r = await fetch('https://api.stripe.com/v1/customers/' + encodeURIComponent(customerId),
    { headers: { Authorization: `Bearer ${SECRET}` }, cache: 'no-store' });
  if (!r.ok) throw new Error('customer lookup failed');
  const customer = await r.json();
  if (customer.id !== customerId) throw new Error('unexpected customer');
  return customer.metadata?.userId || null;
}

// ⚠️ OBSERVATION IS NOT HANDLING, AND MUST NOT BEHAVE LIKE IT. Both writes below swallow their own
// errors, because by the time either runs the plan has already been stamped on the Clerk user. A
// monitoring failure that turned a processed payment into a non-2xx would put Stripe into a retry
// loop over a logging problem — the exact inversion this file's refetch handling exists to avoid.
//
// The heartbeat records LIVENESS: "an event arrived and we processed it". The event row records WHAT.
// They are separate because a webhook that is up and dropping every event is a different incident
// from one that is not being called at all, and only the pair can tell them apart.
async function observed(event, { userId = null, plan = null, note = null } = {}) {
  await recordBillingEvent(event, { userId, plan });
  try { await recordJobRun('stripe-webhook', { ok: true, seen: 1, note: note || event?.type || 'event' }); }
  catch { /* bookkeeping only */ }
}

/** A processing failure, recorded so the outage is visible without reading function logs. */
async function observedFailure(note) {
  try { await recordJobRun('stripe-webhook', { ok: false, seen: 0, note: String(note).slice(0, 180) }); }
  catch { /* bookkeeping only */ }
}

export async function POST(request) {
  if (!WEBHOOK_SECRET) return Response.json({ error: 'not_configured' }, { status: 503 });
  const payload = await request.text();           // RAW body — required for signature verification
  if (!verifySignature(payload, request.headers.get('stripe-signature'), WEBHOOK_SECRET))
    return Response.json({ error: 'bad signature' }, { status: 400 });

  let event;
  try { event = JSON.parse(payload); } catch { return Response.json({ error: 'bad payload' }, { status: 400 }); }

  const obj = event.data?.object || {};
  // ── ⚠️ WHY INVOICE EVENTS JOIN THE SUBSCRIPTION ONES ────────────────────────
  //
  // Entitlement was already correct without them: every transition that matters — active → past_due
  // when dunning gives up, past_due → active on recovery, → canceled — is itself a subscription
  // update, and those were handled. The invoice events fell through to "unhandled", recorded but
  // never reconciled.
  //
  // They are added because this handler derives the plan from a LIVE REFETCH rather than from the
  // event body, which makes an extra trigger free and strictly safer: a subscription event that
  // Stripe never delivered, or that we 503'd and exhausted retries on, gets corrected the next time
  // an invoice touches the same customer. The invoice is only ever a signal to go and look.
  //
  // ⚠️ AND AN INVOICE CANNOT GRANT PRO. Nothing here reads amount_paid, status, or whether the
  // invoice succeeded. planFromSubscriptions() sees only live subscription statuses, so "a paid
  // invoice exists" can never by itself produce Pro, and a failed one can never by itself remove it
  // — a legitimate payment inside a dunning grace period leaves the subscription active, and the
  // customer keeps the access they paid for.
  const SUBSCRIPTION_EVENTS = [
    'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.created',
    'invoice.paid', 'invoice.payment_failed',
  ];

  const checkout = event.type === 'checkout.session.completed';
  if ((!checkout && !SUBSCRIPTION_EVENTS.includes(event.type)) ||
      (checkout && obj.mode !== 'subscription') ||
      (event.type.startsWith('invoice.') && !obj.customer)) {
    return Response.json({ received: true, ignored: true });
  }

  try {
    const customerId = obj.customer;
    const linked = await userIdFromCustomer(customerId);
    const userId = (checkout && obj.client_reference_id) || linked;
    // Subscription events can precede checkout completion. Retry until linked.
    if (!userId || (linked && userId !== linked)) throw new Error('unresolved billing identity');
    if (!linked) {
      const stamp = await fetch('https://api.stripe.com/v1/customers/' + encodeURIComponent(customerId), {
        method: 'POST', headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ 'metadata[userId]': userId }).toString(),
      });
      if (!stamp.ok) throw new Error('customer metadata update failed');
    }
    // Always re-read current state, even on a replay or a late cancellation event.
    const subscriptions = await fetchSubscriptions(customerId);
    if (checkout && !subscriptions.length) throw new Error('subscription not visible yet');
    const plan = planFromSubscriptions(subscriptions);
    await setPlan(userId, plan, customerId);
    await observed(event, { userId, plan });
    return Response.json({ received: true, plan });
  } catch (e) {
    await observedFailure(event.type + ' synchronization failed');
    return Response.json({ error: 'billing_sync_failed' }, { status: 503 });
  }
}
