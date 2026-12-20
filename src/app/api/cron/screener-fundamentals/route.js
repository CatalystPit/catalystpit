import { auth, clerkClient } from '@clerk/nextjs/server';
import { runSecFundamentalsIngest } from '../../../../lib/sec/run-fundamentals-ingest.mjs';
import { recordJobRun } from '../../../../lib/job-heartbeat';

export const runtime = 'nodejs';
export const maxDuration = 300;

// ═══════════════════════════════════════════════════════════════════════════
//  THE NIGHTLY FUNDAMENTALS RUN
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ THIS ROUTE SPENT 59 NIGHTS DOING NOTHING, AND NOTHING SAID SO. It called
// backfillFundamentals(), which reads Polygon Financials — a provider retired on licensing grounds —
// and which therefore returns {disabled:true, saved:0} without making a request. The cron fired at
// 07:50 every day, logged a success, and wrote not one row. Meanwhile the SEC XBRL pipeline that
// replaced it existed only as a command in scripts/, run by hand exactly once.
//
// Measured on production before this change: every fundamental on the site was written on 2026-10-01
// and the newest period end anywhere in the table was 2026-08-14. An entire quarter of 10-Qs and
// 10-Ks had been filed, parsed by nobody, while the Screener served pre-Q3 figures as current.
//
// ⚠️ A DISABLED PIPELINE MUST NOT REPORT ok:true. The handler now fails loudly when the ingest
// declines to run, because the silent success is what let two months pass unnoticed.
//
// Runtime: a full market run measured 3m26s against the 300s ceiling. `cap` is not a row budget here
// — the frames are market-wide, so the work is the same for any universe size — but `limit` and
// `filers` are passed through for a bounded manual run.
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
  const limit = Math.max(0, parseInt(sp.get('limit') || '0', 10) || 0);
  const filers = Math.max(0, parseInt(sp.get('filers') || '0', 10) || 0);
  const dry = sp.get('dry') === '1';
  const started = Date.now();
  try {
    const res = await runSecFundamentalsIngest({
      limit, filers, dry, log: (s) => console.log(`[screener-fund] ${s}`),
    });
    const secs = Math.round((Date.now() - started) / 1000);
    console.log(`[screener-fund] done in ${secs}s ${JSON.stringify({
      derived: res.derived, written: res.written, swept: res.swept, metaWritten: res.metaWritten,
    })}`);
    // ⚠️ A RUN THAT WROTE NOTHING IS A FAILURE, NOT A QUIET SUCCESS. See the note above the handler.
    // ⚠️ AND IT RECORDS A HEARTBEAT EITHER WAY, so /api/health notices a job that stops working. The
    // absence of this job from the heartbeat registry is why the outage lasted two months unseen.
    if (!res.ok) {
      if (!dry) await recordJobRun('screener-fundamentals', { ok: false, seen: 0, note: res.reason || 'declined' });
      return Response.json({ ok: false, secs, ...res }, { status: 500 });
    }
    // A dry run proves the machinery works but writes nothing; it must not look like a fresh ingest.
    if (!dry) {
      await recordJobRun('screener-fundamentals', {
        ok: true, seen: res.written || 0,
        note: `derived ${res.derived} · wrote ${res.written} · swept ${res.swept} · ${secs}s`,
      });
    }
    return Response.json({ ok: true, secs, ...res });
  } catch (e) {
    const secs = Math.round((Date.now() - started) / 1000);
    console.log(`[screener-fund] failed after ${secs}s: ${e.message}`);
    if (!dry) await recordJobRun('screener-fundamentals', { ok: false, seen: 0, note: e.message }).catch(() => {});
    return Response.json({ ok: false, error: e.message }, { status: 500 });
  }
}
