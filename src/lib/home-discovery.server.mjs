// THE DISCOVERY BOARD'S READS, CACHED INDEPENDENTLY OF THE PAGE THAT RENDERS THEM.
//
// ⚠️ THIS EXISTS BECAUSE THE HOMEPAGE REVALIDATES EVERY 300 SECONDS AND THE BOARD'S DATA DOES NOT.
//
// app/page.jsx sets revalidate = 300, chosen against /api/cron/pit-snapshot, which rebuilds its blob
// every ~15 minutes — a correct window for THAT data. screener_stocks is rebuilt once a night
// (updated_at 08:30 UTC). Rendering the board inside that route without its own cache would run the
// discovery query on every regeneration: 288 times a day to read a table that changes once, which
// would hand back a good part of what the ticker-ISR and ingest work just saved.
//
// unstable_cache is independent of the route's ISR window, so the page may regenerate every five
// minutes while these reads happen four times a day. Same mechanism ticker-insiders.server.mjs uses,
// and for the same reason.
//
// ⚠️ THE SHAPE IS IN THE KEY. A deploy does not clear unstable_cache, so adding or renaming a field
// in the payload means a cached entry from the previous shape keeps serving for the rest of its
// window — the rule this codebase has now needed five times, most recently at insider page v5. Bump
// DISCOVERY_SHAPE whenever the returned object changes.
import { unstable_cache } from 'next/cache';
import { loadDiscovery, loadRecentEarnings, loadUpcomingDividends } from './home-discovery.mjs';

/**
 *   v1  gainers/losers/mostActive/unusualVolume/high52/low52/overbought/oversold/insiderBuying/
 *       insiderClusters/congressBuying/institutionalAccumulation/multipleCatalysts + asOf + universe
 */
export const DISCOVERY_SHAPE = 'v1';

// Six hours, matching the nightly rebuild it reads and the ticker routes' own window. A shorter TTL
// would re-run the query to produce identical rows; a longer one would outlive the snapshot.
export const DISCOVERY_TTL_SECONDS = 21600;

export const cachedDiscovery = unstable_cache(
  async () => loadDiscovery(),
  ['home-discovery', DISCOVERY_SHAPE],
  { revalidate: DISCOVERY_TTL_SECONDS, tags: ['home-discovery'] },
);

export const cachedRecentEarnings = unstable_cache(
  async () => loadRecentEarnings(),
  ['home-recent-earnings', DISCOVERY_SHAPE],
  { revalidate: DISCOVERY_TTL_SECONDS, tags: ['home-discovery'] },
);

// ⚠️ THE DIVIDEND READ IS CACHED TOO, BUT ITS GATE IS NOT A CACHE KEY. dividendsVisible() reads
// DIVIDENDS_PUBLIC_ENABLED, which is per-environment and fixed for the life of a deployment — so it
// cannot change between two calls within one cached window. If that ever becomes a runtime toggle,
// this key has to carry it, or flipping the flag would leave the panel stale for six hours.
export const cachedUpcomingDividends = unstable_cache(
  async () => loadUpcomingDividends(),
  ['home-upcoming-dividends', DISCOVERY_SHAPE],
  { revalidate: DISCOVERY_TTL_SECONDS, tags: ['home-discovery'] },
);

/**
 * All three reads, settled independently.
 *
 * ⚠️ allSettled, NOT all. A dividend calendar switched off by a feature flag, or an 8-K table that
 * errors, must not take the gainers board down with it. Each panel is absent on its own failure
 * rather than the whole board being absent on any one.
 */
export async function readDiscoveryBundle() {
  const [d, e, v] = await Promise.allSettled([
    cachedDiscovery(), cachedRecentEarnings(), cachedUpcomingDividends(),
  ]);
  if (d.status === 'rejected') console.error('[home-discovery] discovery read failed:', d.reason?.message || d.reason);
  if (e.status === 'rejected') console.error('[home-discovery] earnings read failed:', e.reason?.message || e.reason);
  if (v.status === 'rejected') console.error('[home-discovery] dividends read failed:', v.reason?.message || v.reason);
  return {
    data: d.status === 'fulfilled' ? d.value : null,
    earnings: e.status === 'fulfilled' ? e.value : [],
    dividends: v.status === 'fulfilled' ? v.value : [],
  };
}
