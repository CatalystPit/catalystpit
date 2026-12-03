/**
 * WHERE THE SITEWIDE TOP PLACEMENT GOES, AND WHY IT IS A MEASUREMENT RATHER THAN A CONSTANT.
 *
 * ── ⚠️ WHERE IT USED TO GO ───────────────────────────────────────────────────────────────────────
 *
 * The first element of `#cp-shell`, which is the first element of the document — ABOVE the shared
 * nav, so above this site's own logo. Every page renders `<TopNav/>` itself inside `{children}`, so
 * the layout could only put a sitewide slot before or after the whole page, and "before" was
 * chosen. An advertisement above the publisher's wordmark is the worst available position for both
 * reasons that matter: it is the one place where inserting it after first paint moves EVERY visible
 * element on the page, and it is the placement a reader is most likely to read as the site itself.
 *
 * ── ⚠️ THERE IS NO SHARED STRUCTURE TO ANCHOR TO. THIS WAS MEASURED, NOT ASSUMED ─────────────────
 *
 * The obvious rule — "insert after the element following .cp-topnav" — was measured on production
 * across sixteen routes and it does not work. On eight of them that sibling is the ENTIRE page in a
 * single wrapper (/consensus 76,431px of a 76,695px document; /ticker/AAPL 11,030px; /scan
 * 12,341px), so inserting after it means the very bottom of the page. On the other eight it is a
 * 31–323px toolbar sitting well above the fold, so inserting after it reproduces the shift. Half
 * the routes would have been wrong in each direction.
 *
 * So the anchor is derived from the rendered page instead, by one rule with one guarantee:
 *
 *     ⚠️ THE SLOT IS INSERTED AFTER THE FIRST BLOCK WHOSE BOTTOM REACHES THE FOLD.
 *
 * That is "below the first meaningful content block" expressed as something a browser can answer on
 * any page: the first block big enough to fill a screen IS the first meaningful block, and the
 * position after it is BELOW THE FOLD BY CONSTRUCTION. An insertion below the fold moves no element
 * that is in the viewport, and CLS counts only elements in the viewport — so the placement cannot
 * contribute a layout shift on any page, at any viewport, whatever the ad's height turns out to be.
 *
 * ── ⚠️ WHAT IT DELIBERATELY DOES NOT DO ──────────────────────────────────────────────────────────
 *
 * It does not reserve a fixed height to stop a filled ad resizing. A responsive unit's height is
 * Google's choice at fill time; reserving the tallest case leaves a gap under most creatives, and
 * reserving a short case clips the tall ones, which is an AdSense policy problem. Reserving it in
 * the SERVER HTML — the textbook answer — would hand every Pro subscriber a permanent empty band
 * in a page they pay to have no advertising in, because that HTML is cached and shared. Position
 * solves what sizing cannot here: below the fold, the growth has nothing visible to push.
 *
 * It also never descends into protected research. `[data-cp-noads]` marks the containers Auto ads
 * is excluded from, and a slot this module placed inside one would defeat that exclusion from the
 * inside. When the only boundary found is inside a marked container, this returns null and the slot
 * stays where the layout put it.
 */

/** A child is a wrapper rather than a block when it carries essentially all of its parent's height. */
export const WRAPPER_SHARE = 0.85;

/** How deep to look for the level that holds the page's blocks. */
export const MAX_DESCENT = 8;

const rect = (el) => (el && typeof el.getBoundingClientRect === 'function'
  ? el.getBoundingClientRect() : { top: 0, bottom: 0, height: 0 });

const visibleChildren = (el) => Array.from((el && el.children) || [])
  .filter((c) => rect(c).height > 0);

/**
 * THE LEVEL THAT HOLDS THE PAGE'S BLOCKS.
 *
 * Every page is `#cp-shell` → a page root → in eight of sixteen routes one more wrapper carrying
 * the whole document. Descending through anything that holds ≥85% of its parent's height walks past
 * those wrappers without needing to know how many of them a given page has, and stops at the first
 * level whose children are genuinely siblings — which is the level whose boundaries are safe to
 * insert between.
 */
export function contentLevel(shell, maxDepth = MAX_DESCENT) {
  if (!shell) return null;
  let level = shell;
  for (let d = 0; d < maxDepth; d += 1) {
    const h = rect(level).height;
    if (!(h > 0)) return level;
    const kids = visibleChildren(level);
    if (!kids.length) return level;
    const wrapper = kids.find((c) => rect(c).height >= h * WRAPPER_SHARE);
    if (!wrapper) return level;
    level = wrapper;
  }
  return level;
}

/**
 * THE INSERTION POINT: `{ parent, before }`, ready for `parent.insertBefore(host, before)`.
 *
 * `before` of null means append, which is the honest answer for a page shorter than one screen —
 * there is nothing below the fold to put it above, and nothing below it to push.
 *
 * Returns null when there is no safe boundary, and the caller then leaves the slot alone rather
 * than guessing. Null is a correct outcome, not a failure.
 */
export function findBelowFoldBoundary({
  shell, viewportH, docH = 0, scrollY = 0, noAdsAttr = 'data-cp-noads',
}) {
  if (!shell || !(viewportH > 0)) return null;
  const level = contentLevel(shell);
  if (!level) return null;
  // ⚠️ REFUSED RATHER THAN RELOCATED. A slot inside a marked container is the defect the marker
  // exists to prevent, and a near-miss position is not worth defeating it for.
  if (typeof level.closest === 'function' && level.closest(`[${noAdsAttr}]`)) return null;

  const kids = visibleChildren(level);
  if (kids.length < 2) return null;              // nothing to insert BETWEEN

  // ⚠️ `after` IS THE NODE, NOT JUST AN INDEX, AND THAT IS NOT REDUNDANCE. `kids` is the
  // height-bearing children, so an index into it does not address `parent.children` — a caller that
  // read `parent.children[afterIndex]` back got a different element and reported a correct
  // placement as a defect. The node is returned so nothing has to re-derive it.
  for (let i = 0; i < kids.length; i += 1) {
    const r = rect(kids[i]);
    if (r.bottom + scrollY < viewportH) continue;  // still inside the first screen
    return { parent: level, after: kids[i], before: kids[i + 1] || null, afterIndex: i, blocks: kids.length };
  }
  // ⚠️ NO BLOCK REACHES THE FOLD. Appending after the last one is right only when the DOCUMENT
  // also fits the screen — then there is nothing below the fold anywhere and nothing to push.
  // Measured on /leaderboard: three blocks ending at y=756 in an 844px viewport inside a document
  // taller than both, because the rest of its height is outside this level. Appending there put the
  // slot 88px above the fold, which is the one outcome this function exists to make impossible.
  if (docH && docH > viewportH) return null;
  return {
    parent: level, after: kids[kids.length - 1], before: null,
    afterIndex: kids.length - 1, blocks: kids.length,
  };
}

/**
 * The host element the slot is portaled into.
 *
 * ⚠️ IT DECLARES HOW TO BEHAVE IN A GRID OR A FLEX ROW, because it is inserted into a container
 * this module did not write. Several of these levels are grids (`.cp-body-grid`, the markets and
 * breadth grids), and a plain div dropped into one becomes a cell beside the content rather than a
 * band under it. Spanning every column and basing at 100% makes it a full-width break in all three
 * layout modes it can land in.
 */
export function createAdHost(doc, id = 'cp-ad-top') {
  const host = doc.createElement('div');
  host.id = id;
  host.setAttribute('data-cp-ad-host', '');
  host.style.gridColumn = '1 / -1';
  host.style.flexBasis = '100%';
  host.style.width = '100%';
  return host;
}
