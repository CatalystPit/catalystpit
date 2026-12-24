import 'server-only';
import { unstable_cache } from 'next/cache';
import { tickerSeoTag } from './seo/event-freshness.mjs';
import { getTickerBundle as fetchBundle } from './ticker-seo.mjs';
import { eodCutoffIso } from './entitlement-rules.mjs';

// THE ONLY ENTRY POINT APP CODE MAY USE for the ticker SEO bundle.
//
// `server-only` is a build-time tripwire, not a runtime check: if any module reachable from a
// 'use client' component ever imports this file, the production build FAILS rather than shipping the
// query, the table names and the internal eligibility state to a browser. Same guard, same reason, as
// wire-sources.server.mjs.

/**
 * Cached ticker SEO bundle, keyed by normalised uppercase symbol.
 *
 * Six hours, matching the data rather than a habit. Every field in the public model is daily or
 * slower: insider filings arrive on a T+2 clock, 13F holdings change four times a year,
 * congressional disclosures lag thirty to forty-five days, and the close is the close. Nothing here
 * is a live price — the quote and the intraday chart are client-fetched and completely unaffected by
 * this cache, so a six-hour shell costs a reader nothing.
 *
 * The reason it exists is crawl shape rather than user latency. A single reader costs one bundle; a
 * crawler working through thousands of ticker URLs would otherwise cost one database round trip per
 * URL per visit. Cached, that collapses to one per symbol per window.
 *
 * Cache internals stay internal: the key is the symbol, the tag is ours, and neither the key, the
 * tag, the age nor the hit/miss state is returned to the caller or rendered anywhere.
 */
/**
 * ── ⚠️ THE SHAPE VERSION, AND IT IS PART OF THE CACHE KEY ───────────────────
 *
 * ⚠️ A DEPLOY DOES NOT INVALIDATE unstable_cache. MEASURED, in production, 30 seconds after the
 * research block shipped: /ticker/AAPL rendered the new sections from the OLD cached object, so the
 * page carried a market capitalisation with no share count beside it, an insider window with no
 * third bucket, an institutional total with no ownership percentage, no performance table, no
 * fundamentals and — on a change whose whole purpose was to end it — ZERO links to another company.
 * Everything the deploy added reads a field the cached entry predates, and the entry had six hours
 * left to live.
 *
 * Vercel's Data Cache is keyed by the key parts and the argument, not by the deployment, so it
 * survives a deploy intact. That is normally the point of it: 11,811 symbols do not want re-reading
 * because a CSS file changed. It stops being the point the moment the SHAPE of the cached value
 * changes, and nothing about a code change tells the cache that it has.
 *
 * So the shape says so itself. Bump this string whenever buildPublicView gains, loses or renames a
 * published field, and every stale entry becomes a miss on the first request — no purge endpoint, no
 * tag revalidation to remember, no six-hour window of pages describing a company with a model that
 * no longer exists. verify-ticker-ssr asserts the key carries it.
 *
 *   v1  identity, market, insiders, congress, institutions, news, filings, shortInterest
 *   v2  + performance, fundamentals, peers, identity.sharesOutstanding, insiders.window.other,
 *         institutions.ownershipDenominator / ownershipUnavailable / builtAt
 *   v3  + dividend (perShareAnnual, yieldPct, yieldBasisClose, yieldBasisDate, asOf)
 *   v4  identity.sharesOutstanding / identity.marketCap withheld where the 13F total disproves
 *         them; institutions.ownershipUnavailable gains 'denominator-contradicted'
 *
 * ⚠️ v4 ADDS NO FIELD, AND STILL HAS TO BUMP. The rule above says bump when a field is gained,
 * lost or renamed, which undersold it: what matters is whether a cached entry can still be TRUE
 * under the new code. v4 removes a figure that was wrong — a $74.95M capitalisation on a company
 * whose holders report $708.63M of it — and a cached v3 entry would have gone on serving that
 * wrong figure for the rest of its six-hour window on exactly the pages the change exists to fix.
 */
// v5 is the same kind of change as v4 and bumps for the same reason, not because a field moved.
// Two fields DID appear — valueWithheld on a filing and netValueExcludedFilings on the window — but
// that is not what forces the key. What forces it is that v4 entries hold insider dollar figures
// this release decided may not be published: a $9.9bn purchase of a $4.76 stock, a Toyota ADS value
// built from an ordinary-share price, and nets summed from both. A six-hour window of cached v4
// bundles would keep serving them from the edge on exactly the pages this exists to correct.
// v6 bumps for the third kind of reason in this list's history: not a field moving, and not a
// figure withdrawn, but a window in which the SOURCE was empty and the cache faithfully recorded
// that. ticker_institutional_ownership held zero rows from roughly 06:30 to 12:30 UTC on
// 2026-12-10 (see institutions-universe.js), so every bundle re-read in those six hours cached
// `institutions: null` for securities that have thousands of 13F holders — AAPL at 6,809 filers,
// BAC at 3,980. Measured right after the table refilled: /ticker/AAPL still rendered no
// institutional block and its description still promised no 13F ownership, on a freshly rendered
// page, because the entry it read was written during the outage and had hours left to live.
//
// A cache key is the only lever that reaches those entries — there is no purge endpoint and the
// tag is not revalidated from anywhere — and the rule v4 wrote down is exactly this one: bump when
// a cached entry can no longer be TRUE under the data the code now has.
// v7 bumps for v4's reason restated: a cached v6 entry can no longer be TRUE under this code.
// v6 bundles were built WITHOUT the Free end-of-day boundary on the insider block, so for 212
// tickers they hold filings — 494 of them inside the five rows the page prints — that an anonymous
// visitor is not entitled to see until the next session close. Those entries are valid HTML with
// self-consistent numbers, which is exactly why nothing would notice them: six more hours of
// /ticker/NVDA publishing a filing /api/insiders refuses to the same reader.
// v8 bumps for v4's reason once more, and this time a named person is waiting on it. A cached v7
// bundle for AOMC holds `companyName: "ODYSSEY MARINE EXPLORATION INC"`, `sharesOutstanding:
// 2347568`, `marketCap: 16479927.36` and OMEX in its own peer list — the company's PREDECESSOR name,
// a share count from before a merger that multiplied it ~13.7x, a capitalisation derived from that
// count, and the company listed as a peer of itself under its retired symbol. An adviser to the
// issuer reported those four values; lib/corporate-actions.mjs now corrects or withholds every one
// of them.
//
// Without this bump the correction would deploy and change nothing a reader could see for up to six
// hours, on the single page the complaint is about, while every suite reported green — the failure
// v4 and v6 are both in this list for. The database was corrected before the deploy, so a miss here
// re-reads facts that are already right.
// v9 bumps for v4's reason again, on the same page and for the second half of the same complaint.
// A cached v8 bundle for AOMC holds `epsDilutedTtm: 5.05` and `epsBasicTtm: 5.03`, and renders the
// contradiction inside ONE SENTENCE: "net income of -$31.0M, diluted earnings per share of $5.05".
// Both figures are artefacts of a 1-for-25 reverse split restating the per-share quarters while the
// annual they are subtracted from stayed pre-split (see checkPerShareAgainstEarnings), and both are
// now withheld rather than restated. v8 entries are valid HTML holding a positive EPS for a company
// that lost $31M — exactly the shape of entry this list exists to evict.
// v11 includes the affirmed named-equity overview eligibility flag in the internal bundle.
export const TICKER_BUNDLE_SHAPE = 'v11';

/**
 * ⚠️ THE CUTOFF IS AN ARGUMENT, WHICH IS TO SAY IT IS PART OF THE CACHE KEY.
 *
 * unstable_cache keys on the key parts AND the arguments, so passing the instant in is what makes a
 * new trading session a new key. The alternative — reading eodCutoffIso() inside the function — is
 * the bug ticker-insiders.server.mjs documents at length: the entry written at 21:00 Tuesday would
 * go on serving Tuesday's boundary through Wednesday and Thursday, silently withholding filings
 * that had since become public, with nothing to notice because the page is valid and consistent.
 *
 * It takes no tier and accepts none. Shared HTML is read by everyone, so the only correct boundary
 * for this cache is the Free one; a caller that could pass its own tier is a caller that can cache
 * a Pro-fresh page at a public URL.
 */
// v10: per-symbol tag membership, so captured events refresh only the affected public bundle.
const cached = (sym, cutoff) => unstable_cache(
  async (symbol, cutoff) => fetchBundle(symbol, cutoff),
  ['ticker-seo-bundle', TICKER_BUNDLE_SHAPE],
  { revalidate: 21600, tags: ['ticker-seo-bundle', tickerSeoTag(sym)] },
)(sym, cutoff);

/**
 * Bundle for a symbol, or null when we hold nothing or a read failed.
 *
 * Returns `{ public, eligibility }`. ONLY `.public` may be serialized into a page or an RSC payload —
 * `.eligibility` describes our own coverage and stays on the server, where it exists to feed the
 * indexability rule a later step will apply.
 */
export async function getTickerSeoBundle(symbol) {
  const sym = String(symbol || '').toUpperCase();
  if (!sym) return null;
  try {
    return await cached(sym, eodCutoffIso('free'));
  } catch (err) {
    console.error('[ticker-seo] cache read failed', err?.message || err);
    return null;
  }
}
