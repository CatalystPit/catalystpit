import { pageMeta } from '../../../lib/seo';
import ClusterBuysView from './ClusterBuysView';
import { insiderClusterBuys } from '../../../lib/insider-queries.mjs';

// ── ⚠️ WHY THIS ROUTE EXISTS, WHEN /insiders ALREADY HAD THE DATA ──────────
//
// Because /insiders had it in client state and nowhere else. "CLUSTER BUYS · 3+ insiders · 30d" has
// been one of that room's nine categories for months, computed by a real aggregate and rendered in
// the UI — with no URL of its own, no server-rendered HTML, and no title naming the thing a reader
// searches for. A search engine cannot rank a dataset it cannot fetch, so the room's own
// description ("with cluster buys, CEO and CFO activity") advertised research that no crawl could
// find.
//
// The demand is observable rather than assumed. Searching for this on 2026-12-04 returned dedicated
// URLs from insiderscreener.com (/en/screener/cluster_buys), gurufocus.com (/insider/ceo) and
// hedgefollow.com (/insider-cluster-buys.php), plus four separate Apify scrapers built to produce
// the same table. ⚠️ AND THE TWO STRONGEST OF THOSE PAYWALL IT: InsiderScreener gates the screen
// above its Plus tier and GuruFocus marks it premium. A free, source-linked version of a dataset
// the leaders charge for is the clearest acquisition gap found in this batch.
//
// ⚠️ ONE PAGE, ONE ROUTE — the rule /dividends records. There is no /insiders/cluster-buys/2026-12-04
// and no per-ticker variant. Quiver Quantitative ranks with dated archives
// (/news/Insider+Stock+Purchases:+November+04,+2026 appeared eight times in one SERP) and it
// demonstrably works, but one page per day per category is the largest page-generation decision
// available here and it is not being taken as a side effect of this change.
//
// ⚠️ NOTHING ON THIS PAGE IS ENTITLED, which is what makes a shared cached copy correct. The
// cluster aggregate is one of /api/insiders' PUBLIC views — the route gates its row views behind
// auth and serves the aggregates to everyone, signed in or not. No auth(), no cookies, no headers,
// no tier. Pro's only difference here is that Pro sees no advertising, which the ad components
// decide for themselves.
export const metadata = pageMeta({
  // Titled for the search, not for our navigation — the same correction the three room titles got.
  // "Cluster buys" is the industry's own term and what the competing URLs are named after.
  title: { absolute: 'Insider Cluster Buys · 3+ Insiders Buying the Same Stock · CatalystPit' },
  description: 'US-listed companies where three or more insiders bought stock on the open market in the last 30 days, from SEC Form 4 filings. Every cluster links to the filings behind it.',
  path: '/insiders/cluster-buys',
});

// Same window as every other room (lib/rooms-server.mjs ROOM_CACHE_SECONDS), and far shorter than
// the Form 4 ingest cadence that writes what this reads.
//
// ⚠️ A LITERAL, NOT AN IMPORTED CONSTANT. Next statically analyses this export at build time and an
// imported identifier is accepted and then silently ignored — the defect that left 19,750 ticker
// pages uncacheable through a deploy that looked correct.
export const revalidate = 300;

export default async function ClusterBuysPage() {
  // A failed read renders the page's own empty state rather than throwing: this is a crawled page,
  // and a 500 costs more than a page that says it has nothing to show right now.
  const data = await insiderClusterBuys().catch(() => null);
  return <ClusterBuysView data={data} />;
}
