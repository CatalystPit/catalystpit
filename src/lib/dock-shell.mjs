/**
 * THE APP SHELL'S MARGIN, RESOLVED BEFORE FIRST PAINT.
 *
 * ── ⚠️ WHAT THIS FIXES, AND IT IS NOT ADVERTISING ────────────────────────────────────────────────
 *
 * Measured on production at b7154f08, a fresh desktop profile at 1440x900:
 *
 *     /                    CLS 0.8032
 *     /consensus           CLS 0.7457
 *     /ticker/AAPL         CLS 0.9218
 *
 * and in every one of them the shifting element was `div#cp-shell` itself, in four to twelve
 * consecutive entries over about 250 ms with a decaying value — the signature of an EASING CURVE,
 * not of content arriving. The homepage's five entries alone were 0.3167 + 0.1808 + 0.1656 +
 * 0.0306 + 0.0097 = 0.6934 of its 0.8032.
 *
 * The cause: both the Tape dock and the Pit dock DEFAULT TO OPEN ON DESKTOP (XTapeDock and PitDock
 * both resolve `saved == null ? !mq.matches : saved === '1'`). Each reserves 330px by setting a CSS
 * variable from a mount effect, and the shell's margin carried `transition: margin 0.25s ease`. So
 * on a first desktop visit the shell animated from full width to 660px narrower — 46% of a 1440px
 * viewport — one frame at a time, after first paint, with every frame counted as a layout shift.
 *
 * ⚠️ AND IT WAS NOT THE ADVERTISEMENT. Measured with the entire ad stack blocked at the network
 * layer, which is exactly a Pro subscriber's layout since runAdsGate creates no script for them:
 * the same pages score 0.9522, 0.6958 and 0.8738. The shift is ours, it is present with no ad code
 * running at all, and `scripts/measure-ad-shift.mjs --block-ads` reproduces that.
 *
 * ── HOW IT IS FIXED ──────────────────────────────────────────────────────────────────────────────
 *
 * The margin is not ANIMATED into place; it is CORRECT at first paint. Every input the docks use to
 * decide it is readable from a synchronous script in <head> — a media query, a localStorage
 * preference and the pathname — exactly as the theme no-flash script already reads the theme. The
 * dock effects then set the same values a few hundred milliseconds later, which is a no-op, so
 * nothing moves.
 *
 * The transition still exists, because a dock the reader TOGGLES should glide. It is armed two
 * frames after the script runs, so it covers every later change and none of the initial one.
 *
 * ── ⚠️ ONE SOURCE OF TRUTH, BECAUSE TWO COPIES OF THIS RULE IS THE WHOLE RISK ────────────────────
 *
 * A pre-paint script that disagrees with the component is worse than no script: the component would
 * then correct it after paint and re-introduce exactly the shift this removes, only harder to find.
 * So the width, the breakpoint and the three preference keys live here, the script is BUILT from
 * them, and XTapeDock, PitDock and WatchlistDock import them rather than declaring their own.
 */

/** Panel width reserved by the Tape (left) and Pit (right) docks on desktop. */
export const DOCK_PANEL_W = 330;

/** Below this width the docks are overlay sheets and reserve nothing. */
export const DOCK_MOBILE_Q = '(max-width: 860px)';

export const TAPE_PREF_KEY = 'cp_tape_open';
export const PIT_PREF_KEY = 'cp_pit_open';
export const WATCH_PREF_KEY = 'cp_watch_open';

/** The Terminal renders both docks as workspace panels, so neither pushes the shell there. */
export const DOCK_TERMINAL_PREFIX = '/terminal';

/**
 * Set on <html> once the initial margin has been painted. The transition is scoped to it, so the
 * first application cannot animate and every later one can.
 */
export const SHELL_ARMED_ATTR = 'data-cp-docks-armed';

/**
 * Set by the first dock that applies its width, which proves the components are running.
 *
 * ⚠️ THIS EXISTS BECAUSE THE PRE-PAINT SCRIPT RESERVES SPACE FOR SOMETHING IT CANNOT SEE. It runs
 * from the document head; the panels it reserves 330px for are React components that mount later.
 * Measured while a local build's client bundle was 404ing: the script reserved 660px on a desktop
 * page whose docks never mounted, so the content sat in a narrow middle column with empty gutters
 * on both sides — a page already broken, made worse and harder to diagnose. If the docks do not
 * arrive, the reservation is released.
 */
export const SHELL_MOUNTED_ATTR = 'data-cp-docks-mounted';

/** How long to wait for a dock before concluding the reservation was for nothing. */
export const DOCK_MOUNT_GRACE_MS = 6000;

/**
 * Apply one dock's reserved width, and record that the docks are running.
 *
 * Shared so the attribute cannot be set by one dock and forgotten by another, and so there is one
 * place that writes these variables rather than three.
 */
export function setShellVar(name, value) {
  if (typeof document === 'undefined') return;
  const d = document.documentElement;
  d.style.setProperty(name, value);
  d.setAttribute(SHELL_MOUNTED_ATTR, '1');
}

/**
 * Is a dock reserving width right now? The single rule both the pre-paint script and the components
 * answer, written once.
 *
 * ⚠️ `saved == null` MEANS "NEVER CHOSEN", AND IT DEFAULTS TO OPEN ON DESKTOP. That default is the
 * product's, not this module's — it is reproduced here rather than decided here, and changing it
 * means changing the components too or the two will disagree and the shift comes back.
 */
export function dockReservesWidth({ mobile, onTerminal, saved }) {
  if (mobile || onTerminal) return false;
  if (saved == null) return true;      // never chosen → open on desktop
  return saved === '1';
}

/**
 * ⚠️ THE ONLY PLACE --cp-watch IS DELIBERATELY NOT RESOLVED PRE-PAINT.
 *
 * The Watchlist dock also defaults open on desktop, but only for a SIGNED-IN visitor, and that is
 * not knowable from a synchronous script without reading a session cookie. It costs nothing in
 * practice: the shell's right margin is `max(--cp-pit, --cp-watch)` and both docks reserve the same
 * 330px, so a late --cp-watch cannot change the maximum while the Pit dock is open — which is its
 * own default. The residual case is a reader who has closed the Pit dock but not the Watchlist, and
 * for them the margin animates once, which is what the transition is for.
 */
export const WATCH_IS_RESOLVED_AFTER_PAINT = true;

/**
 * The pre-paint script, built from the constants above.
 *
 * ⚠️ IT MUST NOT THROW, EVER. It runs before the document body exists and a throw there is a blank
 * page. Every read is inside a try, localStorage included — it throws outright in some private
 * modes — and a failure simply leaves the variables unset, which the CSS reads as 0px: a full-width
 * shell, which is also what a visitor with no JavaScript gets.
 */
export function shellPrePaintScript() {
  return '(function(){try{'
    + 'var d=document.documentElement;'
    + `var m=window.matchMedia('${DOCK_MOBILE_Q}').matches;`
    + `var t=location.pathname.lastIndexOf('${DOCK_TERMINAL_PREFIX}',0)===0;`
    + 'var g=function(k){try{return localStorage.getItem(k);}catch(e){return null;}};'
    + 'var o=function(k){var s=g(k);if(m||t)return false;if(s==null)return true;return s==="1";};'
    + `var w='${DOCK_PANEL_W}px';`
    + `d.style.setProperty('--cp-tape',o('${TAPE_PREF_KEY}')?w:'0px');`
    + `d.style.setProperty('--cp-pit',o('${PIT_PREF_KEY}')?w:'0px');`
    + 'requestAnimationFrame(function(){requestAnimationFrame(function(){'
    + `d.setAttribute('${SHELL_ARMED_ATTR}','1');});});`
    // ⚠️ RELEASE WHAT NOTHING CLAIMED. If no dock has applied its own width within the grace
    // period, the panels are not coming and the margin is reserving space for nothing. Clearing it
    // then costs one late shift on a page whose JavaScript has already failed, which is strictly
    // better than a permanently narrowed column with empty gutters.
    + `setTimeout(function(){if(!d.hasAttribute('${SHELL_MOUNTED_ATTR}')){`
    + "d.style.setProperty('--cp-tape','0px');d.style.setProperty('--cp-pit','0px');}},"
    + `${DOCK_MOUNT_GRACE_MS});`
    + '}catch(e){}})();';
}

