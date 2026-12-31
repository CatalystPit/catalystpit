import InstitutionsClient from './InstitutionsClient';
import { pageMeta } from '../../lib/seo';
import { readInstitutionsRoom, readInstitutionsDirectoryRoom } from '../../lib/rooms-server.mjs';

export const metadata = pageMeta({
  title: { absolute: "Free SEC Form 13F Tracker · Institutional Holdings · CatalystPit" },
  description: "Research institutional and hedge fund holdings from SEC Form 13F. Browse available managers, reported quarter-end positions and quarterly holding changes.",
  path: "/institutions",
});

// ⚠️ A LITERAL, NOT THE IMPORTED CONSTANT — Next statically analyses this export at build time and
// an imported identifier is accepted and then silently ignored. ROOM_CACHE_SECONDS in
// lib/rooms-server.mjs remains the single source of truth; verify-rooms-ssr asserts they agree.
export const revalidate = 300;

export default async function InstitutionsPage() {
  // The reader applies the public cutoff. The live feeds and the curated directory
  // answer different questions and fail for different reasons; a failure in one must not cost the
  // other. Both are cached at the room window, so this is one pair of reads per regeneration.
  const [initial, directory] = await Promise.all([
    readInstitutionsRoom({ now: Date.now() }).catch(() => null),
    readInstitutionsDirectoryRoom({ now: Date.now() }).catch(() => null),
  ]);
  return (
    <InstitutionsClient
      initialLatest={initial?.filings ?? null}
      initialActivity={initial?.activity ?? null}
      directory={directory}
    />
  );
}
