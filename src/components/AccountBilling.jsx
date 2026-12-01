'use client';
import { useState, useEffect } from 'react';
import { C } from '../lib/cp-shared';
import PlanChoice from './PlanChoice';
import ProUpsell from './ProUpsell';

// Account billing card: plan badge + Manage (Pro → Stripe portal) / Upgrade (Free → checkout).
export default function AccountBilling() {
  const [tier, setTier] = useState(null);   // null = loading
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/me/plan');
        if (!r.ok) throw new Error('bad status');
        const j = await r.json();
        if (alive) setTier(j?.tier || 'free');
      } catch { if (alive) setTier('error'); }
    })();
    return () => { alive = false; };
  }, []);

  const isPro = tier === 'pro' || tier === 'elite';
  const planUnknown = tier === 'error';

  async function manage() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch('/api/stripe/portal', { method: 'POST' });
      const j = await r.json().catch(() => ({}));
      if (j.url) { window.location.href = j.url; return; }
      alert(
        j.error === 'no_subscription' ? 'No active subscription found on this account.'
        : j.error === 'not_configured' ? 'Billing isn’t available just yet.'
        : 'Could not open billing. Please try again.'
      );
    } catch { alert('Could not open billing. Please try again.'); }
    finally { setBusy(false); }
  }

  return (
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '18px 20px', marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 15, fontWeight: 700, color: C.ink }}>Plan</span>
          <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, letterSpacing: '0.5px', padding: '3px 10px', borderRadius: 999,
            background: isPro ? C.green : C.surface, color: isPro ? '#fff' : C.muted, border: isPro ? 'none' : `1px solid ${C.border}` }}>
            {tier == null ? '…' : planUnknown ? 'UNKNOWN' : isPro ? 'AD-FREE' : 'FREE'}
          </span>
        </div>
        <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 12, color: C.muted, fontWeight: 300, marginTop: 6 }}>
          {planUnknown
            ? "We couldn't check your plan just now. Your subscription is unaffected — reload to try again."
            : isPro ? 'Your ad-free membership is active. Manage or cancel anytime.' : 'Research is free. Go ad-free for $9.99/month.'}
        </div>
      </div>
      {tier != null && !planUnknown && (isPro ? (
        <button onClick={manage} disabled={busy}
          style={{ background: C.white, border: `1px solid ${C.green}`, color: C.green, borderRadius: 6, padding: '9px 16px',
            fontSize: 13, fontWeight: 600, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: "'DM Sans',sans-serif" }}>
          {busy ? 'Opening…' : 'Manage subscription'}
        </button>
      ) : null)}
      </div>
      {/* ⚠️ THE CHOICE LIVES HERE, NOT A SINGLE MONTHLY BUTTON. This card printed the
          both-plan renewal terms — "$200/year renews annually" — under a button that could only
          buy the monthly plan. Someone reading that had no way to act on it. PlanChoice carries
          its own terms block, which now matches whichever plan is selected. */}
      {/* ⚠️ AND WHAT THE MEMBERSHIP ACTUALLY INCLUDES, BESIDE THE PRICE. This card offered
          "$9.99/month" under the sentence "The same free market intelligence, without advertising"
          — which undersells it to the point of being wrong: Pro also carries the intraday charts a
          free account is refused with a 403, real-time prices where the licence allows, and up to
          ten portfolios. ProUpsell derives that list from the entitlement rules themselves, so it
          cannot advertise something free already has (the larger watchlist, for instance, is
          absent because Free and Pro both hold 250 names). It also records the funnel. */}
      {tier != null && !planUnknown && !isPro && <ProUpsell surface="account" />}
      {tier != null && !planUnknown && !isPro && <PlanChoice align="left" cta="Go ad-free" />}
    </div>
  );
}
