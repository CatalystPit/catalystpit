// THE SHAPE OF A PUBLISHED QUOTE, AND WHAT EACH ABSENT FIELD MEANS. No I/O.
//
// ⚠️ EXTRACTED SO THE MISSING-FIELD BEHAVIOUR CAN BE TESTED DIRECTLY. It lived inline in
// api/ticker/route.js, where the only way to exercise it was to call the route, which needs a vendor,
// a database and a cache — so the one thing worth asserting about it, what it does when a field is
// absent, was never asserted at all.
//
// ⚠️ THE HAZARD IS `Number(null) === 0`, AND ZERO IS FINITE. Every absence has to be tested BEFORE
// conversion, because afterwards it is indistinguishable from a real zero — and for a price, a change
// or a percentage, a confident 0 is a claim about the market rather than an admission that we do not
// know. The route's own guards happened to catch it downstream (`lastClose > 0`), which is luck
// standing in for a rule: one of those guards being relaxed turns an unknown close into a $0 price.
//
// ── WHAT THE FIELDS MEAN WHEN THEY ARE null ─────────────────────────────────
//
//   c   never null — a quote with no price is not a quote, and the caller gets null instead
//   pc  we hold no previous close, so no change of any kind can be derived
//   d   the absolute change is unknown, NOT zero
//   dp  the percentage change is unknown, NOT 0%
//
// A reader shown "0.00%" concludes the stock did not move. A reader shown "—" concludes we do not
// know. Those are different statements and only one of them is true when prevClose is missing.

/** Absence-safe numeric read: null for absent, null for non-finite, the number otherwise. */
export const finiteOrNull = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Shape a vendor quote for publication.
 *
 * @param {object|null} q the vendor quote.
 * @returns {{c:number, d:number|null, dp:number|null, h:number|null, l:number|null,
 *            o:number|null, pc:number|null}|null} null when there is no usable price.
 */
export function shapeQuote(q) {
  const c = finiteOrNull(q?.price);
  if (c === null) return null;
  const pc = finiteOrNull(q?.prevClose);
  const stated = finiteOrNull(q?.changePct);
  return {
    c,
    // ⚠️ DERIVED ONLY FROM A KNOWN PREVIOUS CLOSE. Without one the change is unknown, and `c - 0` would
    // report the entire share price as the day's move.
    d: pc === null ? null : +(c - pc).toFixed(4),
    // ⚠️ THE STATED PERCENTAGE WINS, AND A MISSING ONE IS DERIVED — not defaulted. The case that matters
    // is price 101, prevClose 100, changePct absent: this must report +1%, because the two figures we do
    // have determine it, and it must never report 0% simply because the vendor did not say.
    //
    // ⚠️ AND A STATED ZERO IS KEPT. A security that genuinely did not move reports 0, which is a real
    // answer; `stated ?? derived` would be wrong only if 0 were treated as absent, which is exactly the
    // mistake `||` makes and `??` does not.
    dp: stated !== null ? stated
      : (pc !== null && pc > 0 ? +(((c - pc) / pc) * 100).toFixed(4) : null),
    h: finiteOrNull(q?.high),
    l: finiteOrNull(q?.low),
    o: finiteOrNull(q?.open),
    pc,
  };
}
