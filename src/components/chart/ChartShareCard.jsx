'use client';
// ── THE CHART SOCIAL CARD ──────────────────────────────────────────────────
//
// Frames the chart the reader is actually looking at into a branded 1200x675 or 1080x1350 PNG,
// with a caption and a link that reopens the same configuration.
//
// ⚠️ THE CHART IN THE CARD IS THE REAL CAPTURE, NOT A REDRAW. The host hands over
// chart.takeScreenshot() plus our drawing overlay, already composited, so whatever is on screen is
// what ships: the reader's indicators, their compare lines, their evidence markers, their
// drawings. A card re-rendered from the data would be a second chart implementation whose job was
// to look like the first, and the first divergence would be invisible.
//
// ⚠️ AND NOTHING OUTSIDE THE CHART IS CAPTURED. Same property chart-export records for "Save chart
// image…": the capture is the library's own canvas, so a Terminal panel's chrome, another panel, a
// watchlist or anything else on the page cannot leak into an image somebody posts.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SharePlatforms from '../SharePlatforms';
import {
  SHARE_FORMATS, SHARE_FORMAT_IDS, SHARE_BRAND as B, SHARE_FOOTER_NOTE,
  shareFrame, fitChart, priceText, changeText, chartShareCaption, chartShareFilename,
} from '../../lib/chart/chart-share.mjs';
import { planShareLabels, shareMarkerLabel } from '../../lib/chart/share-marker-labels.mjs';

const FONT_SPECS = [
  `500 64px ${B.serif}`, `700 italic 64px ${B.serif}`,
  `300 22px ${B.sans}`, `400 22px ${B.sans}`, `500 22px ${B.sans}`, `600 22px ${B.sans}`,
  `700 44px ${B.sans}`,
];

async function fontsReady() {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all(FONT_SPECS.map((f) => document.fonts.load(f)));
    await document.fonts.ready;
  } catch { /* a fallback face is cosmetic; never a reason not to draw */ }
}

function fit(ctx, s, maxW) {
  let t = String(s ?? '');
  if (!t) return '';
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** The Eastern wall clock, spelled out, because a chart image has no other context. */
function etStamp(d = new Date()) {
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/New_York', day: 'numeric', month: 'short', year: 'numeric',
  }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
  return `${date}, ${time} ET`;
}

const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

/**
 * A readable chip, in the marker's own colour, beside the marker it explains.
 *
 * ⚠️ THE CHIP IS FILLED AND THE TEXT IS WHITE, rather than coloured text on the chart. A caption
 * laid straight onto candles is unreadable the moment it crosses a wick, and this one has to
 * survive being looked at as a thumbnail on a phone. The fill is the marker's existing colour, so
 * a buy chip is the buy green and a sell chip is the sell red — direction and family keep reading
 * exactly as they do on the chart.
 *
 * ⚠️ AND IT IS CLAMPED INSIDE THE CHART IMAGE. A label for a marker near the right-hand edge would
 * otherwise run over the price scale or off the card entirely.
 */
function drawMarkerLabels(ctx, capture, place, f) {
  const candidates = Array.isArray(capture?.markerCandidates) ? capture.markerCandidates : [];
  if (!candidates.length) return;
  const cssW = Number(capture.cssWidth) || 0;
  const cssH = Number(capture.cssHeight) || 0;
  if (!(cssW > 0 && cssH > 0)) return;
  const sx = place.w / cssW;
  const sy = place.h / cssH;
  // ⚠️ PLANNED IN CARD PIXELS, NOT IN CHART PIXELS. The capture is scaled into the frame — a
  // 540px-tall chart inside a 409px box is compressed by 0.76 — so a collision rule applied before
  // that scaling is applied to the wrong distances. Production drew three TEAM chips over one
  // another for exactly this reason. Mapping first and planning second is the whole fix, and it
  // also means the landscape and portrait frames each get a plan that suits their own scale.
  const size = f.id === 'portrait' ? 21 : 18;
  const padX = Math.round(size * 0.62);
  const h = Math.round(size * 1.9);
  // ⚠️ THE FONT IS SET BEFORE THE PLAN, because the plan measures with it. A fixed gap was a guess
  // about chip width and the guess was wrong by 50px.
  ctx.font = `600 ${size}px ${B.sans}`;
  const widthOf = (t) => ctx.measureText(String(t || '')).width + padX * 2;
  /**
   * ⚠️ THE PLAN IS GIVEN THE CHIP'S FINAL RECTANGLE, NOT THE MARKER'S POSITION. This is the third
   * form of one overlap, and each earlier fix solved a real part of it and left this one standing:
   *
   *   the plan ran in CHART pixels and the chips were drawn SCALED       (fixed: map first)
   *   the gap was a fixed 104px against a 155px chip                     (fixed: measure the text)
   *   the edge clamp pulled two separated chips onto the same boundary   (fixed: clamp first)
   *   and still the plan compared MARKER centres while the draw offset
   *   each chip by its direction — a buy goes below its bar and a sell
   *   above, so two markers 60px apart vertically become two chips 18px
   *   apart, which is what production drew on TEAM.
   *
   * So everything the draw does to a position now happens HERE, before the plan sees it: the
   * scaling, the direction offset and both clamps. The plan then compares the rectangles that
   * will actually be painted, and the drawing loop simply paints them.
   */
  /**
   * ⚠️ AND THE RIGHT EDGE IS THE PLOT, NOT THE CANVAS. The capture includes the price scale down
   * its right-hand side. Clamping to the canvas pushed a chip onto that scale, so on CRESY
   * "Insider Sell $123K" was painted across the 16.00/15.00/14.00 labels: the chip was readable
   * and the axis under it was not. The scale's measured width is reserved.
   */
  const axisW = Math.max(0, Number(capture?.axisRight) || 0) * sx;
  const clamp = (cx, cy, text) => {
    const halfW = widthOf(text) / 2;
    const halfH = h / 2;
    const right = place.x + place.w - axisW - 4 - halfW;
    const left = place.x + 4 + halfW;
    return {
      // When the plot is narrower than the chip, the left bound wins rather than inverting.
      x: Math.max(left, Math.min(cx, Math.max(left, right))),
      y: Math.max(place.y + 4 + halfH, Math.min(cy, place.y + place.h - 4 - halfH)),
    };
  };
  const labels = planShareLabels(
    candidates.map((c) => {
      const mx = place.x + c.x * sx;
      const my = place.y + c.y * sy;
      // A buy sits below its bar (the arrow points up from underneath), a sell above.
      const below = c.position === 'belowBar';
      const cy = below ? my + 16 * sy + 6 + h / 2 : my - 16 * sy - 6 - h / 2;
      return { ...c, ...clamp(mx, cy, shareMarkerLabel(c)) };
    }),
    {
      bounds: { x: place.x, y: place.y - 60, w: place.w, h: place.h + 120 },
      widthOf,
      labelHeight: h,
    },
  );
  if (!labels.length) return;
  ctx.textBaseline = 'middle';
  for (const l of labels) {
    const text = String(l.text || '');
    if (!text) continue;
    const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
    // ⚠️ THE PLANNED CENTRE, PAINTED. Every adjustment — the scaling, the direction offset and
    // both clamps — happened before the plan, precisely so this loop has nothing left to decide.
    // A position computed here would be one the collision rule never saw.
    const x = Math.round(l.x - w / 2);
    const y = Math.round(l.y - h / 2);
    ctx.fillStyle = l.color || B.green;
    roundRect(ctx, x, y, w, h, Math.round(h / 2));
    ctx.fill();
    // A hairline in the card's own background separates a chip from a candle of the same colour.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, Math.round(h / 2));
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, x + padX, y + h / 2 + 1);
  }
  ctx.textBaseline = 'alphabetic';
}

/**
 * The key, so an UNLABELLED arrow still means something.
 *
 * ⚠️ THIS IS THE HALF THAT ACTUALLY MEETS THE BRIEF ON A BUSY CHART. A five-year AAPL chart
 * carries 103 evidence markers; six of them can be labelled before the price disappears under
 * words. The legend names every marker kind present in the capture, with its own colour, so a
 * reader looking only at the image can tell an insider purchase from an insider sale from a
 * congressional disclosure — which is the acceptance criterion.
 */
function drawLegend(ctx, legend, box, f) {
  if (!legend?.length) return 0;
  const size = f.id === 'portrait' ? 19 : 16;
  const gap = f.id === 'portrait' ? 22 : 18;
  const dot = Math.round(size * 0.62);
  let x = box.x;
  const y = box.y;
  ctx.textBaseline = 'middle';
  ctx.font = `500 ${size}px ${B.sans}`;
  for (const e of legend) {
    const label = `${e.text}${e.count > 1 ? ` (${e.count})` : ''}`;
    const w = dot + 7 + ctx.measureText(label).width;
    if (x + w > box.x + box.w && x > box.x) break;    // one row only; the rest are in the hover
    ctx.fillStyle = e.color || B.muted;
    ctx.beginPath();
    ctx.arc(x + dot / 2, y, dot / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = B.text;
    ctx.fillText(label, x + dot + 7, y + 1);
    x += w + gap;
  }
  ctx.textBaseline = 'alphabetic';
  return size + 10;
}

/**
 * DRAW THE CARD.
 *
 * Exported so it can be driven from a probe against a real capture, and so there is one
 * implementation of the brand frame rather than one per format.
 */
export function drawChartCard(canvas, {
  capture: captureIn, formatId = 'landscape', symbol, company, tfLabel, chartTypeLabel,
  price = null, stateLines = [], attribution = '', now = new Date(),
}) {
  // ⚠️ THE CAPTURE TAKEN FOR THIS FORMAT, NOT WHICHEVER ONE WAS TAKEN FIRST. Landscape's chart box
  // is 804x409 and portrait's is 992x830 — 1.97 against 1.20 — so one capture letterboxes badly in
  // the other. openShare takes both; this picks. The fallback keeps a capture without byFormat
  // (an older caller, or a chart carrying drawings, which is captured once at screen size) working.
  const capture = captureIn?.byFormat?.[formatId] || captureIn;
  const F = shareFrame(formatId);
  const f = F.format;
  const ctx = canvas.getContext('2d');
  canvas.width = f.w; canvas.height = f.h;

  ctx.fillStyle = B.bg;
  ctx.fillRect(0, 0, f.w, f.h);
  ctx.textBaseline = 'alphabetic';

  // ── header band ─────────────────────────────────────────────────────────
  ctx.fillStyle = B.navBg;
  ctx.fillRect(0, 0, f.w, F.header.h);
  const wordSize = f.id === 'portrait' ? 60 : 50;
  const wordBase = Math.round(F.header.h / 2 + wordSize * 0.28);
  ctx.font = `500 ${wordSize}px ${B.serif}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Catalyst', F.pad, wordBase);
  const wCat = ctx.measureText('Catalyst').width;
  ctx.font = `700 italic ${wordSize}px ${B.serif}`;
  ctx.fillStyle = B.greenOnDark;
  ctx.fillText('Pit', F.pad + wCat, wordBase);

  // The timeframe lives in the header's right-hand end, because "which interval is this" is the
  // first question asked of any chart screenshot.
  ctx.textAlign = 'right';
  ctx.font = `600 ${f.id === 'portrait' ? 26 : 22}px ${B.sans}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(fit(ctx, [tfLabel, chartTypeLabel].filter(Boolean).join('  ·  '), f.w / 2), f.w - F.pad, wordBase - 6);
  ctx.font = `400 ${f.id === 'portrait' ? 18 : 15}px ${B.sans}`;
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText(etStamp(now), f.w - F.pad, wordBase + 20);
  ctx.textAlign = 'left';

  // ── ticker, company and the price line ──────────────────────────────────
  const symSize = f.id === 'portrait' ? 50 : 40;
  let y = F.price.y + symSize - 6;
  ctx.font = `700 ${symSize}px ${B.sans}`;
  ctx.fillStyle = B.ink;
  ctx.fillText(symbol || '', F.pad, y);
  let x = F.pad + ctx.measureText(symbol || '').width + 14;
  if (company) {
    ctx.font = `400 ${f.id === 'portrait' ? 25 : 21}px ${B.sans}`;
    ctx.fillStyle = B.muted;
    ctx.fillText(fit(ctx, company, F.price.w - (x - F.pad) - 300), x, y - 3);
  }
  // ⚠️ THE WHOLE STRIP IS OMITTED WHEN THERE IS NO PRICE, rather than rendering a dash where a
  // number belongs. priceSummary returns null when nothing can be stated.
  if (price) {
    ctx.textAlign = 'right';
    ctx.font = `700 ${f.id === 'portrait' ? 46 : 38}px ${B.sans}`;
    ctx.fillStyle = B.ink;
    ctx.fillText(priceText(price.value), f.w - F.pad, y);
    const pw = ctx.measureText(priceText(price.value)).width;
    const ch = changeText(price);
    if (ch) {
      ctx.font = `600 ${f.id === 'portrait' ? 24 : 20}px ${B.sans}`;
      ctx.fillStyle = price.tone === 'down' ? B.red : price.tone === 'up' ? B.green : B.muted;
      ctx.fillText(ch, f.w - F.pad - pw - 16, y - 2);
    }
    // ⚠️ THE BASIS, ALWAYS AND IN WORDS. Real-time, 15-minute delayed and last close are three
    // different claims about the same number, and a card that omits which one it is makes the most
    // flattering one by default.
    ctx.font = `400 ${f.id === 'portrait' ? 18 : 15}px ${B.sans}`;
    ctx.fillStyle = B.dim;
    ctx.fillText(fit(ctx, price.basis, F.price.w / 2), f.w - F.pad, y + 24);
    ctx.textAlign = 'left';
  }

  // ── the chart ───────────────────────────────────────────────────────────
  //
  // ⚠️ THE MOUNT IS DRAWN AROUND THE IMAGE, NOT AROUND THE BOX, AND THE FIRST VERSION DID THE
  // OPPOSITE. A chart in a Terminal-width host, or one with the News drawer open — which takes its
  // width from the chart rather than covering it — is close to square, and the landscape frame is
  // 3.4:1. Filling and bordering the whole BOX put a 664-pixel chart in the middle of a 1128-pixel
  // white rectangle, which reads as a chart that failed to load rather than as a chart that is
  // narrow. Measured against production with ?news=1: the capture was 363 wide inside a 1128-wide
  // box. Bordering the image instead gives a correctly proportioned chart centred on the card.
  if (capture?.canvas) {
    const place = fitChart(capture.width || capture.canvas.width, capture.height || capture.canvas.height, F.chart);
    ctx.fillStyle = capture.background || B.white;
    ctx.fillRect(place.x, place.y, place.w, place.h);
    ctx.drawImage(capture.canvas, place.x, place.y, place.w, place.h);
    ctx.strokeStyle = B.border; ctx.lineWidth = 2;
    ctx.strokeRect(place.x + 1, place.y + 1, place.w - 2, place.h - 2);
    // ⚠️ THE ARROWS GET THEIR WORDS HERE, ON THE IMAGE, because the image is where there is no
    // hover to ask. The coordinates were read off the live chart at capture time, in CSS pixels,
    // so they are mapped through the same scale the capture itself was drawn at.
    drawMarkerLabels(ctx, capture, place, f);
  } else {
    ctx.fillStyle = B.white;
    ctx.fillRect(F.chart.x, F.chart.y, F.chart.w, F.chart.h);
    ctx.strokeStyle = B.border; ctx.lineWidth = 2;
    ctx.strokeRect(F.chart.x + 1, F.chart.y + 1, F.chart.w - 2, F.chart.h - 2);
    ctx.font = `400 20px ${B.sans}`;
    ctx.fillStyle = B.muted;
    ctx.fillText('The chart could not be captured in this browser.', F.chart.x + 20, F.chart.y + 40);
  }

  // ── the configuration strip ─────────────────────────────────────────────
  //
  // ⚠️ THE INTERVAL LINE IS DROPPED HERE, BECAUSE THE HEADER ALREADY CARRIES IT. The strip printed
  // "1 day · Candlestick" directly under a header reading "1 day · Candlestick", and the line it
  // wasted was the one that pushed "MSFT +34.4%" under the footer band on production.
  //
  // ⚠️ AND THE FLOOR IS THE BAND, NOT THE INTENTION. Each line is drawn only if it fits ENTIRELY
  // above the footer; a comparison clipped in half is worse than one that is absent, because a
  // reader cannot tell which it was.
  // ⚠️ F.state.x, NOT F.pad. In the portrait layout the strip spans the full width and the two are
  // the same number, so hardcoding the padding looked right for as long as there was one layout.
  // The moment landscape put the configuration in a COLUMN at x=724, every line was still drawn at
  // x=36 and ran straight across the chart: production rendered "Evidence markers (103) · News
  // markers" over the candles. A region has an origin; using the page's instead is a coincidence
  // waiting to be broken.
  let sy = F.state.y + 24;
  const lineGap = f.id === 'portrait' ? 34 : 24;
  const floor = F.footer.y - 10;
  // ⚠️ THE MARKER KEY LEADS THE CONFIGURATION, above the compare and indicator lines. It explains
  // the thing a reader is looking AT; the rest describes how the chart was set up. It is drawn only
  // when the capture actually carries markers — a key to symbols that are not on the image would
  // be worse than none.
  sy += drawLegend(ctx, capture?.markerLegend, { x: F.state.x, y: sy - 6, w: F.state.w }, f);
  for (const ln of stateLines) {
    if (ln.key === 'interval') continue;
    if (sy > floor) break;
    ctx.font = `600 ${f.id === 'portrait' ? 21 : 17}px ${B.sans}`;
    ctx.fillStyle = B.text;
    ctx.fillText(fit(ctx, ln.label, F.state.w), F.state.x, sy);
    sy += lineGap;
    if (ln.detail && sy <= floor) {
      ctx.font = `400 ${f.id === 'portrait' ? 19 : 15}px ${B.sans}`;
      ctx.fillStyle = B.muted;
      ctx.fillText(fit(ctx, ln.detail, F.state.w), F.state.x, sy);
      sy += lineGap - 4;
    }
  }

  // ── footer band ─────────────────────────────────────────────────────────
  ctx.fillStyle = B.navBg;
  ctx.fillRect(F.footer.x, F.footer.y, F.footer.w, F.footer.h);
  const fy = F.footer.y + (f.id === 'portrait' ? 50 : 38);
  ctx.font = `600 ${f.id === 'portrait' ? 40 : 32}px ${B.sans}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('CatalystPit.com', F.pad, fy);
  ctx.font = `300 ${f.id === 'portrait' ? 20 : 17}px ${B.sans}`;
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.fillText(SHARE_FOOTER_NOTE, F.pad, fy + (f.id === 'portrait' ? 32 : 26));
  // ⚠️ THE LIBRARY'S ATTRIBUTION TRAVELS WITH THE IMAGE. Lightweight Charts' licence requires a
  // visible credit wherever the chart is published, and a social card is published further than
  // the page it came from. chart-export already carries this on the plain PNG export.
  if (attribution) {
    ctx.textAlign = 'right';
    ctx.font = `400 ${f.id === 'portrait' ? 18 : 15}px ${B.sans}`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(attribution, f.w - F.pad, fy);
    ctx.font = `300 ${f.id === 'portrait' ? 17 : 14}px ${B.sans}`;
    ctx.fillText('Not investment advice', f.w - F.pad, fy + (f.id === 'portrait' ? 32 : 26));
    ctx.textAlign = 'left';
  }
  return canvas;
}

const BTN = (primary, dark) => ({
  fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer',
  padding: '9px 15px', borderRadius: 6,
  background: primary ? B.green : (dark ? 'rgba(255,255,255,0.08)' : B.white),
  color: primary ? '#fff' : (dark ? '#fff' : B.text),
  border: `1px solid ${primary ? B.green : (dark ? 'rgba(255,255,255,0.25)' : B.border)}`,
});

export default function ChartShareCard({ info, capture, url: researchUrl, dark = false, onClose }) {
  const [formatId, setFormatId] = useState('landscape');
  const [ready, setReady] = useState(false);
  // The uploaded export's share URL, and why it is absent when it is.
  const [shareUrl, setShareUrl] = useState(null);
  const [shareErr, setShareErr] = useState(null);
  const [note, setNote] = useState('');
  const canvasRef = useRef(null);
  const blobRef = useRef(null);

  // ── ⚠️ ONE ADDRESS FOR THIS CHART, USED EVERYWHERE ────────────────────────
  //
  // Once the export is stored, the share URL is THE link for this chart on every surface: it is
  // the page whose card is that export. The research URL is the fallback until the upload
  // finishes, and a real page either way.
  //
  // ⚠️ AND IT IS ONE VARIABLE RATHER THAN TWO. When the caption carried the share URL while the
  // platform buttons were still handed the research URL, the two disagreed and fitToLimit appended
  // the research link beneath a caption that already carried the share link — two destinations in
  // the Instagram, TikTok and Facebook-photo captions. A caption and its platform link have to be
  // the same address or something will carry both.
  const url = shareUrl || researchUrl;
  const caption = useMemo(() => chartShareCaption({
    symbol: info?.symbol, company: info?.company, tfLabel: info?.tfLabel,
    price: info?.price, stateLines: info?.stateLines || [], url,
  }), [info, url]);

  // ⚠️ THE PNG IS ENCODED AS SOON AS THE CARD IS DRAWN, NOT ON THE FIRST PRESS. A platform button
  // must open its composer, or call navigator.share, while the click's user activation is still
  // live; `await canvas.toBlob(...)` spends it, and a popup blocker then swallows the composer.
  // See components/SharePlatforms.jsx.
  /**
   * ── ⚠️ THE EXPORT IS UPLOADED, BECAUSE A SERVER CANNOT DRAW IT ────────────
   *
   * og:image used to point at a server-side approximation — a line of daily closes — and Facebook
   * duly showed a generic green line with no candlesticks, no volume and no insider markers, next
   * to this modal showing the real thing. The real thing is a browser canvas: candlesticks,
   * volume, the reader's indicators, the insider labels with their amounts, their evidence
   * markers, their viewport. No server has it, so it is sent to one.
   *
   * ⚠️ ONLY WHEN SOMEBODY SHARES. This runs when the share modal is open, which is the share
   * action; nothing uploads while a chart is merely being read.
   *
   * ⚠️ AND IT HAPPENS HERE RATHER THAN IN A BUTTON HANDLER, so the platform buttons stay
   * synchronous. window.open is only allowed while the click's user activation is live, and an
   * await inside the handler spends it — the popup blocker then swallows the composer.
   */
  useEffect(() => {
    let alive = true;
    setReady(false);
    setShareUrl(null);
    blobRef.current = null;
    (async () => {
      await fontsReady();
      if (!alive || !canvasRef.current) return;
      drawChartCard(canvasRef.current, { ...info, capture, formatId });
      canvasRef.current.toBlob(async (b) => {
        if (!alive || !b) return;
        blobRef.current = b;
        setReady(true);
        if (!info?.symbol || !info?.shareState) return;
        try {
          const fd = new FormData();
          fd.append('file', b, 'chart.png');
          fd.append('symbol', info.symbol);
          fd.append('state', info.shareState);
          const r = await fetch('/api/share/chart', { method: 'POST', body: fd });
          const j = await r.json();
          // ⚠️ A FAILED UPLOAD FALLS BACK TO THE TICKER PAGE AND SAYS SO, rather than silently
          // handing a platform a link whose card is the site logo.
          if (alive && r.ok && j?.url) setShareUrl(j.url);
          else if (alive) setShareErr(j?.error || 'upload_failed');
        } catch { if (alive) setShareErr('upload_failed'); }
      }, 'image/png');
    })();
    return () => { alive = false; };
  }, [info, capture, formatId]);

  const toBlob = useCallback(() => new Promise((res) => {
    if (blobRef.current) return res(blobRef.current);
    if (!canvasRef.current) return res(null);
    return canvasRef.current.toBlob((b) => { blobRef.current = b; res(b); }, 'image/png');
  }), []);

  const flash = (m) => { setNote(m); setTimeout(() => setNote(''), 2600); };
  const filename = chartShareFilename(info?.symbol, info?.tfShort, formatId);

  const download = useCallback(async () => {
    const b = await toBlob();
    if (!b) { flash('The image could not be produced in this browser.'); return; }
    const href = URL.createObjectURL(b);
    const a = document.createElement('a');
    a.href = href; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    // Revoked a beat later: revoking in the same frame can beat the download and write an empty file.
    setTimeout(() => URL.revokeObjectURL(href), 4000);
    flash('Image saved to your downloads.');
  }, [filename, toBlob]);

  const copyCaption = useCallback(async () => {
    try { await navigator.clipboard.writeText(caption); flash('Caption copied.'); }
    catch { flash('Clipboard blocked — select the caption below and copy it.'); }
  }, [caption]);

  const copyLink = useCallback(async () => {
    try { await navigator.clipboard.writeText(url); flash('Chart link copied.'); }
    catch { flash('Clipboard blocked — the link is shown below.'); }
  }, [url]);

  // ⚠️ THE SAME THREE-LEVEL FALLBACK THE INSIDER CARD USES, for the same reason: desktop Chrome
  // advertises navigator.share and refuses files, iOS Safari takes files only from a gesture, and
  // a non-secure context has neither.
  const nativeShare = useCallback(async () => {
    const title = `${info?.symbol || ''} chart · Catalyst Pit`;
    try {
      const b = await toBlob();
      const file = b ? new File([b], filename, { type: 'image/png' }) : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text: caption });
        return;
      }
      if (navigator.share) { await navigator.share({ title, text: caption, url }); return; }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    await download();
    await copyCaption();
  }, [caption, download, copyCaption, filename, info, toBlob, url]);

  const surface = dark ? '#121A15' : B.white;
  const textCol = dark ? '#F2F5F1' : B.text;
  const sub = dark ? 'rgba(242,245,241,0.65)' : B.muted;

  return (
    <div role="dialog" aria-modal="true" aria-label="Share this chart"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(12,20,16,0.74)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 18,
        overflowY: 'auto' }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ background: surface, border: `1px solid ${dark ? 'rgba(255,255,255,0.14)' : B.border}`,
          borderRadius: 10, maxWidth: 1020, width: '100%', margin: '10px auto', padding: 18,
          fontFamily: "'DM Sans',sans-serif", color: textCol }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 14, letterSpacing: '0.4px' }}>SHARE THIS CHART</strong>
          <span style={{ fontSize: 12, color: sub }}>
            {info?.symbol} &middot; {info?.tfLabel}{info?.chartTypeLabel ? ` · ${info.chartTypeLabel}` : ''}
          </span>
          <button onClick={onClose} style={{ ...BTN(false, dark), marginLeft: 'auto' }}>Close</button>
        </div>

        <div style={{ display: 'flex', gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
          {SHARE_FORMAT_IDS.map((id) => (
            <button key={id} onClick={() => setFormatId(id)} style={{ ...BTN(formatId === id, dark), fontSize: 12 }}>
              {SHARE_FORMATS[id].label} &middot; {SHARE_FORMATS[id].w}&times;{SHARE_FORMATS[id].h}
            </button>
          ))}
        </div>

        <div style={{ marginTop: 14, border: `1px solid ${dark ? 'rgba(255,255,255,0.14)' : B.border}`,
          borderRadius: 8, overflow: 'hidden', background: B.bg }}>
          <canvas ref={canvasRef} style={{ width: '100%', height: 'auto', display: 'block' }} />
        </div>

        {/* ⚠️ THE FOUR NAMED DESTINATIONS LEAD, and the same component serves the insider card, so a
            platform behaves identically whichever graphic it was pressed from. */}
        {/* ⚠️ THE STATE OF THE UPLOAD IS SHOWN, NOT ASSUMED. Until the export has been stored, the
            link a platform would be handed is the ticker page, whose card is the site logo — and
            telling somebody their chart will preview when it will not is the failure this whole
            change is about. */}
        <div style={{ marginTop: 12, fontSize: 11.5, color: shareErr ? B.red : sub, lineHeight: 1.6 }}>
          {shareErr
            ? 'This chart could not be stored for a link preview, so X and Facebook will link to the ticker page instead. The image below is still exactly what you see, and can be attached by hand.'
            : shareUrl
              ? 'Link previews on X and Facebook will show this exact image.'
              : 'Preparing the link preview…'}
        </div>

        <div style={{ marginTop: 10 }}>
          <SharePlatforms
            getBlob={() => blobRef.current}
            filename={filename}
            caption={caption}
            url={url}
            // ⚠️ THE CHART'S OWN SHARE URL, so X and the Facebook link post render this chart's
            // card instead of the site-wide brand wordmark. Built from the same state the card
            // was drawn from; absent, both fall back to the ticker page exactly as before.
            reportUrl={shareUrl}
            kind="chart"
            title={`${info?.symbol || ''} chart · Catalyst Pit`}
            dark={dark}
            disabled={!ready}
            C={{ border: dark ? 'rgba(255,255,255,0.14)' : B.border, text: textCol, muted: sub, surface: B.bg }}
          />
        </div>
        <div style={{ fontSize: 10, letterSpacing: '0.5px', color: sub, fontWeight: 700, margin: '14px 0 7px' }}>OR</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={download} disabled={!ready} style={BTN(false, dark)}>Download image</button>
          <button onClick={copyCaption} style={BTN(false, dark)}>Copy caption</button>
          <button onClick={copyLink} style={BTN(false, dark)}>Copy link</button>
          {/* The OS sheet, labelled as what it is rather than as "Share". */}
          <button onClick={nativeShare} disabled={!ready} style={BTN(false, dark)}>More apps&hellip;</button>
        </div>
        {note && <div style={{ marginTop: 10, fontSize: 12, color: dark ? B.greenOnDark : B.green, fontWeight: 600 }}>{note}</div>}

        <div style={{ marginTop: 14, fontSize: 10, letterSpacing: '0.5px', color: sub, fontWeight: 700 }}>CAPTION</div>
        <textarea readOnly value={caption} rows={9}
          onFocus={(e) => e.currentTarget.select()}
          style={{ width: '100%', marginTop: 6, fontFamily: "'DM Sans',sans-serif", fontSize: 12,
            lineHeight: 1.55, color: textCol, background: dark ? 'rgba(255,255,255,0.06)' : B.bg,
            border: `1px solid ${dark ? 'rgba(255,255,255,0.14)' : B.border}`, borderRadius: 6,
            padding: 10, resize: 'vertical' }} />
        <div style={{ marginTop: 10, fontSize: 11.5, color: sub, lineHeight: 1.6 }}>
          The image is the chart as it is on screen &mdash; your interval, indicators, comparisons,
          evidence markers and drawings &mdash; framed, never redrawn. The link reopens this ticker
          with the same configuration.
        </div>
        <div style={{ marginTop: 6, fontSize: 11.5, color: sub, wordBreak: 'break-all' }}>{url}</div>
      </div>
    </div>
  );
}
