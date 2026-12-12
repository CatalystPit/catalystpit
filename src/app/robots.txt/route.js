import { SITE_URL } from '../../lib/seo';

// Next serves this at /robots.txt. There was no robots.txt at all before — every path was crawlable
// by default, including /api/*, and nothing pointed a crawler at a sitemap.
//
// Everything not listed is allowed. Nothing here blocks /_next/, so the CSS and JS Google needs to
// render the page stay reachable — disallowing those is the classic way to make a site look broken
// to the renderer.
//
// ── ⚠️ WHY THIS IS A ROUTE HANDLER AND NOT app/robots.js ───────────────────
//
// It used to be `app/robots.js`, the metadata-route convention. That convention does not let the
// Cache-Control header be set, and the value it hardcodes made Googlebot re-fetch this 347-byte file
// 46 times a day: measured over 7 days of IP-verified firewall traffic, /robots.txt was 18.8% of
// every request Googlebot made to this site.
//
// The reason is in Next's own generated code, not in configuration. next-metadata-route-loader.js
// compiles `app/robots.js` into a Route Handler whose response literally reads
//
//   'Cache-Control': 'public, max-age=0, must-revalidate'
//
// as a hardcoded string. So neither of the two obvious fixes can work:
//
//   · `export const revalidate = 86400` — route segment config only feeds Next's COMPUTED
//     cache-control (see server/lib/cache-control.js). The generated handler sets the header
//     explicitly on the response, so the computed value never reaches the wire.
//   · a `headers()` entry in next.config.js — config headers are applied during routing, before the
//     handler runs, and the handler's own header then overwrites them. This is the same failure
//     already recorded in next.config.js for /ticker/:symbol; it is not worth discovering twice.
//
// A plain Route Handler owns its response, so the header is simply ours.
//
// ⚠️ THE DIRECTIVES AND THE SITEMAP LINES ARE UNCHANGED, AND THAT IS ASSERTED, NOT ASSUMED.
// `scripts/verify-robots-txt.mjs` serialises this module and diffs it byte-for-byte against the
// 347-byte body production served before the change. The rules below are the same data structure
// `app/robots.js` exported, and the serialiser below reproduces Next's resolveRobots() exactly —
// agents, then Allow, then Disallow, then a blank line, then Host, then each Sitemap.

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
