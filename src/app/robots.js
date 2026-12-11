import { SITE_URL } from '../lib/seo';

// Next serves this at /robots.txt. There was no robots.txt at all before — every path was crawlable
// by default, including /api/*, and nothing pointed a crawler at a sitemap.
//
// Everything not listed is allowed. Nothing here blocks /_next/, so the CSS and JS Google needs to
// render the page stay reachable — disallowing those is the classic way to make a site look broken
// to the renderer.
export default function robots() {
  return {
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
    // ⚠️ TWO SITEMAPS, AND THE SECOND ONE IS A MEASUREMENT INSTRUMENT.
    //
    // Search Console reports coverage per submitted sitemap. /sitemap.xml holds 15,730 URLs, so the
    // only question it can answer is how much of the site is indexed — the 3,565 insider sub-pages
    // are a rounding error inside a total dominated by 11,991 ticker pages.
    // /sitemap-insiders.xml holds exactly that set and nothing else, so it gets its own row in the
    // Sitemaps report. Without Search Console API credentials that is the only route to the number.
    //
    // ⚠️ ADDITIVE. Both files list the insider URLs; nothing was moved out of the first one. The
    // protocol allows a URL in more than one sitemap and Google dedupes by URL — see the note in
    // sitemap-insiders.xml/route.js for why a sitemap index was rejected.
    //
    // ⚠️ AND A ROBOTS LINE IS NOT A SUBMISSION. Google reads Sitemap: directives, but the per-file
    // coverage report only appears for a sitemap submitted in Search Console. Someone with access
    // to the property has to add it once.
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/sitemap-insiders.xml`],
    host: SITE_URL,
  };
}
