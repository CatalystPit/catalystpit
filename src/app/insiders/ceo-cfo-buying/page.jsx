import { pageMeta } from '../../../lib/seo';
import CeoCfoBuyingView from './CeoCfoBuyingView';
import { insiderCeoCfoBuying } from '../../../lib/insider-queries.mjs';

// ── ⚠️ WHY THIS ROUTE EXISTS WHEN /insiders ALREADY HAS A 'ceo' CATEGORY ────
//
// Because that category has no URL. CATEGORIES in InsidersClient is client state: clicking "CEO
// PURCHASES" changes a React variable, fetches /api/insiders as JSON and never moves the address
// bar. So "CEO and CFO activity" -- advertised in the /insiders description for months -- has no
// page, no server-rendered HTML and no title, and a search engine has nothing to rank.
//
// ⚠️ AND NOT BECAUSE THE ROW FEED IS GATED. The first version of this comment said /api/insiders
// gives a signed-out caller "its first ten rows and a lockedCount", and justified an aggregate as
// the way to publish research without lifting that gate. THE GATE DOES NOT EXIST. The row limit
// was deliberately removed -- Free is the full paginated EOD research product, and what Pro buys is
// freshness -- and the removal left an unreachable preview branch behind three comments that still
// described it. verify-ceo-cfo-live asked production and got 50 rows and no lockedCount. The dead
// branch is gone and those comments now say what the route does.
//
// What survives the correction is the reason that was always load-bearing: a JSON endpoint is not
// an indexable page, and an issuer-level aggregate is the right SHAPE for one -- the same shape
// /api/insiders already serves as pulse, heatmap, notable, cluster_buys and trends. One row per
// ISSUER, no per-filing price or value, no pagination, no filters.
//
// The demand is observable rather than assumed. Searching for this on 2026-12-04 returned dedicated
// URLs at hedgefollow.com/ceo-cfo-insider-buys.php and
// benzinga.com/sec/insider-trades/search/ceo_cfo_purchases_above_25k -- two competitors who each
// thought the query deserved its own page -- and gurufocus.com/insider/ceo, which is premium.
//
// ⚠️ AND THE CATEGORY IT MIRRORS IS WRONG IN FOUR WAYS, which is the real work here. ROW_VIEWS.ceo
// is a substring match on "%CEO%" with no CFO half at all; it matches a bank called ChoiceOne,
// counts a FORMER chief executive and a DIVISION's chief executive as the company's, and admits
// derivatives, amendments and future-dated rows. insider-officer-role.mjs is the corrected rule,
// with each failure measured. ROW_VIEWS.ceo itself is deliberately left alone -- it is a logged-in
// browsing filter with its own UI, and changing what it returns is a product decision.
//
// ⚠️ ONE PAGE, ONE ROUTE -- the rule /dividends records. There is no /insiders/ceo-cfo-buying/
// 2026-12-05, no per-ticker variant and no "above $25k" sibling. Thin dated archives rank, and
// mass-producing them is still not being done as a side effect of this change.
//
// ⚠️ NOTHING ON THIS PAGE IS ENTITLED, which is what makes one shared cached copy correct. No
// auth(), no cookies, no headers, no tier -- the aggregate does not vary by who is asking. Pro's
// only difference here is that Pro sees no advertising, which the ad components decide themselves.
export const metadata = pageMeta({
  // Titled for the search, not for our navigation. "CEO buying stock" and "CFO insider purchase"
  // are the phrases; "sitting" is in the subtitle because it is the distinction this page makes
  // and the competing pages do not.
  title: { absolute: 'CEO and CFO Stock Purchases · Open-Market Buys from SEC Form 4 · CatalystPit' },
  description: 'US-listed companies whose sitting CEO or CFO bought stock on the open market in the last 30 days, from SEC Form 4 filings. Transaction and filing dates shown separately, with a link to every filing.',
  path: '/insiders/ceo-cfo-buying',
});

// Same window as every other room (ROOM_CACHE_SECONDS in lib/rooms-server.mjs), and far shorter
// than the Form 4 ingest cadence that writes what this reads.
//
// ⚠️ A LITERAL, NOT AN IMPORTED CONSTANT. Next statically analyses this export at build time and an
// imported identifier is accepted and then silently ignored -- the defect that left 19,750 ticker
// pages uncacheable through a deploy that looked correct.
export const revalidate = 300;

export default async function CeoCfoBuyingPage() {
  // A failed read renders the page's own empty state rather than throwing. This is a crawled page,
  // and a 500 costs more than a page that says it has nothing to show right now.
  //
  // ⚠️ THE EMPTY STATE IS A SENTENCE THAT READS AS AN ANSWER, which is exactly how the cluster
  // page's first broken deploy hid a 500 from everyone who looked at it. verify-ceo-cfo-live
  // asserts the production HTML contains real rows, not just that it returns 200.
  const data = await insiderCeoCfoBuying().catch(() => null);
  return <CeoCfoBuyingView data={data} />;
}
