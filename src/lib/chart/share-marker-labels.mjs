// ── WHAT THE ARROWS MEAN, WRITTEN ON THE EXPORTED IMAGE ────────────────────
//
// On the live chart an insider marker is an arrow: direction by side and shape, family by colour,
// size by the canonical attention tag, and everything else on hover. That is deliberate and
// evidence-markers.mjs argues for it at length — "a chart that annotates every dot is a chart
// nobody can read a price on", and the only markers that carry words are promoted insider BUYS
// with a canonical value.
//
// ⚠️ A SHARED IMAGE HAS NO HOVER. Posted to X or Instagram, those arrows are unexplained
// decoration: nobody can tell an insider purchase from an insider sale, or from a congressional
// disclosure, without clicking something that is not there. So the export gets a labelling pass of
// its own.
//
// ⚠️ AND IT IS A PASS OVER THE EXPORT, NOT A CHANGE TO THE CHART. The live marker policy is
// untouched — same shapes, same colours, same sizes, same hover, same promoted labels. These
// labels exist only in the image the share card draws, which is what the brief asks for and also
// the only way to add words without making the interactive chart worse for the people using it.
//
// ── TWO MECHANISMS, BECAUSE ONE CANNOT COVER IT ────────────────────────────
//
// A five-year AAPL chart carries 103 visible evidence markers. Labelling all of them produces an
// unreadable mess, and labelling none leaves the arrows unexplained — so:
//
//   1. A LEGEND naming every marker kind actually present in the capture. This is what makes an
//      arrow legible when there are a hundred of them, and it is why the acceptance criterion —
//      "a person viewing only the image can understand what the arrows represent" — is met even
//      where no individual arrow could be labelled.
//   2. INLINE LABELS on a handful of markers, chosen by the engine's own significance and then by
//      recency, with a collision rule. "Insider Buy $3.2M" beside the arrow it belongs to.
//
// ⚠️ NO FIGURE IS COMPUTED HERE. A value is printed only when the engine already produced one for
// that single record (`facts.totalValueLabel`). Two records on one bar do not get their values
// added together — that would be this file inventing a total — they get a count instead.
//
// Pure: no DOM or chart library.
import { markerLabelFor } from './evidence-markers.mjs';

/** How many inline labels an exported chart may carry before it stops being a price chart. */
export const MAX_SHARE_LABELS = 6;

/**
 * How far apart two inline labels must sit, in exported-image pixels.
 *
 * ⚠️ MEASURED IN PIXELS, NOT IN BARS, and that is the difference from the live chart's rule. The
 * live rule (MIN_LABEL_GAP_BARS) works because the chart knows its own bar spacing; here the chart
 * has already been captured and scaled into a frame, so the only thing that decides whether two
 * labels collide is how far apart they landed on the image.
 */
export const MIN_LABEL_GAP_PX = 104;

/** A chip's drawn height, so two labels on the same column are separated by more than they occupy. */
export const LABEL_HEIGHT_PX = 36;

/** Families that get a share label at all. Others keep their marker and their legend entry. */
const LABELLED_FAMILIES = new Set(['insider']);

/** The legend wording per marker kind. The family word first, so the colour key reads as a key. */
export const LEGEND_TEXT = Object.freeze({
  insiderBuy: 'Insider buy',
  insiderSell: 'Insider sell',
  insiderMixed: 'Insider activity',
  catalyst: 'SEC 8-K event',
  congress: 'Congress trade',
  institution: 'Institutional 13F',
  market: 'Market event',
});

/** Which legend key a group belongs to. */
export function legendKeyFor(family, direction) {
  if (family !== 'insider') return LEGEND_TEXT[family] ? family : 'market';
  if (direction === 'negative') return 'insiderSell';
  if (direction === 'mixed') return 'insiderMixed';
  return 'insiderBuy';
}

/**
 * The words for one marker, or null when this family does not take one.
 *
 * ⚠️ DIRECTION COMES FROM THE GROUP, AND A MIXED BAR SAYS SO. A bar carrying one purchase and one
 * sale is not "Insider Buy"; it is insider activity, and calling it either way would be the chart
 * asserting a direction the evidence does not have. evidence-markers.mjs already collapses such a
 * group to direction 'mixed' for exactly this reason.
 *
 * ⚠️ A VALUE IS PRINTED ONLY WHEN THE ENGINE PRODUCED ONE FOR A SINGLE RECORD. totalValueLabel is
 * canonical — the same string the evidence timeline shows. Adding two records' values together to
 * label a shared bar would be a figure this file made up, so several records get a count instead.
 */
export function shareMarkerLabel(group) {
  const family = group?.family;
  if (!LABELLED_FAMILIES.has(family)) return null;
  const items = Array.isArray(group?.items) ? group.items : [];
  if (group.direction === 'mixed') return 'INSIDER ACTIVITY' + (items.length > 1 ? ` (${items.length} EVENTS)` : '');
  if (!items.length) return null;
  // The chart and image now read the same canonical facts, including the
  // distinction between reporting persons, entries, events and planned sales.
  return markerLabelFor(items.map(item => ({
    family: 'insider', direction: group.direction, ...item,
  }))) || null;
}

/**
 * Choose which markers get inline labels, and where the text sits.
 *
 * @param {object[]} candidates  { x, y, position, family, direction, items, prominent, epoch }
 * @param {object} o  { maxLabels, minGapPx, bounds: {x, y, w, h} }
 *
 * ⚠️ SIGNIFICANCE FIRST, THEN RECENCY — the order the brief asks for, and both numbers are already
 * decided elsewhere. `prominent` is the canonical attention tag the chart already uses to size the
 * marker; recency is the bar's own time. Nothing is ranked by a rule invented here.
 *
 * ⚠️ THE COLLISION PASS RUNS LEFT TO RIGHT OVER THE CHOSEN SET, not over everything, so a cluster
 * of minor markers cannot push out a promoted one by sheer density.
 */
export function planShareLabels(candidates, {
  maxLabels = MAX_SHARE_LABELS, minGapPx = MIN_LABEL_GAP_PX, bounds = null,
  widthOf = null, labelHeight = LABEL_HEIGHT_PX,
} = {}) {
  const usable = (Array.isArray(candidates) ? candidates : []).filter((c) => (
    c && Number.isFinite(c.x) && Number.isFinite(c.y) && shareMarkerLabel(c)
  ));
  const inside = bounds
    ? usable.filter((c) => c.x >= bounds.x && c.x <= bounds.x + bounds.w
      && c.y >= bounds.y - 40 && c.y <= bounds.y + bounds.h + 40)
    : usable;

  const ranked = [...inside].sort((a, b) => (
    (b.prominent === true) - (a.prominent === true)
    || (Number(b.epoch) || 0) - (Number(a.epoch) || 0)
    || a.x - b.x
  ));

  // ⚠️ THE REAL WIDTH OF THE WORDS, WHEN THE CALLER CAN MEASURE IT. A fixed gap is a guess about
  // how wide a chip is, and the guess was wrong: 104px, against an "Insider Buy $1.9M" chip that
  // renders about 155px wide. Two labels 125px apart therefore passed the rule and then overlapped
  // on production. With a measurer the test becomes what it should always have been — do these two
  // rectangles intersect — and the fallback keeps working where nothing can measure text.
  const halfWidth = (c) => (widthOf ? Math.max(24, widthOf(shareMarkerLabel(c)) / 2) : minGapPx / 2);

  const chosen = [];
  for (const c of ranked) {
    if (chosen.length >= maxLabels) break;
    // ⚠️ CHECKED AGAINST EVERY LABEL ALREADY CHOSEN, not against the previous one. A left-to-right
    // "last printed" rule is correct when the input is in time order; this input is in
    // SIGNIFICANCE order, so the neighbour a label collides with may not be its predecessor.
    const overlaps = chosen.some((k) => (
      Math.abs(k.x - c.x) < halfWidth(k) + halfWidth(c) + 12
      && Math.abs(k.y - c.y) < labelHeight + 6
    ));
    if (overlaps) continue;
    chosen.push(c);
  }
  return chosen
    .map((c) => ({ ...c, text: shareMarkerLabel(c), below: c.position === 'belowBar' }))
    .sort((a, b) => a.x - b.x);
}

/**
 * The legend for a capture: one entry per marker kind actually present, in a stable order.
 *
 * ⚠️ ONLY WHAT IS ON THE IMAGE. A legend naming a family the reader cannot see is noise, and worse,
 * it implies the chart is showing something it is not.
 */
export function shareLegend(groups) {
  const order = ['insiderBuy', 'insiderSell', 'insiderMixed', 'catalyst', 'congress', 'institution', 'market'];
  const seen = new Map();
  for (const g of (Array.isArray(groups) ? groups : [])) {
    if (!g || !Number.isFinite(g.x)) continue;         // off-screen markers are not on the image
    const key = legendKeyFor(g.family, g.direction);
    if (!seen.has(key)) seen.set(key, { key, text: LEGEND_TEXT[key], color: g.color, count: 0 });
    seen.get(key).count += Array.isArray(g.items) ? g.items.length : 1;
  }
  return order.filter((k) => seen.has(k)).map((k) => seen.get(k));
}
