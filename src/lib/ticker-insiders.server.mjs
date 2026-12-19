import 'server-only';
import { unstable_cache } from 'next/cache';
import { getTickerInsiderPage, insiderDirectory, insiderSubpageSymbols, tickerInsiderGate } from './ticker-insiders.mjs';
import { eodCutoffIso } from './entitlement-rules.mjs';

// THE ONLY ENTRY POINT APP CODE MAY USE for per-ticker insider research.
//
// 'server-only' is a build-time tripwire, not a runtime check: if any module reachable from a
// 'use client' component ever imports this file, the production build FAILS rather than shipping the
// query and the table names to a browser. Same guard, same reason, as ticker-seo.server.mjs.

/**
 * ⚠️ THE FREE CUTOFF IS PART OF THE CACHE KEY, AND THAT IS NOT AN OPTIMISATION.
 *
 * This page may only show what an anonymous visitor can see, which is everything ingested up to the
 * previous end-of-day. That boundary MOVES once per session. Cache the page by symbol alone and the
 * entry written at 21:00 on Tuesday keeps serving Tuesday's boundary through Wednesday and Thursday
 * — the page silently stops showing filings that are now public, and there is nothing to notice
 * because the HTML is valid and the numbers are self-consistent.
 *
 * Putting the cutoff instant in the key makes a new session a new key, so the window heals itself
 * with no purge endpoint and no tag to remember. That lever is the one thing that reached the
 * bundles written during the 2026-12-10 ownership outage, and the lesson is written down in
 * ticker-seo.server.mjs: a cache faithfully records a boundary and then outlives it.
 *
 * ⚠️ AND THE SHAPE VERSION IS IN THERE TOO, for the reason TICKER_BUNDLE_SHAPE records at length: a
 * deploy does not invalidate unstable_cache. Bump it whenever the published model gains, loses or
 * renames a field, or whenever a cached entry could no longer be TRUE under the new code.
 *
 *   v1  totals, byInsider, filings, rowCap/showing/valueWithheldRows
 *   v2  + peers — other companies in the same classification whose own insider history clears the
 *         same 15/3 gate. A new published field, so by the rule above the key has to move: a cached
 *         v1 entry has no peers array at all and would render the page with the empty link block it
 *         was built to remove, for the rest of its six-hour window.
 *   v3  + totals.documents — the distinct Form 4 DOCUMENT count, where totals.filings was always a
 *         transaction-row count. The titles and snippets of all 3,565 pages said "N Form 4 Filings"
 *         over the row count, which overstated HSY by 5.8x and DELL by 12x. A cached v2 entry has
 *         no documents field, so it would keep serving the overstated title for six more hours.
 *   v4  + withheld — { count, newestFiling } for the filings the FREE end-of-day boundary is holding
 *         back, or null when it is holding nothing. A cached v3 entry has no withheld field, so the
 *         page would go on looking stale for the rest of its window: on 2026-12-19 a signed-out
 *         reader's DAL table stopped at 13 November while our own homepage and a published article
 *         discussed six December purchases, filed on the 18th and ingested at 01:55Z on the 19th —
 *         after Friday's close, and so correctly withheld until Monday's. The gate is unchanged;
 *         this is the page finally able to say what it is withholding.
 *   v5    withheld counts DISTINCT ACCESSIONS, not rows. v4 said "6 newer filings" for DAL when the
 *         six rows were ONE Form 4 (0001193125-26-503585) reporting six transactions — the same
 *         conflation v3 existed to fix, repeated. A cached v4 entry carries withheld.count and no
 *         withheld.filings, so the line would vanish rather than correct itself.
 */
export const INSIDER_PAGE_SHAPE = 'v5';

const cached = unstable_cache(
  async (symbol, cutoff) => getTickerInsiderPage(symbol, cutoff),
  ['ticker-insider-page', INSIDER_PAGE_SHAPE],
  // Six hours, matching the bundle: Form 4s are ingested on a daily cadence and nothing here is a
  // live price. Under a crawl this collapses thousands of round trips to one per symbol per window.
  { revalidate: 21600, tags: ['ticker-insider-page'] },
);

/**
 * Per-ticker insider research for a PUBLIC page.
 *
 * Takes no tier and accepts none on purpose: shared HTML is read by everyone, so the only correct
 * cutoff here is the Free one. A caller that could pass its own tier is a caller that can cache a
 * Pro-fresh page under a public URL.
 */
export async function getPublicTickerInsiderPage(symbol) {
  const sym = String(symbol || '').toUpperCase();
  if (!sym) return { status: 'thin', public: null };
  return cached(sym, eodCutoffIso('free'));
}

/** The sitemap's set. Same thresholds, asked once in bulk — see ticker-insiders.mjs. */
const cachedSymbols = unstable_cache(
  async (cutoff) => insiderSubpageSymbols({ cutoff }),
  ['ticker-insider-subpage-symbols', INSIDER_PAGE_SHAPE],
  { revalidate: 86400, tags: ['ticker-insider-page'] },
);

export async function getInsiderSubpageSymbols() {
  return cachedSymbols(eodCutoffIso('free'));
}

/**
 * Does this symbol have an insider sub-page? — for the canonical ticker page's link.
 *
 * ⚠️ A SEPARATE, CHEAPER CACHE THAN THE PAGE MODEL, on purpose. The canonical route asks this on
 * every ticker page, and 16,090 of 19,679 named symbols do not qualify; routing those through the
 * full page model would run a four-part aggregate on first render purely to learn there is no link
 * to draw. The gate is one index-scan count.
 *
 * Returns 'enough' | 'thin' | 'unresolved'. The caller must render a link ONLY on 'enough' — on
 * 'unresolved' there is no link, because a link to a page that may redirect back here is worse than
 * no link at all, and the next revalidation settles it.
 */
const cachedGate = unstable_cache(
  async (symbol, cutoff) => tickerInsiderGate(symbol, cutoff),
  ['ticker-insider-gate', INSIDER_PAGE_SHAPE],
  { revalidate: 21600, tags: ['ticker-insider-page'] },
);

export async function getPublicInsiderGate(symbol) {
  const sym = String(symbol || '').toUpperCase();
  if (!sym) return 'thin';
  return cachedGate(sym, eodCutoffIso('free'));
}

/**
 * The hub's shortlist of per-company insider pages. Six hours, matching the page model: this is
 * ordered by filing recency, and Form 4s arrive on a daily cadence, so a shorter window would buy
 * nothing and a longer one would stop the `recent` list rotating.
 *
 * ⚠️ THE CUTOFF IS IN THE KEY FOR THE REASON AT THE TOP OF THIS FILE. The directory publishes a
 * last-filing DATE per company, which is the same statement about freshness the page model makes;
 * keyed by nothing at all, the entry written at 21:00 on Tuesday would keep naming Tuesday's
 * newest filing for the rest of the week.
 */
const cachedDirectory = unstable_cache(
  async (cutoff) => insiderDirectory({ cutoff }),
  ['ticker-insider-directory', INSIDER_PAGE_SHAPE],
  { revalidate: 21600, tags: ['ticker-insider-page'] },
);

export async function getInsiderDirectory() {
  return cachedDirectory(eodCutoffIso('free'));
}
