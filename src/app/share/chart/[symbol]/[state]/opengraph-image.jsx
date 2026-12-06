import { ImageResponse } from 'next/og';
import { chartShareFacts } from '../../../../../lib/chart/chart-share-data.server.mjs';
import { decodeChartState, isShareSymbol } from '../../../../../lib/chart/chart-share-link.mjs';
import { TIMEFRAMES } from '../../../../../lib/chart/chart-source.mjs';
import { CHART_TYPES, CHART_TYPE_IDS } from '../../../../../lib/chart/chart-types.mjs';
import { INDICATORS } from '../../../../../lib/chart/chart-indicators.mjs';
import { priceText, changeText } from '../../../../../lib/chart/chart-share.mjs';

// ── THE PICTURE X AND FACEBOOK SHOW FOR A SHARED CHART ─────────────────────
//
// ⚠️ A SERVER-GENERATED EQUIVALENT, NOT THE CANVAS CAPTURE, and the difference is real rather than
// a shortcut. The modal's picture is drawn by Lightweight Charts inside the reader's browser, from
// their own pan and zoom; no server has it, and reproducing it would mean a second chart engine
// whose job is to look like the first. This card carries the same FACTS over a sparkline drawn
// from our own licensed daily closes, and the page behind it says the full chart is one click away.
//
// ⚠️ EVERY ELEMENT WITH MORE THAN ONE CHILD DECLARES display:flex. Satori refuses anything else,
// and it refuses it at request time — the insider card's image answered 500 in production for
// exactly this while the page beside it rendered perfectly. Every text node here is one string.
export const alt = 'Catalyst Pit chart';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 300;

const C = {
  navBg: '#1E5C38', green: '#1E5C38', greenOnDark: '#5AB87A', bg: '#F5F6F3', white: '#FFFFFF',
  ink: '#0C1410', text: '#1A2018', muted: '#5A6458', dim: '#8A9088', border: '#E0E2DC', red: '#A83030',
};
const sans = 'system-ui, "Segoe UI", sans-serif';

/**
 * The sparkline, as an SVG path.
 *
 * ⚠️ DRAWN FROM OUR OWN CLOSES, AND ONLY WHEN THERE ARE ENOUGH OF THEM. A two-point "line" is not
 * a chart; it is a diagonal that implies a trend nobody measured. Below the floor the card simply
 * omits the plot and keeps its figures.
 */
function sparkPath(series, w, h) {
  if (!Array.isArray(series) || series.length < 20) return null;
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const span = hi - lo || 1;
  const step = w / (series.length - 1);
  return series
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${(h - ((v - lo) / span) * h).toFixed(1)}`)
    .join(' ');
}

export default async function ChartShareOgImage({ params }) {
  const { symbol, state: token } = await params;
  const sym = String(symbol || '').toUpperCase();
  const state = decodeChartState(token, {
    allowedTf: TIMEFRAMES.map((t) => t.id),
    allowedChartTypes: CHART_TYPE_IDS,
    allowedIndicators: Object.keys(INDICATORS),
  });
  const facts = isShareSymbol(sym) ? await chartShareFacts(sym).catch(() => null) : null;

  const tfMeta = TIMEFRAMES.find((t) => t.id === (state?.tf || '1D')) || null;
  const tfLabel = tfMeta?.label || state?.tf || '1 day';
  const ctLabel = (CHART_TYPES.find((t) => t.id === (state?.chartType || 'Candles')) || {}).label || 'Candlestick';
  const price = facts?.price || null;
  const up = price?.change != null && price.change >= 0;
  const lineColor = price?.change == null ? C.muted : (up ? C.green : C.red);

  const plotW = 1112;
  const plotH = 232;
  const path = sparkPath(facts?.series, plotW, plotH);

  // The configuration lines, each present only when it is true of the chart being shared.
  const cfg = [];
  if (state?.compare?.length) cfg.push(`Compared with ${state.compare.join(', ')}`);
  if (state?.indicators?.length) {
    cfg.push(`Indicators: ${state.indicators.map((i) => (INDICATORS[i]?.label || i)).join(', ')}`);
  }
  const markers = [];
  if (state?.evidenceOn) markers.push('Evidence markers');
  if (state?.newsOn) markers.push('News markers');
  if (markers.length) cfg.push(markers.join(' · '));

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: C.bg, fontFamily: sans }}>
        {/* ── brand band ─────────────────────────────────────────────── */}
        <div style={{ display: 'flex', alignItems: 'center', background: C.navBg, padding: '0 44px', height: 96 }}>
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            <span style={{ fontSize: 42, color: '#FFFFFF', fontFamily: 'Georgia, serif', letterSpacing: '-0.02em' }}>Catalyst</span>
            <span style={{ fontSize: 42, color: C.greenOnDark, fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 700, letterSpacing: '-0.02em' }}>Pit</span>
          </div>
          <div style={{ marginLeft: 'auto', fontSize: 20, color: 'rgba(255,255,255,0.78)', fontWeight: 600 }}>
            {`${tfLabel}  ·  ${ctLabel}`}
          </div>
        </div>

        {/* ── symbol, company and price ──────────────────────────────── */}
        <div style={{ display: 'flex', alignItems: 'flex-end', padding: '18px 44px 0' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 46, fontWeight: 700, color: C.ink, letterSpacing: '-0.01em' }}>{sym}</div>
            <div style={{ fontSize: 22, color: C.muted, marginTop: 2 }}>{facts?.company || ''}</div>
          </div>
          {price ? (
            <div style={{ marginLeft: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
              <div style={{ fontSize: 44, fontWeight: 700, color: C.ink }}>{priceText(price.last)}</div>
              <div style={{ fontSize: 22, fontWeight: 600, color: lineColor, marginTop: 2 }}>
                {changeText({ change: price.change, pct: price.pct }) || ''}
              </div>
              {/* ⚠️ THE BASIS AND THE DATE. A card outlives the session it was made in. */}
              <div style={{ fontSize: 17, color: C.dim, marginTop: 2 }}>
                {facts?.asOf ? `Last close ${facts.asOf}` : 'Last close'}
              </div>
            </div>
          ) : null}
        </div>

        {/* ── the plot ───────────────────────────────────────────────── */}
        <div style={{ display: 'flex', padding: '10px 44px 0' }}>
          {path ? (
            <svg width={plotW} height={plotH} viewBox={`0 0 ${plotW} ${plotH}`}>
              <path d={`${path} L${plotW},${plotH} L0,${plotH} Z`} fill={up ? 'rgba(30,92,56,0.10)' : 'rgba(168,48,48,0.10)'} />
              <path d={path} fill="none" stroke={lineColor} strokeWidth="3" />
            </svg>
          ) : (
            <div style={{ display: 'flex', width: plotW, height: plotH, alignItems: 'center', fontSize: 22, color: C.muted }}>
              Not enough licensed price history to plot this security.
            </div>
          )}
        </div>

        {/* ── what the plot actually is ──────────────────────────────── */}
        {/* ⚠️ THE HEADER SAYS "1 hour" AND THE PLOT IS DAILY CLOSES, so the plot says so. Intraday
            bars are a Pro entitlement and an Open Graph image is public, so the server cannot draw
            the reader's interval — and a line labelled only by the header would be claiming to be
            something it is not. The interval in the header is true about the CHART that was
            shared; this is true about the PICTURE. */}
        {path ? (
          <div style={{ display: 'flex', padding: '2px 44px 0', fontSize: 16, color: C.dim }}>
            {`Plot: Catalyst Pit daily closes, last ${facts.series.length} sessions`}
          </div>
        ) : null}

        {/* ── the configuration ──────────────────────────────────────── */}
        <div style={{ display: 'flex', flexDirection: 'column', padding: '4px 44px 0' }}>
          {cfg.slice(0, 3).map((line) => (
            <div key={line} style={{ fontSize: 19, color: C.text, marginTop: 2 }}>{line}</div>
          ))}
        </div>

        {/* ── footer ─────────────────────────────────────────────────── */}
        <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', background: C.navBg, padding: '0 44px', height: 80 }}>
          <div style={{ fontSize: 32, fontWeight: 700, color: '#FFFFFF' }}>CatalystPit.com</div>
          <div style={{ marginLeft: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            <div style={{ fontSize: 17, color: 'rgba(255,255,255,0.78)' }}>Chart and evidence from Catalyst Pit</div>
            <div style={{ fontSize: 16, color: 'rgba(255,255,255,0.6)' }}>Not investment advice</div>
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
