import { sql } from 'drizzle-orm';
import { db } from './db.js';

// JOB HEARTBEATS — "did this clock actually tick", recorded where we already record it.
//
// ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
//
// Every news feed already writes last_success_at to `feed_state`, so "is the wire alive" has had a
// one-query answer for a long time. The STRUCTURED ingest jobs — Form 4, 8-K, Congress, 13F,
// quotes, Consensus, alerts — wrote nothing of the kind. Their liveness could only be inferred
// from the freshness of the rows they produce, and that inference silently breaks every weekend
// and every holiday: SEC publishes nothing on a Sunday, so "newest filing is 3 days old" is
// indistinguishable from "the job has been throwing for 3 days". Proving the difference meant
// fetching EDGAR by hand and comparing, which is what this file removes the need to do.
//
// ── WHY NOT A NEW TABLE ─────────────────────────────────────────────────────
//
// `feed_state` already stores exactly these columns — last_polled_at, last_success_at, last_status,
// consecutive_failures, events_seen, note — and /api/health already exists to read them. A second
// table would mean two half-answers to one question. Job rows are namespaced `job:<name>` so they
// are trivially separable from the RSS/API feeds that share the table, and nothing that reads feed
// rows has to learn about jobs.
//
// ── THE CONTRACT ────────────────────────────────────────────────────────────
//
// A heartbeat records that the job RAN AND SUCCEEDED, not that it found anything. `seen: 0` is a
// perfectly healthy Sunday. Recording success on a run that inserted nothing is the entire point:
// it separates "no new filings exist" from "we stopped asking".
//
// ⚠️ A HEARTBEAT MUST NEVER FAIL ITS JOB. It is bookkeeping — if the write throws, the ingest it
// describes has already done the real work, and losing a timestamp must not turn a successful run
// into a 500. Every call swallows its own error and says so in the log.

/** `job:` so a heartbeat can never collide with a feed key in the same table. */
export const jobKey = (name) => `job:${String(name || '').trim()}`;

/**
 * ⚠️ THE NOTE IS PUBLIC. ENFORCE "NEVER AN ERROR DUMP" HERE, NOT IN EVERY CALLER.
 *
 * /api/health serves these notes to anyone, unauthenticated. The contract above already says a note
 * is "short human note; truncated, and never an error dump" — and it was being violated in
 * production: the dividends job's note was
 *
 *   'Failed query: \n      insert into dividend_events (\n        source, source_event_id, ticker,
 *    cik,\n        declaration_date, ex_dividend_date, record_date, payment_date,\n        cash'
 *
 * i.e. a public endpoint publishing our table and column names, because one caller passed
 * `e.message` where every other caller passes a fixed string ('ingest threw', 'sync threw').
 *
 * A caller cannot be trusted to remember this, so the rule lives at the write. Whitespace is
 * collapsed — which alone destroys the multi-line query shape — and anything still carrying the
 * shape of a dumped statement is replaced outright. Every legitimate note in the codebase is a short
 * human phrase ('no watchers matched', '83 rows / 3324 candidates in 60s') and passes through
 * untouched.
 */
export function safeNote(note) {
  if (note == null) return null;
  const flat = String(note).replace(/\s+/g, ' ').trim();
  if (!flat) return null;
  if (/failed query|\binsert into\b|\bselect\b[\s\S]*\bfrom\b|\bupdate\b[\s\S]*\bset\b|\bdelete from\b|\brelation\b.*does not exist|\bcolumn\b.*does not exist/i.test(flat)) {
    return 'query failed — detail in logs';
  }
  return flat.slice(0, 200);
}

/**
 * Record one run of a named job.
 *
 * @param {string} name    stable job name, e.g. 'form4', 'eightk', 'congress-sync'
 * @param {object} o
 * @param {boolean} o.ok   did the run complete without throwing
 * @param {number} o.seen  rows/filings written this run (0 is healthy and expected off-hours)
 * @param {string} o.note  short human note; truncated, and never an error dump
 */
export async function recordJobRun(name, { ok = true, seen = 0, note = null } = {}) {
  const key = jobKey(name);
  try {
    await db.execute(sql`
      insert into feed_state (feed_key, last_polled_at, last_success_at, last_status,
        consecutive_failures, events_seen, note)
      values (${key}, now(), ${ok ? sql`now()` : sql`null`}, ${ok ? 200 : 500},
        ${ok ? 0 : 1}, ${Number(seen) || 0}, ${safeNote(note)})
      on conflict (feed_key) do update set
        last_polled_at = now(),
        -- Only a SUCCESSFUL run moves the success clock. A failing job keeps its last good
        -- timestamp so the age of the outage stays readable instead of resetting every attempt.
        last_success_at = case when ${!!ok} then now() else feed_state.last_success_at end,
        last_status = excluded.last_status,
        consecutive_failures = case when ${!!ok} then 0 else feed_state.consecutive_failures + 1 end,
        events_seen = feed_state.events_seen + ${Number(seen) || 0},
        note = excluded.note`);
  } catch (e) {
    console.log(`[heartbeat] ${key} not recorded: ${e.message}`);
  }
}

/**
 * HOW FAR A RUN GOT, written while it is still running.
 *
 * ── ⚠️ THE DIAGNOSTIC THAT ONLY ARRIVED ON SUCCESS ──────────────────────────
 *
 * The institutions pass publishes its phase timings in its note — and only when it completes, which
 * is precisely the case that needed no explanation. Measured on 2026-11-30: the 14:00 pass wrote
 * filings at 14:00, 14:01, 14:02 and 14:03 and then stopped, with its note still reading 'started'.
 * The ingest plainly finished; something after it did not, and the record could not say which step.
 * Working that out meant three local experiments against production data.
 *
 * A progress note is the same trick as the clock-before-work beat, one level down: the LAST note a
 * killed run left behind names the phase it died in.
 *
 * ⚠️ IT MUST NOT TOUCH THE FAILURE COUNTER, which is why this is not recordJobRun({ok: false}).
 * Four progress notes per pass would drive consecutive_failures to four on every NORMAL run, and
 * jobIsFailing reports three consecutive unfinished runs as an outage — the instrumentation would
 * manufacture the alarm it exists to explain. This moves last_polled_at and the note, nothing else:
 * not the success clock, not the status, not the counter.
 */
export async function recordJobProgress(name, note) {
  const key = jobKey(name);
  try {
    await db.execute(sql`
      update feed_state set last_polled_at = now(), note = ${safeNote(note)}
       where feed_key = ${key}`);
  } catch (e) {
    console.log(`[heartbeat] ${key} progress not recorded: ${e.message}`);
  }
}

/**
 * The jobs whose clocks are expected to tick, and how long a silence is tolerable.
 *
 * `maxAgeHours` is the SILENCE budget, not a freshness budget — it asks "when did this job last
 * run successfully", never "how new is the data". That is why weekend-quiet SEC jobs still carry
 * tight windows: EDGAR publishes nothing on a Sunday, but the poller is still supposed to poll.
 *
 * ⚠️ `activeWindow` IS THE HOURS THE CRON CAN ACTUALLY FIRE IN, and maxAgeHours is then counted
 * only inside them. It replaced `weekdaysOnly`, which excused a job for being quiet on a Saturday
 * and then reported it broken at one minute past midnight on Monday with its next firing thirteen
 * hours away — see jobIsLate in job-health-rules.mjs for the measurement. A windowed job can carry
 * a far TIGHTER budget as a result: `alerts` went from 24 flat hours to 3 session hours, so a stall
 * during the trading day is now caught the same session.
 *
 * ⚠️ AND THE WINDOW MUST MATCH THE CRON, NOT THE INTUITION. `refresh-content` was marked
 * weekdays-only while vercel.json gives it a three-hourly Saturday/Sunday schedule of its own — it
 * runs all weekend. The flag was silently waiving its liveness check two days of every week.
 *
 * ⚠️ `trackedSince` IS WHAT MAKES A JOB THAT HAS NEVER RUN ALARM, and its absence was a hole big
 * enough to hide a two-month outage. A job with no heartbeat at all reported state 'never', and
 * 'never' was excluded from the failing set so that a newly tracked job would not cry wolf on the
 * day it shipped. That exclusion had no expiry: a job that never ran once stayed benign forever,
 * which is indistinguishable from a job that is broken and has never worked. stripe-webhook and
 * clerk-webhook have sat in that list for months.
 *
 * The date here is the day the job entered tracking, as a literal — no schema change, no write on
 * a read path, and reviewable in the diff that adds it. Once `trackedSince` plus a grace period has
 * passed and there is still no heartbeat, 'never' becomes 'late' and health goes red.
 *
 * ⚠️ AN EVENT-DRIVEN JOB IS EXEMPT, because its silence is not a fault: no customer has subscribed
 * yet is the honest reading of an empty stripe-webhook clock, and it carries no maxAgeHours to
 * measure against either.
 */

// ⚠️ RE-EXPORTED, NOT REDEFINED. The rule is pure and lives in job-health-rules.mjs so a suite
// without a DATABASE_URL can test it; this module opens a database at import. One definition, two doors.
export { neverRanIsLate, NEVER_RAN_GRACE_HOURS, jobIsLate, jobSilence, inActiveWindow, activeMsBetween, jobIsFailing, FAILING_STREAK, WEEKDAY_SESSION } from './job-health-rules.mjs';
import { WEEKDAY_SESSION } from './job-health-rules.mjs';

export const TRACKED_JOBS = Object.freeze([
  { name: 'form4',          label: 'Insiders / Form 4',      maxAgeHours: 2, trackedSince: '2026-11-29' },
  { name: 'eightk',         label: '8-K wire',               maxAgeHours: 2, trackedSince: '2026-11-29' },
  // ⚠️ 14 HOURS, BECAUSE THE CRON IS `40 3,15 * * *` — twice a day, 12 hours apart, plus slack for
  // one late start. This is the net underneath the Form 4 ingest: getcurrent is a sliding window,
  // so if this job goes dark the next outage becomes permanent, traceless data loss again. The
  // heartbeat is only half the story — per-day state lives in form4_reconcile_state, where a day
  // that cannot be completed goes 'pending' and then 'exhausted' rather than being retried forever.
  // NOT weekdaysOnly: it reconciles a lookback window, so a weekend run is a cheap second attempt
  // at Friday, which is exactly when a Friday-evening outage would otherwise sit unnoticed.
  { name: 'form4-reconcile', label: 'Form 4 daily-index reconcile', maxAgeHours: 14, trackedSince: '2026-12-16' },
  { name: 'congress-sync',  label: 'Congress disclosures',   maxAgeHours: 6, trackedSince: '2026-11-29' },
  { name: 'institutions',   label: '13F universe',           maxAgeHours: 26, trackedSince: '2026-11-29' },
  { name: 'consensus-board', label: 'Consensus materialize', maxAgeHours: 2, trackedSince: '2026-11-29' },
  { name: 'quotes',         label: 'Quotes / EOD candles',   maxAgeHours: 26, trackedSince: '2026-11-29' },
  // ⚠️ 3 SESSION HOURS, NOT 24 FLAT ONES. The cron is `*/5 13-21 * * 1-5`, so Friday 21:55 to
  // Monday 13:00 is 63 hours of legitimate silence, and a flat budget called that an outage every
  // Monday morning. Counted inside the window, three hours is a far tighter guarantee than the old
  // twenty-four — and it never fires at a weekend.
  { name: 'alerts',         label: 'Alerts evaluation',      maxAgeHours: 3, activeWindow: WEEKDAY_SESSION, trackedSince: '2026-11-29' },
  { name: 'insider-alerts', label: 'Insider alert emails',   maxAgeHours: 2, trackedSince: '2026-11-29' },
  { name: 'evidence-alerts', label: 'Evidence alerts',       maxAgeHours: 2, trackedSince: '2026-11-29' },
  // NO WINDOW, DELIBERATELY: vercel.json gives this `0 13-21 * * 1-5` AND `0 */3 * * 6,0`, so it
  // runs all weekend. The weekdays-only flag it used to carry waived its liveness check from Friday
  // night to Monday morning — two days a week in which it could have been dead, unnoticed.
  { name: 'refresh-content', label: 'News enrichment',       maxAgeHours: 24, trackedSince: '2026-11-29' },
  // ⚠️ THIS ONE RECORDS A VERDICT, NOT JUST A TICK. The heatmap rollover check writes ok:false when
  // it FINDS something — a completed session whose EOD data never loaded — so a green clock here
  // means both "the check ran" and "the board is on the session it should be on". Every other job
  // in this table reports only the first of those.
  //
  // Hourly cron, so 3h of silence is three missed runs: late enough not to flap on one cold start,
  // tight enough that the checker going dark is itself visible. NOT weekdaysOnly — Friday's session
  // loads on Saturday, so the weekend is exactly when a missing ingest must still be caught.
  { name: 'heatmap-gate',   label: 'Heatmap EOD rollover',   maxAgeHours: 3, trackedSince: '2026-11-29' },
  // Daily after the close, so 26h tolerates one late run without flapping. NOT weekdaysOnly: it
  // runs every day and simply recomputes the same last completed session at a weekend, which is
  // the cheapest way to keep the clock meaningful seven days a week.
  { name: 'fear-greed',     label: 'Fear & Greed index',     maxAgeHours: 26, trackedSince: '2026-11-29' },

  // ── ADDED FOR LAUNCH MONITORING ────────────────────────────────────────────
  //
  // ⚠️ TWO OF THESE WERE ALREADY WRITING HEARTBEATS NOBODY READ. market-breadth and score-conviction
  // called recordJobRun from the day they shipped, but were never added here — so the row existed,
  // /api/health never looked at it, and the job could have been dead for a week silently. A heartbeat
  // that nothing reads is worse than none: it looks like coverage.
  //
  // Daily crons get 26h, which tolerates one late run without flapping. market-breadth is NOT
  // weekdaysOnly even though its own cron is weekdays-only, because it also runs nightly off the end
  // of screener-technicals — so it should tick every day, and a weekend of silence is real.
  { name: 'market-breadth', label: 'Market breadth snapshot', maxAgeHours: 26, trackedSince: '2026-11-29' },
  { name: 'score-conviction', label: 'Insider conviction scoring', maxAgeHours: 26, trackedSince: '2026-11-29' },
  { name: 'screener',       label: 'Screener rebuild',        maxAgeHours: 26, trackedSince: '2026-11-29' },
  // ⚠️ A VERDICT, NOT A TICK — the second of only two jobs in this table that report what they FOUND
  // (heatmap-gate is the other). It goes red when a security that is a common stock, closed at a
  // dollar or more and averages 100k shares has no bar on the latest completed session and no filing
  // that explains its absence. Measured 2026-12-19: three such securities, under a green `screener`
  // clock, with one of them — IPXG, delisted by Form 25 on 2026-12-02 — ranked in New 52-Week Lows at
  // a price fourteen sessions old.
  //
  // ⚠️ AND THE THRESHOLD ON THE ELIGIBLE COUNT IS ZERO. The first version of this monitor compared a
  // residual of 18 against a threshold of 25 and therefore could not fire; the count it watched was
  // dominated by 263 delisted shells, a group that is supposed to be large. A count threshold
  // survives only as a market-wide BREAK detector (STALE_LIQUID_BREAK_AT), never as the quality bar.
  //
  // No cron of its own — it rides /api/cron/screener, which already classifies every stale security,
  // and vercel.json is at the Pro cap of 40. 26h for a daily job, same as the rebuild it rides.
  { name: 'screener-staleness', label: 'Stale securities in rankings', maxAgeHours: 26, trackedSince: '2026-12-19' },
  { name: 'screener-technicals', label: 'Screener technicals backfill', maxAgeHours: 26, trackedSince: '2026-11-29' },
  // ⚠️ ADDED BECAUSE THE JOB ITSELF DID NOT EXIST, AND ITS ABSENCE WAS INVISIBLE HERE TOO.
  //
  // Nothing extended ticker_daily_candles on a schedule after Polygon's grouped-daily endpoint was
  // retired; the replacement was a script run by hand. It stopped being run after the 2026-11-27
  // session, so 11-30 landed 186 of ~14,400 tickers and 12-01 landed 15. Every reader is quorum-
  // gated and so correctly refused those days — meaning the product showed two-session-old prices
  // with nothing red anywhere. `heatmap-gate` was the only job that noticed, and it can only
  // observe, so its 13 consecutive failures were the single symptom of a missing writer.
  //
  // 16h, not 26: the cron is `0,25,50 0-8,22,23 * * *`, so the last firing of a night is 08:50 UTC
  // and the next is 22:00 UTC — 13.2 hours of legitimate silence, every day. 16 tolerates one
  // skipped slot at either end and still catches a night that never happened, which a flat 26 would
  // wave through until the following afternoon.
  { name: 'eod-append', label: 'Licensed EOD candle append', maxAgeHours: 16, trackedSince: '2026-12-02' },
  // ⚠️ A VERDICT, AND SEPARATE FROM THE APPEND IT RIDES. The seeding pass gives a brand-new symbol its
  // first bars, and its one unhealthy outcome — every request failing in TRANSPORT, with no refusal
  // among them — means the vendor is unreachable. That verdict used to be logged to the console and
  // then dropped: the append's heartbeat carries only the append's result, so a pass in which every
  // single request timed out left /api/health green. A console line is not monitoring.
  //
  // ⚠️ AND THE INDEPENDENCE RUNS BOTH WAYS. A dead vendor must not mark a successful market-wide
  // append as failed, and a healthy vendor must not cover for an append that wrote nothing. 16h to
  // match the append whose invocation it shares.
  { name: 'eod-seed', label: 'First-bar seeding for new symbols', maxAgeHours: 16, trackedSince: '2026-12-20' },
  // ⚠️ NO CRON OF ITS OWN — it rides /api/cron/screener-meta at 07:30, the same arrangement
  // `security-types` and `halts` have, because vercel.json is at the Pro cap of 40. A shared
  // schedule must not mean a shared heartbeat.
  //
  // ⚠️ AND ITS ok FLAG IS THE INDEXNOW ENDPOINT'S OWN ANSWER. A submitter whose key file has drifted
  // from its key answers 403 on every request forever and is indistinguishable, from outside, from
  // one that is working — so "the job ran" is not the question this clock answers. 26h for a daily
  // job, which tolerates one late run without flapping.
  { name: 'indexnow', label: 'IndexNow URL submission', maxAgeHours: 26, trackedSince: '2026-12-02' },
  // ⚠️ ADDED BECAUSE ITS ABSENCE HERE IS WHAT MADE THE OUTAGE INVISIBLE. The nightly fundamentals
  // cron called a function disabled on licensing grounds, which returned {disabled:true, saved:0}
  // without a request, and reported success. It did that for 59 consecutive nights while every
  // fundamental on the site stayed frozen at its 2026-10-01 values. Nothing was red, because the one
  // job whose silence mattered was the one job not listed here.
  { name: 'screener-fundamentals', label: 'SEC XBRL fundamentals', maxAgeHours: 26, trackedSince: '2026-11-29' },
  // ⚠️ NO CRON OF ITS OWN — vercel.json is at the Pro cap of 40 — so it rides /api/cron/screener-meta
  // and keeps a separate health signal, the same arrangement `halts` has. A shared schedule must not
  // mean a shared heartbeat, or one job's success hides the other's failure.
  { name: 'security-types', label: 'Security classification', maxAgeHours: 26, trackedSince: '2026-11-29' },
  { name: 'institutions-ownership', label: '13F ownership rollup', maxAgeHours: 26, trackedSince: '2026-11-29' },
  { name: 'dividends',      label: 'Dividend calendar',       maxAgeHours: 26, trackedSince: '2026-11-29' },
  // Every minute. 2h of silence is ~120 missed runs — late enough to survive a deploy or a cold
  // start, tight enough that the wire going quiet is visible the same morning.
  { name: 'primary-sources', label: 'Pit Wire primary sources', maxAgeHours: 2, trackedSince: '2026-11-29' },

  // ⚠️ TRACKED SEPARATELY THOUGH IT SHARES primary-sources' CRON, AND THAT IS THE POINT. Halts have
  // no cron of their own — vercel.json is at the Vercel Pro cap of 40 — so the sweep rides the
  // every-minute wire job. A shared SCHEDULE is fine; a shared HEARTBEAT hid the subtask completely:
  // the halt outcome went into the HTTP response and nowhere else, so a halt feed erroring every minute
  // for a week still read as green here, because the wire beside it was genuinely fine.
  //
  // Same cadence as its host, so the same 2h tolerance: late enough to survive a deploy or a cold
  // start, tight enough that a dead halt feed is visible the same morning. An empty feed is a SUCCESS —
  // most minutes nothing is halted — so this goes red on a fetch or parse failure, never on a quiet
  // market.
  { name: 'halts', label: 'Trading halts', maxAgeHours: 2, trackedSince: '2026-11-29' },

  // ⚠️ EVENT-DRIVEN, SO IT HAS NO CADENCE TO BE LATE AGAINST. The Stripe webhook fires when somebody
  // subscribes, cancels or is billed — and at launch that may be days apart. Giving it a maxAgeHours
  // would report "no subscriptions this week" as an outage, which is the precise mistake of calling a
  // quiet source a broken one. What IS a fault is the endpoint erroring on events it did receive, so
  // this one is judged on consecutive failures alone.
  { name: 'stripe-webhook', label: 'Stripe webhook processing', eventDriven: true },
  // Same shape, same reason: signups arrive when they arrive. A quiet Tuesday is not an outage, but
  // an endpoint rejecting the deliveries it does get — or running without its signing secret — is.
  { name: 'clerk-webhook',  label: 'Clerk signup webhook',      eventDriven: true },
]);

/**
 * Read every job heartbeat in one query. Returns a Map keyed by job NAME.
 *
 * ⚠️ A PREFIX MATCH, NOT `= any($1)`. Drizzle's sql template does not bind a JS array to a
 * Postgres text[], so the any() form threw instantly in production (14ms) and /api/health
 * reported `probe_failed` for liveness — the one check whose whole job is noticing silence was
 * itself silently broken. `like 'job:%'` needs no array binding, and it has the better property
 * of returning heartbeats written under a name nobody tracks any more, instead of hiding them.
 */
export async function readJobHeartbeats() {
  const res = await db.execute(sql`
    select feed_key, last_polled_at, last_success_at, last_status, consecutive_failures, events_seen, note
      from feed_state where feed_key like 'job:%'`);
  const out = new Map();
  for (const r of (res.rows ?? res)) out.set(String(r.feed_key).replace(/^job:/, ''), r);
  return out;
}
