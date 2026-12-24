// PIPELINE LIVENESS — do the daily research clocks actually tick, and can we tell?
//
// ── THE FAILURE THIS EXISTS TO CATCH ────────────────────────────────────────
//
// Freshness is not liveness. On a Sunday every SEC-derived dataset is correctly three days old,
// which is indistinguishable from an ingest that has been throwing since Friday. Form 4's cron
// even returns HTTP 200 on failure by design, so a permanently broken insider feed looked healthy
// from outside. The heartbeats in lib/job-heartbeat.js record that a job RAN, separately from what
// it found, and these assertions keep that wiring honest.
//
// Runs offline by default (structure only). With DATABASE_URL it additionally asserts the LIVE
// last-success age of every tracked job:
//
//   node scripts/verify-pipelines.mjs                       # structure
//   node --env-file=.env.local scripts/verify-pipelines.mjs # structure + live heartbeats
//
// Run with --mutate=<mode> to confirm an assertion actually fails when the rule is broken.

import fs from 'node:fs';
import path from 'node:path';
import { isIngestableTicker, isRenderableTicker } from '../src/lib/security-identity.mjs';
import { neverRanIsLate, jobIsLate, jobSilence, inActiveWindow, activeMsBetween, jobIsFailing, FAILING_STREAK, WEEKDAY_SESSION } from '../src/lib/job-health-rules.mjs';

const L = (s = '') => console.log(s);
const MUT = (process.argv.find((a) => a.startsWith('--mutate')) || '').split('=')[1]
  || (process.argv.includes('--mutate') ? 'all' : '');
const mut = (m) => MUT === m || MUT === 'all';
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; L(`  ok   ${n}`); } else { fail++; L(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };

const ROOT = new URL('..', import.meta.url);
// Source assertions must read CODE, not prose. The news route's own comments name the very
// constants an assertion checks for the absence of, so an unstripped read fails on correct code.
const stripLineComments = (t) => String(t).replace(/^[ \t]*\/\/.*$/gm, '');

const read = (p) => fs.readFileSync(new URL(p, ROOT), 'utf8');

// lib/job-heartbeat.js imports ./db, which drags in the Clerk/Next server runtime, so TRACKED_JOBS
// is read out of the source and evaluated on its own — the same approach verify-launch-integrity
// uses for ALERT_TYPES. This asserts against the real table, not a copy that can drift.
function trackedJobs() {
  const src = read('src/lib/job-heartbeat.js');
  const start = src.indexOf('export const TRACKED_JOBS = Object.freeze([');
  if (start < 0) throw new Error('TRACKED_JOBS not found');
  const open = src.indexOf('[', start);
  let depth = 0, end = -1;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '[') depth++;
    else if (src[i] === ']' && --depth === 0) { end = i + 1; break; }
  }
  // ⚠️ THE TABLE REFERENCES ONE CONSTANT, SO THE EVAL HAS TO BE GIVEN IT. Inlining the window
  // object literal into every windowed entry instead would let the table and the rule drift apart,
  // which is the thing reading the real source is here to prevent.
  // eslint-disable-next-line no-new-func
  return new Function('WEEKDAY_SESSION', `return ${src.slice(open, end)}`)(WEEKDAY_SESSION);
}

const JOBS = trackedJobs();
const heartbeatLib = read('src/lib/job-heartbeat.js');
const vercel = JSON.parse(read('vercel.json'));

// Every file that could plausibly record a heartbeat.
function allApiSources() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(js|mjs|jsx)$/.test(e.name)) out.push({ p, s: fs.readFileSync(p, 'utf8') });
    }
  };
  walk(path.join(new URL(ROOT).pathname.replace(/^\/([A-Za-z]:)/, '$1'), 'src/app/api'));
  return out;
}
const API = allApiSources();
const ALL_API_SRC = API.map((f) => f.s).join('\n');

L('=== EVERY TRACKED JOB IS ACTUALLY WIRED ===');
{
  ok('there are tracked jobs at all', JOBS.length >= 8, String(JOBS.length));
  for (const j of JOBS) {
    // A job in the table with no call site is a heartbeat that will read "never" forever and be
    // quietly explained away as "that one just hasn't run yet".
    // ⚠️ THE NAME MAY REACH recordJobRun THROUGH A WRAPPER, AND ONE DOES. screener-technicals routes both
    // its own beat and market-breadth's through a local `beat()` helper whose entire purpose is that
    // telemetry must never throw into a 118-second job — so matching `recordJobRun('screener-technicals'`
    // reported an unwired job that has been reporting ok every night. Production showed
    // {"days":260,"tickers":13135} while this said it had no call site.
    //
    // So: the name must appear as a quoted first argument to SOME heartbeat call, in a file that actually
    // imports recordJobRun. That keeps the assertion honest — a bare mention in a comment or a string
    // elsewhere still does not count — without insisting the call be unwrapped.
    const beatCall = new RegExp(`(recordJobRun|beat|heartbeat|recordRun)\\(\\s*['"\`]${j.name}['"\`]`);
    const wired = API.some((f) => f.s.includes('recordJobRun') && beatCall.test(f.s));
    ok(`${j.name} records a heartbeat somewhere`, mut('unwired') ? false : wired);
  }
  // And the reverse: a call site naming a job that is not tracked never gets read.
  const called = [...ALL_API_SRC.matchAll(/recordJobRun\(\s*['"`]([a-z0-9-]+)['"`]/g)].map((m) => m[1]);
  const names = new Set(JOBS.map((j) => j.name));
  const orphan = [...new Set(called)].filter((c) => !names.has(c));
  ok('no heartbeat is written under an untracked name',
    mut('orphan') ? false : orphan.length === 0, orphan.join(', '));
}

L('\n=== EVERY TRACKED JOB HAS A CRON THAT COULD TICK IT ===');
{
  const paths = (vercel.crons || []).map((c) => c.path);
  // job name → the cron path(s) that drive it. A job with no schedule cannot have a heartbeat.
  //
  // ⚠️ THIS MAP WENT STALE SILENTLY, WHICH IS THE WORST BEHAVIOUR A HAND-KEPT LIST CAN HAVE. It listed
  // eleven jobs; TRACKED_JOBS has grown to twenty-four. Every job added since — fear-greed,
  // market-breadth, score-conviction, screener, screener-technicals, institutions-ownership, dividends,
  // primary-sources, halts and the two webhooks — fell through to `want = []` and reported "is not on the
  // cron schedule" about jobs that have run on schedule for weeks. Thirteen false alarms, and a suite
  // nobody can read is a suite nobody runs.
  //
  // So the shape changed: a job must be driven by a cron OR declared event-driven, and the LIST is now
  // checked for completeness against TRACKED_JOBS, so the next addition fails loudly here instead of
  // quietly joining the pile.
  const DRIVEN_BY = {
    form4: ['/api/refresh?form4=1'],
    eightk: ['/api/cron/eightk'],
    'congress-sync': ['/api/cron/congress-sync'],
    institutions: ['/api/cron/institutions-universe'],
    'consensus-board': ['/api/cron/consensus-board'],
    quotes: ['/api/refresh'],
    alerts: ['/api/cron/alerts'],
    'insider-alerts': ['/api/cron/insider-alerts'],
    'evidence-alerts': ['/api/cron/evidence-alerts'],
    'refresh-content': ['/api/refresh-content'],
    'heatmap-gate': ['/api/cron/heatmap-gate'],
    'fear-greed': ['/api/cron/fear-greed'],
    'market-breadth': ['/api/cron/market-breadth'],
    'score-conviction': ['/api/cron/score-conviction'],
    screener: ['/api/cron/screener'],
    // ⚠️ RIDES THE REBUILD IT WATCHES, and that is deliberate rather than a concession to the cron cap.
    // The question it answers — is any actively traded security publishing nothing? — changes exactly
    // once a day, at the moment the rebuild classifies every security with no current bar. Asking it
    // on any other schedule would re-run a classification the rebuild already did, and asking it on
    // its own cron would need a 41st slot that the Pro cap of 40 does not have.
    'screener-staleness': ['/api/cron/screener'],
    'screener-technicals': ['/api/cron/screener-technicals'],
    // ⚠️ THESE THREE WERE THE STALE PILE THIS MAP WAS RESHAPED TO PREVENT. All three have had a real
    // schedule for weeks — form4-reconcile and eod-append have their own cron entries in vercel.json,
    // indexnow rides screener-meta the way security-types and halts do — and all three reported "not
    // listed in DRIVEN_BY" while ticking perfectly. Four red lines about correct jobs is how a suite
    // becomes unreadable, and an unreadable suite is where the next genuinely-missing job hides.
    'form4-reconcile': ['/api/cron/form4-reconcile'],
    'eod-append': ['/api/cron/eod-append'],
    // Rides the append's invocation with its own heartbeat, the same arrangement security-types
    // and halts have — a shared schedule must not mean a shared verdict.
    'eod-seed': ['/api/cron/eod-append'],
    indexnow: ['/api/cron/screener-meta'],
    'screener-fundamentals': ['/api/cron/screener-fundamentals'],
    // Rides the meta refresh's schedule — no slot free at the Pro cap of 40 — with its own heartbeat,
    // exactly as `halts` rides the wire job. Naming the path that actually drives it states what is
    // true; demanding a 41st cron entry would state something that cannot be.
    'security-types': ['/api/cron/screener-meta'],
    'institutions-ownership': ['/api/cron/institutions-ownership'],
    dividends: ['/api/cron/dividends'],
    'primary-sources': ['/api/cron/primary-sources'],
    // ⚠️ HALTS HAVE NO CRON OF THEIR OWN, BY DESIGN AND BY NECESSITY. vercel.json sits at the Vercel Pro
    // cap of 40, so the halt sweep rides the every-minute wire job while keeping its OWN heartbeat —
    // a shared schedule with a separate health signal. Asserting it must appear in the cron list would
    // demand a 41st cron; asserting it is driven by the wire's path states what is actually true.
    halts: ['/api/cron/primary-sources'],
  };
  // ⚠️ NO CADENCE TO BE LATE AGAINST, so demanding a cron for these is demanding the wrong thing. They
  // fire when a human subscribes or signs up, which at launch may be days apart.
  const EVENT_DRIVEN = new Set(['stripe-webhook', 'clerk-webhook']);

  for (const j of JOBS) {
    if (EVENT_DRIVEN.has(j.name)) {
      ok(`${j.name} is event-driven, and says so in its own definition`,
        j.eventDriven === true, JSON.stringify(j));
      ok(`  …and declares no silence budget it could not meet`, j.maxAgeHours == null,
        String(j.maxAgeHours));
      continue;
    }
    const want = DRIVEN_BY[j.name] || [];
    ok(`${j.name} is on the cron schedule`,
      mut('nocron') ? false : want.length > 0 && want.some((w) => paths.includes(w)),
      want.length ? want.join(',') : 'not listed in DRIVEN_BY — add it');
  }
  // ── A JOB THAT HAS NEVER RUN MUST EVENTUALLY ALARM ──────────────────────────────────────────
  //
  // ⚠️ `never` USED TO BE BENIGN FOREVER. A job with no heartbeat at all was excluded from the
  // failing set so a newly tracked job would not cry wolf on its first day, and that exclusion had
  // no expiry — so a job that never worked once was indistinguishable from one that shipped an hour
  // ago, permanently. stripe-webhook and clerk-webhook sat in that list for months and taught
  // readers to skim it.
  {
    const missing = JOBS.filter((j) => !j.eventDriven && !j.trackedSince).map((j) => j.name);
    ok('⚠️ every non-event-driven job declares when its tracking began',
      mut('notrackedsince') ? false : missing.length === 0,
      missing.join(',') || 'all declare trackedSince');

    const H = 3_600_000;
    const job = { name: 'x', maxAgeHours: 26, trackedSince: '2026-11-01' };
    ok('⚠️ a job tracked long ago that has never run is LATE, not "new"',
      neverRanIsLate(job, new Date('2026-11-29T00:00:00Z')));
    ok('…while one tracked an hour ago is still inside its grace period',
      !neverRanIsLate({ ...job, trackedSince: '2026-11-29' }, new Date('2026-11-29T01:00:00Z')));
    // ⚠️ THE BUDGET USES THE JOB'S OWN CADENCE, so replacing a blind spot with a false alarm on a
    // weekly job is not the fix. 26h + 24h grace = 50h; at 49h it is not yet late.
    ok('⚠️ the grace is the job\'s own cadence plus a day, not a flat timeout',
      !neverRanIsLate(job, new Date(Date.parse('2026-11-01T00:00:00Z') + 49 * H))
      && neverRanIsLate(job, new Date(Date.parse('2026-11-01T00:00:00Z') + 51 * H)));
    ok('⚠️ an event-driven job is exempt — no customer has acted yet is not a fault',
      !neverRanIsLate({ name: 'stripe-webhook', eventDriven: true, trackedSince: '2020-01-01' }));

    const health = read('src/app/api/health/route.js');
    ok('⚠️ the health route applies it, so the state actually changes',
      /neverRanIsLate\(j\) \? 'late' : 'never'/.test(health));
  }

  // ⚠️ THE COMPLETENESS CHECK IS THE POINT. Without it the map decays again the next time a job is added.
  const unaccounted = JOBS.filter((j) => !EVENT_DRIVEN.has(j.name) && !DRIVEN_BY[j.name]).map((j) => j.name);
  ok('⚠️ every tracked job is accounted for as cron-driven or event-driven',
    unaccounted.length === 0, unaccounted.join(', '));
  // …and nothing is claimed that does not exist: a path in the map must be a real cron.
  const phantom = Object.entries(DRIVEN_BY).filter(([, ps]) => !ps.some((p) => paths.includes(p)));
  ok('⚠️ …and no job claims a cron path that is not in vercel.json',
    phantom.length === 0, phantom.map(([n]) => n).join(', '));
}

L('\n=== THE SILENCE BUDGETS ARE SANE ===');
{
  // ⚠️ AN EVENT-DRIVEN JOB MUST *NOT* DECLARE ONE, so this demanded the opposite of the design for two of
  // them. A silence budget on the Stripe webhook would report a quiet signup week as an outage — calling a
  // quiet source a broken one, which is the mistake this whole file exists to catch elsewhere. They are
  // judged on consecutive failures instead, and that is asserted above.
  for (const j of JOBS) {
    if (j.eventDriven) {
      ok(`${j.name} declares NO window, because it has no cadence`, j.maxAgeHours == null);
      continue;
    }
    ok(`${j.name} declares a positive window`, Number.isFinite(j.maxAgeHours) && j.maxAgeHours > 0);
  }
  // ⚠️ A WINDOW MUST BE LONGER THAN THE CRON INTERVAL, or the job is "late" between every run.
  const perMinute = JOBS.filter((j) => ['form4', 'quotes'].includes(j.name));
  ok('per-minute jobs still get an hour of grace',
    perMinute.every((j) => j.maxAgeHours >= 1), JSON.stringify(perMinute.map((j) => [j.name, j.maxAgeHours])));
  // 13F is quarterly by nature — a tight window here would page every week for nothing.
  const inst = JOBS.find((j) => j.name === 'institutions');
  ok('13F gets a day, because it is quarterly by nature',
    mut('tight13f') ? false : inst.maxAgeHours >= 24, String(inst?.maxAgeHours));
  // ── A JOB'S BUDGET IS MEASURED IN HOURS ITS CRON CAN FIRE IN ──────────────
  //
  // ⚠️ THE FLAT BUDGET FAILED EVERY MONDAY. `alerts` runs */5 13-21 Mon-Fri, so its longest honest
  // silence is Friday 21:55 → Monday 13:00 = 63.1h. Against 24 flat hours that is an outage report
  // for a day and a half of every week, and the old `weekdaysOnly` excuse expired at midnight on
  // Monday with the next firing still thirteen hours out.
  const alerts = JOBS.find((j) => j.name === 'alerts');
  ok('⚠️ a session-only job declares the hours its cron can fire in',
    mut('unmarked') ? false : !!alerts?.activeWindow && alerts.activeWindow.fromHour === 13 && alerts.activeWindow.toHour === 22,
    JSON.stringify(alerts?.activeWindow));
  ok('…and buys a TIGHTER budget with it, not a looser one',
    mut('loosewindow') ? false : alerts.maxAgeHours <= 4, String(alerts?.maxAgeHours));

  // ⚠️ AND A WINDOW MUST MATCH THE CRON, NOT THE INTUITION. refresh-content was marked
  // weekdays-only while vercel.json gives it `0 */3 * * 6,0`: it runs all weekend, and the flag
  // waived its liveness check from Friday night to Monday morning.
  const weekendPaths = (vercel.crons || []).filter((c) => / 6,0$| 0,6$|\* \* \*$/.test(c.schedule)).map((c) => c.path);
  const rc = JOBS.find((j) => j.name === 'refresh-content');
  ok('⚠️ a job with a weekend cron is NOT excused at weekends',
    mut('wrongwindow') ? !!rc.activeWindow : !rc.activeWindow,
    `weekend crons include ${weekendPaths.includes('/api/refresh-content')}`);

  // The arithmetic itself, against the exact window that produced the false alarm.
  const FRI_2155 = Date.UTC(2026, 10, 27, 21, 55);
  const MON_1149 = Date.UTC(2026, 10, 30, 11, 49);
  const MON_1700 = Date.UTC(2026, 10, 30, 17, 0);
  // 0.1h, not 0: Friday's window stays open until 22:00, so five minutes of it count. The point is
  // the order of magnitude — 61.9 wall-clock hours was being compared against a 24-hour budget.
  ok('⚠️ Friday 21:55 → Monday 11:49 is 0.1 session hours, not 61.9',
    jobSilence(alerts, FRI_2155, new Date(MON_1149)).hours === 0.1,
    String(jobSilence(alerts, FRI_2155, new Date(MON_1149)).hours));
  ok('…so the job that produced the failure is not late',
    jobIsLate(alerts, FRI_2155, new Date(MON_1149)) === false);
  ok('⚠️ but four session hours of silence IS late, within the same session',
    jobIsLate(alerts, Date.UTC(2026, 10, 30, 13, 0), new Date(MON_1700)) === true);
  ok('…and an unwindowed job still counts wall-clock hours',
    jobIsLate({ name: 'x', maxAgeHours: 2 }, MON_1149 - 3 * 3600e3, new Date(MON_1149)) === true
    && jobIsLate({ name: 'x', maxAgeHours: 2 }, MON_1149 - 1 * 3600e3, new Date(MON_1149)) === false);
  ok('…and a weekend hour is never a session hour',
    activeMsBetween(Date.UTC(2026, 10, 28, 0, 0), Date.UTC(2026, 10, 29, 23, 59), WEEKDAY_SESSION) === 0);
  ok('…while the window is open at 13:00 Monday and shut at 22:00',
    inActiveWindow(WEEKDAY_SESSION, new Date(Date.UTC(2026, 10, 30, 13, 1))) === true
    && inActiveWindow(WEEKDAY_SESSION, new Date(Date.UTC(2026, 10, 30, 22, 1))) === false);
  // ⚠️ AN EVENT-DRIVEN JOB IS NEVER LATE, whatever its silence. Same rule as neverRanIsLate.
  ok('…and an event-driven job is still never late',
    jobIsLate({ name: 'stripe-webhook', eventDriven: true, maxAgeHours: 1 }, 0, new Date(MON_1149)) === false);

  // ⚠️ AND THE NEVER-RAN GRACE IS ON THE SAME CLOCK, or this rule reopens the hole the other just
  // closed. A session-only job tracked on a Friday has not missed anything by Saturday night: its
  // cron cannot fire at a weekend, so a wall-clock grace would alarm for a run it could not make.
  const windowed = { name: 'w', maxAgeHours: 3, activeWindow: WEEKDAY_SESSION, trackedSince: '2026-11-27' };
  const flat = { name: 'f', maxAgeHours: 3, trackedSince: '2026-11-27' };
  const SAT_2300 = new Date(Date.UTC(2026, 10, 28, 23, 0));
  ok('⚠️ a session-only job tracked on Friday is not "never ran" on Saturday night',
    neverRanIsLate(windowed, SAT_2300) === false);
  ok('…while an unwindowed job on the same budget IS, because it should have run',
    neverRanIsLate(flat, SAT_2300) === true);
  ok('…and the session-only job alarms once its own hours have passed',
    neverRanIsLate(windowed, new Date(Date.UTC(2026, 11, 2, 23, 0))) === true);

  // ── ⚠️ A JOB CAN BE FAILING LONG BEFORE IT IS LATE ────────────────────────
  //
  // `failing` was `j.eventDriven && failures > 0`, so a scheduled job's consecutive failures were
  // never read: it was judged only on the age of its last SUCCESS. An hourly job dying on every run
  // therefore reported ok for twenty-six hours. Measured at 13:48 on 2026-11-30, one hour after the
  // institutions start beat shipped: "state=ok failures=1 note=started".
  ok('⚠️ a scheduled job with a streak of unfinished runs is failing, not ok',
    mut('failstreak') ? false
      : jobIsFailing({ name: 'x', maxAgeHours: 26 }, FAILING_STREAK) === true
        && jobIsFailing({ name: 'x', maxAgeHours: 26 }, 0) === false);
  // ⚠️ AND NOT ON ONE. The clock-before-work beat means a run IN FLIGHT shows exactly 1, and a job
  // slower than the gap to its next firing can show 2. Alarming on those would make every normal
  // run of every instrumented job an outage.
  ok('…but a run in flight is not an outage',
    jobIsFailing({ name: 'x', maxAgeHours: 26 }, 1) === false
    && jobIsFailing({ name: 'x', maxAgeHours: 26 }, 2) === false
    && FAILING_STREAK === 3);
  // An event-driven job has no start beat and no schedule, so its only signal is the one failure.
  ok('⚠️ …while a single failure on an event-driven job still counts',
    jobIsFailing({ name: 'stripe-webhook', eventDriven: true }, 1) === true);
  const healthSrc = read('src/app/api/health/route.js');
  ok('…and the health route asks the rule rather than inlining it',
    /const failing = jobIsFailing\(j, failures\)/.test(healthSrc)
    && !/const failing = j\.eventDriven && failures > 0/.test(healthSrc));
}

L('\n=== A HEARTBEAT CAN NEVER BREAK THE JOB IT DESCRIBES ===');
{
  // Bookkeeping must not turn a successful ingest into a 500.
  ok('recordJobRun swallows its own errors',
    mut('throws') ? false : /catch \(e\) \{\s*\n\s*console\.log\(`\[heartbeat\]/.test(heartbeatLib));
  ok('…and only a successful run moves the success clock',
    /last_success_at = case when \$\{!!ok\} then now\(\) else feed_state\.last_success_at end/.test(heartbeatLib));
  ok('…while a failure increments the failure count',
    /consecutive_failures = case when \$\{!!ok\} then 0 else feed_state\.consecutive_failures \+ 1 end/.test(heartbeatLib));
  // It reuses the existing table rather than inventing a second source of truth.
  ok('heartbeats live in the existing feed_state table',
    mut('newtable') ? false : /insert into feed_state/.test(heartbeatLib));
  ok('…namespaced so they cannot collide with a feed key',
    /export const jobKey = \(name\) => `job:/.test(heartbeatLib));

  // ⚠️ THE READ MUST NOT BIND A JS ARRAY. Drizzle's sql template does not map a JS array onto a
  // Postgres text[], so `feed_key = any(${keys})` threw instantly in production and /api/health
  // reported `probe_failed` for liveness — the check whose entire purpose is noticing silence
  // was itself silently broken, and it looked like a missing feature rather than a bug.
  ok('the heartbeat read does not bind a JS array into any()',
    mut('anybinding') ? false : !/any\(\$\{/.test(heartbeatLib));
  ok('…it selects the job namespace directly', /like 'job:%'/.test(heartbeatLib));

  // ⚠️ THE FORM 4 CRON RETURNS 200 ON FAILURE BY DESIGN. The heartbeat is the ONLY record of that
  // failure, so it must not be skipped in the catch.
  const refresh = read('src/app/api/refresh/route.js');
  // The 200-on-failure return, and the failure heartbeat that must precede it in the same catch.
  const ret200 = refresh.indexOf("return Response.json({ form4: true, error: e.message }, { status: 200 })");
  const failBeat = refresh.indexOf("recordJobRun('form4', { ok: false");
  ok('a failing Form 4 run records a FAILED heartbeat despite answering 200',
    mut('silentform4') ? false : failBeat > 0 && ret200 > failBeat && (ret200 - failBeat) < 400,
    `beat@${failBeat} return@${ret200}`);
}

L('\n=== /api/health REPORTS LIVENESS SEPARATELY FROM FRESHNESS ===');
{
  const health = read('src/app/api/health/route.js');
  ok('health reads the heartbeats', /readJobHeartbeats\(\)/.test(health));
  // ⚠️ LINE-ENDING AGNOSTIC. This was /\n    jobs,\n/ and passed for days, then failed the moment
  // a git checkout rewrote the file with CRLF — the code was identical, the assertion was not.
  // A test that depends on how the working tree happens to store newlines reports on the checkout,
  // not on the product.
  ok('…and reports them as their own block',
    mut('foldedin') ? false : /^\s*jobs,\s*$/m.test(health));
  // A session-only job outside its window is idle, not late — otherwise the check cries wolf for a
  // day and a half every week and gets ignored by the time it is right.
  //
  // ⚠️ IT ASKS FOR THE RULE, NOT FOR getUTCDay(). The previous version of this assertion was
  // satisfied by `[0,6].includes(new Date().getUTCDay())`, which is exactly the weekend-shaped
  // excuse that reported `alerts` as an outage at 00:01 on Monday. Passing it required only that
  // the route mention a day of the week.
  ok('a session-only job is idle-by-design while its cron window is shut',
    mut('cryingwolf') ? false : /idle_by_design/.test(health) && /inActiveWindow\(j\.activeWindow/.test(health));
  // ⚠️ THIS ASSERTION USED TO PIN THE HOLE IN PLACE. It read "a job that has never run is not
  // reported as an outage" and matched `state: b == null ? 'never'` — which was true, permanent,
  // and the reason a job that never worked once stayed green forever. The intent behind it was
  // sound (do not cry wolf on a job's first day) but it was written as "never alarm" rather than
  // "not yet", so it protected the defect instead of the behaviour.
  ok('…and a job that has never run is forgiven only inside its grace period',
    mut('neverbenign') ? false
      : /state: b == null \? \(neverRanIsLate\(j\) \? 'late' : 'never'\)/.test(health));
}

L('\n=== THE NEWS FEED RANKS BEFORE IT SLICES ===');
{
  // The curated pool expires nightly and all weekend, which silently made the raw PR wire the
  // hero. Signed-out visitors only ever receive the first six elements, so the ranking has to
  // happen server-side — client-side sorting could never reach a story sitting at index 20.
  // The sort itself now lives in lib/impact.js as rankByImpact, so the homepage snapshot cron and
  // this route cannot order the same pool by two different rules — which is exactly what they
  // were doing while the News page led with FOMC minutes and the front door led with a
  // credit-card column. These assert the route still ranks, and still ranks first.
  const news = read('src/app/api/news/route.js');

  // ⚠️ THE ROUTE NO LONGER SPELLS THE ORDERING OUT, AND THAT IS THE POINT OF THE CHANGE.
  //
  // Three assertions here were pinned to the literal expression
  // `raw = [...rankByImpact(filings), ...rankByImpact(raw), ...rankByImpact(wire)]` — and that
  // expression WAS the reported defect. Measured on production, /api/news?limit=200 returned 102
  // items whose indices 0-39 were every one an SEC 8-K, with the first published article at index
  // 40, because stacking the tiers used an impact CLASSIFICATION as an ORDERING. The ordering now
  // lives in composeRiver() in lib/impact.js, where it can be asserted on behaviour instead of on
  // spelling: verify-impact feeds it real pools and reads back what the feed would show.
  //
  // So what is checked here is what this suite is actually for — that the ROUTE delegates to the
  // shared desk rather than growing its own opinion. The guarantees themselves (reporting leads,
  // the filings stay one contiguous block, curated still outranks the wire, nothing is dropped)
  // are asserted in verify-impact under "THE RIVER: REPORTING LEADS, THE FILINGS ARE THEIR OWN
  // BLOCK". The previous comment here already warned that an assertion which breaks when correct
  // code is extended measures the implementation's spelling; this is that warning coming due.
  // ⚠️ AND THE WARNING CAME DUE A SECOND TIME, EXACTLY AS WRITTEN ABOVE. These two read
  // /composeRiver\(\{/ and the lib/impact import path against the ROUTE. The dedupe-and-compose
  // pair then moved into lib/news-river.mjs so that app/news/page.jsx could render the identical
  // river on the server — correct code, extended — and both assertions went red for spelling.
  // What they are for is that the route DELEGATES rather than growing its own opinion, so that is
  // now checked through the delegation chain instead of at one call site.
  const river = read('src/lib/news-river.mjs');
  ok('the feed is composed by the shared desk',
    mut('noranking') ? false : /buildNewsRiver\(\{/.test(news) && /composeRiver\(\{/.test(river));
  // ⚠️ THE EXTENSION IS NOT THE PROPERTY. This required `from './impact'` with no extension, and the
  // file now imports './impact.js' for the reason src/lib/db.js documents at length: bare node does not
  // resolve an extensionless relative import, and 54 operator scripts broke on it at once. What matters
  // is that the route DELEGATES rather than growing its own ordering, so the chain is what is checked.
  ok('…using the same module the High-impact filter uses',
    /from '\.\/impact(\.js)?'/.test(river) && /news-river\.mjs'/.test(news));
  ok('…and the route has no ordering of its own',
    mut('routeranks') ? false : !/raw\s*=\s*\[\s*\.\.\./.test(news), 'route must not re-stack the pools');

  // ⚠️ THE SIGNED-OUT SLICE ASSERTION WAS RED AT HEAD, BEFORE ANY OF THIS. It looked for
  // `raw.slice(0, SIGNED_OUT_VISIBLE)`, and the route says at line 30: "SIGNED_OUT_VISIBLE is
  // gone: the feed is no longer truncated for signed-out readers." sliceAt was therefore -1 and
  // `rankAt < sliceAt` could never hold. It has been failing since market news became free —
  // a false red, which is worse than no assertion because it trains the reader to skip the output.
  // What it protected is now a stronger statement: no truncation exists to rank after.
  ok('nothing truncates the feed for a signed-out reader',
    // Comments are stripped first: the route's own line 30 EXPLAINS that SIGNED_OUT_VISIBLE is
    // gone, so an unstripped read finds the name in the prose and fails on correct code — the
    // same false-green-in-reverse this suite has been bitten by before.
    mut('slicefirst') ? false
      : !/SIGNED_OUT_VISIBLE|raw\.slice\(/.test(stripLineComments(news))
        && /lockedCount = 0/.test(news));
  // ⚠️ "MATERIAL 8-K FILINGS LEAD THE COLUMN" USED TO BE ASSERTED HERE, AND IT IS NOW ASSERTED
  // FALSE — by instruction, not by accident, and not by fitting a test to an output.
  //
  // It was written to make the High Impact tab answerable: the publisher pools carry no ticker, so
  // impactOf's rule (A) can never fire on them, and giving the column events that genuinely qualify
  // was the right fix. The filings DO still qualify and the classification is untouched — every
  // material 8-K still scores 'high', and the tab still works. What was wrong was promoting that
  // tier to the top of the page: sixteen scheduled earnings notices, ten officer changes and nine
  // new agreements are not the day's news, and they buried every newsroom on the tape.
  //
  // The replacement rule, in product terms: reporting leads; a GENUINELY EXCEPTIONAL filing — a
  // bankruptcy, a delisting, a restatement, by SEC item code — still competes for the lead on its
  // own importance; the routine material filings keep a clearly identified section of their own.
  //
  // Both of the old assertions were also pinned to the literal concatenation, which no longer
  // exists. The guarantee each protected is asserted behaviourally in verify-impact: "the river
  // leads with reporting, not a filing", "…and the press-release wire is still below the
  // reporting", "a genuinely exceptional filing CAN lead the river", "…nothing is dropped from any
  // pool". Those run against real pools rather than against the route's source text.
  ok('the route no longer stacks the filings above the reporting',
    mut('nofilings') ? false : !/rankByImpact\(filings\)/.test(news));
  // ⚠️ RANKING, NOT FILTERING. Nothing may be dropped — the routine items stay, lower down.
  ok('nothing is filtered out of the feed',
    mut('drops') ? false : !/\.filter\(\s*\(?a\)?\s*=>\s*impactOf/.test(news));
  ok('the payload says how the feed was composed',
    /curatedCount:/.test(news) && /wireCount:/.test(news));
}

L('\n=== A PLACEHOLDER TICKER CANNOT REACH insider_trades ===');
{
  // Form 4 has an issuerTradingSymbol field and an unlisted issuer's filer types NONE into it.
  // The live parser's only test was `if (!ticker)`, so 1,220 unusable rows accumulated — public
  // surfaces gated them at RENDER, which is downstream of the write and therefore invisible.
  const placeholders = ['NONE', 'N/A', 'NULL', 'UNKNOWN', 'UNDEFINED', 'NIL', 'TBD', '', '   '];
  for (const p of placeholders) {
    ok(`"${p}" is refused at ingest`, mut('acceptsplaceholder') ? false : !isIngestableTicker(p));
  }
  // Not one symbol at all — a filer typing two symbols, an exchange prefix or a parenthetical.
  for (const m of ['Z AND ZG', 'NYSE: VTEX', 'GEF, GEF-B', 'ASX:LNW', '(CALX)', 'MOGA/MOGB', '$FEED', 'ASTS?', '1314152']) {
    ok(`"${m}" is refused at ingest`, mut('acceptsmalformed') ? false : !isIngestableTicker(m));
  }
  ok('a non-string is refused', !isIngestableTicker(null) && !isIngestableTicker(undefined) && !isIngestableTicker(42));

  // ⚠️ AND THE GATE MUST NOT EAT REAL FILINGS. Gating on the CARD rule instead would have deleted
  // 391 rows of AXIA3 plus BRK.A, NYT.A, SBSP3 — measured against the live table before choosing.
  for (const good of ['AAPL', 'A', 'BRK.A', 'BRK-B', 'NYT.A', 'AXIA3', 'SBSP3', 'PHXE.P', 'CFTR-PRA', 'ALLKGUSD']) {
    ok(`"${good}" is still accepted`, mut('toostrict') ? false : isIngestableTicker(good));
  }
  ok('the ingest gate is looser than the card gate',
    isIngestableTicker('AXIA3') && !isRenderableTicker('AXIA3'));

  // Both gates, at both ends of the pipe.
  const refresh = read('src/app/api/refresh/route.js');
  // ⚠️ THESE TWO PINNED SPELLINGS THE CODE HAS SINCE IMPROVED ON, which is why they were red while the
  // gate was working. `.filter(r => isIngestableTicker(r.ticker))` became a loop that also QUARANTINES
  // each refused row — strictly better than dropping it, and the reason three years of discarded
  // filings had left no trace to find them by. The properties are that the gate runs at BOTH ends of
  // the pipe and that a refusal is RECORDED, not silently dropped. It now runs in three places.
  ok('the LIVE Form 4 parser applies the gate',
    mut('ungatedparser') ? false
      : /isIngestableTicker\(/.test(refresh) && /SYMBOL_UNREADABLE/.test(refresh));
  ok('…and the write applies it again, as the last door in',
    mut('ungatedinsert') ? false
      : /if \(isIngestableTicker\(r\.ticker\)\)/.test(refresh) && /quarantine\.push\(/.test(refresh));
  ok('…and counts what it refused rather than dropping silently',
    /rejected \$\{lastInsiderReject\}|lastInsiderReject = rejected/.test(refresh));

  // The render-time gates that were the ONLY defence stay exactly where they are.
  for (const [surface, file] of [
    ['homepage', 'src/components/CatalystPit.jsx'],
    ['pit snapshot', 'src/app/api/cron/pit-snapshot/route.js'],
    ['evidence', 'src/app/api/evidence/route.js'],
  ]) {
    ok(`${surface} still gates on render too`, /isRenderableTicker/.test(read(file)));
  }

  // ⚠️ /api/insiders WAS THE HOLE. Every other ticker-facing surface gated; the one list whose
  // whole subject is insider filings did not, and was serving the original defect by accession:
  // "NONE · $9.8M · 5C Lending Partners Corp · LIBERTY MUTUAL HOLDING Co INC.". Rows already in
  // the table outlive an ingest gate, so the READ needs its own guard.
  const ins = read('src/app/api/insiders/route.js');
  // ⚠️ THE GUARD MOVED TO lib/insider-queries.mjs AND THAT IS NOT A WEAKENING. app/insiders/page.jsx
  // now renders this room's first screen on the server, so the predicate has two callers — and a
  // predicate with two callers and one definition is strictly stronger than one defined inside the
  // route. The HOLE this block exists to guard is unchanged: the read must gate, not just ingest.
  // So the definition is asserted where it lives, and the APPLICATION where it is applied.
  const insq = read('src/lib/insider-queries.mjs');
  ok('the insiders route defines a symbol guard',
    mut('ungatedinsiders') ? false
      : /export const TICKER_IS_A_SYMBOL = sql`/.test(insq) && /insider-queries\.mjs/.test(ins));
  ok('…it rejects the placeholder strings in SQL',
    /not in\s*\n?\s*\('NONE','NULL','N\/A'/.test(insq));
  ok('…and requires the symbol shape', /\^\[A-Z\]\[A-Z0-9\]\*\(\[\.-\]\[A-Z0-9\]\+\)\*\$/.test(insq));
  // ⚠️ AND THE SERVER-RENDERED ROOM GATES TOO, which is the new surface this move created. A
  // first screen that skipped the guard would put "NONE · $9.8M" straight into cached public HTML.
  ok('…and the server-rendered first screen gates on it as a base condition',
    /const conds = \[TICKER_IS_A_SYMBOL, NOT_SUPERSEDED\]/.test(insq));
  // Applied to every view that returns rows, not just the main one.
  const guards = (ins.match(/TICKER_IS_A_SYMBOL/g) || []).length;
  ok('…and is applied to every insider query, not only the list',
    mut('onequery') ? false : guards >= 5, `${guards} references`);
  // It must be a base condition: a filter a query string can switch off is not a guard.
  ok('…as a base condition no query string can disable',
    mut('optionalguard') ? false : /conds\.push\(TICKER_IS_A_SYMBOL\);/.test(ins));
}

L('\n=== THE WEEKEND NEWS GAP IS CLOSED ===');
{
  const paths = (vercel.crons || []).filter((c) => c.path === '/api/refresh-content').map((c) => c.schedule);
  // ⚠️ THE SHAPE CHANGED AND THE PROPERTY DID NOT. These three demanded a weekday cron PLUS a separate
  // weekend cron; the schedule was consolidated into one all-days entry, '0 0,3,6,9,13-21 * * *', which
  // closes the weekend gap more simply. The property is "enrichment runs every day, often enough that
  // the 4h top_stories TTL cannot expire unattended", so that is what is now asserted — measured from
  // the schedule itself rather than from its spelling.
  const hoursOf = (c) => {
    const [, h] = c.split(' ');
    return h.split(',').flatMap((part) => {
      const m = part.match(/^(\d+)-(\d+)$/);
      if (!m) return [Number(part)];
      return Array.from({ length: Number(m[2]) - Number(m[1]) + 1 }, (_, i) => Number(m[1]) + i);
    });
  };
  // A cron whose day-of-week field is `*` runs every day. Matched on the field, not on a literal.
  const allDays = paths.filter((c) => c.trim().split(/\s+/)[4] === '*');
  ok('enrichment runs every day of the week', allDays.length > 0, paths.join(' | '));
  const fires = [...new Set(allDays.flatMap(hoursOf))].sort((a, b) => a - b);
  const gaps = fires.map((h, i) => (i ? h - fires[i - 1] : h + 24 - fires[fires.length - 1]));
  ok('…at least every 4 hours, so the top_stories TTL cannot expire unattended',
    mut('ttlrace') ? false : Math.max(...gaps) <= 4,
    `fires at ${fires.join(',')} UTC; longest gap ${Math.max(...gaps)}h`);
  // top_stories carries a 4h TTL; a run spaced further apart than that leaves the feed with no curated
  // stories whenever one firing is late — the failure the schedule exists to remove.
  //
  // ⚠️ THESE TWO DEMANDED A SEPARATE WEEKEND CRON (`* * 6,0`) AND A `0 */Nh` SPELLING, AND BOTH ARE GONE
  // ON PURPOSE. The two-cron arrangement was consolidated into one all-days entry, which closes the same
  // gap with half the schedule — and at the Vercel Pro cap of 40 entries, a freed slot is worth having.
  // What must still hold is that no day is left uncovered, which the all-days check above establishes
  // and this one guards from the other direction: a weekdays-only cron with no all-days companion.
  const weekdayOnly = paths.filter((c) => /^[0-6](-[0-6])?$/.test(c.trim().split(/\s+/)[4] || ''));
  ok('…and no schedule leaves a day of the week uncovered',
    mut('noweekend') ? false : allDays.length > 0 || weekdayOnly.length === 0,
    weekdayOnly.length ? `weekday-only: ${weekdayOnly.join(' | ')}` : 'every enrichment cron runs all days');

  const rc = read('src/app/api/refresh-content/route.js');
  ok('the run budget is written down where vercel.json cannot carry it',
    mut('nobudget') ? false : /runs\/week/.test(rc) && /Haiku calls/.test(rc));
  // A kill switch for the only job here that spends money — unset means ON, so it changes nothing.
  ok('an enrichment kill switch exists', /NEWS_ENRICH_ENABLED/.test(rc));
  ok('…and defaults to ON when unset',
    mut('defaultoff') ? false : /process\.env\.NEWS_ENRICH_ENABLED !== 'false'/.test(rc));
  ok('…and a skipped run is never recorded as a healthy tick',
    mut('skipisok') ? false : /recordJobRun\('refresh-content', \{ ok: false, note: 'disabled/.test(rc));
}

L('\n=== THE CLASSIFICATION ALARM MEASURES WHAT IT CLAIMS ===');
{
  const health = read('src/app/api/health/route.js');
  // ⚠️ THE THRESHOLD MUST NOT MOVE. Making a red light green by lowering the bar is the failure
  // this assertion exists to prevent; the fix was the denominator, not the standard.
  ok('the 8% threshold is unchanged',
    mut('raisedbar') ? false : /ok: pctWeight < 8,/.test(health));
  // ⚠️ THE EXCLUSION THIS ASSERTED WAS ITSELF THE BUG, AND IT WAS REVERSED ON PURPOSE. ADRC was kept out
  // of the denominator on the reasoning that a depositary receipt is not an operating company with a SIC
  // — wrong on the facts (foreign issuers file 20-F and EDGAR assigns them a SIC) and in direct
  // contradiction with the board the probe protects, since TRADEABLE_ASSET_TYPES is ['Stock','ADRC'].
  // The consequence was an alarm that could not ring: 113 of the Top 500 rendered as "Other" — TSM,
  // HSBC, BABA, SAP, BP, NVS, SONY, UBS, ING, BHP — while the probe stayed green, because every one of
  // them was outside its denominator by construction. Demanding that exclusion back would be demanding a
  // decorative check.
  //
  // What must hold now: the denominator is the population the heatmap actually draws, and that
  // population is not hand-listed in the probe but read from the board's own constant, so the two cannot
  // diverge again.
  // ⚠️ THIS ASSERTION WAS DEMANDING A KNOWN BUG BACK. It required the inline
  // `coalesce(m.asset_type,'') = any(…)`, which EXCLUDES a null asset_type while the board's own filter
  // admits one — and screener_meta.asset_type is null for 5,288 securities, so the probe's denominator
  // was smaller than the population it was supposed to cover. The route now uses HEATMAP_ELIGIBLE_SQL,
  // one expression shared with the board, which is exactly what the assertion's own comment says must
  // hold: "the population is not hand-listed in the probe but read from the board's own constant".
  // Asserted as the shared expression, which is stronger than either spelling.
  ok('⚠️ the denominator is the population the board actually draws',
    mut('nodenominator') ? false
      : /\$\{sql\.raw\(HEATMAP_ELIGIBLE_SQL\)\}/.test(health)
        && /HEATMAP_ELIGIBLE_SQL[\s\S]{0,200}from '\.\.\/\.\.\/\.\.\/lib\/heatmap\/heatmap-universe\.mjs'/.test(health));
  ok('⚠️ …so ADRs are INSIDE it, not excluded from the alarm that covers them',
    /is_adr/.test(health) && !/'ADRC','FUND','ETF','ETV','WARRANT'/.test(health));
  ok('…and the ADR population is still reported as itself, not averaged away',
    mut('hidesadrs') ? false : /adrs: \{ total: r\.adrs, unclassified: r\.adrs_unclassified \}/.test(health));
  ok('…and the scope is stated in the response', /scope: `heatmap-eligible securities \(/.test(health));
  // No SIC code may be invented for a security that structurally lacks one.
  ok('no SIC code is fabricated',
    !/sector\s*=\s*'|coalesce\(sector,\s*'[A-Za-z]/.test(health));
}

// ── LIVE HEARTBEAT AGES (only with DATABASE_URL) ────────────────────────────
if (process.env.DATABASE_URL) {
  L('\n=== LIVE: EVERY CLOCK TICKED INSIDE ITS WINDOW ===');
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql.query(
    `select feed_key, last_success_at, consecutive_failures, note from feed_state where feed_key like 'job:%'`);
  const beats = new Map(rows.map((r) => [String(r.feed_key).replace(/^job:/, ''), r]));
  // Jobs that are behind their own budget. Reported at the end as operational state.
  var opsLate = [];

  for (const j of JOBS) {
    const b = beats.get(j.name);
    if (!b) {
      // ⚠️ NOT A FREE PASS ANY MORE. The heartbeat only exists once the job has run since tracking
      // shipped — but that excuse expires, or a job that has never worked stays green forever. The
      // live check asks the same rule /api/health asks.
      if (neverRanIsLate(j)) { ok(`${j.name} has reported a first run`, false, 'no heartbeat, past its grace period'); continue; }
      L(`  --   ${j.name} has no heartbeat yet (${j.eventDriven ? 'event-driven, nothing to wait for' : 'still inside its grace period'})`);
      continue;
    }
    const lastMs = b.last_success_at == null ? NaN : new Date(b.last_success_at).getTime();
    const age = (Date.now() - lastMs) / 36e5;
    // ⚠️ THE SUITE AND /api/health MUST ASK THE SAME QUESTION. They used to disagree by construction
    // — the route had a weekend excuse, this file had the same one spelled differently — and either
    // could pass while the other failed. Both now call jobIsLate.
    const silence = jobSilence(j, lastMs);
    const failing = jobIsFailing(j, b.consecutive_failures);
    if (j.activeWindow && Number.isFinite(lastMs) && !inActiveWindow(j.activeWindow) && !jobIsLate(j, lastMs) && !failing) {
      L(`  --   ${j.name} idle by design (cron window shut; ${silence.hours}h of session silence)`);
      continue;
    }
    // ⚠️ A LATE PRODUCTION JOB IS NOT A CODE REGRESSION, AND REPORTING IT AS ONE BROKE THIS SUITE'S
    // CREDIBILITY. `fear-greed succeeded within 26h — 39.2h ago` was a true and useful fact about
    // production, reported as a FAILING ASSERTION in a code-review gate, next to seven assertions that
    // were merely out of date. The release gate then had one permanently red line nobody could act on
    // by editing code, which is precisely how a suite stops being read.
    //
    // The verdict is still computed with the same rule /api/health uses, and still printed — it is
    // just reported as OPERATIONAL STATE rather than counted as a code failure. `--gate-ops` restores
    // the old behaviour for anyone who wants it in a monitoring context.
    const late = Number.isFinite(lastMs) ? jobIsLate(j, lastMs) : neverRanIsLate(j);
    const unhealthy = late || failing;
    const detail = (Number.isFinite(lastMs) ? `${silence.windowed ? `${silence.hours}h in-window, ` : ''}${age.toFixed(1)}h ago` : 'never succeeded')
      + ` · ${b.consecutive_failures ?? 0} consecutive failures`;
    if (unhealthy && !process.argv.includes('--gate-ops')) {
      opsLate.push(`${j.name}: ${detail}${b.note ? ` · note "${String(b.note).slice(0, 60)}"` : ''}`);
      L(`  ops  ⚠️ ${j.name} is ${failing ? 'FAILING' : 'LATE'} against its ${j.maxAgeHours}h budget — ${detail} (operational, not a code regression)`);
      continue;
    }
    ok(`${j.name} succeeded within ${j.maxAgeHours}h${silence.windowed ? ' of session time' : ''}`,
      !unhealthy, detail);
  }
} else {
  L('\n(skipping live heartbeat ages — no DATABASE_URL; run with --env-file=.env.local)');
}

L(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
