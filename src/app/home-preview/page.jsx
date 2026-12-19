// /home-preview — the Phase 2 homepage, served for review before anything replaces src/app/page.jsx.
//
// ⚠️ NOINDEX, AND NOT BECAUSE IT IS UNFINISHED. This renders the same rows as the real homepage will,
// from the same snapshot. Two indexable URLs answering the same query is the duplicate-content
// problem the ticker sub-page rules exist to avoid, so this one is excluded from search and from the
// sitemap until it either replaces the homepage or is deleted.
import DiscoveryBoard from './DiscoveryBoard';
import { loadDiscovery, loadRecentEarnings } from '../../lib/home-discovery.mjs';

export const metadata = {
  title: 'Market Discovery (preview)',
  robots: { index: false, follow: false },
};

// ⚠️ SIX HOURS, MATCHING THE TICKER ROUTES AND FOR THE SAME REASON. screener_stocks is rebuilt once a
// night (updated_at 08:30 UTC), so the server HTML here cannot change faster than its source. A
// shorter window would regenerate identical bytes and pay ISR writes for them — the exact waste the
// ticker routes were just corrected for. Nothing on this page is per-viewer, so a shared cached copy
// is correct: no prices beyond the end-of-day snapshot, no entitlement, no account state.
export const revalidate = 21600;

export default async function Page() {
  // ⚠️ FAILURE RENDERS AN EMPTY BOARD, NEVER A 500. A discovery surface that cannot read its
  // snapshot should say it has nothing today, not take the homepage down — the same discipline
  // /api/screener applies to its own read.
  let data = null;
  let earnings = [];
  try {
    [data, earnings] = await Promise.all([loadDiscovery(), loadRecentEarnings()]);
  } catch (e) {
    console.error('[home-preview] discovery read failed:', e?.message || e);
  }
  return <DiscoveryBoard data={data} earnings={earnings} />;
}
