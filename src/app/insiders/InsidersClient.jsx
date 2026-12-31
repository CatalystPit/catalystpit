'use client'
import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { C, BrandStyles, Footer, TopNav, TickerLogo, startCheckout, EntitySearch, LockedCta, isoOrNull } from '../../lib/cp-shared';
import PlanTerms from '../../components/PlanTerms';
import TickerLink from '../../components/TickerLink';
import { meaningFor } from '../../lib/insider-meaning';
import { resolveFilerSymbol } from '../../lib/ticker-symbol.mjs';
import { ownershipChangePct, fmtOwnershipPct } from '../../lib/insider-format';
import { treemap } from '../../lib/treemap';
import SharedInfoTip from '../../components/InfoTip';
import { INSIDER_TX_COLUMNS, INSIDER_TX_MIN_WIDTH } from '../../lib/insider-columns.mjs';
import { useRouter } from 'next/navigation';
// ⚠️ NO_ADS marks research containers that must never host an advertisement; AdSlot is the only
// component that renders one, and only BETWEEN complete sections. See lib/adsense.mjs.
import { NO_ADS } from '../../lib/adsense.mjs';
import AdSlot from '../../components/ads/AdSlot';
import InsiderShareCard from '../../components/InsiderShareCard';
// The daily rules — what "today" means, which date basis a daily view defaults to, and how a
// figure is written — live in one pure module shared with the server query and the share card.
import {
  DAY_MODES, DAY_MODE_LABEL, DAILY_DEFAULT_BASIS, SHARE_KINDS, SHARE_KIND_LABEL,
  dayLabel, etClock, fmtUsd as fmtUsdD, fmtShares as fmtSharesD, plural, shareUrl,
} from '../../lib/insider-daily.mjs';

// Does this scroll box currently overflow horizontally? Recomputed by ResizeObserver, so opening or
// collapsing a dock re-answers it on the frame the layout changes — no measuring code, no listeners
// to keep in step with the CSS that actually moves the shell.
// Takes the NODE, not a ref. A ref would be null when this first runs: the table is rendered only
// after the filings arrive, so an effect keyed on the ref object measures nothing and never runs
// again — which is exactly how the first version of this shipped doing nothing at all. A callback
// ref re-runs the effect at the moment the box actually attaches.
function useHOverflow(node) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!node || typeof ResizeObserver === 'undefined') { setOver(false); return undefined; }
    // Compared against offsetWidth, NOT clientWidth. Bounding the height adds a vertical scrollbar,
    // which takes ~15px out of clientWidth, which on a workspace where the table fitted by 6px
    // created overflow that kept it bounded forever. offsetWidth is the border box and does not
    // move when a scrollbar appears inside it, so the question stays the one actually being asked:
    // is the table wider than the space the box occupies?
    const measure = () => setOver(node.scrollWidth > node.offsetWidth + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    if (node.firstElementChild) ro.observe(node.firstElementChild);   // the table itself
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [node]);
  return over;
}

const Dot = () => <span style={{display:"inline-block",width:6,height:6,borderRadius:"50%",background:C.green,animation:"cp-pulse 2s infinite",flexShrink:0}}/>;
const Skel = ({w="100%",h=14,mb=6}) => <div style={{width:w,height:h,borderRadius:3,marginBottom:mb,background:"linear-gradient(90deg,var(--cp-surface2,#E8EAE5) 25%,var(--cp-surface,#F0F2EE) 50%,var(--cp-surface2,#E8EAE5) 75%)",backgroundSize:"200% 100%",animation:"cp-shimmer 1.4s infinite"}}/>;

const fmtMoney = (n) => {
  if (!n || isNaN(Number(n))) return '—';
  const v = Number(n);
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000)     return `$${(v / 1_000).toFixed(1)}K`;
  return `$${v.toLocaleString('en-US')}`;
};
const fmtPrice = (n) => {
  if (!n || isNaN(Number(n))) return '—';
  return `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const actionStyles = (type) => {
  if (type === 'BUY')  return { fg: C.green, bg: C.greenLight };
  if (type === 'SELL') return { fg: C.red,   bg: C.redLight };
  return                      { fg: C.dim,   bg: C.surface };
};
const decodeEntities = (s) => {
  if (typeof s !== 'string') return s;
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
};
// SEC Form-4 code → human label. Only P/S are open-market trades; the rest are non-trades
// (award, gift, tax-withholding, option exercise…) shown only in an insider name search.
const CODE_LABEL = { P: 'BUY', S: 'SELL', A: 'AWARD', G: 'GIFT', F: 'TAX', M: 'OPT EXERCISE', C: 'CONVERT', D: 'DISPOSED', X: 'EXERCISE', W: 'ACQUIRED', J: 'OTHER', U: 'OTHER', L: 'OTHER', I: 'OTHER' };
const OPEN_MARKET = new Set(['BUY', 'SELL']);
// Ownership change comes from lib/insider-format so the badge, the ΔOWN column, Notable
// Activity and the Conviction tags cannot drift apart. It used to be computed here AND in
// the API AND in SQL, which is how one row showed "+35.20681508102892%" beside "+35%".
const mapRow = (r) => ({
  sym:      r.ticker || '?',
  name:     decodeEntities(r.executive || ''),
  role:     decodeEntities(r.title || ''),
  type:     r.action === 'BUY' ? 'BUY' : r.action === 'SELL' ? 'SELL' : 'OTHER',
  value:    fmtMoney(r.totalValue),
  valueNum: typeof r.totalValue === 'number' ? r.totalValue : 0,
  shares:   typeof r.shares === 'number' ? r.shares : 0,
  avgPrice: typeof r.pricePerShare === 'number' ? r.pricePerShare : 0,
  ownedAfter: typeof r.sharesOwnedAfter === 'number' ? r.sharesOwnedAfter : null,
  ownChange: ownershipChangePct(r),
  company:  decodeEntities(r.company || ''),
  filed:    r.filingDate || '',
  traded:   r.transactionDate || '',
  code:     r.transactionCode || '',
  typeLabel: CODE_LABEL[r.transactionCode] || (r.action === 'BUY' ? 'BUY' : r.action === 'SELL' ? 'SELL' : 'OTHER'),
  rule10b5_1: r.rule10b5_1 ?? null,          // true=plan, false=explicitly not, null=not disclosed
  ceoCfo:   !!r.ceoCfo,
  firstBuy: !!r.firstOpenMarketBuy,
  monthsSincePriorBuy: r.monthsSincePriorBuy ?? null,
  // Conviction arrives fully formed from the server: score, band NAME and approved display
  // tags. The client never sees a weight, threshold or factor and never computes any part
  // of it, so the model can be recalibrated server-side with no change here.
  conviction: r.conviction ?? null,
  convictionBand: r.convictionBand ?? null,
  convictionTags: Array.isArray(r.convictionTags) ? r.convictionTags : [],
  filingUrl: r.filingUrl || null,
  perf1d:   typeof r.perf1d === 'number' ? r.perf1d : null,
  perf1w:   typeof r.perf1w === 'number' ? r.perf1w : null,
  perf1m:   typeof r.perf1m === 'number' ? r.perf1m : null,
  perf6m:   typeof r.perf6m === 'number' ? r.perf6m : null,
});

const CATEGORIES = [
  { key:'latest',       label:'LATEST FILINGS',  sub:'newest buys & sells' },
  // ⚠️ NOT "every Form 4". This chip said that, and it was a completeness claim the data does not
  // support: open-market-only coverage runs to 2026-02-25, and even the live window reconciles to
  // ~99%, not 100%. The honest distinction between this chip and LATEST FILINGS is transaction
  // TYPE — it drops the P/S filter — so that is what it now says.
  { key:'all',          label:'ALL FILINGS',     sub:'all transaction types' },
  { key:'buying',       label:'INSIDER BUYING',  sub:'open-market buys' },
  { key:'selling',      label:'INSIDER SELLING', sub:'open-market sells' },
  { key:'ceo',          label:'CEO PURCHASES',   sub:'chief-exec buys' },
  { key:'cluster_buys', label:'CLUSTER BUYS',    sub:'3+ insiders · 30d' },
  { key:'top',          label:'TOP TRADES',      sub:'largest by value' },
  { key:'significant',  label:'SIGNIFICANT',     sub:'$1M+ · recent' },
  { key:'trends',       label:'TRENDS',          sub:'90d sentiment' },
];
const VIEW_LABEL = Object.fromEntries(CATEGORIES.map(c => [c.key, c.label]));

// Shared filter-control styles
const SEL_STYLE = { background: C.white, border: `1px solid ${C.border}`, color: C.text, padding: '7px 10px', borderRadius: 5, fontSize: 12, fontFamily: "'DM Sans',sans-serif", cursor: 'pointer' };
const LBL_STYLE = { fontFamily: "'DM Sans',sans-serif", fontSize: 10, color: C.dim, letterSpacing: '0.5px', marginLeft: 6 };
const bandBtn = (active) => ({ background: active ? C.green : C.white, color: active ? '#fff' : C.muted, border: `1px solid ${active ? C.green : C.border}`, borderRadius: 5, padding: '5px 9px', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" });
// The hover/click tooltip this page used to define privately now lives in components/InfoTip.jsx,
// shared with the Dividend Calendar's column headers. Same look; it gained viewport-aware placement
// (it was clipped at a table's right edge), touch support and keyboard/ARIA behaviour on the way.
//
// `below` is no longer a prop: the shared component flips above or below on its own, based on where
// the trigger actually sits in the window, which is what `below` was being set by hand to approximate.
const InfoTip = ({ text, width = 270 }) => <SharedInfoTip body={text} width={width} />;

// Contextual intelligence badges — only shown when the data supports them. Honest wording:
// we don't claim a multi-year "first buy" until the historical backfill; only "first buy in N months".
// Band name → colour. Presentation only: the score ranges that map a score to a band live
// server-side in lib/conviction.server.js and are never shipped here.
const BAND_STYLE = {
  'EXTREME':   { fg: C.green, bg: C.greenLight, bd: C.green },
  'VERY HIGH': { fg: C.green, bg: C.greenLight, bd: C.greenBorder },
  'HIGH':      { fg: C.green, bg: C.greenLight, bd: 'transparent' },
  'MODERATE':  { fg: C.muted, bg: C.surface,    bd: 'transparent' },
  'LOW':       { fg: C.dim,   bg: C.surface,    bd: 'transparent' },
};

function ConvictionCell({ ins }) {
  // Blank, not zero, when the row is not an eligible open-market purchase (grant,
  // exercise, gift, tax): "not applicable" is not "no conviction".
  if (ins.conviction == null) return <span style={{ color: C.hint, fontSize: 11 }}>—</span>;
  const st = BAND_STYLE[ins.convictionBand] || BAND_STYLE.LOW;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
      <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 14, fontWeight: 700, color: st.fg }}>{ins.conviction}</span>
      <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: '0.3px', padding: '2px 5px', borderRadius: 3, whiteSpace: 'nowrap', background: st.bg, color: st.fg, border: `1px solid ${st.bd}` }}>{ins.convictionBand}</span>
    </span>
  );
}

function Badges({ ins }) {
  const b = [];
  if (ins.ceoCfo && ins.type === 'BUY') b.push({ t: /CFO|financial/i.test(ins.role) ? 'CFO BUY' : 'CEO BUY', on: true });
  if (ins.rule10b5_1 === true) b.push({ t: '10b5-1', on: false });
  if (ins.rule10b5_1 === false) b.push({ t: 'DISCRETIONARY', on: false });
  if (ins.type === 'BUY' && ins.monthsSincePriorBuy != null && ins.monthsSincePriorBuy >= 3) b.push({ t: `FIRST BUY IN ${ins.monthsSincePriorBuy}MO`, on: true });
  // Only ONE ownership badge per row. The Conviction tags already carry an OWNERSHIP tag
  // for scored purchases, so this legacy badge fills in for rows that have no score
  // (unscored buys) instead of printing a second, differently-rounded copy next to it.
  const hasConvictionOwnership = (ins.convictionTags || []).some((t) => t.startsWith('OWNERSHIP'));
  if (ins.type === 'BUY' && !hasConvictionOwnership && ins.ownChange != null && ins.ownChange >= 20) {
    b.push({ t: `OWNERSHIP ${fmtOwnershipPct(ins.ownChange)}`, on: true });
  }
  // Server-approved conviction tags, rendered verbatim. They explain WHY a score is what
  // it is without revealing how it is computed; the client never authors them.
  for (const t of ins.convictionTags || []) b.push({ t, on: true });
  if (!b.length) return null;
  return (
    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
      {b.map((x, i) => (
        <span key={i} style={{ fontSize: 8, fontWeight: 700, letterSpacing: '0.3px', padding: '2px 6px', borderRadius: 3, whiteSpace: 'nowrap', background: x.on ? C.greenLight : C.surface, color: x.on ? C.green : C.muted }}>{x.t}</span>
      ))}
    </span>
  );
}

// Subsequent-performance cell (green/red % since the trade; "—" when the horizon hasn't elapsed).
const perfTd = (v, key) => (
  <td key={key} className="cp-num" style={{ padding: '13px 10px', textAlign: 'right', fontFamily: "'DM Sans',sans-serif", fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', color: v == null ? C.dim : v > 0 ? C.green : v < 0 ? C.red : C.muted }}>
    {v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(0)}%`}
  </td>
);

// Diverging sentiment bars — buys up/green, sells down/red. No charting lib.
function SentimentChart({ data }) {
  const days = data || [];
  if (!days.length) return <div style={{fontSize:12,color:C.dim,fontFamily:"'DM Sans',sans-serif"}}>No sentiment data.</div>;
  const max = Math.max(1, ...days.map(d => Math.max(d.buys, d.sells)));
  const bw = 8, gap = 2, cap = 52, mid = 60, H = 124;
  const W = days.length * (bw + gap);
  return (
    <div style={{overflowX:"auto"}}>
      <svg width={W} height={H} style={{display:"block"}}>
        <line x1={0} y1={mid} x2={W} y2={mid} stroke={C.border2} strokeWidth={1}/>
        {days.map((d, i) => {
          const x = i * (bw + gap);
          return (
            <g key={i}>
              <rect x={x} y={mid - (d.buys/max)*cap}  width={bw} height={(d.buys/max)*cap}  fill={C.greenMid}/>
              <rect x={x} y={mid}                      width={bw} height={(d.sells/max)*cap} fill={C.red}/>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const fmtBig = (n) => { if (n == null || isNaN(n)) return '—'; const a = Math.abs(n); if (a >= 1e9) return `$${(n / 1e9).toFixed(1)}B`; if (a >= 1e6) return `$${(n / 1e6).toFixed(0)}M`; if (a >= 1e3) return `$${(n / 1e3).toFixed(0)}K`; return `$${Math.round(n)}`; };

function WindowToggle({ value, onChange }) {
  return (
    <div style={{ display: 'inline-flex', gap: 4 }}>
      {['7d', '30d', '90d'].map((w) => (
        <button key={w} onClick={() => onChange(w)} style={{ fontSize: 11, fontWeight: 600, padding: '5px 10px', borderRadius: 5, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", border: `1px solid ${value === w ? C.green : C.border}`, background: value === w ? C.green : C.white, color: value === w ? '#fff' : C.muted }}>{w.toUpperCase()}</button>
      ))}
    </div>
  );
}

function MarketPulse({ data, window, onWindow }) {
  const cards = [
    { l: 'OPEN-MARKET BUYS', v: data && fmtBig(data.buyValue), s: data && `${data.buyCount.toLocaleString()} filings`, c: C.green },
    { l: 'OPEN-MARKET SALES', v: data && fmtBig(data.sellValue), s: data && `${data.sellCount.toLocaleString()} filings`, c: C.red },
    { l: 'BUY/SELL $ RATIO', v: data && (data.buySellRatio != null ? data.buySellRatio.toFixed(2) : '—'), s: data && (data.buySellRatio >= 1 ? 'net buying' : 'net selling'), c: data && data.buySellRatio >= 1 ? C.green : C.muted },
    { l: 'COMPANIES BUYING', v: data && data.companiesBuying.toLocaleString(), s: 'distinct tickers', c: C.ink },
    { l: 'CEO / CFO BUYS', v: data && data.ceoCfoBuys.toLocaleString(), s: 'open-market', c: C.ink },
    { l: 'CLUSTER BUYS', v: data && data.clusterBuys.toLocaleString(), s: '3+ insiders', c: C.ink },
  ];
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.dim, letterSpacing: '0.8px' }}>INSIDER MARKET PULSE <span style={{ fontWeight: 400, color: C.muted }}>· open-market only</span></div>
        <WindowToggle value={window} onChange={onWindow} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(148px, 100%), 1fr))', gap: 10 }}>
        {cards.map((c, i) => (
          <div key={i} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '12px 14px' }}>
            <div style={{ fontSize: 9, color: C.dim, letterSpacing: '0.5px', marginBottom: 4 }}>{c.l}</div>
            <div className="cp-num" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 20, fontWeight: 700, color: c.c || C.ink }}>{data ? (c.v ?? '—') : '—'}</div>
            <div style={{ fontSize: 10, color: C.muted, fontWeight: 300, marginTop: 2 }}>{c.s || ''}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Insider tile color. Direction picks the hue family and never leaves it; MAGNITUDE drives lightness,
// pale → deep, so a huge sale reads as dark red and a small one as pink (same idea in green for buys).
// Four stops per family rather than two, so "light / normal / deep" are distinct bands, not one blur.
const RAMP_GREEN = [[221, 244, 226], [138, 212, 158], [45, 152, 82], [14, 82, 44]];   // pale → deep
// Pale → deep. The first stop was 252,216,216, which on a white card read as barely tinted, so small
// sell tiles were indistinguishable from no data. Raised the floor saturation; the other three stops,
// and the whole green ramp, are untouched.
const RAMP_RED   = [[247, 193, 193], [244, 150, 150], [212, 66, 66], [124, 20, 24]];  // pale → deep

const rampAt = (stops, t) => {
  const segs = stops.length - 1;
  const i = Math.min(segs - 1, Math.max(0, Math.floor(t * segs)));
  const f = Math.max(0, Math.min(1, t * segs - i));
  const a = stops[i], b = stops[i + 1];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
};

// Share of the window/mode max, log-compressed. Insider $ is heavily outlier-driven — one nine-figure
// filing sets `max` and a linear (or even sqrt) ramp then crushes every other tile into the pale end.
// log1p spreads the small and mid filings across the ramp instead: 5% of max lands ~39% along it.
const LOG_K = 99;
const intensity = (mag, max) => {
  const x = max > 0 ? Math.max(0, Math.min(1, mag / max)) : 0;
  return Math.log1p(LOG_K * x) / Math.log1p(LOG_K);
};

function insiderTileColor(c, mode, max) {
  let dir, mag;
  if (mode === 'buys') { dir = 1; mag = c.buys; }            // Buys view → green family only
  else if (mode === 'sells') { dir = -1; mag = c.sells; }    // Sells view → red family only
  else { dir = c.net >= 0 ? 1 : -1; mag = Math.abs(c.net); } // Net view → never crosses the hue divide
  return rampAt(dir >= 0 ? RAMP_GREEN : RAMP_RED, intensity(mag, max));
}

// Tiles carry semantic colour in both themes, so a fixed white label stops working once the pale end of
// the ramp exists. Pick whichever ink actually contrasts better: sRGB relative luminance, flipping at the
// point where white-on-tile and ink-on-tile are equal (L ≈ 0.207). A brightness eyeball instead of this
// left white text on mid-green at 2.6:1.
const TILE_INK_DARK = '#14201C';
const srgbL = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const tileInk = (rgb) => {
  const [r, g, b] = rgb.match(/\d+/g).map(Number);
  return (0.2126 * srgbL(r) + 0.7152 * srgbL(g) + 0.0722 * srgbL(b)) > 0.207 ? TILE_INK_DARK : '#FFFFFF';
};

// Heatmap hover card. Rendered through a portal to <body> at FIXED viewport coordinates so the treemap
// wrapper's overflow:hidden (it needs that for the rounded corners + tile clipping) can never cut the card
// off, and flipped above/below — and shifted horizontally — to whichever side actually has room.
function HeatmapTooltip({ hover, windowLabel, container }) {
  const box = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    if (!hover) return;
    const place = () => {
      const node = box.current, tile = hover.el;
      if (!node || !tile || !tile.isConnected) return;
      const GAP = 10, EDGE = 8;                                 // gap to the tile / min margin to the viewport
      const { width: tw, height: th } = node.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      const r = tile.getBoundingClientRect();
      const cr = container?.current?.getBoundingClientRect?.();
      const ceiling = Math.max(EDGE, cr ? cr.top : EDGE);         // never drift up over Market Pulse
      const above = r.top - GAP - th;                            // top if placed ABOVE the tile
      const below = r.bottom + GAP;                              // top if placed BELOW the tile
      let top;
      if (above >= ceiling) top = above;                         // clearly room above, inside the heatmap
      else if (below + th <= vh - EDGE) top = below;             // top-row tiles → open downward
      else top = (vh - r.bottom) > (r.top - ceiling) ? below : above;   // neither fits → roomier side
      top = Math.max(EDGE, Math.min(top, vh - th - EDGE));       // never past the top/bottom edge
      let left = r.left + r.width / 2 - tw / 2;                  // centred on the tile…
      left = Math.max(EDGE, Math.min(left, vw - tw - EDGE));     // …then shifted in at either side
      setPos({ left: Math.round(left), top: Math.round(top) });
    };
    place();                                                     // runs pre-paint, so no flicker on tile→tile
    globalThis.addEventListener('scroll', place, true);          // re-place (not dismiss) as the page moves
    globalThis.addEventListener('resize', place);
    return () => { globalThis.removeEventListener('scroll', place, true); globalThis.removeEventListener('resize', place); };
  }, [hover]);

  if (!hover || typeof document === 'undefined') return null;
  const c = hover.c;
  return createPortal(
    // Presentation matched to the Institutions heatmap card: same width, padding, radius, shadow and
    // label/value row rhythm. The FIELDS are unchanged — this card still reports purchases, sales,
    // net, insider count and largest trade, because that is what an insider tile means.
    <div ref={box} style={{ position: 'fixed', left: pos ? pos.left : 0, top: pos ? pos.top : 0, visibility: pos ? 'visible' : 'hidden', zIndex: 2147483000, width: 264, fontFamily: "'DM Sans',sans-serif", background: C.white, border: `1px solid ${C.border}`, color: C.text, fontSize: 11, lineHeight: 1.55, padding: '10px 12px', borderRadius: 8, boxShadow: '0 10px 30px rgba(0,0,0,0.22)', pointerEvents: 'none' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, marginBottom: 2 }}>
        <span className="cp-tkr" style={{ fontSize: 14, fontWeight: 700, color: C.green }}>{c.ticker}</span>
        <span style={{ fontSize: 12, fontWeight: 700, marginLeft: 'auto', color: c.net >= 0 ? C.green : C.red }}>
          {c.net >= 0 ? '+' : '−'}{fmtBig(Math.abs(c.net))}
        </span>
      </div>
      <div style={{ color: C.muted, fontSize: 10.5, marginBottom: 7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {c.company || c.ticker} {'·'} {c.sector}
      </div>
      {[['Purchases', fmtBig(c.buys), C.green],
        ['Sales', fmtBig(c.sells), C.red],
        ['Insiders', String(c.insiders), C.ink],
        ['Largest trade', fmtBig(c.largest), C.ink]].map(([k, v, col]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ color: C.dim }}>{k}</span>
          <span className="cp-num" style={{ fontWeight: 600, color: col }}>{v}</span>
        </div>
      ))}
      {c.aggNames && <span style={{ display: 'block', color: C.dim, marginTop: 5 }}>{c.aggNames.slice(0, 8).join(', ')}{c.aggNames.length > 8 ? ` +${c.aggNames.length - 8} more` : ''}</span>}
      {c.foldedNames && <span style={{ display: 'block', color: C.dim, marginTop: 5 }}>+ {c.foldedNames.length} smaller name{c.foldedNames.length === 1 ? '' : 's'} ({fmtBig(c.foldedValue)}): {c.foldedNames.slice(0, 6).join(', ')}{c.foldedNames.length > 6 ? '…' : ''}</span>}
      <div style={{ color: C.dim, marginTop: 5, fontSize: 10 }}>Past {String(windowLabel || '').toUpperCase()}</div>
    </div>,
    document.body,
  );
}

// Heatmap legend. Every swatch is generated from RAMP_RED / RAMP_GREEN — the same arrays
// insiderTileColor() paints tiles from — so the legend cannot drift out of sync with the map.
const rampCss = (stops) => `linear-gradient(90deg,${stops.map((c) => `rgb(${c[0]},${c[1]},${c[2]})`).join(',')})`;
const LEG_CAP = { fontSize: 9, fontWeight: 700, color: C.dim, letterSpacing: '0.5px' };
const LEG_TXT = { fontSize: 10, color: C.muted };
const legGroup = { display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' };
const legSq = (bg, px) => ({ display: 'inline-block', width: px, height: px, borderRadius: 2, background: bg, flexShrink: 0 });

const LEGEND_HELP = (
  <>
    <span style={{ display: 'block', fontWeight: 700, marginBottom: 5 }}>Reading this heatmap</span>
    {[
      ['Red', 'net open-market selling'],
      ['Green', 'net open-market buying'],
      ['Color intensity', 'magnitude of the activity'],
      ['Tile size', 'dollar value of insider activity'],
      ['Grouping', 'companies are grouped by sector'],
    ].map(([k, v]) => <span key={k} style={{ display: 'block' }}><b>{k}</b>: {v}</span>)}
    <span style={{ display: 'block', marginTop: 6 }}>Insider selling happens for many reasons, including diversification, taxes and scheduled 10b5-1 plans. It should not automatically be read as bearish.</span>
    <span style={{ display: 'block', marginTop: 6 }}>Individual transactions and their SEC filings are listed below.</span>
  </>
);

function HeatmapLegend() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontFamily: "'DM Sans',sans-serif" }}>
      <span style={legGroup}>
        <span style={LEG_CAP}>DIRECTION</span>
        <span style={legSq(rampAt(RAMP_RED, 0.78), 9)} />
        <span style={LEG_TXT}>Sale</span>
        <span style={legSq(rampAt(RAMP_GREEN, 0.78), 9)} />
        <span style={LEG_TXT}>Purchase</span>
      </span>
      <span style={legGroup}>
        <span style={LEG_CAP}>INTENSITY</span>
        <span style={{ display: 'inline-block', width: 34, height: 9, borderRadius: 2, background: rampCss(RAMP_RED) }} />
        <span style={{ display: 'inline-block', width: 34, height: 9, borderRadius: 2, background: rampCss(RAMP_GREEN) }} />
        <span style={LEG_TXT}>deeper = more</span>
      </span>
      <span style={legGroup}>
        <span style={LEG_CAP}>SIZE</span>
        <span style={legSq(C.dim, 5)} />
        <span style={legSq(C.dim, 8)} />
        <span style={legSq(C.dim, 11)} />
        <span style={LEG_TXT}>$ value</span>
      </span>
      <InfoTip width={320} text={LEGEND_HELP} />
    </div>
  );
}

// Minimum usable tile, and the aspect past which a tile reads as a sliver rather than a box.
const MIN_TILE_W = 14, MIN_TILE_H = 11, MAX_TILE_AR = 4;
const FOLD_MAX_SHARE = 0.10;   // above this, the remainder gets a real tile rather than a tooltip note
const isSliver = (r) => r.w < MIN_TILE_W || r.h < MIN_TILE_H || Math.max(r.w / r.h, r.h / r.w) > MAX_TILE_AR;

// The OTHER tile carries real summed figures, so its colour and tooltip stay honest, plus the names it
// stands for. `value` is the summed layout magnitude for whichever mode is active.
function aggregateTile(bucket, areaOf, displayOf) {
  const sum = (k) => bucket.reduce((a, b) => a + (Number(b[k]) || 0), 0);
  return {
    ticker: 'OTHER', aggNames: bucket.map((b) => b.ticker), sector: bucket[0] && bucket[0].sector,
    company: `${bucket.length} smaller names`,
    buys: sum('buys'), sells: sum('sells'), net: sum('net'), insiders: sum('insiders'),
    largest: Math.max(0, ...bucket.map((b) => Number(b.largest) || 0)),
    value: bucket.reduce((a, b) => a + areaOf(b), 0),
    displayValue: bucket.reduce((a, b) => a + displayOf(b), 0),
  };
}

// Pack one sector's tickers. The squarifier is NOT the problem — measured aspect on real sector shapes
// is 1.0–1.9. Slivers come from absolute area: a name worth 0.5% of its sector can't be a usable box,
// and neither can one stranded in the thin column left beside a dominant holding. So lay out, inspect
// the ACTUAL geometry, and while anything is unusable fold the smallest remaining name into an OTHER
// tile and lay out again — predicted area alone misses the stranded-column case. Areas are never
// rescaled, so dominant holdings keep their exact share.
// areaOf drives GEOMETRY, displayOf drives every number a reader sees. They are the same function
// everywhere except the outlier compression applied by the caller.
function packSector(items, areaOf, displayOf, x, y, w, h) {
  const valOf = areaOf;
  const sorted = [...items].sort((a, b) => displayOf(b) - displayOf(a));
  const keep = sorted.slice(), bucket = [];
  for (let guard = 0; guard <= sorted.length; guard++) {
    const nodes = keep.map((n) => ({ ...n, value: areaOf(n), displayValue: displayOf(n) }));
    if (bucket.length) nodes.push(aggregateTile(bucket, areaOf, displayOf));
    const rects = treemap(nodes, x, y, w, h);
    if (!rects.some(isSliver)) return rects;
    if (keep.length > 1) { bucket.push(keep.pop()); continue; }   // fold the SMALLEST name, never a big one
    // Terminal case: one real name left, and even the fully-combined OTHER can't be given a usable
    // rectangle. That is geometrically forced — splitting a rectangle in two always makes the smaller
    // part span a full side, so a 5% remainder of a 164x124 sector is 8x124 or 164x6 either way. Rather
    // than ship the sliver, drop OTHER from the LAYOUT and disclose it on the surviving tile's tooltip,
    // which keeps the combined dollar value and the underlying names reachable.
    if (!bucket.length) return rects;                             // nothing folded: the sector itself is tiny
    const soloV = displayOf(keep[0]);                              // the material-remainder test is
    const foldV = bucket.reduce((a, b) => a + displayOf(b), 0);    // about DOLLARS, not tile area
    // A trivial remainder is disclosed on the surviving tile's tooltip. A MATERIAL one is not allowed to
    // vanish: give OTHER the smallest area that clears the geometry instead, which costs the dominant
    // tile some area but keeps both names on the map. Both tiles still LABEL their true dollar value.
    if (foldV / (soloV + foldV) > FOLD_MAX_SHARE) {
      const agg = aggregateTile(bucket, areaOf, displayOf);
      for (let bump = areaOf(keep[0]) * 0.06, k = 0; k < 28; k++, bump *= 1.2) {
        const rects2 = treemap([{ ...keep[0], value: areaOf(keep[0]), displayValue: soloV }, { ...agg, value: bump, displayValue: foldV }], x, y, w, h);
        if (!rects2.some(isSliver)) return rects2;
      }
    }
    return treemap([{ ...keep[0], value: areaOf(keep[0]), displayValue: soloV, foldedNames: bucket.map((b) => b.ticker), foldedValue: foldV }], x, y, w, h);
  }
  return [];
}

// Sector container geometry. The layout was ALREADY two-level (sectors squarified first, then each
// sector's tickers squarified inside its own rect) — what it lacked was a visible container and any
// check on how lopsided the sector areas get.
const HEADER = 16;                // sector title strip, reserved out of the container's top (raised
                                  // from 13 for clearer separation between sector bands)
const SECTOR_GAP = 2;             // → 4px gutter between neighbours, 2px at the board edge
const SECTOR_EXP = 0.65;          // sector area compression (see the memo below)
const TILE_EXP = 0.62;            // TILE area compression within a sector, for the same reason: one
                                  // $236B position was claiming most of the board. Monotonic, so the
                                  // ranking of tiles is unchanged and only their area is damped.
const SECTOR_MIN_SHARE = 0.025;   // no sector gets less than 2.5% of the board

// Tile label fit. Same responsive font curve as before (so big tiles are unchanged) — what moved is the
// VISIBILITY test: instead of a flat w>30/h>18 cutoff that blanked plenty of tiles with room to spare, a
// ticker shows whenever it measurably fits at that size. ~0.64em per uppercase DM Sans char.
const tkSize = (t) => Math.min(15, Math.max(8, t.w / 5.5));
const fitsTicker = (t) => {
  const len = (t.ticker || '').length;
  if (!len) return false;
  const px = tkSize(t);
  return (t.w - 4) >= px * 0.64 * len && (t.h - 2) >= px;   // hide only when it genuinely can't fit
};

// Squarified treemap heatmap — same visual architecture as the homepage Market Heat Map
// (shared ../../lib/treemap), adapted for insider data.
function Heatmap({ data, window, onWindow, mode, onMode, onPick }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState(null);
  const wrap = useRef(null);
  useEffect(() => {
    const el = wrap.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((es) => { for (const e of es) setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const cells = data?.cells || [];
  const val = (c) => (mode === 'buys' ? c.buys : mode === 'sells' ? c.sells : Math.abs(c.net));
  const tileArea = (c) => Math.pow(val(c), TILE_EXP);   // geometry only; every displayed number uses val
  const { list, max } = useMemo(() => {
    const shown = cells.filter((c) => val(c) > 0);
    if (!shown.length || size.w < 40 || size.h < 40) return { list: [], max: 1 };
    const mx = Math.max(1, ...shown.map(val));
    const bySec = {};
    for (const c of shown) (bySec[c.sector || 'Other'] ||= []).push(c);
    const sectors = Object.entries(bySec).map(([name, items]) => ({ name, items, value: items.reduce((a, x) => a + val(x), 0) })).filter((s) => s.value > 0);
    // LEVEL 1 — sector containers. Area is compressed, not raw: raw insider $ runs ~84:1 between the
    // biggest and smallest sector, and while that still produces decent sector RECTANGLES (worst aspect
    // ~1.8), it starves the small ones — their tickers come out as slivers too small to label. ^0.65 with
    // a floor keeps the ordering and the sense of weight but pulls the spread to ~13:1, which lifts
    // labelled tiles from 66% to 75% and removes sub-10px tiles entirely. Tile areas WITHIN a sector stay
    // raw $, so relative insider activity inside a sector is untouched.
    const comp = sectors.map((sc) => Math.pow(sc.value, SECTOR_EXP));
    const floor = comp.reduce((a, b) => a + b, 0) * SECTOR_MIN_SHARE;
    const weighted = sectors.map((sc, i) => ({ ...sc, value: Math.max(comp[i], floor) }));
    const out = [];
    for (const sr of treemap(weighted, 0, 0, size.w, size.h)) {
      const bx = sr.x + SECTOR_GAP, by = sr.y + SECTOR_GAP;          // gutter → visible sector boundary
      const bw = sr.w - SECTOR_GAP * 2, bh = sr.h - SECTOR_GAP * 2;
      if (bw < 6 || bh < 6) continue;
      out.push({ kind: 'sector', name: sr.name, x: bx, y: by, w: bw, h: bh });
      // LEVEL 2 — tickers, squarified inside this sector's container, below its header strip and inside
      // its 1px border (the header is reserved here rather than overdrawn, so no sector renders empty).
      const ix = bx + 1, iw = bw - 2, iy = by + HEADER, ih = bh - HEADER - 1;
      if (ih < 8 || iw < 8) continue;
      // Tile AREA is compressed the same way sector area is. One extreme position (CRWV at $236B, 63x
      // the next name) otherwise takes almost the whole board and flattens every other tile into an
      // unreadable strip. ^0.62 is monotonic, so the ORDER is untouched: the biggest tile is still the
      // biggest. Only how much room it claims changes. Labels and the hover card keep the real dollars.
      for (const tr of packSector(sr.items, tileArea, val, ix, iy, iw, ih)) out.push({ kind: 'tile', ...tr });
    }
    return { list: out, max: mx };
  }, [cells, size, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setHover(null); }, [list]);   // tiles moved → the hovered rect is stale
  return (
    // Card shell, header bar and board styling matched to the Institutions heatmap. The controls,
    // the legend, the colour meaning and every value below are unchanged.
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', marginBottom: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 13px',
        borderBottom: `1px solid ${C.border}`, background: C.surface, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.dim, letterSpacing: '0.8px', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Insider Activity</span>
        <span style={{ fontSize: 10.5, color: C.muted }}>
          past {String(window || '').toUpperCase()} {'·'} size = dollar value {'·'} color = {mode === 'net' ? 'net buying or selling' : mode === 'buys' ? 'purchases' : 'sales'}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <HeatmapLegend />
          <span style={{ display: 'inline-flex', gap: 4 }}>
            {[['net', 'Net'], ['buys', 'Buys'], ['sells', 'Sells']].map(([k, l]) => (
              <button key={k} onClick={() => onMode(k)} style={{ fontSize: 11, fontWeight: 600, padding: '5px 10px', borderRadius: 5, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", border: `1px solid ${mode === k ? C.green : C.border}`, background: mode === k ? C.green : C.white, color: mode === k ? '#fff' : C.muted }}>{l}</button>
            ))}
          </span>
          <WindowToggle value={window} onChange={onWindow} />
        </span>
      </div>
      <div ref={wrap} onMouseLeave={() => setHover(null)}
        style={{ position: 'relative', width: '100%', height: 460, overflow: 'hidden', background: C.surface }}>
        {cells.length === 0 && <div style={{ padding: 20, textAlign: 'center', color: C.muted, fontSize: 12.5 }}>No insider activity in this window.</div>}
        {list.map((t, i) => {
          if (t.kind === 'sector') return (
            // Sector strip matched to the Institutions map: a solid brand-green bar in BOTH themes,
            // replacing the light-mode-only .cp-sec-hd treatment.
            <div key={`s${i}`} style={{ position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.h, background: 'transparent', boxSizing: 'border-box', overflow: 'hidden', pointerEvents: 'none' }}>
              <div style={{ height: HEADER, lineHeight: `${HEADER}px`, background: C.green, color: '#fff', fontSize: 9, fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase', padding: '0 5px', whiteSpace: 'nowrap', overflow: 'hidden', fontFamily: "'DM Sans',sans-serif" }}>{t.name}</div>
            </div>
          );
          const bg = insiderTileColor(t, mode, max);
          const ink = tileInk(bg);                                  // white on deep shades, near-black on pale
          return (
            <button key={`t${i}`} onClick={() => { if (!t.aggNames) onPick(t.ticker); }} onMouseEnter={(e) => setHover({ c: t, el: e.currentTarget })}
              style={{ position: 'absolute', left: t.x, top: t.y, width: Math.max(0, t.w - 1), height: Math.max(0, t.h - 1), background: bg, border: 'none', boxSizing: 'border-box', cursor: t.aggNames ? 'default' : 'pointer', color: ink, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: 0, lineHeight: 1.05 }}>
              {fitsTicker(t) && <span className="cp-tkr" style={{ fontSize: tkSize(t), fontWeight: 700, whiteSpace: 'nowrap', textShadow: ink === '#FFFFFF' ? '0 1px 2px rgba(0,0,0,0.3)' : 'none' }}>{t.ticker}</span>}
              {t.w > 50 && t.h > 34 && <span className="cp-num" style={{ fontSize: Math.min(11, Math.max(7.5, t.w / 8)), opacity: 0.95 }}>{fmtBig(t.displayValue != null ? t.displayValue : t.value)}</span>}
            </button>
          );
        })}
      </div>
      {/* Footer strip, matching the Institutions card. States what the map is built from. */}
      <div style={{ padding: '8px 13px', fontSize: 10, color: C.dim, lineHeight: 1.55, borderTop: `1px solid ${C.border}` }}>
        Open-market insider transactions reported on SEC Form 4 over the past {String(window || '').toUpperCase()}.
        Tile size is the dollar value of activity; color is {mode === 'net' ? 'net buying against selling' : mode === 'buys' ? 'purchase value' : 'sale value'}.
      </div>
      <HeatmapTooltip hover={hover} windowLabel={window} container={wrap} />
    </div>
  );
}

function NotableActivity({ data, window, onWindow, onPick }) {
  const items = data ? [
    { l: 'LARGEST OPEN-MARKET BUY', x: data.largestPurchase, sub: (x) => `${x.executive} · ${x.ticker}` },
    { l: 'LARGEST CEO BUY', x: data.largestCeoBuy, sub: (x) => `${x.executive} · ${x.ticker}` },
    { l: 'LARGEST CFO BUY', x: data.largestCfoBuy, sub: (x) => `${x.executive} · ${x.ticker}` },
    { l: 'MOST INSIDERS BUYING', x: data.mostInsidersBuying, sub: (x) => `${x.insiders} insiders · ${x.ticker}`, val: (x) => `${x.insiders}` },
    { l: 'LARGEST CLUSTER BUY', x: data.largestCluster, sub: (x) => `${x.insiders} insiders · ${x.ticker}` },
    // Score + band come straight from the server; the tile never derives either.
    //
    // ⚠️ WITHHELD WHEN GRADING IS BEHIND, RATHER THAN SHOWN AS CURRENT. "Highest conviction buy"
    // is a claim about the whole window, and it is false the moment part of that window has not
    // been scored — for fourteen days it named a two-week-old purchase as the best of a period
    // whose newest filings had never reached the engine. A NULL band could not be told apart from
    // an ungraded one, so the tile could not know. Now it can, and it stands down instead.
    ...(data.conviction && data.conviction.current === false ? [] : [
      { l: 'HIGHEST CONVICTION BUY', x: data.highestConviction, sub: (x) => `${x.executive} · ${x.ticker}`, val: (x) => `${x.conviction} · ${x.band}` },
    ]),
    { l: 'LARGEST OWNERSHIP INCREASE', x: data.largestOwnershipIncrease, sub: (x) => `${x.executive} · ${x.ticker}`, val: (x) => (x.pct != null ? fmtOwnershipPct(x.pct) : fmtBig(x.value)) },
  ].filter((i) => i.x) : [];
  return (
    // ⚠️ data-cp-noads — THE SEVEN CARDS GOOGLE WAS INSERTING INTO.
    //
    // Auto ads was placing 280px blocks inside this grid, between and inside the Notable Insider
    // Activity cards. Each card is one finding — a named executive, a ticker, a dollar value and a
    // window — so an advertisement wedged into the grid reads as part of the finding. The marker
    // covers the whole block, header toggle included, because the window control belongs to the
    // research too. See NO_ADS in lib/adsense.mjs.
    <div style={{ marginBottom: 20 }} {...NO_ADS}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.dim, letterSpacing: '0.8px' }}>NOTABLE INSIDER ACTIVITY</div>
        <WindowToggle value={window} onChange={onWindow} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(210px, 100%), 1fr))', gap: 10 }}>
        {items.map((it, i) => (
          <button key={i} onClick={() => onPick(it.x.ticker)} className="card-hov" style={{ textAlign: 'left', background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '12px 14px', cursor: 'pointer' }}>
            <div style={{ fontSize: 9, color: C.dim, letterSpacing: '0.5px', marginBottom: 5 }}>{it.l}</div>
            <div className="cp-num" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 18, fontWeight: 700, color: C.green }}>{it.val ? it.val(it.x) : fmtBig(it.x.value)}</div>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: 300, marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.sub(it.x)}</div>
          </button>
        ))}
      </div>
      {/* ⚠️ ONE LINE, AND ONLY WHEN IT IS TRUE. Silence when grading is current; a dated
          statement when it is not. Never a neutral placeholder score. */}
      {data?.conviction && data.conviction.current === false && data.conviction.gradedThrough && (
        <div style={{ marginTop: 8, fontSize: 11, color: C.dim, fontWeight: 300, lineHeight: 1.45 }}>
          Conviction scoring is currently behind — graded through {new Date(data.conviction.gradedThrough).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.
          {typeof data.conviction.pendingEligible === 'number' && data.conviction.pendingEligible > 0
            ? ` ${data.conviction.pendingEligible.toLocaleString()} newer purchase${data.conviction.pendingEligible === 1 ? '' : 's'} not yet scored.`
            : ''}
        </div>
      )}
    </div>
  );
}

// ⚠️ initialData IS THE SERVER'S RENDER OF THIS PAGE, NOT A HINT. app/insiders/page.jsx runs the
// SAME query this component's first fetch would have run — view 'latest', page 0, pageSize 50,
// through lib/insider-queries.mjs, which is where the route's own row rules now live — so the Form
// 4 table is IN the HTML before any JavaScript runs. Measured on production beforehand: 376 words
// and ZERO links to /ticker/ on the one page in the product whose entire subject is insider
// filings.
//
// ⚠️ IT CARRIES THE FREE-TIER CUTOFF, WHICH IS WHAT MAKES ONE SHARED COPY SAFE. The row list was
// never row-gated — "All paginated historical research is publicly available" — and what Pro buys
// is freshness, so cached public HTML is built with eodCutoffIso('free'). A Pro reader's own fetch
// replaces it with their fresher rows immediately after hydration, exactly as before.
// ⚠️ A DATE A MACHINE CAN READ, BESIDE THE ONE A PERSON READS.
//
// This room was measured with ZERO <time> elements against the homepage's twenty, on the one page
// in the product whose entire subject is dated SEC disclosures. The visible text is unchanged —
// still the filing date exactly as the table has always printed it — and the machine-readable
// instant now travels with it, which is what lets a crawler, an AI fetcher or a cached copy know
// WHEN the filing was made rather than inferring it from when the page was retrieved.
//
// ⚠️ THE ATTRIBUTE IS EMITTED ONLY WHEN WE ACTUALLY HAVE A DATE. isoOrNull returns null for an
// empty or unparseable value, and `undefined` makes React omit the attribute entirely rather than
// writing an empty one — the same rule StoryAge follows in cp-shared, for the same reason: an
// invented timestamp is worse than no timestamp.
function Filed({ d }) {
  const iso = isoOrNull(d);
  return iso ? <time dateTime={iso}>{d}</time> : <>{d}</>;
}

// ── THE DAY'S TOTALS, ON THE PAGE ──────────────────────────────────────────
//
// Rendered only when a day is selected, between the filters and the table. Every figure comes from
// the daily aggregate — one statement over the whole day — and never from the paginated rows below
// it, which is why this block and the table can both be read without reconciling them by hand.
//
// ⚠️ IT SAYS WHAT IT CANNOT SAY. Four disclosures appear here and only when they are true of this
// day: the dollars excluded by the price rule, the duplicate lines collapsed, the lines withheld
// by the free end-of-day cutoff, and the fact that a transaction date and a filing date are
// different things. Each one is a measured number, not a disclaimer.
function DailyPanel({ d, err, mode, basis, onPickDay, onShare, onBasis }) {
  if (err) {
    return (
      <div style={{background:C.redLight,border:`1px solid ${C.border}`,borderRadius:8,padding:"14px 16px",fontSize:12.5,color:C.redInk}}>
        The day&rsquo;s totals could not be loaded ({err}). The table below is unaffected.
      </div>
    );
  }
  if (!d) {
    return (
      <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,padding:"14px 16px",fontSize:12.5,color:C.muted}}>
        Counting the day&hellip;
      </div>
    );
  }
  const b = d.buys || {}, s = d.sells || {};
  const lines = (b.lines || 0) + (s.lines || 0);
  const refused = (b.irreconcilableLines || 0) + (b.unpricedLines || 0)
                + (s.irreconcilableLines || 0) + (s.unpricedLines || 0);
  const refusedUsd = (b.valueWithheld || 0) + (s.valueWithheld || 0);
  const basisWord = basis === 'filing' ? 'filed with the SEC on' : 'transacted on';
  const LBL = {fontFamily:"'DM Sans',sans-serif",fontSize:10,fontWeight:700,letterSpacing:"0.6px",color:C.dim};
  const tile = (label, side, tone) => (
    <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,padding:"12px 14px",
      borderLeft:`4px solid ${tone}`,minWidth:170,flex:"1 1 180px"}}>
      <div style={LBL}>{label}</div>
      <div className="cp-num" style={{fontFamily:"'DM Sans',sans-serif",fontSize:24,fontWeight:700,color:tone,marginTop:4}}>
        {fmtUsdD(side.reconciledValue)}
      </div>
      <div style={{fontSize:11.5,color:C.muted,marginTop:3}}>
        {plural(side.lines || 0, 'line')}
        {(side.lines || 0) !== (side.reconciledLines || 0) && <> &middot; {side.reconciledLines || 0} priced</>}
        {' '}&middot; {plural(side.companies || 0, 'company', 'companies')} &middot; {plural(side.insiders || 0, 'insider')}
      </div>
      <div style={{fontSize:11,color:C.dim,marginTop:2}}>{fmtSharesD(side.reconciledShares)} shares</div>
    </div>
  );
  return (
    <div data-cp-daily style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:8,padding:"14px 16px",display:"flex",flexDirection:"column",gap:12}}>
      <div style={{display:"flex",alignItems:"baseline",gap:10,flexWrap:"wrap"}}>
        <h2 style={{fontFamily:"'DM Sans',sans-serif",fontSize:14,fontWeight:700,color:C.ink,margin:0,letterSpacing:"0.3px"}}>
          {d.day ? `INSIDER ACTIVITY ${basisWord.toUpperCase()} ${dayLabel(d.day).toUpperCase()}` : 'NO DAY RESOLVED'}
        </h2>
        <span style={{fontSize:11,color:C.dim}}>
          {/* ⚠️ THE EASTERN CLOCK, SPELLED OUT. A reader in London choosing "today" needs to know
              which today, and so does anyone reading a screenshot of this. */}
          {DAY_MODE_LABEL[mode] || 'Selected date'} &middot; now {etClock()} ET on {dayLabel(d.etToday, {weekday:false})}
        </span>
        <button onClick={onShare} style={{marginLeft:"auto",background:C.green,color:"#fff",border:`1px solid ${C.green}`,
          borderRadius:6,padding:"8px 14px",fontSize:12.5,fontWeight:700,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>
          Share this day ↗
        </button>
      </div>

      {/* ── ⚠️ AN EMPTY DAY IS AN ANSWER, AND IT IS GIVEN AS ONE ─────────────────
          Measured on 2026-12-06, a Sunday: the Eastern date is 2026-12-06 and the newest filing
          day in the table is 2026-12-04, because EDGAR does not accept filings at the weekend.
          Relabelling Friday's filings as today's is the easy lie here, so the day the reader asked
          for keeps its own name and the latest day with activity is offered as a separate choice. */}
      {lines === 0 ? (
        <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:6,padding:"12px 14px",fontSize:12.5,color:C.text,lineHeight:1.65}}>
          <strong>No open-market insider transactions were {basisWord} {d.day ? dayLabel(d.day) : 'this date'}.</strong>{' '}
          {d.latestDayVisible && d.latestDayVisible !== d.day ? (
            <>The most recent day with activity is {dayLabel(d.latestDayVisible)}
              {' '}&mdash;{' '}
              <button onClick={() => onPickDay(d.latestDayVisible)}
                style={{background:"transparent",border:"none",color:C.green,textDecoration:"underline",cursor:"pointer",fontSize:12.5,fontFamily:"'DM Sans',sans-serif",padding:0}}>
                show that day instead
              </button>.
            </>
          ) : <>No later filing day is available.</>}
          {' '}SEC filing days are business days: a Saturday, a Sunday or a market holiday carries
          no Form 4 filings at all.
        </div>
      ) : (
        <>
          <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
            {tile('PURCHASES', b, C.green)}
            {tile('SALES', s, C.red)}
          </div>

          {/* The three one-click cuts, which are also the three share cards. */}
          <div style={{fontSize:12.5,color:C.text,lineHeight:1.7}}>
            {plural(lines, 'open-market transaction line')} from {plural((b.filings||0)+(s.filings||0), 'Form 4 filing')}.
            {' '}Dollar totals cover only the {(b.reconciledLines||0)+(s.reconciledLines||0)} lines whose
            price reconciles against the licensed session close.
            {refused > 0 && (
              <> {plural(refused, 'line')} {refused === 1 ? 'does' : 'do'} not, and {refused === 1 ? 'is' : 'are'} excluded
                from the totals &mdash; together {refused === 1 ? 'it claims' : 'they claim'} {fmtUsdD(refusedUsd)}, which is
                why the figure above is not a sum of the column.</>
            )}
            {d.collapsedLines > 0 && (
              <> {plural(d.collapsedLines, 'further line')} {d.collapsedLines === 1 ? 'is' : 'are'} an exact duplicate
                of another &mdash; the same insider, company, date, share count and value arriving under a second
                accession, which affiliated entities file routinely &mdash; and {d.collapsedLines === 1 ? 'is' : 'are'} counted
                once here while still appearing in the table below.</>
            )}
            {d.withheld > 0 && (
              <> {plural(d.withheld, 'transaction line')} filed that day {d.withheld === 1 ? 'is' : 'are'} not included:
                free access ends at the previous session close and most Form 4s are filed after the bell.</>
            )}
          </div>

          {/* ⚠️ TRADED AND FILED, AS TWO RANGES, BECAUSE THEY ARE TWO FACTS. */}
          <div style={{fontSize:11.5,color:C.muted}}>
            {basis === 'filing'
              ? <>All of these were filed on {dayLabel(d.day, {weekday:false})}; the transactions themselves
                  took place between {dayLabel(d.tradedRange?.first, {weekday:false}) || '—'} and {dayLabel(d.tradedRange?.last, {weekday:false}) || '—'}.</>
              : <>All of these were transacted on {dayLabel(d.day, {weekday:false})}; they were filed between
                  {' '}{dayLabel(d.filedRange?.first, {weekday:false}) || '—'} and {dayLabel(d.filedRange?.last, {weekday:false}) || '—'}.</>}
            {' '}
            <button onClick={() => onBasis(basis === 'filing' ? 'trade' : 'filing')}
              style={{background:"transparent",border:"none",color:C.green,textDecoration:"underline",cursor:"pointer",fontSize:11.5,fontFamily:"'DM Sans',sans-serif",padding:0}}>
              Switch to {basis === 'filing' ? 'transaction' : 'filing'} dates
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * ⚠️ THE 3,565 PER-COMPANY INSIDER PAGES HAD NO CRAWLED PARENT, AND THIS IS IT.
 *
 * Measured on production 2026-12-11 from the CDN request log: the real Googlebot fetches
 * /insiders TWICE A DAY and all 11,991 canonical ticker pages about ONCE A DAY between them.
 * /ticker/<sym>/insiders pages were reachable only from their own canonical ticker page, so the
 * deepest research on the site sat behind the slowest door. This block is the hub linking to the
 * pages it is the hub for — ordinary information architecture, not a link scheme.
 *
 * ⚠️ AND IT IS A SHORTLIST ON PURPOSE. The sitemap already DISCOVERED all 3,565 URLs; Google
 * fetched /sitemap-insiders.xml the day it was submitted. Discovery is not the constraint, the
 * crawl BUDGET is, and internal links do not enlarge a budget — they decide what it is spent on.
 * Linking all 3,565 here would spread that priority evenly and read as a dump; 120 ordered by
 * things a reader would actually sort by concentrates it on the deepest records.
 *
 * Counts are DOCUMENTS, not transaction rows — the distinction that overstated DELL by 12x on
 * 3,565 titles. See totals.documents in lib/ticker-insiders.mjs.
 */
function InsiderDirectory({ d }) {
  if (!d || (!d.recent?.length && !d.deepest?.length)) return null;
  const Row = ({ r, note }) => (
    <li style={{ margin: 0, padding: '6px 0', borderBottom: `1px solid ${C.line}`, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
      <a
        href={`/ticker/${encodeURIComponent(r.symbol)}/insiders`}
        style={{ color: C.ink, textDecoration: 'none', fontSize: 12, fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      >
        {r.name} <span style={{ color: C.muted, fontWeight: 400 }}>({r.symbol})</span>
      </a>
      <span style={{ fontSize: 11, color: C.muted, fontWeight: 300, whiteSpace: 'nowrap', flexShrink: 0 }}>{note(r)}</span>
    </li>
  );
  const List = ({ heading, blurb, rows, note }) => (
    <div style={{ flex: '1 1 320px', minWidth: 'min(280px, 100%)' }}>
      <h3 style={{ fontSize: 12, fontWeight: 700, color: C.ink, margin: '0 0 2px', letterSpacing: '0.2px' }}>{heading}</h3>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: 300, marginBottom: 6 }}>{blurb}</div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.map((r) => <Row key={r.symbol} r={r} note={note} />)}
      </ul>
    </div>
  );
  const filings = (n) => `${n.toLocaleString()} ${n === 1 ? 'filing' : 'filings'}`;
  return (
    <div className={NO_ADS} style={{ background: C.surface, border: `1px solid ${C.line}`, borderRadius: 8, padding: 16, marginTop: 16 }}>
      <h2 style={{ fontSize: 14, fontWeight: 700, color: C.ink, margin: '0 0 4px' }}>
        Insider filing histories by company
      </h2>
      <div style={{ fontSize: 12, color: C.muted, fontWeight: 300, lineHeight: 1.6, marginBottom: 12 }}>
        Each company below has a full Form 4 history page covering every transaction we hold, every
        reporting insider and a link to each original filing on sec.gov.{' '}
        {d.total.toLocaleString()} companies have enough of a record to justify one — at least 15
        reported transactions from 3 or more reporting insiders. These are the most recently active
        and the deepest.
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        <List
          heading="Most recent Form 4 activity"
          blurb="Newest filing on file first."
          rows={d.recent}
          note={(r) => `${filings(r.documents)} · ${r.lastFiling}`}
        />
        <List
          heading="Deepest filing records"
          blurb="Most distinct Form 4 documents on file."
          rows={d.deepest}
          note={(r) => `${filings(r.documents)} · ${r.insiders} insiders`}
        />
      </div>
    </div>
  );
}

export default function InsidersClient({ initialData = null, directory = null }) {
  const [data, setData] = useState(initialData);   // raw API payload (view-shaped)
  // ⚠️ NOT `useState(true)` WHEN THE SERVER ALREADY ANSWERED — a full table in hand, replaced by a
  // skeleton for the length of one fetch, is a visible regression paid for an invisible gain.
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(null);
  const [activeView, setActiveView] = useState('latest');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  // Conviction sorts on the SERVER: paging is server-side, so a client-side sort would
  // only reorder the current page and quietly lie about "highest conviction".
  const [convSort, setConvSort] = useState(false);
  // The transactions table's scroll box, and whether it currently overflows sideways.
  const [txBox, setTxBox] = useState(null);
  const txOverflows = useHOverflow(txBox);
  const [sortBy,  setSortBy]  = useState(null);
  const [sortDir, setSortDir] = useState('asc');
  const [days, setDays] = useState(0);          // 0 = any window (folded-in screener filter)
  const [minValue, setMinValue] = useState(0);  // 0 = any size
  const [lastUp, setLastUp] = useState(null);
  const [searchMode, setSearchMode] = useState('ticker'); // 'ticker' (drill-down) | 'name' (filter view)
  const [insiderCo, setInsiderCo] = useState('');         // company ticker pinned from the insider autocomplete
  const [intelWindow, setIntelWindow] = useState('30d');  // shared window for Pulse/Heatmap/Notable
  const [pulse, setPulse] = useState(null);
  const [heatmap, setHeatmap] = useState(null);
  const [notable, setNotable] = useState(null);
  const [heatMode, setHeatMode] = useState('net');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [intel, setIntel] = useState({ openMarket: false, ceocfo: false, cluster: false, firstbuy: false, tenb51: false, discretionary: false, highconv: false });
  const [role, setRole] = useState('');         // title bucket
  const [txn, setTxn] = useState('');           // transaction-type bucket
  const [sector, setSector] = useState('');     // sector filter (via screener_meta)
  const [maxPrice, setMaxPrice] = useState(0);  // share-price ceiling (penny = 5)
  const [dateBasis, setDateBasis] = useState('trade'); // window applies to trade or filing date
  const [maxDelay, setMaxDelay] = useState(0);  // filing-delay ceiling (days)
  // ── DAILY ACTIVITY ───────────────────────────────────────────────────────
  // null = the room's normal rolling-window behaviour, untouched. A string selects ONE day:
  // 'today' | 'yesterday' | 'latest' | an explicit yyyy-mm-dd from a shared link.
  const [dayMode, setDayMode] = useState(null);
  const [daily, setDaily] = useState(null);         // insiderDailyActivity payload
  const [dailyErr, setDailyErr] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareKind, setShareKind] = useState('both');
  const router = useRouter();
  /**
   * Open a row's ticker page — but only when the filer's symbol IS one.
   *
   * ⚠️ A FORM 4's TRADING-SYMBOL FIELD IS FREE TEXT, and 1,181 of 268,904 rows are not a symbol:
   * "Z AND ZG", "NYSE: VTEX", "GEF, GEF-B", "(CALX)", "ASX:LNW", "MOGA/MOGB". Each was routed
   * straight to /ticker/<raw>, where normalizeSymbol refuses it and the page answers 404 — a
   * clickable row that leads nowhere. resolveFilerSymbol owns the rule. Same fix, same reason, as
   * the 13F holdings rows.
   */
  const goTicker = (sym) => {
    if (!sym || sym === '?') return;
    const t = resolveFilerSymbol(sym);
    if (t) router.push(`/ticker/${encodeURIComponent(t)}`);
  };
  // Click an insider's name → pull up that exact person's trades (name + their company).
  const openInsider = (ins) => {
    if (!ins?.name) return;
    setSearchMode('name'); setSearch(ins.name); setDebouncedSearch(ins.name); setInsiderCo(ins.sym || '');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ⚠️ THE FIRST RUN MUST NOT RE-ENTER THE LOADING STATE, OR THE SERVER RENDER FLASHES AWAY.
  // The mount effect calls this immediately, and it announced itself by setting loading
  // unconditionally — which with server-rendered rows on screen swaps a populated table for a
  // skeleton while an identical fetch completes. Only the first run is special-cased; every view
  // change, search and page turn still shows that it is working.
  const serverRendered = useRef(!!initialData);
  /**
   * ── ⚠️ THE LAST RESPONSE TO ARRIVE IS NOT THE LAST REQUEST SENT ───────────
   *
   * Measured on production: opening /insiders?day=today&type=buys issued the two requests it
   * should have —
   *
   *     /api/insiders?limit=200&view=latest&page=0&pageSize=50              (the mount default)
   *     /api/insiders?limit=200&view=buying&day=today&dateField=filing&…    (the shared link)
   *
   * — and the page then showed fifty unfiltered rows under "Showing 1–50 of 195,300", on a Sunday,
   * beneath a panel correctly reading "no open-market insider transactions were filed". The
   * filtered query is FAST (a day with nothing in it counts to zero); the unfiltered one counts
   * 195,300 rows, so it finished second and its setData overwrote the right answer with the wrong
   * one. The network tab showed both requests correct, which is exactly why this was invisible.
   *
   * The race has always existed here — every filter change could lose to a slower predecessor —
   * but a shared link is the first thing that fires two requests of wildly different cost in the
   * same tick, and it made it reproducible. A sequence number is the whole fix: a response is
   * applied only if no newer request has been issued since it left.
   */
  const reqSeq = useRef(0);
  const loadData = useCallback(async ({ view, ticker, name }) => {
    const seq = ++reqSeq.current;
    const stale = () => seq !== reqSeq.current;
    if (serverRendered.current) serverRendered.current = false;
    else setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({ limit: '200' });
      if (ticker) { q.set('ticker', ticker); }
      else {
        q.set('view', view);
        if (name) q.set('name', name);
        if (name && insiderCo) q.set('co', insiderCo);   // pin to the exact person's company
        if (days > 0) q.set('days', String(days));
        // ⚠️ THE DAY GOES TO THE SERVER, NOT TO A .filter() ON WHAT CAME BACK. The route applies
        // it before LIMIT and recomputes the total, so the pagination and the count under a daily
        // heading describe the day rather than the fifty rows we happened to be holding.
        if (dayMode) q.set('day', dayMode);
        if (minValue > 0) q.set('minValue', String(minValue));
        if (maxPrice > 0) q.set('maxPrice', String(maxPrice));
        if (maxDelay > 0) q.set('maxDelay', String(maxDelay));
        if (role) q.set('role', role);
        if (txn) q.set('txn', txn);
        if (sector) q.set('sector', sector);
        if (dateBasis === 'filing') q.set('dateField', 'filing');
        for (const k of Object.keys(intel)) if (intel[k]) q.set(k, '1');
        if (convSort) q.set('sort', 'conviction');
        q.set('page', String(page));
        q.set('pageSize', String(pageSize));
      }
      const res = await fetch(`/api/insiders?${q.toString()}`);
      if (stale()) return;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (stale()) return;
      if (json.error) throw new Error(json.error);
      setData(json);
      setLastUp(new Date());
    } catch (e) {
      // ⚠️ A SUPERSEDED REQUEST MUST NOT REPORT ITS FAILURE EITHER. A 500 on an abandoned query
      // would otherwise replace the rows a newer, successful one had just put on screen.
      if (stale()) return;
      setError(e.message);
      setData(null);
    } finally {
      if (!stale()) setLoading(false);
    }
  }, [days, minValue, maxPrice, maxDelay, role, txn, sector, dateBasis, insiderCo, intel, page, pageSize, convSort, dayMode]);

  // Reset to page 0 whenever the filter set / view / search changes (so we never land on a stale page).
  useEffect(() => { setPage(0); }, [activeView, days, minValue, maxPrice, maxDelay, role, txn, sector, dateBasis, debouncedSearch, intel, pageSize, convSort, dayMode]);

  /**
   * SELECTING A DAY.
   *
   * ⚠️ IT SWITCHES THE BASIS TO FILED, AND THE ROOM'S DEFAULT IS TRADED. A Form 4 is due two
   * business days after the transaction, so "today" by TRANSACTION date is a set that mostly has
   * not been filed yet and keeps growing for two more days — measured on 2026-12-04, 473 lines
   * were filed and 45 were traded that day. A reader asking what happened today is asking what
   * was disclosed today, and a daily post that moves after publication is worse than no post.
   * Flipping back to Traded is one click and is a legitimately different question.
   *
   * ⚠️ AND IT CLEARS THE ROLLING WINDOW. "Last 7 days" and "on this one day" are contradictory
   * instructions; leaving both set would silently intersect them.
   */
  const pickDay = useCallback((mode) => {
    setDayMode(mode);
    if (mode) { setDateBasis(DAILY_DEFAULT_BASIS); setDays(0); }
    setSearch(''); setDebouncedSearch(''); setInsiderCo('');
  }, []);

  /** A day + a transaction type in one click — the three views the daily workflow is built on. */
  const pickDailyView = useCallback((mode, view) => {
    pickDay(mode);
    setActiveView(view);
  }, [pickDay]);

  // ── THE DAY'S TOTALS ─────────────────────────────────────────────────────
  // Fetched separately from the rows, because it is a different question: the rows are a page of
  // a day and this is the whole of it. Refetched when the day or the date basis changes, and NOT
  // when the page turns — turning a page does not change what the day held.
  useEffect(() => {
    if (!dayMode) { setDaily(null); setDailyErr(null); return undefined; }
    let alive = true;
    (async () => {
      try {
        const q = new URLSearchParams({ view: 'daily', day: dayMode });
        if (dateBasis === 'filing') q.set('dateField', 'filing');
        const r = await fetch(`/api/insiders?${q.toString()}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        if (j.error) throw new Error(j.error);
        if (alive) { setDaily(j); setDailyErr(null); }
      } catch (e) { if (alive) { setDaily(null); setDailyErr(e.message); } }
    })();
    return () => { alive = false; };
  }, [dayMode, dateBasis]);

  /**
   * ── THE URL CARRIES THE DAY, SO A LINK REPRODUCES THE RESEARCH ───────────
   *
   * ⚠️ replace, NOT push: the chips are filters, not pages, and pushing would bury the back button
   * under one entry per click.
   *
   * ⚠️ AND NO INDEXABLE PAGE IS CREATED BY ANY OF THIS. /insiders declares a self-canonical to the
   * bare path in its server metadata, so every one of these query strings resolves to the one
   * canonical URL — which is the documented way to have shareable state without minting a thin
   * indexable page per date. The server component never reads searchParams, so the HTML a crawler
   * is served is identical whatever is in the query string, and the route stays statically
   * regenerated rather than becoming dynamic.
   */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const q = new URLSearchParams();
    if (dayMode) q.set('day', dayMode);
    if (dayMode && (activeView === 'buying' || activeView === 'selling')) {
      q.set('type', activeView === 'buying' ? 'buys' : 'sells');
    }
    if (dayMode && dateBasis === 'trade') q.set('basis', 'trade');
    const next = q.toString() ? `/insiders?${q.toString()}` : '/insiders';
    if (`${window.location.pathname}${window.location.search}` !== next) {
      router.replace(next, { scroll: false });
    }
  }, [dayMode, activeView, dateBasis, router]);

  /**
   * ⚠️ READ ONCE, FROM window.location, AND DELIBERATELY NOT FROM useSearchParams. That hook
   * requires a Suspense boundary at build time and opts the route out of the static shell this
   * page was explicitly converted TO — /insiders is regenerated every 300s and serves its first
   * screen from the edge. A one-shot read in a mount effect is client-only and costs the static
   * render nothing.
   */
  const bootedUrl = useRef(false);
  useEffect(() => {
    if (bootedUrl.current || typeof window === 'undefined') return;
    bootedUrl.current = true;
    const p = new URLSearchParams(window.location.search);
    const d = (p.get('day') || '').trim();
    if (!d) return;
    const ok = DAY_MODES.includes(d) || /^\d{4}-\d{2}-\d{2}$/.test(d);
    if (!ok) return;
    setDayMode(d);
    setDays(0);
    setDateBasis(p.get('basis') === 'trade' ? 'trade' : DAILY_DEFAULT_BASIS);
    const t = p.get('type');
    if (t === 'buys') { setActiveView('buying'); setShareKind('buys'); }
    else if (t === 'sells') { setActiveView('selling'); setShareKind('sells'); }
    else setActiveView('latest');
  }, []);

  // Debounce raw search → debouncedSearch
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim().toUpperCase()), 400);
    return () => clearTimeout(t);
  }, [search]);

  // Discovery/intelligence sections (Pulse / Heatmap / Notable) — refetch on window change.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [p, h, n] = await Promise.all([
          fetch(`/api/insiders?view=pulse&window=${intelWindow}`).then((r) => r.ok ? r.json() : null),
          fetch(`/api/insiders?view=heatmap&window=${intelWindow}`).then((r) => r.ok ? r.json() : null),
          fetch(`/api/insiders?view=notable&window=${intelWindow}`).then((r) => r.ok ? r.json() : null),
        ]);
        if (alive) { setPulse(p); setHeatmap(h); setNotable(n); }
      } catch { /* non-fatal */ }
    })();
    return () => { alive = false; };
  }, [intelWindow]);

  // Fetch: a TICKER search drills into that symbol; a NAME search filters the active view; else the view.
  useEffect(() => {
    if (debouncedSearch && searchMode === 'ticker') loadData({ ticker: debouncedSearch });
    else if (debouncedSearch && searchMode === 'name') loadData({ view: 'latest', name: debouncedSearch });
    else loadData({ view: activeView });
  }, [debouncedSearch, searchMode, activeView, loadData]);

  const selectView = (key) => { setSearch(''); setDebouncedSearch(''); setInsiderCo(''); setActiveView(key); };
  const clearSearch = () => { setSearch(''); setDebouncedSearch(''); setInsiderCo(''); };
  const refresh = () => {
    if (debouncedSearch && searchMode === 'ticker') loadData({ ticker: debouncedSearch });
    else if (debouncedSearch && searchMode === 'name') loadData({ view: 'latest', name: debouncedSearch });
    else loadData({ view: activeView });
  };
  const onSearchKeyDown = (e) => { if (e.key === 'Enter') setDebouncedSearch(search.trim().toUpperCase()); };
  const handleSort = (col) => {
    if (sortBy === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortBy(col); setSortDir('asc'); }
  };

  const isTradeView = data && Array.isArray(data.trades);
  const isCluster   = data?.view === 'cluster_buys';
  const isTrends    = data?.view === 'trends';
  const searching   = !!debouncedSearch;

  // Build + sort rows for trade views
  let rows = isTradeView ? data.trades.map(mapRow) : [];
  if (isTradeView && sortBy) {
    const dir = sortDir === 'asc' ? 1 : -1;
    if (sortBy === 'TICKER')      rows = [...rows].sort((a,b)=>dir*(a.sym||'').localeCompare(b.sym||''));
    else if (sortBy === 'DATE')   rows = [...rows].sort((a,b)=>dir*(a.filed||'').localeCompare(b.filed||''));
    else if (sortBy === 'VALUE')  { const nz=rows.filter(r=>r.valueNum>0),z=rows.filter(r=>!(r.valueNum>0)); nz.sort((a,b)=>dir*(a.valueNum-b.valueNum)); rows=[...nz,...z]; }
    else if (sortBy === 'SHARES') { const nz=rows.filter(r=>r.shares>0),z=rows.filter(r=>!(r.shares>0)); nz.sort((a,b)=>dir*(a.shares-b.shares)); rows=[...nz,...z]; }
  }

  // Server-side gate: signed-out → lockedCount>0 (preview rows only); signed-in → 0/absent.
  const lockedCount = data?.lockedCount || 0;

  const timeStr = lastUp ? lastUp.toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit",timeZone:"America/New_York"}) : "--:--";

  return (
    <div style={{fontFamily:"'DM Sans',sans-serif",background:C.bg,color:C.text,minHeight:"100vh"}}>
      <BrandStyles/>
      <style>{`
        @keyframes cp-pulse{0%,100%{opacity:1}50%{opacity:0.2}}
        @keyframes cp-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
        .nbtn{text-decoration:none}.nbtn:hover{color:#FFFFFF!important}
        .row-hov:hover{background:${C.surface}!important;cursor:pointer}
        .ins-name:hover{color:${C.green}!important;text-decoration:underline}
        .cat:hover{border-color:${C.green}!important}
        /* Sector header strip. Base rule = the existing treatment, which is what DARK mode keeps.
           The app stamps data-theme only for an explicit choice and has no prefers-color-scheme rules,
           so :not([data-theme="dark"]) is exactly light mode — and it out-specifies the base rule.
           Done in CSS, not via useTheme(), because that hook initialises to "light" and syncs in an
           effect, which would flash this strip dark-green for a frame in dark mode. */
        .cp-sec-hd{background:${C.surface};color:${C.dim}}
        :root:not([data-theme="dark"]) .cp-sec-hd{background:#1E5C38;color:#FFFFFF}
        /* The bounded table viewport. Its scrollbars are drawn rather than left as auto-hiding
           overlays, because the horizontal one is also the signal that the table continues past
           VALUE — a trader who cannot see it has no reason to look for the columns behind it. */
        .cp-tscroll{scrollbar-width:auto;scrollbar-color:${C.dim} ${C.surface}}
        .cp-tscroll::-webkit-scrollbar{height:12px;width:12px}
        .cp-tscroll::-webkit-scrollbar-track{background:${C.surface}}
        .cp-tscroll::-webkit-scrollbar-thumb{background:${C.dim};border-radius:6px;border:2px solid ${C.surface}}
        .cp-tscroll::-webkit-scrollbar-thumb:hover{background:${C.green}}
        .cp-tscroll::-webkit-scrollbar-corner{background:${C.surface}}
        *{box-sizing:border-box}
      `}</style>

      {/* NAV */}
      <TopNav active="Insiders"/>

      {/* PAGE HEADER */}
      <div style={{background:C.white,borderBottom:`1px solid ${C.border}`,padding:"20px 24px"}}>
        <div style={{maxWidth:1380,margin:"0 auto",display:"flex",justifyContent:"space-between",alignItems:"flex-end",flexWrap:"wrap",gap:12}}>
          <div>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
              <Dot/><span style={{fontFamily:"'DM Sans',sans-serif",fontSize:10,color:C.muted,letterSpacing:"1px"}}>FORM 4 · SEC EDGAR</span>
            </div>
            <h1 style={{fontFamily:"'Cormorant Garamond',serif",fontSize:32,fontWeight:600,color:C.ink,margin:"0 0 4px",letterSpacing:"-0.5px"}}>Free insider trading tracker: SEC Form 4</h1>
            <p style={{fontSize:13,color:C.muted,margin:0,fontWeight:300}}>Track company insider stock purchases and sales for free using SEC Form 4. Review transaction codes, trade and filing dates, reported amounts and original filings; grants and exercises are not cash purchases. Public filing freshness depends on access. <a href="/research" style={{color:C.green}}>Read the Form 4 methodology</a>. <a href="/research/research-platforms#insider" style={{color:C.green}}>Compare insider purchase trackers</a>.</p>
          </div>
          {/* ⚠️ THE BUYS / SELLS COUNTERS ARE GONE. They counted the rows on the CURRENT PAGE of the
              current view, so "6 BUYS" meant six on this screen rather than six anywhere — a number
              that changed with pagination and with the category chip, next to a heading that reads
              like a market-wide summary. The Insider Market Pulse below answers that question
              properly, over a stated window. Two numbers that disagree is worse than one. */}
          <div style={{display:"flex",gap:12,alignItems:"center",marginLeft:"auto"}}>
            <div className="cp-num" style={{fontFamily:"'DM Sans',sans-serif",fontSize:10,color:C.dim}}>
              Updated {timeStr} ET
              <button onClick={refresh} style={{background:"transparent",border:"none",color:C.green,cursor:"pointer",fontSize:12,marginLeft:8,fontFamily:"'DM Sans',sans-serif"}}>↻</button>
            </div>
          </div>
        </div>
      </div>

      {/* ── ⚠️ THE TWO RESEARCH PAGES, AS LINKS, BECAUSE THE CATEGORY CHIPS ARE NOT LINKS ────
          CATEGORIES above are client state: clicking "CLUSTER BUYS" changes a React variable and
          the URL never moves. So /insiders/cluster-buys shipped into the sitemap with NOTHING on
          the site linking to it — an orphan, reachable only by a crawler that reads sitemaps and
          with no internal signal of its own. These are real anchors in the server-rendered HTML,
          in the one place a reader looking for either dataset would look, and they are the only
          two sub-pages that exist: a link per category is how a room becomes forty pages. */}
      <div style={{maxWidth:1380,margin:"0 auto",padding:"16px 24px 0",display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}>
        <span style={{fontFamily:"'DM Sans',sans-serif",fontSize:10,fontWeight:700,color:C.dim,letterSpacing:"0.6px"}}>RESEARCH PAGES</span>
        <a href="/insiders/ceo-cfo-buying" style={{fontSize:12,color:C.green,textDecoration:"none",border:`1px solid ${C.border}`,borderRadius:5,padding:"5px 10px",background:C.white}}>
          CEO and CFO purchases →
        </a>
        <a href="/insiders/cluster-buys" style={{fontSize:12,color:C.green,textDecoration:"none",border:`1px solid ${C.border}`,borderRadius:5,padding:"5px 10px",background:C.white}}>
          Insider cluster buys →
        </a>
      </div>

      {/* DISCOVERY → INTELLIGENCE (above the existing research layer) */}
      <div style={{maxWidth:1380,margin:"0 auto",padding:"18px 24px 0"}}>
        <MarketPulse data={pulse} window={intelWindow} onWindow={setIntelWindow} />
        <Heatmap data={heatmap} window={intelWindow} onWindow={setIntelWindow} mode={heatMode} onMode={setHeatMode} onPick={goTicker} />
        <NotableActivity data={notable} window={intelWindow} onWindow={setIntelWindow} onPick={goTicker} />
        {/* ⚠️ THE DESIGNATED PLACEMENT ON THIS PAGE: after the Notable Activity block has finished
            and before the tables begin. A complete section has ended and the next has not started,
            so there is no finding to interrupt — which is the whole rule. It renders nothing until a
            real ad unit id exists; no placeholder, no reserved gap. */}
        <AdSlot placement="inContent" minHeight={100} />
      </div>

      {/* CONTROLS: search + category grid */}
      <div style={{maxWidth:1380,margin:"0 auto",padding:"16px 24px 0",display:"flex",flexDirection:"column",gap:14}}>
        {/* ── ⚠️ DAILY ACTIVITY: A DAY IS NOT A WINDOW, SO IT IS NOT A FOURTH WINDOW CHIP ──────
            The WINDOW row below is a rolling look-back — "the last 7 days" — and this is a single
            calendar day with its own totals, its own share card and its own URL. Putting "Today"
            in that row would have read as 1d and silently intersected with it. Selecting a day
            here clears the window, for the same reason.

            The three buttons on the right are the whole daily workflow in one click each: open the
            page, pick buys or sells, press Share. */}
        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",background:C.white,
          border:`1px solid ${C.border}`,borderRadius:8,padding:"10px 12px"}}>
          <span style={{fontFamily:"'DM Sans',sans-serif",fontSize:10,fontWeight:700,color:C.dim,letterSpacing:"0.6px"}}>DAY</span>
          {DAY_MODES.map(k=>{
            const active = dayMode === k;
            return (
              <button key={k} onClick={()=>pickDay(active ? null : k)}
                style={{background:active?C.green:C.white,color:active?'#fff':C.muted,
                  border:`1px solid ${active?C.green:C.border}`,borderRadius:5,padding:"6px 11px",
                  fontSize:11.5,fontWeight:600,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>
                {DAY_MODE_LABEL[k]}
              </button>
            );
          })}
          {/* An explicit date arrives from a shared link and is not one of the three modes; it gets
              its own chip rather than leaving the row looking as though nothing were selected. */}
          {dayMode && !DAY_MODES.includes(dayMode) && (
            <span style={{background:C.green,color:"#fff",borderRadius:5,padding:"6px 11px",fontSize:11.5,fontWeight:600}}>
              {dayLabel(dayMode, {weekday:false})}
            </span>
          )}
          {dayMode && (
            <button onClick={()=>pickDay(null)}
              style={{background:"transparent",border:"none",color:C.muted,fontSize:11.5,cursor:"pointer",fontFamily:"'DM Sans',sans-serif",textDecoration:"underline"}}>
              clear
            </button>
          )}
          <span style={{fontFamily:"'DM Sans',sans-serif",fontSize:10,fontWeight:700,color:C.dim,letterSpacing:"0.6px",marginLeft:10}}>DAILY VIEW</span>
          {[
            {k:'buying', l:"Today's buys",    kind:'buys'},
            {k:'selling',l:"Today's sells",   kind:'sells'},
            {k:'latest', l:"Today's activity",kind:'both'},
          ].map(o=>{
            const active = dayMode === 'today' && activeView === o.k;
            return (
              <button key={o.k} onClick={()=>{ pickDailyView('today', o.k); setShareKind(o.kind); }}
                style={{background:active?C.selBg:C.white,color:active?C.selFg:C.text,
                  border:`1px solid ${active?C.selBg:C.border}`,borderRadius:5,padding:"6px 11px",
                  fontSize:11.5,fontWeight:600,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>
                {o.l}
              </button>
            );
          })}
          {/* ⚠️ ALWAYS VISIBLE, EVEN WITH NO DAY SELECTED, and it selects one rather than being
              disabled. A disabled Share button teaches a reader nothing; this one opens the card
              for the latest filing day, which is what somebody pressing it wants. */}
          <button onClick={()=>{ if (!dayMode) pickDay('latest'); setShareOpen(true); }}
            style={{marginLeft:"auto",background:C.green,color:"#fff",border:`1px solid ${C.green}`,
              borderRadius:6,padding:"7px 14px",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>
            Share ↗
          </button>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          {/* Ticker vs Insider-name search mode */}
          <div style={{display:"inline-flex",border:`1px solid ${C.border}`,borderRadius:5,overflow:"hidden"}}>
            {[{k:'ticker',l:'Ticker'},{k:'name',l:'Insider'}].map(o=>(
              <button key={o.k} onClick={()=>{ setSearchMode(o.k); setSearch(''); setDebouncedSearch(''); setInsiderCo(''); }}
                style={{background:searchMode===o.k?C.green:C.white,color:searchMode===o.k?'#fff':C.muted,border:"none",padding:"8px 12px",fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>{o.l}</button>
            ))}
          </div>
          {searchMode === 'name' ? (
            <EntitySearch
              endpoint="/api/insiders?ac="
              placeholder="Search insider name (e.g., Huang)…"
              width={320}
              onSelect={(m) => { setSearch(m.executive); setDebouncedSearch(m.executive); setInsiderCo(m.ticker || ''); }}
              renderRow={(m) => (
                <>
                  <TickerLogo symbol={m.ticker} size={22} />
                  <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: C.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.executive}</span>
                    <span style={{ fontSize: 11, color: C.muted, fontWeight: 300, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.ticker} · {m.title || 'insider'}</span>
                  </span>
                  <span style={{ marginLeft: 'auto', fontSize: 10, color: C.dim, flexShrink: 0, whiteSpace: 'nowrap' }}>{m.trades} filings</span>
                </>
              )}
            />
          ) : (
            <input value={search} onChange={(e)=>setSearch(e.target.value)} onKeyDown={onSearchKeyDown}
              placeholder="Search ticker (e.g., AAPL)"
              style={{width:"100%",maxWidth:280,background:C.white,border:`1px solid ${C.border}`,color:C.text,padding:"8px 12px",borderRadius:5,fontSize:12,fontFamily:"'DM Sans',sans-serif",outline:"none"}}/>
          )}
          {searching && (
            <span style={{display:"inline-flex",alignItems:"center",gap:8,background:C.greenLight,border:`1px solid ${C.greenBorder}`,borderRadius:5,padding:"6px 12px",fontFamily:"'DM Sans',sans-serif",fontSize:12,color:C.green}}>
              {searchMode === 'name' ? `Insider: ${debouncedSearch}` : debouncedSearch}
              <button onClick={clearSearch} style={{background:"transparent",border:"none",color:C.green,cursor:"pointer",fontWeight:700}}>✕</button>
              <span style={{color:C.muted,fontWeight:400}}>{searchMode === 'name' ? 'all transactions' : `back to ${VIEW_LABEL[activeView]}`}</span>
            </span>
          )}
          {/* Folded-in screener filters: window + min transaction size (apply to trade views) */}
          <div style={{display:"flex",alignItems:"center",gap:6,marginLeft:"auto",flexWrap:"wrap"}}>
            <span style={{fontFamily:"'DM Sans',sans-serif",fontSize:10,color:C.dim,letterSpacing:"0.5px"}}>WINDOW</span>
            {[{k:0,l:'Any'},{k:7,l:'7d'},{k:30,l:'30d'},{k:90,l:'90d'}].map(o=>{
              const active=days===o.k;
              return <button key={o.k} onClick={()=>setDays(o.k)} style={{background:active?C.green:C.white,color:active?'#fff':C.muted,border:`1px solid ${active?C.green:C.border}`,borderRadius:5,padding:"5px 9px",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>{o.l}</button>;
            })}
            <span style={{fontFamily:"'DM Sans',sans-serif",fontSize:10,color:C.dim,letterSpacing:"0.5px",marginLeft:6}}>SIZE</span>
            {[{k:0,l:'Any'},{k:25000,l:'$25K+'},{k:100000,l:'$100K+'},{k:1000000,l:'$1M+'}].map(o=>{
              const active=minValue===o.k;
              return <button key={o.k} onClick={()=>setMinValue(o.k)} style={{background:active?C.green:C.white,color:active?'#fff':C.muted,border:`1px solid ${active?C.green:C.border}`,borderRadius:5,padding:"5px 9px",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>{o.l}</button>;
            })}
          </div>
        </div>

        {/* Advanced filters: role · transaction type · price · filing delay · date basis */}
        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          <select value={role} onChange={(e)=>setRole(e.target.value)} style={SEL_STYLE}>
            <option value="">All roles</option>
            <option value="ceo">CEO</option><option value="cfo">CFO</option><option value="coo">COO</option>
            <option value="president">President</option><option value="chairman">Chairman</option>
            <option value="director">Director</option><option value="vp">VP</option><option value="tenpct">10% Owner</option>
          </select>
          <select value={txn} onChange={(e)=>setTxn(e.target.value)} style={SEL_STYLE}>
            <option value="">All types</option>
            <option value="purchase">Purchase (P)</option><option value="sale">Sale (S)</option>
            <option value="grant">Grant / Award (A)</option><option value="gift">Gift (G)</option>
            <option value="tax">Tax (F)</option><option value="exercise">Option Exercise (M)</option>
            <option value="conversion">Conversion (C)</option>
          </select>
          <select value={sector} onChange={(e)=>setSector(e.target.value)} style={SEL_STYLE}>
            <option value="">All sectors</option>
            {["Technology","Healthcare","Financial Services","Consumer Cyclical","Consumer Defensive","Industrials","Energy","Basic Materials","Real Estate","Utilities","Communication Services"].map(s=>(
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <span style={LBL_STYLE}>PRICE</span>
          {[{k:0,l:'Any'},{k:5,l:'Penny <$5'},{k:20,l:'<$20'}].map(o=>(
            <button key={o.k} onClick={()=>setMaxPrice(o.k)} style={bandBtn(maxPrice===o.k)}>{o.l}</button>
          ))}
          <span style={LBL_STYLE}>DELAY</span>
          {[{k:0,l:'Any'},{k:2,l:'≤2d'},{k:45,l:'≤45d'}].map(o=>(
            <button key={o.k} onClick={()=>setMaxDelay(o.k)} style={bandBtn(maxDelay===o.k)}>{o.l}</button>
          ))}
          <span style={LBL_STYLE}>WINDOW BY</span>
          {[{k:'trade',l:'Traded'},{k:'filing',l:'Filed'}].map(o=>(
            <button key={o.k} onClick={()=>setDateBasis(o.k)} style={bandBtn(dateBasis===o.k)}>{o.l}</button>
          ))}
        </div>

        {/* Intelligence filters (additive toggles — existing controls above are untouched) */}
        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          <span style={{...LBL_STYLE,marginLeft:0}}>INTEL</span>
          {[{k:'openMarket',l:'Open Market'},{k:'ceocfo',l:'CEO / CFO'},{k:'cluster',l:'Cluster Buys'},{k:'firstbuy',l:'First Buy'},{k:'tenb51',l:'10b5-1'},{k:'discretionary',l:'Discretionary'},{k:'highconv',l:'High Conviction'}].map(o=>(
            <button key={o.k} onClick={()=>setIntel(s=>({...s,[o.k]:!s[o.k]}))} style={bandBtn(intel[o.k])}>{o.l}</button>
          ))}
        </div>

        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(min(150px, 100%), 1fr))",gap:10}}>
          {CATEGORIES.map(cat => {
            const active = !searching && activeView === cat.key;
            return (
              <button key={cat.key} className="cat" onClick={()=>selectView(cat.key)}
                style={{textAlign:"left",background:active?C.green:C.white,border:`1px solid ${active?C.green:C.border}`,borderRadius:8,padding:"12px 14px",cursor:"pointer",transition:"all 0.15s"}}>
                <div style={{fontFamily:"'DM Sans',sans-serif",fontSize:12,fontWeight:600,letterSpacing:"0.5px",color:active?"#fff":C.ink}}>{cat.label}</div>
                <div style={{fontFamily:"'DM Sans',sans-serif",fontSize:10,marginTop:3,color:active?"rgba(255,255,255,0.8)":C.dim}}>{cat.sub}</div>
              </button>
            );
          })}
        </div>

        {/* The day's totals sit between the filters that chose the day and the rows that sample it,
            which is the only place a reader can compare them without scrolling. */}
        {dayMode && (
          <DailyPanel d={daily} err={dailyErr} mode={dayMode} basis={dateBasis}
            onPickDay={pickDay} onBasis={setDateBasis} onShare={()=>setShareOpen(true)} />
        )}
      </div>

      {shareOpen && (
        <InsiderShareCard data={daily} kind={shareKind} onClose={()=>setShareOpen(false)} />
      )}

      {/* MAIN PANEL */}
      <div style={{maxWidth:1380,margin:"16px auto",padding:"0 24px 40px"}}>
        {error ? (
          <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,padding:"40px 16px",textAlign:"center",color:C.red,fontSize:13}}>Failed to load: {error}</div>
        ) : loading ? (
          <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,padding:16}}>
            {Array(8).fill(0).map((_,i)=><Skel key={i} h={16} mb={10}/>)}
          </div>
        ) : isTrends ? (
          /* ── TRENDS ── */
          <div style={{display:"flex",flexDirection:"column",gap:16}}>
            <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,padding:"16px 18px"}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
                <span style={{fontSize:13,fontWeight:600,color:C.ink}}>Buy / Sell sentiment · 90 days</span>
                <span style={{fontFamily:"'DM Sans',sans-serif",fontSize:10,color:C.dim}}>
                  <span style={{color:C.greenMid}}>■</span> buys&nbsp;&nbsp;<span style={{color:C.red}}>■</span> sells
                </span>
              </div>
              <SentimentChart data={data.sentiment}/>
            </div>
            <div {...NO_ADS} style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,overflow:"hidden"}}>
              <div style={{padding:"10px 16px",borderBottom:`1px solid ${C.border}`,background:C.surface,fontSize:12,fontWeight:600,color:C.ink}}>Trending tickers · last 7 days</div>
              {(data.trending||[]).map((t,i)=>(
                <div key={i} className="row-hov" onClick={()=>goTicker(t.ticker)} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"11px 16px",borderBottom:i<data.trending.length-1?`1px solid ${C.surface}`:"none"}}>
                  <div style={{display:"flex",gap:12,alignItems:"baseline"}}>
                    <TickerLink symbol={t.ticker} style={{display:"inline-flex",alignItems:"center",gap:8,minWidth:64}}><TickerLogo symbol={t.ticker} size={18}/><span className="cp-tkr" style={{fontFamily:"'DM Sans',sans-serif",fontSize:13,fontWeight:700,color:C.green}}>{t.ticker}</span></TickerLink>
                    <span style={{fontSize:12,color:C.muted,maxWidth:320,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{decodeEntities(t.company||'')}</span>
                  </div>
                  <div className="cp-num" style={{fontFamily:"'DM Sans',sans-serif",fontSize:12}}>
                    <span style={{color:C.text}}>{t.trades} filings</span>
                    <span style={{color:C.green,marginLeft:10}}>{t.buys}B</span>
                    <span style={{color:C.red,marginLeft:6}}>{t.sells}S</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : isCluster ? (
          /* ── CLUSTER BUYS ── */
          <div {...NO_ADS} style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,overflow:"hidden"}}>
            <div style={{overflowX:"auto"}}>
            <table style={{width:"100%",borderCollapse:"collapse"}}>
              <thead><tr style={{background:C.surface,borderBottom:`1px solid ${C.border}`}}>
                {["Ticker","Company","Buyers","Trades","Total $","Window"].map((h,i)=>(
                  <th key={h} style={{padding:"10px 16px",textAlign:i>=2&&i<=4?"right":"left",fontFamily:"'DM Sans',sans-serif",fontSize:9,color:C.dim,letterSpacing:"0.8px",fontWeight:400}}>{h.toUpperCase()}</th>
                ))}
              </tr></thead>
              <tbody>
                {(data.clusters||[]).length===0 ? (
                  <tr><td colSpan={6} style={{padding:"40px 16px",textAlign:"center",color:C.muted,fontSize:13}}>No clusters (3+ insiders buying the same ticker within 30 days) right now.</td></tr>
                ) : data.clusters.map((c,i)=>(
                  <tr key={i} className="row-hov" onClick={()=>goTicker(c.ticker)} style={{borderBottom:i<data.clusters.length-1?`1px solid ${C.surface}`:"none",borderLeft:`3px solid ${C.green}`}}>
                    <td className="cp-tkr" style={{padding:"13px 16px",fontFamily:"'DM Sans',sans-serif",fontSize:13,fontWeight:700,color:C.green}}><TickerLink symbol={c.ticker} style={{display:"flex",alignItems:"center",gap:8}}><TickerLogo symbol={c.ticker} size={18}/>{c.ticker}</TickerLink></td>
                    <td style={{padding:"13px 16px",fontSize:13,color:C.text,maxWidth:260,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{decodeEntities(c.company||'')}</td>
                    <td className="cp-num" style={{padding:"13px 16px",textAlign:"right",fontFamily:"'DM Sans',sans-serif",fontSize:14,fontWeight:700,color:C.green}}>{c.buyers}</td>
                    <td className="cp-num" style={{padding:"13px 16px",textAlign:"right",fontFamily:"'DM Sans',sans-serif",fontSize:13,color:C.text}}>{c.trades}</td>
                    <td className="cp-num" style={{padding:"13px 16px",textAlign:"right",fontFamily:"'DM Sans',sans-serif",fontSize:13,fontWeight:600,color:C.text}}>{fmtMoney(c.totalValue)}</td>
                    <td className="cp-num" style={{padding:"13px 16px",fontFamily:"'DM Sans',sans-serif",fontSize:11,color:C.dim,whiteSpace:"nowrap"}}>{c.firstBuy} → {c.lastBuy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        ) : (
          /* ── TRADE ROWS (row views + ticker drill-down) ── */
          <>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10,fontSize:12,color:C.dim,fontFamily:"'DM Sans',sans-serif"}}>
              {searching ? `${rows.length} filings for ${debouncedSearch}` : `${VIEW_LABEL[activeView]} · ${rows.length} filings`}
            </div>
            {/* WHEN THE TABLE IS WIDER THAN THE WORKSPACE, THE TABLE BECOMES THE SCROLL VIEWPORT.
                The columns declare 1326px. Open the Tape on the left and a dock on the right and the
                shell keeps 852px, so VALUE and CONVICTION are off the right edge — and a scroll box
                that is as tall as the whole filings list puts its horizontal scrollbar at the bottom
                of that list, hundreds of pixels below the fold, which is where the previous attempt
                left it. Measured on production: box 798px, table 1326px, scrollbar 1438px below the
                viewport in one state and stranded under the locked-rows teaser in another.

                So the box is given a height of its own. Its horizontal scrollbar then sits at the
                bottom of the TABLE the trader is looking at, on screen the whole time, and the
                header is sticky inside it so the columns stay labelled while scrolling. Header and
                rows are one <table>, so they cannot drift apart horizontally by construction.

                All of this applies ONLY while the table actually overflows. With the docks closed it
                fits (1330px of workspace), nothing is bounded, and the page is exactly as before. */}
            <div {...NO_ADS} style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,overflow:"hidden"}}>
              <div ref={setTxBox} className={txOverflows ? "cp-tscroll" : undefined}
                style={{overflow:txOverflows?"auto":"visible",overflowX:"auto",maxWidth:"100%",
                  maxHeight:txOverflows?"calc(100vh - 150px)":undefined,
                  minHeight:txOverflows?360:undefined}}>
              <table style={{width:"100%",minWidth:INSIDER_TX_MIN_WIDTH,borderCollapse:"collapse",tableLayout:"fixed"}}>
                <colgroup>{INSIDER_TX_COLUMNS.map(c=><col key={c.label} style={{width:c.width}} />)}</colgroup>
                <thead><tr style={{background:C.surface,borderBottom:`1px solid ${C.border}`}}>
                  {INSIDER_TX_COLUMNS.map(h=>{
                    // Sticky INSIDE the scroll box, so the columns stay labelled while the trader
                    // reads down the filings. The background is set on the cell, not the row: a
                    // sticky <th> paints itself, and a transparent one would let rows show through.
                    const stick=txOverflows?{position:"sticky",top:0,zIndex:2,background:C.surface,
                      boxShadow:`inset 0 -1px 0 ${C.border}`}:null;
                    if(h.server) return <th key={h.label} onClick={()=>setConvSort(v=>!v)} title="Catalyst Pit Insider Conviction. Click to sort highest first." style={{padding:"10px 7px",textAlign:"right",fontFamily:"'DM Sans',sans-serif",fontSize:9,color:convSort?C.green:C.dim,letterSpacing:"0.8px",fontWeight:400,cursor:"pointer",userSelect:"none",whiteSpace:"nowrap",...stick}}>CONVICTION{convSort?' ↓':''}</th>;
                    const active=h.sortKey&&sortBy===h.sortKey;const arrow=active?(sortDir==='asc'?' ↑':' ↓'):'';
                    return <th key={h.label} onClick={h.sortKey?()=>handleSort(h.sortKey):undefined} style={{padding:"10px 7px",textAlign:h.align||"left",fontFamily:"'DM Sans',sans-serif",fontSize:9,color:active?C.green:C.dim,letterSpacing:"0.8px",fontWeight:400,cursor:h.sortKey?"pointer":"default",userSelect:"none",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",...stick}}>{h.label.toUpperCase()}{arrow}</th>;
                  })}
                </tr></thead>
                <tbody>
                  {rows.length===0 ? (
                    <tr><td colSpan={INSIDER_TX_COLUMNS.length} style={{padding:"40px 16px",textAlign:"center",color:C.muted,fontSize:13}}>{searching?`No insider trades found for ${debouncedSearch}.`:'No insider trades in this view.'}</td></tr>
                  ) : rows.map((ins,i)=>(
                    <tr key={i} className="row-hov" onClick={()=>goTicker(ins.sym)} style={{borderBottom:i<rows.length-1?`1px solid ${C.surface}`:"none",borderLeft:`3px solid ${actionStyles(ins.type).fg}`}}>
                      <td className="cp-num" style={{padding:"13px 7px",fontFamily:"'DM Sans',sans-serif",fontSize:11,color:C.dim,whiteSpace:"nowrap"}}>
                        {ins.filingUrl
                          ? <a href={ins.filingUrl} target="_blank" rel="noopener noreferrer" onClick={(e)=>e.stopPropagation()} title="View SEC filing" style={{color:C.dim,textDecoration:"none"}}><Filed d={ins.filed}/> <span style={{color:C.green}}>↗</span></a>
                          : <Filed d={ins.filed}/>}
                      </td>
                      <td className="cp-num" style={{padding:"13px 7px",fontFamily:"'DM Sans',sans-serif",fontSize:11,color:C.dim,whiteSpace:"nowrap"}}>{ins.traded ? <Filed d={ins.traded}/> : '—'}</td>
                      {/* Logo and gap trimmed with the column: 16 + 6 + five characters fits the
                          64px of content a 78px cell leaves, so a 5-letter symbol never clips. */}
                      <td className="cp-tkr" style={{padding:"13px 7px",fontFamily:"'DM Sans',sans-serif",fontSize:13,fontWeight:700,color:C.green}}><TickerLink symbol={ins.sym} style={{display:"flex",alignItems:"center",gap:6,whiteSpace:"nowrap"}}><TickerLogo symbol={ins.sym} size={16}/>{ins.sym}</TickerLink></td>
                      <td title={ins.company} style={{padding:"13px 7px",fontSize:13,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{ins.company}</td>
                      <td onClick={(e)=>{ e.stopPropagation(); openInsider(ins); }} style={{padding:"13px 7px",fontSize:13,color:C.text,cursor:"pointer",overflow:"hidden"}}>
                        <div className="ins-name" title={ins.name || ''} style={{fontWeight:500,transition:"color 0.15s",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{ins.name || '—'}</div>
                        {ins.role && <div title={ins.role} style={{fontSize:11,color:C.muted,fontWeight:300,marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{ins.role}</div>}
                        <Badges ins={ins} />
                      </td>
                      <td style={{padding:"13px 7px"}}>
                        {(() => {
                          const m = meaningFor(ins.code);
                          let label = m.short, tip = m.tip;
                          if (ins.code === 'S' && ins.rule10b5_1 === true) { label = 'SELL · 10b5-1'; tip = 'Sale reported under a pre-arranged Rule 10b5-1 trading plan. Because the trading instructions may have been established earlier, this should not automatically be read as a new discretionary bearish decision.'; }
                          else if (ins.code === 'S' && ins.rule10b5_1 === false) { label = 'SELL · DISCRETIONARY'; tip = 'Sale reported as NOT made under a Rule 10b5-1 plan. This indicates a discretionary decision to sell in the open market.'; }
                          else if (ins.code === 'S') tip = m.tip + (ins.rule10b5_1 == null ? ' 10b5-1 status: not disclosed in this filing.' : '');
                          const om = m.openMarket, buy = ins.type === 'BUY';
                          const st = om ? { background: buy ? C.greenLight : C.redLight, color: buy ? C.green : C.red } : { background: C.surface, color: C.muted };
                          return (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', maxWidth: '100%' }}>
                              <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.3px', padding: '3px 8px', borderRadius: 4, whiteSpace: 'normal', fontFamily: "'DM Sans',sans-serif", ...st }}>{label}</span>
                              <InfoTip text={tip} />
                            </span>
                          );
                        })()}
                      </td>
                      <td className="cp-num" style={{padding:"13px 7px",fontFamily:"'DM Sans',sans-serif",fontSize:11,color:C.muted,whiteSpace:"nowrap"}}>{ins.code || '—'}</td>
                      <td className="cp-num" style={{padding:"13px 7px",textAlign:"right",fontFamily:"'DM Sans',sans-serif",fontSize:13,fontWeight:500,color:C.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{ins.shares>0?ins.shares.toLocaleString('en-US'):'—'}</td>
                      <td className="cp-num" style={{padding:"13px 7px",textAlign:"right",fontFamily:"'DM Sans',sans-serif",fontSize:12,color:C.muted,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{ins.ownedAfter!=null?Math.round(ins.ownedAfter).toLocaleString('en-US'):'—'}</td>
                      <td className="cp-num" style={{padding:"13px 7px",textAlign:"right",fontFamily:"'DM Sans',sans-serif",fontSize:12,fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",color:ins.ownChange==null?C.dim:ins.ownChange>0?C.green:ins.ownChange<0?C.red:C.muted}}>{ins.ownChange==null?'—':fmtOwnershipPct(ins.ownChange)}</td>
                      <td className="cp-num" style={{padding:"13px 7px",textAlign:"right",fontFamily:"'DM Sans',sans-serif",fontSize:13,fontWeight:500,color:C.muted,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{fmtPrice(ins.avgPrice)}</td>
                      {/* nowrap like every other figure on the row. Without it this was the one
                          numeric cell that could break inside its fixed-width box, which is why
                          VALUE was the column that visibly broke first. */}
                      <td className="cp-num" style={{padding:"13px 7px",textAlign:"right",fontFamily:"'DM Sans',sans-serif",fontSize:14,fontWeight:700,whiteSpace:"nowrap",color:actionStyles(ins.type).fg}}>{ins.value}</td>
                      <td className="cp-num" style={{padding:"13px 7px",textAlign:"right",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}><ConvictionCell ins={ins} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              {lockedCount > 0 && (
                <div style={{position:"relative", overflow:"hidden"}}>
                  {Array.from({length:6}).map((_, i) => (
                    <div key={i} style={{display:"flex", gap:16, alignItems:"center", padding:"13px 16px", borderTop:`1px solid ${C.surface}`, filter:"blur(4px)", userSelect:"none", pointerEvents:"none", opacity:0.55}}>
                      <div style={{fontFamily:"'DM Sans',sans-serif", fontSize:11, color:C.dim, width:78}}>██████████</div>
                      <div style={{fontFamily:"'DM Sans',sans-serif", fontSize:13, fontWeight:700, color:C.green, width:52}}>████</div>
                      <div style={{fontSize:13, color:C.text, flex:1}}>████████ ██████</div>
                      <span style={{fontSize:10, padding:"3px 9px", borderRadius:3, fontFamily:"'DM Sans',sans-serif", fontWeight:600, background:C.greenLight, color:C.green}}>BUY</span>
                      <div style={{fontFamily:"'DM Sans',sans-serif", fontSize:14, fontWeight:700, color:C.green, width:72, textAlign:"right"}}>$██.█M</div>
                    </div>
                  ))}
                  <div style={{position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center", background:"rgba(245,246,243,0.6)", padding:16}}>
                    <div style={{background:C.white, border:`1px solid ${C.greenBorder}`, borderRadius:10, padding:"16px 22px", display:"flex", alignItems:"center", gap:14, flexWrap:"wrap", justifyContent:"center", boxShadow:"0 6px 24px rgba(0,0,0,0.12)", textAlign:"center"}}>
                      <span style={{fontSize:20}}>🔒</span>
                      <div>
                        <div style={{fontFamily:"'DM Sans',sans-serif", fontSize:14, fontWeight:700, color:C.ink}}>{lockedCount.toLocaleString()} more insider trades</div>
                        <div style={{fontSize:12, color:C.muted, fontWeight:300}}>Explore the full insider trade history for free</div>
                      </div>
                      <LockedCta />
                      <PlanTerms interval="monthly" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Server-side pagination (Pro; ticker drill-down + free preview excluded) */}
            {data.view !== 'ticker' && lockedCount === 0 && data.total != null && (
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:14,flexWrap:"wrap",gap:10}}>
                <div style={{fontSize:12,color:C.muted,fontFamily:"'DM Sans',sans-serif"}}>
                  {data.total===0?'No results':`Showing ${(page*pageSize+1).toLocaleString()}–${Math.min((page+1)*pageSize,data.total).toLocaleString()} of ${data.total.toLocaleString()}`}
                </div>
                <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                  <span style={{fontSize:10,color:C.dim,letterSpacing:"0.5px"}}>ROWS</span>
                  {[25,50,100].map(n=>(<button key={n} onClick={()=>setPageSize(n)} style={bandBtn(pageSize===n)}>{n}</button>))}
                  <button onClick={()=>setPage(p=>Math.max(0,p-1))} disabled={page===0} style={{...bandBtn(false),opacity:page===0?0.4:1,cursor:page===0?"default":"pointer"}}>← Prev</button>
                  <span style={{fontSize:12,color:C.muted,fontFamily:"'DM Sans',sans-serif"}}>Page {page+1} / {Math.max(1,Math.ceil(data.total/pageSize))}</span>
                  <button onClick={()=>setPage(p=>p+1)} disabled={(page+1)*pageSize>=data.total} style={{...bandBtn(false),opacity:(page+1)*pageSize>=data.total?0.4:1,cursor:(page+1)*pageSize>=data.total?"default":"pointer"}}>Next →</button>
                </div>
              </div>
            )}
          </>
        )}

        {/* INFO BOX */}
        <div style={{marginTop:16,background:C.surface,border:`1px solid ${C.border}`,borderRadius:8,padding:"16px 20px",display:"flex",gap:16,alignItems:"flex-start"}}>
          <span style={{fontSize:18,flexShrink:0}}>ℹ️</span>
          <div>
            <div style={{fontSize:13,fontWeight:600,color:C.ink,marginBottom:4}}>About Insider Trading Disclosures</div>
            <div style={{fontSize:12,color:C.muted,fontWeight:300,lineHeight:1.6}}>
              Corporate insiders (executives, directors, 10%+ shareholders) must report stock trades to the SEC within 2 business days via Form 4.
              This data is sourced directly from SEC EDGAR. Insider buying can signal management confidence; large sells may indicate distribution.
              This is not financial advice.
            </div>
          </div>
        </div>
      </div>

      <InsiderDirectory d={directory} />

      <Footer/>
    </div>
  );
}

