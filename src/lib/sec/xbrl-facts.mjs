/**
 * THE AUTHORITATIVE SEC XBRL FACT-SELECTION LAYER.
 *
 * Everything that decides WHICH SEC fact answers a question lives here, so there is one rule per question
 * rather than one per caller. Before this existed there were two, and they disagreed:
 *
 *   /api/financials   dedupeByEnd kept the LAST entry in array order for a period end, and read EPS from
 *                     EarningsPerShareDiluted.
 *   lib/sec-earnings  kept the EARLIEST-FILED entry for a period end, and read EPS from
 *                     EarningsPerShareBasic.
 *
 * Both are defensible rules. Having both means the statements tab and the earnings history could print
 * different EPS for the same quarter, with nothing anywhere saying which was the product's answer.
 *
 * ── ⚠️ THE FIVE WAYS A WRONG FACT GETS SELECTED, AND WHERE EACH IS STOPPED ───
 *
 * 1. STALE TAG. A company changes concepts and the old series stays in the data forever. Apple reports
 *    `Revenues` through 2018 and `RevenueFromContractWithCustomerExcludingAssessedTax` after it; "first
 *    tag present wins" reads 2018 revenue as current, confidently, for good. → resolveChain picks by
 *    LATEST PERIOD END, never by position.
 *
 * 2. YTD READ AS A QUARTER. Income and cash-flow facts are reported cumulatively from the fiscal year
 *    start, so the same concept carries 3-, 6-, 9- and 12-month spans with the same `end`. Taking "the
 *    fact ending on this date" yields Q2 = six months of revenue. → every duration fact is validated
 *    against the span its caller asked for, and a span that is not ~3 months is refused for a quarter
 *    rather than silently accepted.
 *
 * 3. ANNUAL MIXED WITH QUARTERLY. A 12-month fact and a 3-month fact both legitimately end on the fiscal
 *    year end. → same validation; the window decides, not the date.
 *
 * 4. CALENDAR QUARTER ASSUMED TO BE FISCAL QUARTER. Apple's fiscal Q3 2026 ends 2026-06-27. Code that
 *    treats a CY2026Q2 frame label as "the three months to 30 June" is wrong about the period by weeks
 *    and about the fiscal label by one quarter. → the frame label is never used as a period; start and
 *    end come off the fact itself, and fiscal labels are derived from the end date and the company's own
 *    fiscal-year-end month.
 *
 * 5. AN OLDER FILING OVERWRITING A NEWER ONE. → within a frame, SEC has already chosen one fact per
 *    entity; across frames, a fact is only ever written for the period it describes, so a later frame
 *    cannot overwrite an earlier period's value. The store keys on (ticker, concept, period_end).
 */
import { deriveFiscalQuality } from './fiscal-quality.mjs';
import { CONCEPTS, DURATION, INSTANT, PE_EPS_BASIS } from './xbrl-concepts.mjs';

const DAY = 86_400_000;
export const spanDays = (start, end) => {
  const a = Date.parse(`${String(start).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(end).slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? (b - a) / DAY : NaN;
};

/**
 * Is this duration a single fiscal quarter?
 *
 * ⚠️ THE WINDOW IS WIDE ON PURPOSE AND STILL NARROW ENOUGH TO EXCLUDE A HALF-YEAR. A 52/53-week filer's
 * quarters are 91 days, occasionally 98 for the 14-week quarter that absorbs the 53rd week. A calendar
 * filer's Q1 is 90 days, Q2 91. The shortest real half-year is 181 days, so an upper bound of 100 cannot
 * admit one. Anything outside this range is refused rather than rounded into place.
 */
export const isQuarterSpan = (d) => Number.isFinite(d) && d >= 80 && d <= 100;

/**
 * Is this duration a single fiscal year?
 *
 * 52 weeks is 364 days, 53 weeks is 371, a calendar year 365 or 366. A 9-month YTD is at most 279, so the
 * lower bound of 340 cannot admit one.
 */
export const isAnnualSpan = (d) => Number.isFinite(d) && d >= 340 && d <= 380;

/**
 * The fiscal year and quarter a period end belongs to, from the company's own fiscal-year-end month.
 *
 * ⚠️ DERIVED FROM THE END DATE, NEVER FROM XBRL'S `fy`/`fp`. Those fields are FILING-relative: a 10-K
 * tags its two comparative prior years with the FILING's fiscal year, so three different years carry the
 * same `fy` and the oldest is indistinguishable from the newest by that field alone. The end date plus
 * the fiscal-year-end month is filing-independent and cannot be confused by a comparative.
 */
export function fiscalOf(end, fyeMonth) {
  const y = +String(end).slice(0, 4);
  const m = +String(end).slice(5, 7);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return { fy: null, q: null };
  const fye = Number.isFinite(fyeMonth) && fyeMonth >= 1 && fyeMonth <= 12 ? fyeMonth : 12;
  // ⚠️ A PERIOD ENDING WITHIN A FEW DAYS OF THE FYE MONTH BOUNDARY BELONGS TO THE EARLIER YEAR. Apple's
  // FY2026 ends 2026-09-26, which is month 9 — equal to the FYE month, so `m <= fye` keeps it in FY2026.
  const fy = m <= fye ? y : y + 1;
  const startM = (fye % 12) + 1;
  const q = Math.floor((((m - startM) + 12) % 12) / 3) + 1;
  return { fy, q };
}

export const fiscalLabel = (end, fyeMonth) => {
  const { fy, q } = fiscalOf(end, fyeMonth);
  return fy ? `Q${q} FY${fy}` : null;
};

/**
 * Pick the winning candidate from a concept's fallback chain.
 *
 * `candidates` is [{ tag, fact }] where fact carries { end, val, ... }. Returns the winner or null.
 *
 * ⚠️ THE LATEST PERIOD END WINS, AND POSITION IN THE CHAIN ONLY BREAKS A TIE. This is the whole defence
 * against the stale-tag class of bug, and it is the single most important line in this module. Ordering by
 * preference would make Apple's revenue permanently 2018's.
 */
export function resolveChain(candidates) {
  let best = null;
  let bestIdx = Infinity;
  for (const c of candidates) {
    if (!c || !c.fact || c.fact.val == null || !c.fact.end) continue;
    const idx = Number.isFinite(c.chainIndex) ? c.chainIndex : 0;
    if (!best) { best = c; bestIdx = idx; continue; }
    if (c.fact.end > best.fact.end) { best = c; bestIdx = idx; continue; }
    // A genuine tie on period end: the earlier chain entry is the more standard concept.
    if (c.fact.end === best.fact.end && idx < bestIdx) { best = c; bestIdx = idx; }
  }
  return best;
}

/**
 * Validate one duration fact against the period shape a caller asked for.
 *
 * @returns { ok: true, days } | { ok: false, reason, days }
 */
export function validateDuration(fact, want /* 'quarter' | 'annual' */) {
  if (!fact?.start || !fact?.end) return { ok: false, reason: 'missing-period-bounds', days: NaN };
  const d = spanDays(fact.start, fact.end);
  if (!Number.isFinite(d) || d <= 0) return { ok: false, reason: 'unparseable-period', days: d };
  if (want === 'quarter') {
    if (isQuarterSpan(d)) return { ok: true, days: d };
    // Naming the YTD case explicitly, because it is the one a reader will be looking for.
    const reason = isAnnualSpan(d) ? 'annual-span-offered-for-quarter'
      : d > 100 ? 'ytd-or-multi-quarter-span' : 'span-too-short';
    return { ok: false, reason, days: d };
  }
  if (want === 'annual') {
    if (isAnnualSpan(d)) return { ok: true, days: d };
    return { ok: false, reason: d < 340 ? 'partial-year-span' : 'span-too-long', days: d };
  }
  return { ok: false, reason: 'unknown-period-request', days: d };
}

/** Validate an instant fact: it must have an end and no span. */
export function validateInstant(fact) {
  if (!fact?.end) return { ok: false, reason: 'missing-end' };
  // ⚠️ A `start` ON AN INSTANT FACT MEANS IT IS NOT AN INSTANT FACT. The frames endpoint separates them
  // by URL (…Q2 vs …Q2I), so this should never fire — which is exactly why it is worth asserting rather
  // than assuming. A duration fact read as a balance-sheet snapshot would be silently wrong.
  if (fact.start) return { ok: false, reason: 'duration-fact-in-instant-position' };
  return { ok: true };
}

/**
 * THE TTM ENGINE.
 *
 * Sum four consecutive fiscal quarters, or refuse.
 *
 * ── ⚠️ WHAT IT REFUSES, AND WHY EACH REFUSAL MATTERS ─────────────────────────
 *
 *   fewer than four quarters   A three-quarter sum presented as TTM understates by about a quarter and
 *                              looks entirely plausible. There is no honest way to fill the gap.
 *   a non-quarter span         Catches a YTD fact that reached this far.
 *   overlapping periods        Two facts covering the same weeks double-count. Happens when a company
 *                              restates and both the original and restated quarter survive upstream.
 *   a gap between quarters     A missing quarter between two present ones is not a TTM, it is three
 *                              quarters and a hole. Tolerance is a few days because fiscal quarters abut
 *                              without being contiguous to the day.
 *   total span not ~a year     The final arithmetic check: four quarters that are each individually
 *                              valid but together span 15 months are not a trailing twelve months.
 *
 * ⚠️ AND PER-SHARE FACTS ARE SUMMED, NOT AVERAGED. EPS for four quarters adds to EPS for the year —
 * the share count differences across quarters are a real and accepted imprecision in every published
 * TTM EPS, and averaging would be wrong by a factor of four.
 *
 * @returns {{ ok: true, value, periods, startDate, endDate, spanDays }} | {{ ok: false, reason, have }}
 */
export function computeTtm(facts) {
  const usable = (facts || [])
    .filter((f) => f && f.val != null && f.start && f.end)
    .map((f) => ({ ...f, days: spanDays(f.start, f.end) }))
    .filter((f) => isQuarterSpan(f.days))
    .sort((a, b) => String(b.end).localeCompare(String(a.end)));

  if (usable.length < 4) return { ok: false, reason: 'insufficient-quarters', have: usable.length };

  // Deduplicate on period end BEFORE taking four: a restated quarter must not occupy two of the slots.
  const byEnd = new Map();
  for (const f of usable) if (!byEnd.has(f.end)) byEnd.set(f.end, f);
  const picked = [...byEnd.values()].slice(0, 4);
  if (picked.length < 4) return { ok: false, reason: 'insufficient-distinct-quarters', have: picked.length };

  // Oldest first, so adjacency reads naturally.
  const chron = picked.slice().reverse();
  for (let i = 1; i < chron.length; i++) {
    const prevEnd = Date.parse(`${chron[i - 1].end}T00:00:00Z`);
    const thisStart = Date.parse(`${chron[i].start}T00:00:00Z`);
    const gap = (thisStart - prevEnd) / DAY;
    // A quarter normally starts the day after the previous one ends: gap of 1. Allow a few days of slack
    // for 52/53-week calendars, and refuse anything that overlaps or skips.
    if (gap < 0) return { ok: false, reason: 'overlapping-quarters', have: 4 };
    if (gap > 7) return { ok: false, reason: 'gap-between-quarters', have: 4 };
  }

  const total = spanDays(chron[0].start, chron[chron.length - 1].end);
  if (!(total >= 350 && total <= 380)) return { ok: false, reason: 'total-span-not-one-year', have: 4, spanDays: total };

  const value = chron.reduce((s, f) => s + Number(f.val), 0);
  return {
    ok: true,
    value,
    periods: chron.map((f) => ({ start: f.start, end: f.end, val: Number(f.val), accn: f.accn ?? null, tag: f.tag ?? null })),
    startDate: chron[0].start,
    endDate: chron[chron.length - 1].end,
    spanDays: total,
  };
}

/**
 * MARKET CAPITALISATION — licensed price × SEC share count, or nothing.
 *
 * ── ⚠️ THE TSM ERROR THIS EXISTS TO PREVENT ──────────────────────────────────
 *
 * An earlier version of this derivation reported TSM as worth $11.8 TRILLION, roughly twice the largest
 * company that has ever existed. The arithmetic was perfect. The inputs described different instruments:
 * dei:EntityCommonStockSharesOutstanding is the registrant's ORDINARY share count, while the US-listed
 * line is an American Depositary Share representing some multiple of them — five, for TSM. Ordinary
 * shares × ADS price overstates by exactly the depositary ratio, and that ratio appears nowhere in SEC
 * data, so there is no correction available, only a refusal.
 *
 * A foreign private issuer files 20-F or 40-F instead of 10-K/10-Q. That is the signal, and it is a
 * WHITELIST on the domestic forms rather than a blacklist on the foreign ones: an issuer filing neither
 * is an unknown shape, and an unknown shape does not get a number.
 *
 * ⚠️ THE SHARE COUNT MUST ALSO BE FRESH AND SPLIT-CONSISTENT. A cover-page count from eighteen months ago
 * multiplied by today's price is wrong by every buyback and issuance since, and if a split happened in
 * between it is wrong by the split factor — in the direction that makes a company look enormous. Both are
 * refused rather than adjusted, because adjusting requires a split history this function does not have.
 *
 * @returns {{ ok: true, value, inputs }} | {{ ok: false, reason }}
 */
export function computeMarketCap({ price, priceDate, shares, sharesAsOf, filesDomestic, filesForeign, maxShareAgeDays = 400 }) {
  const p = Number(price);
  const s = Number(shares);
  if (!Number.isFinite(p) || p <= 0) return { ok: false, reason: 'no-licensed-price' };
  if (!Number.isFinite(s) || s <= 0) return { ok: false, reason: 'no-share-count' };
  if (filesForeign) return { ok: false, reason: 'foreign-private-issuer-ads-ratio-unknown' };
  if (!filesDomestic) return { ok: false, reason: 'filer-type-not-established' };

  if (sharesAsOf && priceDate) {
    const age = spanDays(sharesAsOf, priceDate);
    if (Number.isFinite(age) && age > maxShareAgeDays) {
      return { ok: false, reason: 'share-count-stale', ageDays: Math.round(age) };
    }
    // A share count dated AFTER the price is a data problem, not a fresher number.
    if (Number.isFinite(age) && age < -7) return { ok: false, reason: 'share-count-after-price' };
  }

  return {
    ok: true,
    value: p * s,
    inputs: { price: p, priceDate: priceDate ?? null, shares: s, sharesAsOf: sharesAsOf ?? null },
  };
}

/**
 * PRICE / EARNINGS — only on a stated basis, with a positive denominator.
 *
 * ⚠️ THE BASIS IS NAMED IN THE RESULT, not assumed by the reader. The product publishes P/E on trailing
 * twelve-month DILUTED EPS (see PE_EPS_BASIS); the field travels with the number so a surface cannot
 * present a quarterly figure as an annual multiple.
 *
 * ⚠️ AND A NEGATIVE OR ZERO DENOMINATOR HAS NO P/E. A loss-making company's "P/E" of −14 is not a
 * valuation, it is a division that happened. Finance convention is to show nothing, and showing nothing
 * is also what stops it being sorted against real multiples in a screener.
 */
export function computePe({ price, epsTtm, basis = PE_EPS_BASIS }) {
  // ⚠️ ABSENCE IS TESTED BEFORE COERCION, because Number(null) is 0 and 0 is finite. Without this an
  // ABSENT TTM EPS fell through to the `e <= 0` branch and was reported as 'non-positive-eps' — so a
  // company with no computable TTM looked like a loss-making one, and the two need completely different
  // follow-up. The same trap bit computeFreeCashFlow; null is what a database column returns.
  const present = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  if (!present(price)) return { ok: false, reason: 'no-licensed-price' };
  if (!present(epsTtm)) return { ok: false, reason: 'no-ttm-eps' };
  const p = Number(price);
  const e = Number(epsTtm);
  if (p <= 0) return { ok: false, reason: 'no-licensed-price' };
  if (e <= 0) return { ok: false, reason: 'non-positive-eps' };
  const value = p / e;
  // A P/E in the thousands is arithmetically fine and almost always a cent-level EPS artefact. It is
  // published rather than hidden — but capped reporting would be a lie, so the caller gets the number and
  // the inputs and can decide.
  return { ok: true, value, basis, inputs: { price: p, epsTtm: e } };
}

/**
 * FREE CASH FLOW — operating cash flow minus capital expenditures, both required.
 *
 * ⚠️ AN ABSENT CAPEX IS NOT A ZERO CAPEX. Capex has no single standard XBRL tag, so a missing fact is
 * common and means "we could not identify it", not "the company spent nothing". Treating it as 0 would
 * publish free cash flow equal to operating cash flow for every filer using an unrecognised tag — a
 * number that is too high, plausible, and wrong in the flattering direction.
 */
export function computeFreeCashFlow({ operatingCashFlow, capex }) {
  // ⚠️ Number(null) IS 0, AND 0 IS FINITE. The first version of this guard used Number.isFinite alone, so
  // an ABSENT capex passed it as zero and free cash flow came out equal to operating cash flow — exactly
  // the flattering, plausible, wrong number the comment above says must not be published. The absence has
  // to be tested before the coercion. Number(undefined) is NaN and would have been caught; null is the
  // one that slips through, and null is what a database column returns.
  const present = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  if (!present(operatingCashFlow)) return { ok: false, reason: 'no-operating-cash-flow' };
  if (!present(capex)) return { ok: false, reason: 'no-capex-fact' };
  const o = Number(operatingCashFlow);
  const c = Number(capex);
  // Capex is reported as a positive outflow in the cash-flow statement; subtract its magnitude.
  return { ok: true, value: o - Math.abs(c), inputs: { operatingCashFlow: o, capex: Math.abs(c) } };
}

/**
 * The fiscal-year-end month implied by a set of annual period ends.
 *
 * ⚠️ MODAL, NOT LATEST. A company that changed its fiscal year has ends in two different months, and the
 * most recent one is not necessarily the one most of its history is on. The mode is the stable answer,
 * and a tie resolves to the later month so a recent change eventually wins as it accumulates.
 */
export function detectFiscalYearEndMonth(annualEnds) {
  const counts = new Map();
  for (const e of annualEnds || []) {
    const m = +String(e).slice(5, 7);
    if (m >= 1 && m <= 12) counts.set(m, (counts.get(m) || 0) + 1);
  }
  if (!counts.size) return 12;
  let bestM = 12, bestN = -1;
  for (const [m, n] of counts) if (n > bestN || (n === bestN && m > bestM)) { bestM = m; bestN = n; }
  return bestM;
}

/**
 * DERIVE THE MISSING FOURTH QUARTER: Q4 = FY − (Q1 + Q2 + Q3).
 *
 * ── ⚠️ WHY THIS IS NOT OPTIONAL, AND WHY IT WAS DISCOVERED BY RUNNING THE PIPELINE ──
 *
 * A 10-K reports the FULL YEAR. It does not contain a discrete three-month fact for the fourth quarter,
 * because the fourth quarter has no 10-Q. So the frames data for ANY company is permanently missing one
 * quarter in four, and a TTM engine fed only quarterly frames therefore refuses every single ticker with
 * 'insufficient-quarters'. Measured on the first validation run: Apple had exactly three revenue quarters
 * — Dec, Mar, Jun — and no September, forever.
 *
 * This is not a gap that more requests can fill. It has to be derived, and the derivation is simple
 * arithmetic that is only valid when the periods line up EXACTLY:
 *
 *   the annual fact's span must be a real fiscal year
 *   the three quarters must each be a real quarter
 *   they must be contiguous with each other
 *   the first quarter must start on the annual period's start
 *   the third must end BEFORE the annual period's end, leaving a quarter-sized hole
 *
 * If any of that fails the quarter is NOT derived. A derivation that does not line up is a different
 * number dressed as a quarter, and the whole point of this layer is to refuse those.
 *
 * ⚠️ FOR EPS THE RESULT IS AN APPROXIMATION AND IS LABELLED ONE. Annual EPS is not exactly the sum of
 * quarterly EPS, because the diluted share count differs each quarter. The difference is cents and every
 * published TTM EPS in the industry carries it; what matters is that the row says `derived: true` and
 * carries the annual filing's accession, so the lineage is honest about where the number came from.
 *
 * @returns the derived fact, or null
 */
export function deriveFourthQuarter({ annual, quarters }) {
  if (!annual?.start || !annual?.end || annual.val == null) return null;
  if (!isAnnualSpan(spanDays(annual.start, annual.end))) return null;

  const qs = (quarters || [])
    .filter((q) => q && q.start && q.end && q.val != null && isQuarterSpan(spanDays(q.start, q.end)))
    .filter((q) => q.start >= annual.start && q.end <= annual.end)
    .sort((a, b) => String(a.end).localeCompare(String(b.end)));

  // Exactly three, inside the year. Four means the year is complete and nothing needs deriving.
  if (qs.length !== 3) return null;

  // The first reported quarter must begin where the fiscal year begins — a few days of slack for
  // 52/53-week calendars, and no more.
  const leadGap = spanDays(annual.start, qs[0].start);
  if (!(Number.isFinite(leadGap) && leadGap >= 0 && leadGap <= 7)) return null;

  // The three must abut each other.
  for (let i = 1; i < 3; i++) {
    const gap = spanDays(qs[i - 1].end, qs[i].start);
    if (!(Number.isFinite(gap) && gap >= 0 && gap <= 7)) return null;
  }

  // And the hole they leave must itself be a quarter.
  const tailStart = qs[2].end;
  const tail = spanDays(tailStart, annual.end);
  if (!isQuarterSpan(tail)) return null;

  const sum = qs.reduce((s, q) => s + Number(q.val), 0);
  const start = new Date(Date.parse(`${String(tailStart).slice(0, 10)}T00:00:00Z`) + DAY)
    .toISOString().slice(0, 10);

  return {
    start,
    end: annual.end,
    val: Number(annual.val) - sum,
    accn: annual.accn ?? null,
    tag: annual.tag ?? null,
    derived: true,
    derivedFrom: { annual: { start: annual.start, end: annual.end, val: Number(annual.val), accn: annual.accn ?? null },
      quarters: qs.map((q) => ({ end: q.end, val: Number(q.val) })) },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  RATIOS, MARGINS AND GROWTH
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ EVERY FUNCTION BELOW RETURNS {ok,reason} RATHER THAN A NUMBER OR NaN, for the reason the free
// cash flow note already gives: an absent input coerced through Number() becomes 0, and 0 is finite.
// A margin computed from a missing cost is not a margin, it is a flattering mistake, and the whole
// point of this pipeline is that a blank beats a plausible wrong number.

/** Present means "actually a number", excluding null, undefined, '' and NaN. */
const present = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/**
 * A percentage of a base: 100 * part / base.
 *
 * ⚠️ THE BASE MUST BE POSITIVE, not merely non-zero. A negative revenue (contra-revenue reversals do
 * occur) flips the sign of every margin derived from it and produces a "profit margin" that reads as
 * the opposite of what happened. A negative numerator is fine and meaningful — a loss-making company
 * has a negative margin — but a negative denominator makes the ratio meaningless.
 */
export function computePercentOf(part, base) {
  if (!present(part)) return { ok: false, reason: 'no-numerator' };
  if (!present(base)) return { ok: false, reason: 'no-denominator' };
  const b = Number(base);
  if (!(b > 0)) return { ok: false, reason: 'non-positive-denominator' };
  return { ok: true, value: (Number(part) / b) * 100 };
}

/** A plain ratio, same rules as above but unscaled (current ratio, debt/equity). */
export function computeRatio(numerator, denominator) {
  if (!present(numerator)) return { ok: false, reason: 'no-numerator' };
  if (!present(denominator)) return { ok: false, reason: 'no-denominator' };
  const d = Number(denominator);
  if (!(d > 0)) return { ok: false, reason: 'non-positive-denominator' };
  return { ok: true, value: Number(numerator) / d };
}

/**
 * TOTAL DEBT, from its two halves.
 *
 * ⚠️ BOTH HALVES, OR NEITHER — and this is a deliberate coverage sacrifice. Treating an absent current
 * portion as zero understates total debt for every filer that tags its short-term borrowings under a
 * name this chain does not ask for, and understated debt makes a company look safer than it is. That
 * is the capex=0 error wearing a different hat, and it is the one direction of error a leverage ratio
 * must never make.
 *
 * The one exception is explicit: `LongTermDebt` in us-gaap is defined as the carrying amount of ALL
 * long-term borrowings INCLUDING the portion due within a year, so when that is the tag that answered,
 * it already is the total and asking for a second half would double-count the current portion.
 */
export function computeTotalDebt({ noncurrent, noncurrentTag, current }) {
  if (!present(noncurrent) && !present(current)) return { ok: false, reason: 'no-debt-facts' };
  if (noncurrentTag === 'LongTermDebt' && present(noncurrent)) {
    return { ok: true, value: Number(noncurrent), basis: 'LongTermDebt-inclusive' };
  }
  if (!present(noncurrent)) return { ok: false, reason: 'no-long-term-debt-fact' };
  if (!present(current)) return { ok: false, reason: 'no-current-debt-fact' };
  return { ok: true, value: Number(noncurrent) + Number(current), basis: 'noncurrent+current' };
}

/**
 * YEAR-OVER-YEAR GROWTH BETWEEN TWO TRAILING-TWELVE-MONTH FIGURES.
 *
 * ⚠️ THE TWO WINDOWS MUST ACTUALLY BE A YEAR APART, which is why this takes the computeTtm results
 * rather than two bare numbers. Eight quarters of frames can yield a "prior" window that overlaps the
 * current one, or that sits five quarters back because a quarter was missing in between; dividing
 * those two produces a number that is not a year's growth and nothing downstream could tell.
 *
 * ⚠️ AND THE BASE MUST BE POSITIVE. Growth from a LOSS to a smaller loss computes as a positive
 * percentage and growth from a loss to a profit computes as negative — both are arithmetic nonsense
 * dressed as a performance figure. A company whose prior-year EPS was negative gets no growth number,
 * which is the honest answer and the one Finviz's own blank cells also give.
 */
export function computeGrowth(currentTtm, priorTtm) {
  if (!currentTtm?.ok) return { ok: false, reason: 'no-current-ttm' };
  if (!priorTtm?.ok) return { ok: false, reason: 'no-prior-ttm' };
  const curEnd = Date.parse(`${currentTtm.endDate}T00:00:00Z`);
  const priEnd = Date.parse(`${priorTtm.endDate}T00:00:00Z`);
  const apart = (curEnd - priEnd) / DAY;
  // A 52/53-week calendar moves the year end by up to a week; anything further is a different gap.
  if (!(apart >= 350 && apart <= 380)) return { ok: false, reason: 'windows-not-one-year-apart', apart };
  const base = Number(priorTtm.value);
  if (!(base > 0)) return { ok: false, reason: 'non-positive-base' };
  return {
    ok: true,
    value: ((Number(currentTtm.value) - base) / base) * 100,
    from: priorTtm.endDate, to: currentTtm.endDate,
  };
}

/**
 * The trailing twelve months ENDING ONE YEAR BEFORE a given TTM window.
 *
 * ⚠️ BUILT BY EXCLUSION, THEN RE-VALIDATED BY computeTtm, so the prior window gets exactly the same
 * adjacency, duplicate and span checks as the current one rather than a looser copy of them. Passing
 * the quarters that end on or before the current window's START means the two cannot overlap by
 * construction — the failure mode that would otherwise produce a quiet, plausible, wrong growth rate.
 */
/**
 * THE MOST RECENT QUARTER AGAINST THE SAME QUARTER A YEAR EARLIER.
 *
 * ⚠️ "QoQ" ON EVERY SCREENER MEANS YEAR-AGO QUARTER, NOT THE PREVIOUS ONE, and the difference is not
 * pedantic — it is the whole reason the measure exists. A retailer's December against its September
 * is a seasonal artefact; its December against the previous December is a business result. Comparing
 * adjacent quarters would produce a number that moves with the calendar for most of the market.
 *
 * ⚠️ AND THE PAIR MUST BE A YEAR APART AND A QUARTER LONG EACH. The year-ago slot is matched by date
 * rather than by counting back four entries, because a filer with a missing quarter would otherwise
 * be compared against one five quarters back without anything noticing.
 */
export function computeQuarterYoY(facts) {
  const usable = (facts || [])
    .filter((f) => f && f.val != null && f.start && f.end)
    .filter((f) => isQuarterSpan(spanDays(f.start, f.end)))
    .sort((a, b) => String(b.end).localeCompare(String(a.end)));
  if (!usable.length) return { ok: false, reason: 'no-quarters' };
  const byEnd = new Map();
  for (const f of usable) if (!byEnd.has(f.end)) byEnd.set(f.end, f);
  const picked = [...byEnd.values()];
  const latest = picked[0];
  const latestMs = Date.parse(`${latest.end}T00:00:00Z`);
  const prior = picked.slice(1).find((f) => {
    const apart = (latestMs - Date.parse(`${f.end}T00:00:00Z`)) / DAY;
    return apart >= 350 && apart <= 380;
  });
  if (!prior) return { ok: false, reason: 'no-year-ago-quarter' };
  const base = Number(prior.val);
  if (!(base > 0)) return { ok: false, reason: 'non-positive-base' };
  return {
    ok: true,
    value: ((Number(latest.val) - base) / base) * 100,
    from: prior.end, to: latest.end,
  };
}

export function computePriorTtm(facts, currentTtm) {
  if (!currentTtm?.ok) return { ok: false, reason: 'no-current-ttm' };
  const cutoff = currentTtm.startDate;
  const earlier = (facts || []).filter((f) => f && f.end && String(f.end) < String(cutoff));
  if (!earlier.length) return { ok: false, reason: 'no-earlier-quarters' };
  return computeTtm(earlier);
}

/**
 * ⚠️ THE SAME FLOOR AS MIN_CREDIBLE_SHARES IN ticker-seo-view.mjs, AND DELIBERATELY NOT IMPORTED FROM
 * IT. This is the pure SEC layer; it does not reach up into a view module. verify-sec-xbrl-facts.mjs
 * asserts the two constants agree, so the duplication cannot drift in silence.
 */
export const MIN_CREDIBLE_SHARES_IMPLIED = 10000;

/**
 * IS THIS PER-SHARE FIGURE ARITHMETICALLY POSSIBLE BESIDE THE EARNINGS IT CLAIMS TO DIVIDE?
 *
 * ── ⚠️ THE DEFECT THIS EXISTS TO CATCH, MEASURED ON PRODUCTION 2026-12-17 ────
 *
 * /ticker/AOMC published "EPS (TTM) $5.05" and a P/E of 1.37 beside "net income −$31,011,378" for the
 * same twelve months. Both came out of this file and neither was an arithmetic bug:
 *
 *   · A 1-for-25 reverse split took effect 2026-10-28. The 10-Q filed five days later RESTATED the
 *     prior per-share periods onto the new basis — the September 2025 quarter went from −0.31 to −7.86.
 *   · The annual figure deriveFourthQuarter subtracts from is the FY2025 10-K's −1.10, filed
 *     2026-03-31 and therefore PRE-split.
 *   · Q4 = annual − (Q1+Q2+Q3) then mixes the two bases: −1.10 − (0.01 − 0.48 − 7.86) = +7.23. That
 *     "quarter" carries the sign of the restatement rather than the sign of the business, it swamps the
 *     three real loss quarters, and the trailing twelve months comes out POSITIVE.
 *
 * Dollar facts are immune — a split does not change net income — so net_income_ttm was right
 * throughout, which is precisely why the contradiction is visible and testable from stored data alone.
 *
 * ⚠️ AND IT IS NOT ONE SYMBOL. Measured market-wide when this was written: 227 securities published a
 * positive trailing EPS beside a trailing net loss — each therefore also publishing a P/E — and the
 * largest was an "EPS (TTM)" of $24,528,227.17.
 *
 * ── WHAT IS REFUSED, AND WHY EACH REFUSAL IS A CERTAINTY AND NOT A HEURISTIC ──
 *
 *   sign contradiction      EPS is net income divided by shares. us-gaap NetIncomeLoss is attributable
 *                           to the parent, and the only adjustment between it and the EPS numerator —
 *                           preferred dividends — SUBTRACTS. A loss can give a negative EPS and a profit
 *                           can give either sign, but A NET LOSS CANNOT PRODUCE A POSITIVE EPS. The
 *                           asymmetry is deliberate: the legitimate case (profit, negative EPS) is left
 *                           alone, because that is what a preferred dividend does.
 *   impossible denominator  |net income / EPS| is the share count the pair implies. Below
 *                           MIN_CREDIBLE_SHARES_IMPLIED that is not a listed company's share count, it
 *                           is the split factor showing through. Same floor, same reasoning as the
 *                           market-capitalisation gate.
 *
 * ⚠️ IT SUPPRESSES, IT DOES NOT CORRECT. Restating the per-share history onto one basis needs a split
 * factor, and a split factor is exactly what frames data does not carry — the same wall computeMarketCap
 * refuses to climb. Nothing in sec_xbrl_facts is touched, so the figure returns on its own once the
 * issuer files an annual report on the new basis.
 *
 * ⚠️ WHAT IT DOES NOT CATCH, STATED SO NOBODY READS MORE INTO A PASS. A per-share figure whose sign
 * agrees with earnings and whose implied count clears the floor still passes while being wrong by a
 * split factor — BBOT at −1,232.23 implies 139,205 shares. Separating those from a genuine high-priced
 * share needs the implied count compared against the cover-page count with a tolerance, which is a
 * judgement with a tunable number in it rather than an impossibility. Not done here on purpose.
 *
 * @returns {{ ok: true, reason? }} | {{ ok: false, reason }}
 */
export function checkPerShareAgainstEarnings(epsTtm, netIncomeTtm, opts = {}) {
  const floor = opts.minImpliedShares ?? MIN_CREDIBLE_SHARES_IMPLIED;
  if (!present(epsTtm)) return { ok: false, reason: 'no-eps' };
  // ⚠️ NO CROSS-CHECK AVAILABLE IS NOT A FAILURE. Refusing every EPS whose net income we happen to lack
  // would suppress figures there is no evidence against, which is the same error facing the other way.
  if (!present(netIncomeTtm)) return { ok: true, reason: 'no-earnings-cross-check' };
  const e = Number(epsTtm);
  const ni = Number(netIncomeTtm);
  // A reported zero is the rounding artefact of a tiny result, not a claim about the sign, and dividing
  // by it implies nothing about the share count.
  if (e === 0) return { ok: true, reason: 'eps-rounds-to-zero' };
  if (ni < 0 && e > 0) return { ok: false, reason: 'per-share-sign-contradicts-net-income' };
  if (Math.abs(ni / e) < floor) return { ok: false, reason: 'per-share-implies-impossible-share-count' };
  return { ok: true };
}

// ═══════════════════════════════════════════════════════════════════════════
//  THE WHOLE DERIVATION FOR ONE TICKER
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ MOVED HERE FROM fundamentals-ingest.mjs, WHICH OPENS A DATABASE AT IMPORT. This function is
// pure — facts in, numbers and reasons out — but living beside the ingest meant the verification suite
// could not import it without a DATABASE_URL, so the arithmetic behind every published margin, return,
// ratio and growth rate was the one part of the pipeline no assertion could reach. The ingest module
// re-exports it, so nothing that imports it from there has to change.
/**
 * Derive the published metrics for one ticker from its stored facts.
 *
 * @param facts  rows for ONE ticker, as stored
 * @param ctx    { price, priceDate, filerType }
 * @returns a fundamentals row plus a `reasons` map explaining every field that is null
 */
// Annual growth is a fiscal-year CAGR, NOT a TTM estimate. Require a contiguous
// series of complete, same-tag USD annual facts; a missing year or a changed
// reporting basis is unavailable rather than interpolated.
export function annualRevenueGrowth(facts, years, asOf) {
  if (![3, 5].includes(years)) return {value:null,endDate:null};
  const unavailable = {value:null,endDate:null};
  const validDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
  if (!validDate(asOf)) return unavailable;
  const annual = facts.filter(f=>f.concept==='fiscal:revenue' && f.kind==='duration' && f.source==='sec:xbrl-companyfacts')
    .map(f=>({...f,start:String(f.period_start).slice(0,10),end:String(f.period_end).slice(0,10)}))
    .sort((a,b)=>b.end.localeCompare(a.end));
  const series = annual.slice(0, years+1);
  if (series.length !== years+1 || !series.every(f=>validDate(f.start) && validDate(f.end) &&
    f.end<=asOf && f.taxonomy==='us-gaap' && f.unit==='USD' &&
    CONCEPTS.revenue.chain.includes(f.tag) && f.tag===series[0].tag &&
    typeof f.val==='number' && Number.isFinite(f.val) && f.val>=0 &&
    /^\d{10}-\d{2}-\d{6}$/.test(f.accn||'') &&
    spanDays(f.start,f.end)>=363 && spanDays(f.start,f.end)<=370)) return unavailable;
  // 52/53-week years and leap years are allowed; overlap, skipped periods and
  // stub years are not. The fiscal end must still be recent.
  if (spanDays(series[0].end,asOf)>550 || series[years].val<=0) return unavailable;
  for (let i=1;i<series.length;i++) {
    if (spanDays(series[i].end,series[i-1].start)!==1 ||
        spanDays(series[i].end,series[i-1].end)<364 ||
        spanDays(series[i].end,series[i-1].end)>371) return unavailable;
  }
  const value = 100*(Math.pow(series[0].val/series[years].val,1/years)-1);
  return Number.isFinite(value)?{value,endDate:series[0].end}:unavailable;
}

export function deriveFundamentals(facts, ctx = {}) {
  const byConcept = new Map();
  for (const f of facts) {
    if (!byConcept.has(f.concept)) byConcept.set(f.concept, []);
    byConcept.get(f.concept).push(f);
  }
  const quarters = (k) => (byConcept.get(k) || [])
    .filter((f) => f.kind === 'duration' && f.period_start)
    .map((f) => ({ start: String(f.period_start).slice(0, 10), end: String(f.period_end).slice(0, 10), val: Number(f.val), accn: f.accn, tag: f.tag }));
  const newestInstant = (k) => {
    const rows = (byConcept.get(k) || []).filter((f) => f.kind === 'instant')
      .sort((a, b) => String(b.period_end).localeCompare(String(a.period_end)));
    return rows[0] || null;
  };
  const newestAnnual = (k) => {
    const rows = (byConcept.get(k) || []).filter((f) => f.kind === 'duration')
      .sort((a, b) => String(b.period_end).localeCompare(String(a.period_end)));
    return rows[0] || null;
  };

  const reasons = {};
  const ttmOf = (k) => {
    const qs = quarters(k);
    const r = computeTtm(qs);
    const latestQuarter = qs.reduce((end,q)=>q.end>end?q.end:end,'');
    // A filed twelve-month fiscal year is itself a trailing twelve months.
    // This is essential for annual-only reporters; do not manufacture quarters.
    // A newer quarter, however, makes an older fiscal year no longer the TTM.
    const annual = newestAnnual('annual:'+k);
    if (annual) {
      const end = String(annual.period_end).slice(0,10);
      const start = String(annual.period_start).slice(0,10);
      const asOf = ctx.asOf || new Date().toISOString().slice(0,10);
      if ((!r.ok || r.endDate < end) && end >= latestQuarter && end <= asOf &&
          spanDays(end,asOf) <= 550 && annual.val != null && Number.isFinite(Number(annual.val)) &&
          validateDuration({start,end},'annual').ok) {
        return {ok:true,value:Number(annual.val),startDate:start,endDate:end,
          periods:[{start,end,val:Number(annual.val),accn:annual.accn,tag:annual.tag}],spanDays:spanDays(start,end)};
      }
    }
    if (!r.ok) reasons[`${k}Ttm`] = r.reason;
    return r;
  };

  const revTtm = ttmOf('revenue');
  const niTtm = ttmOf('netIncome');
  const oiTtm = ttmOf('operatingIncome');
  // ⚠️ GATED HERE, BEFORE ANYTHING DOWNSTREAM SEES THEM, so the published EPS, the P/E built on it and
  // the TTM growth pair derived from it all withhold together. Gating at the row-write instead would
  // have left computePe dividing a price by a figure this function had already disowned — a P/E of 1.37
  // on a company losing $31M, which is the exact shape of what reached production. See
  // checkPerShareAgainstEarnings for the mechanism and for what the two refusals do and do not cover.
  const epsDilutedRaw = ttmOf('epsDiluted');
  const epsBasicRaw = ttmOf('epsBasic');
  const earningsFor = eps=>eps.ok && niTtm.ok && eps.startDate===niTtm.startDate && eps.endDate===niTtm.endDate ? niTtm.value : null;
  const dilutedGate = checkPerShareAgainstEarnings(
    epsDilutedRaw.ok ? epsDilutedRaw.value : null, earningsFor(epsDilutedRaw));
  const basicGate = checkPerShareAgainstEarnings(
    epsBasicRaw.ok ? epsBasicRaw.value : null, earningsFor(epsBasicRaw));
  const epsDilutedTtm = epsDilutedRaw.ok && !dilutedGate.ok
    ? { ok: false, reason: dilutedGate.reason } : epsDilutedRaw;
  const epsBasicTtm = epsBasicRaw.ok && !basicGate.ok
    ? { ok: false, reason: basicGate.reason } : epsBasicRaw;
  if (!epsDilutedTtm.ok) reasons.epsDilutedTtm = epsDilutedTtm.reason;
  if (!epsBasicTtm.ok) reasons.epsBasicTtm = epsBasicTtm.reason;

  const grossProfitTtm = ttmOf('grossProfit');
  const costOfRevenueTtm = ttmOf('costOfRevenue');

  const shares = newestInstant('sharesOutstanding');
  const assets = newestInstant('assets');
  const liabilities = newestInstant('liabilities');
  const equity = newestInstant('equity');
  const cash = newestInstant('cash');
  const assetsCurrent = newestInstant('assetsCurrent');
  const liabilitiesCurrent = newestInstant('liabilitiesCurrent');
  const inventory = newestInstant('inventory');
  const debtNoncurrent = newestInstant('debtNoncurrent');
  const debtCurrent = newestInstant('debtCurrent');
  const ocf = newestAnnual('operatingCashFlow');
  const capex = newestAnnual('capex');

  const filerType = ctx.filerType || null;
  const mcap = computeMarketCap({
    price: ctx.price,
    priceDate: ctx.priceDate,
    shares: shares ? Number(shares.val) : null,
    sharesAsOf: shares ? String(shares.period_end).slice(0, 10) : null,
    filesDomestic: filerType === 'domestic',
    filesForeign: filerType === 'foreign',
  });
  if (!mcap.ok) reasons.marketCap = mcap.reason;

  // ⚠️ P/E USES THE TTM OF THE DECLARED BASIS, never a quarterly figure and never the other basis.
  const peBasisTtm = PE_EPS_BASIS === 'epsDiluted' ? epsDilutedTtm : epsBasicTtm;
  const pe = computePe({ price: ctx.price, epsTtm: peBasisTtm.ok ? peBasisTtm.value : null });
  if (!pe.ok) reasons.pe = pe.reason;

  const fcf = computeFreeCashFlow({
    operatingCashFlow: ocf ? Number(ocf.val) : null,
    capex: capex && ocf && String(capex.period_end).slice(0,10) === String(ocf.period_end).slice(0,10) && String(capex.period_start).slice(0,10) === String(ocf.period_start).slice(0,10) ? Number(capex.val) : null,
  });

  // P/FCF uses the most recent matched *reported fiscal year*, not the EPS TTM
  // date. Preserve original FCF semantics; publish its valuation basis only if
  // both inputs are complete annual facts and not stale or future-dated.
  const asOf = ctx.asOf || new Date().toISOString().slice(0,10);
  const fcfEnd = ocf && String(ocf.period_end).slice(0,10);
  const fcfStart = ocf && String(ocf.period_start).slice(0,10);
  const verifiedFiscal = (k, selected) => selected && facts.some(f =>
    f.concept==='fiscal:'+k && f.source==='sec:xbrl-companyfacts' &&
    f.kind==='duration' && f.unit==='USD' && f.taxonomy==='us-gaap' &&
    f.tag===selected.tag && f.period_start===selected.period_start &&
    f.period_end===selected.period_end && f.val===selected.val);
  const fcfFiscalYearEnd = verifiedFiscal('operatingCashFlow',ocf) && verifiedFiscal('capex',capex) && fcf.ok && fcfEnd <= asOf &&
    spanDays(fcfEnd,asOf)>=0 && spanDays(fcfEnd,asOf)<=550 &&
    spanDays(fcfStart,fcfEnd)>=363 && spanDays(fcfStart,fcfEnd)<=370 ? fcfEnd : null;
  const growth3 = annualRevenueGrowth(facts,3,asOf);
  const growth5 = annualRevenueGrowth(facts,5,asOf);

  // ── MARGINS ────────────────────────────────────────────────────────────────
  //
  // ⚠️ ALL THREE ARE TTM OVER TTM, never a quarter over a year. Mixing the periods produces a margin
  // four times too small and nothing downstream could tell, because the result is still a plausible
  // percentage. Each numerator here is the twelve-month figure whose window computeTtm already
  // validated for adjacency and span, and the denominator is the revenue TTM from that same engine.
  //
  // ⚠️ GROSS PROFIT PREFERS THE REPORTED FACT. `revenue - cost` is only used when the filer reported a
  // cost of revenue and no GrossProfit, and `grossProfitBasis` records which answered, because the two
  // are not interchangeable for a filer that reports anything between the two lines.
  let grossProfitValue = null, grossProfitBasis = null;
  if (grossProfitTtm.ok) {
    grossProfitValue = grossProfitTtm.value; grossProfitBasis = 'reported';
  } else if (revTtm.ok && costOfRevenueTtm.ok && revTtm.startDate === costOfRevenueTtm.startDate && revTtm.endDate === costOfRevenueTtm.endDate) {
    grossProfitValue = revTtm.value - costOfRevenueTtm.value; grossProfitBasis = 'revenue-less-cost';
  } else {
    reasons.grossProfit = grossProfitTtm.reason || 'no-gross-profit-or-cost';
  }

  const sameWindow = (a,b) => a.ok && b.ok && a.startDate === b.startDate && a.endDate === b.endDate;
  const grossAligned = grossProfitBasis === 'reported' ? sameWindow(grossProfitTtm,revTtm) : sameWindow(costOfRevenueTtm,revTtm);
  const grossMargin = computePercentOf(grossAligned ? grossProfitValue : null, revTtm.ok ? revTtm.value : null);
  if (!grossMargin.ok) reasons.grossMargin = grossMargin.reason;
  const operMargin = computePercentOf(sameWindow(oiTtm,revTtm) ? oiTtm.value : null, revTtm.ok ? revTtm.value : null);
  if (!operMargin.ok) reasons.operMargin = operMargin.reason;
  const netMargin = computePercentOf(sameWindow(niTtm,revTtm) ? niTtm.value : null, revTtm.ok ? revTtm.value : null);
  if (!netMargin.ok) reasons.netMargin = netMargin.reason;

  // ── RETURNS ────────────────────────────────────────────────────────────────
  //
  // ⚠️ ENDING BALANCE, NOT AVERAGE, AND THE PRODUCT MUST SAY SO. Textbook ROE divides by AVERAGE equity
  // over the period; we hold one instant frame per balance-sheet concept, so an average is not
  // available without a second instant we do not fetch. Ending-balance ROE is a standard, widely
  // published convention — it is what the ratio is called on most screeners — but it differs from the
  // average-balance version for a company whose equity moved sharply, so RETURNS_BASIS travels with it
  // to the UI rather than being folded away here.
  const roe = computePercentOf(niTtm.ok ? niTtm.value : null, equity ? Number(equity.val) : null);
  if (!roe.ok) reasons.roe = roe.reason;
  const roa = computePercentOf(niTtm.ok ? niTtm.value : null, assets ? Number(assets.val) : null);
  if (!roa.ok) reasons.roa = roa.reason;

  // ── LIQUIDITY AND LEVERAGE ─────────────────────────────────────────────────
  const currentRatio = computeRatio(
    assetsCurrent ? Number(assetsCurrent.val) : null,
    liabilitiesCurrent ? Number(liabilitiesCurrent.val) : null);
  if (!currentRatio.ok) reasons.currentRatio = currentRatio.reason;

  // ⚠️ AN ABSENT INVENTORY IS NOT A ZERO INVENTORY, with one exception that the data itself settles:
  // a filer presenting a CLASSIFIED balance sheet (it reported current assets) and no InventoryNet tag
  // is a service business holding none, which is why the quick ratio is allowed to proceed there. A
  // filer with no classified balance sheet at all gets no quick ratio, because it already gets no
  // current ratio — the denominator is missing, not the inventory.
  const quickAssets = assetsCurrent
    ? Number(assetsCurrent.val) - (inventory ? Number(inventory.val) : 0)
    : null;
  const quickRatio = computeRatio(quickAssets, liabilitiesCurrent ? Number(liabilitiesCurrent.val) : null);
  if (!quickRatio.ok) reasons.quickRatio = quickRatio.reason;

  const totalDebt = computeTotalDebt({
    noncurrent: debtNoncurrent ? Number(debtNoncurrent.val) : null,
    noncurrentTag: debtNoncurrent ? debtNoncurrent.tag : null,
    current: debtCurrent ? Number(debtCurrent.val) : null,
  });
  if (!totalDebt.ok) reasons.totalDebt = totalDebt.reason;

  const debtEquity = computeRatio(
    totalDebt.ok ? totalDebt.value : null, equity ? Number(equity.val) : null);
  if (!debtEquity.ok) reasons.debtEquity = debtEquity.reason;

  // ⚠️ LONG-TERM DEBT / EQUITY IS PUBLISHED ONLY WHEN THE LONG-TERM HALF IS SEPARATELY KNOWN. When the
  // inclusive `LongTermDebt` tag answered, its current portion is folded in and cannot be removed, so
  // the long-term-only ratio would silently be the total-debt ratio under another name.
  const ltDebtEquity = (totalDebt.ok && totalDebt.basis === 'noncurrent+current')
    ? computeRatio(debtNoncurrent ? Number(debtNoncurrent.val) : null, equity ? Number(equity.val) : null)
    : { ok: false, reason: 'long-term-portion-not-separable' };
  if (!ltDebtEquity.ok) reasons.ltDebtEquity = ltDebtEquity.reason;

  // ── GROWTH ─────────────────────────────────────────────────────────────────
  //
  // Year-over-year, TTM against the TTM ending a year earlier. computePriorTtm builds the earlier
  // window by exclusion and re-validates it through the same engine, and computeGrowth refuses a pair
  // that is not actually a year apart or whose base is not positive.
  const revPrior = computePriorTtm(quarters('revenue'), revTtm);
  const revGrowthTtm = computeGrowth(revTtm, revPrior);
  if (!revGrowthTtm.ok) reasons.revGrowthTtm = revGrowthTtm.reason;
  const epsPrior = computePriorTtm(quarters('epsDiluted'), epsDilutedTtm);
  const epsGrowthTtm = computeGrowth(epsDilutedTtm, epsPrior);
  if (!epsGrowthTtm.ok) reasons.epsGrowthTtm = epsGrowthTtm.reason;

  // ⚠️ THE QUARTERLY PAIR, WHICH IS A DIFFERENT MEASURE FROM THE TTM PAIR ABOVE. The Screener offers
  // both and they answer different questions: the TTM pair smooths a year, the quarterly pair is the
  // most recent result against the comparable one. Both were previously filled by the retired
  // provider; the quarters needed for the second are already in hand, so it is derived rather than
  // switched off.
  const salesGrowthQoq = computeQuarterYoY(quarters('revenue'));
  if (!salesGrowthQoq.ok) reasons.salesGrowthQoq = salesGrowthQoq.reason;
  const epsGrowthQoq = computeQuarterYoY(quarters('epsDiluted'));
  if (!epsGrowthQoq.ok) reasons.epsGrowthQoq = epsGrowthQoq.reason;
  if (!fcf.ok) reasons.freeCashFlow = fcf.reason;

  return {
    ...deriveFiscalQuality(facts,ctx.asOf||new Date().toISOString().slice(0,10)),
    revenueTtm: revTtm.ok ? revTtm.value : null,
    netIncomeTtm: niTtm.ok ? niTtm.value : null,
    operatingIncomeTtm: oiTtm.ok ? oiTtm.value : null,
    epsDilutedTtm: epsDilutedTtm.ok ? epsDilutedTtm.value : null,
    epsBasicTtm: epsBasicTtm.ok ? epsBasicTtm.value : null,
    sharesOutstanding: shares ? Number(shares.val) : null,
    sharesAsOf: shares ? String(shares.period_end).slice(0, 10) : null,
    assets: assets ? Number(assets.val) : null,
    liabilities: liabilities ? Number(liabilities.val) : null,
    equity: equity ? Number(equity.val) : null,
    cash: cash ? Number(cash.val) : null,
    cashTag: cash ? cash.tag : null,
    assetsCurrent: assetsCurrent ? Number(assetsCurrent.val) : null,
    liabilitiesCurrent: liabilitiesCurrent ? Number(liabilitiesCurrent.val) : null,
    inventory: inventory ? Number(inventory.val) : null,
    operatingCashFlow: ocf ? Number(ocf.val) : null,
    capex: capex ? Number(capex.val) : null,
    freeCashFlow: fcf.ok ? fcf.value : null,
    fcfFiscalYearEnd,
    salesGrowth3y: growth3.value, salesGrowth5y: growth5.value,
    revenueFiscalYearEnd: growth3.endDate ?? growth5.endDate,
    // Derived surface. Every one of these is null unless its own inputs were present and valid.
    grossProfitTtm: grossProfitValue,
    grossProfitBasis,
    grossMargin: grossMargin.ok ? grossMargin.value : null,
    operMargin: operMargin.ok ? operMargin.value : null,
    netMargin: netMargin.ok ? netMargin.value : null,
    roe: roe.ok ? roe.value : null,
    roa: roa.ok ? roa.value : null,
    currentRatio: currentRatio.ok ? currentRatio.value : null,
    quickRatio: quickRatio.ok ? quickRatio.value : null,
    totalDebt: totalDebt.ok ? totalDebt.value : null,
    totalDebtBasis: totalDebt.ok ? totalDebt.basis : null,
    debtEquity: debtEquity.ok ? debtEquity.value : null,
    ltDebtEquity: ltDebtEquity.ok ? ltDebtEquity.value : null,
    revGrowthTtm: revGrowthTtm.ok ? revGrowthTtm.value : null,
    epsGrowthTtm: epsGrowthTtm.ok ? epsGrowthTtm.value : null,
    salesGrowthQoq: salesGrowthQoq.ok ? salesGrowthQoq.value : null,
    epsGrowthQoq: epsGrowthQoq.ok ? epsGrowthQoq.value : null,
    marketCap: mcap.ok ? mcap.value : null,
    pe: pe.ok ? pe.value : null,
    peBasis: pe.ok ? pe.basis : null,
    ttmEndDate: peBasisTtm.ok ? peBasisTtm.endDate : (revTtm.ok ? revTtm.endDate : null),
    reasons,
  };
}

export { CONCEPTS, DURATION, INSTANT };
