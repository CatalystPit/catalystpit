import 'server-only';
import { unstable_cache } from 'next/cache';
import { sql } from 'drizzle-orm';
import { db } from './db.js';
import { MIN_CORROBORATING_FILERS } from './ticker-seo-view.mjs';
import { canonicalSymbol } from './ticker-alias.mjs';
import { indexabilityInventory } from './seo/equity-profile.mjs';
import { readEquityDirectoryRows } from './seo/equity-directory.server.mjs';

// DOES THE SERVER-RENDERED TICKER PAGE FOR THIS SYMBOL CONTAIN ANYTHING?
//
// That is the whole question, and it decides two things that must never disagree: whether the page is
// served index:true, and whether the sitemap advertises it. Both come from the sources listed once
// below, so they cannot drift.
//
// ── ⚠️ WHY THIS IS NO LONGER "IS THE SYMBOL IN ANY OF SIX TABLES" ────────────
//
// It used to take a row in ANY of screener_stocks, insider_trades, ticker_daily_candles,
// fund_holdings, eightk_filings or congress_trades as proof the symbol was a security worth indexing.
// Measured against the live corpus, that advertised 1,809 URLs whose page renders NOTHING BUT THE
// SYMBOL — no company name from either identity source, no listing fact, no close, no filing, no
// holding. Fetched from production: /ticker/ALXN, /ticker/BITF and /ticker/AACB each returned a page
// whose entire body text was the ticker string, and /ticker/AAGPX and /ticker/AAGRW returned an empty
// card.
//
// 1,543 of those 1,809 were there on the strength of fund_holdings alone, and that is the specific
// defect: fund_holdings.ticker is FILER-SUPPLIED on a 13F. It carries mutual-fund share classes
// (1,022 of the 1,809 end in X — AAGPX, AALTX, ABTHX), foreign ordinaries (…F), warrants (…W),
// rights (…R), units (…U) and at least one currency pair, ABNYUSD. A fund saying it holds something
// is not evidence that we have a page's worth of content about it. The reverse-13F product still
// reads fund_holdings exactly as before; it simply stops being a claim made to Google.
//
// ⚠️ AND THAT ARGUMENT APPLIES TO ITS ROLLUP TOO, which a first pass at this rule missed.
// ticker_institutional_ownership is an aggregate OF fund_holdings, so it inherits the same
// filer-supplied strings — verified on the deployed site, /ticker/ABIOEUR and /ticker/BYNDEUR were
// indexable, named nothing, and exist only as a rollup row. Removing the raw table while keeping its
// aggregate was an inconsistency, not a judgement call. The rollup is excellent SUPPORTING content
// and the page still renders it; on its own, with no name from either identity source and no other
// dataset, it establishes only that some filer typed that string. Dropping it removes 1,713 URLs, not
// one of which carries a company name — 261 currency pairs, 1,127 five-character mutual-fund classes —
// and takes nameless pages from 11.4% of the universe to 3.6%.
//
// ⚠️ AND THE SAME MEASUREMENT FOUND THE OPPOSITE ERROR, LARGER. 2,323 symbols carry a company name —
// every one of them — and were served noindex and left out of the sitemap, because a name in
// security_identity was not among the six things asked about. AAGH renders "America Great Health",
// AATC "AUTOSCOPE TECHNOLOGIES CORP", ABAKF "ABRDN ASIA-PACIFIC INCOME FUND, INC.", all noindex. That
// is the same class of defect as the ticker page reading only screener_stocks for its identity.
//
// Net: 20,519 advertised URLs become 21,033, and the 1,809 that leave are the ones with nothing on
// them. This is not a quality threshold and not a judgement about which companies matter — it is the
// difference between a page that has content and a page that does not, which is why it is safe to
// apply automatically and why it heals itself: the moment we ingest a name or a filing for BITF, its
// page has content and becomes indexable again with no list to maintain.
//
// SOURCE EXPOSURE: the per-symbol return value is a single boolean. No table name, no column, no row
// and no count crosses back to the caller, let alone into the HTML — which matters more here than in
// an API response, because anything a server component renders is permanently crawlable.

// The listing facts the page's About block actually prints. `country` is in the list because it is
// rendered: AAVVF's page reads "ADVANTAGE ENERGY LTD · Country USA", and an earlier draft of this
// rule that omitted country would have dropped it.
const SCREENER_RENDERS = sql`
  (company IS NOT NULL AND company <> '') OR exchange IS NOT NULL OR sector IS NOT NULL
  OR industry IS NOT NULL OR country IS NOT NULL OR asset_type IS NOT NULL OR market_cap IS NOT NULL`;

const probe = unstable_cache(
  async (symbol) => {
    // Six EXISTS in one statement. Every column probed carries a btree index on ticker (one is a
    // primary key), so each is an index lookup that short-circuits on the first row.
    const res = await db.execute(sql`
      SELECT
        EXISTS (SELECT 1 FROM security_identity WHERE ticker = ${symbol}
                  AND name IS NOT NULL AND name <> '')                            AS a,
        EXISTS (SELECT 1 FROM screener_stocks WHERE ticker = ${symbol}
                  AND (${SCREENER_RENDERS}))                                      AS b,
        EXISTS (SELECT 1 FROM insider_trades WHERE ticker = ${symbol})            AS c,
        EXISTS (SELECT 1 FROM eightk_filings WHERE ticker = ${symbol})            AS e,
        EXISTS (SELECT 1 FROM congress_trades WHERE ticker = ${symbol})           AS f,
        EXISTS (SELECT 1 FROM ticker_daily_candles WHERE ticker = ${symbol})      AS g
    `);
    const row = (res?.rows ?? res ?? [])[0] || {};
    return Object.values(row).some((v) => v === true || v === 't' || v === 1);
  },
  ['ticker-symbol-known'],
  // The set of symbols we hold content for moves on the timescale of a filing, not a quote. Six hours
  // keeps a crawl of thousands of ticker URLs from becoming thousands of database round trips.
  { revalidate: 21600, tags: ['ticker-symbol-known'] },
);

/**
 * THREE ANSWERS, NOT TWO — and the third one is the whole reason the route may 404 at all.
 *
 *   'known'       the probe ran and the page would render something
 *   'absent'      the probe ran and found nothing in any of the six sources
 *   'unresolved'  the probe could not run
 *
 * ⚠️ WHY THE THIRD STATE HAD TO EXIST FIRST. isKnownSymbol collapses a failed read into `false`,
 * which was exactly right while `false` cost only a robots directive — an unresolved ticker stayed
 * fully usable and was merely not advertised. The moment `false` means notFound(), that same
 * collapse turns one database incident into a 404 on every ticker URL on the site: ~21,000 pages
 * telling Google they no longer exist, because a read timed out.
 *
 * ⚠️ AND THAT IS NOT HYPOTHETICAL ON THIS CODEBASE. Measured 2026-12-10:
 * ticker_institutional_ownership held zero rows for six hours after a refresh was killed mid-way,
 * and three cache layers went on serving the outage after the table refilled. A rule that reads
 * "no rows means it does not exist" would have converted that into a sitewide deindexing.
 *
 * So a 404 is served ONLY on a positive finding of absence. A probe that cannot answer keeps the
 * previous behaviour precisely: a 200 that claims nothing.
 */
export const SYMBOL_KNOWN = 'known';
export const SYMBOL_ABSENT = 'absent';
export const SYMBOL_UNRESOLVED = 'unresolved';

export async function symbolExistence(symbol) {
  if (!symbol) return SYMBOL_ABSENT;
  try {
    return (await probe(symbol)) ? SYMBOL_KNOWN : SYMBOL_ABSENT;
  } catch (err) {
    console.error('[ticker-resolve] probe failed', err?.message || err);
    return SYMBOL_UNRESOLVED;
  }
}

/**
 * True only if the server-rendered page for `symbol` would contain something.
 *
 * A database failure still returns false, i.e. "unresolved", and every existing caller still reads
 * it that way. A caller that must tell "we looked and there is nothing" apart from "we could not
 * look" asks symbolExistence() instead — see the ticker route, which 404s on only one of them.
 */
export async function isKnownSymbol(symbol) {
  return (await symbolExistence(symbol)) === SYMBOL_KNOWN;
}

const SITEMAP_SYMBOL = /^[A-Z][A-Z0-9.-]{0,9}$/;

/**
 * THE DATE THE PAGE'S SUBSTANTIVE CONTENT LAST CHANGED, per symbol — or nothing.
 *
 * ⚠️ A REAL TIMESTAMP OR NONE AT ALL. The sitemap has always omitted lastmod, for the recorded reason
 * that `new Date()` at build time is a fabrication Google discounts. What it also recorded is that the
 * date becomes genuine once the page server-renders its content — which it now does. These are the
 * four events the SSR payload actually prints: the newest Form 4 filing, 8-K, congressional
 * disclosure and news item. When one of them lands, the rendered page changes; that is what a lastmod
 * is supposed to mean.
 *
 * ⚠️ DELIBERATELY NOT THE LAST CLOSE. A candle arrives for ~13,500 symbols every trading day, so
 * using it would stamp two thirds of the file with yesterday's date and ask Google to recrawl 13,500
 * URLs daily to observe one number. Understating change costs a later re-crawl; overstating it on
 * that scale trains the crawler to ignore the field.
 *
 * A symbol with none of the four gets no lastmod rather than a guess. Four aggregates, in parallel,
 * behind the sitemap's 24-hour revalidate — measured at 4.4s, dominated by the insider one.
 */
export async function tickerLastModified({ strict = false } = {}) {
  const sources = [
    sql`SELECT ticker, max(filing_date)::text AS d FROM insider_trades
         WHERE is_amendment IS NOT TRUE GROUP BY 1`,
    sql`SELECT ticker, max(filed_at)::date::text AS d FROM eightk_filings GROUP BY 1`,
    sql`SELECT ticker, max(disclosure_date)::text AS d FROM congress_trades
         WHERE ticker IS NOT NULL GROUP BY 1`,
    sql`SELECT unnest(tickers) AS ticker, max(published_at)::date::text AS d FROM primary_events
         WHERE cluster_id IS NULL AND display_ready GROUP BY 1`,
  ];
  const out = new Map();
  try {
    const results = await Promise.all(sources.map((q) => db.execute(q)));
    const today = new Date().toISOString().slice(0, 10);
    for (const res of results) {
      for (const r of (res?.rows ?? res ?? [])) {
        const t = String(r.ticker ?? '');
        const d = String(r.d ?? '');
        if (!SITEMAP_SYMBOL.test(t) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
        // A stored date in the future would advertise a modification that has not happened.
        if (d > today) continue;
        const canonical = canonicalSymbol(t);
        const prev = out.get(canonical);
        if (!prev || d > prev) out.set(canonical, d);
      }
    }
  } catch (err) {
    // No lastmod is a complete, valid sitemap. A failure here must not cost the file.
    console.error('[ticker-resolve] tickerLastModified failed', err?.message || err);
    if (strict) throw err;
    return new Map();
  }
  return out;
}

/**
 * EVERY SYMBOL THAT WOULD BE SERVED index:true — the sitemap's set, by construction.
 *
 * ⚠️ IT IS THE SAME SIX SOURCES isKnownSymbol PROBES, asked once in bulk instead of once per symbol.
 * The sitemap and the robots directive must not be able to disagree about which ticker URLs are
 * indexable: advertising a URL we then serve noindex wastes a crawl and teaches Google to trust the
 * file less, and omitting one we DO index is the gap this exists to close. Deriving both from one
 * definition is what makes that a property rather than a promise.
 *
 * Bounded and shaped: the symbol filter is the canonical form the route redirects to, so nothing
 * lowercase, suffixed or malformed can enter the file — those URLs are 308s or 404s, never content.
 */
/**
 * THE SYMBOLS WORTH ADVERTISING — a name, AND at least one of the five research datasets.
 *
 * ⚠️ WHY knownSymbols() IS THE WRONG SET FOR A SITEMAP, measured. It unions six sources, two of
 * which — ticker_daily_candles and screener_stocks — carry a row for almost everything we touch. So
 * a symbol whose entire record is "it has a name and it had a close yesterday" was advertised as a
 * URL worth crawling. Across 300 symbols spread evenly through the live file, 25.7% held ZERO of the
 * five datasets that make a research page: roughly 5,085 of 19,791 advertised URLs whose crawlable
 * content was a company name and an exchange.
 *
 * ⚠️ THE FIVE SOURCES HERE ARE THE FIVE IN INDEX_DATASETS, in the same order, and the correspondence
 * is the point. isIndexableTicker() answers this question per symbol from an already-built bundle;
 * this answers it for twenty thousand in one pass. They are two implementations of one rule — the
 * same arrangement isKnownSymbol and knownSymbols already have — and
 * scripts/verify-ticker-indexability.mjs proves they agree on a live sample rather than assuming it.
 *
 * ⚠️ ticker_daily_candles IS ABSENT ON PURPOSE. A close exists for 14,422 symbols; counting it would
 * reinstate exactly the set this function exists to exclude.
 */
export async function readIndexableInventory({equityRows} = {}) {
  // Named, first — the gate every candidate must pass.
  const named = sql`SELECT ticker FROM security_identity WHERE name IS NOT NULL AND name <> ''`;
  // Then the five research datasets, each asked separately for the same planner reason knownSymbols
  // documents: one UNION with a shape filter on top took 59 seconds.
  const research = [
    sql`SELECT DISTINCT ticker FROM insider_trades`,
    sql`SELECT DISTINCT ticker FROM congress_trades WHERE ticker IS NOT NULL`,
    // ⚠️ filer_count >= 20, NOT > 0, AND THE FLOOR IS THE WHOLE POINT. verify-ticker-ssr forbade
    // probing this rollup at all, because fund_holdings.ticker is filer-supplied and carries
    // mutual-fund classes, foreign ordinaries, warrants, rights, units and currency pairs —
    // /ticker/ABIOEUR and /ticker/BYNDEUR were once indexable and named nothing. Measured now:
    // 7,359 NAMED symbols have a rollup row and none of the four first-party datasets, and they are
    // TRTN-PA, AHL-PD, KCA-UN, CAJPY, IFJPY — preferred shares, SPAC units and ADRs, several with a
    // single filer.
    //
    // Twenty independent filers reporting the same symbol is twenty independent parties agreeing it
    // is real and tradeable, which is evidence; one filer's line item is a string. Together with the
    // name join below — the gate ABIOEUR failed — that is what makes this safe to probe at all.
    sql`SELECT DISTINCT ticker FROM ticker_institutional_ownership
         WHERE filer_count >= ${MIN_CORROBORATING_FILERS}`,
    sql`SELECT DISTINCT ticker FROM eightk_filings`,
    sql`SELECT DISTINCT unnest(tickers) AS ticker FROM primary_events
         WHERE cluster_id IS NULL AND display_ready`,
  ];
  const [namedRes,profiles,...researchRes] = await Promise.all([
    db.execute(named), equityRows??readEquityDirectoryRows(), ...research.map(q=>db.execute(q)),
  ]);
  const rows = result => result?.rows ?? result ?? [];
  return indexabilityInventory(rows(namedRes), researchRes.flatMap(rows), profiles);
}

/** Full canonical evidence inventory plus affirmatively named and classified stock/ADR profiles.
 * Price-only, anonymous/non-equity instruments and malformed names remain excluded. */
export async function indexableSymbols({ limit = 50000, fallbackToKnown = true, equityRows } = {}) {
  try {
    const inventory=await readIndexableInventory({equityRows});
    return inventory.symbols.slice(0,limit);
  } catch (err) {
    // ⚠️ FALLS BACK TO THE WIDER SET RATHER THAN TO NOTHING. A sitemap missing its ticker pages
    // entirely is a worse outcome than one that is briefly too generous, and the next revalidation
    // gets another go.
    console.error('[ticker-resolve] indexableSymbols failed', err?.message || err);
    if (!fallbackToKnown) throw err;
    return knownSymbols({ limit });
  }
}

export async function knownSymbols({ limit = 50000 } = {}) {
  // ⚠️ ONE QUERY PER SOURCE, IN PARALLEL — NOT ONE UNION. As a single statement with the shape filter
  // and ORDER BY on top, the planner took 59 SECONDS; the same DISTINCTs asked separately cost
  // 0.06–3.5s each and run concurrently. A sitemap that takes a minute to build is a sitemap that
  // times out on the crawl it exists for.
  const sources = [
    sql`SELECT ticker FROM security_identity WHERE name IS NOT NULL AND name <> ''`,
    sql`SELECT ticker FROM screener_stocks WHERE ${SCREENER_RENDERS}`,
    sql`SELECT DISTINCT ticker FROM insider_trades`,
    sql`SELECT DISTINCT ticker FROM eightk_filings`,
    sql`SELECT DISTINCT ticker FROM congress_trades WHERE ticker IS NOT NULL`,
    sql`SELECT DISTINCT ticker FROM ticker_daily_candles`,
  ];
  try {
    const results = await Promise.all(sources.map((q) => db.execute(q)));
    const seen = new Set();
    for (const res of results) {
      for (const r of (res?.rows ?? res ?? [])) {
        const t = String(r.ticker ?? '');
        // The canonical form the route redirects TO. Anything lowercase, suffixed or malformed is a
        // 308 or a 404, never content, so it must not enter the file.
        if (SITEMAP_SYMBOL.test(t)) seen.add(t);
      }
    }
    return [...seen].sort().slice(0, limit);
  } catch (err) {
    // A sitemap that cannot be built is served without tickers rather than not served at all — the
    // static routes still matter, and the next revalidation gets another go.
    console.error('[ticker-resolve] knownSymbols failed', err?.message || err);
    return [];
  }
}
