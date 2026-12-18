import { llmsTxt } from '../../lib/llms-directory.mjs';

// Next serves this at /llms.txt. There was nothing here before.
//
// ── ⚠️ WHY A ROUTE HANDLER, NOT A FILE IN public/ ──────────────────────────
//
// A static file in public/ cannot resolve SITE_URL, so every absolute URL in it would be a
// hardcoded hostname that Preview deployments get wrong, and it would drift from INDEXABLE_ROUTES
// the first time a room is added. This body is assembled from the same route list the sitemap and
// the canonical tags read, so the three cannot disagree about which rooms exist.
//
// It is also the same reason robots.txt is a handler rather than app/robots.js: a handler owns its
// response, so the Cache-Control header is ours to set. See that file for the measurement — the
// convention's hardcoded `must-revalidate` made Googlebot re-fetch a 347-byte file 46 times a day.
//
// ⚠️ THIS IS A CONVENTION, NOT A STANDARD, AND IT IS NOT A RANKING CLAIM. llms.txt is a proposal
// (llmstxt.org); no crawler is known to require it and none of the named AI crawlers has documented
// that it reads one. The honest case for serving it is that it costs one static response and states
// our data's limits in the one place an agent is most likely to look for them — not that it will
// move anything. Nothing in this repository should claim otherwise.
export const dynamic = 'force-static';

export function GET() {
  return new Response(llmsTxt(), {
    headers: {
      // text/plain so it renders in a browser rather than downloading; charset stated because the
      // body contains a typographic apostrophe and an em dash.
      'Content-Type': 'text/plain; charset=utf-8',
      // One day, matching robots.txt. The content changes when a room is added, which is a deploy,
      // and a deploy produces a new static response regardless of this header.
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
    },
  });
}
