'use client';
import { useEffect, useRef, useState } from 'react';
import { C, startCheckout } from '../lib/cp-shared';
import { proBenefits, FREE_ALWAYS, PRO_PRICE_USD, isUpsellSurface } from '../lib/pro-benefits.mjs';

/**
 * THE UPGRADE PROMPT, ON A RESEARCH PAGE.
 *
 * ⚠️ A PAYING MEMBER MUST NEVER SEE THIS, AND THAT IS NOT A STYLING DECISION. It resolves the tier
 * from /api/me/plan — the canonical endpoint, the same one the heatmap client uses — and renders
 * NOTHING until the answer arrives. The alternative, showing it optimistically and hiding it on
 * response, puts "Upgrade to Pro" in front of a subscriber for the length of a round trip, which is
 * the single most irritating thing a paid product can do.
 *
 * ⚠️ AND IT RENDERS NOTHING WHEN THE OFFER CANNOT BE ACCEPTED. /api/billing/status is the authority
 * on whether the Stripe price exists; a prompt for an offer the service cannot honour is worse than
 * no prompt. Both gates fail CLOSED: unknown tier → no prompt, unknown availability → no prompt.
 *
 * ⚠️ THE BENEFITS ARE DERIVED, NOT TYPED. proBenefits() reads the live entitlement rules and drops
 * any claim that is not a real difference between the tiers — which is why the larger watchlist is
 * absent: free and Pro both hold 250 names in 10 lists, and advertising it would be charging for
 * something the reader already has. See lib/pro-benefits.mjs.
 *
 * ⚠️ AND IT SAYS WHAT IS FREE. An upgrade surface that lists only what is paid for leaves a reader
 * believing the research behind it is gated when it is not, which pushes a purchase on a false
 * impression. FREE_ALWAYS is shown in the same type size as the benefits.
 */
/**
 * ⚠️ ONE "NO" SILENCES THE PROMPT EVERYWHERE, NOT JUST HERE.
 *
 * The brief is explicit that readers must not be bombarded, and the failure mode is not one loud
 * prompt — it is a quiet one on every page, which is what a per-surface dismissal produces: decline
 * it on the ticker page, meet it again on the screener, and again on the homepage. So the decision
 * is stored once, for every surface.
 *
 * ⚠️ PER-VIEWER AND BEST-EFFORT. localStorage is the right store for this and the wrong store for
 * anything that must be reliable: it is empty in a private window, can throw when site data is
 * blocked, and never reaches another device. Every read and write is wrapped, and a failure means
 * the prompt simply shows — the safe direction for a convenience, since the cost is one extra
 * prompt rather than a lost entitlement.
 */
const DISMISS_KEY = 'cp:upsell:declined';
const DISMISS_DAYS = 30;
/**
 * The billing page is EXEMT, and that is the point of the exemption: a reader who navigated to
 * their own billing card is asking about the plan. Hiding the offer there because they dismissed a
 * banner three weeks ago would be hiding the thing they came for.
 */
const IGNORES_DISMISSAL = new Set(['account']);

function declinedRecently() {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const at = Date.parse(raw);
    if (!Number.isFinite(at)) return false;
    return Date.now() - at < DISMISS_DAYS * 86_400_000;
  } catch { return false; }
}

export default function ProUpsell({ surface, compact = false, reason = null }) {
  const [tier, setTier] = useState(undefined);        // undefined = not asked yet
  const [available, setAvailable] = useState(null);   // null = not known yet
  const [busy, setBusy] = useState(false);
  // ⚠️ STARTS true SO NOTHING FLASHES. localStorage is only readable in the browser, so the first
  // render must assume the reader may have declined; the effect below corrects it. Starting false
  // would show the prompt for one frame to someone who already said no.
  const [declined, setDeclined] = useState(true);
  const viewed = useRef(false);

  useEffect(() => {
    setDeclined(IGNORES_DISMISSAL.has(surface) ? false : declinedRecently());
  }, [surface]);

  useEffect(() => {
    let alive = true;
    fetch('/api/me/plan').then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setTier(j?.tier ?? 'free'); })
      .catch(() => { if (alive) setTier(null); });     // null = unknown → render nothing
    fetch('/api/billing/status').then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setAvailable(j?.adFreeAvailable === true); })
      .catch(() => { if (alive) setAvailable(false); });
    return () => { alive = false; };
  }, []);

  const isPro = tier === 'pro' || tier === 'elite';
  const show = tier === 'free' && available === true && isUpsellSurface(surface) && !declined;

  function decline() {
    try { localStorage.setItem(DISMISS_KEY, new Date().toISOString()); } catch { /* best effort */ }
    setDeclined(true);
  }

  // One view event per mount of a prompt that was actually shown. Counting views that never
  // rendered would make every click-through rate meaningless.
  useEffect(() => {
    if (!show || viewed.current) return;
    viewed.current = true;
    fetch('/api/internal/conversion', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'upsell_view', surface }),
    }).catch(() => { /* measurement must never block or break the page */ });
  }, [show, surface]);

  if (!show) return null;
  if (isPro) return null;   // belt and braces: the condition above already excludes it

  const record = (event) => fetch('/api/internal/conversion', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event, surface }),
  }).catch(() => {});

  async function go() {
    if (busy) return;
    setBusy(true);
    // ⚠️ THE CLICK IS RECORDED BEFORE STRIPE IS OPENED, and the checkout does not wait on it. A
    // click that is only counted after a successful redirect undercounts exactly the cases worth
    // knowing about — a popup blocker, a network stall, a Stripe error.
    record('upsell_click');
    record('checkout_start');
    try { await startCheckout('monthly'); } finally { setBusy(false); }
  }

  const benefits = proBenefits();

  if (compact) {
    return (
      <div style={{
        border: `1px solid ${C.green}`, background: C.greenLight, borderRadius: 8,
        padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
      }}>
        <div style={{ fontSize: 12, color: C.ink, flex: '1 1 220px', minWidth: 0 }}>
          {reason || `${benefits[0]?.label ?? 'Ad-free'} and ${Math.max(0, benefits.length - 1)} more with Pro.`}
          {' '}<span style={{ color: C.muted }}>Research stays free.</span>
        </div>
        <button type="button" onClick={go} disabled={busy}
          style={{
            border: 'none', borderRadius: 6, padding: '7px 12px', fontSize: 12, fontWeight: 600,
            background: C.green, color: '#fff', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
          }}>
          {busy ? 'Opening Stripe…' : `Go Pro · $${PRO_PRICE_USD.toFixed(2)}/mo`}
        </button>
        {/* ⚠️ A PROMPT A READER CANNOT TURN OFF IS AN ADVERT. One click, every surface, 30 days. */}
        <button type="button" onClick={decline} title={`Hide Pro prompts for ${DISMISS_DAYS} days`}
          aria-label={`Hide Pro prompts for ${DISMISS_DAYS} days`}
          style={{
            border: 'none', background: 'transparent', color: C.muted, fontSize: 11,
            cursor: 'pointer', padding: '6px 2px', textDecoration: 'underline', flex: '0 0 auto',
          }}>Not now</button>
      </div>
    );
  }

  return (
    <div style={{ border: `1px solid ${C.border}`, background: C.white, borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ padding: '10px 14px', borderBottom: `1px solid ${C.border}`, background: C.surface,
        display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>CatalystPit Pro</span>
        <span style={{ fontSize: 12, color: C.muted }}>${PRO_PRICE_USD.toFixed(2)}/month · cancel anytime</span>
      </div>
      <div style={{ padding: '12px 14px' }}>
        {reason && <div style={{ fontSize: 12.5, color: C.ink, marginBottom: 10 }}>{reason}</div>}
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
          {benefits.map((b) => (
            <li key={b.id} style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.45 }}>
              <span style={{ color: C.green, fontWeight: 700, marginRight: 6 }}>✓</span>
              <strong style={{ fontWeight: 600 }}>{b.label}</strong>
              <span style={{ color: C.muted }}> — {b.detail}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={go} disabled={busy}
          style={{ width: '100%', marginTop: 12, border: 'none', borderRadius: 6, padding: 11,
            fontSize: 13, fontWeight: 600, background: C.green, color: '#fff',
            cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Opening Stripe…' : `Go Pro · $${PRO_PRICE_USD.toFixed(2)}/month`}
        </button>
        {!IGNORES_DISMISSAL.has(surface) && (
          <button type="button" onClick={decline}
            aria-label={`Hide Pro prompts for ${DISMISS_DAYS} days`}
            style={{
              width: '100%', marginTop: 6, border: 'none', background: 'transparent',
              color: C.muted, fontSize: 11.5, cursor: 'pointer', padding: 6,
            }}>Not now — hide this for {DISMISS_DAYS} days</button>
        )}
        {/* WHAT IS FREE, IN THE SAME TYPE SIZE. See the note at the top of this file. */}
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 10.5, color: C.muted, letterSpacing: '0.6px', marginBottom: 6 }}>
            FREE, AND STAYING FREE
          </div>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 4 }}>
            {FREE_ALWAYS.map((f) => (
              <li key={f} style={{ fontSize: 12, color: C.muted, lineHeight: 1.4 }}>· {f}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
