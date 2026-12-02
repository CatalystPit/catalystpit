import FeedClient from './FeedClient';
import { pageMeta } from '../../lib/seo';

export const metadata = pageMeta({
  title: { absolute: "Feed · CatalystPit" },
  description: "The community feed, where traders share thoughts, ideas, and catalysts.",
  path: "/feed",
  // ⚠️ ABSENT FROM THE SITEMAP IS NOT noindex, AND THIS PAGE PROVED IT. lib/seo.js lists /feed under
  // "NOT here, on purpose" and the comment beside /charts states the rule it was relying on —
  // "being merely absent from this list does not stop a thin page being indexed once anything links
  // to it". /charts and /crypto got the directive; /feed and /leaderboard did not. Measured as
  // Googlebot on production: both answered 200 with `index, follow` and an 18- and 25-character
  // title, so two thin community surfaces were fully indexable and competing for our own brand
  // terms against rooms that have research behind them.
  //
  // follow is kept: the links on it still pass through, exactly as /go/ and /charts do.
  robots: { index: false, follow: true },
});

export default function FeedPage() {
  return <FeedClient />;
}
