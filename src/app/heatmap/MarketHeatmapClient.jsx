'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { C, BrandStyles, TopNav, Footer, TickerLogo, Skel } from '../../lib/cp-shared';
import HeatmapCanvas from '../../components/heatmap/HeatmapCanvas';
import InfoTip from '../../components/InfoTip';
import { useTickerHover, TickerHoverPreview } from '../../components/TickerHoverChart';
import { TIMEFRAMES, DEFAULT_TIMEFRAME, TIMEFRAME_LABEL, NO_RETURN } from '../../lib/heatmap/heatmap-window.mjs';
import { CAP_WEIGHT, EQUAL_WEIGHT, heatColor, scaleFor } from '../../lib/heatmap/heatmap-layout.mjs';
import { isRealtime } from '../../lib/entitlement-rules.mjs';
import HeatmapConstituents from './HeatmapConstituents';
import { NO_ADS } from '../../lib/adsense.mjs';
import {
  DEFAULT_UNIVERSE, availableUniverses, universeById, isIndexUniverse,
  ALL_SECTORS, SECTOR_OTHER, sectorOptions, filterBySector,
  mostActive,
} from '../../lib/heatmap/heatmap-universe.mjs';
import { moversNoteState } from '../../lib/movers/movers-universe.mjs';
import { sectorSummary, sectorNarrative, capShort } from '../../lib/heatmap/sector-summary.mjs';

// THE MARKET HEATMAP PAGE.
//
// Tiles are sized by MARKET CAP and coloured by RETURN OVER THE SELECTED WINDOW. Those are two
// different quantities and keeping them distinct is the grammar of a heatmap: size is how much of
// the market a name represents, colour is how it moved.
//
// 1D / 1W / 1M / 1Y here are PERFORMANCE WINDOWS, not candle intervals — see heatmap-window.mjs for
// the boundary rules. The leaders lists follow the SAME window as the board, because "Top Gainers"
// beside a 1Y heatmap that silently ranked daily movers would be quietly wrong.
//
// ⚠️ WHAT THIS BOARD IS, IN ONE PLACE: end-of-day for everyone on 1W/1M/1Y and for unentitled
// readers on 1D; on 1D for an entitled reader it is a SHARED 15-MINUTE SNAPSHOT of a licensed
// real-time source — not a live ticker, and not a delayed feed. The freshness strip states which
// one is on screen on every render, along with the sessions the percentages are measured between
// and the instant the snapshot was captured. A reader comparing this against another source needs
// those more than anything else on the page.

const pctText = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(2)}%`);
const capText = (v) => {
  if (v == null || !Number.isFinite(v)) return '—';
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(0)}M`;
  return `$${Math.round(v).toLocaleString()}`;
};
const volText = (v) => {
  if (v == null || !Number.isFinite(v)) return '—';
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return String(Math.round(v));
};
const priceText = (v) => (v == null || !Number.isFinite(v) ? '—' : `$${Number(v).toFixed(2)}`);
const longDay = (s) => (s ? new Date(`${s}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : '—');

// ⚠️ ALWAYS ET, NEVER THE VIEWER'S CLOCK. "Last updated 11:45 AM" means nothing to someone in
// London unless it says which market clock it is on, and the whole board is measured against a US
// session. Rendered from the snapshot's own ISO stamp, so it cannot drift from the prices.
const etTime = (iso) => {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return `${new Date(t).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })} ET`;
};

// Why a tile has no percentage. Stated plainly; never shown as 0%.
const REASON_COPY = {
  [NO_RETURN.NO_HISTORY]: 'Not listed this far back, so this window has no starting price.',
  [NO_RETURN.NO_PRICE]: 'No usable closing price for this security.',
  [NO_RETURN.SERIES_BREAK]: 'Price history breaks across this window, so a return would mislead.',
  // The rest of the board is measuring today; this symbol had no price in the snapshot, so the
  // only return available for it is the previous session's — a different period, not a smaller move.
  [NO_RETURN.NO_LIVE_PRICE]: 'No current price in this snapshot, so today’s move can’t be measured.',
};

// Matches the server snapshot's TTL: asking faster returns the same snapshot, asking slower
// leaves it on screen past its life.
// ⚠️ THE CLIENT POLL IS NOT THE REFRESH RATE. The snapshot is rebuilt server-side at most once
// every 15 minutes and shared by everyone; this only decides how soon a viewer SEES a new one. A
// poll costs a KV read, never a Tiingo batch, so 60s picks up a new snapshot promptly without
// upstream cost — and a viewer polling faster could not cause a rebuild even if they tried.
const HEATMAP_POLL_MS = 60000;
const EMPTY_ROWS = Object.freeze([]);

/**
 * ⚠️ MOST ACTIVE IS HIDDEN, NOT REMOVED — AND THIS ONE CONSTANT IS THE WHOLE MECHANISM.
 *
 * It ranks COMPLETED-SESSION consolidated volume, which is honest but sits oddly beside two lists
 * that are showing today. It comes back when we have defensible intraday consolidated volume;
 * this entitlement's intraday volume is one venue's print (0.17%–0.40% of the tape) and must never
 * be substituted for it.
 *
 * Everything behind it stays: mostActive() in heatmap-universe.mjs, its tests, the per-row volume
 * on the board and the session-volume note. Re-enabling is this flag and nothing else.
 *
 * ⚠️ AND IT COSTS NOTHING TO LEAVE THE DATA IN PLACE. Most Active was never a request of its own —
 * it is derived from board rows the heatmap already fetched, so hiding it saves no upstream call
 * and disabling anything further upstream would degrade the board itself.
 */
const SHOW_MOST_ACTIVE = false;
const CARD_COLUMNS = SHOW_MOST_ACTIVE ? 3 : 2;

const FRESHNESS_COPY = {
  eod: { label: 'End of day', tone: 'muted', text: 'Completed-session data. Not live or intraday.' },
  delayed: { label: 'Delayed', tone: 'muted', text: 'Licensed delayed market data.' },
  // ⚠️ NOT "LIVE", AND NOT "DELAYED" EITHER — both would be wrong in different directions. The
  // board is a periodic SNAPSHOT of a licensed real-time source: the prices were current at the
  // moment of capture, and the board is rebuilt at most every 15 minutes so the upstream cost
  // stays flat however many people are watching. "Live" promises a ticking board this does not
  // provide; "15-minute delayed" describes a delayed FEED, which is not what we consume.
  realtime: { label: 'Updated every 15 min', tone: 'green', text: 'Periodic snapshots of our licensed real-time market data.' },
  // The provider missed a refresh and the board fell back to the last prices we genuinely had.
  // Serving those is the right call; serving them under the line above would not be.
  stale: { label: 'Snapshot delayed', tone: 'muted', text: 'The latest refresh has not landed — showing the last snapshot we captured.' },
  // ⚠️ THE BELL HAS RUNG AND THE BOARD HAS STOPPED. Continuing to show "Updated every 15 min" at
  // 9pm would promise refreshes that are deliberately not happening, which is the whole reason
  // overnight traffic costs nothing. Two closed states, because they are genuinely different:
  // `frozen` is the session's last snapshot, `closed` is the official settled close.
  frozen: { label: 'Market closed', tone: 'muted', text: 'Frozen at the final snapshot of the session. Official closing data pending.' },
  closed: { label: 'Market closed', tone: 'muted', text: 'Final session data.' },
};

// ⚠️ initialMovers IS THE COMPLETED-SESSION GAINERS AND LOSERS, RENDERED ON THE SERVER.
//
// The board above them is a <canvas>, so it is unreadable to a crawler however well it renders —
// this page measured 231 words and zero /ticker/ links with the board already server-rendered.
// These two lists are the only crawlable research on the page, and they were arriving in an effect.
//
// They are end-of-day by construction, not by a flag: app/heatmap/page.jsx reads them through
// marketMovers with realtime: false, which takes the completedSessionMovers path and makes no
// vendor call. An entitled reader's client still replaces them the moment /api/me/plan resolves,
// exactly as it already does for the board.
export default function MarketHeatmapClient({ initial, initialMovers = null }) {
  const router = useRouter();
  const [timeframe, setTimeframe] = useState(DEFAULT_TIMEFRAME);
  // ⚠️ GATED UNIVERSES CANNOT BE REACHED THROUGH STATE EITHER. The dropdown no longer offers them, but
  // a value can also arrive from a saved preference or a hand-edited URL — so the setter refuses
  // anything the reader could not have picked, rather than trusting that the only way in is the menu.
  const [universe, setUniverseState] = useState(DEFAULT_UNIVERSE);
  const setUniverse = (id) => {
    const u = universeById(id);
    setUniverseState(u && u.available ? id : DEFAULT_UNIVERSE);
  };
  const [sector, setSector] = useState(ALL_SECTORS);
  const [weightChoice, setWeightMode] = useState(null);
  const [showConstituents, setShowConstituents] = useState(false);
  const [data, setData] = useState(initial || null);
  const noCap = data?.membership?.missingMarketCapCompanies?.length || 0;
  const weightMode = weightChoice ?? (noCap ? EQUAL_WEIGHT : CAP_WEIGHT);
  const [status, setStatus] = useState('ready');
  const { hover, bind: bindHover } = useTickerHover();
  // How much of the requested universe the board could actually draw, reported by the canvas.
  const [coverage, setCoverage] = useState({ total: 0, drawn: 0, hidden: 0 });

  // ⚠️ THE BOARD A PRO READER NEEDS IS AT A DIFFERENT URL, AND THIS IS WHY.
  //
  // Free and Pro used to request the identical path, so the first anonymous response populated the
  // CDN with `public, s-maxage=300` and every entitled request afterwards was answered by the edge
  // — never reaching the server, never running auth(), always EOD. Adding `rt=1` for an entitled
  // reader puts the two audiences in different cache keys. It authorises nothing: the server
  // resolves the session itself and hands a Free caller the EOD board regardless.
  const [entitled, setEntitled] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/me/plan', { cache: 'no-store' });
        const j = r.ok ? await r.json() : null;
        if (alive) setEntitled(isRealtime(j?.tier));
      } catch { if (alive) setEntitled(false); }
    })();
    return () => { alive = false; };
  }, []);

  const requestId = useRef(0);
  const load = useCallback(async (tf, uni, rt) => {
    // A slow response for an older selection must never replace a newer board.
    const id = ++requestId.current;
    setStatus('loading');
    try {
      const q = `timeframe=${encodeURIComponent(tf)}&universe=${encodeURIComponent(uni)}${rt ? '&rt=1' : ''}`;
      const r = await fetch(`/api/heatmap/performance?${q}`, rt ? { cache: 'no-store' } : undefined);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const next = await r.json();
      if (id !== requestId.current) return;
      if (next?.timeframe !== tf || next?.universe !== uni || !Array.isArray(next?.rows)) throw new Error('Unexpected board');
      setData(next);
      setStatus('ready');
    } catch {
      // The previous board stays on screen and the state is named: an empty heatmap and a failed
      // request look identical and mean opposite things.
      if (id === requestId.current) setStatus('error');
    }
  }, []);

  // The server rendered the opening board; the first effect must not refetch it.
  //
  // ⚠️ EXCEPT FOR AN ENTITLED READER, WHOSE FIRST PAINT IS WRONG. The SSR board is a statically
  // cached EOD page — correct and fast for everyone else, and stale by definition for someone who
  // is paying for live prices. So the moment entitlement resolves, the real board is fetched.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (initial && !entitled) return;
    }
    load(timeframe, universe, entitled);
  }, [timeframe, universe, entitled, load, initial]);

  // ⚠️ A SERVER SNAPSHOT THAT REFRESHES EVERY 15s IS WORTH NOTHING IF THE BROWSER NEVER ASKS AGAIN.
  // This component fetched exactly once, so even a correct payload would have frozen on screen.
  // Only the intraday window polls: 1W/1M/1Y are historical and would be re-fetching a constant.
  //
  // ⚠️ AND IT STOPS WHEN THE MARKET DOES. The board is frozen after the bell, so polling it
  // overnight would re-fetch a constant — pointless for the reader and, at scale, a standing load
  // on the route for no possible change. The server is the authority on whether the session is
  // open (`data.session.phase`); the browser never runs a market clock of its own. When the next
  // session begins, the server's answer changes on the reader's next visit or refresh and polling
  // resumes on its own.
  // ⚠️ THE MARKET-WIDE MOVERS, ON THEIR OWN ENDPOINT AND THEIR OWN SCHEDULE. Same entitlement
  // split as the board (`rt=1` is a cache key, never an authorisation) and the same rule that the
  // poll costs a KV read rather than a provider call — one shared snapshot serves every viewer.
  const [movers, setMovers] = useState(initialMovers);
  const moversRequestId = useRef(0);
  const loadMovers = useCallback(async (rt) => {
    const id = ++moversRequestId.current;
    try {
      const r = await fetch(`/api/market-movers${rt ? '?rt=1' : ''}`, rt ? { cache: 'no-store' } : undefined);
      if (r.ok) { const next = await r.json(); if (id === moversRequestId.current) setMovers(next); }
    } catch { /* the previous lists stay on screen rather than blanking */ }
  }, []);

  const sessionOpen = data?.session ? data.session.phase === 'regular' && !data.session.frozen : true;
  useEffect(() => {
    if (!entitled || timeframe !== '1D' || !sessionOpen) return undefined;
    const id = setInterval(() => {
      // A hidden tab is not watching the market; the visibility handler catches it up on return.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      load(timeframe, universe, true);
    }, HEATMAP_POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') load(timeframe, universe, true); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [entitled, timeframe, universe, sessionOpen, load]);

  // Fetched once entitlement resolves, then on the same cadence and the same stop condition as the
  // board. Independent of the timeframe chips: these lists are always the current session.
  useEffect(() => { loadMovers(entitled); }, [entitled, loadMovers]);
  useEffect(() => {
    if (!sessionOpen) return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      loadMovers(entitled);
    }, HEATMAP_POLL_MS);
    return () => clearInterval(id);
  }, [entitled, sessionOpen, loadMovers]);

  const allRows = data?.rows || EMPTY_ROWS;
  const sectors = useMemo(() => sectorOptions(allRows), [allRows]);
  useEffect(() => {
    if (data && sector !== ALL_SECTORS && !sectors.includes(sector)) setSector(ALL_SECTORS);
  }, [data, sector, sectors]);
  // ⚠️ THE CRAWLABLE HALF OF THE BOARD. Derived from the rows already in `data`, so it costs no
  // query and cannot disagree with the treemap above it. Always built from allRows rather than the
  // sector-filtered `rows`: the table IS the sector comparison, so filtering it to one sector would
  // remove the thing it is for. See lib/heatmap/sector-summary.mjs for the arithmetic rules.
  const summary = useMemo(() => sectorSummary(allRows, { leaders: 3 }), [allRows]);
  const rows = useMemo(() => filterBySector(allRows, sector), [allRows, sector]);
  // ⚠️ GAINERS AND LOSERS NO LONGER COME FROM THE BOARD. They rank the whole eligible US market
  // from their own endpoint; the board is the Top 500 by market cap and is a different question.
  // MOST ACTIVE still comes from the board, deliberately and unchanged: it is completed-session
  // consolidated volume, which this entitlement does have, and nothing here makes it intraday.
  // ⚠️ null AND [] MEAN DIFFERENT THINGS AND THE CARD RENDERS THEM DIFFERENTLY. `?? []` collapsed
  // the two, so with no movers loaded the lists printed "Nothing to rank for this window." — a
  // claim about the market published while we had simply not asked yet. That reached cached public
  // HTML, which is how it was found; it is the same defect as /institutions' "No position changes
  // disclosed". null is "not asked", [] is "asked, and nothing qualified".
  const gainers = movers ? (movers.gainers ?? []) : null;
  const losers = movers ? (movers.losers ?? []) : null;
  const active = useMemo(() => mostActive(rows, { limit: 10 }), [rows]);

  // ⚠️ A CARD SUBTITLE IS NOT THE PLACE FOR THE METHODOLOGY. The earlier version read
  // "Market-wide · from the Sep 21, 2026 close · updated 1:33 PM ET", which explained the baseline
  // to a reader who had not asked and buried the one fact they came for. "TOP GAINERS · 1D"
  // already says what the list is; this says only how current it is.
  //
  // The baseline, the universe and the exclusions are still stated in full — on the info icon,
  // where someone who wants them can find them.
  const moversNote = (() => {
    const s = moversNoteState(movers);
    if (!s) return null;
    if (s.kind === 'updated') return etTime(s.at) ? `Updated ${etTime(s.at)}` : 'Updated every 15 min';
    return s.date ? `Final · ${longDay(s.date)}` : null;
  })();

  // ⚠️ THE STRIP IS DRIVEN BY THE SERVER'S SESSION STATE, NOT BY A CLOCK IN THE BROWSER. A viewer
  // in Singapore, a viewer with a skewed system clock and a viewer in New York must all be told
  // the same thing about a market none of their machines know the hours of.
  //
  // A frozen board is still realtime-SOURCED, so `freshness` stays 'realtime' — but the reader
  // must not be told it is updating. Order matters: closed beats stale beats live.
  const fresh = (() => {
    const s = data?.session;
    if (s?.frozen) return FRESHNESS_COPY.frozen;
    if (s?.phase === 'closed' && data?.freshness === 'eod') return FRESHNESS_COPY.closed;
    if (data?.freshness === 'realtime' && data?.snapshotStale) return FRESHNESS_COPY.stale;
    return FRESHNESS_COPY[data?.freshness] || null;
  })();
  // "Last updated" belongs to a board that is still being updated. A frozen one states its session
  // date instead — "Final session data for <date>" — because the capture time of its last snapshot
  // is not what the reader is asking.
  const updatedAt = (data?.freshness === 'realtime' && !data?.session?.frozen)
    ? etTime(data?.snapshotAt) : null;
  const finalFor = (fresh === FRESHNESS_COPY.frozen || fresh === FRESHNESS_COPY.closed)
    ? longDay(data?.session?.sessionDate || data?.asOf) : null;
  // ⚠️ DESCRIBE THE BOARD THAT IS ON SCREEN, NOT THE BUTTON THAT WAS LAST PRESSED.
  //
  // `timeframe` is the SELECTED window and changes the instant a chip is clicked; `data` is the
  // window that has actually loaded. Between the two — one network round trip — every label driven
  // by `timeframe` describes a board that is not there yet, so switching to 1D rendered "Top
  // gainers · 1D" above the previous window's rows and coloured them on the 1D scale. A reader
  // glancing at that sees week-long moves presented as today's.
  //
  // Everything that makes a claim about the numbers therefore reads the PAYLOAD's timeframe. The
  // chips keep using the selected one, because those describe intent rather than data.
  const shownTimeframe = data?.timeframe || timeframe;
  const shownUniverse = data?.universe || universe;
  const boardName = isIndexUniverse(shownUniverse) ? universeById(shownUniverse).label : (universeById(shownUniverse)?.label || 'Selected universe') + ' by market cap';
  const scale = scaleFor(shownTimeframe);
  const drillSector = (id) => {
    setSector(id);
    setShowConstituents(true);
    requestAnimationFrame(() => document.getElementById('heatmap-constituents')?.scrollIntoView({block:'start'}));
  };
  const go = (t) => router.push(`/ticker/${encodeURIComponent(t)}`);

  const chip = (on) => ({
    fontFamily: "'DM Sans',sans-serif", fontSize: 12.5, fontWeight: on ? 700 : 500,
    color: on ? '#fff' : C.muted, background: on ? C.green : C.white,
    border: `1px solid ${on ? C.green : C.border}`, borderRadius: 6, padding: '5px 12px', cursor: 'pointer',
  });
  const field = {
    fontFamily: "'DM Sans',sans-serif", fontSize: 12.5, color: C.ink, background: C.white,
    border: `1px solid ${C.border}`, borderRadius: 6, padding: '6px 9px', maxWidth: '100%',
  };

  // The hover card. Positioned to flip and clamp so it survives the top row of tiles and the right
  // edge of the board — the same rule the ticker preview uses.
  const renderTooltip = (row, rect) => {
    const W = 248, H = 168;
    let left = rect.right + 10;
    if (left + W > window.innerWidth - 8) left = Math.max(8, rect.left - W - 10);
    let top = rect.top;
    if (top + H > window.innerHeight - 8) top = window.innerHeight - H - 8;
    if (top < 8) top = 8;
    const line = (k, v) => (
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 11.5, marginTop: 3 }}>
        <span style={{ color: C.dim }}>{k}</span><span style={{ color: C.ink, fontWeight: 600 }}>{v}</span>
      </div>
    );
    return (
      <div style={{ position: 'fixed', top, left, width: W, zIndex: 120, pointerEvents: 'none',
        background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 12px',
        boxShadow: '0 8px 28px rgba(0,0,0,0.18)', fontFamily: "'DM Sans',sans-serif" }}>
        <div className="cp-tkr" style={{ fontSize: 13, fontWeight: 800, color: C.ink }}>{row.ticker}</div>
        {row.company && (
          <div style={{ fontSize: 11, color: C.muted, marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.company}</div>
        )}
        <div style={{ borderTop: `1px solid ${C.surface}`, marginTop: 7, paddingTop: 5 }}>
          {line(`${shownTimeframe} return`, row.pct == null ? '—' : pctText(row.pct))}
          {line('Price', priceText(row.price))}
          {line('Market cap', capText(row.marketCap))}
          {line('Sector', row.sector || SECTOR_OTHER)}
        </div>
        {row.pct == null && row.reason && (
          <div style={{ fontSize: 10.5, color: C.dim, marginTop: 6, lineHeight: 1.4 }}>{REASON_COPY[row.reason] || 'No return available.'}</div>
        )}
      </div>
    );
  };

  const LeaderList = ({ title, items, help, metric = 'pct', note }) => (
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', fontSize: 10, fontWeight: 700, letterSpacing: '0.04em',
        color: C.dim, textTransform: 'uppercase', marginBottom: 6 }}>
        {title}{help && <InfoTip title={help.title} body={help.body} label={help.title} />}
      </div>
      {note && <div style={{ fontSize: 10, color: C.dim, marginBottom: 6 }}>{note}</div>}
      {/* ⚠️ THREE OUTCOMES, KEPT APART. "We have not asked yet" is not "nothing qualified", and
          printing the second while the first is true states a finding about the market that we do
          not have. The caller passes null for the first and [] for the second. */}
      {items == null
        ? <div style={{ padding: '6px 0' }}>{[0, 1, 2].map((i) => <Skel key={i} h={13} mb={i < 2 ? 6 : 0} />)}</div>
        : items.length === 0
        ? <div style={{ fontSize: 11.5, color: C.dim, padding: '6px 0' }}>Nothing to rank for this window.</div>
        : items.map((r) => (
          <div key={r.ticker} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '3px 0' }}>
            <a href={`/ticker/${encodeURIComponent(r.ticker)}`} {...bindHover(r.ticker)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none', flex: '1 1 auto', minWidth: 0 }}>
              <TickerLogo symbol={r.ticker} size={16} />
              <span className="cp-tkr" style={{ fontSize: 12, fontWeight: 700, color: C.ink }}>{r.ticker}</span>
              <span style={{ fontSize: 11, color: C.dim, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.company || ''}</span>
            </a>
            <span className="cp-num" style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
              color: metric === 'volume' ? C.muted : (r.pct > 0 ? C.green : r.pct < 0 ? C.red : C.muted) }}>
              {metric === 'volume' ? volText(r.volume) : pctText(r.pct)}
            </span>
          </div>
        ))}
    </div>
  );

  // ── SECTOR PERFORMANCE: THE SAME BOARD, AS TEXT ──────────────────────────────────────────────
  //
  // ⚠️ THIS IS THE CRAWLABLE HALF OF A PAGE WHOSE TITLE PROMISES SECTOR PERFORMANCE. Measured on
  // production, /heatmap served 308 words and 20 ticker links — all 20 from the movers cards, none
  // from the 500-security board.
  //
  // ⚠️ AND THE BOARD IS NOT A CANVAS, WHICH IS WHAT EVERYONE INCLUDING THIS COMPONENT'S OWN IMPORT
  // NAME ASSUMED. There is no <canvas> on the page at all. HeatmapCanvas lays its tiles out from a
  // ResizeObserver width — absent on the server, so the served markup has no tiles — and renders
  // each one as a <button onClick>, so even the hydrated board holds zero links. Both facts were
  // measured in a real browser; see lib/heatmap/sector-summary.mjs for why that changes the fix.
  //
  // ⚠️ IT IS AN ORDINARY <table>, NOT A GRID OF DIVS, because the content IS tabular and a crawler
  // that can read a table can answer "which sector led today" from it. Nothing here is hidden,
  // keyword-stuffed or duplicated for machines: a reader looking at the treemap gets the numbers
  // the picture cannot state, which is the only reason to add it.
  //
  // ⚠️ AND MARKET-CAP LEADERS ARE LABELLED AS MARKET-CAP LEADERS. "Largest by market cap" and
  // "Best performer" are separate columns with separate headers because they are separate facts;
  // the largest company in a sector is usually not its best performer, and one column doing both
  // jobs would misdescribe nearly every row. See rule 2 in lib/heatmap/sector-summary.mjs.
  const SectorTable = () => {
    if (!summary?.market || summary.sectors.length < 2) return null;
    const totalCap = summary.market.marketCap || 0;
    const narrative = sectorNarrative(summary, { timeframe: shownTimeframe, asOf: data?.freshness === 'realtime' ? undefined : longDay(data?.asOf) });
    const th = { textAlign: 'left', padding: '6px 10px', fontSize: 10, fontWeight: 700, letterSpacing: '0.04em',
      color: C.dim, textTransform: 'uppercase', whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border}` };
    const thR = { ...th, textAlign: 'right' };
    const td = { padding: '6px 10px', fontSize: 12, color: C.text, borderBottom: `1px solid ${C.border}`, verticalAlign: 'top' };
    const tdR = { ...td, textAlign: 'right', whiteSpace: 'nowrap' };
    const pctStyle = (v) => ({ ...tdR, fontWeight: 700, color: v == null ? C.dim : v > 0 ? C.green : v < 0 ? C.red : C.muted });
    const Tk = ({ r }) => (
      <a href={`/ticker/${encodeURIComponent(r.ticker)}`} {...bindHover(r.ticker)}
        style={{ color: C.ink, fontWeight: 700, textDecoration: 'none' }}>{r.ticker}</a>
    );
    // A performer cell states the return beside the symbol, so the claim in the column header is
    // backed by the number in the cell rather than by the ordering alone.
    const Perf = ({ r }) => (r ? <span style={{ whiteSpace: 'nowrap' }}><Tk r={r} />{' '}
      <span style={{ color: r.pct > 0 ? C.green : r.pct < 0 ? C.red : C.muted, fontWeight: 600 }}>{pctText(r.pct)}</span>
    </span> : <span style={{ color: C.dim }}>&mdash;</span>);
    const row = (s, foot = false) => {
      const share = totalCap > 0 && s.marketCap ? (s.marketCap / totalCap) * 100 : null;
      const base = foot ? { ...td, fontWeight: 700, background: C.bg } : td;
      const baseR = foot ? { ...tdR, fontWeight: 700, background: C.bg } : tdR;
      return (
        <tr key={s.sector}>
          <th scope="row" style={{ ...base, fontWeight: 700, color: C.ink, whiteSpace: 'nowrap' }}>{foot ? s.sector : <button type="button" data-heatmap-sector={s.sector}
            onClick={() => drillSector(s.sector)} style={{border:0,padding:0,background:'transparent',color:C.green,font:'inherit',cursor:'pointer',textAlign:'left',textDecoration:'underline'}}
            title={`View ${s.sector} securities`}>{s.sector}</button>}</th>
          <td style={baseR}>{s.count.toLocaleString('en-US')}</td>
          <td style={baseR}>{capShort(s.marketCap) || <span style={{ color: C.dim }}>&mdash;</span>}{s.capCovered < s.count && <span style={{display:'block',fontSize:10,color:C.dim}}>{s.capCovered}/{s.count} caps</span>}</td>
          <td style={baseR}>{share == null ? <span style={{ color: C.dim }}>&mdash;</span> : `${share.toFixed(1)}%`}</td>
          <td style={{ ...pctStyle(s.pctCapWeighted), ...(foot ? { background: C.bg } : {}) }}>
            {/* ⚠️ null PRINTS AN EM DASH, NOT 0.00%. Rule 3: "we could not measure this sector" and
                "this sector did not move" are different findings. */}
            {s.pctCapWeighted == null ? <span style={{ color: C.dim }}>&mdash;</span> : pctText(s.pctCapWeighted)}
          </td>
          <td style={{ ...pctStyle(s.pctEqualWeighted), ...(foot ? { background: C.bg } : {}) }}>
            {pctText(s.pctEqualWeighted)}
          </td>
          <td style={{ ...pctStyle(s.pctMedian), fontWeight: 600, ...(foot ? { background: C.bg } : {}) }}>
            {s.pctMedian == null ? <span style={{ color: C.dim }}>&mdash;</span> : pctText(s.pctMedian)}
          </td>
          <td style={baseR}>
            <span style={{ color: C.green, fontWeight: 600 }}>{s.advancing}</span>
            <span style={{ color: C.dim }}> / </span>
            <span style={{ color: C.red, fontWeight: 600 }}>{s.declining}</span>
            {s.unchanged > 0 && <span style={{ color: C.dim }}> / {s.unchanged} flat</span>}
          </td>
          <td style={base} className="cp-hm-wide">
            {s.leaders.length
              ? s.leaders.map((r, i) => <span key={r.ticker}>{i ? ', ' : ''}<Tk r={r} /></span>)
              : <span style={{ color: C.dim }}>&mdash;</span>}
          </td>
          <td style={base} className="cp-hm-wide"><Perf r={s.best} /></td>
          <td style={base} className="cp-hm-wide"><Perf r={s.worst} /></td>
        </tr>
      );
    };
    return (
      <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
        padding: '12px 2px 4px', margin: '0 0 14px' }} aria-labelledby="cp-sector-perf">
        <h2 id="cp-sector-perf" style={{ fontSize: 14, fontWeight: 700, color: C.ink, margin: '0 10px 4px' }}>
          Sector performance &middot; {shownTimeframe}
        </h2>
        {narrative && (
          <p style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.6, margin: '0 10px 10px', maxWidth: 820 }}>{narrative}</p>
        )}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 520 }}>
            <caption style={{ captionSide: 'bottom', textAlign: 'left', fontSize: 11, color: C.dim,
              lineHeight: 1.6, padding: '8px 10px 0' }}>
              {/* ⚠️ THE METHODOLOGY, VISIBLE RATHER THAN BEHIND AN ICON. An aggregate whose weighting
                  is not stated is not a verifiable number, and this is the one place on the page a
                  reader or an AI search engine can check what the figures mean. */}
              Cap-weighted return uses market capitalization. Equal-weighted return gives each measurable security one equal vote.
              Tiles above are currently sized by {weightMode === EQUAL_WEIGHT ? 'security count' : 'market capitalization'}. The median is the unweighted midpoint of the same
              securities: a wide gap between the two means the move is concentrated in the sector&rsquo;s largest
              names. Securities with no market capitalization or no return for this window are excluded from
              the weighted figure, which is why a sector&rsquo;s security count can exceed its advancing and
              declining counts. Market caps use reported shares and licensed closing prices; unlisted share classes and depositary shares may be valued using documented conversion ratios. Figures are estimates of issuer equity value, not live prices.
            </caption>
            <thead>
              <tr>
                <th scope="col" style={th}>Sector</th>
                <th scope="col" style={thR}>Securities</th>
                <th scope="col" style={thR}>Market cap</th>
                <th scope="col" style={thR}>Share of known cap</th>
                <th scope="col" style={thR}>Cap-weighted {shownTimeframe}</th>
                <th scope="col" style={thR}>Equal-weighted {shownTimeframe}</th>
                <th scope="col" style={thR}>Median {shownTimeframe}</th>
                <th scope="col" style={thR}>Adv / Decl</th>
                <th scope="col" style={th} className="cp-hm-wide">Largest by market cap</th>
                <th scope="col" style={th} className="cp-hm-wide">Best performer</th>
                <th scope="col" style={th} className="cp-hm-wide">Worst performer</th>
              </tr>
            </thead>
            <tbody>{summary.sectors.map((s) => row(s))}</tbody>
            <tfoot>{row(summary.market, true)}</tfoot>
          </table>
        </div>
      </section>
    );
  };

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active="Heatmap" />

      <div className="cp-hm-page">
        {/* Keep only the title, actual freshness, controls and color legend above the map.
            Full session dates and methodology remain visible directly below the map. */}
        <header className="cp-hm-heading" {...NO_ADS}>
          <h1 style={{ fontSize: 20, fontWeight: 700, color: C.ink, margin: 0 }}>Market Heatmap</h1>
          <a href="/heatmap/research" style={{fontSize:12,fontWeight:700,color:C.green}}>ETF &amp; factor maps →</a>
          {fresh && <div className="cp-hm-fresh" aria-label="Data freshness" style={{color: fresh.tone === 'green' ? C.green : C.muted}}>
            <strong>{fresh.label}</strong>{updatedAt ? <> · {updatedAt}</> : data?.asOf ? <> · <time dateTime={data.asOf}>{longDay(data.asOf)}</time></> : null}
          </div>}
        </header>

        {/* ── CONTROLS ── */}
        <div className="cp-hm-controls" {...NO_ADS}>
          <div className="cp-hm-periods">
            {TIMEFRAMES.map((t) => (
              <button key={t} onClick={() => setTimeframe(t)} style={chip(timeframe === t)}
                aria-pressed={timeframe === t} title={`Return over ${TIMEFRAME_LABEL[t]}`}>{t}</button>
            ))}
          </div>
          <select value={universe} onChange={(e) => setUniverse(e.target.value)} style={field} aria-label="Universe">
            {/* ⚠️ THE AVAILABLE ONES, NOT ALL OF THEM. A gated universe is not an option the reader can
                take, so it is not offered — see the note over UNIVERSES for why the definitions stay. */}
            {availableUniverses().map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
          <select value={sector} onChange={(e) => setSector(e.target.value)} style={field} aria-label="Sector">
            <option value={ALL_SECTORS}>All sectors</option>
            {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={weightMode} onChange={e => setWeightMode(e.target.value)} style={field} aria-label="Tile sizing">
            <option value={CAP_WEIGHT}>Market cap size{noCap ? ' (partial)' : ''}</option>
            <option value={EQUAL_WEIGHT}>Equal-weight size</option>
          </select>
          {status === 'loading' && <span className="cp-hm-status" role="status" style={{ fontSize: 11.5, color: C.dim }}>Loading… showing {boardName}, {shownTimeframe}</span>}
          {status === 'error' && <span className="cp-hm-status" role="status" style={{ fontSize: 11.5, color: C.red }}>Couldn’t refresh — showing {boardName}, {shownTimeframe}. <button type="button" onClick={()=>load(timeframe, universe, entitled)} style={field}>Retry</button></span>}
        </div>

        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',margin:'5px 0 6px',fontSize:12,color:C.muted}} {...NO_ADS}>
          <strong style={{color:C.ink}}>{boardName} · {shownTimeframe}{data?.membership?.stale ? ' · Membership review overdue' : ''}{noCap ? (weightMode === EQUAL_WEIGHT ? ' · Equal size: missing market caps' : ' · Partial market-cap coverage') : ''}{sector !== ALL_SECTORS ? ` · ${sector}` : ''}</strong>
          <div aria-label={`Return color scale from minus ${scale} to plus ${scale} percent`} style={{display:'flex',gap:2,alignItems:'center',flexWrap:'wrap'}}>
            {[-scale,-scale/2,0,scale/2,scale].map(v=><span key={v} style={{background:heatColor(v,scale),color:'#fff',fontSize:10,fontWeight:700,padding:'4px 6px',borderRadius:3}}>{v>0?'+':''}{v}%</span>)}
            <span style={{fontSize:10,marginLeft:5}}>Gray = unavailable</span>
          </div>
        </div>
        {/* ── THE BOARD. Full width and the dominant element on the page: this is what the page is
               for, and the leadership cards read as its summary rather than as its equal. The height
               is a viewport-relative band with a floor and a ceiling, so a wide desktop gets a strong
               landscape treemap without the page becoming a single tall screen of colour. ── */}
        <div className="cp-hm-board" {...NO_ADS} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' }}>
          <HeatmapCanvas rows={data ? rows : null} onPick={go} scale={scale} renderTooltip={renderTooltip}
            onCoverage={setCoverage} weightMode={weightMode} emptyLabel="No securities match this filter."
            // THE MAP SIZES ITSELF. A fixed clamp knew nothing about how many sectors were on the
            // board, so Top 500 crushed its thinnest sector into 7.7px and clipped the header off the
            // bottom. It now takes the height its own geometry needs and the page scrolls.
            autoHeight minHeight={480} maxHeight={2200} />
        </div>

        {/* What did not fit. A board that quietly drops the bottom of its universe is lying by
            omission; one that says how many and what to do about it is not. */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'baseline',
          fontSize: 11, color: C.dim, margin: '7px 2px 12px', lineHeight: 1.6 }}>
          {/* ⚠️ "Showing 0 of 0 securities" WAS IN THE PUBLIC SERVER HTML ON EVERY CRAWL. `coverage`
              is reported by the canvas through onCoverage, and there is no canvas during a server
              render — so the first paint, which is the only paint a crawler ever sees, published a
              false statement about a board that had 500 rows sitting in `data` beside it.
              A count of what was DRAWN is a fact only the canvas has. Until it reports, the honest
              statement is the one the payload supports: how many securities this filter holds. */}
          {coverage.total > 0 ? (
            <span>
              Showing <strong style={{ color: C.muted, fontWeight: 600 }}>{coverage.drawn.toLocaleString()}</strong> of{' '}
              {coverage.total.toLocaleString()} securities
              {sector !== ALL_SECTORS ? ` in ${sector}` : ''}.
            </span>
          ) : rows.length > 0 ? (
            <span>
              <strong style={{ color: C.muted, fontWeight: 600 }}>{rows.length.toLocaleString()}</strong> securities
              {sector !== ALL_SECTORS ? ` in ${sector}` : ''} on this board.
            </span>
          ) : null}
          {coverage.hidden > 0 && (
            <span>
              {coverage.hidden.toLocaleString()} are too small to draw at this size — choose a sector or open the securities list to see them.
            </span>
          )}
          <span>Color saturates at ±{scale}% for {shownTimeframe}.</span>
        </div>

        <p style={{fontSize:12,color:C.muted,margin:'0 0 8px',lineHeight:1.5}}>
          Tiles sized by {weightMode === EQUAL_WEIGHT ? 'equal security weights' : 'market capitalization'}, colored by return over the displayed window.
        </p>
        {/* ── FRESHNESS. Exactly what data this is, and the two sessions it is measured between. ── */}
        {fresh && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 11.5,
            color: C.muted, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8,
            padding: '7px 11px', marginBottom: 10 }}>
            <span style={{ fontWeight: 700, color: fresh.tone === 'green' ? C.green : C.ink,
              border: `1px solid ${C.border}`, borderRadius: 4, padding: '1px 6px', fontSize: 10,
              textTransform: 'uppercase', letterSpacing: '0.04em' }}>{fresh.label}</span>
            <span>{fresh.text}</span>
            {/* ⚠️ THE ACTUAL CAPTURE TIME, NOT A CADENCE RESTATED. "Updated every 15 min" is a
                promise about the schedule; this is the fact about THIS board, read from the
                snapshot stamp the server sent. If a refresh is missed, the label above changes and
                this time visibly stops advancing — which is exactly what should happen. */}
            {updatedAt && (
              <span style={{ color: C.dim }}>
                · Last updated <strong style={{ color: C.ink, fontWeight: 600 }}>{updatedAt}</strong>
              </span>
            )}
            {finalFor && (
              <span style={{ color: C.dim }}>
                · Final session data for <strong style={{ color: C.ink, fontWeight: 600 }}>{finalFor}</strong>
              </span>
            )}
            <span style={{ color: C.dim }}>
              {/* ⚠️ A LIVE BOARD DOES NOT END AT A CLOSE, AND SAYING SO WAS THE VISIBLE HALF OF A
                  REAL ARITHMETIC BUG. While the numerator was live the strip still read "from the
                  Sep 18 close to the Sep 21 close" — which was accurate about the calculation and
                  wrong about the product, because the calculation itself was measuring the wrong
                  pair of sessions. Both ends now come from the data: `baselineDate` is whatever
                  the rows were actually measured from, so this sentence cannot drift from the
                  number beside it. Nothing here is hardcoded. */}
              {/* ⚠️ MACHINE-READABLE, BECAUSE "Dec 1, 2026" IS NOT A DATE TO A CRAWLER. The page
                  served zero <time> elements, so every session date on it was prose. dateTime
                  carries the ISO value the payload already holds; the visible text is unchanged. */}
              {shownTimeframe} return measured from the <strong style={{ color: C.ink, fontWeight: 600 }}>
                <time dateTime={data?.baselineDate || undefined}>{longDay(data?.baselineDate)}</time></strong> close
              {/* ⚠️ "LATEST MARKET SNAPSHOT", NOT "CURRENT MARKET PRICE". The numerator is a price
                  captured at a known instant, not a continuously updating one, and the previous
                  wording promised a board that ticks. The strip already names the instant. */}
              {data?.freshness !== 'realtime'
                ? <> to the <strong style={{ color: C.ink, fontWeight: 600 }}>
                    <time dateTime={data?.asOf || undefined}>{longDay(data?.asOf)}</time></strong> close.</>
                : data?.session?.frozen
                  ? <> to that session&rsquo;s <strong style={{ color: C.ink, fontWeight: 600 }}>final snapshot</strong>.</>
                  : <> to the <strong style={{ color: C.ink, fontWeight: 600 }}>latest market snapshot</strong>.</>}
            </span>
            {data?.counts && (
              <span style={{ color: C.dim }}>
                · {data.counts.measured} of {data.counts.rows} securities measurable
              </span>
            )}
          </div>
        )}

        {data?.membership && <div data-heatmap-membership style={{fontSize:12,color:C.muted,margin:'0 0 10px',lineHeight:1.5}}>
          {data.membership.representedCompanies} of {data.membership.expectedCompanies} index companies represented
          {' · '}{data.membership.expectedSecurities} constituent securities. Share classes are grouped to avoid counting issuer market cap twice.
          {' '}<a href={data.membership.source} target="_blank" rel="noreferrer" style={{color:C.green}}>Membership reference</a>
          {' '}reviewed {longDay(data.membership.reviewedAt)} (public reference, CC BY-SA 4.0).
          {data.membership.changeSource && <> <a href={data.membership.changeSource} target="_blank" rel="noreferrer" style={{color:C.green}}>Changes effective {longDay(data.membership.effectiveAt)}</a>.</>}
          {' '}Cap-sized tiles and cap-weighted sector summaries use available full company market caps, not official index weights or index returns.
          {data.membership.missingCompanies.length>0 && <> Missing security data or conflicting classification for {data.membership.missingCompanies.join(', ')}.</>}
          {noCap > 0 && <> Market cap unavailable for {noCap} companies ({data.membership.missingMarketCapCompanies.join(', ')}). All available member returns remain in equal-size mode and the securities list; cap-size mode excludes unknown caps.</>}
          {data.membership.stale && <> Membership review overdue; this is the last reviewed list, not confirmed current membership.</>}
        </div>}
        <HeatmapConstituents key={shownUniverse+'|'+shownTimeframe+'|'+sector} rows={rows} timeframe={shownTimeframe}
          title={sector === ALL_SECTORS ? 'Selected' : sector} boardName={boardName}
          open={showConstituents} onToggle={()=>setShowConstituents(v=>!v)} />


        {/* ── SECTOR PERFORMANCE. Reads as the treemap's own summary, directly beneath it: the
               picture, then the numbers the picture cannot state. See the component for why. ── */}
        <SectorTable />

        {/* ── LEADERSHIP. Three equal cards across the full width; wrapping at medium widths and
               stacking on a phone. ── */}
        <div className="cp-hm-cards">
          {/* ⚠️ THESE TWO RANK THE WHOLE MARKET, NOT THE BOARD ABOVE THEM — and they are always 1D.
                 "What is moving most today" is a different question from "what does the market look
                 like", and the honest answer is usually a small-cap that could never appear on a
                 Top 500 board: on 2026-09-22 all ten true top gainers were outside it, led by JAGX
                 at +478% against the board's biggest move of +7.9%.

                 So they carry a FIXED 1D label and their own data source. They deliberately do NOT
                 follow the timeframe chips: a "Top gainers · 1Y" built from this feed would be
                 claiming something it has not measured. */}
          <LeaderList title="Top gainers · 1D" items={gainers} note={moversNote}
            help={{ title: 'Top Gainers', body: `The largest gains today across every eligible US-listed operating company${movers?.universeCount ? ` (${movers.universeCount.toLocaleString()} ranked)` : ''} — not just the securities on the heatmap. Measured from the previous official close to the latest market snapshot. ETFs, funds, warrants, rights, units and preferreds are excluded.` }} />
          <LeaderList title="Top losers · 1D" items={losers} note={moversNote}
            help={{ title: 'Top Losers', body: `The largest declines today across every eligible US-listed operating company${movers?.universeCount ? ` (${movers.universeCount.toLocaleString()} ranked)` : ''} — not just the securities on the heatmap. Measured from the previous official close to the latest market snapshot. ETFs, funds, warrants, rights, units and preferreds are excluded.` }} />
          {/* Most Active is a SESSION measure, so it is labelled with its session rather than with the
              selected window — "Most active 1M" would claim something we are not measuring. Omitted
              entirely when no row carries a real volume, rather than shown empty. */}
          {SHOW_MOST_ACTIVE && active.length > 0 && (
            <LeaderList title="Most active" items={active} metric="volume"
              note={`Share volume · ${longDay(data?.asOf)} session · end of day`}
              help={{ title: 'Most Active', body: 'Share volume for the most recent completed trading session. This is a session measure, so it does NOT follow the selected return window. When a licensed live feed is connected this can become intraday volume.' }} />
          )}
        </div>

        <div style={{ fontSize: 11, color: C.dim, marginTop: 12, lineHeight: 1.6 }}>
          Securities with no reliable sector are grouped under “{SECTOR_OTHER}” and are never assigned a guessed one. A tile with no
          percentage had no honest starting price for this window — hover it for the reason. Funds, warrants and units are excluded:
          a fund holds securities already on this board. Not investment advice.
        </div>
      </div>

      <TickerHoverPreview hover={hover} />
      <Footer />
      <style>{`
        /* THE BOARD HAS NO FIXED HEIGHT. It was clamp(460px, 62vh, 760px), which is a number that
           knows nothing about how many sectors are on the board — so at Top 500 the thinnest sector
           got 7.7px, its 13px header painted 5.3px past the bottom edge, and the container's
           overflow:hidden cut it off. The canvas now measures its width, derives the height its own
           treemap needs, and sets it; the page scrolls, which is far better than crushing a sector. */
        .cp-hm-page { max-width: 1480px; margin: 0 auto; padding: 10px 16px 40px; }
        .cp-hm-heading { display:flex; align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:4px 10px; margin-bottom:7px; }
        .cp-hm-fresh { font-size:11px; line-height:1.45; }
        .cp-hm-controls { display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:5px; }
        .cp-hm-periods { display:flex; gap:4px; }
        @media (max-width: 600px) {
          .cp-hm-page { padding: 8px 9px 32px; }
          .cp-hm-heading h1 { font-size:18px !important; }
          .cp-hm-controls { display:grid; grid-template-columns:minmax(0, 1.3fr) minmax(0, 1fr); }
          .cp-hm-periods { min-width:0; }
          .cp-hm-periods button { flex:1; min-width:0; padding:7px 5px !important; }
          .cp-hm-controls select { width:100%; min-width:0; height:32px; }
          .cp-hm-status { grid-column:1 / -1; }
        }
        .cp-hm-board { min-height: 0; }
        /* ⚠️ THE WIDE COLUMNS ARE HIDDEN ON A PHONE, NOT DROPPED FROM THE HTML. display:none keeps
           the leaders and the best and worst performers — and their ticker links — in the served
           markup for a crawler, while a 390px screen shows the six columns that fit. The table also
           scrolls horizontally rather than forcing the page sideways, which is the defect the
           leadership grid already had to fix with minmax(0, 1fr). */
        @media (max-width: 900px) { .cp-hm-wide { display: none; } }
        /* Three equal leadership cards across the full width. */
        /* ⚠️ THE COLUMN COUNT FOLLOWS THE NUMBER OF CARDS, so hiding one leaves no empty slot.
           Driven by the same constant that decides whether Most Active renders at all — two
           places agreeing by construction rather than by someone remembering to edit both. */
        .cp-hm-cards { display: grid; grid-template-columns: repeat(${CARD_COLUMNS}, minmax(0, 1fr)); gap: 12px; align-items: start; }
        @media (max-width: 1100px) { .cp-hm-cards { grid-template-columns: repeat(${Math.min(2, CARD_COLUMNS)}, minmax(0, 1fr)); } }
        /* Phones: stacked cards. The board still sizes itself — a narrow screen needs MORE height,
           not less, because the same sectors have less width to spread across. */
        /* ⚠️ minmax(0, 1fr), NOT 1fr — the same as the two rules above, and for the reason they use it.
           A grid track defaults to min-width:auto, so it refuses to shrink below its content's
           min-content width: on a 390px phone this card measured 389px inside a 350px parent and pushed
           the whole page 19px sideways. The other two breakpoints already had the zero floor; this one
           was the odd rule out. */
        @media (max-width: 720px) { .cp-hm-cards { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
    </div>
  );
}

