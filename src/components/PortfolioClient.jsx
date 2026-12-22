'use client';
import WorkspaceHeatmap from './WorkspaceHeatmap';
import { useCallback, useEffect, useState, useRef } from 'react';
import {useAuth} from '@clerk/nextjs';
import { C } from '../lib/cp-shared';
import { money, pct, signedMoney, allocationBy } from '../lib/portfolio/portfolio-math.mjs';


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

import { sortNullable } from '../lib/research/research-workspace.mjs';
import LocalResearchNotes from './LocalResearchNotes';
import PortfolioAnalytics from './PortfolioAnalytics';
import PortfolioActivity from './PortfolioActivity';

const Tile = ({ label, value, sub, tone }) => (
  <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '12px 14px', minWidth: 0 }}>
    <div style={{ fontSize: 10, color: C.muted, letterSpacing: '0.7px', marginBottom: 4 }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 600, color: tone || C.ink, lineHeight: 1.1, wordBreak: 'break-word' }}>{value}</div>
    {sub && <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{sub}</div>}
  </div>
);

const toneFor = (n) => (n == null ? C.ink : n > 0 ? C.green : n < 0 ? '#c0392b' : C.ink);

export default function PortfolioClient() {
  const {userId}=useAuth();
  return <PortfolioAccount key={userId||"unresolved"}/>;
}
function PortfolioAccount() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ ticker: '', shares: '', avgCost: '' });
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);     // position id
  const [edit, setEdit] = useState({ shares: '', avgCost: '' });
  const [selected, setSelected] = useState(null);   // portfolio id

  const [name,setName] = useState('');
  const [query,setQuery] = useState('');
  const [sort,setSort] = useState('marketValue');
  const [group,setGroup] = useState('sector');
  const seq = useRef(0);
  const control = {border:'1px solid '+C.border,background:C.white,color:C.ink,borderRadius:6,padding:'8px 10px',fontSize:13};
  const load = useCallback(async (id = null) => {
    const version=++seq.current;
    setLoading(true); setEditing(null);
    try {
      const r = await fetch(`/api/portfolio${id ? `?id=${id}` : ''}`, { cache: 'no-store' });
      if (version!==seq.current) return;
      if (r.status === 401) { setError('signin'); setData(null); return; }
      const j = await r.json().catch(() => null);
      if (version!==seq.current) return;
      if (!r.ok || !j) { setError('unavailable'); setData(null); return; }
      setData(j); setError(null); setSelected(j.portfolio?.id ?? null);
    } catch { if(version===seq.current){setError('unavailable'); setData(null);} }
    finally { if(version===seq.current)setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function addPosition(e) {
    e.preventDefault();
    if (busy || loading || !selected) return;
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
    if(busy||loading)return; setBusy(true);setFormError(null);
    try {
      const r = await fetch('/api/portfolio/positions', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...edit }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setFormError(j?.message || 'That could not be saved.'); return; }
      setEditing(null);
      await load(selected);
    } catch {setFormError('That could not be saved.');} finally { setBusy(false); }
  }

  async function removePosition(id, ticker) {
    if(busy||loading)return;
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Remove ${ticker} from this portfolio?`)) return;
    setBusy(true);
    try {
      const r=await fetch(`/api/portfolio/positions?id=${id}`, { method: 'DELETE' });
      if(!r.ok)throw Error('remove');
      await load(selected);
    } catch {setFormError('That holding could not be removed.');} finally { setBusy(false); }
  }

  async function editPortfolio(method) {
    if(busy||loading||!selected)return;
    if(method==='DELETE'&&!window.confirm('Delete this portfolio and all its holdings?'))return;
    setBusy(true);setFormError(null);
    try {
      const r=await fetch('/api/portfolio'+(method==='DELETE'?'?id='+selected:''),{
        method,headers:{'Content-Type':'application/json'},...(method==='DELETE'?{}:{body:JSON.stringify({id:selected,name})})});
      const j=await r.json().catch(()=>({}));
      if(!r.ok){setFormError(j.message||j.error||'Portfolio could not be saved.');return;}
      setName('');await load(method==='POST'?j.portfolio?.id:method==='DELETE'?null:selected);
    }catch{setFormError('Portfolio could not be saved.');}finally{setBusy(false);}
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
  const visible=sortNullable(rows.filter(r=>[r.ticker,r.company,r.sector,r.industry].some(v=>String(v||'').toLowerCase().includes(query.trim().toLowerCase()))),sort,sort==='ticker'?'asc':'desc');
  const grouped=group==='sector'?allocation:allocationBy(rows,'industry');
  const partial = totals.complete === false && totals.positions > 0;

  return (
    <div className="cp-portfolio-workspace" style={{ display: 'grid', gap: 16,minWidth:0 }}>
      <style>{'.cp-portfolio-workspace input,.cp-portfolio-workspace button,.cp-portfolio-workspace select{box-sizing:border-box;max-width:100%}.cp-portfolio-scroll th:first-child,.cp-portfolio-scroll td:first-child{position:sticky;left:0;background:'+C.white+';z-index:1}@media(max-width:600px){.cp-portfolio-workspace input,.cp-portfolio-workspace button,.cp-portfolio-workspace select{min-height:44px}.cp-allocation-row{flex-wrap:wrap}.cp-portfolio-scroll td:first-child{max-width:100px}.cp-portfolio-scroll td:first-child div{max-width:100px}}'}</style>
      <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
        <input aria-label="Portfolio name" placeholder="Portfolio name" maxLength={40} value={name} onChange={e=>setName(e.target.value)} style={control}/>
        <button style={control} disabled={busy||loading||!name.trim()||portfolios.length>=portfolioLimit} onClick={()=>editPortfolio('POST')}>Create portfolio</button>
        <button style={control} disabled={busy||loading||!name.trim()} onClick={()=>editPortfolio('PATCH')}>Rename</button>
        {!portfolio.isDefault&&selected&&<button style={control} disabled={busy||loading} onClick={()=>editPortfolio('DELETE')}>Delete portfolio</button>}
      </div>
      {loading&&<div role="status" style={{fontSize:12,color:C.muted}}>Updating selected portfolio…</div>}
      {/* PORTFOLIO PICKER — only when there is a choice to make. */}
      {portfolios.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {portfolios.map((p) => (
            <button key={p.id} type="button" disabled={busy||loading} aria-pressed={p.id===portfolio.id} onClick={() => load(p.id)}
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
        <Tile label="UNREALISED RETURN" value={pct(totals.unrealizedPct)} tone={toneFor(totals.unrealizedPct)}
          sub={totals.unrealizedPct == null ? 'no cost basis to measure against' : 'not time-weighted performance'} />
      </div>

      {/* ⚠️ THE FRESHNESS LABEL IS NOT DECORATION. It is chosen by the weakest-priced row, so a
          portfolio showing one live print among settled closes is labelled by the closes. */}
      <div style={{ fontSize: 11.5, color: C.muted }}>
        Prices: <strong style={{ color: C.ink, fontWeight: 600 }}>{freshness.label || '—'}</strong>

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
          <button type="submit" disabled={busy || loading || !form.ticker}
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

      {!loading&&selected&&rows.length>0&&<WorkspaceHeatmap key={'map:'+selected} mode="portfolio" rows={rows}/>}
      {!loading&&selected&&<PortfolioActivity key={'activity:'+selected} portfolioId={selected} rows={rows} onChange={()=>load(selected)}/>}
      {!loading&&selected&&rows.length>0&&<PortfolioAnalytics key={selected+':'+rows.map(r=>r.ticker+':'+r.shares).join(',')} rows={rows} portfolioId={selected}/>}
      {selected&&<LocalResearchNotes key={selected} scope="portfolio" id={selected}/>}
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <input aria-label="Filter holdings" placeholder="Filter holdings" value={query} onChange={e=>setQuery(e.target.value)} style={control}/>
        <select aria-label="Sort holdings" value={sort} onChange={e=>setSort(e.target.value)} style={control}>
          <option value="marketValue">Market value</option><option value="ticker">Ticker A–Z</option><option value="unrealizedPct">Unrealised return</option><option value="unrealizedPL">Unrealised gain</option><option value="weightPct">Weight</option>
        </select>
      </div>
      {rows.length>0&&visible.length===0&&<div style={{fontSize:12,color:C.muted}}>No matching holdings.</div>}
      {/* THE HOLDINGS. */}
      {rows.length === 0 ? (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 20, textAlign: 'center' }}>
          <div style={{ fontSize: 13.5, color: C.ink }}>No holdings yet.</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>
            Add a ticker, the number of shares and what you paid on average.
          </div>
        </div>
      ) : (
        <div className="cp-portfolio-scroll" role="region" aria-label="Holdings; scroll for all columns" tabIndex={0} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflowX: 'auto',maxWidth:'100%' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 720 }}>
            <thead>
              <tr style={{ background: C.surface, color: C.muted, fontSize: 10.5, letterSpacing: '0.5px' }}>
                {['HOLDING', 'SHARES', 'AVG COST', 'PRICE', 'VALUE', 'UNREALISED', 'WEIGHT', 'RESEARCH', ''].map((h, i) => (
                  <th key={h + i} style={{ textAlign: i === 0 || i >= 7 ? 'left' : 'right', padding: '8px 10px', fontWeight: 600 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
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
                        <button type="button" disabled={busy||loading} onClick={() => { setEditing(r.id); setEdit({ shares: String(r.shares), avgCost: String(r.avgCost) }); }}
                          style={{ border: 'none', background: 'transparent', color: C.muted, fontSize: 11.5, cursor: 'pointer' }}>Edit</button>
                        <button type="button" disabled={busy||loading} onClick={() => removePosition(r.id, r.ticker)}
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
      {grouped.slices?.length > 0 && (
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 14 }}>
          <div style={{ fontSize: 10.5, color: C.muted, letterSpacing: '0.6px', marginBottom: 10 }}>ALLOCATION OF PRICED HOLDINGS <select aria-label="Group allocation" style={control} value={group} onChange={e=>setGroup(e.target.value)}><option value="sector">By sector</option><option value="industry">By industry</option></select></div>
          <div style={{ display: 'grid', gap: 7 }}>
            {grouped.slices.map((s) => (
              <div key={s.label} className="cp-allocation-row" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ fontSize: 12, color: C.ink, flex: '0 0 150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label}</div>
                <div style={{ flex: 1, height: 8, background: C.surface, borderRadius: 4, overflow: 'hidden', minWidth: 60 }}>
                  <div style={{ width: `${Math.max(0, Math.min(100, s.pct || 0))}%`, height: '100%', background: C.green }} />
                </div>
                <div style={{ fontSize: 12, color: C.muted, flex: '0 0 110px', textAlign: 'right' }}>
                  {pct(s.pct, { digits: 1 })} · {money(s.value, { digits: 0 })}
                </div>
              </div>
            ))}
          </div>
          {grouped.omittedPositions > 0 && (
            // ⚠️ AN OMITTED HOLDING IS NAMED, because a chart that silently drops one lies about
            // concentration, which is the one thing an allocation view exists to show.
            <div style={{ fontSize: 11, color: C.muted, marginTop: 10 }}>
              {grouped.omittedPositions} holding{grouped.omittedPositions === 1 ? '' : 's'} not shown: no price, so no share of the total.
            </div>
          )}
        </div>
      )}

      {portfolioLimit > 0 && portfolios.length >= portfolioLimit && (
        <p>Portfolio limit reached ({portfolioLimit}).</p>
      )}
    </div>
  );
}



