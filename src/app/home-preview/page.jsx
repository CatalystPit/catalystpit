// /home-preview — the Phase 2 homepage AS IT WOULD SHIP, for review before the swap.
//
// ⚠️ THIS IS NOW THE FULL PROPOSED PAGE, NOT THE BOARD ALONE. It renders the discovery board above
// the existing homepage exactly as src/app/page.jsx would after the swap, so the screenshots under
// review are of the real thing rather than of a fragment. The live homepage is still untouched.
//
// ⚠️ NOINDEX. Two indexable URLs answering the same query is the duplicate-content problem the
// ticker sub-page rules exist to avoid. This one is excluded from search and the sitemap until it
// either replaces the homepage or is deleted.
import { buildHomeModel } from '../../lib/home-model.mjs';
import { readPitSnapshot, readConsensusTop, readHomeFilings } from '../../lib/home-server.mjs';
import { readDiscoveryBundle } from '../../lib/home-discovery.server.mjs';
import DiscoveryBoard from './DiscoveryBoard';
import HomeClient from '../HomeClient';

export const metadata = {
  title: 'Market Discovery (preview)',
  robots: { index: false, follow: false },
};

// ⚠️ 300, THE SAME AS THE REAL HOMEPAGE, AND DELIBERATELY NOT 21600. The page window is set against
// /api/cron/pit-snapshot, which rebuilds every ~15 minutes; the board's own reads are cached for six
// hours inside home-discovery.server.mjs, independently of this. Matching the homepage here is what
// makes the screenshots representative — if this route cached for six hours it would be reviewing a
// different page from the one that ships.
export const revalidate = 300;

export default async function Page() {
  // The existing homepage's three reads, verbatim, so the sections below the board are the ones
  // production already serves — news, research, Top Stories and Pit Consensus all unchanged.
  const [snap, consensus, filings, discovery] = await Promise.all([
    readPitSnapshot().catch(() => null),
    readConsensusTop(3).catch(() => null),
    readHomeFilings(12).catch(() => []),
    readDiscoveryBundle(),
  ]);

  const initialData = snap
    ? buildHomeModel({
      stories: snap.stories || [],
      insiderData: { trades: snap.insiders || [] },
      politicianData: { trades: snap.congress || [] },
      snapCatalysts: snap.catalysts ?? null,
      usingSnapshot: true,
      filings,
    }, { now: Date.now() })
    : null;

  return (
    <>
      {/* ⚠️ ABOVE THE EXISTING PAGE, AND BESIDE IT RATHER THAN INSIDE IT. CatalystPit is one large
          client component; rendering the board as a sibling puts market data in the first viewport
          without touching a line of it, so nothing about news, research or Pit Consensus changes.
          It is also server-rendered, so a crawler reads these 140 rows without executing anything. */}
      <DiscoveryBoard data={discovery.data} earnings={discovery.earnings} dividends={discovery.dividends} />
      <HomeClient initialData={initialData} initialConsensus={consensus} />
    </>
  );
}
