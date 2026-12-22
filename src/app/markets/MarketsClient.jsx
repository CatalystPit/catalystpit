'use client';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { C, Dot, Skel, TopNav, Footer, BrandStyles, fetchKey, toArr, TickerLogo } from '../../lib/cp-shared';
import ErrorState from '../../components/ErrorState';
import TickerLink from '../../components/TickerLink';
import DateText from '../../lib/date-text.mjs';
import { breadthSummary, sortNullable } from '../../lib/research/research-workspace.mjs';
import { capShort } from '../../lib/heatmap/sector-summary.mjs';

// C4 — Markets = "names with catalysts today" from the pit_snapshot, now beside what the market
// actually did. NO LAST-SALE AND NO QUOTES, which is a compliance line and is unchanged — and
// which is NOT the same as "no returns". A percentage between two completed regular-session closes
// is neither a last sale nor a quote, and reading the old sentence as forbidding one left the room
// named Markets with no market in it: 305 crawlable words measured on production at 375364c8.
// This is still not a gainers tape; the tape is live, this is a closed session.
const fmtVal = (n) => {
  const v = Number(n);
  if (!v || isNaN(v)) return '—';
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toLocaleString('en-US')}`;
};
const insStyle = (t) => t === 'BUY' ? { fg: C.green, bg: C.greenLight } : t === 'SELL' ? { fg: C.red, bg: C.redLight } : { fg: C.dim, bg: C.surface };

function Card({ title, badge, children }) {
  return (
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ padding: '10px 16px', borderBottom: `1px solid ${C.border}`, background: C.surface, display: 'flex', alignItems: 'center', gap: 7 }}>
        {/* ⚠️ A HEADING, NOT A STYLED SPAN. Every panel title on this page was a <span>, so a page
            with five distinct research sections offered a crawler exactly one heading — the h1 —
            and no structure under it. `margin: 0` because an h2 brings its own and the strip is a
            fixed-height flex row; the rendered pixels are unchanged. */}
        <Dot /><h2 style={{ fontSize: 13, fontWeight: 600, color: C.ink, margin: 0 }}>{title}</h2>
        {badge && <span style={{ marginLeft: 'auto', fontFamily: "'DM Sans',sans-serif", fontSize: 9, color: C.dim, letterSpacing: '0.8px' }}>{badge}</span>}
      </div>
      {children}
    </div>
  );
}

// Two formatters, one component. DateText puts the unambiguous ISO day in the dateTime attribute
// whichever of these renders the visible text, so a dense cell can read "Dec 1" without the page
// losing the year — the defect /dividends served 454 dates with.
const fmtDay = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`)
  .toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const fmtLong = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`)
  .toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });

// ── THE CRAWLABLE RESEARCH HALF ────────────────────────────────────────────
//
// ⚠️ MEASURED ON PRODUCTION AS GOOGLEBOT AT 375364c8: 305 words, 8 ticker links, 0 <time>, 0
// tables, 0 <h2>. Four panels of real disclosure evidence and not one number about how the market
// did, on the one URL in the product whose name is Markets.
//
// Two sections answer that, and they are deliberately DIFFERENT QUESTIONS from /heatmap's rather
// than a second rendering of the same one. /heatmap owns the sector board and has a ten-column
// breakdown of it; duplicating that here would put two of our own URLs in front of one query.
//
//   1. HOW THE MARKET CLOSED — breadth and sector movement, compressed to four columns, with each
//      sector name linking to the board that owns the deep version.
//   2. CATALYST NAMES AND HOW THEY MOVED — the join only this page can make, because it is the
//      only page holding both the snapshot and the board. See lib/markets/catalyst-moves.mjs for
//      the five claims it refuses to make.

/** A signed percentage, or an em dash. Never 0.00% for an absent measurement. */
function Pct({ v, bold = false }) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) {
    return <span style={{ color: C.dim }}>&mdash;</span>;
  }
  const n = Number(v);
  const col = n > 0 ? C.green : n < 0 ? C.red : C.muted;
  return (
    <span style={{ color: col, fontWeight: bold ? 700 : 600, fontVariantNumeric: 'tabular-nums' }}>
      {n > 0 ? '+' : ''}{n.toFixed(2)}%
    </span>
  );
}

const TH = ({ children, align = 'left', wide = false }) => (
  <th scope="col" className={wide ? 'cp-mk-wide' : undefined} style={{
    textAlign: align, padding: '7px 10px', fontSize: 10, letterSpacing: '0.6px',
    color: C.dim, fontWeight: 600, whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border}`,
  }}>{children}</th>
);
const TD = ({ children, align = 'left', wide = false, style = {} }) => (
  <td className={wide ? 'cp-mk-wide' : undefined} style={{
    textAlign: align, padding: '7px 10px', fontSize: 12, color: C.text,
    borderBottom: `1px solid ${C.surface}`, ...style,
  }}>{children}</td>
);

/**
 * Completed-session breadth and sector movement.
 *
 * ⚠️ THE FRESHNESS LABEL IS NOT DECORATIVE AND IT IS NOT A GUESS. This render is cached for five
 * minutes and has no session, so it cannot know whether the market is open or who is asking. It
 * states the one thing it can prove — the session it measured, by date — and claims nothing about
 * now. Same reasoning as /heatmap's hardcoded `freshness: 'eod'`.
 */
function SessionPerformance({ perf }) {
  const [sectorSort,setSectorSort]=useState('default');
  const [sectorQuery,setSectorQuery]=useState('');
  const m = perf?.market;
  if (!m || !m.measured) return null;
  const allSectors=(perf.sectors||[]).filter(s=>s.measured>0&&s.sector.toLowerCase().includes(sectorQuery.trim().toLowerCase()));
  const sectors=sectorSort==='default'?allSectors:sortNullable(allSectors,sectorSort,sectorSort==='sector'?'asc':'desc');
  const breadth=breadthSummary(m);
  const capTotal = m.marketCap || 0;

  return (
    <section aria-labelledby="cp-mkt-perf" style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ padding: '10px 16px', borderBottom: `1px solid ${C.border}`, background: C.surface, display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
        <Dot />
        <h2 id="cp-mkt-perf" style={{ fontSize: 13, fontWeight: 600, color: C.ink, margin: 0 }}>
          How the market closed
        </h2>
        <span style={{ marginLeft: 'auto', fontSize: 9, color: C.dim, letterSpacing: '0.8px', whiteSpace: 'nowrap' }}>
          COMPLETED SESSION ·{' '}
          <DateText value={perf.asOf} format={fmtDay} />
        </span>
      </div>

      {/* The sentence an AI answer engine quotes, built from the same numbers as the table below
          it — computed server-side in rooms-server.mjs so both copies are one string. */}
      {perf.narrative && (
        <p style={{ margin: 0, padding: '12px 16px', fontSize: 13, lineHeight: 1.6, color: C.text, borderBottom: `1px solid ${C.border}` }}>
          {perf.narrative}
        </p>
      )}

      {breadth&&<div style={{padding:'12px 16px',borderBottom:'1px solid '+C.border}}>
        <div style={{display:'flex',gap:12,flexWrap:'wrap',fontSize:12,color:C.muted}}>
          <strong style={{color:C.green}}>{breadth.advancing} advancing</strong><strong style={{color:C.red}}>{breadth.declining} declining</strong><span>{breadth.unchanged} unchanged</span>
          <span>{breadth.measured} of {m.count} measured</span>
        </div>
        <div role="img" aria-label={breadth.advancing+' advancing, '+breadth.declining+' declining, '+breadth.unchanged+' unchanged'} style={{display:'flex',height:10,borderRadius:5,overflow:'hidden',marginTop:8,background:C.surface}}>
          <div style={{width:breadth.advancePct+'%',background:C.green}}/><div style={{width:breadth.unchangedPct+'%',background:C.muted}}/><div style={{width:breadth.declinePct+'%',background:C.red}}/>
        </div>
      </div>}
      <div className="cp-market-controls" style={{display:'flex',gap:8,flexWrap:'wrap',padding:'12px 16px'}}>
        <input aria-label="Filter sectors" placeholder="Find sector" value={sectorQuery} onChange={e=>setSectorQuery(e.target.value)}/>
        <select aria-label="Sort sector returns" value={sectorSort} onChange={e=>setSectorSort(e.target.value)}><option value="default">Market cap order</option><option value="pctCapWeighted">Weighted return</option><option value="pctMedian">Median return</option><option value="advancing">Advancing count</option><option value="sector">Sector A–Z</option></select>
        <span style={{fontSize:11,color:C.muted,alignSelf:'center'}}>Scroll table for all columns</span>
      </div>
      <div className="cp-market-scroll" role="region" aria-label="Sector performance; scroll for all columns" tabIndex={0} style={{ overflowX: 'auto' }}>
        <table aria-describedby="cp-sector-methodology" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <caption style={{textAlign:"left",padding:"0 16px 8px",fontSize:11,color:C.muted}}>Returns and breadth by sector</caption>
          <thead>
            <tr>
              <TH>Sector</TH>
              <TH align="right">Securities</TH>
              <TH align="right" wide>Market cap</TH>
              <TH align="right" wide>Share</TH>
              <TH align="right">Weighted {perf.timeframe}</TH>
              <TH align="right" wide>Median {perf.timeframe}</TH>
              <TH align="right">Adv/Decl</TH>
              <TH wide>Largest by market cap</TH>
            </tr>
          </thead>
          <tbody>
            {sectors.map((s) => (
              <tr key={s.sector}>
                <TD style={{ fontWeight: 600, color: C.ink, whiteSpace: 'nowrap' }}>
                  {/* Each sector links to the board filtered nowhere in particular — the deep view
                      is one page, and pointing at it is internal linking rather than fifteen
                      near-identical URLs of our own invention. */}
                  <a href="/heatmap" style={{ color: 'inherit', textDecoration: 'none' }}>{s.sector}</a>
                </TD>
                <TD align="right" style={{ color: C.muted, fontVariantNumeric: 'tabular-nums' }}>{s.count.toLocaleString('en-US')}</TD>
                <TD align="right" wide style={{ color: C.muted, fontVariantNumeric: 'tabular-nums' }}>{capShort(s.marketCap) || <span style={{ color: C.dim }}>&mdash;</span>}</TD>
                <TD align="right" wide style={{ color: C.muted, fontVariantNumeric: 'tabular-nums' }}>
                  {capTotal > 0 && s.marketCap ? `${((s.marketCap / capTotal) * 100).toFixed(1)}%` : <span style={{ color: C.dim }}>&mdash;</span>}
                </TD>
                <TD align="right"><Pct v={s.pctCapWeighted} bold /></TD>
                <TD align="right" wide><Pct v={s.pctMedian} /></TD>
                <TD align="right" style={{ color: C.muted, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                  <span style={{ color: C.green }}>{s.advancing}</span>
                  {' / '}
                  <span style={{ color: C.red }}>{s.declining}</span>
                </TD>
                {/* ⚠️ "LARGEST BY MARKET CAP", AND THE COLUMN SAYS SO. The biggest company in a
                    sector is not that sector's best performer, and labelling it as one would be
                    the same defect /heatmap's table was built to avoid — on that board, zero of
                    eleven sectors had the same symbol in both roles. */}
                <TD wide>
                  {s.leader?.ticker ? (
                    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6, whiteSpace: 'nowrap' }}>
                      <TickerLink symbol={s.leader.ticker} className="cp-tkr" style={{ fontWeight: 700, color: C.green, textDecoration: 'none' }} />
                      <Pct v={s.leader.pct} />
                    </span>
                  ) : <span style={{ color: C.dim }}>&mdash;</span>}
                </TD>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ background: C.surface }}>
              <TD style={{ fontWeight: 700, color: C.ink }}>All sectors</TD>
              <TD align="right" style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{m.count.toLocaleString('en-US')}</TD>
              <TD align="right" wide style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{capShort(m.marketCap) || <span style={{ color: C.dim }}>&mdash;</span>}</TD>
              <TD align="right" wide style={{ color: C.muted }}>100%</TD>
              <TD align="right"><Pct v={m.pctCapWeighted} bold /></TD>
              <TD align="right" wide><Pct v={m.pctMedian} /></TD>
              <TD align="right" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                <span style={{ color: C.green }}>{m.advancing}</span>
                {' / '}
                <span style={{ color: C.red }}>{m.declining}</span>
              </TD>
              <TD wide />
            </tr>
          </tfoot>
        </table>
      </div>
      <div id="cp-sector-methodology" style={{textAlign: "left", padding: "8px 16px 12px", fontSize: 11, color: C.dim, fontWeight: 300, lineHeight: 1.5}}>
            {/* ⚠️ THE METHODOLOGY IS VISIBLE, because a weighted return and a median return
                disagreeing is the interesting case and a reader cannot judge it without knowing
                which is which. Returns are between two completed regular-session closes from our
                own licensed daily bars; nothing here is a last sale or a quote. */}
            Capitalization-weighted and median returns across the {m.count.toLocaleString('en-US')} largest
            US-listed securities, grouped by sector, measured between the two completed session closes
            {perf.baselineDate ? <> ending <DateText value={perf.asOf} format={fmtDay} /> (baseline <DateText value={perf.baselineDate} format={fmtDay} />)</> : null}.
            {' '}The weighted figure matches how the market itself moved; the median shows what a typical
            constituent did. Where the two disagree, a few large names are carrying the sector.
            {' '}<a href="/heatmap" style={{ color: C.green }}>The full sector board</a> carries every
            constituent and the per-sector leaders.
      </div>
    </section>
  );
}

// ⚠️ `catalyst` WAS LABELLED "FILING" AND THE PRERENDERED PAGE PROVED IT WRONG IN ITS FIRST ROW:
// Procter & Gamble came up as FILING · LATEST CONGRESS TRADE. The catalyst class is not a source —
// it means "this was one of the four cards featured on today's board" — and the specific source is
// already in the row's own label. So the badge says what the class actually is, and the label says
// which disclosure it was.
const KIND_LABEL = {
  catalyst: 'FEATURED',
  insider: 'FORM 4',
  congress: 'STOCK ACT',
  headline: 'NEWS',
};

/**
 * The join: a catalyst, and what the stock did.
 *
 * ⚠️ READ lib/markets/catalyst-moves.mjs BEFORE CHANGING ANY LABEL HERE. The five rules it
 * documents are only half-enforced by the data shape; the other half is this markup. In
 * particular: the return column is headed with the session it measures, the evidence column
 * carries its own date, and neither claims the first caused the second.
 */
function CatalystMoves({ moves, perf }) {
  const [kind,setKind]=useState('all');
  const [query,setQuery]=useState('');
  if (!moves?.rows?.length) return null;
  const visible=moves.rows.filter(r=>(kind==='all'||r.kind===kind)&&[r.ticker,r.company,r.what,r.sector].some(v=>String(v||'').toLowerCase().includes(query.trim().toLowerCase())));
  return (
    <section aria-labelledby="cp-mkt-moves" style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ padding: '10px 16px', borderBottom: `1px solid ${C.border}`, background: C.surface, display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
        <Dot />
        <h2 id="cp-mkt-moves" style={{ fontSize: 13, fontWeight: 600, color: C.ink, margin: 0 }}>
          Catalyst names and how they moved
        </h2>
        <span style={{ marginLeft: 'auto', fontSize: 9, color: C.dim, letterSpacing: '0.8px' }}>
          DISCLOSURE × COMPLETED SESSION
        </span>
      </div>

      {moves.narrative && (
        <p style={{ margin: 0, padding: '12px 16px', fontSize: 13, lineHeight: 1.6, color: C.text, borderBottom: `1px solid ${C.border}` }}>
          {moves.narrative}
        </p>
      )}

      <div className="cp-market-controls" style={{display:'flex',gap:8,flexWrap:'wrap',padding:'12px 16px'}}>
        <input aria-label="Find catalyst" placeholder="Ticker, company or event" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label="Catalyst type" value={kind} onChange={e=>setKind(e.target.value)}><option value="all">All evidence</option>{Object.entries(KIND_LABEL).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
        <span style={{fontSize:11,color:C.muted,alignSelf:'center'}}>{visible.length} matches · scroll for all columns</span>
      </div>
      <div className="cp-market-scroll" role="region" aria-label="Catalyst moves; scroll for all columns" tabIndex={0} style={{ overflowX: 'auto' }}>
        <table aria-describedby="cp-catalyst-methodology" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <caption style={{textAlign:"left",padding:"0 16px 8px",fontSize:11,color:C.muted}}>Disclosures and completed-session returns</caption>
          <thead>
            <tr>
              <TH>Ticker</TH>
              <TH wide>Company</TH>
              <TH wide>Sector</TH>
              <TH>Evidence</TH>
              <TH wide>Who</TH>
              <TH align="right">Disclosed</TH>
              <TH align="right">{perf?.timeframe || '1D'} return</TH>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.ticker}>
                <TD style={{ whiteSpace: 'nowrap' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <TickerLogo symbol={r.ticker} size={16} />
                    <TickerLink symbol={r.ticker} className="cp-tkr" style={{ fontWeight: 700, color: C.green, textDecoration: 'none' }} />
                  </span>
                </TD>
                <TD wide style={{ color: C.muted }}>{r.company || <span style={{ color: C.dim }}>Name unavailable</span>}</TD>
                <TD wide style={{ color: C.muted, whiteSpace: 'nowrap' }}>{r.sector || <span style={{ color: C.dim }}>Unclassified</span>}</TD>
                <TD style={{ whiteSpace: 'nowrap' }}>
                  <span style={{ fontSize: 9, padding: '2px 6px', borderRadius: 3, fontWeight: 600, letterSpacing: '0.5px', background: C.surface, color: C.muted, marginRight: 6 }}>
                    {KIND_LABEL[r.kind] || 'EVIDENCE'}
                  </span>
                  {r.what} <a href={'/news?ticker='+encodeURIComponent(r.ticker)} style={{fontSize:11,color:C.green}}>News</a>
                  {r.detail ? <span style={{ color: C.muted }}>{' '}· {r.detail}</span> : null}
                  {/* ⚠️ A COUNT OF SOURCES, NEVER A SCORE DERIVED FROM THEM. Two independent
                      disclosures naming the same company is a fact; turning it into a number out
                      of ten would be an invented signal. */}
                  {r.sources > 1 ? (
                    <span title="named by more than one kind of disclosure today" style={{ color: C.green, fontWeight: 600 }}>
                      {' '}· {r.sources} sources
                    </span>
                  ) : null}
                </TD>
                <TD wide style={{ color: C.muted }}>{r.who || <span style={{ color: C.dim }}>&mdash;</span>}</TD>
                <TD align="right" style={{ color: C.muted, whiteSpace: 'nowrap' }}>
                  <DateText value={r.date} format={fmtDay} />
                </TD>
                <TD align="right" style={{ whiteSpace: 'nowrap' }}>
                  {/* ⚠️ RULE 1, AND THE CELL MUST SAY WHICH KIND OF MISSING IT IS. This read "not
                      measured" for both cases and its tooltip claimed the company was outside the
                      universe — printed, in the prerendered output, on rows that also displayed a
                      company name and a sector read off the board. A blank with the wrong reason
                      beside it is worse than a blank. */}
                  {r.pct !== null ? <Pct v={r.pct} bold /> : r.onBoard
                    ? <span title="in the measured universe; this session produced no eligible baseline close, so no return is published" style={{ color: C.dim, fontSize: 11 }}>no baseline</span>
                    : <span title="outside the top-500 universe these returns are measured against" style={{ color: C.dim, fontSize: 11 }}>not in universe</span>}
                </TD>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div id="cp-catalyst-methodology" style={{textAlign: "left", padding: "8px 16px 12px", fontSize: 11, color: C.dim, fontWeight: 300, lineHeight: 1.5}}>
            Each row is one company on today&apos;s catalyst board beside its completed-session return.
            Congressional rows are dated by DISCLOSURE, not by the trade — a member&apos;s transaction is
            not public, and not actionable, until it is filed, often 30 to 45 days later. Form 4 rows
            are dated by filing. A company outside the measured top-500 universe reads
            &ldquo;not in universe&rdquo;; one inside it whose session produced no eligible baseline
            close reads &ldquo;no baseline&rdquo;. Neither is shown as a zero, and the two are not
            the same fact.
      </div>
    </section>
  );
}

// ⚠️ initialSnap IS THE SERVER'S RENDER OF THIS PAGE, NOT A HINT. app/markets/page.jsx reads the
// same pit_snapshot this component fetches, so the catalyst cards, the insider buys, the Congress
// trades and the headlines are in the HTML before any JavaScript runs. Measured on production
// beforehand: 113 words and not one link to any company it names.
//
// ⚠️ AND THERE IS STILL NO *PRICE* QUESTION HERE, THOUGH THERE IS NOW A FRESHNESS ONE. This room
// carries no last-sale by design (see the note at the top of this file), so there was no
// EOD-versus-delayed decision to make for the four snapshot arrays. The two sections above DO
// carry returns, and they resolve the same question the same way every other room does: the
// completed session, for everybody, stated by date and never claiming to be now.
// ⚠️ initialPerf AND initialMoves ARE SERVER-ONLY AND DELIBERATELY HAVE NO CLIENT REFRESH. The
// snapshot below refreshes on an interval because filings land through the session; a completed
// session's returns do not change until the next one closes, so re-fetching them would be a round
// trip to replace a number with itself. They are not entitlement-sensitive either — a return
// between two completed closes is the same figure for every reader, which is what allows them into
// shared cached HTML at all (see readMarketPerformanceRoom).
export default function MarketsClient({ initialSnap = null, initialPerf = null, initialMoves = null }) {
  const router = useRouter();
  const [snap, setSnap] = useState(initialSnap);
  // ⚠️ NOT `useState(true)` WHEN THE SERVER ALREADY ANSWERED — four populated cards replaced by
  // skeletons for the length of one fetch is a visible regression paid for an invisible gain.
  const [loading, setLoading] = useState(!initialSnap);
  // fetchKey returns null on EVERY failure path — network, non-2xx, malformed body. The snapshot is
  // always an object when the API is healthy, so a null here is a load failure and not an empty day.
  // A snapshot that loads but happens to carry no catalysts still renders the existing empty state.
  const [failed, setFailed] = useState(false);
  const go = (s) => { if (s && s !== '?') router.push(`/ticker/${encodeURIComponent(s)}`); };

  const load = useCallback(async () => {
    setLoading(true);
    const s = await fetchKey('pit_snapshot');
    const ok = s && typeof s === 'object';
    setSnap(ok ? s : null);
    setFailed(!ok);
    setLoading(false);
  }, []);

  // ⚠️ THE MOUNT FETCH IS SKIPPED ENTIRELY WHEN THE SERVER ALREADY ANSWERED, because there is
  // nothing for it to add. Unlike the other rooms, this payload does not vary by entitlement and
  // carries no prices to refresh — the server read the identical cron blob the browser would have
  // asked for. Re-requesting it on mount would cost every reader a round trip to replace the data
  // with itself, and `setFailed` on a transient network blip would then blank a page that was
  // already correct. The interval refresh and the manual reload are untouched.
  useEffect(() => {
    if (initialSnap) return;
    let alive = true;
    (async () => {
      const s = await fetchKey('pit_snapshot');
      const ok = s && typeof s === 'object';
      if (alive) { setSnap(ok ? s : null); setFailed(!ok); setLoading(false); }
    })();
    return () => { alive = false; };
  }, [initialSnap]);

  const catalysts = toArr(snap?.catalysts);
  const insiders = toArr(snap?.insiders).filter(i => i.action === 'BUY');
  const congress = toArr(snap?.congress);
  const stories = toArr(snap?.stories);

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      {/* ⚠️ HIDDEN BY CSS, NOT OMITTED FROM THE MARKUP, AND THE DISTINCTION IS THE WHOLE REASON
          THIS IS A MEDIA QUERY RATHER THAN A CONDITIONAL RENDER. Dropping the columns on a narrow
          viewport would mean a phone-rendered crawl receives less research than a desktop one;
          every cell stays in the served HTML and a 390px screen shows the five that fit. The tables
          also scroll horizontally inside their own container rather than forcing the page sideways.
          Same breakpoint and same reasoning as .cp-hm-wide on /heatmap. */}
      <style>{'.cp-market-scroll table{min-width:820px}.cp-market-scroll th:first-child,.cp-market-scroll td:first-child{position:sticky;left:0;background:'+C.white+';z-index:1}.cp-market-controls input,.cp-market-controls select{min-height:38px;max-width:100%;box-sizing:border-box;border:1px solid '+C.border+';border-radius:6px;padding:8px;background:'+C.white+';color:'+C.ink+'}@media(max-width:600px){.cp-market-controls input,.cp-market-controls select{min-height:44px;flex:1 1 130px}}'}</style>
      <TopNav active="Markets" />

      <div style={{ background: C.white, borderBottom: `1px solid ${C.border}`, padding: '20px 24px' }}>
        <div style={{ maxWidth: 1380, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Dot /><span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 10, color: C.muted, letterSpacing: '1px' }}>CATALYSTS · FILINGS · CONGRESS</span>
          </div>
          <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 32, fontWeight: 600, color: C.ink, margin: '0 0 4px', letterSpacing: '-0.5px' }}>Markets</h1>
          <p style={{ fontSize: 13, color: C.muted, margin: 0, fontWeight: 300 }}>What&apos;s moving by catalyst today: the names with fresh filings, Congress trades, and headlines.</p>
        </div>
      </div>

      <div style={{ maxWidth: 1380, margin: '16px auto', padding: '0 24px 40px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* The snapshot did not load. Shown INSTEAD of the cards, because every card on this page
            reads from that one object — rendering four empty cards would claim there were no
            catalysts today, which is a different statement. */}
        {failed && !loading ? (
          <ErrorState
            title="Couldn't load the catalyst board"
            message="The market snapshot didn't come back. This is a loading problem, not an empty market."
            onRetry={load}
          />
        ) : (
        <>
        {/* ⚠️ ABOVE THE CATALYST BOARD, AND THAT ORDER IS THE POINT. A reader arriving from "stock
            market today" is asking how the market did; a reader arriving from "insider buying" is
            asking what filed. The second question's answer was already here and the first one's was
            not, so the performance summary leads and the catalyst board — this page's identity —
            follows immediately under it. Both sections render from the server or not at all; each
            returns null rather than an empty frame when its read failed. */}
        <SessionPerformance perf={initialPerf} />
        <CatalystMoves moves={initialMoves} perf={initialPerf} />

        {/* CATALYSTS */}
        <Card title="TODAY'S CATALYSTS" badge="FROM FILINGS">
          <div style={{ padding: 14 }}>
            {loading ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                {Array(4).fill(0).map((_, i) => <div key={i} style={{ background: C.surface, borderRadius: 7, padding: 14, border: `1px solid ${C.border}` }}><Skel w="60%" h={10} mb={8} /><Skel h={18} mb={6} /><Skel w="70%" h={11} mb={0} /></div>)}
              </div>
            ) : catalysts.length === 0 ? (
              <div style={{ padding: '20px 8px', textAlign: 'center', fontSize: 12, color: C.muted, fontWeight: 300 }}>No catalysts to show yet. Filings land here through the session.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                {catalysts.map((c, i) => (
                  <div key={i} className="hov" onClick={() => go(c.sym)} style={{ background: C.surface, borderRadius: 7, padding: 14, border: `1px solid ${C.border}`, borderLeft: `3px solid ${insStyle(c.kind).fg}`, cursor: 'pointer' }}>
                    <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 9, color: C.dim, letterSpacing: '0.8px', marginBottom: 7 }}>{c.label}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 5 }}>
                      <TickerLogo symbol={c.sym} size={20} />
                      {/* ⚠️ A ROUTER PUSH IS NOT A LINK. The row's onClick navigates for a reader
                          and is invisible to a crawler, which is why this room had 113 words and
                          zero outbound links to the companies it names. TickerLink resolves the
                          symbol rather than concatenating it and claims its own click, so the row
                          handler does not fire twice for one destination. */}
                      <TickerLink symbol={c.sym} className="cp-tkr" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 15, fontWeight: 700, color: C.green }} />
                      <span style={{ fontSize: 9, padding: '2px 7px', borderRadius: 3, fontFamily: "'DM Sans',sans-serif", fontWeight: 600, background: insStyle(c.kind).bg, color: insStyle(c.kind).fg }}>{c.value}</span>
                    </div>
                    {/* ⚠️ THE DATE WAS A BARE STRING INTERPOLATION, which is readable prose and
                        unreadable to anything quoting the page later — and these cards are the most
                        quotable thing on it. DateText carries the ISO day in the attribute and
                        renders nothing at all when the snapshot has no date, rather than an orphan
                        separator. */}
                    <div style={{ fontSize: 12, color: C.muted, fontWeight: 300 }}>
                      {c.line}
                      {c.date ? <> {'·'} <DateText value={c.date} format={fmtDay} empty="" /></> : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <div className="cp-body-grid" style={{ gap: 16 }}>
          {/* INSIDER BUYS */}
          <Card title="OPEN-MARKET INSIDER BUYS" badge="FORM 4 · SEC">
            {loading ? Array(5).fill(0).map((_, i) => <div key={i} style={{ padding: '11px 16px', borderBottom: `1px solid ${C.surface}` }}><Skel h={14} mb={0} /></div>)
              : insiders.length === 0 ? <div style={{ padding: '20px 16px', textAlign: 'center', fontSize: 12, color: C.muted }}>No open-market buys in the latest snapshot.</div>
              : insiders.map((i2, i) => (
                <div key={i} className="hov" onClick={() => go(i2.ticker)} style={{ padding: '11px 16px', borderBottom: `1px solid ${C.surface}`, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  {/* ⚠️ THE ROLE AND THE FILING DATE WERE BOTH IN THE PAYLOAD AND BOTH DISCARDED.
                      buildInsiders selects `title` and `filingDate`; this panel rendered the name
                      and the dollar amount and dropped the two fields that decide whether the row
                      means anything. "A director bought $120k" and "the CEO bought $120k" are
                      different research, and an undated Form 4 is not research at all. */}
                  <div style={{ minWidth: 0 }}>
                    <div>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><TickerLogo symbol={i2.ticker} size={16} /><TickerLink symbol={i2.ticker} className="cp-tkr" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 700, color: C.green }} /></span>
                      <span style={{ fontSize: 12, color: C.muted, fontWeight: 300, marginLeft: 8 }}>{i2.executive || 'Insider'}</span>
                    </div>
                    {(i2.title || i2.filingDate) && (
                      <div style={{ fontSize: 11, color: C.dim, fontWeight: 300, marginTop: 2 }}>
                        {i2.title || null}
                        {i2.title && i2.filingDate ? ' · ' : null}
                        {i2.filingDate ? <>filed <DateText value={i2.filingDate} format={fmtDay} empty="" /></> : null}
                      </div>
                    )}
                  </div>
                  <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 700, color: C.green, whiteSpace: 'nowrap' }}>{fmtVal(i2.totalValue)}</span>
                </div>
              ))}
          </Card>

          {/* CONGRESS */}
          <Card title="CONGRESS TRADES" badge="STOCK ACT">
            {loading ? Array(3).fill(0).map((_, i) => <div key={i} style={{ padding: '11px 16px', borderBottom: `1px solid ${C.surface}` }}><Skel h={14} mb={0} /></div>)
              : congress.length === 0 ? <div style={{ padding: '20px 16px', textAlign: 'center', fontSize: 12, color: C.muted }}>No Congress trades in the latest snapshot.</div>
              : congress.map((p, i) => (
                <div key={i} className="hov" onClick={() => go(p.ticker)} style={{ padding: '11px 16px', borderBottom: `1px solid ${C.surface}`, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><TickerLogo symbol={p.ticker} size={16} />{p.ticker
                      ? <TickerLink symbol={p.ticker} className="cp-tkr" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 700, color: C.green }} />
                      : <span className="cp-tkr" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 700, color: C.green }}>—</span>}</span>
                    <span style={{ fontSize: 12, color: C.muted, fontWeight: 300, marginLeft: 8 }}>{p.representative}</span>
                    {/* ⚠️ THE AMOUNT AND BOTH DATES WERE IN THE PAYLOAD AND NONE OF THE THREE WAS
                        RENDERED. buildCongress selects amountRange, transactionDate AND
                        disclosureDate; this panel showed a ticker, a name and a BUY/SELL badge — a
                        STOCK Act row with no size and no date, which is the shape of a row a reader
                        cannot check.
                        ⚠️ AND THE TWO DATES ARE LABELLED SEPARATELY, because they are different
                        facts and conflating them is a standing prohibition here. The trade happens,
                        and then it is disclosed — often 30 to 45 days later. "traded" and
                        "disclosed" each carry their own <time>, so a machine reading this row cannot
                        collapse them either. */}
                    {(p.amountRange || p.transactionDate || p.disclosureDate) && (
                      <div style={{ fontSize: 11, color: C.dim, fontWeight: 300, marginTop: 2 }}>
                        {p.amountRange || null}
                        {p.amountRange && (p.transactionDate || p.disclosureDate) ? ' · ' : null}
                        {p.transactionDate ? <>traded <DateText value={p.transactionDate} format={fmtDay} empty="" /></> : null}
                        {p.transactionDate && p.disclosureDate ? ' · ' : null}
                        {p.disclosureDate ? <>disclosed <DateText value={p.disclosureDate} format={fmtDay} empty="" /></> : null}
                      </div>
                    )}
                  </div>
                  <span style={{ fontSize: 10, padding: '3px 9px', borderRadius: 3, fontFamily: "'DM Sans',sans-serif", fontWeight: 600, background: insStyle(p.action).bg, color: insStyle(p.action).fg, whiteSpace: 'nowrap' }}>{p.action}</span>
                </div>
              ))}
          </Card>
        </div>

        {/* HEADLINES */}
        {stories.length > 0 && (
          <Card title="HEADLINES">
            {stories.slice(0, 8).map((s, i) => (
              <a key={i} href={s.url || (s.ticker ? `/ticker/${s.ticker}` : '#')} target={s.url && s.url.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer"
                className="hov" style={{ display: 'block', padding: '11px 16px', borderBottom: `1px solid ${C.surface}`, textDecoration: 'none', color: 'inherit' }}>
                <div style={{ fontSize: 13, color: C.ink, fontWeight: 500 }}>{s.title || s.headline}</div>
                {/* The publication date was in the payload and dropped. A headline with no date is
                    the one piece of content on this page where staleness is invisible to a reader. */}
                <div style={{ fontSize: 11, color: C.dim, marginTop: 2 }}>
                  {s.source || 'Market News'}
                  {s.ticker ? <> {'·'} {s.ticker}</> : null}
                  {s.published ? <> {'·'} <DateText value={s.published} format={fmtDay} empty="" /></> : null}
                </div>
              </a>
            ))}
          </Card>
        )}
        </>
        )}

        {/* ⚠️ THE SOURCING LINE HAD TO CHANGE WITH THE PAGE. "No last-sale prices" is still true
            and still the point — what was added is a RETURN between two completed session closes,
            which is not a last sale and is not a quote. Leaving the old sentence in place beside a
            column of percentages would have been the page describing itself inaccurately. */}
        <div style={{ fontSize: 11, color: C.dim, fontWeight: 300, lineHeight: 1.6 }}>
          Catalyst board sourced from SEC filings and STOCK Act disclosures. Returns are measured
          between two completed regular-session closes from our own licensed daily bars — no
          last-sale prices, no quotes and no intraday data appear on this page. Not financial advice.
        </div>
      </div>

      <Footer />
    </div>
  );
}
