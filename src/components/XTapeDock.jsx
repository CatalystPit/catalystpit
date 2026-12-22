'use client';

// XTapeDock — the "Tape (via X)" as a global, collapsible dock rendered ONCE in the root layout,
// so it's available on every page and (because the layout doesn't remount on client navigation)
// the X embed mounts a single time and stays alive as the user clicks around — live news that
// persists, and one embed load per session instead of one per page (kind to X's rate limit).
//
// Desktop (>860px): a slim "⚡ TAPE" tab pinned to the right edge; click slides a ~340px panel in/out
//   (transform, so it floats OVER content and never reflows the page). Open/closed persists in
//   localStorage. Once opened, XTape stays MOUNTED (slid off-screen when collapsed) so it keeps
//   updating live.
// Mobile (≤860px): the navigation menu opens a modal sheet; XTape mounts lazily on first
//   open (don't auto-load the embed for mobile visitors who never open it).

import { useEffect, useState, useRef } from 'react';
import { usePathname } from 'next/navigation';
import XTape from './XTape';
import { C } from '../lib/cp-shared';
import { DOCK_MOBILE_Q, DOCK_PANEL_W, TAPE_PREF_KEY, OPEN_MOBILE_TAPE_EVENT, setShellVar } from '../lib/dock-shell.mjs';

// ⚠️ IMPORTED, NOT DECLARED. The root layout resolves this dock's reserved width before first paint
// so the shell's margin is painted rather than animated into place (lib/dock-shell.mjs explains the
// 0.69 CLS that came from animating it). A local copy of the width, the breakpoint or the
// preference key would let the script and this component disagree, and a disagreement here is the
// shift coming back with an extra place to look for it.
const MOBILE_Q = DOCK_MOBILE_Q;
const PREF_KEY = TAPE_PREF_KEY;
const PANEL_W = DOCK_PANEL_W;   // match the Pit chat dock width on every page

export default function XTapeDock() {
  const pathname = usePathname();
  const onTerminal = !!pathname && pathname.startsWith('/terminal');   // Terminal shows Tape as a panel instead
  const panelW = PANEL_W;
  const [ready, setReady] = useState(false);   // client-mounted (dock is client-only chrome)
  const [mobile, setMobile] = useState(false);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false); // has XTape ever been mounted this session
  const [vh, setVh] = useState(700);
  const dialogRef = useRef(null);

  useEffect(() => {
    setReady(true);
    const mq = window.matchMedia(MOBILE_Q);
    const applyMq = () => {
      setMobile(mq.matches);
      let saved = null;
      try { saved = localStorage.getItem(PREF_KEY); } catch { /* private mode */ }
      // A desktop preference must never open a modal on a phone or overwrite that preference.
      const isOpen = !mq.matches && (saved == null || saved === '1');
      setOpen(isOpen);
      if (isOpen) setMounted(true);
    };
    applyMq();
    mq.addEventListener('change', applyMq);
    const openFromMenu = () => { if (mq.matches) { setOpen(true); setMounted(true); } };
    window.addEventListener(OPEN_MOBILE_TAPE_EVENT, openFromMenu);

    const setH = () => setVh(Math.max(360, window.innerHeight - 120));
    setH();
    window.addEventListener('resize', setH);
    return () => { mq.removeEventListener('change', applyMq); window.removeEventListener('resize', setH); window.removeEventListener(OPEN_MOBILE_TAPE_EVENT, openFromMenu); };
  }, []);

  // Drive the app-shell push: reserve the panel's width on desktop when open, 0 otherwise
  // (mobile uses an overlay sheet, so it never pushes content).
  //
  // ⚠️ NOT UNTIL `ready`, AND THAT GUARD IS THE WHOLE POINT. `open` and `mobile` both start at
  // their pessimistic defaults and are corrected by the mount effect above, so without this the
  // first run writes '0px' — overwriting the value the pre-paint script computed correctly — and
  // the real value lands a render later. Measured on production at 0b187dfb, desktop /consensus:
  // margin-right went 330px → 279.532px → 330px, two layout-shift entries of 0.2298 each, because
  // by then the transition was armed and animated the round trip. Holding the write until the
  // restored preference is known means the first write agrees with what is already painted.
  useEffect(() => {
    if (!ready) return;
    const w = (!mobile && open && !onTerminal) ? `${panelW}px` : '0px';
    setShellVar('--cp-tape', w);
  }, [ready, open, mobile, panelW, onTerminal]);

  const toggle = (next) => {
    const v = typeof next === 'boolean' ? next : !open;
    setOpen(v);
    if (v) setMounted(true);
    if (!mobile) { try { localStorage.setItem(PREF_KEY, v ? '1' : '0'); } catch { /* ignore */ } }
  };

  useEffect(() => {
    if (!ready || !mobile || !open || onTerminal) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = oldOverflow;
      document.querySelector('.cp-nav-burger')?.focus();
    };
  }, [ready, mobile, open, onTerminal]);

  if (!ready || onTerminal) return null;

  // The reader opens the Tape deliberately from navigation; nothing floats over page content.
  if (mobile) {
    return open ? (
      <dialog ref={dialogRef} className="cp-mobile-tape" aria-label="Tape via X"
        onCancel={(e) => { e.preventDefault(); toggle(false); }}
        style={{ position: 'fixed', inset: 0, width: '100%', maxWidth: '420px',
          height: '100dvh', maxHeight: '100dvh', margin: 0, padding: 'env(safe-area-inset-top, 0px) 0 env(safe-area-inset-bottom, 0px)',
          border: 0, background: C.bg, color: C.ink, overflowY: 'auto' }}
        onClick={(e) => { if (e.target === e.currentTarget) toggle(false); }}>
        <style>{'.cp-mobile-tape::backdrop{background:rgba(0,0,0,0.45)}'}</style>
        <div><XTape height={vh} onClose={() => toggle(false)} /></div>
      </dialog>
    ) : null;
  }

  // ── DESKTOP: slim edge tab + sliding panel (kept mounted once opened) ──
  return (
    <>
      <button onClick={() => toggle()} aria-label={open ? 'Collapse the Tape' : 'Open the Tape'}
        style={{ position: 'fixed', top: '50%', left: open ? panelW : 0, transform: 'translateY(-50%)',
          zIndex: 61, transition: 'left 0.25s ease', display: 'flex', flexDirection: 'column',
          alignItems: 'center', gap: 6, padding: '12px 7px', cursor: 'pointer',
          background: C.green, color: '#fff', border: 'none', borderRadius: '0 8px 8px 0',
          boxShadow: '2px 0 10px rgba(0,0,0,0.12)' }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.66l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
        <span style={{ writingMode: 'vertical-rl', fontSize: 10,
          fontWeight: 700, letterSpacing: 1.5, fontFamily: "'DM Sans',sans-serif" }}>
          TAPE
        </span>
      </button>

      {mounted && (
        <div style={{ position: 'fixed', top: 0, left: 0, bottom: 0, width: panelW, zIndex: 60,
          transform: open ? 'translateX(0)' : 'translateX(-100%)', transition: 'transform 0.25s ease',
          background: C.bg, borderRight: `1px solid ${C.border}`, overflowY: 'auto',
          boxShadow: open ? '8px 0 24px rgba(0,0,0,0.12)' : 'none' }}>
          <XTape height={vh} onClose={() => toggle(false)} />
        </div>
      )}
    </>
  );
}
