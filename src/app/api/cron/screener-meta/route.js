import { auth, clerkClient } from '@clerk/nextjs/server';
import { backfillMeta } from '../../../../lib/screener-data';
import { ingestSecurityTypes } from '../../../../lib/market/security-type-ingest.mjs';
import { recordJobRun } from '../../../../lib/job-heartbeat';

export const runtime = 'nodejs';
export const maxDuration = 300;

// Populates screener_meta (market cap / sector / exchange / asset type) from Polygon ticker-details.
// Bounded per run, prioritized by volume, accumulates full coverage over a few runs. Nightly + admin.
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
  const cap = Math.min(12000, Math.max(200, parseInt(sp.get('cap') || '6000', 10) || 6000));
  const force = sp.get('force') === '1';   // re-fetch even fresh rows (oldest first) to backfill new fields
  try {
    const res = await backfillMeta({ cap, force });
    console.log(`[screener-meta] ${JSON.stringify(res)}`);

    // ── THE SECURITY-TYPE INGEST RIDES THIS SCHEDULE, AND KEEPS ITS OWN HEARTBEAT ──────────────
    //
    // ⚠️ IT HAS NO CRON OF ITS OWN BECAUSE THERE IS NO SLOT. vercel.json is at the Vercel Pro cap of
    // 40 entries, so a 41st is not available — the halt sweep already solved this the same way, by
    // riding the every-minute wire job while reporting its own health. Sharing a schedule is fine;
    // sharing a health signal is not, because then one job's success hides the other's failure.
    //
    // 07:30 is the right slot regardless: it is before the 08:30 screener rebuild that reads the
    // table, so a classification written here reaches the board the same morning.
    //
    // ⚠️ AND IT MUST NOT TAKE THE META REFRESH DOWN WITH IT. These are independent jobs that happen
    // to share a trigger; a nasdaqtrader outage is not a reason to report the meta backfill failed.
    let types = null;
    try {
      types = await ingestSecurityTypes({ log: (s) => console.log(`[security-types] ${s}`) });
      await recordJobRun('security-types', {
        ok: !!types.ok,
        seen: types.classified || 0,
        note: types.ok ? `classified ${types.classified} of ${types.universe}` : String(types.reason || 'failed'),
      });
    } catch (e) {
      console.log(`[security-types] failed: ${e.message}`);
      await recordJobRun('security-types', { ok: false, seen: 0, note: e.message }).catch(() => {});
      types = { ok: false, reason: e.message };
    }

    return Response.json({ ok: true, ...res, securityTypes: types });
  } catch (e) {
    console.log(`[screener-meta] failed: ${e.message}`);
    return Response.json({ ok: false, error: e.message }, { status: 500 });
  }
}
