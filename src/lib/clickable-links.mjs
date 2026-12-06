// ── WHAT A PLATFORM WILL TURN INTO A LINK ──────────────────────────────────
//
// ⚠️ A BARE DOMAIN IS A LINK. X, Facebook and every other composer autolink `example.com` exactly
// as they autolink `https://example.com/page` — no scheme required. Counting only strings that
// begin with https therefore counts wrong, and the error is not cosmetic: **X builds its card from
// the FIRST link in the post**, so a caption reading
//
//     Explore the research at CatalystPit.com:
//     https://www.catalystpit.com/share/chart/CRESY/…
//
// hands X two destinations and it cards the first one — the homepage, whose Open Graph image is
// the brand wordmark. That is the "generic logo" that survived a correct og:image, a correct
// twitter:image and a byte-verified upload: the image was never the problem, the link order was.
//
// Pure and import-free, so both the share code and its suites can use it.

/**
 * TLDs we actually emit or might type. Deliberately NOT the full IANA list: `Inc.net` would be a
 * false positive on a company name, and this is used to FAIL a build, so a wrong positive is as
 * expensive as a wrong negative. These are the ones that can plausibly appear in our captions.
 */
const TLDS = ['com', 'org', 'net', 'io', 'co', 'ai', 'app', 'dev', 'me', 'us', 'uk', 'gg', 'tv', 'news'];

const SCHEMED = /https?:\/\/[^\s<>"']+/gi;
// A bare host: label(.label)*.tld, not preceded by @ (an email or handle is not a link to us) and
// not immediately followed by more domain characters.
const BARE = new RegExp(
  `(?<![@\\w.-])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${TLDS.join('|')}))(?![a-z0-9-])`,
  'gi',
);

/**
 * Every destination a composer would linkify, in the order they appear.
 *
 * ⚠️ ORDER MATTERS AND IS THE POINT. X cards the first; most other surfaces card the last. A
 * caption that means to show one picture must contain exactly one.
 *
 * @returns {{href: string, text: string, index: number, bare: boolean}[]}
 */
export function clickableDestinations(text) {
  const s = String(text || '');
  const out = [];
  const covered = [];
  for (const m of s.matchAll(SCHEMED)) {
    // Trailing punctuation is not part of the address a human typed at the end of a sentence.
    const raw = m[0].replace(/[.,;:!?)\]]+$/, '');
    out.push({ href: raw, text: raw, index: m.index, bare: false });
    covered.push([m.index, m.index + m[0].length]);
  }
  for (const m of s.matchAll(BARE)) {
    // A host inside a full URL is that URL, not a second destination.
    if (covered.some(([a, b]) => m.index >= a && m.index < b)) continue;
    out.push({ href: `http://${m[1]}`, text: m[1], index: m.index, bare: true });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** How many separate things a composer would make clickable. */
export const clickableCount = (text) => clickableDestinations(text).length;

/**
 * The destination X would build its card from: the first one in the post.
 *
 * ⚠️ FIRST, NOT LAST. This is the whole bug. Facebook is handed its URL as a parameter and was
 * never affected, which is why one platform looked correct while the other did not.
 */
export const cardDestination = (text) => clickableDestinations(text)[0]?.href || null;
