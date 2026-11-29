import { institutionalCoverage, coverageNotice } from '../../../../lib/institutions-coverage.mjs';

export const runtime = 'nodejs';

// ⚠️ HOW COMPLETE IS THE 13F QUARTER WE ARE SHOWING? Managers have 45 days after a quarter ends to
// file, and then they file over weeks, so for most of every quarter the newest reportable period is
// partial. A surface that compares it to the previous quarter without saying so presents the
// managers who have not filed yet as though they had sold.
//
// Public, because it is an aggregate count of public filings and every page that shows
// institutional data needs it to be honest.
//
// ⚠️ CACHED FOR AN HOUR, BECAUSE THE INGEST RUNS HOURLY. A shorter TTL would add load without the
// number ever changing; a longer one would keep claiming 3% after the backfill finished.
const CACHE = { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200' };

export async function GET() {
  try {
    const cov = await institutionalCoverage();
    return Response.json({ ...cov, notice: coverageNotice(cov) }, { headers: CACHE });
  } catch (e) {
    console.log(`[institutions-coverage] ${e.message}`);
    // ⚠️ A FAILURE IS NOT "COVERAGE IS COMPLETE". Returning ok:false with no notice lets the caller
    // decide; returning complete:true would silence a disclosure because a query failed.
    return Response.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
