import { ACADEMY_ROUTES } from './academy/routes.mjs';
import { PUBLIC_SCREENS } from './screener-presets.mjs';
import { FILING_STORIES, storyPath } from './research/filing-stories.mjs';
// One definition of the canonical site identity, imported by robots, sitemap, the root layout and
// every generateMetadata. Having it in one place is what stops the canonical host, the sitemap host
// and the Open Graph host drifting apart — which is the usual way a site ends up indexed twice.
//
// THE CANONICAL HOST IS www. Production serves an apex -> www redirect, so www is what Google
// settles on and every URL we emit must already be www. Overridable by env for preview deploys,
// which should never claim to be the canonical site.
//
// ⚠️ AND THE ENV VAR IS NOT TRUSTED TO GET THAT RIGHT, BECAUSE IT DID NOT. The default here was
// already www and this comment already said why, yet production ran with
// NEXT_PUBLIC_SITE_URL=https://catalystpit.com — so every canonical tag, the sitemap, robots Host and
// every Open Graph url on ~20,500 ticker pages nominated a URL that 307s to www. A canonical pointing
// at a redirect is one Google is documented to distrust, and the failure was completely silent:
// nothing was broken, every page was internally consistent, and all of it pointed at the wrong host.
//
// So the apex is corrected here rather than depended upon. This is deliberately NOT a general
// "add www to everything" rule — it rewrites ONE known host, the one whose redirect direction we
// have measured. localhost, *.vercel.app previews and any other value pass through untouched,
// because a preview must keep its own identity and must never claim to be the canonical site.
const CANONICAL_HOST = 'www.catalystpit.com';
const APEX_HOST = 'catalystpit.com';

export function canonicalSiteUrl(raw) {
  const fallback = `https://${CANONICAL_HOST}`;
  const s = String(raw ?? '').trim();
  if (!s) return fallback;
  let u;
  try { u = new URL(s); } catch { return fallback; }   // a malformed value is worse than no value
  if (u.hostname === APEX_HOST) u.hostname = CANONICAL_HOST;
  // A http:// value for the production host would emit canonicals that redirect to https.
  if (u.hostname === CANONICAL_HOST) u.protocol = 'https:';
  return u.origin;                                     // origin only: never a path, never a slash
}

export const SITE_URL = canonicalSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);
export const SITE_NAME = 'CatalystPit';

/** Absolute canonical URL for a path. Always www, never a trailing slash except the root. */
export const canonical = (path = '/') => {
  const p = String(path || '/');
  return p === '/' ? `${SITE_URL}/` : `${SITE_URL}${p.startsWith('/') ? p : `/${p}`}`;
};

// Routes that are PUBLIC AND WORTH INDEXING. Deliberately hand-listed rather than derived from the
// filesystem: the app also contains auth, account, community and placeholder routes, and a
// filesystem walk would sweep those in the moment anyone adds a directory.
//
// NOT here, on purpose:
//   /ticker/[symbol]        renders no server-side content yet — Phase 3. The route now normalises
//                           its URL, 404s malformed symbols and self-canonicalises, but it is not
//                           listed here: a sitemap is a claim that a URL is worth crawling, and
//                           until the page has server-rendered content there is nothing to crawl.
//   /politicians/[slug]     detail pages, until they are linked and their metadata is proven
//   /institutions/[slug]    same
//   /watchlist /account /settings /sign-in /sign-up /u/[handle]   private or personal
//   /feed /leaderboard      community surfaces, not search landing pages
//   /charts /crypto         "coming soon" placeholders with no product behind them yet — and now
//                           explicitly noindex at the page, because being merely absent from this
//                           list does not stop a thin page being indexed once anything links to it
//   /api/*                  never
// ⚠️ FOUR ROOMS WITH REAL CONTENT WERE NEVER ADVERTISED. Each has its own generateMetadata, its
// own self-canonical, index:true, and a server-rendered page — and none of them was in this list,
// so the sitemap never named them. Measured as Googlebot, server-rendered text per page:
//
//   /dividends    4,948 words   the largest body of server-rendered content on the site
//   /heatmap        221 words
//   /scan           175 words   (and until this commit, canonical'd to the homepage)
//   /fear-greed      49 words
//
// /dividends is the single best-indexable page we have. It was reachable only by crawling links.
export const INDEXABLE_ROUTES = [
  ...ACADEMY_ROUTES,
  ...PUBLIC_SCREENS.map(({ slug }) => ({ path: '/research/screens/' + slug, priority: 0.6, changeFrequency: 'daily' })),
  { path: '/catalysts', priority: 0.8, changeFrequency: 'hourly' },
  { path: '/research/market-intelligence', priority: 0.8, changeFrequency: 'daily' },
  { path: '/research/catalyst-monitor', priority: 0.8, changeFrequency: 'hourly' },
  { path: '/research/stocks', priority: 0.7, changeFrequency: 'daily' },
  { path: '/research/catalyst-topics', priority: 0.7, changeFrequency: 'hourly' },
  { path: '/research/data', priority: 0.7, changeFrequency: 'daily' },
  { path: '/research/industries', priority: 0.7, changeFrequency: 'daily' },
  { path: '/research/research-platforms', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/research/stock-act-disclosures', priority: 0.7, changeFrequency: 'monthly' },
  { path: '/research/tools', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/research/technical-analysis', priority: 0.7, changeFrequency: 'monthly' },
  { path: '/research/compare', priority: 0.7, changeFrequency: 'weekly' },
  { path: '/research/historical-disclosures', priority: 0.7, changeFrequency: 'daily' },
  { path: '/research/editorial-standards', priority: 0.5, changeFrequency: 'monthly' },
  { path: '/research', priority: 0.8, changeFrequency: 'weekly' },
  ...FILING_STORIES.map(story => ({ path: storyPath(story), priority: 0.7, changeFrequency: 'yearly' })),
  { path: '/pricing', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/research/hershey-trust-share-conversion-december-2026', priority: 0.7, changeFrequency: 'yearly' },
  { path: '/research/berkshire-delta-december-2026', priority: 0.7, changeFrequency: 'yearly' },
  { path: '/', priority: 1.0, changeFrequency: 'hourly' },
  { path: '/news', priority: 0.9, changeFrequency: 'hourly' },
  { path: '/insiders', priority: 0.9, changeFrequency: 'hourly' },
  // ⚠️ TWO SUB-PATHS OF A ROOM, AND THESE TWO ONLY. Each is here because it is a distinct dataset
  // with a distinct question behind it — three or more people buying one issuer, and the sitting
  // chief executive or chief financial officer buying at all — not a filtered view of the room
  // above them. The room's own remaining categories deliberately stay without URLs: a URL per
  // filter is how a room becomes forty near-identical pages, and each of these two had to earn its
  // place by being a different object from the room's row feed, which a crawler sees ten rows of.
  //
  // Daily on both: a cluster forms and ages out over days, and an officer purchase enters the
  // 30-day window on the day it is filed and leaves it a month later.
  { path: '/insiders/cluster-buys', priority: 0.7, changeFrequency: 'daily' },
  { path: '/insiders/ceo-cfo-buying', priority: 0.7, changeFrequency: 'daily' },
  { path: '/scan', priority: 0.8, changeFrequency: 'hourly' },
  // ⚠️ HOURLY, AND IT IS THE ONLY ROUTE HERE THAT GENUINELY CHANGES THAT OFTEN. Roughly 190 8-Ks
  // reach EDGAR each session and about 60% are material, so this page's first sentence counts a
  // different number most hours of the trading day. It is a sub-path of nothing — /scan sets
  // disclosures against price, which is a different question from "what was disclosed".
  { path: '/filings/material-8k', priority: 0.8, changeFrequency: 'hourly' },
  // ⚠️ ITEM 2.02 IS A DIFFERENT OBJECT FROM /filings/material-8k, not a filtered view of it. That
  // room is every material item code; this one is "who reported results", which is the question
  // people actually search. It sits beside it for the same reason the two /insiders sub-paths do.
  { path: '/filings/earnings-8k', priority: 0.7, changeFrequency: 'daily' },
  { path: '/etfs', priority: 0.8, changeFrequency: 'daily' },
  { path: '/short-interest', priority: 0.8, changeFrequency: 'daily' },
  { path: '/heatmap/research', priority: 0.7, changeFrequency: 'daily' },
  { path: '/earnings-calendar', priority: 0.8, changeFrequency: 'daily' },
  // ⚠️ THE DISCOVERY BOARD'S OWN ROOM. Fifteen ranked tables over the nightly screener snapshot —
  // gainers, losers, unusual volume, new highs and lows, overbought and oversold, insider and
  // congressional buying, institutional accumulation. Daily, because that snapshot rebuilds once a
  // night at 08:30 UTC and nothing on the page moves between rebuilds.
  { path: '/market-discovery', priority: 0.8, changeFrequency: 'daily' },
  { path: '/politicians', priority: 0.8, changeFrequency: 'daily' },
  { path: '/institutions', priority: 0.8, changeFrequency: 'daily' },
  { path: '/consensus', priority: 0.8, changeFrequency: 'daily' },
  { path: '/dividends', priority: 0.8, changeFrequency: 'daily' },
  { path: '/screener', priority: 0.7, changeFrequency: 'daily' },
  { path: '/heatmap', priority: 0.7, changeFrequency: 'daily' },
  { path: '/markets', priority: 0.7, changeFrequency: 'hourly' },
  { path: '/fear-greed', priority: 0.6, changeFrequency: 'daily' },
  { path: '/contact', priority: 0.3, changeFrequency: 'yearly' },
  { path: '/privacy', priority: 0.3, changeFrequency: 'yearly' },
  { path: '/terms', priority: 0.3, changeFrequency: 'yearly' },
  { path: '/disclaimer', priority: 0.3, changeFrequency: 'yearly' },
  { path: '/affiliates', priority: 0.3, changeFrequency: 'yearly' },
];

/**
 * THE SITE'S SOCIAL IMAGE, STATED EXPLICITLY.
 *
 * ⚠️ SETTING `openGraph` IN A ROUTE DELETES THE FILE-BASED ONE. app/opengraph-image.jsx is attached by
 * Next to og:image and twitter:image for every route that does not override `openGraph` — and every
 * route that calls pageMeta, plus /ticker/[symbol], overrides it. Measured on the running app: the
 * homepage carries og:image, og:image:width/height and twitter:image; /ticker/ZTS and /insiders carry
 * none at all, while still declaring `twitter:card: summary_large_image`. A large-image card with no
 * image is the blank card X renders.
 *
 * There is no per-ticker image and this is not the place to invent 20,000 of them. One brand image,
 * named where it would otherwise be dropped.
 */
export const OG_IMAGE = {
  url: '/opengraph-image',        // resolved against metadataBase, which is SITE_URL
  width: 1200,
  height: 630,
  alt: 'CatalystPit · Every catalyst. Before the bell.',
};

/**
 * Standard metadata for a static page. Every caller gets a canonical, so no route can quietly ship
 * without one, and query strings never become separate canonical URLs — ?f=… on the screener and
 * ?ref=… on any link both resolve to the bare path.
 */
/**
 * ⚠️ robots IS PASSED THROUGH, AND IT WAS NOT. This function destructured four options and
 * discarded the rest, so `pageMeta({ ..., robots: { index: false } })` read at the call site as a
 * noindex and produced nothing: the built /charts and /crypto HTML still carried the root layout's
 * `index, follow`. Verified in .next/server/app/charts.html before and after.
 *
 * Omitted entirely when the caller does not pass it, so the root layout's directive continues to
 * apply to every other page exactly as before — this adds an option, it does not add a default.
 */
export function pageMeta({ title, description, path, ogType = 'website', robots }) {
  const url = canonical(path);
  return {
    title,
    description,
    alternates: {
      canonical: url,
      ...(path === '/' || path === '/research' || path?.startsWith('/research/') ? { types: { 'application/rss+xml': canonical('/research/feed.xml') } } : {}),
    },
    openGraph: { title, description, url, siteName: SITE_NAME, type: ogType, images: [OG_IMAGE] },
    twitter: { card: 'summary_large_image', title, description, images: [OG_IMAGE.url] },
    ...(robots ? { robots } : {}),
  };
}
