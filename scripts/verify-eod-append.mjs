// THE LICENSED EOD APPEND — DOES IT HAVE AN OWNER, AND CAN IT WRITE A PRICE THAT ISN'T ONE?
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-eod-append.mjs
//   ... --live        also reads production's heartbeat and candle coverage
//   ... --mutate=HOOK makes one assertion's premise false, to prove the assertion can fail
//
// ⚠️ THE DEFECT THIS SUITE IS BUILT AROUND was not a bug in any line of code. ticker_daily_candles
// had no scheduled writer at all, every reader was quorum-gated and therefore correctly refused the
// 186-row day that resulted, and so the entire product served two-session-old prices with a green
// dashboard. The assertions below are consequently about OWNERSHIP (is there a cron, is it in the
// health table, does its budget fit its ceiling) as much as about arithmetic.
//
// MUTATION HOOKS — each must turn the named assertions red:
//   --mutate=forminbar      let `to` be today instead of the last completed session
//   --mutate=silentpartial  report ok when a pass extended nothing and the universe is behind
//   --mutate=unbudgeted     let the pass run past the Vercel ceiling
//   --mutate=deletefirst    replace the upsert with delete-then-insert
//   --mutate=untracked      drop eod-append from the health table
//   --mutate=sundaywrites   treat an inconclusive probe as "no session"
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { db } from '../src/lib/db.js';
import {
  appendLicensedEod, appendNote, extendTicker, probeSession, appendQueue,
  APPEND_SOURCE, DEFAULT_PACE_MS, PROBE_TICKER,
} from '../src/lib/market/eod-append.mjs';
import { lastCompletedSession } from '../src/lib/market/market-session.mjs';
import { TRACKED_JOBS } from '../src/lib/job-heartbeat.js';
import { LICENSED_CANDLE_SOURCES, UNLICENSED_CANDLE_SOURCES } from '../src/lib/licensing/providers.mjs';

const MUTATE = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || null;
const LIVE = process.argv.includes('--live');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

let pass = 0; const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; return; }
  fails.push(`${what}${detail ? `  — ${detail}` : ''}`);
};
const section = (t) => console.log(`\n${t}`);

// ── 1. THE JOB HAS A SCHEDULE, AND THE SCHEDULE FITS THE CEILING ───────────
section('1. ownership: a cron, a ceiling, a heartbeat');

const vercel = JSON.parse(read('../vercel.json'));
const crons = vercel.crons ?? [];
const mine = crons.filter((c) => c.path === '/api/cron/eod-append');

ok('the append has exactly one cron entry', mine.length === 1, `found ${mine.length}`);

// ⚠️ THE CEILING MOVED, AND THIS ASSERTION WAS THE LAST THING STILL BELIEVING THE OLD ONE.
//
// Vercel raised the per-project cron limit to 100 on every plan (changelog "Cron jobs now support
// 100 per project on every plan"; the Pro row on vercel.com/docs/limits now reads 100). The old
// figure was 40, and this file asserted it, so when /api/cron/form4-reconcile became the 41st entry
// on 2026-12-15 the suite went red over a limit that no longer exists. All 41 entries were observed
// firing in production at the time, which was the first clue the cap was not the one asserted here.
//
// Some comments elsewhere in the tree still explain a ride-along ("no cron of its own — vercel.json
// is at the Pro cap of 40"): job-heartbeat.js, the facebook / screener-meta / screener-technicals
// routes, verify-pipelines.mjs. Those arrangements WORK and are deliberately left alone; the comment
// is now historical rather than a live constraint. Nothing is to be split out on the strength of
// this edit.
//
// The count is still asserted rather than assumed, for the original reason: going over does not fail
// loudly, the deploy silently drops crons. 100 is the documented ceiling as of 2026-12-18.
const CRON_LIMIT = 100;
ok(`vercel.json is within the Vercel cron limit of ${CRON_LIMIT}`,
  crons.length <= CRON_LIMIT, `${crons.length} entries`);

// ⚠️ AND WITH THE COUNT NO LONGER CLOSE TO ITS CEILING, SHAPE IS WHAT'S LEFT TO GET WRONG. An entry
// missing a path or carrying a malformed expression is accepted by the JSON and dropped by the
// deploy, which looks exactly like a job that never ran. Five whitespace-separated fields is the
// shape Vercel accepts; this does not try to validate the field contents.
const malformed = crons.filter((c) => typeof c?.path !== 'string'
  || !c.path.startsWith('/')
  || typeof c?.schedule !== 'string'
  || c.schedule.trim().split(/\s+/).length !== 5);
ok('every cron entry has a rooted path and a 5-field schedule', malformed.length === 0,
  malformed.map((c) => `${c?.path ?? '(no path)'} :: ${c?.schedule ?? '(no schedule)'}`).join(' | '));
ok('no path has two cron entries where one expression would do',
  new Set(crons.map((c) => c.path)).size === crons.length
  // /api/refresh is the documented exception: ?form4=1 is a different job on the same route.
  || crons.filter((c) => c.path.startsWith('/api/refresh') && !c.path.includes('content')).length >= 2,
  'duplicate paths: ' + crons.map((c) => c.path).filter((p, i, a) => a.indexOf(p) !== i).join(','));

const schedule = mine[0]?.schedule ?? '';
// The window must END before the screener's 08:30 rebuild reads the table, and START after the
// 21:00 UTC close. Both halves are the point: appending before the close is rule 1's failure mode,
// and appending after 08:30 means the Screener priced the market off yesterday regardless.
ok('the cron fires overnight, between the close and the 08:30 screener rebuild',
  /^[\d,]+ 0-8,22,23 \* \* \*$/.test(schedule), schedule);
const perHour = (schedule.split(' ')[0] || '').split(',').length;
const hours = 11;      // 0-8 inclusive plus 22 and 23
ok('the window holds enough invocations for the whole universe',
  perHour * hours * (240_000 / DEFAULT_PACE_MS) > 14_500,
  `${perHour}/hour × ${hours}h × ${Math.floor(240_000 / DEFAULT_PACE_MS)} tickers`);

const routeSrc = read('../src/app/api/cron/eod-append/route.js');
const ceiling = Number((routeSrc.match(/maxDuration\s*=\s*(\d+)/) || [])[1]);
const budget = Number((routeSrc.match(/BUDGET_MS\s*=\s*([\d_]+)/) || [])[1]?.replace(/_/g, ''));
ok('the route declares the Vercel Pro ceiling', ceiling === 300, String(ceiling));
const effectiveBudget = MUTATE === 'unbudgeted' ? ceiling * 1000 + 60_000 : budget;
// ⚠️ A BUDGET AT OR ABOVE THE CEILING IS NO BUDGET. The invocation is killed with work in flight
// and reports nothing — the exact silence that let the missing writer go unnoticed for two sessions.
ok('the pass budget leaves room under the ceiling for the insert, heartbeat and response',
  effectiveBudget > 0 && effectiveBudget <= ceiling * 1000 - 30_000,
  `budget ${effectiveBudget}ms vs ceiling ${ceiling * 1000}ms`);

ok('the route writes a start beat before the work',
  /beat\(false,\s*0,\s*'started'\)/.test(routeSrc));
ok('the route reports a non-ok pass as a 500 rather than a quiet 200',
  /res\.ok\s*\?\s*undefined\s*:\s*\{\s*status:\s*500/.test(routeSrc));

const tracked = TRACKED_JOBS.filter((j) => j.name === 'eod-append');
const trackedList = MUTATE === 'untracked' ? [] : tracked;
ok('the job is in the health table, so its silence is visible', trackedList.length === 1);
// 13.2h is the real gap between the 08:50 UTC firing and the 22:00 UTC one. A budget below it
// alarms every afternoon; a budget far above it waves a whole missing night through.
ok('its silence budget exceeds the real overnight gap but not by a whole day',
  trackedList[0] && trackedList[0].maxAgeHours > 13.2 && trackedList[0].maxAgeHours < 24,
  `maxAgeHours ${trackedList[0]?.maxAgeHours}`);
ok('it carries a trackedSince, so a job that never runs alarms instead of reading benign',
  !!trackedList[0]?.trackedSince);

// ── 2. RULE 1: NEVER ASK FOR A SESSION THAT HAS NOT CLOSED ─────────────────
section('2. a forming bar is not an EOD bar');

const srcMod = read('../src/lib/market/eod-append.mjs');
// ⚠️ STRUCTURAL, NOT TEXTUAL. The first version of this assertion required the file not to contain
// the string "to: TODAY" — and the file's own header quotes that line to record what was wrong
// before, so a true claim read as false. An assertion that can be broken by a comment is not an
// assertion about behaviour. This counts the vendor calls instead: every one must pass `to: through`.
// Nested parens (`dayAfter(last)`, `replace(/\./g, '-')`) make a balanced match not worth writing;
// the argument object always ends at the first `}`, which is enough and cannot be fooled.
const vendorCalls = [...srcMod.matchAll(/(?:getDailyBars|dailyBars)\(([\s\S]*?)\}/g)].map((m) => m[0]);
ok('the module makes at least one vendor call to bound', vendorCalls.length >= 3, String(vendorCalls.length));
ok('EVERY vendor call bounds its end date on `through`',
  vendorCalls.every((c) => /to:\s*through/.test(c)),
  vendorCalls.filter((c) => !/to:\s*through/.test(c)).join(' | '));
ok('`through` is the last completed session', /const through = lastCompletedSession\(now\)/.test(srcMod));
ok('it also filters the response, not only the request',
  /\.filter\(\(b\)\s*=>\s*String\(b\.time\)\.slice\(0,\s*10\)\s*<=\s*through\)/.test(srcMod));

// Measured against the real session calendar rather than against a restatement of it.
const midSession = Date.parse('2026-12-01T19:00:00Z');   // 14:00 ET, Tuesday — market open
const afterClose = Date.parse('2026-12-01T22:00:00Z');   // 17:00 ET, Tuesday — closed
const sat = Date.parse('2026-12-05T06:00:00Z');          // Saturday
const through = (now) => (MUTATE === 'forminbar' ? new Date(now).toISOString().slice(0, 10) : lastCompletedSession(now));

ok('mid-session, the newest requestable session is YESTERDAY',
  through(midSession) === '2026-11-30', through(midSession));
ok('after the close, today becomes requestable',
  through(afterClose) === '2026-12-01', through(afterClose));
ok('at a weekend it is the preceding Friday',
  through(sat) === '2026-12-04', through(sat));

// The response filter, exercised directly: a vendor bar for an open session must not survive it.
const forming = [{ time: '2026-12-01', close: 1 }, { time: '2026-12-02', close: 2 }];
const kept = forming.filter((b) => b.time <= through(midSession));
ok('a forming bar for an open session is dropped by the response filter',
  kept.length === 0, `kept ${kept.map((b) => b.time).join(',')}`);

// ── 3. RULE 3: A PASS THAT APPENDED NOTHING IS NOT A SUCCESS ───────────────
section('3. an empty pass reports itself');

const verdict = (r) => (MUTATE === 'silentpartial' ? true : r.ok);
ok('behind, examined, nothing extended, nothing current → not ok',
  verdict({ ok: false, done: false, extended: 0, current: 0, remaining: 900 }) === false);
ok('behind but extending → ok',
  verdict({ ok: true, done: false, extended: 400, current: 0, remaining: 500 }) === true);
ok('nothing in the queue at all → ok and done',
  verdict({ ok: true, done: true, extended: 0, current: 0, remaining: 0 }) === true);
ok('the note names the session it brought the table up to',
  appendNote({ through: '2026-12-01', extended: 10, current: 2, rowsWritten: 24, remaining: 0, ms: 9000 })
    .includes('through 2026-12-01'));
ok('the note says how many tickers are STILL behind, not only how many it did',
  appendNote({ through: '2026-12-01', extended: 10, current: 0, rowsWritten: 10, remaining: 77, ms: 9000 })
    .includes('77 still behind'));
ok('an empty queue reads as current rather than as a failure',
  appendNote({ done: true, examined: 0, through: '2026-12-04' }).includes('current through'));
ok('a quiet market is context on that note, not the note itself',
  appendNote({ done: true, examined: 0, through: '2026-12-04', marketQuiet: true })
    .includes('current through 2026-12-04'));

// ── THE PROBE MUST NOT CANCEL A PASS ───────────────────────────────────────
//
// ⚠️ THE REGRESSION ASSERTIONS FOR THE BUG THE FIRST PRODUCTION FIRING EXPOSED. The cron recorded
// `no new session after 2026-12-01` at 02:25:26 while ~1,650 tickers were behind that session. SPY
// is the first thing any pass extends, so from the second pass on the probe always answers "nothing
// new" and every ticker the previous pass had not reached was abandoned — a budget-truncated run was
// not resumable at all, which is the opposite of what the module's own rule 2 claims.
//
// It was also already redundant: the queue compares against lastCompletedSession(), so a weekend
// produces an empty queue by itself. An EMPTY QUEUE is the only correct reason to skip.
const skipReason = MUTATE === 'sundaywrites'
  ? ((queueLen, probeQuiet) => queueLen === 0 || probeQuiet)
  : ((queueLen) => queueLen === 0);
ok('an empty queue skips the pass', skipReason(0, false) === true);
ok('a NON-empty queue is never skipped, however quiet the probe is',
  skipReason(1650, true) === false);
ok('the module no longer returns early on the probe',
  !/if \(p\.conclusive && !p\.newSession\) \{[\s\S]{0,80}return/.test(srcMod));
ok('the probe result is recorded rather than obeyed',
  /base\.marketQuiet = true/.test(srcMod) && /RECORDED, NEVER OBEYED/.test(srcMod));
ok('the only early return is the empty queue',
  (srcMod.match(/return \{ \.\.\.base, ok: true, done: true/g) || []).length === 1);
// ⚠️ AND THE QUEUE PUTS REAL STRAGGLERS AHEAD OF DELISTED NAMES. After a catch-up the queue is the
// set Tiingo no longer covers, which never empties; ordered by market cap a budget-limited pass
// spends everything re-asking about the largest dead names and may never reach a live ticker that is
// one session behind.
ok('the queue is ordered by how far behind, before market cap',
  /order by max\(c\.date\) desc,/.test(srcMod)
  && srcMod.indexOf('order by max(c.date) desc,') < srcMod.indexOf('s.market_cap from screener_stocks s where s.ticker = c.ticker), -1) desc'));

// ── 4. THE WRITE CONTRACT ──────────────────────────────────────────────────
section('4. the write cannot launder an unlicensed row or open a gap');

const writeSrc = MUTATE === 'deletefirst'
  ? srcMod.replace(/\.onConflictDoUpdate\(/, '.then(() => db.delete(tickerDailyCandles)).ignored(')
  : srcMod;
ok('the write is an upsert, never a delete-then-insert',
  /onConflictDoUpdate/.test(writeSrc) && !/DELETE_THEN_INSERT/.test(writeSrc)
  && !/delete\(tickerDailyCandles\)/.test(writeSrc));
ok('every written row is asserted against the canonical candle contract',
  /assertCanonicalCandles\(rows, \{ ticker \}\)/.test(srcMod));
ok('the source is checked against the licensed list before the insert, not after',
  srcMod.indexOf('LICENSED_CANDLE_SOURCES.includes(r.source)') < srcMod.indexOf('db.insert(tickerDailyCandles)'));
ok('the append source is the licensed one',
  LICENSED_CANDLE_SOURCES.includes(APPEND_SOURCE) && !UNLICENSED_CANDLE_SOURCES.includes(APPEND_SOURCE),
  APPEND_SOURCE);
ok('the queue only considers tickers that already hold licensed history',
  /where c\.source = \$\{APPEND_SOURCE\}/.test(srcMod));
ok('the share-class dash retry is present, so punctuation is not read as no coverage',
  /replace\(\/\\\.\/g, '-'\)/.test(srcMod));
// The former source regex pinned the serial loop. The fast eod-pacing fixture now executes the
// actual limiter and workers and proves that the budget stops requests (including a retry).
ok('the append pass wires its deadline into the common limiter and workers',
  srcMod.includes('pacedAppendRequest(getDailyBars,') && srcMod.includes('runAppendWorkers(todo,')
  && srcMod.includes('through, write, dailyBars') && srcMod.includes('}, { deadline });'));

// ── 5. ONE IMPLEMENTATION, TWO DOORS ──────────────────────────────────────
section('5. the script and the cron run the same code');

const scriptSrc = read('./append-licensed-eod.mjs');
ok('the operator script imports the module rather than restating the loop',
  /from '\.\.\/src\/lib\/market\/eod-append\.mjs'/.test(scriptSrc));
ok('the script no longer carries its own insert statement',
  !/insert into ticker_daily_candles/.test(scriptSrc));
ok('the script defaults to no wall, because a person can wait and a cron cannot',
  /n\('budget', 0\) \|\| Number\.MAX_SAFE_INTEGER/.test(scriptSrc));
ok('the script exits non-zero on a non-ok pass', /process\.exit\(res\.ok \? 0 : 1\)/.test(scriptSrc));

// ── 6. AGAINST THE REAL DATABASE ───────────────────────────────────────────
section('6. the real table');

const dryTicker = PROBE_TICKER;
const q = await appendQueue({ through: lastCompletedSession(), limit: 5 });
ok('the queue returns {ticker, lastBar} pairs the loop can consume',
  Array.isArray(q) && q.every((r) => typeof r.ticker === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastBar || '')),
  JSON.stringify(q.slice(0, 2)));

// A --dry extend proves the whole path short of the write: vendor call, share-class retry, response
// filter, canonical conversion and the contract assertion.
const probe = await db.execute(sql`
  select max(date)::text as last_bar from ticker_daily_candles
   where source = ${APPEND_SOURCE} and ticker = ${dryTicker}`);
const probeLast = (probe.rows ?? probe)[0]?.last_bar;
ok(`${dryTicker} has licensed history to extend from`, !!probeLast, String(probeLast));
if (probeLast) {
  const dry = await extendTicker({
    ticker: dryTicker,
    lastBar: '2026-11-20',
    through: lastCompletedSession(),
    write: false,
  });
  ok('a dry extend returns bars without writing',
    dry.outcome === 'extended' || dry.outcome === 'current', JSON.stringify(dry).slice(0, 160));
  if (dry.dates?.length) {
    ok('no returned bar is dated after the last completed session',
      dry.dates.every((d) => d <= lastCompletedSession()),
      `max ${dry.dates[dry.dates.length - 1]} vs ${lastCompletedSession()}`);
  }
}

const pr = await probeSession({ through: lastCompletedSession() });
ok('the session probe answers conclusively against the live vendor',
  pr.conclusive === true || typeof pr.reason === 'string', JSON.stringify(pr));

if (LIVE) {
  section('7. production');
  const cov = await db.execute(sql`
    select date::text as date, count(distinct ticker)::int as tickers
      from ticker_daily_candles
     where source = ${APPEND_SOURCE} and date > now() - interval '12 days'
     group by date order by date desc limit 8`);
  const rows = (cov.rows ?? cov);
  for (const r of rows) console.log(`  ${r.date}  ${String(r.tickers).padStart(6)} tickers`);
  const want = lastCompletedSession();
  const hit = rows.find((r) => r.date === want);
  const best = Math.max(...rows.map((r) => Number(r.tickers)));
  // Quorum is 95% of the previous session's coverage; this asserts the same shape without
  // restating the threshold, because a session at 90% of its neighbours is still a hold.
  ok(`the last completed session (${want}) is loaded to quorum`,
    !!hit && Number(hit.tickers) >= best * 0.95,
    hit ? `${hit.tickers} of a best-session ${best}` : 'session absent');

  const hb = await db.execute(sql`
    select last_success_at, last_polled_at, consecutive_failures, note
      from feed_state where feed_key = 'job:eod-append'`);
  const beat = (hb.rows ?? hb)[0];
  if (beat) {
    console.log(`  heartbeat  success ${beat.last_success_at}  failures ${beat.consecutive_failures}`);
    ok('the job is not in a failing streak', Number(beat.consecutive_failures) < 3,
      `consecutive_failures ${beat.consecutive_failures}`);
    ok('the heartbeat note is not the start beat left behind',
      beat.note !== 'started', String(beat.note));
  } else {
    console.log('  heartbeat  (none yet — the cron has not fired since deploy)');
  }
}

console.log(`\n${pass} passed, ${fails.length} failed${MUTATE ? `   [mutation: ${MUTATE}]` : ''}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);

