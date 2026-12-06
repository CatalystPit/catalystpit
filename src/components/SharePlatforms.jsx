'use client'
// ── FOUR NAMED DESTINATIONS, AND AN HONEST ACCOUNT OF WHAT EACH ONE DID ────
//
// Shared by the insider card and the chart card, so a platform behaves the same way whichever
// graphic it was pressed from. The rules — what each platform accepts, how the caption is shaped,
// what is left for the reader — are in lib/share-targets.mjs, which is pure and tested.
//
// ── ⚠️ THREE THINGS THIS COMPONENT IS BUILT AROUND ─────────────────────────
//
// 1. A NAMED BUTTON NEVER OPENS THE OPERATING SYSTEM'S SHARE SHEET ON A DESKTOP. That is the
//    complaint it exists to fix: pressing "Instagram" in Edge on Windows opened the Windows share
//    dialog, because `navigator.canShare({files})` answers true there. Capability does not decide
//    it; a coarse pointer does. The OS sheet is still available, as its own clearly-labelled
//    secondary button, which is where it belongs.
//
// 2. THE WINDOW IS OPENED INSIDE THE CLICK, BEFORE ANY await. A popup blocker allows
//    window.open only while the user activation is still live, and `await canvas.toBlob(...)`
//    spends it. So the blob is prepared when the card is DRAWN, not when a button is pressed, and
//    every handler here is synchronous up to the point the window opens. The same rule is what
//    keeps navigator.share working on iOS, which also requires the gesture.
//
// 3. NOTHING EVER REPORTS A POST. Each action reports the side effects it actually caused —
//    "Image saved to your downloads", "Caption copied", "X composer opened" — and then names the
//    step the platform leaves to the reader. There is no code path here that could know whether
//    anything was published, so there is no message that says it was.
import { useCallback, useMemo, useState } from 'react';
import {
  SHARE_TARGET_IDS, SHARE_TARGETS, captionFor, composerUrl, shareSteps, targetHint, useNativeFor,
  urlFor,
} from '../lib/share-targets.mjs';

/**
 * The platform marks, as single paths on a 24-box.
 *
 * Monochrome and unaltered in shape, which is what each platform's brand guidance asks of a share
 * button. They are drawn in white on the platform's own colour.
 */
const MARK = {
  x: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
  facebook: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z',
  instagram: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z',
  tiktok: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
};

const Mark = ({ id, size = 18, color = '#FFFFFF' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true"
    style={{ display: 'block', flexShrink: 0 }}>
    <path d={MARK[id]} />
  </svg>
);

/** True when the share sheet is a phone's app list rather than a desktop file dialog. */
function envCapabilities(file) {
  if (typeof navigator === 'undefined') return { canShareFiles: false, coarsePointer: false };
  let canShareFiles = false;
  try { canShareFiles = !!(file && navigator.canShare?.({ files: [file] })); } catch { canShareFiles = false; }
  let coarsePointer = false;
  try { coarsePointer = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches === true; }
  catch { coarsePointer = false; }
  return { canShareFiles, coarsePointer };
}

/**
 * @param {object} o
 * @param {() => ?Blob}  o.getBlob    the ALREADY-PREPARED png, synchronously. See note 2 above.
 * @param {string} o.filename
 * @param {string} o.caption
 * @param {string} o.url
 * @param {string} o.title
 * @param {boolean} [o.dark]
 * @param {boolean} [o.disabled]      true while the card is still being drawn
 */
export default function SharePlatforms({
  getBlob, filename, caption, url, title, dark = false, disabled = false, C,
  // ⚠️ THE REPORT'S OWN URL, WHEN THE SURFACE HAS ONE. Only the Facebook LINK post uses it, and
  // it is the entire fix for "Facebook showed our logo": sharer.php renders the Open Graph card
  // that lives at the address it is handed. Absent, every target keeps the research link and the
  // behaviour is unchanged.
  reportUrl = null,
  // Which card this is, so a step can say 'this chart' or 'this day's figures' rather than both.
  kind = 'report',
}) {
  const [done, setDone] = useState(null);     // { target, steps[] }

  const border = dark ? 'rgba(255,255,255,0.25)' : (C?.border || '#E0E2DC');
  const textCol = dark ? '#F2F5F1' : (C?.text || '#1A2018');
  const subCol = dark ? 'rgba(242,245,241,0.68)' : (C?.muted || '#5A6458');

  const platformCaptions = useMemo(() => Object.fromEntries(
    SHARE_TARGET_IDS.map((id) => [id, captionFor(id, caption, urlFor(id, { url, reportUrl }))]),
  ), [caption, url, reportUrl]);

  /** Save the PNG. Synchronous from an already-prepared blob, so it cannot lose the gesture. */
  const saveImage = useCallback(() => {
    const b = getBlob?.();
    if (!b) return false;
    const href = URL.createObjectURL(b);
    const a = document.createElement('a');
    a.href = href; a.download = filename || 'catalystpit.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 4000);
    return true;
  }, [filename, getBlob]);

  const copy = useCallback((text) => {
    try { navigator.clipboard?.writeText(text); return true; } catch { return false; }
  }, []);

  const go = useCallback((id) => {
    const t = SHARE_TARGETS[id];
    if (!t) return;
    const blob = getBlob?.();
    const file = blob ? new File([blob], filename || 'catalystpit.png', { type: 'image/png' }) : null;
    const env = envCapabilities(file);
    const native = useNativeFor(id, env);
    const text = platformCaptions[id];

    if (native && file) {
      // ⚠️ CALLED FIRST AND WITHOUT AWAITING ANYTHING, so the user activation is still live. The
      // caption is copied afterwards because the clipboard write does not need the gesture.
      navigator.share({ files: [file], title, text })
        .catch(() => { /* an abort is the reader closing the sheet, not a failure */ });
      copy(text);
      setDone({ target: id, steps: shareSteps(id, { native: true, kind }) });
      return;
    }

    // ⚠️ THE WINDOW OPENS BEFORE THE DOWNLOAD, INSIDE THE CLICK. Reversing these two lines is all
    // it takes for a popup blocker to swallow the composer.
    const href = composerUrl(id, { url: urlFor(id, { url, reportUrl }), caption: text });
    if (href) window.open(href, '_blank', 'noopener,noreferrer');
    // ⚠️ THE DOWNLOAD IS ITS OWN FLAG, NOT A CONSEQUENCE OF WHICH URL THE TARGET USES. This read
    // `if (!t.prefersReportUrl)`, which was right while the Facebook LINK post was the only target
    // preferring the report url — and silently wrong the moment X started preferring it too,
    // because X genuinely needs the file: its card is the default, and attaching the graphic is
    // the alternative. Facebook's link post still saves nothing, because there the card IS the
    // post and a file nobody asked for is a misleading instruction.
    if (t.savesImage !== false) saveImage();
    copy(text);
    setDone({ target: id, steps: shareSteps(id, { native: false, kind }) });
  }, [copy, filename, getBlob, kind, platformCaptions, reportUrl, saveImage, title, url]);

  const btn = (id) => {
    const t = SHARE_TARGETS[id];
    return (
      <button key={id} type="button" onClick={() => go(id)} disabled={disabled}
        title={targetHint(id)}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          background: t.color, color: t.fg, border: `1px solid ${t.color}`,
          borderRadius: 7, padding: '10px 14px', cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.55 : 1,
          fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 600,
        }}>
        <Mark id={t.mark || id} color={t.fg} />
        <span>{t.label}</span>
      </button>
    );
  };

  return (
    <div>
      <div style={{ fontSize: 10, letterSpacing: '0.5px', color: subCol, fontWeight: 700, marginBottom: 7 }}>
        SHARE TO
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {SHARE_TARGET_IDS.map(btn)}
      </div>

      {/* ⚠️ WHAT HAPPENED, NEVER WHAT WAS POSTED. Nothing in this component can know whether a post
          was made, so nothing here says one was. */}
      {done && (
        <div style={{
          marginTop: 12, border: `1px solid ${border}`, borderRadius: 7,
          background: dark ? 'rgba(255,255,255,0.05)' : (C?.surface || '#F0F2EE'),
          padding: '10px 12px',
        }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: textCol, marginBottom: 5 }}>
            {SHARE_TARGETS[done.target].label}
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.65, color: subCol }}>
            {done.steps.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </div>
      )}

      <div style={{ marginTop: 10, fontSize: 11.5, color: subCol, lineHeight: 1.6 }}>
        {/* Said before anything is pressed, not discovered after the composer has opened. */}
        X and Facebook open a composer that can carry the caption and the link but not the image, so
        the graphic is saved for you to attach. Instagram and TikTok take the image itself on a
        phone, and on a desktop it is saved for upload.
      </div>
    </div>
  );
}
