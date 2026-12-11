import { canonical } from '../../lib/seo';
import { tickerPath } from '../../lib/ticker-symbol.mjs';
import { isAliasSymbol } from '../../lib/ticker-alias.mjs';
import { getInsiderSubpageSymbols } from '../../lib/ticker-insiders.server.mjs';

// A SECOND SITEMAP HOLDING ONLY THE INSIDER SUB-PAGES — PURELY ADDITIVE, AND IT EXISTS TO BE
// MEASURED RATHER THAN TO BE FOUND.
//
// ── ⚠️ WHY, WHEN /sitemap.xml ALREADY LISTS THESE 3,565 URLS ────────────────
//
// Search Console reports coverage PER SUBMITTED SITEMAP: discovered, indexed, excluded and the
// reason. One file holding 15,730 URLs can only answer "how much of the site is indexed". It cannot
// answer the question that decides whether last night's work was worth doing — how many of the 3,565
// insider sub-pages Google has indexed — because their number is buried in a total dominated by
// 11,991 ticker pages. Submitting this file gives that set its own row in the Sitemaps report, and
// that is the only way to get the figure without API credentials this project does not have.
//
// ⚠️ IT IS NOT A DISCOVERY FIX AND MUST NOT BE SOLD AS ONE. Measured from Vercel's CDN request log
// over the 24 hours to 2026-12-11T16:15Z, with the real crawler separated from our own verification
// traffic by edge region: Googlebot fetched /sitemap.xml exactly ONCE, at 19:12 on 2026-12-10 —
// before these URLs existed — and fetched /robots.txt 22 times in the same window. A second sitemap
// does not make Google read sitemaps more often. What it does is let a human read the answer.
//
// ── ⚠️ NOTHING IS REMOVED FROM /sitemap.xml ────────────────────────────────
//
// The obvious alternative was to move these rows out of the main file into a sitemap index. That is
// the tidier structure and it was rejected: it rewrites a file Google has already read, changes the
// URL of every child sitemap, and a mistake in it de-lists rather than under-reports. The sitemap
// protocol explicitly allows a URL to appear in more than one sitemap, Google dedupes by URL, and
// both files' coverage reports then describe the same pages honestly. Additive costs us a duplicate
// listing and risks nothing.
//
// ⚠️ THE ROWS COME FROM getInsiderSubpageSymbols(), THE SAME HELPER /sitemap.xml USES. Not a copy of
// its thresholds and not a second query — the fourth consumer of one definition. A second query
// could advertise a URL the route permanently redirects away, which is the one failure a sitemap is
// not allowed to have.
//
// Same 24-hour window as the main sitemap, for the same reason: the symbol set moves on the
// timescale of a Form 4, and a crawler re-fetching this file must not each time cost a bulk
// aggregate over insider_trades.
export const revalidate = 86400;

/** XML text escaping. Ticker paths are alphanumeric plus dot and dash today; this is not a reason
 *  to emit unescaped text into a document a parser will reject outright if one ever carries an &. */
const xml = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

/** A lastmod is a real Form 4 date or it is absent. Never a build timestamp — see sitemap.js. */
const lastmod = (v) => {
  if (!v) return '';
  const d = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `\n    <lastmod>${d}</lastmod>` : '';
};

export async function GET() {
  // A sitemap is advisory: a failed read ships an empty but VALID document rather than a 500, which
  // is what /sitemap.xml's helpers do and for the same reason. An unparseable sitemap is worse than
  // an empty one, because Google reports the whole file as an error and keeps the last good copy.
  let rows = [];
  try {
    rows = await getInsiderSubpageSymbols();
  } catch (err) {
    console.error('[sitemap-insiders] read failed', err?.message || err);
    rows = [];
  }

  // ⚠️ ONE SPELLING PER SECURITY, exactly as /sitemap.xml does it. BRK.B and BRK-B are one stock
  // reached two ways; advertising both is two claims about one security.
  const body = rows
    .filter((r) => r && r.ticker && !isAliasSymbol(r.ticker))
    .map((r) => `  <url>\n    <loc>${xml(canonical(tickerPath(r.ticker) + '/insiders'))}</loc>`
      + `${lastmod(r.lastFiling)}\n  </url>`)
    .join('\n');

  const doc = `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;

  return new Response(doc, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      // Matches the revalidate window above so the edge and the data agree on one cadence.
      'Cache-Control': 'public, max-age=0, s-maxage=86400, stale-while-revalidate=86400',
    },
  });
}
