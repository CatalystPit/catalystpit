'use client'
// ── THE DAILY INSIDER SHARE CARD ───────────────────────────────────────────
//
// Draws a 1080x1350 Catalyst Pit graphic for one day of open-market insider activity, and hands it
// to the operating system's share sheet, the clipboard or the Downloads folder.
//
// ⚠️ DRAWN IN THE BROWSER, ON A CANVAS, AND THAT IS THE POINT OF IT. The alternative was a server
// route rendering an image with Satori, which would need the two brand fonts shipped as binary
// files and re-rasterised per request. The fonts are ALREADY LOADED on this page — the root layout
// requests Cormorant Garamond (including italic 700, the wordmark's "Pit") and DM Sans from Google
// Fonts — so a canvas card uses the real typefaces, costs no function invocation, and produces a
// Blob that navigator.share can attach directly. document.fonts.load is awaited first, because a
// canvas does not re-paint when a webfont arrives: it silently draws the fallback and keeps it.
//
// ⚠️ EVERY FIGURE COMES FROM THE DAILY AGGREGATE, NEVER FROM THE TABLE ON SCREEN. The payload is
// insiderDailyActivity's, computed over the whole day with no LIMIT. This component does no
// arithmetic of its own beyond laying out text — it cannot, because then a card could disagree
// with the page that produced it. The one thing it computes is where to put things.
//
// ⚠️ AND IT NEVER WRITES A NUMBER THE PAYLOAD DOES NOT CARRY. fmtUsd renders null as an em dash,
// so an unstatable total reaches the image as "—" and not as "$0". A zero in a graphic that will
// outlive its context is a claim about the market.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { C } from '../lib/cp-shared';
import SharePlatforms from './SharePlatforms';
import { reportPath } from '../lib/insider-share-report.mjs';
import { CARD, Y, statTiles, listPlan, cardNotes, shortName, shortRole } from '../lib/share-card-layout.mjs';
import {
  SHARE_KINDS, SHARE_KIND_LABEL, shareHeadline, shareSummary, shareCaption, shareUrl,
  shareFilename, fmtUsd, fmtShares, dayLabel, dayLabelShort, etClock, plural,
} from '../lib/insider-daily.mjs';

/** The webfont weights this card actually draws with, loaded before the first stroke. */
const FONT_SPECS = [
  `500 96px ${CARD.serif}`, `700 italic 96px ${CARD.serif}`,
  `300 26px ${CARD.sans}`, `400 26px ${CARD.sans}`, `500 26px ${CARD.sans}`,
  `600 26px ${CARD.sans}`, `700 56px ${CARD.sans}`,
];

async function fontsReady() {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all(FONT_SPECS.map((f) => document.fonts.load(f)));
    await document.fonts.ready;
  } catch { /* a fallback face is a cosmetic loss, never a reason not to draw */ }
}

/** Truncate to a pixel width using the context's CURRENT font. Returns the drawn string. */
function fit(ctx, s, maxW) {
  let t = String(s ?? '');
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/**
 * Word-wrap to a pixel width, capped at `max` lines.
 *
 * ⚠️ THE OVERFLOW GOES ONTO THE LAST LINE AND IS TRUNCATED THERE, rather than being dropped. A
 * disclosure sentence silently losing its second half is the one failure mode this card cannot
 * have: the notes it draws are the caveats on the figures above them.
 */
function wrap(ctx, s, maxW, max = 3) {
  const words = String(s ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (let i = 0; i < words.length; i += 1) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= maxW) { cur = next; continue; }
    lines.push(cur || words[i]);
    cur = cur ? words[i] : '';
    if (lines.length === max) {
      const rest = (cur ? [cur, ...words.slice(i + 1)] : words.slice(i + 1)).join(' ');
      if (rest) lines[max - 1] = fit(ctx, `${lines[max - 1]} ${rest}`, maxW);
      return lines;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, max);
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
 * THE DRAWING ITSELF.
 *
 * Exported so a probe can call it against a real payload and assert the card is not blank, and so
 * the modal and any future caller cannot each grow their own version of the brand.
 */
export function drawInsiderCard(canvas, { data, kind, now = new Date() }) {
  const ctx = canvas.getContext('2d');
  const { W, H, pad } = CARD;
  canvas.width = W; canvas.height = H;
  const inner = W - pad * 2;

  ctx.fillStyle = CARD.bg;
  ctx.fillRect(0, 0, W, H);

  // ── header band ─────────────────────────────────────────────────────────
  ctx.fillStyle = CARD.navBg;
  ctx.fillRect(0, 0, W, CARD.headerH);

  // The wordmark, in the two halves the site's Logo component uses: "Catalyst" in Cormorant 500
  // white, "Pit" in Cormorant italic 700 at the brand's on-dark green.
  ctx.textBaseline = 'alphabetic';
  ctx.font = `500 76px ${CARD.serif}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Catalyst', pad, Y.wordmark);
  const wCat = ctx.measureText('Catalyst').width;
  ctx.font = `700 italic 76px ${CARD.serif}`;
  ctx.fillStyle = CARD.greenOnDark;
  ctx.fillText('Pit', pad + wCat, Y.wordmark);

  ctx.font = `500 22px ${CARD.sans}`;
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillText('INSIDER ACTIVITY · SEC FORM 4', pad, Y.kicker + 8);

  // ── headline ────────────────────────────────────────────────────────────
  ctx.font = `700 58px ${CARD.sans}`;
  ctx.fillStyle = CARD.ink;
  ctx.fillText(fit(ctx, shareHeadline(kind), inner), pad, Y.headline);

  // ⚠️ THE DATE, WITH ITS BASIS, IMMEDIATELY UNDER THE HEADLINE. A graphic outlives the day it was
  // made; "filed" and "traded" are different days for most of this data. Both are stated so the
  // card still means what it meant when it was posted.
  const basisWord = data?.dateField === 'filing' ? 'Filed with the SEC on' : 'Transacted on';
  ctx.font = `400 29px ${CARD.sans}`;
  ctx.fillStyle = CARD.muted;
  ctx.fillText(fit(ctx, `${basisWord} ${dayLabel(data?.day)}`, inner), pad, Y.dateLine);

  // The finding, in words, from the same helper the caption uses.
  ctx.font = `300 25px ${CARD.sans}`;
  ctx.fillStyle = CARD.text;
  wrap(ctx, shareSummary(data, kind), inner, 2)
    .forEach((ln, i) => ctx.fillText(ln, pad, Y.summary + i * Y.summaryLine));

  // ── stat tiles ──────────────────────────────────────────────────────────
  const tiles = statTiles(data, kind);
  const gap = 24;
  const tw = (inner - gap * (tiles.length - 1)) / tiles.length;
  tiles.forEach((t, i) => {
    const x = pad + i * (tw + gap);
    ctx.fillStyle = CARD.white;
    roundRect(ctx, x, Y.stats, tw, Y.statsH, 14);
    ctx.fill();
    ctx.strokeStyle = CARD.border; ctx.lineWidth = 2;
    roundRect(ctx, x, Y.stats, tw, Y.statsH, 14);
    ctx.stroke();
    // A 6px accent bar, green for purchases and red for sales — the same pairing the site uses.
    ctx.fillStyle = t.tone === 'red' ? CARD.red : CARD.greenMid;
    ctx.fillRect(x, Y.stats + 14, 6, Y.statsH - 28);

    ctx.font = `600 20px ${CARD.sans}`;
    ctx.fillStyle = CARD.dim;
    ctx.fillText(t.label, x + 28, Y.stats + 44);
    ctx.font = `700 52px ${CARD.sans}`;
    ctx.fillStyle = t.tone === 'red' ? CARD.red : CARD.green;
    ctx.fillText(fit(ctx, fmtUsd(t.value), tw - 56), x + 28, Y.stats + 104);
    ctx.font = `400 21px ${CARD.sans}`;
    ctx.fillStyle = CARD.muted;
    // ⚠️ BOTH COUNTS, BECAUSE THEY DIFFER AND THE DIFFERENCE IS THE DISCLOSURE. "87 lines, 84
    // priced" says the dollar figure above covers 84 of them. One number alone would imply it
    // covered all 87.
    const sub = t.lines === t.priced
      ? plural(t.lines, 'line')
      : `${plural(t.lines, 'line')} · ${t.priced} priced`;
    ctx.fillText(fit(ctx, sub, tw - 56), x + 28, Y.stats + 142);
  });

  // ── top lists ───────────────────────────────────────────────────────────
  let y = Y.listHead;
  const plan = listPlan(kind);
  for (const sec of plan) {
    const rows = (data?.top?.[sec.side] || []).slice(0, sec.rows);
    ctx.font = `600 21px ${CARD.sans}`;
    ctx.fillStyle = CARD.dim;
    ctx.fillText(sec.title, pad, y);
    ctx.strokeStyle = CARD.border; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pad, y + 14); ctx.lineTo(W - pad, y + 14); ctx.stroke();
    y += 44;
    if (!rows.length) {
      ctx.font = `300 24px ${CARD.sans}`;
      ctx.fillStyle = CARD.muted;
      ctx.fillText('No reported transaction carried a price we could corroborate.', pad, y + 18);
      y += 64;
      continue;
    }
    for (const r of rows) {
      // ── A TWO-LINE ROW ──────────────────────────────────────────────────
      // Identity and value on the first line, person and dates on the second. The three-line row
      // this replaces was 96px tall, which fitted a one-sided card and drew the combined card's
      // last two sales through the disclosure note and the footer band on production.
      //
      // The value is measured first, so the left-hand block knows how much room it actually has
      // rather than assuming a width and overlapping when a figure is long.
      ctx.textAlign = 'right';
      ctx.font = `700 32px ${CARD.sans}`;
      ctx.fillStyle = sec.side === 'sells' ? CARD.red : CARD.green;
      ctx.fillText(fmtUsd(r.value), W - pad, y + 22);
      const valW = ctx.measureText(fmtUsd(r.value)).width;
      ctx.font = `400 18px ${CARD.sans}`;
      ctx.fillStyle = CARD.dim;
      ctx.fillText(`${fmtShares(r.shares)} sh`, W - pad, y + 48);
      const shW = ctx.measureText(`${fmtShares(r.shares)} sh`).width;
      ctx.textAlign = 'left';

      const topW = inner - valW - 28;
      ctx.font = `700 30px ${CARD.sans}`;
      ctx.fillStyle = CARD.ink;
      ctx.fillText(r.ticker || '', pad, y + 22);
      const tkW = ctx.measureText(r.ticker || '').width;
      ctx.font = `400 22px ${CARD.sans}`;
      ctx.fillStyle = CARD.muted;
      ctx.fillText(fit(ctx, shortName(r.company, 46), topW - tkW - 14), pad + tkW + 14, y + 22);

      // ⚠️ THE ROLE IS BESIDE THE NAME, AND TRADED AND FILED ARE BOTH ON THE ROW. The largest
      // lines on a normal day belong to sponsors rather than officers, and the transaction date is
      // two to three days before the filing date for most of this data; conflating either is the
      // error this product refuses to make.
      const role = shortRole(r.role);
      const traded = r.tradedFirst === r.tradedLast
        ? dayLabelShort(r.tradedFirst)
        : `${dayLabelShort(r.tradedFirst)}–${dayLabelShort(r.tradedLast)}`;
      const extra = r.filings > 1 ? ` · ${plural(r.filings, 'filing')}` : '';
      const second = [
        shortName(r.executive, 30),
        role || null,
        `traded ${traded}`,
        `filed ${dayLabelShort(r.filed)}${extra}`,
      ].filter(Boolean).join(' · ');
      ctx.font = `400 20px ${CARD.sans}`;
      ctx.fillStyle = CARD.text;
      ctx.fillText(fit(ctx, second, inner - shW - 24), pad, y + 48);
      y += Y.rowH;
    }
    y += 16;
  }

  // ── disclosure notes ────────────────────────────────────────────────────
  ctx.font = `300 19px ${CARD.sans}`;
  ctx.fillStyle = CARD.muted;
  let ny = Y.note;
  // ⚠️ CLIPPED AT THE FOOTER BAND, as a floor under the geometry rather than in place of it. The
  // frame is sized so all four disclosures fit, but a longer figure could wrap one of them onto a
  // second line, and a disclosure drawn half-under the footer is worse than one that stops.
  const noteFloor = H - CARD.footerH - 12;
  for (const note of cardNotes(data, kind)) {
    for (const ln of wrap(ctx, note, inner, 2)) {
      if (ny > noteFloor) break;
      ctx.fillText(ln, pad, ny);
      ny += Y.noteLine;
    }
  }

  // ── footer band ─────────────────────────────────────────────────────────
  const fy = H - CARD.footerH;
  ctx.fillStyle = CARD.navBg;
  ctx.fillRect(0, fy, W, CARD.footerH);
  ctx.font = `600 44px ${CARD.sans}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('CatalystPit.com', pad, fy + 62);
  ctx.font = `300 21px ${CARD.sans}`;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('Open-market insider transactions from SEC Form 4 filings · Not investment advice',
    pad, fy + 100);
  // ⚠️ THE STAMP SITS BESIDE THE WORDMARK, NOT BESIDE THE SUBTITLE. On the same baseline as the
  // subtitle it ran straight into it: production drew "…Not investment advice" and
  // "as of 08:43 ET · 6 Dec 2026" over each other in the footer band. The top line has room; the
  // bottom line is a full-width sentence.
  ctx.textAlign = 'right';
  ctx.font = `400 19px ${CARD.sans}`;
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText(`as of ${etClock(now)} ET · ${dayLabelShort(data?.etToday)}`, W - pad, fy + 58);
  ctx.textAlign = 'left';
  return canvas;
}

const BTN = (primary) => ({
  fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer',
  padding: '10px 16px', borderRadius: 6,
  background: primary ? C.green : C.white,
  color: primary ? '#fff' : C.text,
  border: `1px solid ${primary ? C.green : C.border}`,
});

export default function InsiderShareCard({ data, kind: kind0 = 'both', onClose }) {
  const [kind, setKind] = useState(SHARE_KINDS.includes(kind0) ? kind0 : 'both');
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState('');
  const canvasRef = useRef(null);
  const blobRef = useRef(null);

  const origin = typeof window === 'undefined' ? 'https://www.catalystpit.com' : window.location.origin;
  const url = useMemo(() => shareUrl(origin, {
    // The link carries the RESOLVED date, not the mode: "?day=latest" means a different day
    // tomorrow, and a post should still resolve to the day it quotes.
    day: data?.day, kind, dateField: data?.dateField,
  }), [origin, data?.day, data?.dateField, kind]);
  const caption = useMemo(() => shareCaption(data, kind, url), [data, kind, url]);

  // Redraw on every kind change, after the fonts are in. ⚠️ THE BLOB IS INVALIDATED WITH IT, or
  // Download would hand over the previous card.
  //
  // ⚠️ AND THE NEW BLOB IS PREPARED IMMEDIATELY, NOT ON THE FIRST PRESS. A platform button has to
  // open a window or call navigator.share while the click's user activation is still live, and
  // `await canvas.toBlob(...)` spends it — a popup blocker then swallows the composer and iOS
  // refuses the share sheet. Encoding one PNG a moment after drawing costs nothing and makes every
  // handler synchronous.
  useEffect(() => {
    let alive = true;
    setReady(false);
    blobRef.current = null;
    (async () => {
      await fontsReady();
      if (!alive || !canvasRef.current) return;
      drawInsiderCard(canvasRef.current, { data, kind });
      canvasRef.current.toBlob((b) => { if (alive) { blobRef.current = b; setReady(true); } }, 'image/png');
    })();
    return () => { alive = false; };
  }, [data, kind, origin]);

  const toBlob = useCallback(() => new Promise((res) => {
    if (blobRef.current) return res(blobRef.current);
    if (!canvasRef.current) return res(null);
    return canvasRef.current.toBlob((b) => { blobRef.current = b; res(b); }, 'image/png');
  }), []);

  const flash = (m) => { setNote(m); setTimeout(() => setNote(''), 2600); };

  const download = useCallback(async () => {
    const b = await toBlob();
    if (!b) { flash('The image could not be produced in this browser.'); return; }
    const href = URL.createObjectURL(b);
    const a = document.createElement('a');
    a.href = href; a.download = shareFilename(data, kind);
    document.body.appendChild(a); a.click(); a.remove();
    // Revoked on the next tick, not immediately: Safari cancels an in-flight download if the
    // object URL disappears in the same frame as the click.
    setTimeout(() => URL.revokeObjectURL(href), 4000);
    flash('Image saved to your downloads.');
  }, [data, kind, toBlob]);

  const copyCaption = useCallback(async () => {
    try { await navigator.clipboard.writeText(caption); flash('Caption copied.'); }
    catch { flash('Clipboard blocked — select the caption below and copy it.'); }
  }, [caption]);

  const copyLink = useCallback(async () => {
    try { await navigator.clipboard.writeText(url); flash('Research link copied.'); }
    catch { flash('Clipboard blocked — the link is shown below.'); }
  }, [url]);

  /**
   * ⚠️ THREE LEVELS OF FALLBACK, BECAUSE navigator.share LIES BY OMISSION. A desktop Chrome
   * reports `navigator.share` but refuses files; iOS Safari takes files but only from a user
   * gesture; a non-secure context has neither. So: share the file if canShare({files}) agrees,
   * else share the text and link, else download the image and copy the caption — which is the
   * manual route a desktop poster takes anyway.
   */
  const nativeShare = useCallback(async () => {
    const title = `${SHARE_KIND_LABEL[kind]} · ${dayLabel(data?.day)}`;
    try {
      const b = await toBlob();
      const file = b ? new File([b], shareFilename(data, kind), { type: 'image/png' }) : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text: caption });
        return;
      }
      if (navigator.share) { await navigator.share({ title, text: caption, url }); return; }
    } catch (e) {
      // An abort is the user closing the sheet — not a failure, and not worth a message.
      if (e && e.name === 'AbortError') return;
    }
    await download();
    await copyCaption();
  }, [caption, data, kind, toBlob, url, download, copyCaption]);

  const empty = !data?.day || ((data?.buys?.lines || 0) + (data?.sells?.lines || 0)) === 0;

  return (
    <div role="dialog" aria-modal="true" aria-label="Share insider activity"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(12,20,16,0.72)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 20,
        overflowY: 'auto' }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
          maxWidth: 940, width: '100%', margin: '12px auto', padding: 20,
          fontFamily: "'DM Sans',sans-serif" }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 14, letterSpacing: '0.4px', color: C.ink }}>SHARE THIS DAY</strong>
          <span style={{ fontSize: 12, color: C.muted }}>
            {data?.day ? `${data.dateField === 'filing' ? 'Filed' : 'Traded'} ${dayLabel(data.day)}` : 'No day selected'}
          </span>
          <button onClick={onClose} style={{ ...BTN(false), marginLeft: 'auto' }}>Close</button>
        </div>

        <div style={{ display: 'flex', gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
          {SHARE_KINDS.map((k) => (
            <button key={k} onClick={() => setKind(k)}
              style={{ ...BTN(kind === k), fontSize: 12 }}>{SHARE_KIND_LABEL[k]}</button>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 320px) 1fr', gap: 18,
          marginTop: 16, alignItems: 'start' }}
          className="cp-share-grid">
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden',
            background: C.surface }}>
            {/* The canvas is 1080x1350 and displayed at whatever the column allows. */}
            <canvas ref={canvasRef} style={{ width: '100%', height: 'auto', display: 'block' }} />
          </div>
          <div>
            {empty && (
              <div style={{ background: C.redLight, border: `1px solid ${C.border}`, borderRadius: 6,
                padding: '10px 12px', fontSize: 12.5, color: C.redInk, marginBottom: 12 }}>
                This day holds no open-market insider transactions, so the card has nothing to
                report. Pick a day with activity before sharing.
              </div>
            )}
            {/* ⚠️ THE FOUR NAMED DESTINATIONS LEAD. Pressing one must never open the operating
                system's share dialog on a desktop — see SharePlatforms. */}
            <SharePlatforms
              getBlob={() => blobRef.current}
              filename={shareFilename(data, kind)}
              caption={caption}
              url={url}
              // ⚠️ THE REPORT'S OWN URL, so a Facebook LINK post renders this day's preview card
              // rather than the brand wordmark and the room's generic title. Only built when the
              // day is actually resolved; without one the Facebook link falls back to the room.
              reportUrl={data?.day ? `${origin}${reportPath(data.day, kind)}` : null}
              title={`${SHARE_KIND_LABEL[kind]} · ${dayLabel(data?.day)}`}
              disabled={!ready}
              C={C}
            />
            <div style={{ fontSize: 10, letterSpacing: '0.5px', color: C.dim, fontWeight: 700, margin: '14px 0 7px' }}>
              OR
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={download} disabled={!ready} style={BTN(false)}>Download image</button>
              <button onClick={copyCaption} style={BTN(false)}>Copy caption</button>
              <button onClick={copyLink} style={BTN(false)}>Copy link</button>
              {/* The OS sheet is still here, and now it says what it is. On a phone it is the
                  fastest route to an app we have not named; on a desktop it is the Windows dialog,
                  which is why it is no longer what a platform button does. */}
              <button onClick={nativeShare} disabled={!ready} style={BTN(false)}>More apps&hellip;</button>
            </div>
            {note && <div style={{ marginTop: 10, fontSize: 12, color: C.green, fontWeight: 600 }}>{note}</div>}
            <div style={{ marginTop: 14, fontSize: 10, letterSpacing: '0.5px', color: C.dim, fontWeight: 700 }}>
              CAPTION
            </div>
            <textarea readOnly value={caption} rows={14}
              onFocus={(e) => e.currentTarget.select()}
              style={{ width: '100%', marginTop: 6, fontFamily: "'DM Sans',sans-serif", fontSize: 12,
                lineHeight: 1.55, color: C.text, background: C.surface,
                border: `1px solid ${C.border}`, borderRadius: 6, padding: 10, resize: 'vertical' }} />
            <div style={{ marginTop: 10, fontSize: 11.5, color: C.muted, lineHeight: 1.6 }}>
              The image is 1080&times;1350 &mdash; Instagram&rsquo;s portrait frame, which Facebook
              renders at full width and X crops to a wide preview from the top. Figures are computed
              over the whole day, not over the page of rows below, and cover only lines whose price
              reconciles against the licensed session close.
            </div>
            <div style={{ marginTop: 8, fontSize: 11.5, color: C.muted, wordBreak: 'break-all' }}>
              Links to <span style={{ color: C.green }}>{url}</span>
            </div>
          </div>
        </div>
        <style>{`@media (max-width: 720px){ .cp-share-grid{ grid-template-columns: 1fr !important; } }`}</style>
      </div>
    </div>
  );
}
