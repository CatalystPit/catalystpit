import { PRICE_BY_INTERVAL } from '../../stripe/checkout/route';
import { priceIsCorrect } from '../../../../lib/billing/verify-price.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// IS THE AD-FREE MEMBERSHIP ACTUALLY BUYABLE RIGHT NOW?
//
// ⚠️ WHY THIS ENDPOINT EXISTS AT ALL. Checkout already fails closed — no price id means a 503
// `not_configured` — but a button that looks live and errors on click is still a published purchase
// offer the Service cannot honour. The release gate is explicit that the $9.99 buttons must be
// disabled or marked unavailable until Stripe is configured, and the client cannot know that on its
// own: the price id is server-side, and it SHOULD stay server-side.
//
// ⚠️ IT RETURNS A BOOLEAN AND NOTHING ELSE. Not the price id, not the key, not the account, not the
// amount Stripe reported — the one bit the UI needs. `!!` is load-bearing: returning the value would
// publish a Stripe identifier to every visitor in exchange for information the UI cannot use.
//
// ⚠️ PUBLICLY CACHEABLE, DELIBERATELY, which is the one thing that makes this safe for the critical
// path. The answer is identical for every visitor — it is a property of the deployment, not of the
// reader — so it carries no session, consults no entitlement and never varies by user.
//
// ── ⚠️ A CONFIGURED PRICE ID IS NOT A VERIFIED PRICE ─────────────────────────────────────────────
//
// This used to report `!!PRICE_BY_INTERVAL.monthly` — the button went live the moment the
// environment variable existed, whatever that price actually charged. The one outcome this product
// must never produce is a page that says $9.99 and a checkout that bills $20, and the old shape made
// that a one-typo mistake: paste the retired $20 price id into the new variable and the site
// cheerfully advertises $9.99 at $20.
//
// scripts/verify-stripe-price.mjs exists to catch exactly that, and it is a script someone has to
// remember to run. So the check moved to where it cannot be skipped: the button is offered only when
// STRIPE SAYS the configured price is 999 USD on a monthly recurring interval and is still active.
// Every other answer — wrong amount, wrong interval, wrong currency, archived price, unreachable
// Stripe, missing key — is NOT buyable.
//
// Fail-closed is the cheap direction here too. Refusing to sell for ten minutes costs a membership;
// charging the wrong amount costs a chargeback and a reason never to trust the price again.

// One upstream read per instance per window, shared by every visitor. The answer changes only when
// someone edits the price in Stripe, so this is deliberately slow.
const VERIFY_TTL_MS = 10 * 60_000;
let verified = { at: 0, ok: false, reason: 'not checked yet' };

export async function GET() {
  const now = Date.now();
  if (now - verified.at >= VERIFY_TTL_MS) {
    const res = await priceIsCorrect(PRICE_BY_INTERVAL.monthly);
    verified = { at: now, ok: res.ok, reason: res.reason };
  }
  return Response.json(
    { adFreeAvailable: verified.ok },
    {
      headers: {
        // Short enough that enabling Stripe shows up quickly, long enough that this is not a
        // per-pageview round trip.
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
      },
    },
  );
}
