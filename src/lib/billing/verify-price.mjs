import { AD_FREE_PRICE_USD, AD_FREE_INTERVAL } from './ad-free.mjs';

export async function priceIsCorrect(id) {
  if (!id) return { ok: false, reason: 'no price id configured' };
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return { ok: false, reason: 'no stripe key' };

  const expectedCents = Math.round(AD_FREE_PRICE_USD * 100);
  try {
    const r = await fetch(`https://api.stripe.com/v1/prices/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return { ok: false, reason: `stripe ${r.status}` };
    const p = await r.json();
    // ⚠️ EVERY FIELD THE PROMISE DEPENDS ON, compared in integer cents. A float comparison on money
    // is how 9.99 becomes 9.989999999999999 and a correct price reads as wrong.
    if (p.active !== true) return { ok: false, reason: 'price is archived' };
    if (p.unit_amount !== expectedCents) return { ok: false, reason: 'amount does not match' };
    if (String(p.currency).toLowerCase() !== 'usd') return { ok: false, reason: 'currency is not usd' };
    if (p.recurring?.interval !== 'month' || p.recurring?.interval_count !== 1) {
      return { ok: false, reason: 'not a monthly recurring price' };
    }
    if (AD_FREE_INTERVAL !== 'monthly') return { ok: false, reason: 'product interval changed' };
    return { ok: true, reason: 'verified against stripe' };
  } catch (e) {
    // Unreachable, timed out, or malformed → not buyable. A Stripe outage must not publish an
    // unverified offer.
    return { ok: false, reason: `unverified (${String(e?.name || 'error')})` };
  }
}
