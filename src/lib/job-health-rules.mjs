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
  // ⚠️ ON THE JOB'S OWN CLOCK HERE TOO, OR THIS RULE REOPENS THE HOLE THE OTHER ONE CLOSED. A
  // session-only job tracked on a Friday evening would otherwise exhaust a 27-hour wall-clock grace
  // on Saturday night — inside a weekend it was never scheduled to run in — and alarm for a run it
  // could not have made. Counted in hours its cron can fire in, the grace means what it says.
  // activeMsBetween is plain elapsed time for the jobs with no window, which is all but one.
  return activeMsBetween(since, now.getTime(), job.activeWindow ?? null) > budgetMs;
}

// ── SILENCE IS MEASURED ON THE JOB'S OWN CLOCK ──────────────────────────────
//
// ⚠️ THE SECOND BLIND SPOT, AND IT FIRED EVERY MONDAY MORNING. `alerts` runs `*/5 13-21 * * 1-5`.
// Its longest LEGITIMATE silence is Friday 21:55 → Monday 13:00 — 63.1 hours — against a 24-hour
// budget, so it was reported as a production outage for roughly a day and a half of every week.
// The existing excuse, `weekdaysOnly`, only asked "is today Saturday or Sunday", which is a
// different question from "has this job missed a run it was scheduled to make"; the exemption
// lapsed at midnight on Monday while the next firing was still thirteen hours away.
//
// Measured on 2026-11-30 at 11:49 UTC: `alerts` last succeeded Friday 21:55, last_polled_at equal
// to last_success_at — it was never invoked, because it was never due. /api/health was red and the
// pipeline suite failed on it, and a monitor that is red for a correct reason is a monitor people
// learn to close. It is the same lesson as `never` being benign forever, in the other direction:
// a false alarm and a blind spot cost the same thing, which is attention.
//
// So the budget counts only the hours the job's cron can actually fire in. `alerts` gets THREE such
// hours instead of a flat twenty-four — a genuine stall now shows up the same session rather than
// the next day — and the weekend costs it nothing.

// ── A JOB CAN BE FAILING LONG BEFORE IT IS LATE ─────────────────────────────
//
// ⚠️ THE THIRD BLIND SPOT, AND THE START BEAT MADE IT VISIBLE WITHIN A DAY. `failing` was computed
// as `j.eventDriven && failures > 0`, so a NON-event-driven job's consecutive failures were not
// read at all — it was judged only on how old its last success was. Measured on 2026-11-30 at
// 13:48, with the institutions start beat one hour old:
//
//   institutions: state=ok failures=1 age=5.7h note=started
//
// An hourly job that dies on every run accumulates a failure an hour and keeps reporting `ok` until
// its 26-hour silence budget expires — more than a day of a known-broken job looking healthy. The
// clock-before-work beat is what makes the count mean something: a run that completes resets it to
// zero, so a streak is exactly "this many consecutive runs did not finish".
/**
 * How many consecutive unfinished runs before a job is reported as failing.
 *
 * ⚠️ NOT ONE. A start beat means a run IN FLIGHT legitimately shows 1, and a job slower than the
 * gap to its next firing can show 2. Three consecutive runs that never completed is not a
 * coincidence, and at hourly cadence it is three hours rather than twenty-six.
 */
export const FAILING_STREAK = 3;

/** Is this job failing on its runs, as opposed to merely quiet? */
export function jobIsFailing(job, consecutiveFailures) {
  const n = Number(consecutiveFailures ?? 0);
  if (!Number.isFinite(n) || n <= 0) return false;
  // An event-driven job has no schedule to miss, so its ONLY health signal is whether its runs
  // worked — a single failure counts, and it has no start beat to inflate the number.
  return job?.eventDriven ? n > 0 : n >= FAILING_STREAK;
}

/** Hours a job is expected to be running: UTC weekdays (0=Sun) and a [fromHour, toHour) UTC range. */
export const WEEKDAY_SESSION = { days: [1, 2, 3, 4, 5], fromHour: 13, toHour: 22 };

/** Is `now` inside the window? A job with no window is always active. */
export function inActiveWindow(window, now = new Date()) {
  if (!window) return true;
  const days = window.days ?? [0, 1, 2, 3, 4, 5, 6];
  if (!days.includes(now.getUTCDay())) return false;
  const h = now.getUTCHours() + now.getUTCMinutes() / 60;
  return h >= Number(window.fromHour ?? 0) && h < Number(window.toHour ?? 24);
}

/**
 * Milliseconds between two instants that fall inside the window — "active time".
 *
 * Computed day by day rather than by stepping a clock, so a job dead for a month costs thirty
 * iterations. A job with no window gets plain elapsed time, which is every job but two.
 */
export function activeMsBetween(startMs, endMs, window) {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
  if (!window) return endMs - startMs;
  const days = new Set(window.days ?? [0, 1, 2, 3, 4, 5, 6]);
  const from = Number(window.fromHour ?? 0) * 3_600_000;
  const to = Number(window.toHour ?? 24) * 3_600_000;
  const d0 = new Date(startMs);
  let cursor = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate());
  let total = 0;
  for (let guard = 0; cursor < endMs && guard < 4000; guard++, cursor += 86_400_000) {
    if (!days.has(new Date(cursor).getUTCDay())) continue;
    const s = Math.max(startMs, cursor + from);
    const e = Math.min(endMs, cursor + to);
    if (e > s) total += e - s;
  }
  return total;
}

/**
 * How long this job has been silent, counted on its own clock, in hours.
 *
 * `windowed` tells a reader why the number is smaller than the wall clock, so "61.9h ago" and
 * "0.0h of session time" can both be shown and neither looks like a bug.
 */
export function jobSilence(job, lastSuccessMs, now = new Date()) {
  const window = job?.activeWindow ?? null;
  const ms = activeMsBetween(lastSuccessMs, now.getTime(), window);
  return { hours: Math.round((ms / 3_600_000) * 10) / 10, windowed: !!window };
}

/**
 * Has a job that HAS run before gone quiet for longer than its budget allows?
 *
 * ⚠️ AN EVENT-DRIVEN JOB IS NEVER LATE. It has no schedule to miss, so age carries no information
 * about its health — a quiet week is a quiet market. It is judged on whether its runs failed.
 */
export function jobIsLate(job, lastSuccessMs, now = new Date()) {
  if (!job || job.eventDriven) return false;
  if (!Number.isFinite(lastSuccessMs)) return false;   // never ran — neverRanIsLate owns that case
  const budget = Number(job.maxAgeHours);
  if (!Number.isFinite(budget) || budget <= 0) return false;
  return jobSilence(job, lastSuccessMs, now).hours > budget;
}
