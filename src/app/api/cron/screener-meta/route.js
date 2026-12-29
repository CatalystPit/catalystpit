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

    // ── INDEXNOW RIDES THIS SCHEDULE TOO, AND KEEPS ITS OWN HEARTBEAT ──────────────────────────
    //
    // ⚠️ SAME REASON AS security-types ABOVE: vercel.json is at the Vercel Pro cap of 40 entries, so
    // there is no slot for a 41st. Sharing a trigger is fine; sharing a health signal is not.
    //
    // 07:30 UTC is the right slot on its own merits: the overnight ingests (8-K every 5 minutes,
    // insiders every minute, the EOD append through 08:00) have put the night's filings in by then,
    // so "what changed" is complete, and it lands before the 08:30 rebuild.
    //
    // ⚠️ AND IT SUBMITS WHAT CHANGED, NEVER THE SITEMAP. tickerLastModified() is the same source the
    // sitemap's lastmod comes from — the max insider filing, 8-K, congressional disclosure and news
    // date per symbol — so the two cannot disagree about which pages moved. A day's real change is
    // tens to a few hundred tickers; resubmitting 19,808 URLs on a schedule is the abuse the
    // protocol warns about and tells an engine nothing.
    let indexnow = null;
    try {
      const [{ submitUrls, changedTickerUrls, changedEventUrls, changedEditorialUrls, indexNowNote, DAILY_SUBMISSION_CAP }, { tickerLastModified, indexableSymbols }, { recentEventDossiers }] =
        await Promise.all([
          import('../../../../lib/seo/indexnow.mjs'),
          import('../../../../lib/ticker-resolve.server.mjs'),
          import('../../../../lib/seo/catalyst-event.server.mjs'),
        ]);
      const WINDOW_DAYS = 2;
      const [lastModified, eligibleSymbols] = await Promise.all([
        tickerLastModified({ strict: true }), indexableSymbols({ fallbackToKnown: false }),
      ]);
      // Fresh original disclosures share the existing submission budget; a catalog outage must not suppress ticker submissions.
      const events = await recentEventDossiers().catch(e=>{ console.error('[indexnow] event catalog unavailable',e?.message); return []; });
      const urls = [...changedEditorialUrls(), ...changedEventUrls(events,{days:WINDOW_DAYS}), ...changedTickerUrls(lastModified, { days: WINDOW_DAYS, eligibleSymbols })];
      const r = await submitUrls(urls, { cap: DAILY_SUBMISSION_CAP });
      const note = indexNowNote(r, { windowDays: WINDOW_DAYS });
      console.log(`[indexnow] ${note}`);
      // ⚠️ `ok` IS THE ENDPOINT'S ANSWER, NOT "WE TRIED". A submitter failing 403 because its key
      // file drifted looks identical from the outside to one that is working, and that is the whole
      // failure this heartbeat exists to catch.
      await recordJobRun('indexnow', { ok: r.ok, seen: r.submitted, note });
      indexnow = { ok: r.ok, status: r.status, submitted: r.submitted, meaning: r.meaning };
    } catch (e) {
      console.log(`[indexnow] failed: ${e.message}`);
      await recordJobRun('indexnow', { ok: false, seen: 0, note: e.message }).catch(() => {});
      indexnow = { ok: false, reason: e.message };
    }

    return Response.json({ ok: true, ...res, securityTypes: types, indexnow });
  } catch (e) {
    console.log(`[screener-meta] failed: ${e.message}`);
    return Response.json({ ok: false, error: e.message }, { status: 500 });
  }
}

