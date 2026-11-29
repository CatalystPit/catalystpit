// ── WHEN A JOB'S SILENCE STOPS BEING FORGIVEN ───────────────────────────────
//
// ⚠️ A PURE MODULE, BECAUSE job-heartbeat.js OPENS A DATABASE AT IMPORT. This rule decides whether
// health goes red, and the arithmetic behind it has to be reachable by a suite that does not have a
// DATABASE_URL — otherwise the one function that says "this job is broken" is the one nobody can
// test. Same reason deriveFundamentals was moved out of the SEC ingest.

/** How long after a job enters tracking its never-having-run stops being excused. */
export const NEVER_RAN_GRACE_HOURS = 24;

/**
 * Has a job that has NEVER reported a heartbeat been silent long enough to count as broken?
 *
 * ⚠️ THE HOLE THIS CLOSES. A job with no heartbeat reported state 'never', and 'never' was kept out
 * of the failing set so a newly tracked job would not cry wolf on the day it shipped. That
 * exclusion had no expiry, so a job that never worked once stayed benign forever — identical, from
 * the outside, to one that shipped an hour ago. stripe-webhook and clerk-webhook sat in that list
 * for months and taught readers to skim past it, which is the same habit that let a nightly cron
 * call a disabled function for 59 consecutive nights while logging success.
 *
 * ⚠️ THE BUDGET IS THE JOB'S OWN CADENCE PLUS A DAY, NOT A FLAT TIMEOUT. A job tracked an hour ago
 * has missed nothing. A weekly job has not missed anything after a day either, and calling it late
 * would replace a blind spot with a false alarm — which is how a monitor earns the habit of being
 * ignored in the first place.
 *
 * ⚠️ AND AN EVENT-DRIVEN JOB IS EXEMPT. "No customer has subscribed yet" is the honest reading of
 * an empty stripe-webhook clock; it carries no cadence to measure against and never will.
 */
export function neverRanIsLate(job, now = new Date()) {
  if (!job || job.eventDriven) return false;
  if (!job.trackedSince) return false;
  const since = Date.parse(`${job.trackedSince}T00:00:00Z`);
  if (!Number.isFinite(since)) return false;
  const budgetMs = ((job.maxAgeHours ?? 26) + NEVER_RAN_GRACE_HOURS) * 3_600_000;
  return now.getTime() - since > budgetMs;
}
