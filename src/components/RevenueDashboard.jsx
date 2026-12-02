'use client';

import { useEffect, useState } from 'react';
import { money, count, pct, isAvailable } from '../lib/billing/revenue.mjs';
import { C } from '../lib/cp-tokens.mjs';

/**
 * THE REVENUE DASHBOARD. One page that answers "is this business paying for itself yet".
 *
 * ⚠️ CLIENT-RENDERED, DELIBERATELY. Server-rendering any of this would put subscriber counts and
 * MRR into HTML that a cache in the path could hold — the same reason the portfolio page is
 * client-rendered. The route it reads is `private, no-store` and owner-gated.
 *
 * ⚠️ AN UNAVAILABLE FIGURE RENDERS ITS BLOCKER, NOT A ZERO. money() and count() in revenue.mjs
 * return the reason string for an unavailable field, so a tile physically cannot show "0" for
 * something we could not read. That is the whole point of the field shape.
 */

const CARD = {
  border: `1px solid ${C.border}`, borderRadius: 8, padding: '14px 16px',
  background: C.white,
};
const LABEL = { fontSize: 11, letterSpacing: '0.5px', textTransform: 'uppercase', opacity: 0.65 };
const BIG = { fontSize: 26, fontWeight: 700, marginTop: 4, lineHeight: 1.15 };
const SMALL = { fontSize: 12, opacity: 0.7, marginTop: 4 };
const BLOCKED = { fontSize: 12, opacity: 0.8, marginTop: 6, lineHeight: 1.45 };

/** A figure, or the exact reason it is missing — never both, never a zero standing in for a gap. */
function Tile({ label, field, render = count, sub = null }) {
  const good = isAvailable(field);
  return (
    <div style={CARD}>
      <div style={LABEL}>{label}</div>
      {good
        ? <div style={BIG}>{render(field)}</div>
        : <div style={{ ...BIG, fontSize: 15, fontWeight: 600, opacity: 0.85 }}>Unavailable</div>}
      {good && (sub || field.note) && <div style={SMALL}>{field.note || sub}</div>}
      {!good && <div style={BLOCKED}><strong>Blocker:</strong> {field?.reason || 'unknown'}</div>}
    </div>
  );
}

export default function RevenueDashboard() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [days, setDays] = useState(30);

  useEffect(() => {
    let live = true;
    setData(null); setErr(null);
    fetch(`/api/internal/revenue?days=${days}`, { cache: 'no-store' })
      .then(async (r) => {
        if (r.status === 401) throw new Error('This page is for the account owner. Sign in with the owner account.');
        if (!r.ok) throw new Error(`The revenue endpoint answered ${r.status}.`);
        return r.json();
      })
      .then((j) => { if (live) setData(j); })
      .catch((e) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [days]);

  if (err) return <p style={{ fontSize: 14, lineHeight: 1.6 }}>{err}</p>;
  if (!data) return <p style={{ fontSize: 14, opacity: 0.7 }}>Reading Stripe and the funnel…</p>;

  const s = data.summary;
  const cov = s.coverage;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ── THE HEADLINE: one number, against the bill it has to cover ───── */}
      <div style={{ ...CARD, padding: '18px 20px' }}>
        <div style={LABEL}>Monthly recurring revenue vs the Tiingo bill</div>
        {cov.available ? (
          <>
            <div style={{ ...BIG, fontSize: 34 }}>
              {money(s.mrrCents)} <span style={{ fontSize: 18, fontWeight: 500, opacity: 0.6 }}>
                of ${(cov.targetCents / 100).toFixed(2)}
              </span>
            </div>
            <div style={{ height: 8, borderRadius: 4, background: C.surface2, marginTop: 12, overflow: 'hidden' }}>
              <div style={{
                width: `${Math.min(100, cov.pctCovered ?? 0)}%`, height: '100%',
                background: cov.covered ? C.green : C.gold,
              }} />
            </div>
            <div style={SMALL}>
              {cov.covered
                ? 'The data subscription is covered by recurring revenue.'
                : `${pct(cov.pctCovered)} covered. $${(cov.remainingCents / 100).toFixed(2)} per month still to find — `
                  + `${cov.subscribersNeeded} more subscriber${cov.subscribersNeeded === 1 ? '' : 's'} at $9.99.`}
            </div>
          </>
        ) : (
          <>
            <div style={{ ...BIG, fontSize: 20 }}>Unavailable</div>
            <div style={BLOCKED}>
              <strong>Blocker:</strong> {cov.reason}
              <br />Coverage is not shown as 0% of $250, because a shortfall computed from an unknown
              MRR would be a made-up business figure.
            </div>
          </>
        )}
      </div>

      {/* ── WHICH STRIPE ACCOUNT THIS IS ─────────────────────────────────── */}
      <div style={{ ...CARD, borderColor: data.stripe.mode === 'live' ? C.greenBorder : C.gold }}>
        <div style={LABEL}>Source</div>
        <div style={{ fontSize: 13, marginTop: 6, lineHeight: 1.6 }}>
          {data.stripe.configured
            ? <>Stripe <strong>{data.stripe.mode}</strong> mode.
              {data.stripe.mode !== 'live' && ' These are TEST subscriptions and not customers.'}
              {data.stripe.truncated && ' ⚠️ The subscription list was truncated by the page cap.'}</>
            : <>Stripe is not readable from this deployment. <strong>Blocker:</strong> {data.stripe.blocker}</>}
        </div>
        <div style={SMALL}>{data.basis.money}</div>
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
        <span style={{ opacity: 0.65 }}>Window</span>
        {[7, 30, 90].map((d) => (
          <button key={d} type="button" onClick={() => setDays(d)}
            style={{
              fontSize: 12, padding: '3px 9px', borderRadius: 4, cursor: 'pointer',
              border: `1px solid ${C.border2}`,
              background: d === days ? C.selBg : 'transparent', color: d === days ? C.selFg : 'inherit',
            }}>{d}d</button>
        ))}
        {data.stripe.eventWindowTruncated && (
          <span style={{ opacity: 0.7 }}>
            — Stripe keeps events for {data.stripe.eventHorizonDays} days, so new and cancelled are
            counted over {data.stripe.eventHorizonDays} days.
          </span>
        )}
      </div>

      {/* ── SUBSCRIBERS: paying and entitled are different counts ────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
        <Tile label="Paying Pro subscribers" field={s.payingSubscribers}
          sub="Stripe status active or past_due" />
        <Tile label="On trial (Pro, not paying)" field={s.trialing}
          sub="Entitled to Pro; contributes nothing to MRR" />
        <Tile label="New subscriptions" field={s.newSubscriptions}
          sub={`customer.subscription.created, last ${data.windowDays}d`} />
        <Tile label="Cancellations" field={s.cancellations}
          sub={`customer.subscription.deleted, last ${data.windowDays}d`} />
        <Tile label="Cancelling at period end" field={s.cancellingAtPeriodEnd}
          sub="Still paying this month, already leaving" />
        <Tile label="Payment failing (past due)" field={s.pastDue}
          sub="Counted as paying until Stripe gives up on them" />
        <Tile label="AdSense earnings" field={s.adsenseCents} render={money} />
      </div>

      {/* ── THE FUNNEL: intent on top, money at the bottom, never mixed ─── */}
      <div style={CARD}>
        <div style={LABEL}>Upgrade funnel · last {data.windowDays} days</div>
        <div style={{ ...SMALL, marginBottom: 10 }}>{data.basis.intent}</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', opacity: 0.6, fontSize: 11 }}>
              <th style={{ padding: '4px 0' }}>Step</th>
              <th style={{ padding: '4px 0', textAlign: 'right' }}>Count</th>
              <th style={{ padding: '4px 0', textAlign: 'right' }}>Of previous</th>
            </tr>
          </thead>
          <tbody>
            {data.funnel.steps.map((st) => (
              <tr key={st.step} style={{ borderTop: `1px solid ${C.border}` }}>
                <td style={{ padding: '6px 0' }}>{st.label}</td>
                <td style={{ padding: '6px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {st.count.toLocaleString('en-US')}
                </td>
                <td style={{ padding: '6px 0', textAlign: 'right', opacity: 0.75 }}>{pct(st.ofPrevious)}</td>
              </tr>
            ))}
            {/* ⚠️ A SEPARATE ROW WITH A DIFFERENT SOURCE, visibly so. A checkout start is not a sale,
                and this row never comes from the client. */}
            <tr style={{ borderTop: `2px solid ${C.border2}` }}>
              <td style={{ padding: '8px 0', fontWeight: 600 }}>
                Paid subscriptions <span style={{ fontWeight: 400, opacity: 0.6, fontSize: 11 }}>(Stripe)</span>
              </td>
              <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {data.funnel.paid == null
                  ? <span style={{ fontWeight: 500, fontSize: 12, opacity: 0.8 }}>unavailable</span>
                  : data.funnel.paid.toLocaleString('en-US')}
              </td>
              <td style={{ padding: '8px 0', textAlign: 'right', opacity: 0.75 }}>{pct(data.funnel.paidOfCheckouts)}</td>
            </tr>
          </tbody>
        </table>

        {/* Per-surface, so "nobody sees the prompt" and "nobody clicks it" are distinguishable. */}
        <div style={{ ...LABEL, marginTop: 16 }}>By surface</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginTop: 6 }}>
          <tbody>
            {Object.entries(data.funnel.bySurface || {}).map(([surface, c]) => (
              <tr key={surface} style={{ borderTop: `1px solid ${C.border}` }}>
                <td style={{ padding: '5px 0' }}>{surface}</td>
                <td style={{ padding: '5px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {c.upsell_view} shown
                </td>
                <td style={{ padding: '5px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {c.upsell_click} clicked
                </td>
                <td style={{ padding: '5px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {c.checkout_start} checkout
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.funnel.error && <div style={BLOCKED}><strong>Blocker:</strong> {data.funnel.error}</div>}
      </div>

      {/* ── THE RECONCILIATION: the defect neither system can see alone ──── */}
      <div style={{
        ...CARD,
        borderColor: data.reconciliation.ok === false ? C.red : C.border,
      }}>
        <div style={LABEL}>Stripe vs our webhook</div>
        <div style={{ fontSize: 13, marginTop: 6, lineHeight: 1.6 }}>
          {data.reconciliation.ok === null
            ? data.reconciliation.note
            : <>
              Stripe created <strong>{data.reconciliation.stripeCreated}</strong> subscription(s) in
              this window; our webhook recorded <strong>{data.reconciliation.webhookCreated}</strong>.
              {data.reconciliation.missing > 0 && <> <strong>{data.reconciliation.missing} unrecorded.</strong></>}
              <div style={SMALL}>{data.reconciliation.note}</div>
            </>}
        </div>
      </div>
    </div>
  );
}
