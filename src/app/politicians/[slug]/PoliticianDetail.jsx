'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { C, Skel, TopNav, Footer, BrandStyles, TickerLogo } from '../../../lib/cp-shared';
import TickerLink from '../../../components/TickerLink';
import { MemberResearch } from '../../../components/ProfileResearch';
import { withoutHonorific } from '../../../lib/profile-seo.mjs';
import {
  fmtMoney, fmtDate, partyStyle, chamberLabel, Avatar, Chip, Stat, actionStyle, fmtReturn, returnColor, ReturnCell,
} from '../ui';

const COLS = [
  ['Ticker', 'left'], ['Company / Asset', 'left'], ['Owner', 'left'], ['Traded', 'left'], ['Filed', 'left'],
  ['Lag', 'right'], ['Type', 'left'], ['Amount', 'right'], ['Return Since', 'right'], ['Source', 'center'],
];
const FBTN = { fontSize: 12, fontFamily: "'DM Sans',sans-serif", padding: '6px 12px', borderRadius: 6, cursor: 'pointer' };

/**
 * ⚠️ `ssr` IS THE SERVER-COMPUTED PUBLIC VIEW. Production served Googlebot 64 crawlable words and
 * not one heading on this route, because the member, the totals and every transaction arrived in
 * the two mount effects below. The server now computes the public view and passes it in; the
 * effects are untouched and still bring the full interactive table.
 */
export default function PoliticianDetail({ slug, ssr = null }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [flt, setFlt] = useState({ side: 'all', opt: false, min: 0, q: '' });
  const [page, setPage] = useState(0);
  const [tradeData, setTradeData] = useState(null);
  const [tradesLoading, setTradesLoading] = useState(true);
  const PAGE_SIZE = 25;
  const router = useRouter();
  // Inert unless there's a real ticker — some FMP asset types have no symbol (renders "—").
  const goTicker = (sym) => { if (sym && sym !== '—') router.push(`/ticker/${encodeURIComponent(sym)}`); };

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true); setError(null);
      try {
        const res = await fetch(`/api/politicians?slug=${encodeURIComponent(slug)}&trades=0`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json.error) throw new Error(json.error);
        if (alive) setData(json);
      } catch (e) {
        if (alive) { setError(e.message); setData(null); }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [slug]);

  const member = data?.member;
  const ps = partyStyle(member?.party);

  // Trades are fetched ONE PAGE AT A TIME with every filter applied in SQL. The previous version
  // pulled the member's entire history and filtered in the browser, so a heavy filer shipped 700+
  // rows and the "x of y" count only described what had already been downloaded.
  useEffect(() => {
    let alive = true;
    setTradesLoading(true);
    const qs = new URLSearchParams({ slug, page: String(page), pageSize: String(PAGE_SIZE), sort: 'transaction', dir: 'desc' });
    if (flt.side !== 'all') qs.set('action', flt.side);
    if (flt.opt) qs.set('options', '1');
    if (flt.min) qs.set('minValue', String(flt.min));
    if (flt.q) qs.set('q', flt.q);
    fetch(`/api/congress-trades?${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) { setTradeData(j && !j.error ? j : null); setTradesLoading(false); } })
      .catch(() => { if (alive) { setTradeData(null); setTradesLoading(false); } });
    return () => { alive = false; };
  }, [slug, flt, page]);

  // Changing a filter invalidates the current page number.
  useEffect(() => { setPage(0); }, [flt]);

  const shown = tradeData?.trades || [];
  const matching = tradeData?.total || 0;
  const pages = tradeData?.pages || 0;
  const lockedTrades = tradeData?.lockedCount || 0;


  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active="Politicians" />

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 24px 40px' }}>
        <a href="/politicians" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 12, color: C.green, textDecoration: 'none' }}>← All politicians</a>

        {/* ⚠️ THE ONLY h1 THIS ROUTE HAS EVER SERVED. The client heading below lives inside the
            loaded branch, so production shipped a page with ZERO headings — measured on
            /politicians/C001055 as Googlebot. When the server view resolves, the name is the h1
            here and the client renders its own copy as a plain element, so there is exactly one. */}
        {ssr?.verified ? (
          <header style={{ marginTop: 14 }}>
            <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 28, fontWeight: 600, color: C.ink, margin: '0 0 4px' }}>
              {/* ⚠️ THE SHARED HELPER, NOT AN INLINE REGEX. This shipped with a hand-written copy
                  whose backslashes had been eaten in transit, so it matched nothing and the live h1
                  read "Representative Hon. Ed Case" — caught in a real browser against production.
                  The prose, the title tag and this heading now all strip the honorific the same
                  way, because they call the same function. */}
              {ssr.title ? `${ssr.title} ${withoutHonorific(ssr.name)}` : ssr.name}
            </h1>
            <div style={{ fontSize: 13, color: C.muted, fontWeight: 300 }}>
              {[ssr.party, ssr.state ? `${ssr.state}${ssr.district ? `-${ssr.district}` : ''}` : null, ssr.chamberBody]
                .filter(Boolean).join(' · ')}
            </div>
          </header>
        ) : null}

        {/* ⚠️ OUTSIDE THE loading BRANCH, DELIBERATELY. Content rendered inside it is replaced the
            moment the fetch resolves, so it is content only a crawler that does not run JavaScript
            would ever see — and Googlebot does run JavaScript. */}
        <MemberResearch ssr={ssr} />

        {error ? (
          <div style={{ marginTop: 16, background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '40px 16px', textAlign: 'center', color: C.red, fontSize: 13 }}>Failed to load: {error}</div>
        ) : loading ? (
          <div style={{ marginTop: 12 }}>
            <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: 20, display: 'flex', gap: 16, alignItems: 'center' }}>
              <div style={{ width: 72, height: 72, borderRadius: '50%', background: C.surface, flexShrink: 0 }} />
              <div style={{ flex: 1 }}><Skel w="40%" h={18} mb={10} /><Skel w="55%" h={12} mb={0} /></div>
            </div>
            <div style={{ marginTop: 16, background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 16 }}>
              {Array(8).fill(0).map((_, i) => <Skel key={i} h={16} mb={10} />)}
            </div>
          </div>
        ) : !member ? (
          <div style={{ marginTop: 16, background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '40px 16px', textAlign: 'center', color: C.muted, fontSize: 13 }}>No trades found for this member.</div>
        ) : (
          <>
            {/* HEADER CARD */}
            <div style={{ marginTop: 12, background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: 20 }}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <Avatar photoUrl={member.photoUrl} name={member.name} ps={ps} size={72} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  {/* An h1 only when the server did not already provide one, so the document
                      never carries two. */}
                  {ssr?.verified
                    ? <div style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 28, fontWeight: 600, color: C.ink, margin: '0 0 6px' }}>{member.name || 'Unknown'}</div>
                    : <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 28, fontWeight: 600, color: C.ink, margin: '0 0 6px' }}>{member.name || 'Unknown'}</h1>}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Chip bg={ps.bg} fg={ps.fg}>{member.party || 'Unknown party'}</Chip>
                    {member.state && <Chip bg={C.surface} fg={C.muted}>{member.state}</Chip>}
                    <Chip bg={C.surface} fg={C.muted}>{chamberLabel(member.chamber)}</Chip>
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', marginTop: 18, paddingTop: 16, borderTop: `1px solid ${C.surface}` }}>
                <Stat label="TRADES" value={member.tradeCount} />
                <Stat label="VOLUME" value={fmtMoney(member.totalVolume)} />
                <Stat label="LAST TRADED" value={fmtDate(member.lastTraded)} />
                <Stat label="AVG FILING LAG" value={member.avgFilingLag != null ? `${member.avgFilingLag}d` : '—'} />
                <Stat label="DISTINCT TICKERS" value={member.distinctTickers} />
              </div>
            </div>

            {/* TRADE HISTORY TABLE */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '18px 0 10px' }}>
              {[['all', 'All'], ['buy', 'Buys'], ['sell', 'Sells']].map(([s, lbl]) => (
                <button key={s} onClick={() => setFlt((f) => ({ ...f, side: s }))} style={{ ...FBTN, border: `1px solid ${C.border}`, background: flt.side === s ? C.selBg : C.white, color: flt.side === s ? C.selFg : C.muted }}>{lbl}</button>
              ))}
              <button onClick={() => setFlt((f) => ({ ...f, opt: !f.opt }))} style={{ ...FBTN, border: `1px solid ${C.border}`, background: flt.opt ? C.selBg : C.white, color: flt.opt ? C.selFg : C.muted }}>Options</button>
              <select value={flt.min} onChange={(e) => setFlt((f) => ({ ...f, min: Number(e.target.value) }))} style={{ ...FBTN, border: `1px solid ${C.border}`, background: C.white, color: C.muted }}>
                <option value={0}>Any size</option>
                <option value={50000}>&gt; $50k</option>
                <option value={100000}>&gt; $100k</option>
                <option value={500000}>&gt; $500k</option>
                <option value={1000000}>&gt; $1M</option>
              </select>
              <input value={flt.q} onChange={(e) => setFlt((f) => ({ ...f, q: e.target.value }))} placeholder="Filter ticker…" style={{ ...FBTN, border: `1px solid ${C.border}`, background: C.white, color: C.text, minWidth: 120 }} />
              <span style={{ fontSize: 12, color: C.dim, fontFamily: "'DM Sans',sans-serif", marginLeft: 'auto' }}>{tradesLoading ? 'Loading.' : `${matching.toLocaleString('en-US')} matching ${matching === 1 ? 'trade' : 'trades'}`}</span>
            </div>
            <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 920 }}>
                  <thead>
                    <tr style={{ background: C.surface, borderBottom: `1px solid ${C.border}` }}>
                      {COLS.map(([h, al]) => (
                        <th key={h} style={{ padding: '10px 14px', textAlign: al, fontFamily: "'DM Sans',sans-serif", fontSize: 9, color: C.dim, letterSpacing: '0.8px', fontWeight: 400, whiteSpace: 'nowrap' }}>{h.toUpperCase()}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tradesLoading && shown.length === 0 ? (
                      <tr><td colSpan={COLS.length} style={{ padding: '40px 16px', textAlign: 'center', color: C.muted, fontSize: 13 }}>Loading.</td></tr>
                    ) : shown.length === 0 ? (
                      <tr><td colSpan={COLS.length} style={{ padding: '40px 16px', textAlign: 'center', color: C.muted, fontSize: 13 }}>No trades match these filters.</td></tr>
                    ) : shown.map((t, i) => {
                      const as = actionStyle(t.action);
                      const late = t.filingLagDays != null && t.filingLagDays > 45;
                      const owner = t.owner && t.owner !== 'Self' ? t.owner : 'Self';
                      const isSp = /spouse|joint|dependent/i.test(t.owner || '');
                      return (
                        <tr key={t.id || i} className={t.ticker ? 'hov' : undefined} onClick={t.ticker ? () => goTicker(t.ticker) : undefined} style={{ borderBottom: i < shown.length - 1 ? `1px solid ${C.surface}` : 'none', borderLeft: `3px solid ${as.fg}` }}>
                          <td className="cp-tkr" style={{ padding: '12px 14px', fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 700, color: t.ticker ? C.green : C.dim, whiteSpace: 'nowrap' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {t.ticker
                                ? <TickerLink symbol={t.ticker} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><TickerLogo symbol={t.ticker} size={18} />{t.ticker}</TickerLink>
                                : '—'}
                              {t.optionType && <span style={{ fontSize: 8, fontWeight: 700, padding: '1px 5px', borderRadius: 3, letterSpacing: '0.3px', background: t.optionType === 'Put' ? C.redLight : t.optionType === 'Call' ? C.greenLight : C.surface, color: t.optionType === 'Put' ? C.red : t.optionType === 'Call' ? C.green : C.muted }}>{t.optionType.toUpperCase()}</span>}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px', fontSize: 13, color: C.text, maxWidth: 280 }}>
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.assetName || t.assetDescription || '—'}</div>
                            {(() => {
                              const detail = t.optionType
                                ? [t.contracts && `${Number(t.contracts).toLocaleString()} contracts`, t.strike && `$${t.strike} strike`, t.expiration && `exp ${t.expiration}`]
                                : [t.shares
                                    ? `${Number(t.shares).toLocaleString()} shares`
                                    : t.estShares ? `~${Number(t.estShares).toLocaleString()} shares est.` : null];
                              const line = detail.filter(Boolean).join(' · ');
                              return line ? <div style={{ fontSize: 10, color: C.muted, fontWeight: 300, marginTop: 2, whiteSpace: 'nowrap' }}>{line}</div> : null;
                            })()}
                          </td>
                          <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                            <span style={{ fontSize: 10, fontWeight: 600, fontFamily: "'DM Sans',sans-serif", padding: '2px 7px', borderRadius: 3, background: isSp ? C.surface : 'transparent', color: isSp ? C.ink : C.dim }}>{owner}</span>
                          </td>
                          <td style={{ padding: '12px 14px', fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.muted, whiteSpace: 'nowrap' }}>{fmtDate(t.transactionDate)}</td>
                          <td style={{ padding: '12px 14px', fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.muted, whiteSpace: 'nowrap' }}>{fmtDate(t.disclosureDate)}</td>
                          <td style={{ padding: '12px 14px', textAlign: 'right', fontFamily: "'DM Sans',sans-serif", fontSize: 12, color: late ? C.red : C.muted, whiteSpace: 'nowrap' }}>{t.filingLagDays != null ? `${t.filingLagDays}d` : '—'}</td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 4, fontFamily: "'DM Sans',sans-serif", fontWeight: 600, background: as.bg, color: as.fg }}>{t.action}</span>
                          </td>
                          <td className="cp-num" style={{ padding: '12px 14px', textAlign: 'right', fontFamily: "'DM Sans',sans-serif", fontSize: 12, color: C.text, whiteSpace: 'nowrap' }}>{t.amountRange || '—'}</td>
                          <td className="cp-num" style={{ padding: '12px 14px', textAlign: 'right', fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 700, color: returnColor(t.returnPct), whiteSpace: 'nowrap' }}><ReturnCell trade={t} /></td>
                          <td style={{ padding: '12px 14px', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                            {t.link ? <a href={t.link} target="_blank" rel="noopener noreferrer" title="View original filing" style={{ fontSize: 13, color: C.green, textDecoration: 'none' }}>↗</a> : <span style={{ color: C.dim }}>—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {pages > 1 && !lockedTrades && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '9px 14px', borderTop: `1px solid ${C.border}`, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11.5, color: C.muted }}>Page {page + 1} of {pages.toLocaleString('en-US')}</span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button type="button" disabled={page === 0} onClick={() => setPage((v) => Math.max(0, v - 1))}
                      style={{ ...FBTN, border: `1px solid ${C.border}`, background: C.white, color: C.muted, opacity: page === 0 ? 0.4 : 1 }}>Previous</button>
                    <button type="button" disabled={page + 1 >= pages} onClick={() => setPage((v) => v + 1)}
                      style={{ ...FBTN, border: `1px solid ${C.border}`, background: C.white, color: C.muted, opacity: page + 1 >= pages ? 0.4 : 1 }}>Next</button>
                  </span>
                </div>
              )}
              {lockedTrades > 0 && (
                <div style={{ padding: '14px', borderTop: `1px solid ${C.border}`, background: C.surface, textAlign: 'center', fontSize: 12.5, color: C.text }}>
                  {lockedTrades.toLocaleString('en-US')} more trades. Sign in to see the full record.
                </div>
              )}
            </div>

            <div style={{ marginTop: 16, fontSize: 11, color: C.dim, fontFamily: "'DM Sans',sans-serif", lineHeight: 1.6 }}>
              <strong style={{ color: C.muted }}>Return Since</strong> = change from the trade date&apos;s closing price to the latest price. &quot;—&quot; means price unavailable (not yet enriched, or a delisted/unlisted ticker). It is never a substitute for a real 0%. Filing lag turns red when &gt; 45 days (STOCK Act deadline). Not financial advice.
            </div>
          </>
        )}
      </div>

      <Footer />
    </div>
  );
}
