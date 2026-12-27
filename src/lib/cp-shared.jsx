'use client';

import TickerAuthLink from '../components/TickerAuthLink';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { featureIntent } from './seo/search-intents.mjs';
import PublicGrowthLinks from '../app/research/PublicGrowthLinks';
import { SignedIn, SignedOut, useAuth } from '@clerk/nextjs';
import AccountMenu from '../components/AccountMenu';
import { selectTerminalSymbol, onTerminalRoute } from './terminalSymbolBus';
import { fitCount } from './nav-overflow.mjs';
import { OPEN_MOBILE_TAPE_EVENT } from './dock-shell.mjs';
import { featureEnabled } from './feature-availability.mjs';
import { tickerLogoUrl, logoConfigured, LOGO_ATTRIBUTION_REQUIRED } from './logo-source.mjs';

export { C } from './cp-tokens.mjs';
import { C } from './cp-tokens.mjs';

// ─── CATEGORY TAGS (all 16 from enrichment prompt) ──────────────────────────
export const TAG = {
  EARNINGS:    {bg:"#E8F0FF", c:"#1A3A78"},
  FED:         {bg:"#FFF6E8", c:"#7A5018"},
  MARKETS:     {bg:C.greenLight, c:C.green},
  TECH:        {bg:"#F0EAFF", c:"#4A2A90"},
  CRYPTO:      {bg:C.redLight, c:C.red},
  "M&A":       {bg:"#EAFFF2", c:"#1A5A30"},
  MACRO:       {bg:"#E8F4FF", c:"#1A4060"},
  SEC:         {bg:"#FFF8E8", c:"#7A5010"},
  POLITICS:    {bg:"#EEF2FA", c:"#2A4A70"},
  GEOPOLITICS: {bg:"#EAEEF5", c:"#3A4858"},
  IPO:         {bg:"#E8F8EE", c:"#1A6038"},
  ENERGY:      {bg:"#FFF0E0", c:"#8A4810"},
  AI:          {bg:"#F4EBFE", c:"#5A2A98"},
  AUTO:        {bg:"#EEEEEC", c:"#3A3A38"},
  PHARMA:      {bg:"#FDEBEE", c:"#8A2A40"},
  RETAIL:      {bg:"#E6F4F1", c:"#1A5A58"},
};

export const CARD_COLORS = [
  ["#0C2A1A","#1A5A38"], ["#1A0C2A","#5A1A88"], ["#2A1A0C","#885A1A"],
  ["#0C1A2A","#1A5A88"], ["#2A0C0C","#882A1A"], ["#0C2A2A","#1A7A7A"],
];

// ─── PHOTO POOLS ────────────────────────────────────────────────────────────
export const TICKER_PHOTOS = {
  AAPL:["photo-1611532736597-de2d4265fba3","photo-1517336714731-489689fd1ca8","photo-1496181133206-80ce9b88a853"],
  MSFT:["photo-1633419461186-7d40a38105ec","photo-1568952433726-3896e3881c65","photo-1551288049-bebda4e38f71"],
  GOOGL:["photo-1573804633927-bfcbcd909acd","photo-1498050108023-c5249f4df085","photo-1583508805133-8fd03b5a6b94"],
  GOOG:["photo-1573804633927-bfcbcd909acd","photo-1498050108023-c5249f4df085","photo-1583508805133-8fd03b5a6b94"],
  AMZN:["photo-1523474253046-8cd2748b5fd2","photo-1586528116311-ad8dd3c8310d","photo-1607082348824-0a96f2a4b9da"],
  META:["photo-1611605698335-8b1569810432","photo-1432888498266-38ffec3eaf0a","photo-1579869847557-1f67382cc158"],
  NVDA:["photo-1518770660439-4636190af475","photo-1591488320449-011701bb6704","photo-1601132359864-c974e79890ac"],
  TSLA:["photo-1560958089-b8a1929cea89","photo-1593941707882-a5bba14938c7","photo-1617704548623-340376564e68"],
  JPM:["photo-1486406146926-c627a92ad1ab","photo-1444653614773-995cb1ef9efa","photo-1604594849809-dfedbc827105"],
  BAC:["photo-1486406146926-c627a92ad1ab","photo-1604594849809-dfedbc827105","photo-1444653614773-995cb1ef9efa"],
  GS:["photo-1486406146926-c627a92ad1ab","photo-1542744173-8e7e53415bb0","photo-1507003211169-0a1dd7228f2d"],
  MS:["photo-1542744173-8e7e53415bb0","photo-1486406146926-c627a92ad1ab","photo-1444653614773-995cb1ef9efa"],
  WFC:["photo-1604594849809-dfedbc827105","photo-1486406146926-c627a92ad1ab","photo-1444653614773-995cb1ef9efa"],
  SPY:["photo-1611974789855-9c2a0a7236a3","photo-1590283603385-17ffb3a7f29f","photo-1535320903710-d993d3d77d29"],
  QQQ:["photo-1518770660439-4636190af475","photo-1611974789855-9c2a0a7236a3","photo-1590283603385-17ffb3a7f29f"],
  DJI:["photo-1611974789855-9c2a0a7236a3","photo-1518546305927-5a555bb7020d","photo-1460925895917-afdab827c52f"],
  VIX:["photo-1642790551116-18e4f4c38c86","photo-1590283603385-17ffb3a7f29f","photo-1563986768494-4dee2763ff3f"],
  GLD:["photo-1610375461246-83df859d849d","photo-1559526324-4b87b5e36e44","photo-1623227866882-f72b4e2c5e73"],
  BTC:["photo-1639762681057-408e52192e55","photo-1621504450181-5d356f61d307","photo-1622630998477-20aa696ecb05"],
  "BTC-USD":["photo-1639762681057-408e52192e55","photo-1621504450181-5d356f61d307","photo-1622630998477-20aa696ecb05"],
  ETH:["photo-1622630998477-20aa696ecb05","photo-1639762681057-408e52192e55","photo-1634704784915-aacf363b021f"],
  "ETH-USD":["photo-1622630998477-20aa696ecb05","photo-1639762681057-408e52192e55","photo-1634704784915-aacf363b021f"],
  AMD:["photo-1518770660439-4636190af475","photo-1591488320449-011701bb6704","photo-1551288049-bebda4e38f71"],
  INTC:["photo-1518770660439-4636190af475","photo-1451187580459-43490279c0fa","photo-1591488320449-011701bb6704"],
  CRM:["photo-1460925895917-afdab827c52f","photo-1551288049-bebda4e38f71","photo-1498050108023-c5249f4df085"],
  ORCL:["photo-1460925895917-afdab827c52f","photo-1568952433726-3896e3881c65","photo-1451187580459-43490279c0fa"],
  NFLX:["photo-1522869635100-9f4c5e86aa37","photo-1611532736597-de2d4265fba3","photo-1585184394271-4c0a47dc59c9"],
  DIS:["photo-1534430480872-3498386e7856","photo-1609842947418-a7c26a7b5827","photo-1524985069026-dd778a71c7b4"],
  XOM:["photo-1611244419377-b0a760c19719","photo-1473341304170-971dccb5ac1e","photo-1466611653911-95081537e5b7"],
  CVX:["photo-1611244419377-b0a760c19719","photo-1473341304170-971dccb5ac1e","photo-1466611653911-95081537e5b7"],
  "CL=F":["photo-1611244419377-b0a760c19719","photo-1473341304170-971dccb5ac1e","photo-1466611653911-95081537e5b7"],
  RIVN:["photo-1593941707882-a5bba14938c7","photo-1560958089-b8a1929cea89","photo-1617704548623-340376564e68"],
  F:["photo-1552519507-da3b142c6e3d","photo-1492144534655-ae79c964c9d7","photo-1494976388531-d1058494cdd8"],
  GM:["photo-1552519507-da3b142c6e3d","photo-1494976388531-d1058494cdd8","photo-1492144534655-ae79c964c9d7"],
  JNJ:["photo-1576091160550-2173dba999ef","photo-1584308666744-24d5c474f2ae","photo-1532187863486-abf9dbad1b69"],
  PFE:["photo-1559757175-0eb30cd8c063","photo-1576091160550-2173dba999ef","photo-1584308666744-24d5c474f2ae"],
  GME:["photo-1612287230202-1ff1d85d1bdf","photo-1511512578047-dfb367046420","photo-1593305841991-05c297ba4575"],
  AMC:["photo-1489599849927-2ee91cede3ba","photo-1536440136628-849c177e76a1","photo-1524985069026-dd778a71c7b4"],
};

export const TAG_PHOTOS = {
  EARNINGS:["photo-1611974789855-9c2a0a7236a3","photo-1590283603385-17ffb3a7f29f","photo-1460925895917-afdab827c52f","photo-1543286386-713bdd548da4"],
  MARKETS:["photo-1611974789855-9c2a0a7236a3","photo-1518546305927-5a555bb7020d","photo-1590283603385-17ffb3a7f29f","photo-1642790551116-18e4f4c38c86"],
  FED:["photo-1554774853-aae0a22c8aa4","photo-1542744173-8e7e53415bb0","photo-1604594849809-dfedbc827105","photo-1526304640581-d334cdbbf45e"],
  TECH:["photo-1518770660439-4636190af475","photo-1451187580459-43490279c0fa","photo-1498050108023-c5249f4df085","photo-1550751827-4bd374c3f58b"],
  CRYPTO:["photo-1639762681057-408e52192e55","photo-1621504450181-5d356f61d307","photo-1622630998477-20aa696ecb05","photo-1634704784915-aacf363b021f"],
  "M&A":["photo-1521791136064-7986c2920216","photo-1560472354-b33ff0c44a43","photo-1454165804606-c3d57bc86b40","photo-1600880292203-757bb62b4baf"],
  MACRO:["photo-1526304640581-d334cdbbf45e","photo-1554774853-aae0a22c8aa4","photo-1543286386-713bdd548da4","photo-1460925895917-afdab827c52f"],
  SEC:["photo-1589829545856-d10d557cf95f","photo-1542744173-8e7e53415bb0","photo-1450101499163-c8848c66ca85","photo-1507003211169-0a1dd7228f2d"],
  OPTIONS:["photo-1590283603385-17ffb3a7f29f","photo-1642790551116-18e4f4c38c86","photo-1535320903710-d993d3d77d29","photo-1460925895917-afdab827c52f"],
  SQUEEZE:["photo-1611974789855-9c2a0a7236a3","photo-1642790551116-18e4f4c38c86","photo-1590283603385-17ffb3a7f29f","photo-1563986768494-4dee2763ff3f"],
  INSIDER:["photo-1560250097-0b93528c311a","photo-1573496359142-b8d87734a5a2","photo-1573167243872-43c6433b9d40","photo-1507003211169-0a1dd7228f2d"],
};

// ─── PURE HELPERS ───────────────────────────────────────────────────────────
export const chgC  = (v) => (+v) > 0 ? C.green : C.red;
export const chgBg = (v) => (+v) > 0 ? C.greenLight : C.redLight;
export const fmt2  = n => { const x = parseFloat(n); return isNaN(x) ? "-" : x.toFixed(2); };
export const fmtP  = n => { const x = parseFloat(n); return isNaN(x) ? "-" : `${x>0?"+":""}${x.toFixed(2)}%`; };
// ⚠️ safeN, toArr AND minsSince NOW LIVE IN IMPORT-FREE MODULES AND ARE RE-EXPORTED HERE.
// src/lib/home-model.mjs runs on the SERVER to render the homepage's research into the initial
// HTML, and a server module may not import from a 'use client' file. Keeping the names exported
// from here means no call site changed; moving the bodies means the server and the browser share
// one implementation instead of two that can drift.
export { safeN } from './num.mjs';
import { safeN } from './num.mjs';
// ⚠️ safeN's SIBLING FOR VALUES WHERE ZERO MEANS SOMETHING. Defined in lib/num.mjs — an import-free
// module — so a test can execute it; this bug was a coercion helper turning "unknown" into a real
// 0.00%, and a helper that can only be read is a helper nobody has run. Re-exported here so callers
// keep importing their numeric helpers from one place.
export { maybeN } from './num.mjs';
export const timeAgo = m => typeof m === "number" ? (m < 60 ? `${m}m ago` : `${Math.floor(m/60)}h ago`) : m || "Just now";

// minsSince takes an optional clock now, so the server can compute an age at generation time and
// the browser's first render can reuse that exact number instead of recomputing a different one.
export { minsSince, isoOrNull } from './home-model.mjs';
import { minsSince } from './home-model.mjs';

export const storyPhoto = (sym, tag, slot) => {
  const tickerPool = TICKER_PHOTOS[sym?.toUpperCase()];
  if (tickerPool) return `https://images.unsplash.com/${tickerPool[slot % tickerPool.length]}?w=900&h=560&fit=crop&q=85&auto=format`;
  const tagPool = TAG_PHOTOS[tag] || TAG_PHOTOS.MARKETS;
  return `https://images.unsplash.com/${tagPool[slot % tagPool.length]}?w=900&h=560&fit=crop&q=85&auto=format`;
};

// ─── DATA FETCHING ──────────────────────────────────────────────────────────
export const fetchKey = async (key) => {
  try {
    const r = await fetch(`/api/market?key=${key}`);
    if (!r.ok) return null;
    const d = await r.json();
    if (!d || !d.data) return null;
    let val = d.data;
    if (typeof val === 'string') { try { val = JSON.parse(val); } catch { return null; } }
    if (typeof val === 'string') { try { val = JSON.parse(val); } catch { return null; } }
    return val;
  } catch { return null; }
};

export { toArr } from './home-model.mjs';

// Kick off Stripe Pro checkout (C5): POST /api/stripe/checkout → redirect to Stripe.
// Signed-out → /sign-in; not-configured / error → friendly alert (no dead button).
export async function startCheckout(interval) {
  try {
    const r = await fetch('/api/stripe/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interval: interval === 'annual' ? 'annual' : 'monthly' }),
    });
    if (r.status === 401) { window.location.href = '/sign-in'; return; }
    const j = await r.json().catch(() => ({}));
    if (j.url) { window.location.href = j.url; return; }
    alert(j.error === 'not_configured' ? 'Ad-free checkout is not configured yet. Please check back soon.' : 'Could not start checkout. Please try again.');
  } catch {
    alert('Could not start checkout. Please try again.');
  }
}

// ─── GLOBAL STYLES + FONTS ──────────────────────────────────────────────────
export function BrandStyles() {
  return (
    <style>{`
      :root{
        --cp-bg:#F5F6F3;--cp-white:#FFFFFF;--cp-surface:#F0F2EE;--cp-surface2:#E8EAE5;
        --cp-border:#E0E2DC;--cp-border2:#C4C8BE;
        --cp-ink:#0C1410;--cp-text:#1A2018;--cp-muted:#5A6458;--cp-dim:#8A9088;--cp-hint:#C0C4BC;
        --cp-green:#1E5C38;--cp-greenMid:#2A7848;--cp-greenLight:#E8F5EE;--cp-greenBorder:#A8CEB8;
        /* Selected pill/tab. UNCHANGED from what light mode already rendered: 18.70:1. */
        --cp-selBg:#0C1410;--cp-selFg:#FFFFFF;
        --cp-red:#A83030;--cp-redLight:#FAEAEA;--cp-redInk:#5A1A1A;--cp-gold:#7A5818;--cp-blue:#1A3A78;--cp-blueLight:#E8F0FF;
        --cp-conflictBg:#FBF1F0;--cp-conflictBorder:#E3C0BC;--cp-conflictAccent:#A83030;--cp-conflictText:#3C2523;
        --cp-contraryRule:#DCC8C4;--cp-contraryText:#7A6660;
        --cp-negBg:#FBEDED;--cp-warnBg:#FFF6E8;--cp-warnFg:#7A5018;
        /* Outlined badges — see the badge block in C. 4.74:1 text, 3.28:1 border on --cp-surface. */
        --cp-badgeFg:#636E61;--cp-badgeBorder:#7E8878;
      }
      :root[data-theme="dark"]{
        color-scheme:dark;
        --cp-bg:#0E1512;--cp-white:#161F1A;--cp-surface:#1B241F;--cp-surface2:#232E28;
        --cp-border:#2A342E;--cp-border2:#3A453E;
        /* --cp-dim was #78847B: 4.08:1 on --cp-surface, under the 4.5:1 floor, and it carries the
           smallest labels in the product (the 9px STRUCTURE / EVIDENCE / JOIN row keys). Raised to
           5.05:1. Still below --cp-muted (6.16:1), so the dim < muted < text < ink hierarchy is
           unchanged — this is the same tier, made legible, not promoted.
           ⚠️ LIGHT --cp-dim IS 2.90:1 AND ALSO FAILS. Left alone deliberately: this ticket is a
           dark-mode fix and changing it would restyle every light-mode surface in the app. */
        --cp-ink:#EEF3EF;--cp-text:#D8DED8;--cp-muted:#98A49B;--cp-dim:#88948B;--cp-hint:#48524C;
        --cp-green:#46A874;--cp-greenMid:#58BE86;--cp-greenLight:#16301F;--cp-greenBorder:#2E5A40;
        /* ⚠️ Selected pill/tab. This is the fix: the old rule resolved to --cp-ink (#EEF3EF) behind
           white text at 1.12:1 — invisible. The brand mid-green gives 5.41:1 against the label and
           3.42:1 against the page, so the chip reads as selected without becoming a white block. */
        --cp-selBg:#2A7848;--cp-selFg:#FFFFFF;
        --cp-red:#E06B6B;--cp-redLight:#3A1E1E;--cp-redInk:#F2C9C9;--cp-gold:#C79A3C;--cp-blue:#6B8FE0;--cp-blueLight:#1A2540;
        /* Burgundy-tinted surface, not a bright panel. The luminance step from the card is small on
           purpose — the left accent bar (#F09490, 7.5:1 against the card) is what makes the block
           read as separate, so the treatment stays restrained instead of alarming. */
        --cp-conflictBg:#3A2024;--cp-conflictBorder:#6B383C;--cp-conflictAccent:#F09490;--cp-conflictText:#EBD9D6;
        --cp-contraryRule:#4A3438;--cp-contraryText:#A89490;
        --cp-negBg:#33201F;--cp-warnBg:#3A2E16;--cp-warnFg:#E8C06A;
        /* Outlined badges — see the badge block in C. A light muted green rather than cream or
           white: 8.28:1 on --cp-surface and 7.39:1 on the darkest green the pill ever sits on,
           readable at 8.5px without the glare a #FFF pill would throw off a near-black panel.
           Border 3.50:1, so the outline actually draws the pill. */
        --cp-badgeFg:#B2BEB4;--cp-badgeBorder:#6A7A6C;
      }
      html,body{background:var(--cp-bg);}
      @keyframes cp-pulse{0%,100%{opacity:1}50%{opacity:0.2}}
      @keyframes cp-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
      @keyframes cp-fadeup{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
      .card-hov:hover{box-shadow:0 4px 20px rgba(0,0,0,0.1)!important;transform:translateY(-2px)!important;}
      .hov:hover{background:${C.surface}!important;cursor:pointer}
      .sym-lnk:hover{color:${C.green}!important;cursor:pointer}
      /* ⚠️ THE GLOBAL HEADER'S TYPOGRAPHY, PINNED AGAINST THE PAGE UNDERNEATH IT.
         The inline font-family on .cp-topnav fixes inheritance; these fix the other half — a
         page-level rule aimed at elements INSIDE the bar (a bare "a" or "button" selector) would
         otherwise beat an inherited value. "inherit" here resolves to the bar's own font.
         Inline declarations still win, which is what keeps the Logo's Cormorant Garamond and
         the !important .cp-num / .cp-tkr families exactly as they are. */
      .cp-topnav{font-family:'DM Sans',sans-serif}
      .cp-topnav a,.cp-topnav button,.cp-topnav span,.cp-topnav div,.cp-topnav input{font-family:inherit}
      .nbtn:hover{color:#FFFFFF!important}
      .chip-hov:hover{background:${C.surface2}!important;cursor:pointer}
      input:focus{outline:none;border-color:${C.green}!important;box-shadow:0 0 0 3px ${C.greenLight}!important}
      .cp-brief-email::placeholder{color:rgba(255,255,255,0.55)}
      /* ── ⚠️ PIT SCAN ROW ACTIONS: A 10.5px LABEL IS NOT A TAP TARGET ────────────────────────────
         Chart / Evidence / Watch / Alert are 10.5px text with padding:0 and a 12px gap, so the
         tappable box was about thirteen pixels tall with a twelve-pixel corridor between four
         adjacent targets — on a board whose whole purpose is being read on a phone during the
         session. Mis-tapping Watch when you meant Alert subscribes you to the wrong thing.

         The hit area grows with padding and the LAYOUT is held still by an equal negative margin, so
         desktop density is untouched: same font, same row height, same visual gap. Only the
         touchable box changes. On narrow screens the box grows again and the gap widens, which is
         where the extra room actually exists. */
      /* ⚠️ !important BECAUSE THREE CONTROLS SET padding:0 INLINE AND SILENTLY WON.
         This rule is the tap target for the bare-text row actions, and the Watch button plus both
         Alert controls each carry a padding:0 of their own to reset the button default.
         An inline declaration beats a stylesheet one, so on those three — the ticker and row actions,
         the ones most worth hitting — the grown box never applied at all. Measured on production at
         390px: 12px tall, against the 38px the pills now get. The class claims to own the padding, so
         it says so; the inline resets were removed as well, and this makes a future one harmless. */
      .cp-scan-act{padding:9px 5px!important;margin:-9px -5px!important;-webkit-tap-highlight-color:transparent}
      /* ⚠️ A SECOND TAP RULE, BECAUSE THE PILLS CANNOT USE THE FIRST ONE.
         cp-scan-act grows a bare text label's hit box with padding and cancels it with an equal
         negative margin, so the row height never moves. That trick only works when nothing is drawn
         around the text. Pit Scan's board tabs, its retry button and the panel's tab strip and
         "Show every signal" toggle are BORDERED PILLS — the padding is the visible box, so growing it
         changes what the reader sees and negative margin would overlap the neighbour.
         Measured at 390px before this: the board tabs were 11px type with 4px of vertical padding, a
         touch target about 21px tall; the panel's tabs and toggle about 19px. All well under a
         comfortable thumb.
         So the pills get a mobile MIN-HEIGHT with their content centred. The visible pill grows
         vertically and not horizontally, the chip rows stay one line each, and desktop is untouched
         because the rule is inside the query. !important on display/align only — those are set inline
         by the components and inline wins otherwise; min-height is not, so it needs no override. */
      .cp-tap-pill{-webkit-tap-highlight-color:transparent}
      @media (max-width:560px){
        .cp-scan-act{padding:13px 8px!important;margin:-13px -8px!important}
        .cp-scan-acts{gap:22px!important;margin-top:10px!important}
        .cp-tap-pill{min-height:38px;display:inline-flex!important;align-items:center!important;justify-content:center}
      }
      ::-webkit-scrollbar{width:4px;height:4px}
      ::-webkit-scrollbar-track{background:${C.surface}}
      ::-webkit-scrollbar-thumb{background:${C.border2};border-radius:2px}
      *{box-sizing:border-box}
    `}</style>
  );
}

/**
 * THE ONE PLACE A CLIENT SURFACE GETS A CURRENT PRICE.
 *
 * ⚠️ WHY A POLL AND NOT A WEBSOCKET. Tiingo's realtime socket needs the API key to authenticate,
 * so a browser connection would mean shipping the key — and one socket per tab would burn the
 * account's connection budget on however many tabs are open. /api/quotes already resolves the
 * session server-side, calls the canonical getQuotes, batches symbols into one upstream request
 * and coalesces concurrent callers. Polling it is the smallest thing that reuses all of that, and
 * a server-side fan-out socket can replace the transport later without any caller changing.
 *
 * ⚠️ AND THE ENTITLEMENT IS NOT THIS HOOK'S DECISION. It asks for prices and renders what comes
 * back. The route decides whether that is a live print or the settled close, from the session —
 * so a Free user polling faster simply receives the same previous close more often, and there is
 * no client-side flag anyone can flip to obtain a Pro value.
 *
 * Returns { quotes, asOf, stale, loading }. `stale` means the last successful response is older
 * than the staleness window: the caller should keep showing the number but must stop calling it
 * live, which is the distinction that matters when a feed drops mid-session.
 */
export const QUOTE_POLL_MS = 5000;
export const QUOTE_STALE_MS = 30_000;

export function useRealtimeQuotes(symbols, { intervalMs = QUOTE_POLL_MS } = {}) {
  // A stable primitive key: the effect must re-run when the SYMBOLS change, not when the caller
  // happens to rebuild the array. Passing the array itself re-subscribes on every render, which is
  // how a polling hook quietly becomes several polling hooks.
  const key = (Array.isArray(symbols) ? symbols : [])
    .map((s) => String(s || '').toUpperCase().trim()).filter(Boolean)
    .filter((s, i, a) => a.indexOf(s) === i).sort().join(',');

  const [state, setState] = useState({ quotes: {}, asOf: 0, loading: true });

  useEffect(() => {
    if (!key) { setState({ quotes: {}, asOf: 0, loading: false }); return undefined; }
    let alive = true;
    let timer = null;

    const tick = async () => {
      // A hidden tab is not watching a price. Skipping keeps a wall of background tabs from
      // multiplying provider load for nobody's benefit; the next visible tick refreshes.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const r = await fetch(`/api/quotes?symbols=${encodeURIComponent(key)}`, { cache: 'no-store' });
        const j = r.ok ? await r.json() : null;
        // ⚠️ A FAILED POLL KEEPS THE LAST GOOD QUOTES AND LETS THEM AGE. Blanking the price on one
        // dropped request would flicker the whole surface on ordinary network noise; the asOf
        // stamp is what turns "briefly unanswered" into "visibly stale" a few seconds later.
        if (alive && j && typeof j === 'object') setState({ quotes: j, asOf: Date.now(), loading: false });
        else if (alive) setState((s) => ({ ...s, loading: false }));
      } catch { if (alive) setState((s) => ({ ...s, loading: false })); }
    };

    tick();
    timer = setInterval(tick, intervalMs);
    // Coming back to a tab should not wait a full interval to show a current price.
    const onVis = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [key, intervalMs]);

  const stale = state.asOf > 0 && (Date.now() - state.asOf) > QUOTE_STALE_MS;
  return { ...state, stale };
}

/**
 * Is this quote a live print, per the SERVER's own labelling?
 *
 * ⚠️ NEVER INFERRED FROM THE PRICE. A quote that happens to differ from the previous close is not
 * evidence of entitlement, and a quote that happens to equal it is not evidence of staleness. The
 * route stamps `freshness` from the entitlement gate; this only reads it.
 */
export const isRealtimeQuote = (q) => q?.freshness === 'realtime';

// ── THE BADGE OVER A PRICE, READ FROM THE PRICES THEMSELVES ─────────────────
//
// ⚠️ THE LABEL WAS A STRING LITERAL IN THE MARKUP, AND THAT IS THE WHOLE DEFECT. MarketSnapshotCard
// and TickerTape each printed "DELAYED" unconditionally — to a paying Pro subscriber, and to a
// signed-out visitor, over FRIDAY'S CLOSES.
//
// The rule lives in market/price-freshness.mjs rather than here, because this module pulls in React,
// Clerk and next/navigation and therefore cannot be imported by a test. Re-exported so the component
// imports stay in one place.
export { priceFreshnessLabel, quotesFreshness } from './market/price-freshness.mjs';
import { priceFreshnessLabel } from './market/price-freshness.mjs';

// ─── PRIMITIVES ─────────────────────────────────────────────────────────────

// THE SMALL OUTLINED BADGE — LAST CLOSE, DELAYED, and their siblings.
//
// One implementation, because there were three: the feed banner's pill, the per-row freshness
// chip and the Terminal panel's header chip each hand-rolled `color: dim` + `border: border2` at
// slightly different sizes. Three copies of a contrast bug is three places to forget, which is
// exactly what happened — the dark-mode pill was unreadable on all three at once.
//
// `size` is the only knob, and it only moves type scale and padding. Colour is not a prop: a
// badge that can be told to be any colour is a badge that will eventually be told to be an
// unreadable one. Anything needing a different tone (the category tags, the family chips) is a
// different component and should stay that way.
//
// `dot` renders the leading status dot for the Terminal panel header, which reads as a status
// light rather than an outlined pill and so drops the border.
export function Badge({ children, size = "sm", dot = false, style }) {
  const s = size === "xs"
    ? { fontSize: 8.5, letterSpacing: "0.6px", padding: "1px 5px" }
    : { fontSize: 9,   letterSpacing: "0.7px", padding: "1px 6px" };
  if (dot) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, ...style }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: C.badgeFg, flexShrink: 0 }} />
        <span style={{ fontSize: s.fontSize, fontWeight: 700, letterSpacing: s.letterSpacing, color: C.badgeFg }}>
          {children}
        </span>
      </span>
    );
  }
  return (
    <span style={{
      fontSize: s.fontSize, fontWeight: 700, letterSpacing: s.letterSpacing, color: C.badgeFg,
      border: `1px solid ${C.badgeBorder}`, borderRadius: 3, padding: s.padding,
      whiteSpace: "nowrap", ...style,
    }}>{children}</span>
  );
}

export const Skel = ({w="100%", h=14, mb=6}) => (
  <div style={{width:w, height:h, borderRadius:3, marginBottom:mb,
    background:"linear-gradient(90deg,var(--cp-surface2,#E8EAE5) 25%,var(--cp-surface,#F0F2EE) 50%,var(--cp-surface2,#E8EAE5) 75%)",
    backgroundSize:"200% 100%", animation:"cp-shimmer 1.4s infinite"}}/>
);

// Live theme value ('light'|'dark') — updates when the toggle flips data-theme (via MutationObserver).
// Use in components that must react to theme changes at runtime (e.g. TradingView embeds).
export function useTheme() {
  // ⚠️ LAZY INITIALISER, NOT A CONSTANT. Consumers that style themselves with CSS variables do not
  // care what this returns on the first render — the browser resolves those against data-theme
  // anyway. Consumers that pass a colour to a THIRD PARTY as a prop do care, because nothing
  // corrects it afterwards. Guarded for SSR, where there is no document and "light" is correct.
  const [theme, setTheme] = useState(() =>
    (typeof document !== "undefined" && document.documentElement.dataset.theme === "dark") ? "dark" : "light");
  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return theme;
}

// Light/dark theme toggle. Sets data-theme on <html> (CSS variables in BrandStyles do the rest) and
// persists to localStorage. A no-flash script in the root layout applies the saved theme before paint.
export function ThemeToggle({ style }) {
  const [dark, setDark] = useState(false);
  // ⚠️ RE-ASSERT FROM STORAGE, DO NOT MERELY READ THE DOM.
  //
  // This used to read document.documentElement only, which trusts that whatever set the attribute
  // before paint is still there. If anything removes it — a hydration reconcile on <html>, an
  // extension, a stray re-render — the saved preference is still in localStorage but nothing puts
  // it back, so the reader lands on a light page and has to click the toggle. Reading the STORED
  // value and restoring it makes the toggle mount repair that state instead of reflecting it.
  //
  // Same key, same attribute, same persistence as before: this adds no second theme system, and it
  // runs on every page because TopNav does.
  useEffect(() => {
    if (typeof document === "undefined") return;
    let saved = null;
    try { saved = localStorage.getItem("cp_theme"); } catch { /* storage unavailable — DOM wins */ }
    if (saved === "dark" && document.documentElement.dataset.theme !== "dark") {
      document.documentElement.dataset.theme = "dark";
    } else if (saved === "light" && document.documentElement.dataset.theme === "dark") {
      delete document.documentElement.dataset.theme;
    }
    setDark(document.documentElement.dataset.theme === "dark");
  }, []);
  const toggle = () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    if (next === "dark") document.documentElement.dataset.theme = "dark"; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem("cp_theme", next); } catch { /* ignore */ }
    setDark(next === "dark");
  };
  return (
    <button onClick={toggle} title={dark ? "Light mode" : "Dark mode"} aria-label="Toggle theme"
      style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", background:"none", border:"none", cursor:"pointer", color:C.muted, padding:4, ...style }}>
      {dark
        ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
        : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>}
    </button>
  );
}

export const Dot = () => (
  <span style={{display:"inline-block", width:6, height:6, borderRadius:"50%",
    background:C.green, animation:"cp-pulse 2s infinite", flexShrink:0}}/>
);

export const Logo = ({dark=false, size=1}) => (
  <div style={{lineHeight:1.05, cursor:"pointer"}}>
    <span style={{fontFamily:"'Cormorant Garamond',serif", fontSize:30*size,
      fontWeight:500, color:dark?"#FFFFFF":C.ink, letterSpacing:"-0.02em"}}>Catalyst</span>
    <span style={{fontFamily:"'Cormorant Garamond',serif", fontSize:30*size,
      fontWeight:700, fontStyle:"italic", color:dark?"#5AB87A":C.green, letterSpacing:"-0.02em"}}>Pit</span>
  </div>
);

export const TagBadge = ({tag, size="sm"}) => {
  const tc = TAG[tag] || {bg:C.greenLight, c:C.green};
  return (
    <span style={{fontSize:size==="sm"?9:10, background:tc.bg, color:tc.c,
      padding:"2px 7px", borderRadius:3, letterSpacing:"0.5px",
      fontFamily:"'DM Sans',sans-serif", fontWeight:500, whiteSpace:"nowrap"}}>{tag}</span>
  );
};

export function MiniLineChart({points=[], color=C.green}) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current || !points.length) return;
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const min = Math.min(...points), max = Math.max(...points);
    const range = max - min || 1;
    const px = (i) => i * (w / (points.length - 1));
    const py = (v) => h - ((v - min) / range) * (h - 20) - 10;
    ctx.beginPath();
    ctx.moveTo(px(0), py(points[0]));
    for (let i = 1; i < points.length; i++) ctx.lineTo(px(i), py(points[i]));
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
    ctx.lineTo(px(points.length - 1), h); ctx.lineTo(0, h); ctx.closePath();
    ctx.fillStyle = color === "red" ? "rgba(168,48,48,0.08)" : "rgba(30,92,56,0.08)";
    ctx.fill();
    const lx = px(points.length - 1), ly = py(points[points.length - 1]);
    ctx.beginPath(); ctx.arc(lx, ly, 4, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
  }, [points, color]);
  return <canvas ref={ref} width={280} height={80} style={{display:"block", width:"100%", height:80}}/>;
}

// ─── NEWS PHOTO CARD (hero / large / stacked / default) ─────────────────────
/**
 * A STORY'S AGE, IN BOTH THE READER'S UNITS AND THE MACHINE'S.
 *
 * ⚠️ "2h ago" IS UNREADABLE WITHOUT A CLOCK, AND A CRAWLER DOES NOT HAVE ONE. The card has always
 * printed a relative age, which is right for a human scanning a desk and useless to anything
 * quoting the page later: an answer engine that reads "2h ago" out of our HTML cannot tell whether
 * that was two hours before its crawl or two hours before last Tuesday. A <time dateTime> carries
 * the exact instant alongside the words, and the words do not change.
 *
 * The attribute is only emitted when the publisher actually gave us a date — `published` is null
 * rather than invented, and then this renders the plain span it always did.
 */
export function StoryAge({ n, className, style }) {
  if (n?.mins == null) return null;
  if (!n.published) return <span className={className} style={style}>{timeAgo(n.mins)}</span>;
  return <time className={className} dateTime={n.published} style={style}>{timeAgo(n.mins)}</time>;
}

export function NewsPhotoCard({n, idx, large=false, hero=false, stacked=false, showSummary=false}) {
  const [bg1, bg2] = CARD_COLORS[idx % CARD_COLORS.length];
  const [imgFailed, setImgFailed] = useState(false);
  const primarySrc = !imgFailed && n.imageUrl ? n.imageUrl : null;
  const photoSrc = null;
  const photoH = hero ? 340 : stacked ? 110 : large ? 200 : 150;
  const hasValidTicker = n.sym && n.sym !== 'N/A' && n.sym !== 'null' && n.sym !== '?';
  const hasChg = n.chg !== null && n.chg !== undefined && !isNaN(parseFloat(n.chg));
  const chgNum = hasChg ? parseFloat(n.chg) : 0;
  const isUp = chgNum >= 0;

  // ⚠️ NO IMAGE MEANS NO IMAGE AREA. THIS IS THE GIANT GREEN RECTANGLE.
  //
  // photoSrc is hard-coded null and the homepage sets imageUrl: null deliberately — we do not hold
  // usage rights to publishers' article photography and will not invent any. But the layout still
  // reserved photoH (340px in hero) and filled it with a CARD_COLORS gradient and a dark scrim, so
  // the lead story rendered as an enormous empty green panel with a headline wedged along the
  // bottom edge. The component was drawing a frame for a picture that is never coming.
  //
  // So when there is no authorised image, the card is TEXT-FIRST: a real financial-desk layout with
  // the headline as the largest element, publisher and timestamp where a reader looks for them, the
  // ticker beside them, and the summary given room instead of being overlaid on a gradient. Nothing
  // is faked and no space is reserved for an absent asset.
  const hasImage = !!primarySrc;

  const textCardInner = (
    <div className="card-hov" style={{background:C.white, border:`1px solid ${C.border}`,
      borderRadius:8, overflow:"hidden", cursor:"pointer", transition:"all 0.2s",
      height: hero ? "auto" : "100%", display:"flex", flexDirection:"column",
      // A left rule in place of the photo: it gives the lead the visual weight a hero needs without
      // pretending to be imagery.
      borderLeft: hero ? `3px solid ${C.green}` : `1px solid ${C.border}`}}>
      <div style={{padding: hero ? "16px 18px 17px" : stacked ? "9px 12px 10px" : "12px 14px 13px",
        flex:1, display:"flex", flexDirection:"column", gap: hero ? 9 : 6}}>

        {/* Tag, ticker and time — the row a reader scans before committing to the headline. */}
        <div style={{display:"flex", gap:6, alignItems:"center", flexWrap:"wrap"}}>
          <TagBadge tag={n.tag}/>
          {hasValidTicker && (
            <span className="cp-tkr" style={{fontFamily:"'DM Sans',sans-serif", fontSize:10,
              fontWeight:700, color:C.ink, background:C.surface, border:`1px solid ${C.border}`,
              padding:"2px 7px", borderRadius:4}}>{n.sym}</span>
          )}
          {hasValidTicker && hasChg && (
            <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:10,
              fontWeight:700, color:chgC(chgNum), background:chgBg(chgNum),
              padding:"2px 7px", borderRadius:4}}>{fmtP(chgNum)}</span>
          )}
          <StoryAge n={n} className="cp-num" style={{fontSize:10, color:C.dim, marginLeft:"auto",
              fontFamily:"'DM Sans',sans-serif", whiteSpace:"nowrap"}}/>
        </div>

        {/* ⚠️ THE HEADLINE IS THE LARGEST THING IN THE CARD, which is what makes this a news card
            rather than a caption. Clamped rather than truncated mid-word, and never rewritten. */}
        <div style={{fontSize: hero ? 21 : stacked ? 12 : large ? 15 : 13.5, color:C.ink,
          lineHeight:1.34, fontWeight:700, fontFamily:"'DM Sans',sans-serif",
          letterSpacing: hero ? "-0.3px" : undefined,
          display:"-webkit-box", WebkitLineClamp: hero ? 4 : stacked ? 2 : 3,
          WebkitBoxOrient:"vertical", overflow:"hidden"}}>{n.headline}</div>

        {/* The summary earns space here because nothing is competing with it for the card. */}
        {showSummary && n.summary && (
          <div style={{fontSize: hero ? 13.5 : 12, color:C.muted, lineHeight:1.52,
            fontFamily:"'DM Sans',sans-serif", fontWeight:300,
            display:"-webkit-box", WebkitLineClamp: hero ? 3 : 2,
            WebkitBoxOrient:"vertical", overflow:"hidden"}}>{n.summary}</div>
        )}

        {/* Publisher last, where a wire reader expects attribution — and never omitted. */}
        {n.source && (
          <div style={{marginTop:"auto", paddingTop: hero ? 4 : 2, fontSize:10.5, color:C.dim,
            fontFamily:"'DM Sans',sans-serif", fontWeight:600, letterSpacing:"0.2px"}}>
            {n.source}
          </div>
        )}
      </div>
    </div>
  );

  const cardInner = !hasImage ? textCardInner : (
    <div className="card-hov" style={{background:C.white, border:`1px solid ${C.border}`,
      borderRadius:8, overflow:"hidden", cursor:"pointer", transition:"all 0.2s",
      height: hero ? "auto" : "100%", display:"flex", flexDirection:"column"}}>

      <div style={{height:photoH, position:"relative", overflow:"hidden",
        flexShrink:0, background:`linear-gradient(135deg,${bg1},${bg2})`}}>
        <img
          src={primarySrc || photoSrc}
          alt=""
          onError={e => {
            if (primarySrc && photoSrc) { setImgFailed(true); e.currentTarget.src = photoSrc; }
            else e.currentTarget.style.display = "none";
          }}
          style={{position:"absolute", inset:0, width:"100%", height:"100%",
            objectFit:"cover", objectPosition:"center top", display:"block"}}
        />
        <div style={{position:"absolute", inset:0, pointerEvents:"none",
          background:hero
            ? "linear-gradient(to bottom,rgba(0,0,0,0.1) 0%,rgba(0,0,0,0.02) 35%,rgba(0,0,0,0.78) 100%)"
            : "linear-gradient(to bottom,rgba(0,0,0,0.38) 0%,rgba(0,0,0,0.04) 45%,rgba(0,0,0,0.48) 100%)"}}/>

        {hasValidTicker && (
          <div style={{position:"absolute", top:9, left:9, display:"flex", gap:5, zIndex:2}}>
            <span className="cp-tkr" style={{fontFamily:"'DM Sans',sans-serif", fontSize:10, fontWeight:600, color:"#fff",
              background:"rgba(0,0,0,0.52)", backdropFilter:"blur(6px)",
              padding:"2px 8px", borderRadius:4}}>{n.sym}</span>
            {hasChg && (
              <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:10, fontWeight:600,
                color:isUp?"#5AE87A":"#FF8080", background:"rgba(0,0,0,0.52)", backdropFilter:"blur(6px)",
                padding:"2px 8px", borderRadius:4}}>{fmtP(chgNum)}</span>
            )}
          </div>
        )}

        <div style={{position:"absolute", bottom:hero?72:8, right:10, zIndex:2}}>
          <span style={{fontFamily:"'DM Sans',sans-serif", fontSize:9,
            color:"rgba(255,255,255,0.82)", textShadow:"0 1px 4px rgba(0,0,0,0.7)"}}>{n.source}</span>
        </div>

        {hero && (
          <div style={{position:"absolute", bottom:0, left:0, right:0,
            padding:"16px 16px 14px", zIndex:2}}>
            <div style={{display:"flex", gap:5, marginBottom:7, alignItems:"center"}}>
              <TagBadge tag={n.tag}/>
              <StoryAge n={n} className="cp-num" style={{fontSize:10, color:"rgba(255,255,255,0.65)", marginLeft:"auto",
                  fontFamily:"'DM Sans',sans-serif"}}/>
            </div>
            <div style={{fontSize:19, color:"#fff", lineHeight:1.35, fontWeight:700,
              fontFamily:"'DM Sans',sans-serif", textShadow:"0 2px 10px rgba(0,0,0,0.55)",
              letterSpacing:"-0.3px"}}>{n.headline}</div>
            {showSummary && n.summary && (
              <div style={{fontSize:13, color:"rgba(255,255,255,0.85)", marginTop:8, lineHeight:1.5,
                fontFamily:"'DM Sans',sans-serif", textShadow:"0 1px 6px rgba(0,0,0,0.5)", fontWeight:300,
                display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical", overflow:"hidden"}}>
                {n.summary}
              </div>
            )}
          </div>
        )}
      </div>

      {!hero && (
        <div style={{padding:stacked?"9px 12px 10px":"11px 13px 13px", flex:1}}>
          <div style={{display:"flex", gap:5, marginBottom:5, alignItems:"center"}}>
            <TagBadge tag={n.tag}/>
            <StoryAge n={n} className="cp-num" style={{fontSize:10, color:C.dim, marginLeft:"auto",
                fontFamily:"'DM Sans',sans-serif"}}/>
          </div>
          <div style={{fontSize:stacked?12:large?15:13, color:C.ink, lineHeight:1.42,
            fontWeight:600, fontFamily:"'DM Sans',sans-serif",
            display:"-webkit-box", WebkitLineClamp:stacked?2:3,
            WebkitBoxOrient:"vertical", overflow:"hidden"}}>{n.headline}</div>
        </div>
      )}
    </div>
  );

  if (n.url) {
    return (
      <a href={n.url} target="_blank" rel="noopener noreferrer"
        style={{textDecoration:"none", color:"inherit", display:"block", height: hero ? "auto" : "100%"}}>
        {cardInner}
      </a>
    );
  }
  return cardInner;
}

// ─── SYMBOL SEARCH (nav) ─────────────────────────────────────────────────────
// Submits to /ticker/{SYMBOL}; the ticker page's own validation cascade handles
// junk via its not-found UX (no client-side validation / autocomplete in v1).
export function SymbolSearch({ mobile = false, onNavigate }) {
  const router = useRouter();
  const [v, setV] = useState('');
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(-1);          // highlighted suggestion index
  const timer = useRef(null);
  const blurT = useRef(null);

  const go = (raw) => {
    const s = String(raw || '').trim().toUpperCase();
    if (!s) return;
    setV(''); setResults([]); setActive(-1);
    if (onNavigate) onNavigate();
    // Futures convention "/ES" → URL-safe "FUT.ES" (avoids an encoded slash in the path).
    const target = s.startsWith('/') ? `FUT.${s.slice(1)}` : s;
    router.push(`/ticker/${encodeURIComponent(target)}`);
  };
  const submit = (e) => {
    if (e) e.preventDefault();
    if (active >= 0 && results[active]) return go(results[active].ticker);
    go(v);
  };

  // Debounced autocomplete against /api/symbol-search (skips futures "/…" queries).
  const onChange = (val) => {
    const up = val.toUpperCase();
    setV(up); setActive(-1);
    if (timer.current) clearTimeout(timer.current);
    if (up.trim().length < 1 || up.startsWith('/')) { setResults([]); return; }
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/symbol-search?q=${encodeURIComponent(up.trim())}`);
        const j = r.ok ? await r.json() : null;
        setResults(Array.isArray(j?.results) ? j.results : []);
      } catch { setResults([]); }
    }, 130);
  };

  const onKeyDown = (e) => {
    if (!results.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(results.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(-1, i - 1)); }
    else if (e.key === 'Escape') { setResults([]); setActive(-1); }
  };

  const showDrop = focused && results.length > 0 && !v.startsWith('/');

  return (
    // ⚠️ A FLOOR, NOT A FIXED WIDTH. This was a hard `width: 210` inside a group that refused to
    // shrink, so the search kept every one of its pixels while navigation destinations were being
    // clipped off the end of the bar. It now gives ground first, down to 132px — still wide enough
    // to type a symbol and read it back — and only then do links move into More.
    <form onSubmit={submit} style={{ position: "relative", display: "flex", alignItems: "center",
      height: mobile ? 44 : 32,
      ...(mobile ? { width: "100%" } : { flex: "0 1 210px", minWidth: 132, maxWidth: 210 }),
      background: "#FFFFFF", borderRadius: 999,
      border: `1px solid ${focused ? "#1E5C38" : "rgba(0,0,0,0.08)"}` }}>
      <button type="submit" aria-label="Search ticker symbol" tabIndex={-1}
        style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)",
          background: "transparent", border: "none", padding: 0, margin: 0, cursor: "pointer",
          display: "flex", alignItems: "center" }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1E5C38"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      </button>
      <input type="text" value={v} onChange={e => onChange(e.target.value)} onKeyDown={onKeyDown}
        onFocus={() => { setFocused(true); if (blurT.current) clearTimeout(blurT.current); }}
        onBlur={() => { blurT.current = setTimeout(() => setFocused(false), 160); }}
        aria-label="Search ticker symbol" placeholder={mobile ? "Ticker, company, or /ES…" : "Search ticker…"}
        className="cp-nav-search-input"
        style={{ width: "100%", height: "100%", background: "transparent", border: "none", outline: "none",
          color: "#1A1A1A", fontFamily: "'DM Sans',sans-serif", fontSize: mobile ? 16 : 14, letterSpacing: "0.5px",
          padding: "0 14px 0 36px", borderRadius: 999, minWidth: 0 }} />

      {showDrop && (
        <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, zIndex: 200,
          background: "#FFFFFF", border: "1px solid rgba(0,0,0,0.10)", borderRadius: 10,
          boxShadow: "0 10px 28px rgba(0,0,0,0.16)", overflow: "hidden", maxHeight: 320, overflowY: "auto" }}>
          {results.map((r, i) => (
            <button key={r.ticker + i} type="button"
              onMouseDown={(e) => { e.preventDefault(); go(r.ticker); }}
              onMouseEnter={() => setActive(i)}
              style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left",
                padding: "8px 12px", background: i === active ? "#F0F5F1" : "#FFFFFF", border: "none",
                borderBottom: i < results.length - 1 ? "1px solid #F0F0EC" : "none", cursor: "pointer" }}>
              <TickerLogo symbol={r.ticker} size={20} />
              <span className="cp-tkr" style={{ fontSize: 13, fontWeight: 700, color: "#1E5C38", flexShrink: 0 }}>{r.ticker}</span>
              <span style={{ fontSize: 12, color: "#6B7280", fontWeight: 300, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}</span>
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

// ─── ENTITY SEARCH (reusable typeahead — politicians, institutions, …) ───────
// Debounced autocomplete: hits `${endpoint}<q>` expecting { results: [...] }, shows a
// dropdown, keyboard-navigable, routes to hrefFor(item) on pick. The caller supplies
// renderRow(item, isActive) so each page styles its own rows. Mirrors SymbolSearch.
export function EntitySearch({ endpoint, placeholder = 'Search…', hrefFor, onSelect, renderRow, minChars = 2, width = 340, autoFocus = false }) {
  const router = useRouter();
  const [v, setV] = useState('');
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const timer = useRef(null);
  const blurT = useRef(null);

  const pick = (item) => {
    if (!item) return;
    setV(''); setResults([]); setActive(-1);
    if (onSelect) onSelect(item); else router.push(hrefFor(item));   // onSelect = filter in place; else navigate
  };

  const onChange = (val) => {
    setV(val); setActive(-1);
    if (timer.current) clearTimeout(timer.current);
    if (val.trim().length < minChars) { setResults([]); setLoading(false); return; }
    setLoading(true);
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`${endpoint}${encodeURIComponent(val.trim())}`);
        const j = r.ok ? await r.json() : null;
        setResults(Array.isArray(j?.results) ? j.results : []);
      } catch { setResults([]); }
      finally { setLoading(false); }
    }, 140);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(results.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(-1, i - 1)); }
    else if (e.key === 'Enter') { if (active >= 0 && results[active]) { e.preventDefault(); pick(results[active]); } }
    else if (e.key === 'Escape') { setResults([]); setActive(-1); }
  };

  const showDrop = focused && v.trim().length >= minChars;

  return (
    <div style={{ position: 'relative', width, maxWidth: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', height: 40, background: C.white,
        borderRadius: 999, border: `1px solid ${focused ? C.green : C.border}`, transition: 'border-color 0.15s' }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.green} strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 14, flexShrink: 0 }} aria-hidden="true">
          <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input value={v} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown}
          onFocus={() => { setFocused(true); if (blurT.current) clearTimeout(blurT.current); }}
          onBlur={() => { blurT.current = setTimeout(() => setFocused(false), 160); }}
          placeholder={placeholder} aria-label={placeholder} autoFocus={autoFocus}
          style={{ width: '100%', height: '100%', background: 'transparent', border: 'none', outline: 'none',
            color: C.text, fontFamily: "'DM Sans',sans-serif", fontSize: 14, padding: '0 14px 0 10px', borderRadius: 999, minWidth: 0 }} />
      </div>
      {showDrop && (
        <div style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 200,
          background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
          boxShadow: '0 10px 28px rgba(0,0,0,0.16)', overflow: 'hidden', maxHeight: 380, overflowY: 'auto' }}>
          {results.length === 0 ? (
            <div style={{ padding: '12px 14px', fontSize: 13, color: C.muted, fontFamily: "'DM Sans',sans-serif" }}>
              {loading ? 'Searching…' : 'No matches'}
            </div>
          ) : results.map((item, i) => (
            <button key={(item.slug || '') + i} type="button"
              onMouseDown={(e) => { e.preventDefault(); pick(item); }}
              onMouseEnter={() => setActive(i)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
                padding: '9px 12px', background: i === active ? C.surface : C.white, border: 'none',
                borderBottom: i < results.length - 1 ? `1px solid ${C.surface}` : 'none', cursor: 'pointer' }}>
              {renderRow(item, i === active)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── TOP NAV (sticky) ───────────────────────────────────────────────────────
/**
 * ONE EVIDENCE ALERT IN THE BELL.
 *
 * ⚠️ EVERY WORD IS THE EVIDENCE ENGINE'S. The ticker, the family's name and the factual summary
 * were written when the alert was persisted; nothing is composed here and nothing is characterised
 * as good or bad news. The row says what became public and when, and links to where it is verified.
 *
 * ⚠️ IT NAVIGATES, EVERYWHERE. It used to be intercepted inside the Terminal to open an Evidence
 * panel on a bus; that panel was removed for duplicating Pit Consensus, so the row is the plain
 * link it always was underneath. The ticker page is where the alert's own evidence is documented,
 * and marking it read is still the click's other job.
 */
function EvidenceAlertRow({ a, onRead, onClose }) {
  const open = () => { onRead(a.id); onClose?.(); };
  return (
    <a href={`/ticker/${encodeURIComponent(a.ticker)}`} onClick={open}
      style={{ display: 'block', padding: '10px 14px', borderBottom: `1px solid ${C.surface}`, textDecoration: 'none',
        background: a.read ? C.white : C.greenLight, fontFamily: "'DM Sans',sans-serif" }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span className="cp-tkr" style={{ fontSize: 12, fontWeight: 700, color: C.ink }}>{a.ticker}</span>
        <span style={{ fontSize: 11, color: C.muted }}>{a.title}</span>
        <span style={{ marginLeft: 'auto', fontSize: 10, color: C.dim, flexShrink: 0 }}>{timeAgo(minsSince(a.publicTime))}</span>
      </div>
      <div style={{ fontSize: 11, color: C.text, marginTop: 2, lineHeight: 1.35 }}>{a.detail}</div>
    </a>
  );
}
// Notification bell for the nav (signed-in). Polls unread count; opening marks all read.
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState([]);
  const [unread, setUnread] = useState(0);
  // ⚠️ EVIDENCE ALERTS ARE A SEPARATE SOURCE IN THE SAME BELL. They are not social records and
  // do not fit pit_notifications, which requires an actor; merging them into that table would
  // mean inventing a fake actor for every 8-K. Two reads, one dropdown, one badge — and the
  // social half is untouched.
  const [alerts, setAlerts] = useState([]);
  const [alertUnread, setAlertUnread] = useState(0);

  const load = async () => {
    try {
      const r = await fetch('/api/notifications', { cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      if (j) { setList(j.notifications || []); setUnread(j.unread || 0); }
    } catch { /* ignore */ }
    try {
      const r = await fetch('/api/evidence-alerts/inbox', { cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      if (j) { setAlerts(j.alerts || []); setAlertUnread(j.unread || 0); }
    } catch { /* a failed alert read shows no alerts, never a wrong count */ }
  };
  useEffect(() => { load(); const id = setInterval(load, 60000); return () => clearInterval(id); }, []);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    // ⚠️ OPENING CLEARS THE SOCIAL HALF ONLY, WHICH IS THE BEHAVIOUR THAT WAS ALREADY HERE.
    // An evidence alert is marked read when it is actually opened, or by Mark all read — a
    // glance at the bell should not silently discard the thing the trader asked to be told.
    if (next && unread > 0) { setUnread(0); try { await fetch('/api/notifications', { method: 'POST' }); } catch { /* ignore */ } }
  };

  const readAlert = async (id) => {
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)));
    setAlertUnread((n) => Math.max(0, n - 1));
    try { await fetch('/api/evidence-alerts/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }); } catch { /* ignore */ }
  };
  const readAllAlerts = async () => {
    setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
    setAlertUnread(0);
    try { await fetch('/api/evidence-alerts/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) }); } catch { /* ignore */ }
  };

  const verb = (n) => n.type === 'follow' ? 'followed you'
    : n.type === 'like' ? 'liked your post'
    : n.type === 'comment' ? 'commented on your post'
    : n.type === 'alert' ? 'triggered an alert' : 'sent you an update';
  // ⚠️ /terminal IS RETIRED, so an alert notification pointed at a redirect. It now goes to the
  // ticker the alert is about when one is known, and to Pit Wire otherwise — which is where the
  // evidence behind an alert actually lives. Sending it to /markets (where /terminal now redirects)
  // would have been a working link to the wrong place.
  const href = (n) => (n.type === 'follow' && n.actorHandle) ? `/u/${n.actorHandle}`
    : n.type === 'alert' ? (n.ticker ? `/ticker/${n.ticker}` : '/news')
    : '/feed';

  return (
    <div className="cp-nav-notifications" style={{ position: 'relative', display: 'inline-flex' }}>
      <button onClick={toggle} aria-label="Notifications"
        style={{ position: 'relative', background: 'transparent', border: 'none', cursor: 'pointer', color: '#fff', padding: '4px 6px', lineHeight: 0, display: 'inline-flex' }}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {(unread + alertUnread) > 0 && (
          <span className="cp-num" style={{ position: 'absolute', top: -3, right: -3, background: '#E5484D', color: '#fff',
            borderRadius: 10, fontSize: 9, minWidth: 15, height: 15, padding: '0 3px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {(unread + alertUnread) > 9 ? '9+' : (unread + alertUnread)}
          </span>
        )}
      </button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 200 }} />
          <div className="cp-notification-panel" style={{ position: 'absolute', top: '135%', right: 0, width: 320, maxHeight: 420, overflowY: 'auto',
            background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', zIndex: 201 }}>
            {alerts.length > 0 && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', padding: '10px 14px', borderBottom: `1px solid ${C.border}`, fontFamily: "'DM Sans',sans-serif" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: C.ink }}>Evidence Alerts</span>
                  {alertUnread > 0 && (
                    <button onClick={readAllAlerts} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', fontSize: 10.5, fontWeight: 700, color: C.muted, fontFamily: 'inherit', padding: 0 }}>Mark all read</button>
                  )}
                </div>
                {alerts.map((a) => (
                  <EvidenceAlertRow key={`ea-${a.id}`} a={a} onRead={readAlert} onClose={() => setOpen(false)} />
                ))}
                {/* ⚠️ WHAT SUBSCRIBING ACTUALLY PROMISES. The worker runs on a schedule, is bounded
                    per run and fails closed on a resolution error — so an alert can legitimately be
                    late, missing or absent, and nothing else in the product said so. One line, at
                    the foot of the list where it is read once rather than shouted on every row. */}
                <div style={{ padding: '8px 14px 10px', fontSize: 10, color: C.dim, lineHeight: 1.45,
                  fontFamily: "'DM Sans',sans-serif", borderBottom: `1px solid ${C.surface}` }}>
                  Alerts are informational and may be delayed, incomplete, or unavailable. Delivery is not guaranteed.
                </div>
              </>
            )}
            <div style={{ padding: '10px 14px', borderBottom: `1px solid ${C.border}`, borderTop: alerts.length ? `1px solid ${C.border}` : 'none', fontSize: 12, fontWeight: 700, color: C.ink, fontFamily: "'DM Sans',sans-serif" }}>
              Notifications
            </div>
            {list.length === 0 && alerts.length === 0 ? (
              <div style={{ padding: '24px 14px', textAlign: 'center', color: C.dim, fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>Nothing yet.</div>
            ) : list.map((n) => (
              <a key={n.id} href={href(n)}
                style={{ display: 'flex', gap: 9, padding: '10px 14px', borderBottom: `1px solid ${C.surface}`,
                  textDecoration: 'none', background: n.read ? C.white : C.greenLight, fontFamily: "'DM Sans',sans-serif" }}>
                {n.actorAvatar
                  ? <img src={n.actorAvatar} alt="" width={30} height={30} style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                  : <span style={{ width: 30, height: 30, borderRadius: '50%', background: C.green, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, flexShrink: 0 }}>{(n.actorName || 'T').slice(0, 1).toUpperCase()}</span>}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: C.ink, lineHeight: 1.4 }}><b>{n.actorName}</b> {verb(n)}</div>
                  {n.excerpt && <div style={{ fontSize: 11, color: C.muted, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>“{n.excerpt}”</div>}
                  <div style={{ fontSize: 10, color: C.dim, marginTop: 2 }}>{timeAgo(minsSince(n.createdAt))}</div>
                </div>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * HOW MANY NAV ITEMS FIT IN THE SPACE THE NAV ACTUALLY HAS.
 *
 * ⚠️ THE BUG THIS EXISTS FOR: the nav was the only shrinkable child of the header (`flex: 1 1 auto;
 * min-width: 0; overflow: hidden`) while the search/account group was `flexShrink: 0`. Every open
 * dock narrows #cp-shell by 330px — the header is INSIDE the shell, so it shrank correctly — and
 * all of that loss came out of the nav, which then silently clipped its tail. Politicians and
 * Institutions are last in source order, so they were the first to disappear, and `overflow:
 * hidden` put them outside the clip rect where they could not even be clicked.
 *
 * ⚠️ AND WHY MEDIA QUERIES COULD NEVER HAVE FIXED IT. The existing responsive rules are all
 * `@media (max-width: 860px)` — VIEWPORT width. With two docks open on a 1920px monitor the
 * viewport is still 1920, so the rule never matches, the hamburger never appears, and the full
 * desktop link row stays mounted inside a 1260px shell. The measurement has to be of the
 * container, which is what ResizeObserver gives and a media query cannot.
 *
 * Measurement comes from a hidden row holding every link at its natural width, so widths are
 * always available even for items currently in the overflow menu — measuring the visible row
 * instead would be circular, since hiding an item destroys the width you need to decide whether
 * to hide it.
 */
function useNavOverflow(count, alwaysMore = false) {
  const barRef = useRef(null);
  const measureRef = useRef(null);
  const [visible, setVisible] = useState(count);

  useEffect(() => {
    const bar = barRef.current, meas = measureRef.current;
    if (!bar || !meas) return;

    const recompute = () => {
      const kids = Array.from(meas.children);
      if (!bar.clientWidth || kids.length === 0) return;
      // ⚠️ clientWidth INCLUDES PADDING, AND THIS ROW HAS 24px OF IT.
      //
      // The links start after that padding, so the usable width is clientWidth minus the
      // horizontal padding. Measuring against the padded number told the layout it had 24px more
      // room than it did — just enough for the last item, usually "More ▾", to sit past the edge
      // of a container with overflow:hidden and render visibly cut off. The extra pixel is for
      // sub-pixel rounding, which at some zoom levels clips a glyph on its own.
      const cs = getComputedStyle(bar);
      const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const usable = bar.clientWidth - pad - 1;
      // Last child of the measuring row is the "More" control, measured at its real width rather
      // than guessed — a wrong reservation here is what makes the last item flicker in and out.
      setVisible(fitCount(
        kids.slice(0, count).map((k) => k.getBoundingClientRect().width),
        usable,
        kids.length > count ? kids[count].getBoundingClientRect().width : 0,
        16,
        alwaysMore,
      ));
    };

    recompute();
    const ro = new ResizeObserver(recompute);
    ro.observe(bar);
    // Fonts land after first paint and change every width — re-measure once they do.
    if (document.fonts?.ready) document.fonts.ready.then(recompute).catch(() => {});
    return () => ro.disconnect();
  }, [count, alwaysMore]);

  return { barRef, measureRef, visible };
}

export function TopNav({ active }) {
  const { isSignedIn } = useAuth();
  // Nav lists only dense rooms (A5). Screener restored in C3; Crypto remains hidden; the chart and compare workspaces are in More.
  // Logo is the home link. Watchlist (signed-in), Log In/Start Free render separately below.
  // ── ⚠️ THE ORDER HERE IS THE PRIORITY ORDER, AND OVERFLOW READS IT ────────
  //
  // useNavOverflow keeps the leading items and pushes the tail into More as the bar narrows, so
  // this list is not just what appears — it is what survives first. The evidence products the
  // product is built on lead it; the rest fall back into the menu on a narrow screen, which is the
  // existing responsive behaviour and is deliberately unchanged.
  //
  // ⚠️ FEED IS HIDDEN, NOT REMOVED. /feed, its components and its APIs are all untouched and the
  // route still serves — it is out of this array only, because the feature is being reworked and a
  // nav slot is a promise about what is finished. Do not delete anything behind it.
  //
  // ⚠️ INSTITUTIONS SITS BETWEEN POLITICIANS AND NEWS, AND THAT POSITION IS THE SPECIFICATION.
  // It briefly left the nav when More's contents were given exhaustively; it is back as a top-level
  // link, not a menu item, so it is the ownership trio — Insiders, Politicians, Institutions —
  // reading together before the general-interest rooms. Moving it changes which link survives first
  // as the bar narrows, so do not reorder it casually.
  // ⚠️ SCAN IS HIDDEN, NOT REMOVED — the same treatment Feed has, and for a sharper reason.
  //
  // Pit Scan is a Terminal TOOL, not a destination. It answers "what is moving right now" while you
  // are working, beside a chart and a watchlist; a top-level nav slot said it was a place you go
  // instead, which is a different product. It remains a Terminal panel, its /scan route still serves,
  // and every component, hook and API behind it is untouched — it is out of this array only.
  //
  // Pit CONSENSUS stays, and the two are not interchangeable: Consensus is a standalone board with
  // its own page, its own URL people share, and its own answer. Scan is the instrument you use.
  // ⚠️ SCREENER LEADS, AND IT USED TO BE LAST, WHICH MEANT IT WAS NEVER THERE.
  //
  // Measured in a real browser against the deployed site, reading the anchors a reader can actually
  // see in the header: at 1920×1080 six of these seven rendered and Screener was not one of them —
  // last in the priority order is first into More, at every width. At 1440×900, which is an ordinary
  // desktop, only "Pit Scan" survived; the rest, Screener included, were inside the menu. A reader
  // at 1440 therefore had a one-link primary navigation.
  //
  // The journey the product is built around starts at the screener: discovery → a ticker page →
  // the evidence board → a watchlist or portfolio. Its entry point cannot be the one link that
  // never fits. Pit Scan moves to the tail for the reason this file already gives two paragraphs
  // down — it is a Terminal INSTRUMENT rather than a destination — so demoting it costs the least.
  //
  // ⚠️ THE OVERFLOW RULE IS UNCHANGED. This is the priority order, not a layout change: nothing was
  // added, nothing was removed, and the responsive behaviour is the same mechanism it always was.
  const links = ["Screener", "Pit Consensus", "Insiders", "Politicians", "Institutions", "News", "Pit Scan"];

  /**
   * ⚠️ DESTINATIONS THAT LIVE ONLY IN "MORE", NEVER IN THE TOP ROW.
   *
   * Fear & Greed was deliberately removed from the permanent navigation, but a page reachable only
   * from one card on the homepage is a page nobody finds from anywhere else. These items are always
   * in the menu regardless of how much room the bar has, which is a different thing from the
   * OVERFLOW items below — those are top-level links that happened not to fit.
   *
   * Because this list is non-empty, the More control now always exists, so its width is always
   * reserved by the overflow maths. See the alwaysMore argument to useNavOverflow.
   */
  const MENU_ONLY = ["Academy", "Charts", "Compare", "Earnings", "ETFs", "Short Interest", "Market Discovery", "Dividends", "Fear & Greed", "Heatmap", "Watchlist", "Portfolio"];
  const [menuOpen, setMenuOpen] = useState(false);
  const burgerRef = useRef(null);
  const openSearch = () => {
    setMenuOpen(true);
    requestAnimationFrame(() => document.querySelector('#cp-mobile-menu input[aria-label="Search ticker symbol"]')?.focus());
  };
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = e => { if (e.key === 'Escape') { setMenuOpen(false); burgerRef.current?.focus(); } };
    const mq = window.matchMedia('(max-width: 860px)');
    const onResize = () => { if (!mq.matches) setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onResize);
    return () => { document.removeEventListener('keydown', onKey); mq.removeEventListener('change', onResize); };
  }, [menuOpen]);
  const [moreOpen, setMoreOpen] = useState(false);
  // Where the fixed-position panel goes, measured from the button when it opens. Fixed coordinates
  // are viewport coordinates, so they cannot be expressed in CSS relative to the trigger.
  const [morePos, setMorePos] = useState({ top: 60, right: 24 });
  const moreBtnRef = useRef(null);
  const moreTimer = useRef(null);

  const openMore = useCallback(() => {
    clearTimeout(moreTimer.current);
    const r = moreBtnRef.current?.getBoundingClientRect();
    if (r) {
      // Clamped so the panel stays on screen and never pushes the page sideways.
      const right = Math.max(8, Math.min(window.innerWidth - 8, window.innerWidth - r.right));
      setMorePos({ top: Math.round(r.bottom + 10), right: Math.round(right) });
    }
    setMoreOpen(true);
  }, []);

  // ⚠️ A DELAY, NOT AN IMMEDIATE CLOSE. The pointer has to cross the gap between the button and
  // the panel; closing on the first `mouseleave` would shut the menu out from under it. 220ms is
  // long enough to survive the transit and short enough not to feel stuck open.
  const closeMoreSoon = useCallback(() => {
    clearTimeout(moreTimer.current);
    moreTimer.current = setTimeout(() => setMoreOpen(false), 220);
  }, []);

  useEffect(() => () => clearTimeout(moreTimer.current), []);

  // Escape closes from anywhere, which is what a keyboard user expects of an open menu, and the
  // focus returns to the control that opened it rather than being dropped on the document.
  useEffect(() => {
    if (!moreOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { setMoreOpen(false); moreBtnRef.current?.focus(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  // A fixed panel does not travel with the page, so a scroll or resize would leave it stranded
  // beside nothing. Closing is the honest response and matches what every native menu does.
  useEffect(() => {
    if (!moreOpen) return undefined;
    const close = () => setMoreOpen(false);
    window.addEventListener('scroll', close, { passive: true });
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close); window.removeEventListener('resize', close); };
  }, [moreOpen]);
  // Container-width driven, not viewport-width driven — see useNavOverflow.
  const { barRef, measureRef, visible } = useNavOverflow(links.length, MENU_ONLY.length > 0);
  // What the menu shows: whatever did not fit, plus the destinations that are menu-only by design.
  const overflowed = [...links.slice(visible), ...MENU_ONLY];
  // A dock closing widens the bar and pulls items back inline; a menu left open over nothing is
  // a stale menu, so it closes when its contents become empty.
  useEffect(() => { if (overflowed.length === 0) setMoreOpen(false); }, [overflowed.length]);
  const linkColor = (l) => active === l ? "#FFFFFF" : "rgba(255,255,255,0.75)";
  // Most links map to /<lowercased>; multi-word names get an explicit path.
  const hrefFor = (l) => (l === "Academy" ? "/learn"
    : l === "Pit Consensus" ? "/consensus"
    : l === "Earnings" ? "/earnings-calendar"
    : l === "Short Interest" ? "/short-interest"
    : l === "Market Discovery" ? "/market-discovery"
    : l === "Fear & Greed" ? "/fear-greed"
      : l === "Pit Scan" ? "/scan"
      : `/${l.toLowerCase()}`);
  return (
    /* ── ⚠️ THE HEADER OWNS ITS OWN TYPOGRAPHY. IT USED TO BORROW THE PAGE'S. ──────────
     *
     * Not one element in this component declared a font-family, so the whole bar inherited
     * whatever sat above it. On the homepage, /dividends and /heatmap that is a page wrapper
     * carrying `fontFamily: "'DM Sans',sans-serif"`, so the nav looked right by luck. /fear-greed
     * returns a bare fragment with no wrapper — and nothing in this app sets a document font at
     * all — so its nav inherited the BROWSER DEFAULT and rendered in Times New Roman.
     *
     * So the bug was never serif leaking IN; it was the sans never arriving. A page that forgets a
     * wrapper must not be able to restyle the global header, which means the header has to state
     * its own font rather than depend on its surroundings. Inline here, plus the `.cp-topnav`
     * rules in BrandStyles, which also beat a page-level selector aimed at elements INSIDE the bar.
     *
     * ⚠️ THE LOGO IS DELIBERATELY UNAFFECTED. Its two spans set Cormorant Garamond inline, and an
     * inline declaration beats both of these — which is exactly why the wordmark keeps its serif
     * while everything around it does not. Same for .cp-num / .cp-tkr, which carry !important.
     */
    <div className="cp-topnav" style={{background:C.navBg, height:50, display:"flex", alignItems:"center",
      justifyContent:"space-between", padding:"0 24px", position:"sticky", top:0, zIndex:100,
      fontFamily:"'DM Sans',sans-serif",
      borderBottom:"1px solid rgba(255,255,255,0.15)"}}>
      <a className="cp-nav-logo" href="/" style={{textDecoration:"none"}}><Logo dark/></a>

      {/* Desktop links — hidden ≤860px via .cp-nav-links, and beyond that width the count is
          decided by the CONTAINER, so opening a dock moves items into More instead of clipping.

          ⚠️ flexShrink:0 + nowrap ON EVERY ITEM IS LOAD-BEARING. Default flex children are
          `0 1 auto`, so before anything was clipped the labels squashed to min-content and
          "Pit Consensus" wrapped to two lines inside a 50px bar. Refusing to shrink is what makes
          a link's measured width its real width, which is the number the overflow maths needs. */}
      <div ref={barRef} className="cp-nav-links" style={{gap:16, alignItems:"center", marginLeft:24,
        paddingLeft:24, flex:"1 1 auto", minWidth:0, overflow:"hidden", position:"relative"}}>
        {links.slice(0, visible).map(l => (
          <a key={l} href={hrefFor(l)} className="nbtn"
            style={{fontSize:15, color:linkColor(l), cursor:"pointer", transition:"color 0.2s",
              fontWeight: active === l ? 600 : 400, letterSpacing:"0.02em", textDecoration:"none",
              flexShrink:0, whiteSpace:"nowrap",
              borderBottom: active === l ? "2px solid #5AB87A" : "none", paddingBottom: active === l ? 2 : 0}}>
            {l}
          </a>
        ))}

        {overflowed.length > 0 && (
          // ⚠️ HOVER AND CLICK BOTH OPEN IT, AND THE LEAVE IS DELAYED ON PURPOSE. The panel sits a
          // few pixels below the button, so a pointer travelling towards it crosses a gap that
          // belongs to neither element. Closing on `mouseleave` immediately would shut the menu
          // under the cursor mid-journey; a short timer covers the transit without feeling slow.
          // Both handlers live on the WRAPPER so moving from the button into the panel never
          // leaves the hover region at all.
          <div style={{position:"relative", flexShrink:0}}
            onMouseEnter={openMore} onMouseLeave={closeMoreSoon}>
            <button type="button"
              ref={moreBtnRef}
              onClick={() => (moreOpen ? setMoreOpen(false) : openMore())}
              // Escape closes from anywhere inside the control; Enter/Space are the button's own.
              onKeyDown={(e) => { if (e.key === 'Escape') { setMoreOpen(false); moreBtnRef.current?.focus(); } }}
              aria-haspopup="menu" aria-expanded={moreOpen}
              style={{background:"transparent", border:"none", cursor:"pointer", padding:0,
                fontSize:15, fontFamily:"inherit", whiteSpace:"nowrap", letterSpacing:"0.02em",
                // An active destination hiding inside More must still look active, or the header
                // claims you are nowhere.
                color: overflowed.includes(active) ? "#FFFFFF" : "rgba(255,255,255,0.75)",
                fontWeight: overflowed.includes(active) ? 600 : 400,
                borderBottom: overflowed.includes(active) ? "2px solid #5AB87A" : "none",
                paddingBottom: overflowed.includes(active) ? 2 : 0}}>
              More ▾
            </button>
            {moreOpen && (
              <>
                {/* Click-away, behind the panel and in front of everything else. */}
                <div onClick={() => setMoreOpen(false)}
                  style={{position:"fixed", inset:0, zIndex:150}} />
                {/* ⚠️ `fixed`, NOT `absolute`, AND THAT IS THE BUG. The nav-links row carries
                    `overflow:hidden` + `position:relative` — load-bearing for the overflow maths —
                    so it is simultaneously this panel's containing block AND its clipper. An
                    absolutely-positioned menu was cropped to a 50px-tall bar: it opened correctly
                    every time and was invisible, which reads exactly like "More does not work".
                    Fixed positioning escapes the clip without touching the overflow algorithm;
                    the coordinates come from the button's own rect, and `right` is clamped so the
                    panel cannot leave the viewport or widen the page. */}
                <div role="menu" aria-label="More destinations"
                  style={{position:"fixed", top:morePos.top, right:morePos.right, zIndex:151,
                  background:C.white, border:`1px solid ${C.border}`, borderRadius:8,
                  boxShadow:"0 8px 28px rgba(0,0,0,0.16)", padding:"6px 0", minWidth:190,
                  maxHeight:"calc(100vh - 70px)", overflowY:"auto"}}>
                  {overflowed.map(l => (
                    <a key={l} href={hrefFor(l)} onClick={() => setMoreOpen(false)}
                      style={{display:"block", padding:"9px 16px", fontSize:14, textDecoration:"none",
                        whiteSpace:"nowrap", fontFamily:"'DM Sans',sans-serif",
                        color: active === l ? C.green : C.text,
                        fontWeight: active === l ? 700 : 400,
                        background: active === l ? C.greenLight : "transparent"}}
                      onMouseEnter={e => { if (active !== l) e.currentTarget.style.background = C.surface; }}
                      onMouseLeave={e => { if (active !== l) e.currentTarget.style.background = "transparent"; }}>
                      {l}
                    </a>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* THE MEASURING ROW. Every link plus the More control at natural width, laid out but never
          painted, so the widths of items currently inside More are still knowable. aria-hidden and
          inert to assistive tech and hit-testing — it is a ruler, not a second navigation. */}
      {/* ⚠️ ZERO-SIZE CLIPPER AROUND THE RULER. The measuring row is ~900px of nowrap text; left
          loose it would be a 900px absolutely-positioned box inside a 375px header on a phone,
          which is horizontal page scroll — the one side effect this fix must not introduce. The
          wrapper is 0×0 with overflow hidden, so the row has no layout footprint at any width
          while its children still report their natural widths to getBoundingClientRect. */}
      <div aria-hidden="true" style={{position:"absolute", width:0, height:0, overflow:"hidden"}}>
        <div ref={measureRef} style={{position:"absolute", top:0, left:0,
          display:"flex", gap:16, whiteSpace:"nowrap"}}>
          {links.map(l => (
            <span key={l} style={{fontSize:15, letterSpacing:"0.02em",
              fontWeight: active === l ? 600 : 400, flexShrink:0}}>{l}</span>
          ))}
          <span style={{fontSize:15, letterSpacing:"0.02em", flexShrink:0}}>More ▾</span>
        </div>
      </div>

      {/* ⚠️ THIS GROUP WAS flexShrink:0, WHICH IS WHY THE NAV PAID FOR EVERY OPEN DOCK ON ITS OWN.
          It now shrinks — but only by squeezing the search box, which has its own floor. The
          controls that cannot usefully get smaller (theme, auth, avatar, burger) keep
          flexShrink:0 individually, so an account button is never the thing that gets crushed. */}
      <div className="cp-nav-controls" style={{display:"flex", gap:8, alignItems:"center", marginLeft:20, minWidth:0}}>
        <span className="cp-nav-search" style={{minWidth:0, flexShrink:1}}><SymbolSearch /></span>
        <span className="cp-nav-theme"><ThemeToggle style={{color:"rgba(255,255,255,0.85)", flexShrink:0}} /></span>
        {!isSignedIn && <TickerAuthLink className="cp-nav-quick-login" href="/sign-in"
          style={{color:"#fff", border:"1px solid rgba(255,255,255,0.4)", borderRadius:5,
            minHeight:38, padding:"0 9px", whiteSpace:"nowrap", textDecoration:"none",
            alignItems:"center", justifyContent:"center", fontSize:13, flexShrink:0}}>Log In</TickerAuthLink>}
        {/* Log In / Start Free are hidden ≤430px via .cp-nav-auth and reappear inside the menu.
            Measured: with both buttons in this row the hamburger sat at x384-420, so at 320/360/390
            it was 100/60/30px PAST the right edge and the menu could not be opened at all — and at
            320 "Start Free" itself rendered as "Star". Dropping them below 430 is what gives the
            burger its space back; nothing is lost, because the menu carries both. */}
        <SignedIn><NotificationBell/></SignedIn>
        <span className="cp-nav-auth" style={{display:"contents"}}>
        {!isSignedIn && <>
          <TickerAuthLink href="/sign-in" style={{background:"transparent", border:"1px solid rgba(255,255,255,0.4)",
            color:"rgba(255,255,255,0.9)", height:32, padding:"0 16px", borderRadius:5, fontSize:13,
            cursor:"pointer", textDecoration:"none", display:"inline-flex", alignItems:"center",
            fontFamily:"'DM Sans',sans-serif", fontWeight:300}}
            onMouseEnter={e => { e.currentTarget.style.color = "#FFFFFF"; }}
            onMouseLeave={e => { e.currentTarget.style.color = "rgba(255,255,255,0.75)"; }}>
            Log In
          </TickerAuthLink>
          <TickerAuthLink href="/sign-up" style={{background:"#FFFFFF", border:"none", color:"#1E5C38",
            height:32, padding:"0 18px", borderRadius:5, fontSize:13, fontWeight:600,
            textDecoration:"none", display:"inline-flex", alignItems:"center", cursor:"pointer",
            fontFamily:"'DM Sans',sans-serif"}}
            onMouseEnter={e => e.currentTarget.style.background = "#F5F6F3"}
            onMouseLeave={e => e.currentTarget.style.background = "#FFFFFF"}>
            Start Free
          </TickerAuthLink>
        </>}
        <SignedIn>
          {/* Watchlist lives in the right-edge WatchlistDock now (desktop); still in the mobile menu. */}
          {/* ⚠️ THE NATIVE MENU REPLACES CLERK'S PREBUILT DROPDOWN, NOT CLERK. Authentication, the
              session, sign-out and account security remain Clerk's; /account is still Clerk's own
              hosted UserProfile. What goes is the generic white card carrying "Secured by Clerk"
              and "Development mode" in the middle of our header. No CSS is used to hide Clerk DOM —
              the component simply is not mounted. */}
          <AccountMenu/>
        </SignedIn>
        </span>

        <button type="button" className="cp-nav-mobile-search" onClick={openSearch} aria-label="Open ticker search"
          style={{background:"transparent", color:"#fff", border:"none", padding:0, flexShrink:0, alignItems:"center", justifyContent:"center"}}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l5 5"/></svg>
        </button>
        {/* Hamburger — shown ≤860px via .cp-nav-burger. 44x38 rather than 36x30: it is the ONLY way
            to reach navigation on a phone, so it is the last control that should be hard to hit. */}
        <button ref={burgerRef} className="cp-nav-burger" onClick={() => setMenuOpen(o => !o)} aria-label="Menu"
          aria-expanded={menuOpen} aria-controls="cp-mobile-menu"
          style={{background:"transparent", border:"1px solid rgba(255,255,255,0.4)", color:"#fff",
            borderRadius:5, width:44, height:38, alignItems:"center", justifyContent:"center",
            fontSize:18, cursor:"pointer", padding:0, flexShrink:0}}>
          {menuOpen ? "✕" : "☰"}
        </button>
      </div>

      {/* Mobile dropdown — overlays below the bar, shown ≤860px when open */}
      {menuOpen && (
        <div id="cp-mobile-menu" className="cp-nav-menu" style={{position:"absolute", top:50, left:0, right:0,
          flexDirection:"column", background:C.navBg, borderBottom:"1px solid rgba(255,255,255,0.15)",
          boxShadow:"0 8px 16px rgba(0,0,0,0.25)",
          // The menu can outgrow a short landscape phone, so it scrolls rather than running off.
          maxHeight:"calc(100dvh - 50px - env(safe-area-inset-bottom, 0px))", overflowY:"auto", overscrollBehavior:"contain"}}>
          <div style={{padding:"11px 24px", borderBottom:"1px solid rgba(255,255,255,0.1)"}}>
            <SymbolSearch mobile onNavigate={() => setMenuOpen(false)} />
          </div>
          {/* The auth pair, for the widths where the bar no longer shows it. `.cp-nav-auth-menu`
              is display:none above 430px, so a tablet that still shows the buttons in the bar does
              not get a duplicate pair here. Full-width rows, 44px tall. */}
          {!isSignedIn && <>
            <div className="cp-nav-auth-menu" style={{gap:10, padding:"12px 24px 14px",
              borderTop:"1px solid rgba(255,255,255,0.1)"}}>
              <TickerAuthLink href="/sign-in" onClick={() => setMenuOpen(false)}
                style={{flex:1, height:44, display:"inline-flex", alignItems:"center", justifyContent:"center",
                  background:"transparent", border:"1px solid rgba(255,255,255,0.4)", color:"rgba(255,255,255,0.9)",
                  borderRadius:5, fontSize:14, textDecoration:"none", fontFamily:"'DM Sans',sans-serif", fontWeight:300}}>
                Log In
              </TickerAuthLink>
              <TickerAuthLink href="/sign-up" onClick={() => setMenuOpen(false)}
                style={{flex:1, height:44, display:"inline-flex", alignItems:"center", justifyContent:"center",
                  background:"#FFFFFF", border:"none", color:"#1E5C38", borderRadius:5, fontSize:14,
                  fontWeight:600, textDecoration:"none", fontFamily:"'DM Sans',sans-serif"}}>
                Start Free
              </TickerAuthLink>
            </div>
          </>}
          <button type="button" className="cp-mobile-tape-launch" onClick={() => { setMenuOpen(false); window.dispatchEvent(new Event(OPEN_MOBILE_TAPE_EVENT)); }}
            style={{minHeight:44, textAlign:"left", fontSize:14, color:"#fff", background:"transparent", border:0,
              borderBottom:"1px solid rgba(255,255,255,0.1)", padding:"11px 24px", cursor:"pointer"}}>
            Tape (via X)
          </button>
          {[...links, ...MENU_ONLY].map(l => (
            <a key={l} href={hrefFor(l)} onClick={() => setMenuOpen(false)}
              style={{fontSize:14, color:linkColor(l), fontWeight: active === l ? 600 : 400,
                textDecoration:"none", padding:"11px 24px",
                borderLeft: active === l ? "3px solid #5AB87A" : "3px solid transparent"}}>
              {l}
            </a>
          ))}
          <SignedIn>
            <a href="/account" onClick={() => setMenuOpen(false)}
              style={{fontSize:14, color:"#fff", textDecoration:"none", padding:"11px 24px"}}>Account</a>
          </SignedIn>
          <div className="cp-nav-mobile-theme" style={{padding:"11px 24px", color:"#fff"}}>
            <ThemeToggle style={{color:"#fff"}} />
          </div>


        </div>
      )}
    </div>
  );
}

// ─── TICKER TAPE (sticky, animated) ─────────────────────────────────────────
export function TickerTape({tickers, freshness = null, delayMinutes = null}) {
  const hasData = tickers && tickers.length > 0;
  const [pos, setPos] = useState(0);
  const w = hasData ? tickers.length * 158 : 0;
  useEffect(() => {
    if (!hasData) return;
    const id = setInterval(() => setPos(p => p - 1), 26);
    return () => clearInterval(id);
  }, [hasData]);
  return (
    <div style={{background:C.white, borderBottom:`1px solid ${C.border}`,
      overflow:"hidden", padding:"7px 0", position:"sticky", top:50, zIndex:99, boxSizing:"border-box", minHeight:31, lineHeight:"16px"}}>
      {hasData ? (
        <div style={{display:"flex", transform:`translateX(${pos%w}px)`,
          whiteSpace:"nowrap", willChange:"transform"}}>
          {[...tickers, ...tickers, ...tickers].map((t, i) => {
            const valid = t.sym && t.sym !== '?';
            const cell = (
              <>
                <TickerLogo symbol={t.sym} size={16}/>
                <span className="cp-tkr" style={{fontFamily:"'DM Sans',sans-serif", fontSize:11, color:C.muted, fontWeight:400}}>{t.sym}</span>
                <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:11, color:C.ink, fontWeight:500}}>
                  {t.sym === "BTC" || (t.price > 1000) ? (+t.price).toLocaleString() : fmt2(+t.price)}
                </span>
                {/* ⚠️ A MISSING CHANGE RENDERS AS A NEUTRAL DASH, NOT A RED "-%".
                    This drew fmt2(t.chg) unconditionally, so a null produced the string "-%" tinted
                    red — chgC treats anything not greater than zero as a loss. A dash is not a loss
                    and must not be coloured like one. Zero still renders as 0.00% and still counts
                    as flat, because a stock that genuinely did not move is information. */}
                {t.chg == null ? (
                  <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:10,
                    color:C.dim, background:C.surface,
                    padding:"1px 5px", borderRadius:3, fontWeight:600}} title="Change unavailable">
                    —
                  </span>
                ) : (
                  <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:10,
                    color:chgC(t.chg), background:chgBg(t.chg),
                    padding:"1px 5px", borderRadius:3, fontWeight:600}}
                    title={t.chgBasis === 'last_session' ? 'Last completed session' : undefined}>
                    {t.chg > 0 ? "+" : ""}{fmt2(t.chg)}%
                  </span>
                )}
              </>
            );
            return valid ? (
              <a key={i} href={`/ticker/${encodeURIComponent(t.sym)}`} className="hov"
                onClick={(e) => { if (onTerminalRoute()) { e.preventDefault(); selectTerminalSymbol(t.sym); } }}
                style={{display:"flex", alignItems:"center", gap:6, padding:"0 16px",
                  borderRight:`1px solid ${C.border}`, textDecoration:"none", color:"inherit", cursor:"pointer"}}>
                {cell}
              </a>
            ) : (
              <div key={i} style={{display:"flex", alignItems:"center", gap:6,
                padding:"0 16px", borderRight:`1px solid ${C.border}`}}>
                {cell}
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{padding:"0 16px", fontFamily:"'DM Sans',sans-serif",
          fontSize:11, color:C.dim, letterSpacing:"0.5px"}}><a href="/markets" style={{color:C.green}}>Market overview</a> · Quotes appear when available.</div>
      )}
      {/* The badge floats over the moving tape behind a fade. On a phone the fade was too narrow to
          clear the text under it, so "DELAYED" sat directly on top of a price — measured at 320 and
          390 over the NVDA quote. `.cp-tape-delayed` widens the fade and the left padding on small
          screens so the label always lands on faded tape rather than on a number.
          ⚠️ THE WORD IS NO LONGER HARDCODED — see priceFreshnessLabel. It said DELAYED over last
          Friday's closes and over a Pro subscriber's licensed real-time prices alike. */}
      <div className="cp-tape-delayed" style={{position:"absolute", right:0, top:0, bottom:0, display:"flex",
        alignItems:"center", padding:"0 12px 0 32px",
        // The fade must match the tape it sits on. Hardcoded #FFFFFF painted a white smear across
        // the dark tape; C.white is #FFFFFF in light, so light mode renders identically.
        background:`linear-gradient(to right, rgba(255,255,255,0) 0%, ${C.white} 35%)`,
        fontFamily:"'DM Sans',sans-serif", fontSize:9, color:C.muted,
        letterSpacing:"0.8px", pointerEvents:"none"}}>{priceFreshnessLabel(freshness, delayMinutes)}</div>
    </div>
  );
}

// ─── TICKER LOGO (img via /api/logo, initials-badge fallback) ────────────────
// Logos come through our SAME-ORIGIN /api/logo proxy, so we can read their pixels on a
// canvas (no CORS taint) and give the tile a CONTRASTING backdrop when needed: a transparent
// logo whose content is light/near-white (e.g. Seagate) would vanish on a white tile, so it
// gets a dark tile instead; dark or colored logos keep the default light tile. The decision
// depends ONLY on the logo (never the page theme), so each tile is self-contained and stays
// correct in BOTH light and dark mode. No invert(), no recolor — object-fit:contain preserved.
// If the canvas can't be read (blocked/tainted), we fall back to the current light tile.
const LOGO_PALETTE = ['#1E5C38', '#1A3A78', '#7A5818', '#5A2A98', '#8A2A40', '#1A5A58', '#8A4810'];
export const LOGO_DARK_BG = '#242B36';          // backdrop that makes light/white logos pop
const _logoBg = new Map();                      // ticker → 'light' | 'dark' (in-session cache)

function readLogoBg(sym) {
  if (_logoBg.has(sym)) return _logoBg.get(sym);
  try { const v = localStorage.getItem(`cp:logobg:v1:${sym}`); if (v === 'light' || v === 'dark') { _logoBg.set(sym, v); return v; } } catch { /* SSR / privacy mode */ }
  return null;
}
function writeLogoBg(sym, mode) {
  _logoBg.set(sym, mode);
  try { localStorage.setItem(`cp:logobg:v1:${sym}`, mode); } catch { /* ignore */ }
}
// Loaded same-origin logo → 'dark' (needs a dark backdrop) | 'light'. null if unreadable → caller keeps default.
function analyzeLogo(img) {
  try {
    const N = 32;
    const c = document.createElement('canvas'); c.width = N; c.height = N;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, N, N);
    ctx.drawImage(img, 0, 0, N, N);
    const { data } = ctx.getImageData(0, 0, N, N);
    let aSum = 0, lumSum = 0, transparent = 0; const total = N * N;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      if (a < 0.1) { transparent++; continue; }
      const lum = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
      lumSum += lum * a; aSum += a;
    }
    if (aSum < 1) return null;                              // effectively empty
    const contentLum = lumSum / aSum;                      // brightness of the drawn content
    const transparentFrac = transparent / total;           // transparent PNG vs baked-in background
    // Fix target: a transparent logo whose content is light/near-white (invisible on white).
    return (transparentFrac > 0.12 && contentLum > 0.68) ? 'dark' : 'light';
  } catch { return null; }                                 // tainted/blocked → graceful fallback
}

// Shared hook: contrast-detection for a same-origin logo. Returns { bgMode, ref, onLoad }.
// Attach `ref`+`onLoad` to the <img> and use `bgMode` ('dark'|'light'|null) to pick the tile
// background (LOGO_DARK_BG when 'dark', else your light default). Reuse this in ANY bespoke
// logo renderer so the fix is consistent everywhere — not just the TickerLogo chip.
export function useLogoBg(symbol) {
  const sym = (symbol || '').toUpperCase();
  const [bgMode, setBgMode] = useState(null);              // set post-mount → no SSR hydration mismatch
  const ref = useRef(null);
  const decide = () => {
    const cached = readLogoBg(sym);
    if (cached) { setBgMode(cached); return; }
    if (ref.current && ref.current.complete && ref.current.naturalWidth) {
      const m = analyzeLogo(ref.current);
      if (m) { writeLogoBg(sym, m); setBgMode(m); }
    }
  };
  useEffect(() => { if (sym) decide(); }, [sym]);          // eslint-disable-line react-hooks/exhaustive-deps
  return { bgMode, ref, onLoad: () => { if (sym) decide(); } };
}

/**
 * @param {object} p
 * @param {string} p.symbol
 * @param {number} [p.size]
 * @param {React.ReactNode} [p.fallback] what to render when there is no genuine logo. Defaults to
 *   the initials monogram, which is right for a 16-22px chip beside a symbol. A surface that gives
 *   a logo a large, prominent slot should pass its own — see NewsFeed, where a 44px monogram in
 *   the card's image panel read as a counterfeit brand mark rather than as an absence.
 */
export function TickerLogo({ symbol, size = 18, fallback = undefined }) {
  const [failed, setFailed] = useState(false);
  const sym = (symbol || '').toUpperCase();
  // ⚠️ useLogoBg IS DELIBERATELY NOT CALLED. It runs an effect and a localStorage read per tile,
  // and its one output — whether a logo needs a dark backdrop — is read by nothing here any more:
  // the pixel probe behind it cannot run on a cross-origin CDN image, because reading pixels taints
  // the canvas. Calling it anyway would mean hundreds of effects and hundreds of storage reads per
  // page to compute a value that is discarded. The hook stays exported and FundProfile still uses
  // it; it comes back here the day a same-origin, self-hosted image makes the probe possible.
  const initials = sym.replace(/[^A-Z0-9]/g, '').slice(0, 2) || '?';
  let h = 0; for (let i = 0; i < sym.length; i++) h = (h * 31 + sym.charCodeAt(i)) >>> 0;
  const bg = LOGO_PALETTE[h % LOGO_PALETTE.length];

  // ── ⚠️ DO NOT ASK FOR AN IMAGE THAT CANNOT EXIST ────────────────────────────
  //
  // /api/logo has no upstream — every path in it is `return miss()`, a cached 404 — because the
  // three logo providers were removed over redistribution rights. The component still knew that
  // only by TRYING: it rendered an <img>, the request 404'd, onError fired, and the initials badge
  // replaced it. Measured on production, /news carried 103 <img> elements pointing at that route,
  // each one a guaranteed failure, each one painting an empty white bordered box until its error
  // landed. That flash in the card's image slot is what reads as a broken logo.
  //
  // The flag is the knowledge, held in one place (lib/feature-availability.mjs). Nothing is
  // deleted: the <img> below, its sizing, its lazy loading, its dark-background probe and its
  // error fallback are untouched and come back by flipping `companyLogos` the day a source is
  // licensed. Until then the badge is rendered directly — no request, no flash, no console noise.
  //
  // ⚠️ TWO CONDITIONS, NOT ONE, AND BOTH FAIL CLOSED. The flag says we are permitted to show
  // logos; the token says we actually have a source to show them from. Either missing renders the
  // monogram. That is why flipping the flag alone cannot half-enable this and ship a page full of
  // broken images — the state this work was called in to fix in the first place.
  const cdn = featureEnabled('companyLogos') ? tickerLogoUrl(sym, { size }) : null;
  // ⚠️ ONE PLACE DECIDES "NO GENUINE LOGO", so a caller's own fallback and the default monogram
  // can never disagree about when it applies. The prop is checked with !== undefined rather than
  // for truthiness, so a surface can pass null to mean "render nothing at all".
  const noLogo = fallback !== undefined ? fallback : <TickerMonogram sym={sym} initials={initials} bg={bg} size={size} />;
  if (!cdn || failed) return noLogo;

  // ⚠️ STRAIGHT AT THE CDN, NOT THROUGH /api/logo, AND THAT IS THE PROVIDER'S RULE RATHER THAN A
  // PREFERENCE. Logo.dev's fair-use page lists "A server that fetches img.logo.dev images and
  // passes them on to your users" as NOT fair use. This is still the one shared component every
  // surface renders — the single logo system — it simply does not launder the image through us.
  // See lib/logo-source.mjs.
  //
  // ⚠️ AND THE DARK-BACKGROUND PROBE IS DELIBERATELY NOT USED HERE. analyzeLogo reads pixels off a
  // canvas, and a cross-origin image taints the canvas, so the probe cannot run on a CDN image —
  // it would fail silently and leave every logo on the default background. A transparent PNG on
  // the white chip reads correctly on both the light and the dark theme, which is what the chip is
  // for. `useLogoBg` stays wired for a future self-hosted, same-origin source.
  if (sym && sym !== '?') {
    return (
      <img src={cdn} alt="" width={size} height={size}
        loading="lazy" decoding="async" referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={{ width: size, height: size, borderRadius: 4, objectFit: 'contain',
          background: '#fff', border: `1px solid ${C.border}`,
          flexShrink: 0, display: 'block' }} />
    );
  }

  // ⚠️ THE /api/logo <img> THAT USED TO BE HERE IS GONE, AND THAT IS NOT THE SAME AS LOSING IT.
  // It pointed at our own route, which has no upstream and answers a cached 404 — the request this
  // component was making 103 times on /news to learn something it could have known. A self-hosted
  // source would not look like that line either: Logo.dev permits self-hosting on every plan, but
  // only by downloading through its API with the SECRET key and serving the file from our own
  // storage, which is a server-side ingest job and a same-origin URL, not a proxy of the CDN.
  // lib/logo-source.mjs records that as the alternative; /api/logo keeps its 404 contract, and
  // useLogoBg stays wired for the day a same-origin image makes the pixel probe possible again.
  return noLogo;
}

/**
 * The initials badge — our own mark for a company, never a claim to be the company's.
 *
 * ⚠️ IT IS A TICKER CHIP, NOT A LOGO SUBSTITUTE, AND THE DIFFERENCE IS WHERE IT IS ALLOWED TO
 * APPEAR. At 16-22px beside a symbol in a wire row or a tape it reads as what it is: an initials
 * avatar, the same convention every contacts list uses. What made it read as a cheap counterfeit
 * logo was the news card mounting it at 44px inside a white rounded chip, in the slot a reader
 * expects a brand mark to occupy — see NewsRowCard, which no longer does that.
 *
 * `title` is deliberate too: hovering says "HCTI" rather than leaving a reader to wonder whether
 * the two letters are the company's own mark. aria-hidden because the symbol is always printed as
 * text beside it, so a screen reader announcing "HC" again is noise.
 */
function TickerMonogram({ sym, initials, bg, size }) {
  return (
    <span title={sym || undefined} aria-hidden="true"
      style={{ width: size, height: size, borderRadius: 4, background: bg, color: '#fff', flexShrink: 0,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: Math.round(size * 0.42), fontWeight: 700, fontFamily: "'DM Sans',sans-serif", letterSpacing: '-0.02em' }}>
      {initials}
    </span>
  );
}

// ─── MARKET SNAPSHOT SIDEBAR CARD ───────────────────────────────────────────
export function MarketSnapshotCard({tickers, loading=false, freshness=null, delayMinutes=null}) {
  const hasData = tickers && tickers.length > 0;
  const router = useRouter();
  return (
    <div style={{background:C.white, border:`1px solid ${C.border}`, borderRadius:8, overflow:"hidden"}}>
      <div style={{padding:"10px 14px", borderBottom:`1px solid ${C.border}`, background:C.surface,
        display:"flex", alignItems:"center", gap:6}}>
        <Dot/>
        <span style={{fontSize:12, fontWeight:600, color:C.ink}}>MARKET SNAPSHOT</span>
        {/* ⚠️ NOT A LITERAL ANY MORE. This card said DELAYED to every reader on every data state —
            see priceFreshnessLabel. */}
        <span style={{marginLeft:"auto", fontFamily:"'DM Sans',sans-serif", fontSize:9,
          color:C.muted, letterSpacing:"0.8px"}}>{priceFreshnessLabel(freshness, delayMinutes)}</span>
      </div>
      {/* Match the six-row initial skeleton to a bounded scrolling quote rail. Keep every quote accessible without making the lower sidebar jump when the tape resolves. */}
      <div role="region" aria-label="Market snapshot quotes" tabIndex={0} style={{height:234, overflowY:"auto"}}>
      {!hasData ? (loading ? Array(6).fill(0).map((_, i) => (
        <div key={i} style={{height:39, boxSizing:"border-box", padding:"13px 14px", borderBottom:`1px solid ${C.surface}`}}>
          <Skel h={12} mb={0}/>
        </div>
      )) : <p style={{padding:"9px 14px",margin:0,fontSize:12,color:C.muted}}>Quotes unavailable. <a href="/markets" style={{color:C.green}}>Open market overview</a>.</p>) : tickers.map((t, i) => (
        <div key={i} className="hov" onClick={() => { if (t.sym && t.sym !== "?") router.push(`/ticker/${encodeURIComponent(t.sym)}`); }}
          style={{display:"flex", justifyContent:"space-between",
          alignItems:"center", height:39, boxSizing:"border-box", padding:"9px 14px",
          borderBottom:i < tickers.length - 1 ? `1px solid ${C.surface}` : "none",
          transition:"background 0.15s", cursor:"pointer"}}>
          <span style={{display:"flex", alignItems:"center", gap:8, minWidth:0}}>
            <TickerLogo symbol={t.sym} size={18}/>
            <span className="cp-tkr" style={{fontFamily:"'DM Sans',sans-serif", fontSize:12, fontWeight:600, color:C.ink}}>{t.sym}</span>
          </span>
          <div style={{display:"flex", alignItems:"center", gap:7}}>
            <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:12, color:C.text}}>
              {t.sym === "BTC" || (safeN(t.price) > 10000)
                ? safeN(t.price).toLocaleString("en-US", {maximumFractionDigits:0})
                : fmt2(t.price)}
            </span>
            {/* ⚠️ A MISSING CHANGE IS A DASH, NOT A RED "-%" — the same rule the tape already
                follows. chgC treats anything not greater than zero as a loss, so an unknown
                percentage rendered in loss red. Zero still prints 0.00% and still counts as flat:
                a stock that genuinely did not move is information. */}
            {t.chg == null ? (
              <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:10, fontWeight:600,
                color:C.dim, background:C.surface, padding:"1px 5px", borderRadius:3}}
                title="Change unavailable">—</span>
            ) : (
              <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:10, fontWeight:600,
                color:chgC(t.chg), background:chgBg(t.chg), padding:"1px 5px", borderRadius:3}}>
                {safeN(t.chg) > 0 ? "+" : ""}{fmt2(t.chg)}%
              </span>
            )}
          </div>
        </div>
      ))}
      </div>
    </div>
  );
}

// ─── WATCHLIST HOMEPAGE CARD ────────────────────────────────────────────────
// Homepage-sized presentation of the user's watchlist — same card chrome as
// MarketSnapshotCard. Three states: signed-out (conversion prompt), signed-in
// with tickers (capped rows + "View all →"), signed-in empty (instructive).
// Signed-in users also get an inline "Add ticker" control that POSTs to
// /api/watchlist without leaving the homepage. Reuses GET /api/watchlist?prices=1
// (and POST) — static cached prices, no live polling, no new endpoints.
const WL_HOME_CAP = 6;
const wlPrice = (n) => (n == null || isNaN(n)) ? '—' : `$${Number(n).toFixed(2)}`;

export function WatchlistHomeCard() {
  const { isLoaded, isSignedIn } = useAuth();
  const router = useRouter();
  const [list, setList] = useState(null);   // null = loading; [] = empty; [...] = has tickers
  const [adding, setAdding] = useState(false);
  const [entry, setEntry] = useState('');
  const [err, setErr] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Load the priced list. Used on mount and after a successful add.
  async function refresh() {
    try {
      const r = await fetch('/api/watchlist?prices=1');
      const j = r.ok ? await r.json() : [];
      setList(Array.isArray(j) ? j : []);
    } catch { setList(prev => prev ?? []); }
  }

  // Two-phase load: bare list first (fast — symbols render immediately with the
  // price column in a loading state), then ?prices=1 to resolve each price. A
  // row's price is `undefined` while pending, then number | null once resolved,
  // so cold-cache latency reads as "loading prices" instead of a blank slot.
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let alive = true;
    (async () => {
      let proceed = false;
      try {
        const r = await fetch('/api/watchlist');           // phase 1: bare {ticker, added_at}
        const bare = r.ok ? await r.json() : [];
        if (alive) { setList(Array.isArray(bare) ? bare : []); proceed = Array.isArray(bare) && bare.length > 0; }
      } catch { if (alive) setList([]); }
      if (!alive || !proceed) return;
      try {
        const r2 = await fetch('/api/watchlist?prices=1');  // phase 2: resolve prices
        const priced = r2.ok ? await r2.json() : null;
        if (alive && Array.isArray(priced)) setList(priced);
        else if (alive) setList(prev => (prev || []).map(x => x.price === undefined ? { ...x, price: null } : x));
      } catch {
        // Phase-2 failure → resolve pending rows to "—" so they don't shimmer forever.
        if (alive) setList(prev => (prev || []).map(x => x.price === undefined ? { ...x, price: null } : x));
      }
    })();
    return () => { alive = false; };
  }, [isLoaded, isSignedIn]);

  async function submitAdd(e) {
    if (e) e.preventDefault();
    const t = entry.trim().toUpperCase();
    if (!t || submitting) return;
    setSubmitting(true); setErr(null);
    try {
      const r = await fetch('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: t }),
      });
      if (r.ok) {
        const updated = await r.json();   // bare {ticker, added_at}[] — most-recent-first
        setEntry('');
        // Show immediately (new ticker price "—"), preserving known prices…
        if (Array.isArray(updated)) {
          setList(prev => {
            const priceBy = new Map((prev || []).map(x => [x.ticker, x]));
            return updated.map(u => priceBy.get(u.ticker) ?? u);
          });
        }
        refresh();   // …then fill the new ticker's cached price.
      } else {
        const j = await r.json().catch(() => ({}));
        setErr(j.error === 'invalid ticker' ? 'Not a valid symbol' : (j.error || 'Could not add ticker'));
      }
    } catch {
      setErr('Could not add ticker');
    } finally {
      setSubmitting(false);
    }
  }

  function toggleAdd() {
    setErr(null); setEntry('');
    setAdding(a => !a);
  }

  const shown = Array.isArray(list) ? list.slice(0, WL_HOME_CAP) : [];
  const hasMore = Array.isArray(list) && list.length > WL_HOME_CAP;

  let body;
  if (!isLoaded || (isSignedIn && list === null)) {
    // Auth resolving, or signed-in list still loading → skeleton rows.
    body = Array(4).fill(0).map((_, i) => (
      <div key={i} style={{padding:"9px 14px", borderBottom:`1px solid ${C.surface}`}}>
        <Skel h={12} mb={0}/>
      </div>
    ));
  } else if (!isSignedIn) {
    // Conversion hook — inviting, not naggy.
    body = (
      <div style={{padding:"22px 16px", textAlign:"center", fontFamily:"'DM Sans',sans-serif"}}>
        <div style={{fontSize:20, marginBottom:8, color:C.dim}}>☆</div>
        <div style={{fontSize:13, color:C.ink, fontWeight:600, marginBottom:10}}>Sign in to track your watchlist</div>
        <a href="/sign-in" style={{display:"inline-block", background:C.green, color:"#fff",
          padding:"8px 18px", borderRadius:6, fontSize:13, fontWeight:600, textDecoration:"none",
          fontFamily:"'DM Sans',sans-serif"}}
          onMouseEnter={e => e.currentTarget.style.background = C.greenMid}
          onMouseLeave={e => e.currentTarget.style.background = C.green}>
          Sign in
        </a>
      </div>
    );
  } else if (list.length === 0) {
    // Signed-in, empty — instructive with a clear next action.
    body = (
      <div style={{padding:"22px 16px", textAlign:"center", fontFamily:"'DM Sans',sans-serif"}}>
        <div style={{fontSize:20, marginBottom:8, color:C.dim}}>☆</div>
        <div style={{fontSize:13, color:C.ink, fontWeight:600, marginBottom:4}}>No tickers yet</div>
        <div style={{fontSize:12, color:C.muted, fontWeight:300}}>Add one above, or use the ☆ on any ticker page.</div>
      </div>
    );
  } else {
    body = shown.map((t, i) => (
      <div key={t.ticker} className="hov" onClick={() => router.push(`/ticker/${encodeURIComponent(t.ticker)}`)}
        style={{display:"flex", justifyContent:"space-between", alignItems:"center", padding:"9px 14px",
          borderBottom: i < shown.length - 1 ? `1px solid ${C.surface}` : "none",
          transition:"background 0.15s", cursor:"pointer"}}>
        <span style={{display:"flex", alignItems:"center", gap:8, minWidth:0}}>
          <TickerLogo symbol={t.ticker} size={18}/>
          <span className="cp-tkr" style={{fontFamily:"'DM Sans',sans-serif", fontSize:12, fontWeight:600, color:C.ink}}>{t.ticker}</span>
        </span>
        <div style={{display:"flex", alignItems:"center", gap:7}}>
          {t.price === undefined ? (
            <Skel w={54} h={12} mb={0}/>     /* price still loading */
          ) : (
            <>
              <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:12, color:C.text}}>{wlPrice(t.price)}</span>
              {t.changePct != null && (
                <span className="cp-num" style={{fontFamily:"'DM Sans',sans-serif", fontSize:10, fontWeight:600,
                  color:chgC(t.changePct), background:chgBg(t.changePct), padding:"1px 5px", borderRadius:3}}>
                  {safeN(t.changePct) > 0 ? "+" : ""}{fmt2(t.changePct)}%
                </span>
              )}
            </>
          )}
        </div>
      </div>
    ));
  }

  return (
    <div style={{background:C.white, border:`1px solid ${C.border}`, borderRadius:8, overflow:"hidden"}}>
      <div style={{padding:"10px 14px", borderBottom:`1px solid ${C.border}`, background:C.surface,
        display:"flex", alignItems:"center", gap:6}}>
        <Dot/>
        <span style={{fontSize:12, fontWeight:600, color:C.ink}}>WATCHLIST</span>
        {isSignedIn && (
          <div style={{marginLeft:"auto", display:"flex", alignItems:"center", gap:12}}>
            {hasMore && (
              <a href="/watchlist" style={{fontFamily:"'DM Sans',sans-serif",
                fontSize:11, color:C.green, textDecoration:"none", fontWeight:400}}>View all →</a>
            )}
            <button onClick={toggleAdd}
              style={{background:"transparent", border:"none", padding:0, cursor:"pointer",
                fontFamily:"'DM Sans',sans-serif", fontSize:11, color:C.green, fontWeight:400}}>
              {adding ? 'Cancel' : '+ Add ticker'}
            </button>
          </div>
        )}
      </div>

      {/* Inline add — type a symbol, hit enter; API validates + rejects junk. */}
      {isSignedIn && adding && (
        <form onSubmit={submitAdd} style={{padding:"10px 14px", borderBottom:`1px solid ${C.surface}`}}>
          <input
            autoFocus
            value={entry}
            onChange={e => { setEntry(e.target.value.toUpperCase()); if (err) setErr(null); }}
            onKeyDown={e => { if (e.key === 'Escape') toggleAdd(); }}
            disabled={submitting}
            placeholder="Add symbol, e.g. AAPL"
            aria-label="Add a ticker to your watchlist"
            maxLength={10}
            style={{width:"100%", boxSizing:"border-box", height:32, background:C.white,
              border:`1px solid ${C.border}`, borderRadius:5, padding:"0 10px",
              fontFamily:"'DM Sans',sans-serif", fontSize:12, color:C.text, outline:"none"}}
            onFocus={e => e.currentTarget.style.borderColor = C.green}
            onBlur={e => e.currentTarget.style.borderColor = C.border}
          />
          {err && <div style={{marginTop:6, fontSize:11, color:C.red, fontFamily:"'DM Sans',sans-serif"}}>{err}</div>}
        </form>
      )}

      {body}
    </div>
  );
}

// ─── CATALYST BRIEF SIGNUP CARD (self-contained: own state + Beehiiv POST) ────
// Real signup via /api/subscribe → Beehiiv (server holds the API key). No 6 AM
// promise until the newsletter actually ships (B5 / Rule 0).
export function CatalystBriefCard() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("idle");   // idle | submitting | success | error
  const [msg, setMsg] = useState("");
  const submit = async () => {
    const e = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || status === "submitting") return;
    setStatus("submitting"); setMsg("");
    try {
      const r = await fetch("/api/subscribe", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: e }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { setEmail(""); setStatus("success"); setMsg("You're on the list. We'll send the first brief soon."); }
      else if (j.error === "not_configured") { setStatus("error"); setMsg("Signups open soon. Check back shortly."); }
      else if (j.error === "invalid email") { setStatus("error"); setMsg("That email doesn't look right."); }
      else { setStatus("error"); setMsg("Couldn't sign you up. Try again in a moment."); }
    } catch {
      setStatus("error"); setMsg("Couldn't sign you up. Try again in a moment.");
    }
  };
  const busy = status === "submitting";
  return (
    <div style={{background:"#0C1410", borderRadius:8, padding:"18px",
      position:"relative", overflow:"hidden"}}>
      <div style={{position:"absolute", top:0, left:0, right:0, height:3, background:"#5AB87A"}}/>
      <div style={{fontFamily:"'DM Sans',sans-serif", fontSize:9, color:"#3A6A48",
        fontWeight:600, letterSpacing:"1.5px", marginBottom:8}}>THE CATALYST BRIEF</div>
      <div style={{fontFamily:"'Cormorant Garamond',serif", fontSize:19, fontWeight:300,
        color:"#FFFFFF", lineHeight:1.3, marginBottom:6}}>
        Your morning edge.<br/><em style={{color:C.greenOnDark, fontWeight:600, fontSize:22}}>Straight to your inbox.</em>
      </div>
      <p style={{fontSize:12, color:"#3A5A42", fontWeight:600, lineHeight:1.7, marginBottom:12}}>
        Top movers, insider trades, politician buys, and one high-conviction idea.
      </p>
      <input value={email} onChange={e => { setEmail(e.target.value); if (status === "error") { setStatus("idle"); setMsg(""); } }}
        onKeyDown={e => e.key === "Enter" && submit()}
        placeholder="Your email address"
        className="cp-brief-email"
        disabled={busy}
        style={{width:"100%", background:"#1A2820", border:"1px solid #2A3A2E",
          color:"#FFFFFF", padding:"9px 12px", borderRadius:6, fontSize:12,
          fontFamily:"'DM Sans',sans-serif", outline:"none", fontWeight:300, marginBottom:6}}/>
      <button onClick={submit} disabled={busy} style={{width:"100%", background:"#5AB87A", border:"none",
        color:"#fff", padding:"10px", borderRadius:6, fontSize:12, fontWeight:500,
        cursor: busy ? "default" : "pointer", opacity: busy ? 0.7 : 1, fontFamily:"'DM Sans',sans-serif"}}
        onMouseEnter={e => { if (!busy) e.currentTarget.style.background = "#4AA868"; }}
        onMouseLeave={e => e.currentTarget.style.background = "#5AB87A"}>
        {busy ? "Adding…" : "Get the Brief →"}
      </button>
      {msg
        ? <p style={{fontSize:11, marginTop:8, marginBottom:0, textAlign:"center", fontFamily:"'DM Sans',sans-serif",
            color: status === "success" ? "#5AB87A" : "#E0A0A0"}}>{msg}</p>
        : <p style={{fontSize:10, color:"rgba(255,255,255,0.5)", marginTop:6,
            fontFamily:"'DM Sans',sans-serif", textAlign:"center"}}>Free forever · No credit card</p>}
    </div>
  );
}

// ─── FOOTER ─────────────────────────────────────────────────────────────────
/**
 * The call to action on a locked research row-count.
 *
 * ⚠️ THE PUBLIC GATE SELLS AN ACCOUNT, NOT A SUBSCRIPTION. Every one of these cards said
 * "Go ad-free · $9.99/month", including to logged-out visitors who are ten rows into their first
 * visit — asking a stranger for $20 to see row eleven, when what actually unlocks it is a free
 * account. The first conversion is public → free; Pro is the second one, and only a signed-in Free
 * user should be shown it here.
 *
 * ⚠️ SignedIn/SignedOut RATHER THAN A FETCHED FLAG. Clerk renders neither until it knows, so a Pro
 * user never sees an upgrade button appear and then vanish — the entitlement-loading flash this
 * would otherwise reintroduce on three high-traffic pages.
 */
export function LockedCta({ compact = false }) {
  const pad = compact ? '8px 18px' : '10px 18px';
  const size = compact ? 12.5 : 13;
  const base = {
    background: C.green, color: '#fff', border: 'none', whiteSpace: 'nowrap',
    padding: pad, borderRadius: 6, fontSize: size, fontWeight: 600, cursor: 'pointer',
    fontFamily: "'DM Sans',sans-serif", textDecoration: 'none', display: 'inline-block',
  };
  return (
    <>
      <SignedOut>
        <a href="/sign-up" style={base}>Create a free account to continue</a>
      </SignedOut>
      <SignedIn>
        {/* ⚠️ A SIGNED-IN MEMBER IS NOT SOLD ANYTHING HERE, AND THE REASON IS THE PRICE LIST.
            This button said "Unlock Pro · $20/month" and called checkout from a card about LOCKED
            RESEARCH. Under the ad-supported model the membership removes ADVERTISING and unlocks no
            research at all, so selling it from a research lock would be a false claim about what the
            money buys — and at a price that no longer exists. The research is already theirs.

            Kept as a rendered element rather than removed so the surrounding card keeps its layout;
            every caller of LockedCta is itself unreachable now that lockedCount is always 0, and
            removing those cards is a separate, larger edit. */}
        <span style={{ ...base, background: C.surface, color: C.muted, cursor: 'default' }}>
          Included with your free account
        </span>
      </SignedIn>
    </>
  );
}

/**
 * ── ⚠️ SIX RESEARCH ROOMS WITH NO SERVER-RENDERED INBOUND LINK ANYWHERE ────
 *
 * Measured as Googlebot against production on 2026-12-06, counting `href="…"` occurrences in the
 * SERVER-RENDERED HTML of /ticker/AAPL, /, /insiders, /scan, /news, /dividends, /politicians,
 * /institutions, /screener and /markets:
 *
 *   /dividends               0 inbound links, on every page measured
 *   /heatmap                 0
 *   /fear-greed              0
 *   /filings/material-8k     1   (from /scan only)
 *   /insiders/ceo-cfo-buying 2   (from /insiders and /filings/material-8k)
 *   /insiders/cluster-buys   3   (siblings only)
 *
 * ⚠️ AND THE NAV IS WHY, NOT AN OVERSIGHT IN THE PAGES. TopNav's MENU_ONLY list — Dividends,
 * Fear & Greed, Heatmap — renders ONLY inside the More panel, and that panel is behind `moreOpen`
 * client state, so it is not in the HTML a crawler is served. The links exist for a reader with
 * JavaScript and for nobody else. /dividends is 4,948 words of server-rendered research, the
 * largest such body on this site, and nothing anywhere linked to it.
 *
 * So this is the footer's job, and the footer was already the only sitewide server-rendered link
 * surface we have: /privacy, /terms, /disclaimer, /affiliates and /contact each appear exactly
 * once on /ticker/AAPL — the legal pages were better connected than the research.
 *
 * ⚠️ SIX LINKS, AND EVERY ONE OF THEM IS A PAGE THAT ALREADY HOLDS RESEARCH. This is not a
 * keyword footer: nothing here is created for the link, the destinations are the rooms listed
 * above with their measured deficit, and the rooms that ARE in the nav (/insiders, /consensus,
 * /screener, /politicians, /institutions, /news, /scan) are deliberately NOT repeated here.
 * Adding a nav-linked room would be padding; adding an unlinked one is fixing a hole.
 */
const FOOTER_RESEARCH = [
  { label: 'All stocks A–Z', href: '/research/stocks' },
  { label: 'Stock sectors and industries', href: '/research/industries' },
  { label: 'Insider cluster buys', href: '/insiders/cluster-buys' },
  { label: 'CEO & CFO purchases', href: '/insiders/ceo-cfo-buying' },
  { label: 'Material 8-K filings', href: '/filings/material-8k' },
  { label: 'Dividend calendar', href: '/dividends' },
  { label: 'Market heatmap', href: '/heatmap' },
  { label: 'Fear & Greed Index', href: '/fear-greed' },
];

export function Footer() {
  const pathname=usePathname();
  const intent=featureIntent(pathname);
  const links = [
    {label:"Catalyst Pit Academy", href:"/learn"},
    {label:"Form 4 guide", href:"/research"},
    {label:"Research tools", href:"/research/tools"},
    {label:"Features", href:"/pricing#features"},
    {label:"Pricing", href:"/pricing"},
    {label:"Privacy",  href:"/privacy"},
    {label:"Terms",    href:"/terms"},
    {label:"Disclaimer", href:"/disclaimer"},
    // ⚠️ LINKED NOW EVEN THOUGH THE PROGRAMME IS NOT OPEN, because the disclosure it carries already
    // applies: outbound affiliate links can appear wherever a partner is configured, and the page is
    // where we say Catalyst Pit may be compensated for them. The page states in its own first sentence
    // that the referral programme is not accepting anyone, so linking it cannot imply otherwise.
    {label:"Affiliate Terms", href:"/affiliates"},
    {label:"Contact",  href:"/contact"},
  ];
  // ⚠️ A LICENCE CONDITION, RENDERED ONLY WHEN IT ACTUALLY APPLIES. Logo.dev's Community (free)
  // plan requires a commercial site to carry a visible link to logo.dev on a public production
  // page — the footer is one of the placements they name. Any paid plan removes the requirement.
  //
  // Both conditions are checked, so this cannot appear while no logos are being served: showing
  // "Logos provided by Logo.dev" on a site that displays no Logo.dev logos would be a false
  // statement about where our content comes from, which is the same class of error as a wrong
  // logo. See lib/logo-source.mjs.
  if (featureEnabled('companyLogos') && logoConfigured() && LOGO_ATTRIBUTION_REQUIRED) {
    links.push({ label: "Logos provided by Logo.dev", href: "https://logo.dev", external: true });
  }
  return (
    <div style={{background:C.navBg, marginTop:20, padding:"24px",
      display:"flex", flexDirection:"column", gap:18}}>
      {intent&&<section aria-label="Research guide" style={{color:'rgba(255,255,255,0.86)',maxWidth:850,lineHeight:1.6,fontSize:13}}>
        <h2 style={{fontSize:15,color:'#fff',margin:'0 0 5px',fontWeight:700}}>{intent.question}</h2>
        <p style={{margin:'0 0 5px'}}>{intent.answer}</p>
        <a href="/research/tools" style={{color:'#fff',textDecoration:'underline'}}>Explore all research tools</a>
      </section>}
      <PublicGrowthLinks key={pathname} pathname={pathname} />
      {/* ⚠️ A <nav> WITH ITS OWN LABEL, SO IT IS NOT READ AS MORE LEGAL BOILERPLATE. These are
          destinations; the row below is site administration. See FOOTER_RESEARCH for the measured
          reason each one is here. */}
      <nav aria-label="Research" style={{display:"flex", alignItems:"baseline", gap:14, flexWrap:"wrap",
        paddingBottom:16, borderBottom:"1px solid rgba(255,255,255,0.12)"}}>
        <span style={{fontFamily:"'DM Sans',sans-serif", fontSize:10, fontWeight:700,
          letterSpacing:"0.7px", color:"rgba(255,255,255,0.4)", textTransform:"uppercase"}}>
          Research
        </span>
        {FOOTER_RESEARCH.map(l => (
          <a key={l.href} href={l.href}
            style={{fontFamily:"'DM Sans',sans-serif", fontSize:12.5, fontWeight:300,
              color:"rgba(255,255,255,0.72)", textDecoration:"none", whiteSpace:"nowrap"}}
            onMouseEnter={e => e.currentTarget.style.color = "#FFFFFF"}
            onMouseLeave={e => e.currentTarget.style.color = "rgba(255,255,255,0.72)"}>
            {l.label}
          </a>
        ))}
      </nav>
      <div style={{display:"flex", justifyContent:"space-between", alignItems:"center",
        flexWrap:"wrap", gap:12}}>
      <Logo dark size={0.9}/>
      <div style={{display:"flex", gap:24, flexWrap:"wrap"}}>
        {links.map(l => l.href ? (
          // An outbound link gets target/rel; the internal ones are unchanged and get neither.
          <a key={l.label} href={l.href}
            {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            style={{fontSize:12, color:"rgba(255,255,255,0.6)",
            cursor:"pointer", fontWeight:300, textDecoration:"none"}}
            onMouseEnter={e => e.currentTarget.style.color = "#FFFFFF"}
            onMouseLeave={e => e.currentTarget.style.color = "rgba(255,255,255,0.6)"}>
            {l.label}
          </a>
        ) : (
          <span key={l.label} aria-disabled="true" title={l.note}
            style={{fontSize:12, color:"rgba(255,255,255,0.35)", cursor:"default",
              fontWeight:300, display:"inline-flex", alignItems:"baseline", gap:6}}>
            {l.label}
            {l.note && <span style={{fontSize:9, letterSpacing:"0.5px",
              color:"rgba(255,255,255,0.28)", textTransform:"uppercase"}}>{l.note}</span>}
          </span>
        ))}
      </div>
      <div style={{display:"flex", alignItems:"center", gap:6,
        fontFamily:"'DM Sans',sans-serif", fontSize:10, color:"rgba(255,255,255,0.5)"}}>
        {/* ⚠️ THE "LOGOS BY LOGO.DEV" ATTRIBUTION IS REMOVED BECAUSE IT STOPPED BEING TRUE. It was
            required by logo.dev's free tier, and /api/logo no longer calls them — company logos now
            come from our own initials renderer. An attribution for a provider we do not use is a false
            statement in the footer of every page, and the wrong one to leave behind while removing a
            provider. If logo.dev is ever licensed, the credit comes back with it. */}
        2026 CATALYSTPIT · NOT FINANCIAL ADVICE · DELAYED FILINGS
      </div>
      </div>
    </div>
  );
}


