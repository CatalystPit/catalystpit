import { neon } from '@neondatabase/serverless';
import { recordJobRun } from '../../../../lib/job-heartbeat';
import {
  ensureReconcileState, reconcileDay, recordReconcileDay, daysToReconcile,
  makePacer, makeUniverseLookup, MAX_ATTEMPTS,
} from '../../../../lib/form4-reconcile.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ⚠️ 300, NOT 60. The reconciler fetches one SEC document per missing submission at a paced rate,
// and a backlog day can hold hundreds. Past maxDuration the function is KILLED, which means the
// heartbeat and the per-day state never get written — so a timeout would look like a stale job
// rather than a partial run, which is the exact kind of invisible failure this endpoint exists to
// end. The internal budget below returns well before the platform limit so state is always written.
export const maxDuration = 300;

const BUDGET_MS = 240_000;        // return by this, whatever is left, and record what was done
const MAX_FETCH_PER_RUN = 600;    // ~6 rps * 240s, with headroom
const MAX_DAYS_PER_RUN = 12;

const CRON_SECRET = process.env.CRON_SECRET;

// FORM 4 RECONCILIATION — the net underneath getcurrent.
//
// getcurrent is a sliding window of ~200 filings. Once a filing scrolls past the end, the live path
// can never see it again. This endpoint re-reads EDGAR's COMPLETE daily index for recent filing days
// and recovers whatever the live path missed. Prompt discovery is unchanged and still runs every
// minute; this runs a few times a day and only ever fills holes.
//
// Everything about a run is observable afterwards:
//   form4_reconcile_state   one row per filing day: EDGAR count, held, recovered, rows, remaining,
//                           attempts, status (pending | complete | exhausted)
//   feed_state job:form4-reconcile   the heartbeat, via recordJobRun, read by /api/health
//
// A day that still has unfetched submissions stays 'pending' and is retried next run, up to
// MAX_ATTEMPTS attempts, then becomes 'exhausted' — visible, bounded, and no longer spending budget.
export async function GET(request) {
  const startedAt = Date.now();
  const deadline = startedAt + BUDGET_MS;

  const isVercelCron = request.headers.get('user-agent')?.includes('vercel-cron');
  const authorized = isVercelCron || request.headers.get('authorization') === `Bearer ${CRON_SECRET}`;
  if (!authorized) return Response.json({ error: 'unauthorized' }, { status: 401 });

  if (!process.env.DATABASE_URL) {
    await recordJobRun('form4-reconcile', { ok: false, note: 'DATABASE_URL not set' });
    return Response.json({ ok: false, error: 'no database' }, { status: 503 });
  }

  const sql = neon(process.env.DATABASE_URL);
  const query = (q, p) => sql.query(q, p);

  try {
    await ensureReconcileState(query);

    const url = new URL(request.url);
    const lookback = Math.min(30, Math.max(1, Number(url.searchParams.get('lookback') || 10)));
    const only = url.searchParams.get('day');

    const days = (only ? [only] : await daysToReconcile(query, { lookback })).slice(0, MAX_DAYS_PER_RUN);

    // ONE pacer for the whole run. SEC measures a sustained rate per client, so a per-day pacer
    // would multiply the rate by the number of days processed.
    const paced = makePacer(6);
    const inUniverse = makeUniverseLookup(query);

    const results = [];
    let fetchBudget = MAX_FETCH_PER_RUN;

    for (const day of days) {
      if (Date.now() > deadline || fetchBudget <= 0) break;
      let stat;
      try {
        stat = await reconcileDay({ query, day, deadline, maxFetch: fetchBudget, paced, inUniverse });
      } catch (e) {
        await query(
          `INSERT INTO form4_reconcile_state (day, attempts, status, last_error, updated_at)
           VALUES ($1, 1, 'pending', $2, now())
           ON CONFLICT (day) DO UPDATE SET
             attempts   = form4_reconcile_state.attempts + 1,
             status     = CASE WHEN form4_reconcile_state.attempts + 1 >= ${MAX_ATTEMPTS}
                               THEN 'exhausted' ELSE 'pending' END,
             last_error = $2, updated_at = now()`,
          [day, String(e?.message || e).slice(0, 300)]);
        results.push({ day, error: true });
        continue;
      }
      fetchBudget -= stat.fetched;
      const status = await recordReconcileDay(query, stat);
      if (!stat.noIndex) results.push({ ...stat, status });
    }

    const tot = (k) => results.reduce((a, b) => a + (b[k] || 0), 0);
    const note = `${results.length} day(s): +${tot('recovered')} submissions, ${tot('written')} rows, `
      + `${tot('unresolved')} unresolved, ${tot('remaining')} still missing`;

    // ⚠️ ok IS NOT "nothing was missing". A run that found nothing to recover is a healthy run and
    // the most common one; what makes a run NOT ok is being unable to ask.
    await recordJobRun('form4-reconcile', { ok: true, seen: tot('written'), note });

    return Response.json({
      ok: true, days: results.length, ...{
        recovered: tot('recovered'), rowsWritten: tot('written'), resolvedBySymbol: tot('resolved'),
        unresolved: tot('unresolved'), stillMissing: tot('remaining'), fetched: tot('fetched'),
      },
      results, ms: Date.now() - startedAt,
    });
  } catch (e) {
    console.error('[form4-reconcile]', e);
    await recordJobRun('form4-reconcile', { ok: false, note: 'reconcile threw' });
    return Response.json({ ok: false, error: 'reconcile failed', ms: Date.now() - startedAt }, { status: 500 });
  }
}
