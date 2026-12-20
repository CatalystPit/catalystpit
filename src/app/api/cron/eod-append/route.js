import { auth, clerkClient } from '@clerk/nextjs/server';
import { recordJobRun } from '../../../../lib/job-heartbeat';
import { appendLicensedEod, appendNote, seedNewTickers, seedNote } from '../../../../lib/market/eod-append.mjs';

export const runtime = 'nodejs';
export const maxDuration = 300;

// THE WRITER ticker_daily_candles DID NOT HAVE.
//
// Forty source files read that table — charts, the Screener, breadth, the heatmap, movers, Fear &
// Greed, Consensus, Evidence, the congressional leaderboard — and after Polygon's grouped-daily
// endpoint was retired for licensing, nothing extended it on a schedule. The replacement shipped as
// a script somebody ran. It was last run before the 2026-11-27 session, so 2026-11-30 landed with
// 186 of ~14,400 tickers and 2026-12-01 with 15 — both far below quorum, so every reader correctly
// held the old session and the whole product quietly showed two-day-old prices.
//
// lib/market/eod-append.mjs holds the rules; this route is the schedule, the authorization and the
// heartbeat around it.
const CRON_SECRET = process.env.CRON_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;

// ⚠️ 240s AGAINST A 300s CEILING. The pass stops itself before starting a request it might not
// finish; the remaining minute covers the in-flight insert, the heartbeat and the response. A pass
// cut off by Vercel instead of by its own budget reports nothing at all, which is the one outcome
// this job exists to prevent.
const BUDGET_MS = 240_000;

async function isAdmin() {
  try {
    const { userId } = await auth();
    if (!userId || !ADMIN_EMAIL) return false;
    const u = await (await clerkClient()).users.getUser(userId);
    const email = u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId)?.emailAddress
      || u.emailAddresses[0]?.emailAddress;
    return !!email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  } catch { return false; }
}

const beat = async (ok, seen, note) => {
  try { await recordJobRun('eod-append', { ok, seen: Number(seen) || 0, note: note ? String(note).slice(0, 180) : null }); }
  catch { /* never fail the job on its own telemetry */ }
};

// ⚠️ THE SEEDING VERDICT, ON ITS OWN CLOCK. `ok` is the pass's own answer, which is false only for
// `vendor_down` — every attempt failing in transport with not one refusal among them. A refusal is the
// vendor correctly saying a symbol does not exist, and twenty-five of those is a healthy pass.
const beatSeed = async (seed) => {
  try {
    await recordJobRun('eod-seed', {
      ok: seed?.ok !== false,
      seen: Number(seed?.seeded) || 0,
      note: seedNote(seed),
    });
  } catch { /* never fail the job on its own telemetry */ }
};

export async function GET(request) {
  const isVercelCron = request.headers.get('x-vercel-cron') === '1';
  let authorized = isVercelCron || request.headers.get('authorization') === `Bearer ${CRON_SECRET}`;
  if (!authorized) authorized = await isAdmin();
  if (!authorized) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  // THE START BEAT, for the same reason the screener needed one: last_polled_at moving without
  // last_success_at is a run that died, and last_polled_at not moving at all is a firing that never
  // came. A 300-second kill reaches no catch block, so the clock has to move first.
  await beat(false, 0, 'started');

  try {
    const started = Date.now();
    let historyRepair = null;
    // One approved finite repair on the existing job, never on previews. Require the real
    // configured secret even though the regular Vercel cron also accepts its platform marker.
    if (process.env.VERCEL_ENV === 'production' && CRON_SECRET &&
        request.headers.get('authorization') === `Bearer ${CRON_SECRET}`) {
      try {
        const { runApprovedHistoryRepair } = await import('../../../../lib/market/history-repair-runner.mjs');
        historyRepair = await runApprovedHistoryRepair({ budgetMs: 140_000 });
      } catch {
        console.log('[history-repair] pass interrupted; inspect cursor and per-symbol results');
        historyRepair = { active: false, reason: 'repair_pass_interrupted' };
      }
    }
    const res = await appendLicensedEod({ budgetMs: Math.max(20_000, BUDGET_MS - (Date.now() - started)) });
    const note = appendNote(res);
    console.log(`[eod-append] ${note}`);
    for (const p of res.problems.slice(0, 5)) console.log(`[eod-append] ${p}`);

    // ⚠️ SEEDING RIDES THIS INVOCATION, because appendQueue CANNOT REACH A NEW SYMBOL. That queue is
    // "tickers whose last bar is older than the last completed session", read from
    // ticker_daily_candles — so a ticker with NO bars has no last bar, never enters it, and would
    // never be extended. Measured 2026-12-19: SLTE, TSGB, MSGK and SRTM were all in screener_stocks,
    // all filing 8-Ks, all with zero candles and therefore no price. Nothing was red.
    //
    // ⚠️ AFTER THE APPEND AND OUT OF WHAT IS LEFT OF THE BUDGET. Extending the market is the job;
    // seeding is the hole in it. A seed is also the more expensive request — a two-year series rather
    // than one bar — so it must never be able to crowd out the daily pass. Whatever time the append
    // did not use is what seeding gets, and zero is a perfectly good answer.
    //
    // ⚠️ AND IT IS WRAPPED. A seeding failure must not fail the append that already succeeded.
    let seed = null;
    const left = BUDGET_MS - (Date.now() - started);
    if (left > 20_000) {
      try {
        seed = await seedNewTickers({ budgetMs: Math.min(left - 10_000, 90_000) });
        if (seed.examined) {
          console.log(`[eod-append] seed ${seedNote(seed)}`);
          for (const p of seed.problems.slice(0, 5)) console.log(`[eod-append] seed ${p}`);
        }
        // ⚠️ SEEDING GETS ITS OWN HEARTBEAT, BECAUSE THE APPEND'S SAYS NOTHING ABOUT IT. The verdict
        // was logged here and then thrown away: `beat(res.ok, …)` carries only the append result, so a
        // seeding pass where every single request timed out — `vendor_down`, the one unhealthy
        // outcome — left /api/health entirely green. A console line is not monitoring.
        //
        // ⚠️ AND THEY STAY INDEPENDENT IN BOTH DIRECTIONS. A dead vendor must not mark the append
        // failed when the append extended the whole market, and a healthy vendor must not cover for
        // an append that wrote nothing. Two clocks, two answers; see TRACKED_JOBS.
        await beatSeed(seed);
      } catch (e) {
        // ⚠️ A THROW IS A FAILED SEED, AND IT USED TO BE A LOG LINE ONLY. Every classified outcome
        // reached the heartbeat and the one unclassified outcome — the pass blowing up — did not, so
        // the single case where we know least left `eod-seed` showing whatever yesterday said. A
        // database error, a bad migration or a bug in the queue itself all land here.
        //
        // ⚠️ AND IT IS RECORDED AS "COULD NOT CHECK", NOT AS A VENDOR VERDICT. seedQueue reads the
        // database before any vendor call, so a throw is at least as likely to be ours as theirs;
        // calling it vendor_down would blame the feed for our own exception.
        const why = String(e?.message || e).slice(0, 120);
        console.log(`[eod-append] seeding threw: ${why}`);
        await beatSeed({ ok: false, outcome: 'threw', seeded: 0, examined: 0, reason: why });
      }
    }
    // ⚠️ AND A PASS THAT NEVER RAN IS NOT A PASS THAT SUCCEEDED. When the append consumed the budget
    // there is no seeding verdict at all, and leaving the clock untouched means the last verdict — good
    // or bad — stands in for a check that did not happen. Recorded as skipped, which is healthy: the
    // append having needed the whole invocation is the correct reason to skip.
    else await beatSeed({ ok: true, outcome: 'skipped', seeded: 0, examined: 0, reason: `append used ${Math.round(res.ms / 1000)}s of the budget` });
    // `seen` is tickers extended, so the heartbeat distinguishes "nothing to do" (0, done) from
    // "could not do anything" (0, not done) — which recordJobRun's own ok flag then separates.
    await beat(res.ok, res.extended, note);
    return Response.json({ ...res, seed, historyRepair, problems: res.problems.slice(0, 20) }, res.ok ? undefined : { status: 500 });
  } catch (e) {
    console.log(`[eod-append] failed: ${e.message}`);
    await beat(false, 0, e.message);
    return Response.json({ ok: false, error: e.message }, { status: 500 });
  }
}
