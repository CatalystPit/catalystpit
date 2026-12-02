import { canonical } from '../../../lib/seo';
import ProfileView from './ProfileView';

/**
 * ⚠️ THESE PAGES WERE INDEXABLE AND THEY CANONICALISED TO THE HOMEPAGE.
 *
 * Measured as Googlebot on production: /u/catalystpit answered 200 with `index, follow`, a title of
 * "@catalystpit · CatalystPit · CatalystPit" — the brand twice, because this returned its own
 * suffix on top of the root layout's template — and `<link rel="canonical">` pointing at
 * https://www.catalystpit.com. Returning no `alternates` means the root layout's canonical is
 * INHERITED, so every member profile told Google it was the homepage. That is the same defect
 * /ticker/[symbol] had before it set a self-canonical.
 *
 * robots.txt already disallows /u/, and that is not enough on its own: a disallow is a request not
 * to crawl, while noindex is an instruction not to index, and a URL discovered from an external
 * link is never fetched under the first but remains indexable under none. The /go/ rules in
 * robots.js make exactly this argument. There are also 18 internal links to a profile on every
 * page of the site, so the URL is thoroughly discoverable.
 *
 * A member profile is personal, thin and not a search landing page. noindex, follow — and a
 * self-canonical so the homepage's identity is no longer claimed by 1-per-member URLs.
 */
export async function generateMetadata({ params }) {
  const { handle } = await params;
  const h = String(handle ?? '').slice(0, 40);
  return {
    // `absolute` because the root layout appends the brand; without it the tag read "· CatalystPit"
    // twice on every profile.
    title: { absolute: `@${h} · CatalystPit` },
    description: `${h}'s profile on CatalystPit, in The Pit community.`,
    alternates: { canonical: canonical(`/u/${h}`) },
    robots: { index: false, follow: true },
  };
}

export default async function ProfilePage({ params }) {
  const { handle } = await params;
  return <ProfileView handle={handle} />;
}
