'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import EightKWire from "./EightKWire";
import NewsStoryCard from "./NewsStoryCard";
import TopCatalysts from "./TopCatalysts";
import { impactOf } from "../lib/impact";
import {
  C, TAG,
  fetchKey, toArr, maybeN,
  BrandStyles, Skel, Dot,
  TopNav, TickerTape, Footer, MarketSnapshotCard, CatalystBriefCard,
  useRealtimeQuotes, quotesFreshness,
} from "../lib/cp-shared";
import { useTickerHover, TickerHoverPreview } from "./TickerHoverChart";
import { isRenderableTicker } from "../lib/security-identity.mjs";
import { filterArticles, normalizeArticles } from "../lib/news-feed-view.mjs";
import { newsSections, newsStoryKey } from "../lib/news-display.mjs";
import { NO_ADS } from "../lib/adsense.mjs";

const fetchNews = async () => {
  // News is public; the tape comes from the existing public cache.
  const [newsRes, tape] = await Promise.all([
    fetch('/api/news').then(r => (r.ok ? r.json() : null)).catch(() => null),
    fetchKey("ticker_tape"),
  ]);

  if (!newsRes || newsRes.error) throw new Error('News unavailable');
  const tapeArr = toArr(tape, 'tickers', 'ticker_tape', 'data');
  // ⚠️ `|| 0` IS THE 0.00% BUG, AND THIS IS WHERE IT SURVIVED. The homepage was repaired to use
  // maybeN; this copy was not, so the News page's tape and Market Snapshot turned every missing
  // percentage into a hard, flat, red 0.00% — indistinguishable from a stock that genuinely did not
  // move. `parseFloat(null) || 0` is the same trap as `Number(null)`: NaN falls through `||` to a
  // zero that then passes every finiteness check downstream.
  //
  // maybeN keeps unknown as null, which both the tape and the snapshot card now render as a dash.
  const tickers = tapeArr.length > 0
    ? tapeArr.map(t => ({
        sym: t.symbol || t.sym || t.ticker || '?',
        price: maybeN(t.price ?? t.last ?? t.close ?? t.current_price ?? t.regularMarketPrice),
        chg: maybeN(t.changePct ?? t.change_pct ?? t.pct_change ?? t.chg ?? t.changePercent ?? t.percentChange),
      }))
    : null;

  const storiesArr = toArr(newsRes?.data, 'stories', 'top_stories', 'articles', 'items', 'data');
  // ⚠️ THE SHAPE MOVED TO lib/news-feed-view.mjs BECAUSE THE SERVER NOW BUILDS IT TOO.
  // app/news/page.jsx renders this river at generation time, and React hydrates the server's HTML
  // against the browser's first render of these exact objects — so a second copy of the mapping
  // here is a hydration mismatch waiting to be written. One function, two callers.
  const articles = normalizeArticles(storiesArr);

  return { articles, tickers, lockedCount: newsRes?.lockedCount || 0 };
};

function TickerSearchCard({query, onQueryChange, trending, bindTicker}) {
  return (
    <div className="cp-news-search" {...NO_ADS}>
      <label htmlFor="cp-news-ticker" style={{fontSize:12,fontWeight:700,color:C.ink}}>Ticker</label>
      <input
        id="cp-news-ticker"
        aria-label="Filter by ticker"
        value={query}
        onChange={e => onQueryChange(e.target.value.toUpperCase())}
        placeholder="Filter by ticker, e.g. NVDA"
        className="cp-tkr"
        style={{width:"min(100%, 220px)", background:C.white, border:`1px solid ${C.border2}`,
          color:C.text, padding:"9px 12px", borderRadius:6, fontSize:12,
          fontFamily:"'DM Sans',sans-serif", outline:"none", fontWeight:500,
          letterSpacing:"0.5px"}}/>
      {trending.length > 0 && (
        <>
          <div style={{fontFamily:"'DM Sans',sans-serif", fontSize:9, color:C.muted,
            letterSpacing:"0.5px"}}>TRENDING</div>
          <div style={{display:"flex", gap:5, flexWrap:"wrap", minWidth:0}}>
            {trending.map(sym => {
              const active = query === sym;
              return (
                <button key={sym} onClick={() => onQueryChange(active ? '' : sym)}
                  {...(bindTicker ? bindTicker(sym) : {})}
                  className="chip-hov cp-tkr"
                  style={{fontFamily:"'DM Sans',sans-serif", fontSize:11, fontWeight:600,
                    // White on C.green is 2.95:1 once C.green lightens for dark mode. C.bg is the
                    // page ground in each theme, so it lands near-white on dark green in light and
                    // near-black on light green in dark. The chip stays green either way.
                    color: active ? C.bg : C.green,
                    background: active ? C.green : C.greenLight,
                    border:"none", padding:"4px 9px", borderRadius:4, cursor:"pointer",
                    transition:"all 0.15s"}}>
                  {sym}
                </button>
              );
            })}
          </div>
        </>
      )}
      {query && (
        <button onClick={() => onQueryChange('')}
          style={{background:"transparent", border:`1px solid ${C.border}`,
            color:C.muted, padding:"5px 10px", borderRadius:4, fontSize:11,
            fontFamily:"'DM Sans',sans-serif", cursor:"pointer"}}>
          Clear filter
        </button>
      )}
    </div>
  );
}

// ⚠️ initialData IS THE SERVER'S RENDER OF THIS PAGE, NOT A HINT. app/news/page.jsx composes the
// SAME river /api/news composes — same three pools, same lib/news-river.mjs, same
// normalizeArticles — at generation time, so the headlines, sources, tickers and dates are in the
// HTML before any JavaScript runs. A crawler measured 129 words and zero ticker links here.
//
// ⚠️ NOTHING IS GATED AND THAT IS WHY ONE SHARED COPY IS CORRECT. /api/news says it in its own
// words — "Market news is free without an account", data = raw, lockedCount = 0. The auth() call
// still in that route sets a reporting flag and gates nothing.
//
// ⚠️ AND NO PRICES. initialData carries `tickers: null` deliberately: the tape and the Market
// Snapshot card are licensed market data, resolved per viewer after hydration exactly as before.
// See lib/rooms-server.mjs for the three rules this render is held to.
export default function NewsFeed({ initialData = null }) {
  // ⚠️ ONE HOVER OWNER FOR EVERY TICKER ON THE PAGE — the feed rows, Top Catalysts, the 8-K Wire
  // and the Trending chips. Each surface gets the SAME binder, so there is one open timer, one
  // popup and one implementation, exactly as the Screener and Dividend Calendar use.
  const { hover, bind } = useTickerHover();

  // ⚠️ IDENTITY SAFETY: NO CHART WITHOUT A RESOLVED SECURITY. A news row can carry '?', 'N/A',
  // 'null', a company name a filer typed into a symbol field, or nothing at all — charting any of
  // those would invent a security. isRenderableTicker() is the product's existing answer to "may
  // this string be shown as a ticker on a card", so the chart reuses that judgement rather than
  // inventing a looser one. Returning {} leaves the element with no handlers, so a macro story or
  // an unresolved row simply has no hover behaviour.
  const bindTicker = useCallback(
    (sym) => (isRenderableTicker(sym) ? bind(String(sym).toUpperCase()) : {}),
    [bind],
  );

  const [data, setData] = useState(initialData);
  // ⚠️ NOT `useState(true)` WHEN THE SERVER ALREADY ANSWERED. Starting in the loading state with a
  // full river in hand renders skeletons over headlines that are already on screen.
  const [loading, setLoading] = useState(!initialData);
  const [lastUp, setLastUp] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reportLimit,setReportLimit] = useState(15);
  const [filingLimit,setFilingLimit] = useState(8);
  const [showWire,setShowWire] = useState(false);
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [tickerQuery, setTickerQuery] = useState('');
  const [textQuery,setTextQuery]=useState('');
  const [range,setRange]=useState('all');
  const [filterClock,setFilterClock]=useState(null);
  const [order,setOrder]=useState('ranked');
  const [section,setSection]=useState('all');
  useEffect(()=>{const t=new URLSearchParams(window.location.search).get('ticker');if(isRenderableTicker(t))setTickerQuery(t);},[]);
  const [impactOnly, setImpactOnly] = useState(false);   // show only HIGH/NOTABLE catalysts
  // Sources the user has chosen to hide (press-release wires + outlets). Persisted so it sticks.
  const [hiddenSources, setHiddenSources] = useState(() => new Set());

  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem('cp_news_hidden_sources') || '[]'); if (Array.isArray(s)) setHiddenSources(new Set(s)); } catch { /* ignore */ }
  }, []);
  const toggleSource = (src) => setHiddenSources(prev => {
    const next = new Set(prev);
    if (next.has(src)) next.delete(src); else next.add(src);
    try { localStorage.setItem('cp_news_hidden_sources', JSON.stringify([...next])); } catch { /* ignore */ }
    return next;
  });

  // Keep the SSR or last successful feed visible during refresh and on transient failures.
  // A late response must not replace fresher results.
  const request = useRef(0);
  const loadData = useCallback(async () => {
    const id = ++request.current;
    setRefreshing(true);
    try {
      const d = await fetchNews();
      if (id !== request.current) return;
      setData(d);
      setLoadError(false);
      setLastUp(new Date());
    } catch (e) {
      if (id !== request.current) return;
      setLoadError(true);
      console.error('[NewsFeed] fetch error:', e);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    loadData();
    const id = setInterval(loadData, 15 * 60 * 1000);
    return () => clearInterval(id);
  }, [loadData]);

  const articles = data?.articles || [];

  // Categories present in the unfiltered data
  const availableCategories = useMemo(() => {
    const seen = new Set();
    for (const a of articles) seen.add(a.tag);
    return Array.from(seen);
  }, [articles]);

  // Sources present in the unfiltered data (for the source toggle row)
  const availableSources = useMemo(() => {
    const seen = new Set();
    for (const a of articles) if (a.source) seen.add(a.source);
    return Array.from(seen).sort((a, b) => a.localeCompare(b));
  }, [articles]);

  // Filter pipeline
  // ONE filter implementation, shared by the typed search and the Trending chips — see
  // news-feed-view.mjs. Both set `tickerQuery`, so they cannot disagree.
  const filtered = useMemo(() => filterArticles(articles, {
    category: activeCategory, ticker: tickerQuery, hiddenSources, impactOnly, impactOf, text:textQuery, order,
    publishedSince:range==='all'||filterClock===null?null:filterClock-Number(range)*3600000,publishedUntil:filterClock,
  }), [articles, activeCategory, tickerQuery, hiddenSources, impactOnly,textQuery,range,filterClock,order]);

  // Trending tickers — unique syms from the unfiltered set (so chips don't disappear when filtering)
  const trendingTickers = useMemo(() => {
    const seen = new Set();
    for (const a of articles) {
      if (isRenderableTicker(a.sym)) seen.add(a.sym);
    }
    return Array.from(seen).slice(0, 10);
  }, [articles]);

  const sections = useMemo(() => newsSections(filtered), [filtered]);
  const reporting=section==='filings'?[]:sections.reporting,filings=section==='headlines'?[]:sections.filings;
  const visibleCount=reporting.length+filings.length;
  useEffect(() => { setReportLimit(15); setFilingLimit(8); }, [activeCategory,tickerQuery,impactOnly,hiddenSources,textQuery,range,order,section]);
  const resetFilters = () => {
    setTextQuery('');setRange('all');setFilterClock(null);setOrder('ranked');setSection('all');setActiveCategory('ALL'); setTickerQuery(''); setImpactOnly(false); setHiddenSources(new Set());
    try { localStorage.setItem('cp_news_hidden_sources','[]'); } catch { /* ignore */ }
  };
  const filteredView = activeCategory !== 'ALL' || Boolean(tickerQuery) || impactOnly || hiddenSources.size>0 || !!textQuery.trim() || range!=='all' || order!=='ranked' || section!=='all';

  const timeStr = lastUp
    ? lastUp.toLocaleTimeString("en-US", {hour:"2-digit", minute:"2-digit", timeZone:"America/New_York"})
    : "--:--";

  // ⚠️ THE SAME ENTITLED PRICES THE HOMEPAGE NOW SHOWS. This page's tape and Market Snapshot read
  // only the public end-of-day `ticker_tape` cache, so a Pro subscriber on the News page saw the
  // previous session's closes under a hardcoded "DELAYED" — the identical defect as the front door,
  // in a second component. /api/quotes decides the entitlement server-side; this only displays it.
  const tapeSyms = useMemo(
    () => (data?.tickers || []).map((t) => t.sym).filter((s) => s && s !== '?'),
    [data?.tickers],
  );
  const { quotes: servedQuotes } = useRealtimeQuotes(tapeSyms);
  const { freshness: priceFreshness, delayMinutes: priceDelayMinutes } = quotesFreshness(servedQuotes);
  const tickersPriced = useMemo(() => (data?.tickers || []).map((t) => {
    const q = servedQuotes?.[t.sym];
    const price = maybeN(q?.price);
    if (!q || price == null || !Number.isFinite(price)) return t;
    const chg = maybeN(q.changePct);
    // A quote whose live print was unavailable has no move to report — keep the stored figure
    // rather than blanking it. The basis travels with the percentage, because a settled close now
    // reports its OWN session return and the tooltip has to name the right session. Same rule as
    // the homepage; see the note there.
    if (chg == null) return { ...t, price };
    return { ...t, price, chg, chgBasis: q.changeBasis ?? null, freshness: q.freshness ?? null };
  }), [data?.tickers, servedQuotes]);

  return (
    <div style={{fontFamily:"'DM Sans',sans-serif", background:C.bg, color:C.text, minHeight:"100vh"}}>
      <BrandStyles/>
      <style>{`
        .cp-news-shell {max-width:1360px;margin:0 auto;padding:22px 24px 48px;}
        .cp-news-search {display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 0;}
        .cp-news-layout {display:grid;grid-template-columns:minmax(0,1fr) minmax(280px,325px);gap:24px;align-items:start;}
        .cp-news-story {display:flex;align-items:flex-start;gap:18px;padding:20px 0;border-bottom:1px solid ${C.border};min-width:0;}
        .cp-news-story-copy {flex:1;min-width:0}
        .cp-news-meta {display:flex;align-items:center;flex-wrap:wrap;gap:7px;color:${C.muted};font-size:11.5px;line-height:1.5;margin-bottom:7px;}
        .cp-news-source {font-weight:700;color:${C.ink};}
        .cp-news-topic {font-size:10px;color:${C.green};font-weight:700;letter-spacing:.35px;}
        .cp-news-headline {font-size:18px;line-height:1.35;margin:0;color:${C.ink};font-weight:700;overflow-wrap:anywhere;}
        .cp-news-headline a {color:inherit;text-decoration:none;}
        .cp-news-headline a:hover,.cp-news-headline a:focus-visible {color:${C.green};text-decoration:underline;}
        .cp-news-summary {color:${C.muted};font-size:13px;line-height:1.55;margin:6px 0 3px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
        .cp-news-photo {flex:0 0 144px;aspect-ratio:3/2;overflow:hidden;border-radius:7px;background:${C.surface};}
        .cp-news-photo img {width:100%;height:100%;display:block;object-fit:cover;}
        .cp-news-featured {border-top:3px solid ${C.green};border-bottom:1px solid ${C.border};padding:22px;background:${C.white};border-radius:0 0 8px 8px;align-items:center;gap:24px;}
        .cp-news-featured .cp-news-headline {font-size:clamp(23px,2.4vw,32px);line-height:1.18;letter-spacing:-.55px;}
        .cp-news-featured .cp-news-summary {font-size:15px;-webkit-line-clamp:3;}
        .cp-news-featured .cp-news-photo {flex-basis:40%;aspect-ratio:16/11;}
        .cp-news-filing {padding:12px 0;}
        .cp-news-filing .cp-news-headline {font-size:15px;}
        .cp-news-filing .cp-news-summary {-webkit-line-clamp:1;font-size:12px;}
        .cp-news-list {background:${C.white};border:1px solid ${C.border};border-radius:9px;padding:0 20px;min-width:0;}
        .cp-news-list>article:last-child {border-bottom:0;}
        .cp-news-section-title {scroll-margin-top:150px;font-size:19px;line-height:1.3;font-weight:700;color:${C.ink};margin:22px 0 10px;}
        .cp-news-more {width:100%;min-height:40px;background:${C.white};border:1px solid ${C.border};border-radius:7px;color:${C.green};font:600 13px 'DM Sans',sans-serif;cursor:pointer;margin:10px 0;}
        @media(max-width:1000px){.cp-news-layout{grid-template-columns:minmax(0,1fr);gap:18px;}}
        @media(max-width:600px){.cp-news-shell{padding:14px 12px 30px;}.cp-news-featured{padding:16px;flex-direction:column-reverse;align-items:stretch;gap:14px;}.cp-news-featured .cp-news-photo{flex:none;width:100%;aspect-ratio:16/9;}.cp-news-featured .cp-news-headline{font-size:24px;}.cp-news-list{padding:0 13px;}.cp-news-story{gap:12px;padding:15px 0;}.cp-news-headline{font-size:16px;}.cp-news-photo{flex-basis:88px;}.cp-news-meta{font-size:11px;gap:5px;}.cp-news-summary{font-size:12px;}.cp-news-featured{padding:16px;}.cp-news-search{gap:7px;}}
      `}</style>
      <TopNav/>
      {/* ⚠️ ONE PREVIEW FOR THE WHOLE PAGE, rendered outside every card. The news rows, the 8-K
          Wire and the catalyst list each sit inside their own bordered container; a popup rendered
          within one of them would be clipped by it. Fixed-positioned here, it floats above all
          three and the existing flip/clamp logic keeps the right-hand column on screen. */}
      <TickerHoverPreview hover={hover}/>
      <TickerTape tickers={tickersPriced} freshness={priceFreshness} delayMinutes={priceDelayMinutes}/>

      {/* PAGE HEADER STRIP */}
      <div style={{background:C.white, borderBottom:`1px solid ${C.border}`, padding:"14px 24px"}}>
        <div style={{maxWidth:1380, margin:"0 auto", display:"flex",
          alignItems:"center", gap:16, flexWrap:"wrap"}}>
          <h1 style={{fontFamily:"'DM Sans',sans-serif", fontSize:30, fontWeight:700,
            color:C.ink, margin:0, letterSpacing:"-0.3px", lineHeight:1.2}}>
            Market news
          </h1>
          <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:11, color:C.muted}}>
            {loading ? 'loading…' : `${visibleCount} ${visibleCount === 1 ? 'story' : 'stories'}`}
            {visibleCount !== articles.length && articles.length > 0 && (
              <span style={{color:C.muted}}> of {articles.length}</span>
            )}
          </span>
          <div className="cp-num" style={{display:"flex", alignItems:"center", gap:8, marginLeft:"auto",
            fontFamily:"'DM Sans',sans-serif", fontSize:10, color:C.muted}}>
            <Dot/>{lastUp ? `Checked ${timeStr} ET` : "Latest available headlines"}
            <button onClick={loadData} disabled={refreshing} style={{background:"transparent", border:`1px solid ${C.border}`,
              color:C.muted, cursor:"pointer", fontSize:12, padding:"4px 10px",
              borderRadius:5, fontFamily:"'DM Sans',sans-serif"}}
              onMouseEnter={e => { e.currentTarget.style.color = C.green; e.currentTarget.style.borderColor = C.greenBorder; }}
              onMouseLeave={e => { e.currentTarget.style.color = C.muted; e.currentTarget.style.borderColor = C.border; }}>
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>
      </div>

      {/* CATEGORY FILTER CHIPS */}
      <div style={{background:C.white, borderBottom:`1px solid ${C.border}`, padding:"10px 24px"}}>
        <div style={{maxWidth:1380, margin:"0 auto", display:"flex", gap:6, flexWrap:"wrap"}}>
          <button aria-pressed={impactOnly} onClick={() => setImpactOnly(v => !v)}
            style={{fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:700, letterSpacing:"0.3px",
              padding:"6px 12px", borderRadius:14, cursor:"pointer", transition:"all 0.15s",
              border:`1px solid ${impactOnly ? '#B23B2E' : C.border}`,
              background: impactOnly ? '#B23B2E' : C.white,
              // Unselected, this literal red sat at 2.86:1 on the dark card. C.red themes: 5.21:1
              // in dark, unchanged in light. Selected stays white on solid red, which reads in both.
              color: impactOnly ? '#fff' : C.red}}>
            High impact
          </button>
          {['ALL', ...availableCategories].map(cat => {
            const active = activeCategory === cat;
            const tc = TAG[cat] || {bg:C.surface, c:C.muted};
            return (
              <button key={cat} aria-pressed={active} onClick={() => setActiveCategory(cat)}
                style={{fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:600,
                  letterSpacing:"0.5px", padding:"6px 12px", borderRadius:14,
                  border: active ? `1px solid ${C.ink}` : `1px solid ${C.border}`,
                  background: active ? C.ink : (cat === 'ALL' ? C.white : tc.bg),
                  // C.ink is near-BLACK in light and near-WHITE in dark, so a literal #fff here
                  // rendered white-on-white at 1.12:1 in dark mode. C.bg is ink's opposite in both
                  // themes: 18.7:1 in light, 16.5:1 in dark, and the pill keeps its look either way.
                  color: active ? C.bg : (cat === 'ALL' ? C.ink : tc.c),
                  cursor:"pointer", transition:"all 0.15s"}}>
                {cat}
              </button>
            );
          })}
          {filteredView && (
            <button onClick={resetFilters}
              style={{fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:400,
                padding:"6px 12px", borderRadius:14, border:"none",
                background:"transparent", color:C.muted, cursor:"pointer",
                textDecoration:"underline", marginLeft:4}}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* SOURCE TOGGLES — click to hide/show a source (wires + outlets). Persisted per user. */}
      {availableSources.length > 1 && (
        <div style={{background:C.surface, borderBottom:`1px solid ${C.border}`, padding:"8px 24px"}}>
          <div style={{maxWidth:1380, margin:"0 auto", display:"flex", gap:6, flexWrap:"wrap", alignItems:"center"}}>
            <span style={{fontFamily:"'DM Sans',sans-serif", fontSize:10, color:C.muted, letterSpacing:"0.5px", marginRight:4}}>SOURCES</span>
            {availableSources.map(src => {
              const hidden = hiddenSources.has(src);
              return (
                <button key={src} aria-pressed={!hidden} onClick={() => toggleSource(src)} title={hidden ? `Show ${src}` : `Hide ${src}`}
                  style={{fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:500,
                    padding:"4px 10px", borderRadius:12, cursor:"pointer", transition:"all 0.15s",
                    border:`1px solid ${hidden ? C.border : C.greenBorder}`,
                    background: hidden ? "transparent" : C.greenLight,
                    color: hidden ? C.dim : C.green,
                    textDecoration: hidden ? "line-through" : "none"}}>
                  {src}
                </button>
              );
            })}
            {hiddenSources.size > 0 && (
              <button onClick={() => { setHiddenSources(new Set()); try { localStorage.setItem('cp_news_hidden_sources', '[]'); } catch { /* ignore */ } }}
                style={{fontSize:11, fontFamily:"'DM Sans',sans-serif", fontWeight:400,
                  padding:"4px 10px", borderRadius:12, border:"none",
                  background:"transparent", color:C.muted, cursor:"pointer", textDecoration:"underline"}}>
                Show all
              </button>
            )}
          </div>
        </div>
      )}

      <main className="cp-news-shell">
        <div className="cp-news-research-controls" style={{display:'flex',gap:8,flexWrap:'wrap',margin:'0 0 12px'}}>
          <style>{'.cp-news-research-controls input,.cp-news-research-controls select{min-height:40px;border:1px solid '+C.border+';border-radius:6px;background:'+C.white+';color:'+C.ink+';padding:7px 10px;font-size:13px;max-width:100%;box-sizing:border-box}@media(max-width:600px){.cp-news-research-controls input,.cp-news-research-controls select{min-height:44px;flex:1 1 42%}}'}</style>
          <input aria-label="Search headlines and summaries" placeholder="Search headlines or summaries" value={textQuery} onChange={e=>setTextQuery(e.target.value)} style={{flex:'1 1 210px',minWidth:0}}/>
          <select aria-label="Published time" value={range} onChange={e=>{setRange(e.target.value);setFilterClock(e.target.value==='all'?null:Date.now());}}><option value="all">Any published time</option><option value="24">Past 24 hours</option><option value="168">Past 7 days</option></select>
          <select aria-label="News type" value={section} onChange={e=>setSection(e.target.value)}><option value="all">Headlines and filings</option><option value="headlines">Headlines only</option><option value="filings">SEC filings only</option></select>
          <select aria-label="News order" value={order} onChange={e=>setOrder(e.target.value)}><option value="ranked">Editorial order</option><option value="latest">Newest published</option></select>
        </div>
        <TickerSearchCard query={tickerQuery} onQueryChange={setTickerQuery} trending={trendingTickers} bindTicker={bindTicker}/>
        {!loading && reporting.length > 0 && filings.length > 0 && <nav aria-label="News sections" style={{display:'flex',gap:16,flexWrap:'wrap',margin:'2px 0 16px',fontSize:13,fontWeight:600}}>
          <a href="#cp-news-headlines" style={{color:C.green}}>Headlines ({reporting.length})</a>
          <a href="#cp-news-filings-title" style={{color:C.green}}>SEC filings ({filings.length})</a> · <a href="/catalysts" style={{color:C.green}}>Market-wide catalyst research</a>
        </nav>}
        {loadError && <p role="alert" style={{fontSize:13,color:C.red,margin:"8px 0 16px"}}>{articles.length ? "Couldn’t refresh news. Showing the last available headlines." : "News is temporarily unavailable. Try refreshing."}</p>}
        <div className="cp-news-layout">
          <div style={{minWidth:0}}>
            {loading ? (
              <div className="cp-news-list" aria-label="Loading news">
                <Skel h={150} mb={12}/>
                {Array.from({length:5},(_,i)=><Skel key={i} h={75} mb={12}/>)}
              </div>
            ) : visibleCount === 0 ? (
              <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,padding:"36px 20px",textAlign:"center"}}>
                <strong style={{fontSize:16,color:C.ink}}>{loadError ? "News unavailable" : tickerQuery ? `No recent news found for ${tickerQuery}.` : "No stories match those filters."}</strong>
                <div style={{marginTop:14}}><button className="cp-news-more" onClick={loadError ? loadData : resetFilters}>{loadError ? "Retry" : "Clear filters"}</button></div>
              </div>
            ) : <>
              {reporting.length > 0 && <section id="cp-news-headlines" aria-label="Market headlines" style={{scrollMarginTop:150}}>
                <NewsStoryCard key={newsStoryKey(reporting[0])} n={reporting[0]} featured={!filteredView} bindTicker={bindTicker}/>
                {reporting.length > 1 && <>
                  <h2 className="cp-news-section-title">More headlines <span style={{fontSize:12,color:C.muted,fontWeight:500}}>· {reporting.length-1}</span></h2>
                  <div className="cp-news-list">
                    {reporting.slice(1,reportLimit).map(n=><NewsStoryCard key={newsStoryKey(n)} n={n} bindTicker={bindTicker}/>)}
                  </div>
                </>}
                {reporting.length > reportLimit && <button className="cp-news-more" onClick={()=>setReportLimit(v=>v+15)}>Show more headlines ({reporting.length-reportLimit} remaining)</button>}
              </section>}
              {filings.length > 0 && <section aria-labelledby="cp-news-filings-title">
                <h2 id="cp-news-filings-title" className="cp-news-section-title">Material SEC filings <span style={{fontSize:12,fontWeight:500,color:C.muted}}>· {filings.length}</span></h2>
                <div className="cp-news-list">
                  {filings.slice(0,filingLimit).map(n=><NewsStoryCard key={newsStoryKey(n)} n={n} filing bindTicker={bindTicker}/>)}
                </div>
                {filings.length > filingLimit && <button className="cp-news-more" onClick={()=>setFilingLimit(v=>v+15)}>Show more filings ({filings.length-filingLimit} remaining)</button>}
              </section>}
            </>}
          </div>
          <aside aria-label="Market context" style={{display:"flex",flexDirection:"column",gap:16,minWidth:0}}>
            <TopCatalysts bindTicker={bindTicker}/>
            <MarketSnapshotCard tickers={tickersPriced} loading={loading} freshness={priceFreshness} delayMinutes={priceDelayMinutes}/>
            <section style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,padding:10}}>
              <button className="cp-news-more" style={{margin:0}} type="button" aria-expanded={showWire} onClick={()=>setShowWire(v=>!v)}>{showWire?"Hide 8-K wire":"Open full 8-K wire"}</button>
              {showWire && <EightKWire limit={30} bindTicker={bindTicker}/>}
            </section>
            <CatalystBriefCard/>
          </aside>
        </div>
      </main>
      <Footer/>
    </div>
  );
}
