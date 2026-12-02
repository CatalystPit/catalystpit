import LeaderboardClient from './LeaderboardClient';
import { pageMeta } from '../../lib/seo';

export const metadata = pageMeta({
  title: { absolute: "Leaderboard · CatalystPit" },
  description: "The most active and influential traders in The Pit community.",
  path: "/leaderboard",
  // Same correction as /feed: excluded from the sitemap but served `index, follow` with a
  // 25-character title. A community ranking is not a search landing page. See the note in
  // src/app/feed/page.jsx.
  robots: { index: false, follow: true },
});

export default function LeaderboardPage() {
  return <LeaderboardClient />;
}
