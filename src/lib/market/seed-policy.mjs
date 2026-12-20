// WHAT A FAILED VENDOR CALL MEANS, AND WHAT A SEEDING PASS SHOULD BE CALLED. No I/O, no database.
//
// ⚠️ SEPARATED FROM eod-append.mjs SO IT CAN BE TESTED WITHOUT A CONNECTION STRING. The rules here are
// pure policy — a lookup table and two classifiers — and keeping them beside the queue meant a unit
// test had to import db.js, which throws at module load with no DATABASE_URL. A test that needs a
// database to check a lookup table is a test that will be run less often than it should be.
//
// ⚠️ AND THE VERDICT CLASSIFIER LIVES HERE RATHER THAN BEING RESTATED IN THE SUITE. The first version
// of the test carried its own copy of the outcome rule, which would have agreed with itself for ever
// while the real rule drifted. Same argument as the staleness policy and the stale-candles builder.
//
// ── ⚠️ THE DEFECT THIS FILE EXISTS FOR ──────────────────────────────────────
//
// tiingo.mjs returns a STRUCTURED refusal rather than throwing, and seedTicker turned every
// `ok: false` into "the vendor has no such symbol" — which carries a thirty-day backoff. Reproduced
// with 25 requests per failure type: not-found, timeout, network, http, entitlement and
// not-configured all produced the same verdict. So a six-second timeout exiled a symbol for a month,
// and an environment with no API key wrote off every candidate in the queue while the pass reported
// the vendor correctly refusing unknown symbols.
//
// Only a 404 is a statement about the SYMBOL. Everything else is a statement about the REQUEST.

/** Candidates examined per pass. Each costs at most two vendor requests, three for a dotted symbol. */
export const SEED_BATCH = 25;
/** How recent the vendor's own coverage must be before we believe a symbol is trading. */
export const SEED_FRESHNESS_DAYS = 10;
/** How much history to seed. 253 sessions is the longest technical reader; two years covers it. */
export const SEED_LOOKBACK_DAYS = 760;

/**
 * How long before a candidate with this outcome is worth asking about again.
 *
 * ⚠️ THIRTY DAYS IS RESERVED FOR AN ANSWER ABOUT THE SYMBOL. A symbol the vendor has never heard of is
 * settled for a month; a request that timed out is settled for a day. Conflating them either hammers
 * dead symbols daily or abandons live ones after one bad afternoon — and it was the second.
 *
 * ⚠️ AND NOTHING IS PERMANENT. An unknown symbol may be an S-1 filer that lists next week, and a
 * retired one may be relisted. Thirty days is long enough that 3,980 dead candidates cost ~130
 * requests a day between them, and short enough that nothing is written off for ever.
 */
export const SEED_BACKOFF_DAYS = Object.freeze({
  seeded: 365,          // it has candles now; it leaves the queue on its own
  unknown: 30,          // the vendor answered 404: there is no such symbol
  retired: 30,          // the vendor's coverage ended long before the current session
  nobars: 7,            // known and current, but the window returned nothing
  entitlement: 7,       // the vendor answered 403: our plan does not cover this symbol
  vendor_error: 1,      // a timeout, a network failure or a 5xx — nothing about the symbol
  unconfigured: 1,      // no API key in this environment — nothing about the symbol either
});

// ⚠️ THE DEFAULT IS THE SHORT ONE. An outcome nobody has classified must not inherit a thirty-day
// penalty, because the only way to earn thirty days is for the vendor to have ANSWERED.
export const backoffFor = (outcome) => SEED_BACKOFF_DAYS[outcome] ?? 1;

/** reason → class, for every reason tiingo.mjs can return. */
const SEED_FAILURE_CLASS = Object.freeze({
  'not-found': 'unknown',        // 404 — the vendor has no such symbol. The one confirmed answer.
  entitlement: 'entitlement',    // 403 — the symbol may exist; we are not entitled to it.
  http: 'vendor_error',          // any other non-2xx: the vendor's problem, not the symbol's
  timeout: 'vendor_error',
  network: 'vendor_error',
  'not-configured': 'unconfigured',
});

/**
 * Which kind of failure is this vendor refusal?
 *
 * @param {string|null} reason the `reason` field tiingo.mjs returns on a failed call.
 * @param {number|null} status its HTTP status, where there was one.
 * @returns {'unknown'|'entitlement'|'vendor_error'|'unconfigured'}
 */
export function classifySeedFailure(reason, status = null) {
  const known = SEED_FAILURE_CLASS[String(reason ?? '')];
  if (known) return known;
  // ⚠️ AN UNRECOGNISED REASON FALLS BACK TO THE STATUS, AND THEN TO THE SAFE ANSWER. A reason added
  // to tiingo.mjs later must not silently acquire a thirty-day backoff by defaulting to `unknown`.
  if (Number(status) === 404) return 'unknown';
  if (Number(status) === 403) return 'entitlement';
  return 'vendor_error';
}

/** Outcomes where the vendor answered about the symbol itself. */
export const SEED_REFUSALS = Object.freeze(['unknown', 'retired', 'nobars']);
/** Outcomes where no answer arrived at all. */
export const SEED_FAILURES = Object.freeze(['entitlement', 'vendor_error', 'unconfigured']);

/**
 * What should this pass be called?
 *
 * ⚠️ SIX OUTCOMES, BECAUSE "IT DID NOT WORK" COVERS CASES THAT NEED OPPOSITE RESPONSES:
 *
 *   idle         no candidate exists at all. Healthy.
 *   deferred     candidates exist but every one is inside its retry window. Healthy — and NOT idle,
 *                which is what it used to report: "nothing to do" while 3,980 symbols waited.
 *   seeded       at least one symbol gained its history. Healthy.
 *   refused      every attempt was the vendor correctly saying no. Healthy, and those symbols now
 *                cost nothing for a month.
 *   partial      refusals mixed with failures. Healthy; the failures retry tomorrow.
 *   vendor_down  EVERY attempt failed without an answer and not one was a refusal. NOT healthy.
 */
export function classifySeedPass(counts) {
  const c = counts || {};
  const refusals = SEED_REFUSALS.reduce((n, k) => n + (Number(c[k]) || 0), 0);
  const failures = SEED_FAILURES.reduce((n, k) => n + (Number(c[k]) || 0), 0);
  const outcome = !Number(c.examined) ? (Number(c.waiting) ? 'deferred' : 'idle')
    : Number(c.seeded) ? 'seeded'
      : failures && !refusals ? 'vendor_down'
        : failures ? 'partial'
          : 'refused';
  return { outcome, refusals, failures, ok: outcome !== 'vendor_down' };
}

/** One line for a log or a heartbeat note: what the pass did, in the words of its outcome. */
export function seedNote(r) {
  if (!r) return 'not run';
  // ⚠️ TWO OUTCOMES THE PASS ITSELF CANNOT PRODUCE, because they describe it not running. `threw` is an
  // exception out of the pass — a database error or a bug in the queue, which is at least as likely to
  // be ours as the vendor's — and `skipped` is the append having needed the whole invocation. Both are
  // recorded rather than leaving yesterday's verdict standing in for a check that never happened.
  if (r.outcome === 'threw') return `seeding threw: ${String(r.reason || 'no reason').slice(0, 120)}`;
  if (r.outcome === 'skipped') return `not attempted — ${r.reason || 'no budget left'}`;
  if (r.outcome === 'idle') return 'no symbol is waiting for a first bar';
  if (r.outcome === 'deferred') return `${r.waiting} waiting, all inside their retry window`;
  const parts = [`${r.seeded}/${r.examined} seeded`, `${r.rowsWritten} rows`, `${r.requests} vendor requests`];
  for (const k of ['unknown', 'retired', 'nobars', 'entitlement', 'vendor_error', 'unconfigured']) {
    if (r[k]) parts.push(`${r[k]} ${k.replace('_', ' ')}`);
  }
  if (r.budgetExhausted) parts.push(`${r.queued - r.examined} left for the next pass`);
  return `${r.outcome}: ${parts.join(' · ')}`;
}

// Prioritize missing history for securities the screener can already classify.
// This is queue ordering only, not evidence that a listing is trading or that
// Tiingo covers it. Least-recently-attempted ordering stays first.
export const SEED_PRIORITY_SQL = `case
  when lower(coalesce(s.asset_type,'')) in ('stock','etf') and nullif(trim(s.exchange),'') is not null then 2
  when lower(coalesce(s.asset_type,'')) in ('stock','etf') then 1
  else 0 end`;
