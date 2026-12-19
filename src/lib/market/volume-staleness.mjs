// What may still be said about a security with no bar on the latest session?
//
// ⚠️ "NO CURRENT BAR" IS FIVE DIFFERENT FACTS WEARING ONE SYMPTOM, and PR #12 treated them as one:
// a missing bar cleared volume, avg_vol and rel_vol together. That is right for a delisted shell and
// wrong for a vendor hiccup — avg_vol is a THIRTY-SESSION average, and it does not become false
// because one session is absent. Clearing it also removes the security from `avg_vol >= 100000`,
// which is the liquidity filter every ranking surface is built on.
//
// Measured on 2026-12-18 across the 424 securities with history but no current bar:
//
//   inactive_delisted  237   0 liquid   long gap, thin volume, no recent filings
//   corporate_action   100  69 liquid   Form 25 / item 2.01 / 3.01 in our own 8-K table
//   vendor_gap          74  65 liquid   no vendor data, issuer not filing either
//   ingestion_failure   13  13 liquid   actively filing, liquid, peers fine — the bar should be here
//
// Of the eleven inside the eligible discovery universe, NINE are delisted or have no vendor data —
// AES, TECH, OGN, PSNL, VAL, HZO, DSGR and IPXG all carry 2.01 + 3.01 + a Form 25-NSE, the complete
// signature of a completed acquisition and removal from listing. Two, FULC and TGL, are genuine
// ingestion failures with four- and ten-day gaps and current filings.
//
// ⚠️ THE RULE THAT FALLS OUT OF THAT: a delisted security must leave the rankings immediately, and a
// still-listed one must not lose its average over a short vendor gap. The current session's VOLUME is
// never preserved in either case, because a stale volume presented as today's activity is the one
// thing this must never do.

/** Sessions of absence a still-listed security may have before its average stops being current. */
export const STALE_SESSION_LIMIT = 5;

/**
 * Classify one security's staleness.
 *
 * @param {object} o
 * @param {boolean} o.hasCurrentBar   a bar exists on the latest licensed session
 * @param {number|null} o.gapSessions  licensed sessions between its last bar and the latest
 * @param {boolean} o.delistSignal     a Form 25, item 3.01 or item 2.01 appears in eightk_filings
 * @param {boolean} o.issuerFiling     the issuer filed an 8-K or Form 4 in the last 120 days
 * @param {boolean} o.baselineComplete the 30-session window is complete and positive
 */
export function classifyStaleness({
  hasCurrentBar, gapSessions, delistSignal, issuerFiling, baselineComplete,
}) {
  if (hasCurrentBar) return baselineComplete ? 'current' : 'incomplete_baseline';
  // ⚠️ A DELISTING IS DEFINITIVE AND HAS NO EXPIRY. Checked before the gap, because a security
  // delisted yesterday has a one-session gap and must still leave the rankings today.
  if (delistSignal) return 'delisted';
  const gap = Number(gapSessions);
  if (!Number.isFinite(gap) || gap > STALE_SESSION_LIMIT) {
    return issuerFiling ? 'suspended' : 'inactive';
  }
  return 'vendor_gap_recent';
}

/**
 * What each class may publish.
 *
 * ⚠️ `volume` IS null IN EVERY CLASS BUT `current`, WITHOUT EXCEPTION. The current session's share
 * count is the one figure that is simply unknown when the bar is missing, and the old code's
 * `?? s?.avg` fallback — average volume standing in for actual volume — is exactly the substitution
 * this table exists to make impossible.
 *
 * ⚠️ `relVol` NEEDS A CURRENT NUMERATOR, so it is null wherever volume is. A ratio computed from a
 * preserved average and an absent volume would be a number with nothing behind it.
 *
 * `keepAvgVol` is the only thing that varies, and it varies on one question: is this security still
 * listed and only briefly missing? Preserving an average for a delisted issuer keeps it inside the
 * liquidity filter and therefore inside rankings of CURRENT market activity, which is the
 * contamination the brief names.
 */
export const STALENESS_POLICY = Object.freeze({
  current:             { keepAvgVol: true,  publishVolume: true,  publishRelVol: true },
  // A complete bar but a short or gappy history: the bar is real, the ratio is not computable.
  incomplete_baseline: { keepAvgVol: false, publishVolume: true,  publishRelVol: false },
  // Still listed, filing, absent for at most STALE_SESSION_LIMIT sessions.
  vendor_gap_recent:   { keepAvgVol: true,  publishVolume: false, publishRelVol: false },
  // Still filing but absent beyond the limit — a halt or a prolonged vendor outage.
  suspended:           { keepAvgVol: false, publishVolume: false, publishRelVol: false },
  // A Form 25 or a completed acquisition. Out of the rankings from the next rebuild.
  delisted:            { keepAvgVol: false, publishVolume: false, publishRelVol: false },
  // No vendor data and no filing activity.
  inactive:            { keepAvgVol: false, publishVolume: false, publishRelVol: false },
});

/**
 * Resolve the three published figures for one security.
 *
 * @returns {{volume: number|null, avgVol: number|null, relVol: number|null, staleness: string}}
 */
export function resolveVolume({ session, previousAvgVol = null, staleness }) {
  const policy = STALENESS_POLICY[staleness] || STALENESS_POLICY.inactive;
  const s = session || {};
  return {
    staleness,
    volume: policy.publishVolume ? (s.volume ?? null) : null,
    // ⚠️ THE PRESERVED VALUE IS THE ONE ALREADY STORED, never a recomputed one. Recomputing an
    // average over a window whose latest sessions are missing would quietly change the number while
    // presenting it as unchanged.
    avgVol: policy.keepAvgVol ? ((s.avgVol ?? previousAvgVol) ?? null) : null,
    relVol: policy.publishRelVol ? (s.relVol ?? null) : null,
  };
}
