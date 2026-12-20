import { auth, clerkClient } from '@clerk/nextjs/server';
import { recordJobRun } from '../../../../lib/job-heartbeat';
import { rebuildScreener } from '../../../../lib/screener-data';

export const runtime = 'nodejs';
export const maxDuration = 300;

// Rebuilds the screener_stocks universe from our own data (proprietary signals + candle technicals
// + short interest). Nightly cron; admin can trigger on demand to seed/refresh.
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

// ⚠️ THE HEARTBEAT IS BOOKKEEPING, NOT THE WORK. It never throws into the job it describes, and
// a FAILED run is recorded too — that is what keeps the age of an outage readable instead of the
// clock simply stopping with no reason attached.
const beat = async (ok, seen, note) => {
  try { await recordJobRun('screener', { ok, seen: Number(seen) || 0, note: note ? String(note).slice(0, 180) : null }); }
  catch { /* never fail the job on its own telemetry */ }
};

export async function GET(request) {
  const isVercelCron = request.headers.get('x-vercel-cron') === '1';
  let authorized = isVercelCron || request.headers.get('authorization') === `Bearer ${CRON_SECRET}`;
  if (!authorized) authorized = await isAdmin();
  if (!authorized) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  // ⚠️ THE CLOCK MOVES BEFORE THE WORK, because the alternative left no trace at all.
  //
  // On 2026-11-30 this job's row read last_polled_at === last_success_at === 2026-11-29 08:31 — the
  // route body had not executed since the previous morning, so the 08:30 firing either never
  // arrived or was killed before its first statement, and NOTHING in the record could tell those
  // two apart. The catch below only records a failure the function lives long enough to reach; a
  // 300-second timeout or an OOM reaches nothing. A `started` beat makes the next occurrence
  // self-describing: polled today and never succeeded is a run that died, polled yesterday is a
  // firing that never came. Same fix fear-greed needed, same reason.
  await beat(false, 0, 'started');

  try {
    const res = await rebuildScreener();
    console.log(`[screener] rebuild: ${res.universe} tickers · ${res.technicals} w/ technicals · ${res.upserts} upserts`);
    // ⚠️ A REBUILD THAT WROTE NOTHING IS A FAILED REBUILD, AND IT USED TO RECORD SUCCESS.
    //
    // `beat(true, res.upserts, …)` ran unconditionally, and `res.upserts` was undefined for months,
    // so seen fell to 0 and the note read "undefined upserts" — meaning the single counter whose
    // job is to distinguish "rebuilt the whole market" from "wrote not one row" reported the same
    // value for both, with state: ok either way. The screener can legitimately find fewer tickers
    // on a quiet night; it cannot legitimately find none, because its inputs are our own tables.
    const wrote = Number(res?.upserts) > 0;
    const note = `${res.universe} tickers · ${res.upserts} upserts · ${res.pruned ?? 0} pruned`
      + (res.marketCapReview ? ` · cap ${res.marketCapReview.available}/${res.marketCapReview.total} · expiring ${res.marketCapReview.expiring.length}` : '')
      + (res.phase ? ` · ${Object.entries(res.phase).filter(([, v]) => v >= 500).map(([k, v]) => `${k} ${Math.round(v / 1000)}s`).join(' ')}` : '')
      + (res.skipped?.length ? ` · skipped ${res.skipped.join(',')}` : '')
      + ` · ${Math.round((res.ms ?? 0) / 1000)}s`;
    await beat(wrote, res.upserts, wrote ? note : `WROTE NOTHING · ${note}`);
    // ⚠️ A SECOND HEARTBEAT, BECAUSE THESE ARE TWO DIFFERENT FACTS. "The rebuild ran" and "nothing it
    // published is stale" are independent: the 2026-12-19 measurement found 238 securities with no
    // current bar publishing a change_pct, and IPXG — delisted by Form 25 on 2026-12-02 — ranked in
    // New 52-Week Lows at a price fourteen sessions old, under a perfectly green `screener` clock.
    //
    // ⚠️ `ok: res.staleness.ok`, NOT `ok: true` — the same arrangement heatmap-gate uses. A check that
    // executed flawlessly and found a tradeable security showing nothing is not a success, and
    // recording it as one leaves /api/health green through exactly the outage it exists to surface.
    //
    // No cron of its own: vercel.json is at the Pro cap of 40, and the classification is already done
    // inside the rebuild, so this costs one row and no queries.
    if (res?.staleness) {
      try {
        await recordJobRun('screener-staleness', {
          ok: res.staleness.ok === true,
          seen: Number(res.staleness.total) || 0,
          note: res.staleness.note,
        });
      } catch { /* never fail the job on its own telemetry */ }
    }
    return Response.json({ ok: wrote, ...res }, wrote ? undefined : { status: 500 });
  } catch (e) {
    console.log(`[screener] rebuild failed: ${e.message}`);
    await beat(false, 0, e.message);
    return Response.json({ ok: false, error: e.message }, { status: 500 });
  }
}

