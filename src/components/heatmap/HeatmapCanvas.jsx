'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { C } from '../../lib/cp-shared';
import { heatColor, layoutTiles, tileCoverage, fitBoardHeight, showsTicker, showsPct } from '../../lib/heatmap/heatmap-layout.mjs';

// THE TREEMAP SURFACE — drawn once, used by both heatmaps.
//
// The Terminal panel and the dedicated /heatmap page render the SAME component, so there is one
// colour ramp, one sector layout and one set of tile-legibility thresholds. The page adds a hover
// card by passing `renderTooltip`; the Terminal passes nothing and is unchanged.
//
// Layout and colour are imported from heatmap-layout.mjs rather than living here, because they are
// arithmetic and belong somewhere a test can reach without a browser.

export default function HeatmapCanvas({
  rows, onPick, scale = 3, renderTooltip = null, emptyLabel = 'No market data yet.', onCoverage = null,
  // The Terminal panel keeps its fixed-height box; the dedicated page grows to fit its universe.
  autoHeight = false, minHeight = 460, maxHeight = 2200, weightMode = 'cap',
}) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState(null);      // { row, rect }
  const wrap = useRef(null);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const measure = (w, h) => {
      const next = {w: Math.round(w), h: Math.round(h)};
      setSize(old => old.w === next.w && old.h === next.h ? old : next);
    };
    const first = el.getBoundingClientRect();
    measure(first.width, first.height);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(es => {
      for (const e of es) measure(e.contentRect.width, e.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // THE HEIGHT THE MAP ACTUALLY NEEDS, from the width it actually has.
  //
  // Measuring the width and DERIVING the height is what keeps the treemap's arithmetic and the
  // visible box in agreement. The previous version took its height from a CSS clamp that knew
  // nothing about how many sectors were on the board, so at Top 500 the thinnest sector was given
  // 7.7px and its header painted past the bottom edge.
  const fittedH = useMemo(
    () => (autoHeight && size.w >= 40 && rows?.length ? fitBoardHeight(rows, size.w, { minHeight, maxHeight, weightMode }) : null),
    [autoHeight, rows, size.w, minHeight, maxHeight, weightMode],
  );
  const boardH = fittedH ?? size.h;

  const tiles = useMemo(() => layoutTiles(rows, size.w, boardH, { weightMode }), [rows, size.w, boardH, weightMode]);

  // Report how much of the universe actually fitted, so the page can disclose the remainder. In an
  // effect rather than during render, because it is a parent state update.
  useEffect(() => {
    if (onCoverage) onCoverage(tileCoverage(rows, tiles, weightMode));
  }, [tiles, rows, onCoverage, weightMode]);

  useEffect(() => { setHover(null); }, [rows, weightMode, boardH]);

  // The server cannot know the viewport. Estimate the opening board height from the SAME
  // geometry function in CSS container-width bands, then replace it with the exact measured
  // width before the hydrated map paints. The fixed-height Terminal map is unchanged.
  const openingHeight = useMemo(() => {
    if (!autoHeight || !rows?.length) return {};
    return Object.fromEntries([320,380,480,600,800,1024,1280,1460].map(w =>
      ['--cp-hm-h'+w, fitBoardHeight(rows,w,{minHeight,maxHeight,weightMode})+'px']));
  }, [autoHeight, rows, minHeight, maxHeight, weightMode]);
  const surface = (
    <div ref={wrap} className={autoHeight ? 'cp-hm-fit-surface' : undefined} style={{ position: 'relative', width: '100%',
      // When the map sizes itself, the box IS the fitted height — so the geometry the treemap
      // computed and the box the reader sees are the same number, and nothing can be clipped.
      height: fittedH != null ? fittedH : autoHeight && rows?.length ? 'var(--cp-hm-reserve, '+minHeight+'px)' : '100%', minHeight: 0, overflow: 'hidden', background: C.bg }}>
      {rows === null && <div style={{ padding: 20, textAlign: 'center', color: C.dim, fontSize: 12.5 }}>Loading heat map…</div>}
      {rows && rows.length === 0 && <div style={{ padding: 20, textAlign: 'center', color: C.muted, fontSize: 12.5 }}>{emptyLabel}</div>}

      {tiles.map((t, i) => (t.kind === 'sector'
        ? (
          // The header's height comes from the LAYOUT, clamped to its sector there, so it can never
          // paint outside its own band — the defect that clipped the bottom row at Top 500.
          <div key={`s${i}`} style={{ position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.headerH,
            overflow: 'hidden', fontSize: 8.5, fontWeight: 800, letterSpacing: 0.4, color: C.dim,
            textTransform: 'uppercase', padding: '2px 4px', whiteSpace: 'nowrap', pointerEvents: 'none' }}>{t.name}</div>
        )
        : (
          <button key={`t${i}`} data-heatmap-ticker={t.ticker}
            onClick={() => onPick?.(t.ticker)}
            // The native title stays as the no-JS/assistive fallback even when a rich card is shown.
            title={`${t.ticker}${t.pct != null ? `  ${t.pct > 0 ? '+' : ''}${t.pct.toFixed(2)}%` : ''}`}
            onMouseEnter={renderTooltip ? (e) => setHover({ row: t, rect: e.currentTarget.getBoundingClientRect() }) : undefined}
            onMouseLeave={renderTooltip ? () => setHover(null) : undefined}
            onFocus={renderTooltip ? (e) => setHover({ row: t, rect: e.currentTarget.getBoundingClientRect() }) : undefined}
            onBlur={renderTooltip ? () => setHover(null) : undefined}
            style={{ position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.h,
              background: heatColor(t.pct, scale), border: `1px solid ${C.bg}`, boxSizing: 'border-box',
              cursor: 'pointer', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center',
              justifyContent: 'center', overflow: 'hidden', padding: 0, lineHeight: 1.05 }}>
            {showsTicker(t) && (
              <span className="cp-tkr" style={{ fontSize: Math.min(15, Math.max(8, t.w / 5.5)), fontWeight: 700, textShadow: '0 1px 2px rgba(0,0,0,0.3)' }}>{t.ticker}</span>
            )}
            {showsPct(t) && t.pct != null && (
              <span className="cp-num" style={{ fontSize: Math.min(11, Math.max(7.5, t.w / 8)), opacity: 0.95 }}>
                {t.pct > 0 ? '+' : ''}{t.pct.toFixed(1)}%
              </span>
            )}
          </button>
        )))}

      {renderTooltip && hover && renderTooltip(hover.row, hover.rect)}
    </div>
  );
  return autoHeight ? <div style={{width:'100%',containerType:'inline-size',...openingHeight}}>
    <style>{`
      .cp-hm-fit-surface { --cp-hm-reserve:var(--cp-hm-h320); }
      @container (min-width:350px) { .cp-hm-fit-surface { --cp-hm-reserve:var(--cp-hm-h380); } }
      @container (min-width:430px) { .cp-hm-fit-surface { --cp-hm-reserve:var(--cp-hm-h480); } }
      @container (min-width:540px) { .cp-hm-fit-surface { --cp-hm-reserve:var(--cp-hm-h600); } }
      @container (min-width:700px) { .cp-hm-fit-surface { --cp-hm-reserve:var(--cp-hm-h800); } }
      @container (min-width:910px) { .cp-hm-fit-surface { --cp-hm-reserve:var(--cp-hm-h1024); } }
      @container (min-width:1150px) { .cp-hm-fit-surface { --cp-hm-reserve:var(--cp-hm-h1280); } }
      @container (min-width:1370px) { .cp-hm-fit-surface { --cp-hm-reserve:var(--cp-hm-h1460); } }
    `}</style>{surface}</div> : surface;
}
