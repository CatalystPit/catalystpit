'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { ADSENSE_CLIENT, adSlotId, adsAllowedOnPath } from '../../lib/adsense.mjs';
import {
  getAdsEligible, getAdsEligibleServerSnapshot, subscribeAdsEligible,
} from '../../lib/ads-eligibility.mjs';
import { createAdHost, findBelowFoldBoundary } from '../../lib/ad-anchor.mjs';

/**
 * ONE AD PLACEMENT. The only component in the product that renders advertising markup.
 *
 * ── ⚠️ IT RENDERS NOTHING UNLESS BOTH FACTS ARE TRUE ─────────────────────────────────────────────
 *
 *   1. The visitor is eligible — resolved once by <AdSenseLoader/> and published to the shared
 *      store. `null` (not yet known) and `false` both render nothing. See ads-eligibility.mjs.
 *   2. This placement has a real ad unit id from the AdSense dashboard.
 *
 * Returning `null` rather than an empty container is the point. An `ins` with no entitlement is an
 * advertisement served to a paying member the instant the loader arrives; an `ins` with a fabricated
 * slot id is a unit that can never fill, which both looks exactly like the fill problem we are
 * trying to diagnose and is a policy smell in its own right.
 *
 * ── ⚠️ NO RESERVED SPACE WHEN THERE IS NO AD ─────────────────────────────────────────────────────
 *
 * A placeholder box sized for an ad is the standard way to avoid layout shift, and it is wrong here:
 * a Pro subscriber would get a permanent empty gap in the page as the visible residue of advertising
 * they pay to not have. Nothing renders, so nothing shifts for them. For eligible visitors the slot
 * appears once, early, and `min-height` keeps the reflow to a single step.
 *
 * ── ⚠️ ONE PUSH PER ELEMENT, EVER ────────────────────────────────────────────────────────────────
 *
 * `adsbygoogle.push({})` claims the next unfilled `ins` on the page. Pushing twice for one element
 * is the documented cause of "All ins elements in the DOM with class=adsbygoogle already have ads in
 * them", and in React a remount or a Strict Mode double-effect gets you there without trying. The
 * guard is per-element, on the node itself, so it survives re-render but not a genuinely new slot.
 */
export default function AdSlot({
  placement,
  minHeight = 90,
  label = true,
  style,
  className,
  /**
   * ⚠️ RELOCATE THIS SLOT BELOW THE FIRST BLOCK THAT FILLS A SCREEN. Only the sitewide `top`
   * placement uses it, and only because the layout cannot put a slot after the page's own nav:
   * every page renders <TopNav/> inside {children}, so a sitewide slot is either before the whole
   * page or after it, and "before" put an advertisement above this site's wordmark. The rule and
   * the reason it is derived from the rendered page rather than from a selector are in
   * lib/ad-anchor.mjs.
   */
  belowFold = false,
}) {
  const eligible = useSyncExternalStore(
    subscribeAdsEligible, getAdsEligible, getAdsEligibleServerSnapshot,
  );
  const insRef = useRef(null);
  const pushed = useRef(false);
  const slot = adSlotId(placement);
  const pathname = usePathname();
  const hostRef = useRef(null);
  // undefined = the position has not been decided yet, null = decided, no safe boundary (render in
  // place), an element = portal into it. The three states are kept apart so the slot never renders
  // an `ins` at a position it is about to move away from.
  const [host, setHost] = useState(undefined);
  /**
   * ⚠️ AN UNFILLED UNIT IS A LABELLED EMPTY BOX, AND THIS WAS SHIPPING ONE.
   *
   * Measured on production at ab9918aa, /consensus on a Pixel 7 at 4× CPU throttle: the top
   * placement's ins reports data-adsbygoogle-status "done" at a height of ZERO — AdSense processed
   * it and returned no ad — while this container still reserved its 90px min-height, drew the 18px
   * "Advertisement" label and added 36px of margin. 148px of empty space under a label promising an
   * advertisement. And because the container appears only once eligibility resolves, inserting it
   * shifted the whole page down: the single layout shift on that page, 0.1206, at 2,636 ms.
   *
   * Collapsing an unfilled unit is Google's own documented handling for exactly this case. It is
   * also the same argument the comment above makes about not reserving space when there is no ad —
   * a gap a reader cannot distinguish from a broken page is worse than no gap at all.
   *
   * filled: null = AdSense has not decided, true = an ad is there, false = none is coming.
   */
  const [filled, setFilled] = useState(null);
  const show = eligible === true && !!slot && filled !== false && adsAllowedOnPath(pathname);

  /**
   * ⚠️ ONE HOST ELEMENT, MOVED RATHER THAN RECREATED.
   *
   * The layout does not remount on an App Router navigation, which is why the same `ins` survives
   * from page to page today and is pushed exactly once per session. Recreating the host per route
   * would create a new `ins` per route and push again — a different impression pattern than the one
   * the account is currently earning on, and not a change this was asked to make. So the host is
   * created once and RELOCATED, which moves the live `ins` with it and pushes nothing.
   *
   * ⚠️ AND IT WAITS FOR `load`. The fold is only meaningful once the page has laid out; measuring
   * it against a half-rendered document would anchor the slot against a height that is about to
   * change. The `ins` is not rendered until the position is decided, so the push happens after the
   * placement, never before it.
   */
  useEffect(() => {
    if (!belowFold) return undefined;
    if (!show) {
      const h = hostRef.current;
      if (h && h.parentNode) h.parentNode.removeChild(h);
      return undefined;
    }
    let cancelled = false;
    const place = () => {
      if (cancelled) return;
      const spot = findBelowFoldBoundary({
        shell: document.getElementById('cp-shell'),
        viewportH: window.innerHeight,
        docH: document.documentElement.scrollHeight,
        scrollY: window.scrollY,
      });
      // ⚠️ null IS AN ANSWER. No safe boundary — a one-block page, or the only boundary is inside
      // protected research — means the slot stays where the layout put it rather than being forced
      // somewhere this module cannot justify.
      if (!spot) { setHost(null); return; }
      if (!hostRef.current) hostRef.current = createAdHost(document);
      spot.parent.insertBefore(hostRef.current, spot.before);
      setHost(hostRef.current);
    };
    if (document.readyState === 'complete') place();
    else window.addEventListener('load', place, { once: true });
    return () => { cancelled = true; window.removeEventListener('load', place); };
  }, [belowFold, show, pathname]);

  // The host outlives a route change but not the component.
  useEffect(() => () => {
    const h = hostRef.current;
    if (h && h.parentNode) h.parentNode.removeChild(h);
  }, []);

  useEffect(() => {
    if (!show || pushed.current || !insRef.current) return;
    // Already carries an ad (a remount over a live slot) — pushing again is the duplicate-ad error.
    if (insRef.current.getAttribute('data-adsbygoogle-status')) { pushed.current = true; return; }
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
      pushed.current = true;
    } catch {
      // ⚠️ SWALLOWED ON PURPOSE. A blocked or failed loader must not take a research page down with
      // it. Advertising is secondary to the product and never gets to throw inside it.
    }
  // The below-fold portal mounts only after the anchor is decided. Re-run on that state change
  // so the newly mounted ins actually gets its single push.
  }, [show, slot, host]);

  // ⚠️ WATCHES THE ATTRIBUTE AdSense WRITES, NOT A TIMER. data-ad-status becomes 'filled' or
  // 'unfilled' once the script has decided; before that there is nothing to read and nothing to
  // collapse, and a timeout would guess. The observer disconnects on the first real answer.
  useEffect(() => {
    const el = insRef.current;
    if (!el || filled !== null) return undefined;
    const read = () => {
      const st = el.getAttribute('data-ad-status');
      if (st === 'unfilled') { setFilled(false); return true; }
      if (st === 'filled') { setFilled(true); return true; }
      return false;
    };
    if (read()) return undefined;
    const obs = new MutationObserver(() => { if (read()) obs.disconnect(); });
    obs.observe(el, { attributes: true, attributeFilter: ['data-ad-status'] });
    return () => obs.disconnect();
  // The first effect can execute before the portal has mounted its ins. Observe the actual
  // element after anchor resolution as well; do not guess fill state or add timers.
  }, [filled, slot, show, host]);

  if (!show) return null;
  // ⚠️ NOTHING AT ALL WHILE THE POSITION IS UNDECIDED. Rendering the unit here and relocating it a
  // moment later would push it into the flow at the top of the document first — the exact insertion
  // this placement exists to avoid — and would do it in the frame a reader is most likely to see.
  if (belowFold && host === undefined) return null;

  const unit = (
    <div
      className={className}
      style={{
        // Centred, never wider than its column, and out of the way of everything else. The slot is
        // placed BETWEEN content blocks by its caller — it is never positioned over a chart, a
        // table, the navigation or any control, because it is in normal document flow and has no
        // position, z-index or overlay of any kind.
        display: 'block', width: '100%', maxWidth: '100%', overflow: 'hidden',
        margin: '18px auto', textAlign: 'center', minHeight,
        ...style,
      }}
    >
      {label && (
        /* ⚠️ LABELLED, BECAUSE AN UNLABELLED AD BESIDE REAL RESEARCH IS THE DECEPTIVE CASE. Google
           requires advertising to be distinguishable from content, and on a site whose entire value
           is "this number came from a filing" the labelling is ours to want, not just theirs. */
        <div style={{
          font: '400 10px/1.4 system-ui, -apple-system, sans-serif',
          letterSpacing: '.08em', textTransform: 'uppercase',
          color: 'rgba(125,125,135,.75)', marginBottom: 4, userSelect: 'none',
        }}>
          Advertisement
        </div>
      )}
      <ins
        ref={insRef}
        className="adsbygoogle"
        style={{ display: 'block', width: '100%' }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );

  return belowFold && host ? createPortal(unit, host) : unit;
}
