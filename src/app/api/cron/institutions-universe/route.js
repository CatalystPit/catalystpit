import { auth, clerkClient } from '@clerk/nextjs/server';
import { runInstitutionsUniverse, ingestFiler, setSecPassDeadline } from '../../../../lib/institutions-universe';
import { recordJobRun, recordJobProgress } from '../../../../lib/job-heartbeat';
import { refreshBreadth } from '../../../../lib/fund-breadth.mjs';

export const runtime = 'nodejs';
export const maxDuration = 300;

// Auto-discovers EVERY SEC 13F filer from the quarterly full-index and ingests their holdings
// (amendment-aware) — no curated list. Bounded per run; drives to full coverage across runs.
// Auth: x-vercel-cron OR Bearer CRON_SECRET OR admin (ADMIN_EMAIL). Params: ?indexes= ?ingestCap= ?tickerCap=.
const CRON_SECRET = process.env.CRON_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;

async function isAdmin() {
  try {
    const { userId } = await auth();
    if (!userId || !ADMIN_EMAIL) return false;
    const u = await (await clerkClient()).users.getUser(userId);
    const email = u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId)?.emailAddress || u.emailAddresses[0]?.emailAddress;
    return !!email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  } catch { return false; }
}

export async function GET(request) {
  const isVercelCron = request.headers.get('x-vercel-cron') === '1';
  let authorized = isVercelCron || request.headers.get('authorization') === `Bearer ${CRON_SECRET}`;
  if (!authorized) authorized = await isAdmin();
  if (!authorized) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const sp = new URL(request.url).searchParams;
  const indexes = Math.min(8, Math.max(1, parseInt(sp.get('indexes') || '2', 10) || 2));
  // Default 150 so each run uses its full ~250s budget (time-bounded ~140 filers/run) instead of
  // stopping early at 60 — clears the ingestion backlog roughly twice as fast.
  const ingestCap = Math.min(400, Math.max(5, parseInt(sp.get('ingestCap') || '150', 10) || 150));
  const tickerCap = Math.min(20000, Math.max(50, parseInt(sp.get('tickerCap') || '500', 10) || 500));
  const tickerOnly = sp.get('tickerOnly') === '1';   // skip ingest, just drain the ticker→logo backlog
  const cleanup = sp.get('cleanup') === '1';          // one-time purge of junk/bond "tickers"
  // Targeted authoritative re-resolution of the CUSIPs on tickers carrying more than one issuer.
  // Repair step, not steady state: it runs alone, asks OpenFIGI directly for a security-level answer
  // and overwrites the name-inferred mappings that put unrelated funds on a sponsor's ticker.
  // OPENFIGI_KEY is read server-side inside the resolver and never leaves it; the response carries
  // counts only, never a CUSIP or a mapping.
  const disputed = sp.get('disputed') === '1';

  // Re-ingest specific filers. Needed for repairs: a standalone node script cannot import this
  // module (it reaches lib/db, whose extensionless imports only resolve under Next), so targeted
  // re-ingestion runs through the same authorized entry point the cron uses.
  const only = sp.get('cik');
  if (only) {
    // ⚠️ THIS PATH CALLS ingestFiler DIRECTLY, SO IT OWNS ITS OWN SEC DEADLINE. Every entry point
    // has to state its window at the moment it starts work — a request admitted against no deadline
    // can hang for the whole function, which is exactly the defect that kept killing the scheduled
    // pass. 240s leaves 60 of the route's 300 for the response.
    setSecPassDeadline(Date.now() + 240_000);
    const from = sp.get('from') || '2025-09-30';
    const out = [];
    for (const c of only.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 50)) {
      out.push({ cik: c, ...(await ingestFiler(c, from)) });
    }
    return Response.json({ ok: true, reingested: out });
  }

  // ⚠️ THE CLOCK MOVES BEFORE THE WORK, because this pass was being killed before it could report.
  //
  // Measured 2026-11-30: fund_filings was gaining ~125 filings an hour while this job's row read
  // last_polled_at === last_success_at === 08:05. Four hours of successful ingestion were invisible
  // — the heartbeat is written after the pass returns, and the pass was not returning. The record
  // now distinguishes "ran and died" from "never fired", which is the only way to tell a timeout
  // from a missed cron. See the budget walls in runInstitutionsUniverse for the other half.
  try { await recordJobRun('institutions', { ok: false, note: 'started' }); } catch { /* telemetry */ }

  try {
    const res = await runInstitutionsUniverse({
      indexes, ingestCap, tickerCap, tickerOnly, cleanup, disputed,
      // ⚠️ THE PASS SAYS HOW FAR IT GOT WHILE IT IS STILL GOING. recordJobProgress moves the note
      // and last_polled_at only — never the success clock and never the failure counter, or four
      // notes a run would make jobIsFailing report every normal pass as an outage.
      onPhase: (note) => recordJobProgress('institutions', note),
    });
    console.log(`[institutions-universe] ${JSON.stringify(res)}`);

    // ⚠️ THE BREADTH SUMMARY IS REFRESHED HERE BECAUSE THIS IS THE ONLY WRITER TO fund_holdings.
    // Three readers now read fund_holdings_breadth instead of aggregating count(distinct cik),
    // which was 120.7 hours of execution over 19 days across two queryids. Refreshing anywhere
    // else would let the summary lag the data it summarises.
    //
    // ⚠️ GATED ON THE INGEST HAVING WRITTEN SOMETHING, because the fingerprint scan is itself as
    // expensive as the thing it protects: MEASURED at 134,836ms against an unchanged database, since
    // deciding "nothing changed" still aggregates all 20.6M rows. Hourly, that would spend ~54
    // minutes of compute a day to discover — almost every time — that quarterly data is unchanged.
    // That would have cancelled out a good part of what this optimisation just saved.
    //
    // institutions-universe is the ONLY writer to fund_holdings, so storedNow is an exact signal for
    // new rows and costs nothing to read. A correction or deletion made OUTSIDE this job would not
    // set it, which is what the daily full recompute is for: once a day the fingerprint is bypassed
    // entirely and every quarter is rebuilt, so correctness never depends on the fast path.
    //
    // ⚠️ IT CANNOT FAIL THE INGEST THAT FEEDS IT. The filings are already committed by this point;
    // a summary that is an hour stale is a far smaller problem than a 500 on the job that writes
    // the underlying data, so this swallows its own error and reports it in the note.
    let breadthNote = '';
    try {
      const fullHour = new Date().getUTCHours() === 8;
      const wrote = Number(res?.storedNow ?? 0) > 0;
      if (wrote || fullHour) {
        const b = await refreshBreadth({ full: fullHour });
        if (b.quarters) breadthNote = ` · breadth ${b.quarters}q/${b.pairs}p${b.pruned ? '/-' + b.pruned : ''}`;
      }
    } catch (e) {
      console.error('[institutions-universe] breadth refresh failed:', String(e?.message || e).slice(0, 120));
      breadthNote = ' · breadth REFRESH FAILED';
    }
    // 13F is quarterly by nature: outside a filing window this legitimately ingests nothing for
    // weeks, which is exactly why the tick has to be recorded separately from the data.
    await recordJobRun('institutions', {
      ok: true,
      seen: res?.storedNow ?? res?.filings ?? res?.ingested ?? 0,
      // ⚠️ THE NOTE CARRIES THE PASS, NOT THE ARGUMENT. "indexes 2" was constant on every run, so
      // the one public line about this job said nothing about whether it did anything. A pass that
      // ingests 0 filers with 6,574 outstanding is now visibly different from a quiet quarter.
      // ⚠️ THE PHASES AND THE SKIPS ARE IN THE NOTE, because this job's failure mode was invisible
      // for weeks: it ran, wrote filings, and was killed before it could report. /api/health is
      // where that has to be legible without a local experiment.
      note: `${res?.ingestedNow ?? 0} filers · ${res?.storedNow ?? 0} filings · ${res?.classified ?? 0} classified`
        + ` · ${res?.filersRemaining ?? '?'} outstanding`
        + (res?.phase ? ` · ${Object.entries(res.phase).map(([k, v]) => `${k} ${Math.round(v / 1000)}s`).join(' ')}` : '')
        + (res?.skipped?.length ? ` · skipped ${res.skipped.join(',')}` : '')
        + ` · ${Math.round((res?.ms ?? 0) / 1000)}s` + breadthNote,
    });
    return Response.json({ ok: true, ...res });
  } catch (e) {
    console.log(`[institutions-universe] failed: ${e.message}`);
    await recordJobRun('institutions', { ok: false, note: 'universe run threw' });
    return Response.json({ ok: false, error: e.message }, { status: 500 });
  }
}
