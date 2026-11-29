// ═══════════════════════════════════════════════════════════════════════════
//  WHERE INDEPENDENT SOURCES AGREE, AND WHERE THEY DO NOT
// ═══════════════════════════════════════════════════════════════════════════
//
// Four families disclose into the same company through four unrelated legal obligations: a Form 4
// from an officer, a 13F from a manager, a periodic transaction report from a member of Congress,
// and an 8-K from the issuer. They do not coordinate. When several lean the same way that is worth
// pointing out, and when they contradict each other that is worth pointing out more.
//
// ⚠️ THIS COMPUTES NO SCORE AND PREDICTS NOTHING. There is no number here that could be read as a
// rating, because the moment one exists somebody will trade on it and the evidence does not support
// that. The output is a count of families and the direction each one leans, with the underlying
// items attached so a reader can check the arithmetic themselves.
//
// ⚠️ AND ABSENCE IS NEVER A DIRECTION. A family with no filings in the window is reported as a GAP,
// never as neutral and never as negative. "No insider has traded" and "insiders sold" are different
// facts, and collapsing the first into the second is the single easiest way to invent a bear case.
import { FAMILY, DIRECTION } from './model.mjs';

/** The families a reader expects to see addressed, in the order the page presents them. */
export const DISCLOSURE_FAMILIES = Object.freeze([
  FAMILY.CATALYST, FAMILY.INSIDER, FAMILY.INSTITUTION, FAMILY.CONGRESS,
]);

export const FAMILY_LABEL = Object.freeze({
  [FAMILY.CATALYST]: 'SEC filings',
  [FAMILY.INSIDER]: 'Insiders',
  [FAMILY.INSTITUTION]: 'Institutions',
  [FAMILY.CONGRESS]: 'Congress',
  [FAMILY.MARKET]: 'Price & volume',
});

/**
 * Which way one family's evidence leans, from the items themselves.
 *
 * ⚠️ UNKNOWN AND NEUTRAL ARE NOT VOTES. An 8-K announcing an officer change carries
 * direction 'unknown' precisely because its significance is not determinable from the filing, and
 * counting it as agreement with anything would manufacture a signal out of an explicit refusal to
 * guess. Only positive and negative items are counted; a family of nothing but unknowns leans
 * 'unknown', which is an honest answer and not a gap — the filings exist, their direction does not.
 */
export function familyLean(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return { lean: null, positive: 0, negative: 0, total: 0 };
  let positive = 0, negative = 0;
  for (const e of list) {
    if (e?.direction === DIRECTION.POSITIVE) positive++;
    else if (e?.direction === DIRECTION.NEGATIVE) negative++;
  }
  let lean;
  if (positive === 0 && negative === 0) lean = DIRECTION.UNKNOWN;
  else if (positive > 0 && negative === 0) lean = DIRECTION.POSITIVE;
  else if (negative > 0 && positive === 0) lean = DIRECTION.NEGATIVE;
  else lean = DIRECTION.MIXED;
  return { lean, positive, negative, total: list.length };
}

/**
 * Agreement, disagreement and gaps across the disclosure families.
 *
 * @param {object[]} evidence  items from tickerEvidenceRange
 * @returns {{families: object[], agree: object|null, disagree: object|null, gaps: string[]}}
 */
export function crossSourceAgreement(evidence) {
  const list = Array.isArray(evidence) ? evidence : [];
  const byFamily = new Map();
  for (const e of list) {
    if (!e?.family) continue;
    if (!byFamily.has(e.family)) byFamily.set(e.family, []);
    byFamily.get(e.family).push(e);
  }

  const families = DISCLOSURE_FAMILIES.map((f) => {
    const items = byFamily.get(f) || [];
    return { family: f, label: FAMILY_LABEL[f], items, ...familyLean(items) };
  });

  const positive = families.filter((f) => f.lean === DIRECTION.POSITIVE);
  const negative = families.filter((f) => f.lean === DIRECTION.NEGATIVE);
  const mixed = families.filter((f) => f.lean === DIRECTION.MIXED);

  // ⚠️ AGREEMENT NEEDS TWO INDEPENDENT FAMILIES, NOT TWO FILINGS. Eleven Form 4s from one company
  // in one week are one disclosure event seen eleven times; they are not eleven sources agreeing.
  // The unit of independence is the family, because that is what maps to a separate legal
  // obligation on a separate party.
  const agree = positive.length >= 2
    ? { direction: DIRECTION.POSITIVE, families: positive.map((f) => f.label) }
    : negative.length >= 2
      ? { direction: DIRECTION.NEGATIVE, families: negative.map((f) => f.label) }
      : null;

  // Disagreement is cheaper to establish than agreement and is reported whenever it exists: one
  // family buying while another sells is the thing a reader most needs to be told.
  const disagree = (positive.length && negative.length)
    ? { positive: positive.map((f) => f.label), negative: negative.map((f) => f.label) }
    : null;

  // ⚠️ A GAP IS A FAMILY THAT FILED NOTHING, AND IT IS LISTED SO THE READER SEES WHAT IS NOT THERE.
  // A page that silently omits the families with no activity lets "three sources agree" read as
  // "everything agrees", when the truth may be that one source spoke and three were silent.
  const gaps = families.filter((f) => f.total === 0).map((f) => f.label);

  return { families, agree, disagree, mixed: mixed.map((f) => f.label), gaps };
}

/**
 * ⚠️ THE TWO CLOCKS, AND WHICH ONE A ROW IS SORTED AND LABELLED BY.
 *
 * eventTime is when the trade or decision happened; publicTime is when the market could know. For a
 * congressional trade those can be 45 days apart, and for a 13F position the gap is the whole
 * quarter plus the filing lag. Ordering by eventTime would place a disclosure in the past as though
 * the market had it then, which is the error the evidence engine's own comments call out by name.
 *
 * So rows are ordered by publicTime, and any row whose two clocks differ by more than a day says
 * BOTH — "traded 12 Sep, disclosed 28 Oct" — rather than quietly picking one.
 */
export const CLOCK_GAP_MS = 36 * 60 * 60 * 1000;   // a day and a half, so a next-day filing is not noise

export function clockLabel(ev) {
  const pub = ev?.publicTime ? Date.parse(ev.publicTime) : null;
  const evt = ev?.eventTime ? Date.parse(ev.eventTime) : null;
  if (!Number.isFinite(pub)) return { primary: null, secondary: null, showBoth: false };
  if (!Number.isFinite(evt) || Math.abs(pub - evt) < CLOCK_GAP_MS) {
    return { primary: ev.publicTime, secondary: null, showBoth: false };
  }
  return { primary: ev.publicTime, secondary: ev.eventTime, showBoth: true };
}
