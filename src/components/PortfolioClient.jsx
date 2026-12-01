'use client';
import { useCallback, useEffect, useState } from 'react';
import { C } from '../lib/cp-shared';
import { money, pct, signedMoney } from '../lib/portfolio/portfolio-math.mjs';
import ProUpsell from './ProUpsell';

/**
 * PORTFOLIO TRACKING.
 *
 * ⚠️ EVERY FIGURE ON THIS PAGE IS RENDERED THROUGH money()/pct()/signedMoney(), which return an em
 * dash for an absent value. A portfolio is the one surface where "$0.00" and "—" are completely
 * different claims: the first says the holding is worthless, the second says we could not price it.
 * The arithmetic and the formatters both live in portfolio-math.mjs and are tested there.
 *
 * ⚠️ AND A PARTIAL TOTAL SAYS SO, IN THE TOTAL. `totals.complete` is false whenever any holding
 * could not be priced, and the value tile then carries the count rather than quietly presenting the
 * sum of the rest as the portfolio's worth.
 */

const Tile = ({ label, value, sub, tone }) => (
  <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '12px 14px', minWidth: 0 }}>
    <div style={{ fontSize: 10, color: C.muted, letterSpacing: '0.7px', marginBottom: 4 }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 600, color: tone || C.ink, lineHeight: 1.1, wordBreak: 'break-word' }}>{value}</div>
    {sub && <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{sub}</div>}
  </div>
);

const toneFor = (n) => (n == null ? C.ink : n > 0 ? C.green : n < 0 ? '#c0392b' : C.ink);

export default function PortfolioClient() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ ticker: '', shares: '', avgCost: '' });
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);     // position id
  const [edit, setEdit] = useState({ shares: '', avgCost: '' });
  const [selected, setSelected] = useState(null);   // portfolio id

  const load = useCallback(async (id = null) => {
    setLoading(true);
    try {
      const r = await fetch(`/api/portfolio${id ? `?id=${id}` : ''}`, { cache: 'no-store' });
      if (r.status === 401) { setError('signin'); setData(null); return; }
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) { setError('unavailable'); setData(null); return; }
      setData(j); setError(null); setSelected(j.portfolio?.id ?? null);
    } catch { setError('unavailable'); setData(null); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function addPosition(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setFormError(null);
    try {
      const r = await fetch('/api/portfolio/positions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portfolioId: selected, ...form }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setFormError(j?.message || 'That could not be added.'); return; }
      setForm({ ticker: '', shares: '', avgCost: '' });
      await load(selected);
    } catch { setFormError('That could not be added.'); }
    finally { setBusy(false); }
  }

  async function saveEdit(id) {
    setBusy(true);
    try {
      const r = await fetch('/api/portfolio/positions', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...edit }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setFormError(j?.message || 'That could not be saved.'); return; }
      setEditing(null);
      await load(selected);
    } finally { setBusy(false); }
  }

  async function removePosition(id, ticker) {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Remove ${ticker} from this portfolio?`)) return;
    setBusy(true);
    try {
      await fetch(`/api/portfolio/positions?id=${id}`, { method: 'DELETE' });
      await load(selected);
    } finally { setBusy(false); }
  }

  if (error === 'signin') {
    return (
      <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 24, textAlign: 'center' }}>
        <div style={{ fontSize: 14, color: C.ink, marginBottom: 8 }}>Sign in to keep a portfolio.</div>
        <div style={{ fontSize: 12.5, color: C.muted }}>
          It is free, and your holdings are visible only to you.
        </div>
        <a href="/sign-in" style={{ display: 'inline-block', marginTop: 14, background: C.green, color: '#fff',
          borderRadius: 6, padding: '9px 16px', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>Sign in</a>
      </div>
    );
  }
  if (loading && !data) return <div style={{ color: C.muted, fontSize: 13, padding: 16 }}>Loading your portfolio…</div>;
  if (error) {
    return (
      <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 18, fontSize: 13, color: C.muted }}>
        {/* ⚠️ NOT "you have no holdings". We could not read the portfolio; saying it is empty would be
            a claim about the reader's data that we are in no position to make. */}
        Your portfolio could not be loaded just now. This is not a statement that it is empty.
        <button type="button" onClick={() => load(selected)} style={{ marginLeft: 10, border: `1px solid ${C.border}`,
          background: C.surface, borderRadius: 5, padding: '4px 9px', fontSize: 12, cursor: 'pointer' }}>Retry</button>
      </div>
    );
  }

  const { rows = [], totals = {}, allocation = {}, freshness = {}, portfolios = [], portfolio = {}, tier, portfolioLimit } = data || {};
  const partial = totals.complete === false && totals.positions > 0;

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {/* PORTFOLIO PICKER — only when there is a choice to make. */}
      {portfolios.length > 1 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {portfolios.map((p) => (
            <button key={p.id} type="button" onClick={() => load(p.id)}
              style={{ border: `1px solid ${p.id === portfolio.id ? C.green : C.border}`,
                background: p.id === portfolio.id ? C.greenLight : C.white, color: C.ink,
                borderRadius: 999, padding: '5px 12px', fontSize: 12, cursor: 'pointer' }}>
              {p.name} <span style={{ color: C.muted }}>{p.positions}</span>
            </button>
          ))}
        </div>
      )}

      {/* THE TOTALS. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        <Tile
          label={partial ? 'VALUE (PARTIAL)' : 'TOTAL VALUE'}
          value={money(totals.marketValue)}
          sub={partial
            ? `${totals.priced} of ${totals.positions} holdings priced — ${totals.unpricedCount} could not be`
            : freshness.label}
        />
        <Tile label="COST BASIS" value={money(totals.costBasis)}
          sub={partial ? `${money(totals.pricedCostBasis)} of it priced` : `${totals.positions} holding${totals.positions === 1 ? '' : 's'}`} />
        <Tile label="UNREALISED" value={signedMoney(totals.unrealizedPL)} tone={toneFor(totals.unrealizedPL)}
          sub={partial ? 'against the priced holdings only' : 'against cost basis'} />
        <Tile label="RETURN" value={pct(totals.unrealizedPct)} tone={toneFor(totals.unrealizedPct)}
          sub={totals.unrealizedPct == null ? 'no cost basis to measure against' : null} />
      </div>

      {/* ⚠️ THE FRESHNESS LABEL IS NOT DECORATION. It is chosen by the weakest-priced row, so a
          portfolio showing one live print among settled closes is labelled by the closes. */}
      <div style={{ fontSize: 11.5, color: C.muted }}>
        Prices: <strong style={{ color: C.ink, fontWeight: 600 }}>{freshness.label || '—'}</strong>
        {freshness.level === 'eod' && ' · intraday prices are a Pro entitlement'}
      </div>

      {/* ADD A HOLDING. */}
      <form onSubmit={addPosition} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 12 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          {[
            { k: 'ticker', label: 'Ticker', ph: 'AAPL', w: 110 },
            { k: 'shares', label: 'Shares', ph: '10', w: 110 },
            { k: 'avgCost', label: 'Average cost', ph: '150.25', w: 130 },
          ].map((f) => (
            <label key={f.k} style={{ display: 'grid', gap: 4, flex: `0 1 ${f.w}px` }}>
              <span style={{ fontSize: 10.5, color: C.muted, letterSpacing: '0.5px' }}>{f.label.toUpperCase()}</span>
              <input
                value={form[f.k]}
                onChange={(e) => setForm((s) => ({ ...s, [f.k]: f.k === 'ticker' ? e.target.value.toUpperCase() : e.target.value }))}
                placeholder={f.ph} inputMode={f.k === 'ticker' ? 'text' : 'decimal'}
                style={{ width: '100%', fontSize: 13, padding: '7px 8px', borderRadius: 5,
                  border: `1px solid ${C.border}`, background: C.white, color: C.ink }}
              />
            </label>
          ))}
          <button type="submit" disabled={busy || !form.ticker}
            style={{ border: 'none', borderRadius: 5, padding: '8px 14px', fontSize: 13, fontWeight: 600,
              background: C.green, color: '#fff', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
            Add holding
          </button>
        </div>
        {formError && <div style={{ fontSize: 12, color: '#c0392b', marginTop: 8 }}>{formError}</div>}
        <div style={{ fontSize: 11, color: C.muted, marginTop: 8 }}>
          Adding a ticker you already hold merges it at the weighted average cost. Average cost, not
          lot-by-lot accounting — these figures are not a tax basis.
        </div>
      </form>

      {/* THE HOLDINGS. */}
      {rows.length === 0 ? (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 20, textAlign: 'center' }}>
          <div style={{ fontSize: 13.5, color: C.ink }}>No holdings yet.</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>
            Add a ticker, the number of shares and what you paid on average.
          </div>
        </div>
      ) : (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 720 }}>
            <thead>
              <tr style={{ background: C.surface, color: C.muted, fontSize: 10.5, letterSpacing: '0.5px' }}>
                {['HOLDING', 'SHARES', 'AVG COST', 'PRICE', 'VALUE', 'UNREALISED', 'WEIGHT', 'RESEARCH', ''].map((h, i) => (
                  <th key={h + i} style={{ textAlign: i === 0 || i >= 7 ? 'left' : 'right', padding: '8px 10px', fontWeight: 600 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.ticker} style={{ borderTop: `1px solid ${C.border}` }}>
                  <td style={{ padding: '8px 10px' }}>
                    <a href={`/ticker/${encodeURIComponent(r.ticker)}`}
                      style={{ color: C.ink, fontWeight: 600, textDecoration: 'none' }}>{r.ticker}</a>
                    <div style={{ fontSize: 11, color: C.muted, maxWidth: 230, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.company || r.sector || ''}
                    </div>
                  </td>
                  {editing === r.id ? (
                    <>
                      <td style={{ padding: '6px 10px', textAlign: 'right' }}>
                        <input value={edit.shares} onChange={(e) => setEdit((s) => ({ ...s, shares: e.target.value }))}
                          style={{ width: 80, fontSize: 12, padding: 4, textAlign: 'right', border: `1px solid ${C.border}`, borderRadius: 4 }} />
                      </td>
                      <td style={{ padding: '6px 10px', textAlign: 'right' }}>
                        <input value={edit.avgCost} onChange={(e) => setEdit((s) => ({ ...s, avgCost: e.target.value }))}
                          style={{ width: 90, fontSize: 12, padding: 4, textAlign: 'right', border: `1px solid ${C.border}`, borderRadius: 4 }} />
                      </td>
                      <td colSpan={5} style={{ padding: '6px 10px' }}>
                        <button type="button" onClick={() => saveEdit(r.id)} disabled={busy}
                          style={{ border: 'none', background: C.green, color: '#fff', borderRadius: 4, padding: '4px 10px', fontSize: 12, cursor: 'pointer' }}>Save</button>
                        <button type="button" onClick={() => setEditing(null)}
                          style={{ marginLeft: 6, border: `1px solid ${C.border}`, background: C.surface, borderRadius: 4, padding: '4px 10px', fontSize: 12, cursor: 'pointer' }}>Cancel</button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td style={{ padding: '8px 10px', textAlign: 'right' }}>{r.shares}</td>
                      <td style={{ padding: '8px 10px', textAlign: 'right' }}>{money(r.avgCost)}</td>
                      <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                        {money(r.price)}
                        {r.changePct != null && (
                          <div style={{ fontSize: 10.5, color: toneFor(r.changePct) }}>{pct(r.changePct)}</div>
                        )}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right' }}>{money(r.marketValue)}</td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', color: toneFor(r.unrealizedPL) }}>
                        {signedMoney(r.unrealizedPL)}
                        <div style={{ fontSize: 10.5 }}>{pct(r.unrealizedPct)}</div>
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right' }}>{pct(r.weightPct, { digits: 1 })}</td>
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                        {/* ⚠️ THE LINKS ARE THE POINT OF HOLDING THIS IN CATALYST PIT rather than a
                            spreadsheet: a holding is one click from the evidence on it. */}
                        <a href={`/ticker/${encodeURIComponent(r.ticker)}`} style={{ fontSize: 11.5, color: C.green, textDecoration: 'none' }}>Evidence</a>
                        <span style={{ color: C.border, margin: '0 5px' }}>|</span>
                        <a href={`/consensus?q=${encodeURIComponent(r.ticker)}`} style={{ fontSize: 11.5, color: C.green, textDecoration: 'none' }}>Consensus</a>
                      </td>
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                        <button type="button" onClick={() => { setEditing(r.id); setEdit({ shares: String(r.shares), avgCost: String(r.avgCost) }); }}
                          style={{ border: 'none', background: 'transparent', color: C.muted, fontSize: 11.5, cursor: 'pointer' }}>Edit</button>
                        <button type="button" onClick={() => removePosition(r.id, r.ticker)}
                          style={{ border: 'none', background: 'transparent', color: C.muted, fontSize: 11.5, cursor: 'pointer' }}>Remove</button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ALLOCATION. */}
      {allocation.slices?.length > 0 && (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 14 }}>
          <div style={{ fontSize: 10.5, color: C.muted, letterSpacing: '0.6px', marginBottom: 10 }}>ALLOCATION BY SECTOR</div>
          <div style={{ display: 'grid', gap: 7 }}>
            {allocation.slices.map((s) => (
              <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ fontSize: 12, color: C.ink, flex: '0 0 150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label}</div>
                <div style={{ flex: 1, height: 8, background: C.surface, borderRadius: 4, overflow: 'hidden', minWidth: 60 }}>
                  <div style={{ width: `${Math.max(1, Math.min(100, s.pct || 0))}%`, height: '100%', background: C.green }} />
                </div>
                <div style={{ fontSize: 12, color: C.muted, flex: '0 0 110px', textAlign: 'right' }}>
                  {pct(s.pct, { digits: 1 })} · {money(s.value, { digits: 0 })}
                </div>
              </div>
            ))}
          </div>
          {allocation.omittedPositions > 0 && (
            // ⚠️ AN OMITTED HOLDING IS NAMED, because a chart that silently drops one lies about
            // concentration, which is the one thing an allocation view exists to show.
            <div style={{ fontSize: 11, color: C.muted, marginTop: 10 }}>
              {allocation.omittedPositions} holding{allocation.omittedPositions === 1 ? '' : 's'} not shown: no price, so no share of the total.
            </div>
          )}
        </div>
      )}

      {/* A SECOND PORTFOLIO IS A REAL PRO DIFFERENCE, so this is where the prompt belongs. */}
      {portfolios.length >= (portfolioLimit || 1) && tier === 'free' && (
        <ProUpsell surface="portfolio"
          reason={`Your plan keeps ${portfolioLimit === 1 ? 'one portfolio' : `${portfolioLimit} portfolios`}. Pro keeps up to ten — and the rest below.`} />
      )}
    </div>
  );
}
