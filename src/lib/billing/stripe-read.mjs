// READ-ONLY STRIPE. Subscriptions and subscription events, and nothing that changes anything.
//
// ⚠️ STRIPE IS AUTHORITATIVE FOR MONEY AND OUR TABLE IS NOT. billing_events records what our
// WEBHOOK processed; the difference between the two is the most useful number on the revenue
// dashboard, because a subscription Stripe took payment for and our endpoint never saw looks
// perfect in Stripe and leaves the customer on Free. So the dashboard reads both and shows the gap
// rather than picking one and trusting it.
//
// ⚠️ EVERY FUNCTION RETURNS A REASON INSTEAD OF THROWING, and never an empty list on failure. "No
// subscribers" and "the key is missing" must not render the same, which is the whole contract
// revenue.mjs is built around — see its rule 2.
//
// ⚠️ NOTHING HERE WRITES, and nothing here reads a price id in order to change one. The brief is
// explicit that Stripe pricing is not to be modified, so this module has no POST at all: the only
// verbs are GET /v1/subscriptions and GET /v1/events.

const SECRET = process.env.STRIPE_SECRET_KEY;
const API = 'https://api.stripe.com/v1';

/** Why Stripe cannot be read, or null when it can. */
export function stripeBlocker() {
  if (!SECRET) return 'STRIPE_SECRET_KEY is not set in this environment';
  if (!/^sk_(test|live)_/.test(SECRET)) return 'STRIPE_SECRET_KEY is not a Stripe secret key';
  return null;
}

/** Whether the key we hold is the live one, which decides whether these are real customers. */
export const stripeMode = () => (SECRET?.startsWith('sk_live_') ? 'live' : SECRET?.startsWith('sk_test_') ? 'test' : null);

async function get(path, params = {}, { timeoutMs = 12_000 } = {}) {
  const blocker = stripeBlocker();
  if (blocker) return { ok: false, reason: blocker, data: null };
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    q.set(k, String(v));
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API}${path}?${q}`, {
      headers: { Authorization: `Bearer ${SECRET}` },
      cache: 'no-store',
      signal: ctl.signal,
    });
    const body = await r.json().catch(() => null);
    if (!r.ok) {
      // Stripe's own message is the actionable blocker — a bad key, a permission, a disabled account.
      return { ok: false, reason: `Stripe ${r.status}: ${body?.error?.message || 'no message'}`, data: null };
    }
    return { ok: true, reason: null, data: body };
  } catch (e) {
    return { ok: false, reason: `Stripe request failed: ${String(e?.message || e).slice(0, 120)}`, data: null };
  } finally { clearTimeout(t); }
}

/**
 * Every subscription on the account, with its price expanded so MRR can be computed.
 *
 * ⚠️ PAGINATED PROPERLY, because a cap that silently truncates understates revenue. At this stage
 * the list is tiny, which is exactly when a missing pagination loop goes unnoticed and then
 * understates the business later. `status=all` so trialing, past_due and canceled are all visible
 * and revenue.mjs decides which of them is paying.
 */
export async function listSubscriptions({ maxPages = 10 } = {}) {
  const all = [];
  let starting_after = null;
  for (let page = 0; page < maxPages; page += 1) {
    const r = await get('/subscriptions', {
      status: 'all', limit: 100, starting_after,
      'expand[]': 'data.items.data.price',
    });
    if (!r.ok) return { available: false, reason: r.reason, value: null };
    const rows = r.data?.data ?? [];
    all.push(...rows);
    if (!r.data?.has_more || !rows.length) {
      return { available: true, reason: null, value: all, truncated: false };
    }
    starting_after = rows[rows.length - 1].id;
  }
  // Said out loud rather than returned as if complete.
  return { available: true, reason: null, value: all, truncated: true };
}

/**
 * Subscription lifecycle events in a window, counted by type.
 *
 * ⚠️ EVENTS, NOT A `created` FILTER ON SUBSCRIPTIONS. "How many cancelled last month" cannot be
 * answered from the subscription list: a cancelled subscription carries `canceled_at`, which Stripe
 * does not let you filter on, and `created` is when it STARTED. The events endpoint answers the
 * question that was actually asked.
 *
 * ⚠️ AND STRIPE KEEPS EVENTS FOR 30 DAYS. A window longer than that is not "zero events", it is a
 * window Stripe cannot answer — so the caller is told the horizon rather than handed a low number.
 */
export const STRIPE_EVENT_HORIZON_DAYS = 30;

export async function countSubscriptionEvents({ days = 30 } = {}) {
  const capped = Math.min(days, STRIPE_EVENT_HORIZON_DAYS);
  const since = Math.floor((Date.now() - capped * 86_400_000) / 1000);
  const out = { created: 0, deleted: 0, days: capped, truncatedWindow: days > STRIPE_EVENT_HORIZON_DAYS };
  for (const [type, key] of [['customer.subscription.created', 'created'], ['customer.subscription.deleted', 'deleted']]) {
    let starting_after = null, total = 0;
    for (let page = 0; page < 10; page += 1) {
      const r = await get('/events', { type, limit: 100, 'created[gte]': since, starting_after });
      if (!r.ok) return { available: false, reason: r.reason, value: null };
      const rows = r.data?.data ?? [];
      total += rows.length;
      if (!r.data?.has_more || !rows.length) break;
      starting_after = rows[rows.length - 1].id;
    }
    out[key] = total;
  }
  return { available: true, reason: null, value: out };
}
