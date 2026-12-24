// What may still be said about a security with no bar on the latest completed session?
//
// ⚠️ "NO CURRENT BAR" IS SEVERAL DIFFERENT FACTS WEARING ONE SYMPTOM, and PR #12 treated them as one:
// a missing bar cleared volume, avg_vol and rel_vol together. That is right for a delisted shell and
// wrong for a vendor hiccup — avg_vol is a THIRTY-SESSION average, and it does not become false
// because one session is absent. Clearing it also removes the security from `avg_vol >= 100000`,
// which is the liquidity filter every ranking surface is built on.
//
// Measured on 2026-12-19 across the 421 securities with licensed history but no bar on the latest
// completed session, classified by DATED, SECURITY-SPECIFIC evidence (see audit-stale-candles.mjs):
//
//   inactive           263   61 liquid   long gap, no filings, no removal filing either
//   delisted            88   61 liquid   Form 25, or 2.01 corroborated by 3.01/5.01, bars stopped
//   suspended           39   19 liquid   still filing, absent beyond the session limit
//   vendor_gap_recent   31    6 liquid   still filing, absent for at most STALE_SESSION_LIMIT
//
// ⚠️ THE RULE THAT FALLS OUT OF THAT: a security that is gone must leave the rankings immediately, and
// a still-listed one must not lose its thirty-session average over a two-day vendor gap.
//
// ── What is published, and the reason the list is this short ──────────────────────────────────────
//
// ⚠️ PRICE AND CHANGE ARE PUBLISHED ONLY WHERE A CURRENT BAR EXISTS, with no carry-forward at all.
// Preserving an average is safe; preserving a PRICE is not, and the two were previously decided in
// different places. Measured on production on 2026-12-19: 238 securities with no current bar were
// publishing a change_pct, and IPXG — Form 25 filed 2026-12-02, last bar fourteen sessions earlier —
// was sitting in the New 52-Week Lows panel at $6.70 and -7.2%, both figures from a session two weeks
// gone, presented beside securities that had traded that day.
//
// That single rule is also what makes the guarantee PROVABLE rather than argued. Every Market
// Discovery panel and every discovery screener destination filters `price >= 1`, so a null price
// removes a stale security from all of them at once, whatever its average volume says. The weaker
// alternative — keep the price, null only the percentage — would have required a separate argument
// for each of thirteen rankings, and a new argument for every ranking added afterwards.
//
// Technicals follow the same line for the same reason: rsi14, the moving averages, the 52-week
// extremes and the performance figures are carried forward for a security that is merely outside this
// run's candle chunk, and NOT for one whose bars have stopped. A three-month-old RSI is not an RSI.

/** Sessions of absence a still-listed security may have before its average stops being current. */
export const STALE_SESSION_LIMIT = 5;

/**
 * Is this a usable count of missing sessions?
 *
 * ⚠️ `Number(null) === 0`, AND ZERO PASSED EVERY TEST THE FIRST VERSION APPLIED. `gapSessions` is null
 * for a security with no licensed candle history at all — 3,840 rows, the largest group in the table —
 * and `Number(null) <= STALE_SESSION_LIMIT` classed every one of them as a RECENT VENDOR GAP, the most
 * permissive class there is, the one that preserves the average. A security with no history was being
 * treated as one that traded yesterday.
 *
 * A gap is only meaningful as a positive whole number of sessions: the caller reached here because
 * there is no bar on the latest session, so the distance to the previous one is at least one. Zero,
 * negative, fractional, NaN, Infinity and null are all the same thing — we do not know — and the one
 * answer that must never be inferred from not knowing is "recent".
 */
export function isUsableGap(gapSessions) {
  // ⚠️ THE TYPE IS CHECKED BEFORE THE VALUE, because `Number()` is happy to invent one. `Number(true)`
  // is 1 — a perfectly plausible one-session gap — and `Number([])` is 0. A boolean reaching this
  // argument means a caller passed the wrong field, which is the one case where a confident answer is
  // worse than no answer. Numeric strings are allowed because a driver may hand back `'4'`.
  const t = typeof gapSessions;
  if (t !== 'number' && t !== 'string') return false;
  if (t === 'string' && !/^\d+$/.test(gapSessions.trim())) return false;
  const gap = Number(gapSessions);
  return Number.isInteger(gap) && gap >= 1;
}

/**
 * Classify one security's staleness.
 *
 * @param {object} o
 * @param {boolean} o.hasCurrentBar   a bar exists on the latest completed session
 * @param {number|null} o.gapSessions  completed sessions between its last bar and the latest
 * @param {boolean} o.delistSignal     DATED, security-specific evidence of removal from listing
 * @param {boolean} o.symbolChanged    the same CIK now files under a different ticker
 * @param {boolean} o.issuerFiling     the issuer filed an 8-K or Form 4 in the last 120 days
 * @param {boolean} o.baselineComplete the 30-session window is complete and positive
 */
export function classifyStaleness({
  hasCurrentBar, gapSessions, delistSignal, symbolChanged, issuerFiling, baselineComplete,
}) {
  if (hasCurrentBar) return baselineComplete ? 'current' : 'incomplete_baseline';
  // ⚠️ A CONFIRMED REMOVAL IS DEFINITIVE AND HAS NO EXPIRY. Checked before the gap, because a security
  // delisted yesterday has a one-session gap and must still leave the rankings today.
  //
  // ⚠️ AND `delistSignal` MUST BE *EVIDENCE*, NOT A FILING CODE. This flag used to be set by
  // `items like '%2.01%' or '%3.01%'` over a ticker's whole filing history, which is not a delisting
  // test: 2.01 is "Completion of Acquisition OR Disposition of Assets" and is filed by the acquirer
  // and by anyone who sold a factory; 3.01 covers a cured bid-price deficiency and a move from NYSE
  // to Nasdaq as well as an actual delisting. Measured: 99 securities matched that rule and only 88
  // had dated, security-specific evidence of removal. The caller owes this flag a filing WITH A DATE
  // whose security stopped trading around it — see scripts/audit-stale-candles.mjs.
  if (delistSignal) return 'delisted';
  // ⚠️ A SYMBOL THAT HAS BEEN REPLACED IS NOT A SECURITY WITH A VENDOR GAP, and this was the largest
  // missing root cause. Measured 2026-12-19: 33 of the stale securities have a CIK that filed under a
  // DIFFERENT ticker after their last bar — FULC continues as SLTE, TGL as TSGB, ACH as ACCH, INDV as
  // SUPN. The old symbol is retired, so its figures are not late, they are over; and ACH in particular
  // had just been granted a preserved average by the vendor-gap rule.
  //
  // Checked before the gap for the same reason a delisting is: a symbol replaced yesterday has a
  // one-session gap. It is a separate class from `delisted` because the SECURITY has not gone
  // anywhere — a reader looking for it should be sent to the new symbol, not told the company died.
  if (symbolChanged) return 'symbol_changed';
  // ⚠️ UNKNOWN IS ITS OWN ANSWER. Folding it into a gap comparison is what produced the null bug.
  if (!isUsableGap(gapSessions)) return 'unknown_gap';
  if (Number(gapSessions) > STALE_SESSION_LIMIT) return issuerFiling ? 'suspended' : 'inactive';
  return 'vendor_gap_recent';
}

/**
 * What each class may publish.
 *
 * ⚠️ `publishVolume` IS false IN EVERY CLASS BUT `current`, WITHOUT EXCEPTION. The current session's
 * share count is the one figure that is simply unknown when the bar is missing, and the old code's
 * `?? s?.avg` fallback — average volume standing in for actual volume — is exactly the substitution
 * this table exists to make impossible.
 *
 * ⚠️ `publishRelVol` NEEDS A CURRENT NUMERATOR, so it is false wherever volume is. A ratio computed
 * from a preserved average and an absent volume would be a number with nothing behind it.
 *
 * ⚠️ `publishPrice` AND `publishChange` REQUIRE A CURRENT BAR — not a recent one, a current one. See
 * the header: this is the rule that makes "no stale figure reaches a ranking of current activity"
 * provable in one step instead of thirteen.
 *
 * `keepAvgVol` is the only flag that is true outside `current`, and it varies on one question: is this
 * security still listed and only briefly missing?
 */
export const STALENESS_POLICY = Object.freeze({
  current: {
    keepAvgVol: true, publishVolume: true, publishRelVol: true,
    publishPrice: true, publishChange: true, carryTechnicals: true,
  },
  // A complete bar but a short or gappy history: the bar is real, the ratio is not computable.
  incomplete_baseline: {
    keepAvgVol: false, publishVolume: true, publishRelVol: false,
    publishPrice: true, publishChange: true, carryTechnicals: true,
  },
  // Still listed, still filing, absent for at most STALE_SESSION_LIMIT sessions. Its average survives
  // and its technicals survive; its price and its percentage change do not, because they would be
  // read as today's.
  vendor_gap_recent: {
    keepAvgVol: true, publishVolume: false, publishRelVol: false,
    publishPrice: false, publishChange: false, carryTechnicals: true,
  },
  // Still filing but absent beyond the limit — a halt, or a prolonged vendor outage.
  suspended: {
    keepAvgVol: false, publishVolume: false, publishRelVol: false,
    publishPrice: false, publishChange: false, carryTechnicals: false,
  },
  // The ticker has been replaced; the company trades on under another symbol. Published exactly like
  // a delisting, because the SYMBOL is what every ranking keys on.
  symbol_changed: {
    keepAvgVol: false, publishVolume: false, publishRelVol: false,
    publishPrice: false, publishChange: false, carryTechnicals: false,
  },
  // Dated, security-specific evidence of removal. Out of the rankings from the next rebuild.
  delisted: {
    keepAvgVol: false, publishVolume: false, publishRelVol: false,
    publishPrice: false, publishChange: false, carryTechnicals: false,
  },
  // No vendor data and no filing activity.
  inactive: {
    keepAvgVol: false, publishVolume: false, publishRelVol: false,
    publishPrice: false, publishChange: false, carryTechnicals: false,
  },
  // The gap is not a number we can act on — no history, or a caller that lost the value. Published as
  // if the security were inactive, because the alternative is to guess in the permissive direction.
  unknown_gap: {
    keepAvgVol: false, publishVolume: false, publishRelVol: false,
    publishPrice: false, publishChange: false, carryTechnicals: false,
  },
});

/** Anything not named above is treated as the most conservative class, never as `current`. */
export const policyFor = (staleness) => STALENESS_POLICY[staleness] || STALENESS_POLICY.unknown_gap;

/**
 * Resolve every figure that describes CURRENT market activity for one security.
 *
 * `session` is this run's licensed bar (absent when there is none); `previous` is the row already in
 * screener_stocks. Nothing from `previous` is published except the average volume, and only where the
 * policy allows it.
 *
 * @returns {{staleness: string, volume: number|null, avgVol: number|null, relVol: number|null,
 *            price: number|null, changePct: number|null, changeFromOpen: number|null,
 *            gap: number|null, carryTechnicals: boolean}}
 */
export function resolveSessionFacts({ session, previous = null, staleness }) {
  const policy = policyFor(staleness);
  const s = session || {};
  const p = previous || {};
  return {
    staleness,
    volume: policy.publishVolume ? (s.volume ?? null) : null,
    // ⚠️ THE PRESERVED AVERAGE IS THE ONE ALREADY STORED, never a recomputed one. Recomputing over a
    // window whose latest sessions are missing would quietly change the number while presenting it as
    // unchanged.
    avgVol: policy.keepAvgVol ? ((s.avgVol ?? p.avgVol) ?? null) : null,
    relVol: policy.publishRelVol ? (s.relVol ?? null) : null,
    // ⚠️ NO `?? p.price`. There is deliberately no path from a stored price to a published one.
    price: policy.publishPrice ? (s.price ?? null) : null,
    changePct: policy.publishChange ? (s.changePct ?? null) : null,
    changeFromOpen: policy.publishChange ? (s.changeFromOpen ?? null) : null,
    gap: policy.publishChange ? (s.gap ?? null) : null,
    carryTechnicals: policy.carryTechnicals,
  };
}

/** Back-compat name for the volume-only callers written before price joined the decision. */
export const resolveVolume = ({ session, previousAvgVol = null, staleness }) =>
  resolveSessionFacts({ session, previous: { avgVol: previousAvgVol }, staleness });

// ── MONITORING ───────────────────────────────────────────────────────────────────────────────────
//
// ⚠️ THE FIRST MONITOR HAD A THRESHOLD OF 25 AND A RESIDUAL OF 18, SO IT COULD NOT FIRE. That is the
// standing failure mode of count-based alarming: a number is picked above today's value, today's
// value is the problem, and the alarm reports that the problem is within budget. Worse, the count it
// watched was dominated by classes that are SUPPOSED to be large — 263 inactive shells — so the only
// way for it to go red was for something catastrophic to happen, by which time it is not the alarm
// that tells you.
//
// So there are two alarms and they answer different questions:
//
//   1. IS AN ACTIVELY TRADED SECURITY SHOWING NOTHING? Threshold ZERO. A security that is a common
//      stock, closed at a dollar or more on its last bar and averaged 100k shares is one a reader can
//      expect to find, and its absence is never routine. This is the alarm that matters, and it has
//      no budget to spend.
//   2. HAS INGESTION BROKEN MARKET-WIDE? A count, with a real threshold, and NOT a quality bar — it
//      exists to catch a vendor outage or a dead loader, where hundreds of liquid securities go
//      missing at once. Measured baseline on 2026-12-19: 25 liquid securities unresolved.
//
// ⚠️ AND NEITHER MAY BE SOURCED FROM screener_stocks.avg_vol. The policy above NULLS avg_vol for
// precisely the securities these alarms are about, so a monitor that selects its candidates with
// `avg_vol >= 100000` would lose each security on the run AFTER the first run flagged it — the alarm
// would be silenced by the very thing it is watching. Liquidity is therefore judged from the
// security's OWN CANDLE HISTORY (its last close and the 30-session average over its own bars), which
// no policy can clear.

/** Tolerated or explained: trading, briefly absent, evidenced as removed, or renamed. */
export const EXPLAINED_CLASSES = Object.freeze([
  'current', 'incomplete_baseline', 'vendor_gap_recent', 'delisted', 'symbol_changed',
]);
/** Absent beyond tolerance with no evidence that it should be. */
export const UNRESOLVED_CLASSES = Object.freeze(['suspended', 'inactive', 'unknown_gap']);
/**
 * Liquid securities unresolved or still inside the tolerated gap, above which ingestion is assumed
 * broken market-wide rather than per-security. Baseline 25; this is ~3.5x it.
 *
 * ⚠️ `inactive` IS EXCLUDED FROM THIS COUNT, and the reason is a real classification weakness: an ETF
 * never files an 8-K or a Form 4, so `issuerFiling` is false for every fund and all of them land in
 * `inactive`. 61 of the 263 are liquid for that reason alone. Including them would put the count back
 * under the control of a group that is large by construction, which is the trap this replaces.
 */
export const STALE_LIQUID_BREAK_AT = 90;

/**
 * Summarise one run's staleness classification into the two alarms.
 *
 * @param {Array<{ticker: string, staleness: string, liquid: boolean, eligible: boolean,
 *                gapSessions: number|null}>} rows  one entry per security with no current bar
 */
export function summariseStaleness(rows, { ran = true, reason = null, missingSuccessors = [] } = {}) {
  // ⚠️ "NOTHING WAS FOUND" AND "NOTHING WAS LOOKED AT" ARE NOT THE SAME HEARTBEAT, and the first
  // version could not tell them apart. The rebuild only classifies securities when it has a market
  // snapshot; without one it skips the block, `staleSeen` stays empty, and an empty list summarised to
  // `ok: true`. So the ONE run where the licensed EOD read failed — the run where the product is most
  // likely to be serving yesterday's figures — would have recorded a green staleness clock. That is
  // the same shape as a heartbeat that reports success for a job which skipped its work, which this
  // codebase has now been bitten by three times (13F, fundamentals, the rebuild's own `upserts`).
  //
  // A check that could not run is NOT ok. It reports why, and /api/health shows it red.
  if (!ran) {
    return {
      ok: false, ran: false, total: 0, byClass: {},
      unresolvedEligible: [], watching: [], unresolvedLiquid: 0, broken: false,
      note: `staleness not checked — ${reason || 'no market snapshot'}`,
    };
  }
  const list = Array.isArray(rows) ? rows : [];
  const byClass = {};
  for (const r of list) byClass[r.staleness] = (byClass[r.staleness] || 0) + 1;

  // ⚠️ THE ELIGIBLE ALARM DELIBERATELY DOES NOT INCLUDE `vendor_gap_recent`. Alarming inside the gap
  // the policy explicitly tolerates would contradict the policy; a gap that outlasts the tolerance
  // becomes `suspended` on its own and alarms then. The watch list carries it meanwhile.
  const unresolvedEligible = list.filter((r) => r.eligible && UNRESOLVED_CLASSES.includes(r.staleness));
  const watching = list.filter((r) => r.eligible && r.staleness === 'vendor_gap_recent');
  const unresolvedLiquid = list.filter((r) => r.liquid
    && (UNRESOLVED_CLASSES.includes(r.staleness) || r.staleness === 'vendor_gap_recent')
    && r.staleness !== 'inactive');

  const sym = (a) => a.map((r) => r.ticker).join(' ');
  const broken = unresolvedLiquid.length > STALE_LIQUID_BREAK_AT;
  return {
    ok: unresolvedEligible.length === 0 && !broken && missingSuccessors.length === 0,
    missingSuccessors,
    ran: true,
    total: list.length,
    byClass,
    unresolvedEligible: unresolvedEligible.map((r) => r.ticker),
    watching: watching.map((r) => r.ticker),
    unresolvedLiquid: unresolvedLiquid.length,
    broken,
    note: (missingSuccessors.length ? `verified successor(s) awaiting licensed current bar: ${missingSuccessors.join(' ')} · ` : '') + (unresolvedEligible.length
      ? `${unresolvedEligible.length} tradeable securities with no current bar: ${sym(unresolvedEligible)}`
      : broken
        ? `${unresolvedLiquid.length} liquid securities unresolved (break threshold ${STALE_LIQUID_BREAK_AT})`
        : `${list.length} without a current bar · ${unresolvedLiquid.length} liquid unresolved`
          + (watching.length ? ` · watching ${sym(watching)}` : '')),
  };
}
