import { SITE_URL } from '../../lib/seo.js';

// Next serves this at /robots.txt. There was no robots.txt at all before — every path was crawlable
// by default, including /api/*, and nothing pointed a crawler at a sitemap.
//
// Everything not listed is allowed. Nothing here blocks /_next/, so the CSS and JS Google needs to
// render the page stay reachable — disallowing those is the classic way to make a site look broken
// to the renderer.
//
// The explicit route owns Cache-Control rather than relying on the generated
// metadata-route handler. Keep private routes and the renderer rules identical.
export const robotsRules = {
  rules: [
    {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',            // data endpoints; nothing here is a landing page
        '/account',         // billing and plan state
        '/settings/',       // profile editor
        '/watchlist',       // personal, and already 404s signed out
        // ⚠️ ADDED BECAUSE BOTH SHIPPED AFTER THIS LIST AND NEITHER WAS ADDED TO IT. Measured as
        // Googlebot on production: /portfolio and /admin/revenue each answer 307 to
        // /sign-in?redirect_url=…, and /sign-in is itself disallowed below — so a crawler
        // following an internal link spends a fetch to be redirected at a page it is not allowed
        // to read. /watchlist and /account were covered; these two were not.
        '/portfolio',       // one person's holdings and cost basis
        '/admin',           // the owner's revenue view
        '/sign-in',         // auth surfaces have no search value
        '/sign-up',
        '/u/',              // member profiles — personal, not search landing pages
        // ⚠️ /go IS A REDIRECT ENDPOINT, NOT A SET OF PAGES. Each path answers 302 with no body, so a
        // crawler that followed them would index a family of thin duplicates that rank for nothing and
        // dilute the paths that should. The route sends X-Robots-Tag: noindex as well, because a
        // disallow is a request not to crawl while the header is an instruction not to index, and the
        // two cover different cases: a URL discovered from an external link is never fetched under the
        // first rule but would still be indexable under none.
        '/go/',
      ],
    },
  ],
  // The smaller sitemaps overlap deliberately with the full sitemap. Each
  // subset can be submitted separately to measure its discovery coverage.
  sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/sitemap-insiders.xml`, `${SITE_URL}/sitemap-research.xml`, `${SITE_URL}/sitemap-catalysts.xml`, `${SITE_URL}/sitemap-events.xml`, `${SITE_URL}/sitemap-news.xml`, `${SITE_URL}/sitemap-industries.xml`],
  host: SITE_URL,
};

const arr = (v) => (Array.isArray(v) ? v : [v]);

/** Byte-for-byte the output of Next's resolveRobots(), which app/robots.js used to run. */
export function serializeRobots(data) {
  let out = '';
  for (const rule of arr(data.rules)) {
    for (const agent of arr(rule.userAgent || ['*'])) out += `User-Agent: ${agent}\n`;
    if (rule.allow) for (const item of arr(rule.allow)) out += `Allow: ${item}\n`;
    if (rule.disallow) for (const item of arr(rule.disallow)) out += `Disallow: ${item}\n`;
    if (rule.crawlDelay) out += `Crawl-delay: ${rule.crawlDelay}\n`;
    out += '\n';
  }
  if (data.host) out += `Host: ${data.host}\n`;
  if (data.sitemap) for (const item of arr(data.sitemap)) out += `Sitemap: ${item}\n`;
  return out;
}

// ⚠️ ONE DAY, AND NO LONGER. A robots.txt is the one file whose staleness is dangerous: a disallow
// added here does not take effect until every crawler's copy expires. Google's own documentation
// says it caches robots.txt for up to 24 hours, so 86400 asks for exactly what Google already does
// and nothing beyond it. `must-revalidate` is deliberately NOT carried over — it is what forced the
// re-fetch — and stale-while-revalidate is deliberately absent, because serving a stale directive
// while refreshing is the one behaviour this file should not have.
//
// This does not promise more HTML crawling. It removes a repeated fetch of a file that cannot rank;
// whether Google spends the difference anywhere useful is its decision, not ours, and the only
// honest claim is the before/after request count in the firewall data.
export const dynamic = 'force-static';

export function GET() {
  return new Response(serializeRobots(robotsRules), {
    headers: {
      'Content-Type': 'text/plain',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
    },
  });
}

