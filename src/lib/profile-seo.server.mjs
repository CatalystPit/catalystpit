// ─────────────────────────────────────────────────────────────────────────────
// THE CACHED, SERVER-ONLY DOOR TO THE PROFILE READS.
//
// Same split as ticker-seo.server.mjs, for the same two reasons: `server-only` fails the BUILD if a
// client component ever imports this, and the cache belongs on the boundary rather than inside the
// query module, so the verify suite can measure the real queries without a cache in the way.
//
// ⚠️ A SHAPE VERSION IN THE CACHE KEY, AND IT IS NOT DECORATION. Vercel's Data Cache keys an
// unstable_cache entry by its key parts and arguments, not by the deployment, so it survives a
// deploy intact. On 2026-12-03 that served the previous shape of the ticker bundle for a whole
// six-hour window after a deploy whose entire purpose was a new field — and the page looked
// correct, because the prose read the old fields too. Bump PROFILE_BUNDLE_SHAPE whenever either
// returned object gains, loses or renames a published field.
import 'server-only';
import { unstable_cache } from 'next/cache';
import { fundProfile, memberProfile, memberSitemapRows, isFundSlug, isMemberSlug } from './profile-reads.mjs';
import { MIN_MEMBER_TRADES } from './profile-seo.mjs';
import { freeCutoff } from './rooms-server.mjs';

export { isFundSlug, isMemberSlug };

/**
 * v1  fund:   slug label secName cik manager category corporateTicker latest prior history
 *             quartersOnFile firstQuarter holdings holdingsLockedCount topShare activity options
 *             edgarUrl verified
 *     member: slug name title chamberBody party state district trades tickers buys sells
 *             firstTransacted lastTransacted lastDisclosed medianLagDays maxLagDays lateFilings
 *             volumeMin volumeMax recent recentLockedCount topTickers verified
 */
export const PROFILE_BUNDLE_SHAPE = 'v1';

/** Six hours for 13F, which describes a quarter — the ticker bundle's reasoning, the same window. */
const FUND_WINDOW = 21600;
/**
 * One hour for congressional disclosure. The cutoff is already part of the key and only advances at
 * a session close, so a shorter window buys nothing about freshness; an hour matches the route's own
 * revalidate and keeps a newly ingested disclosure from waiting six hours behind a cached object.
 */
const MEMBER_WINDOW = 3600;

const cachedFund = unstable_cache(
  async (slug, cutoff) => fundProfile(slug, cutoff),
  ['fund-profile-bundle', PROFILE_BUNDLE_SHAPE],
  { revalidate: FUND_WINDOW, tags: ['fund-profile-bundle'] },
);

const cachedMember = unstable_cache(
  async (slug, cutoff) => memberProfile(slug, cutoff),
  ['member-profile-bundle', PROFILE_BUNDLE_SHAPE],
  { revalidate: MEMBER_WINDOW, tags: ['member-profile-bundle'] },
);

/**
 * The public view of one 13F manager, or null.
 *
 * ⚠️ freeCutoff IS APPLIED HERE AND NOWHERE ELSE, so no route can forget it. It only moves at a
 * session close, which makes it a stable cache key within a day rather than a per-request one.
 */
export async function getFundProfile(slug, { now = Date.now() } = {}) {
  if (!isFundSlug(slug)) return null;
  try { return await cachedFund(String(slug), freeCutoff(now)); } catch { return null; }
}

/** The public view of one member of Congress, or null. */
export async function getMemberProfile(slug, { now = Date.now() } = {}) {
  if (!isMemberSlug(slug)) return null;
  try { return await cachedMember(String(slug), freeCutoff(now)); } catch { return null; }
}

// ── SITEMAP ────────────────────────────────────────────────────────────────

const cachedFundSlugs = unstable_cache(
  async (cutoff) => {
    const [{ curatedDirectory }, { INSTITUTIONS }] = await Promise.all([
      import('./institutions-queries.mjs'),
      import('./institutions.mjs'),
    ]);
    const managers = await curatedDirectory(INSTITUTIONS, cutoff);
    return managers
      .filter((m) => m.slug && m.quarterEnd && m.disclosed)
      .map((m) => ({ slug: m.slug, lastModified: m.disclosed }));
  },
  ['profile-sitemap-funds', PROFILE_BUNDLE_SHAPE],
  { revalidate: 86400, tags: ['profile-sitemap'] },
);

const cachedMemberSlugs = unstable_cache(
  async (cutoff) => memberSitemapRows(cutoff, MIN_MEMBER_TRADES),
  ['profile-sitemap-members', PROFILE_BUNDLE_SHAPE],
  { revalidate: 86400, tags: ['profile-sitemap'] },
);

/**
 * The curated managers that resolve to a 13F we hold, as sitemap rows.
 *
 * ⚠️ THE CURATED LIST, NOT THE REGISTRY, and the reason is measured rather than cautious. 9,887 of
 * 10,014 managers have a filing, but this site has already paid for advertising 5,085 thin ticker
 * URLs: a large body of near-empty pages is a site-wide quality signal, not a neutral one. The
 * curated list is the editorial statement we can defend, and it is the same list /institutions
 * server-renders as its directory — so the sitemap and the page cannot disagree about which
 * managers we stand behind. Expanding it is a coverage-and-demand question, which needs the Search
 * Console data this account has no credentials for.
 */
export async function sitemapFundRows({ now = Date.now() } = {}) {
  try { return await cachedFundSlugs(freeCutoff(now)); } catch { return []; }
}

/**
 * Members with enough disclosed, dated history to be worth a crawl.
 *
 * ⚠️ THE THRESHOLD IS buildMemberView's OWN CONSTANT. If the page will serve noindex, the sitemap
 * must not advertise the URL; deriving both from MIN_MEMBER_TRADES is why they cannot drift.
 */
export async function sitemapMemberRows({ now = Date.now() } = {}) {
  try { return await cachedMemberSlugs(freeCutoff(now)); } catch { return []; }
}
