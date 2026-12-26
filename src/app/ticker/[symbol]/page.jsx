import { notFound, permanentRedirect } from 'next/navigation';
import { canonical, SITE_NAME, OG_IMAGE } from '../../../lib/seo';
import { normalizeSymbol, tickerPath } from '../../../lib/ticker-symbol.mjs';
import { canonicalSymbol } from '../../../lib/ticker-alias.mjs';
import { symbolExistence, SYMBOL_KNOWN, SYMBOL_ABSENT } from '../../../lib/ticker-resolve.server.mjs';
import { getTickerSeoBundle } from '../../../lib/ticker-seo.server.mjs';
import { getPublicInsiderGate } from '../../../lib/ticker-insiders.server.mjs';
import { INSIDER_PAGE_ENOUGH } from '../../../lib/ticker-insiders.mjs';
import { tickerTitleMeta, tickerDescription, tickerStructuredData } from '../../../lib/ticker-seo-meta.mjs';
import { isIndexableTicker } from '../../../lib/ticker-seo-view.mjs';
import TickerPage from './TickerPage';
import StockAnswers from './StockAnswers';
import { stockAnswers } from '../../../lib/seo/stock-answers.mjs';
import { researchSummary } from '../../../lib/seo/sitewide-growth.mjs';
import { stockFeedPath } from '../../../lib/seo/acquisition-nine.mjs';
import { tickerEventLinks } from '../../../lib/seo/catalyst-evidence.mjs';
import { tickerEditorialLinks } from '../../../lib/seo/editorial-links.mjs';

// ── ⚠️ THIS ROUTE SERVED private, no-store ON EVERY ONE OF ~19,750 URLs ─────
//
// Measured on production at 41668bf7, as Googlebot:
//
//   /insiders      200  Cache-Control: public, max-age=0, must-revalidate   x-vercel-cache: HIT
//   /ticker/AAPL   200  Cache-Control: private, no-cache, no-store, ...     x-vercel-cache: MISS
//   /ticker/AAPL   200  (immediate repeat)                                  x-vercel-cache: MISS
//
// Every crawl of every ticker page reached the origin and rendered from scratch, and the response
// told every intermediary not to store it. A 60-URL spread across our own sitemap measured
// p50 673ms / p90 1,356ms / max 2,387ms against 210ms for the prerendered homepage. With ~19,750
// ticker URLs advertised in sitemap.xml, that is the whole crawl budget spent on origin renders.
//
// ⚠️ A headers() ENTRY IN next.config DOES NOT FIX IT — tried and measured on 2026-11-24. For a
// route Next renders dynamically, the framework's own Cache-Control is applied after config headers
// and wins. The cause is not a missing header; it is that the route was DYNAMIC.
//
// `revalidate` is what makes it cacheable, and the reason it is safe here is that NOTHING on this
// page is per-viewer. The server renders identity only — company name, exchange, sector, the
// JSON-LD — all of it from getTickerSeoBundle, which is itself already an unstable_cache with a
// six-hour window, and all of it identical for every visitor. Prices, entitlements, the watchlist
// star, alerts and the chart are the client component's work and stay the client component's work.
// This is the same argument that made the homepage shareable: see src/app/page.jsx.
//
// ⚠️ SIX HOURS, MATCHING THE BUNDLE IT IS BUILT FROM — the number is not arbitrary and it is no
// longer a "conservative fraction". The server HTML here cannot change faster than
// getTickerSeoBundle, which is an unstable_cache with a SIX-HOUR window. At one hour, five
// regenerations in every six re-rendered byte-identical HTML from the same cached bundle.
//
// Measured 2026-12-19 over 24h on this route: 16,170 MISS / 8,666 STALE / 11,305 HIT, and ISR
// write units are billed by BYTES, not by entry — 898,163,385 bytes over 138,573 units is ~6.5KB
// per unit, ~35KB per render. The STALE third of that was work with no output.
//
// ⚠️ WHY THIS COSTS NO FRESHNESS THAT A READER CAN SEE. Nothing on this page is per-viewer and
// nothing on it is live: prices, entitlements, the watchlist star, alerts and the chart are the
// client component's work (/api/ticker, /api/financials, /api/me/plan), so a longer server window
// cannot stale a price or a subscriber tier. What is cached is identity — company name, exchange,
// sector, the JSON-LD — which upstream lags by weeks anyway when it changes at all: EDGAR's
// conformed name trails a merger for weeks. Worst-case staleness relative to the bundle moves from
// ~1h to ~6h on data whose own source is already six hours old.
//
// ⚠️ THE CASING REDIRECT STAYS IN THIS FILE AND STAYS DYNAMIC, WHICH IS THE POINT. Page() awaits
// searchParams only on the `raw !== sym` branch, so a request for the canonical uppercase URL never
// touches a dynamic API and can be cached, while a lowercase request bails to a dynamic render and
// is answered per-request. That matters for correctness, not just speed: the ISR cache is keyed by
// PATH, so a cached 308 would have to send /ticker/aapl?tab=news and /ticker/aapl?tab=insiders to
// the same place. verify-ticker-cache.mjs measures both, because the reasoning is only as good as
// the measurement.
export const revalidate = 21600;

// ⚠️ AN EMPTY LIST, AND DELETING IT PUTS THE ROUTE BACK ON private, no-store.
//
// `revalidate` alone did nothing. Measured: with revalidate set and searchParams already removed,
// .next/prerender-manifest.json listed NO dynamicRoutes at all, the build printed the route as
// `ƒ (Dynamic)`, and `next start` answered `private, no-cache, no-store` on a second identical
// request. A dynamic segment only joins the incremental cache once generateStaticParams EXISTS —
// it is what declares that params not produced at build time should be generated on demand and
// then kept (dynamicParams defaults to true). With it, the same build prints `●`, the manifest
// carries /ticker/[symbol], and the second request answers
// `s-maxage=3600, stale-while-revalidate=...` with `x-nextjs-cache: HIT`.
//
// ⚠️ AND IT RETURNS NOTHING ON PURPOSE. Returning the symbol list would prerender ~19,750 pages
// at build time: six DISTINCTs over the largest tables we have, then a render each, on every
// deploy — knownSymbols() alone was measured at 4.4s and the sitemap caches it for a day for that
// reason. Nothing is gained by it either, because every one of those pages is cached on its first
// request anyway. Build cost stays flat at 141 pages; the cache fills from real traffic.
export async function generateStaticParams() { return []; }

// URL AND INDEXING GATE for /ticker/[symbol]. Everything the user sees is still TickerPage, which is
// untouched — this wrapper decides only what URL the content lives at and what we tell a crawler
// about it.
//
// Three outcomes, in order:
//   malformed segment        → notFound(), a real HTTP 404 on the branded page
//   valid but not uppercase  → 308 to the uppercase URL, tab preserved
//   canonical uppercase      → render, with an explicit self-canonical and a robots directive that
//                              depends on whether we can actually demonstrate the security exists
//
// It deliberately does NOT 404 a symbol merely because we hold no data for it. screener_stocks
// covers 15,968 symbols and only 5,701 carry a company name; keying a hard 404 to it would kill real
// tickers. Unresolved symbols keep every bit of their existing behaviour and are simply not
// advertised to search engines as verified securities.

const SYMBOL_NOT_FOUND = {
  title: 'Symbol not found',
  description: 'That symbol could not be found on CatalystPit.',
  robots: { index: false, follow: true },
};

export async function generateMetadata({ params }) {
  const { symbol } = await params;
  const raw = String(symbol ?? '');
  const sym = normalizeSymbol(raw);

  // Nothing readable as a symbol. Previously this branch produced a confident, fully-formed
  // "<junk> · Stock Price, News, Insider & Congress Trades" title for any string at all, which is
  // how an arbitrary URL came to look like a security to a crawler.
  if (!sym) return SYMBOL_NOT_FOUND;

  // About to be answered with a 308, so the document is never indexed and the verification probe
  // would be pure waste. Left noindex so nothing can settle on the non-canonical casing — or, now,
  // on an alias spelling of a security the exchanges list under another.
  if (raw !== canonicalSymbol(sym)) return { title: sym, robots: { index: false, follow: true } };

  const url = canonical(`/ticker/${sym}`);
  const existence = await symbolExistence(sym);

  // ⚠️ A 200 FOR A SYMBOL WE HOLD NOTHING ON IS A SOFT 404, AND GOOGLE SAID SO. Measured on
  // production as Googlebot before this change, /ticker/AHT-D answered 200 with 718 characters of
  // body text, every one of which was chrome: the nav, the footer, and the symbol echoed back in
  // "Find more names like AHT-D". No company, no exchange, no figure — a page about nothing,
  // served as though it existed.
  //
  // ⚠️ AND THEY ARE LINKED, which is how a crawler ever reaches one. 358 symbols tagged on news
  // stories resolve to a /ticker/ URL that fails this very probe — AHT-D, ACHR.W, BEI.UN, AGF.B,
  // BIOCON: preferred shares, warrants, Canadian units and foreign ordinaries. /news alone carries
  // 45 crawlable ticker links and they rotate with the stories, so the set is walked over time.
  // primary_events is deliberately NOT one of the six sources probed below — a story naming a
  // string is not evidence we hold a page about it — which is exactly why these two sets differ.
  //
  // noindex was never the answer to this. A crawler must fetch the page to read the directive, and
  // what it fetches is a 200 that asserts the URL is real. 404 is the honest status and the one
  // Google documents as the fix.
  if (existence === SYMBOL_ABSENT) return SYMBOL_NOT_FOUND;
  const known = existence === SYMBOL_KNOWN;

  // A SELF-CANONICAL, which this route has never had. The root layout sets alternates.canonical:'/',
  // and metadata is inherited — so until now every ticker page told Google it was the homepage.
  // Setting it here also collapses ?tab=, ?ref= and any other query string onto the one bare URL.
  //
  // The title loses its own "· CatalystPit" suffix: the root layout's title template already
  // appends the brand, so the live tag read "... · CatalystPit · CatalystPit".
  const base = { alternates: { canonical: url } };

  if (!known) {
    // ⚠️ REACHED ONLY WHEN THE PROBE COULD NOT RUN — absence returned above. The database is down
    // or slow, so we know nothing either way, and the one thing we must not do is claim the
    // security does not exist. Say nothing about it, keep it out of the index, leave the page
    // usable and its links crawlable, and let a re-crawl settle it once the read works again.
    return {
      ...base,
      title: sym,
      description: `Symbol lookup for ${sym} on ${SITE_NAME}.`,
      robots: { index: false, follow: true },
      openGraph: { title: `${sym} · ${SITE_NAME}`, description: `Symbol lookup for ${sym}.`, url, siteName: SITE_NAME, type: 'website', images: [OG_IMAGE] },
    };
  }

  // Verified: we hold first-party data for this symbol.
  //
  // ⚠️ THE SAME BUNDLE THE PAGE RENDERS FROM. getTickerSeoBundle is cached per symbol, so asking for
  // it here and again in Page() below is one database read, not two — and, more to the point, the
  // title, the description and the visible heading are three views of ONE object. They cannot name
  // different companies, which is a property rather than a thing to keep in sync.
  //
  // Vendor-free by construction: the bundle contains no fetch at all, so a crawl of thousands of
  // ticker URLs cannot become a metered bill or a provider outage.
  const bundle = await getTickerSeoBundle(sym);
  const view = bundle?.public || null;

  /**
   * ⚠️ VERIFIED IS NOT THE SAME AS WORTH INDEXING, AND UNTIL NOW IT WAS TREATED AS THE SAME.
   *
   * isKnownSymbol() answers "can we demonstrate this security exists", which it does from six
   * sources including ticker_daily_candles — so every symbol with a name and a close was served
   * index:true. Measured over 300 symbols spread through the live sitemap, 25.7% held none of the
   * five research datasets at all: roughly 5,085 URLs whose crawlable content was a company name
   * and an exchange. A large body of near-empty pages is a site-wide quality signal, not a neutral
   * one, and the brief's instruction is explicit about not indexing thin ticker pages.
   *
   * The rule and the evidence behind it live in isIndexableTicker(); the sitemap derives its ticker
   * list from the same five datasets, so the file and this directive cannot disagree.
   *
   * ⚠️ follow STAYS TRUE, AND noindex IS NOT A 404. The page keeps working, keeps its self-canonical
   * and keeps passing crawl equity through its links — a reader who searches a thin symbol still
   * finds a working page. We simply stop advertising it as research.
   */
  const indexable = isIndexableTicker(bundle?.eligibility);

  // Falls back to the symbol-only wording when we cannot name the security — a page that says less
  // is better than one that says something it cannot support.
  //
  // ⚠️ `absolute` IS NOT COSMETIC HERE. tickerTitleMeta spends the 14 characters of " · CatalystPit"
  // on a category clause for the 4,665 pages whose name left no room for one; if that title then
  // goes through the root layout's `%s · CatalystPit` template it is 14 characters over the budget
  // it was just built to fit, and Google truncates away the clause the whole change exists to add.
  // The brand still reaches openGraph and twitter below, which is where a brand impression happens.
  const titleMeta = tickerTitleMeta(view);
  const title = titleMeta?.text || `${sym} Security Research`;
  const description = tickerDescription(view)
    || `Free research for ${sym}. Explore the available security information and original SEC source links where reported.`;
  return {
    ...base,
    alternates: { ...base.alternates, types: { 'application/rss+xml': [{url:canonical(stockFeedPath(sym)),title:sym+' SEC disclosure updates'}] } },
    title: titleMeta?.absolute ? { absolute: title } : title,
    description,
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
    openGraph: { title: `${title} · ${SITE_NAME}`, description, url, siteName: SITE_NAME, type: 'website', images: [OG_IMAGE] },
    twitter: { card: 'summary_large_image', title: `${title} · ${SITE_NAME}`, description, images: [OG_IMAGE.url] },
  };
}

export default async function Page({ params }) {
  const { symbol } = await params;
  const raw = String(symbol ?? '');
  const sym = normalizeSymbol(raw);

  if (!sym) notFound();

  // ⚠️ A BACKSTOP, NOT THE PATH THIS NORMALLY TAKES. The casing redirect — and the tab-preserving
  // half of it — now answers in middleware, because reading `searchParams` here is the one thing
  // that made all ~19,750 ticker URLs uncacheable. See lib/ticker-url-redirect.mjs and the
  // `revalidate` note above.
  //
  // ⚠️ IT IS STILL HERE BECAUSE THE MATCHER CAN MISS. middleware's matcher excludes any path whose
  // last segment ends in a static-file extension, so a lowercase request for a symbol that happens
  // to end in one — /ticker/x.css is well-formed under our grammar — never reaches it. Without this
  // branch such a URL would RENDER at a non-canonical path, which is the duplicate-content case the
  // 308 exists to prevent. It drops the tab rather than reading searchParams to keep it: landing on
  // Overview is a far smaller cost than making every ticker page dynamic again, and no internal link
  // can produce this case — tickerPath emits uppercase.
  // ⚠️ canonicalSymbol, NOT sym — the backstop has to answer the same question middleware does, or
  // a request the matcher misses renders an alias spelling at its own URL and the duplicate comes
  // back for exactly the symbols the matcher is least likely to handle. Identity for everything not
  // in the verified alias table, so no other path changes.
  const canonicalSym = canonicalSymbol(sym);
  if (raw !== canonicalSym) permanentRedirect(tickerPath(canonicalSym));

  // ⚠️ THE SAME POSITIVE FINDING generateMetadata ACTS ON, and it has to be here too: metadata
  // cannot set a status code. One probe, not two — symbolExistence is cached per symbol for six
  // hours, so this costs no additional database read.
  //
  // ⚠️ ABSENT ONLY, NEVER UNRESOLVED. A failed read must not 404 ~21,000 ticker URLs; see the
  // three states in ticker-resolve.server.mjs for what that outage would have looked like.
  if (await symbolExistence(sym) === SYMBOL_ABSENT) notFound();

  // ⚠️ ONLY `.public` CROSSES THE BOUNDARY. The bundle's other half, `.eligibility`, describes OUR
  // coverage — which datasets we hold, how many, whether the listing venue is one we verify — and
  // anything handed to a client component is serialized into the RSC payload and crawled. It stays
  // here. verify-ticker-seo-bundle.mjs searches the serialized public view recursively for every
  // field that must never reach markup.
  const bundle = await getTickerSeoBundle(sym);
  const view = bundle?.public || null;

  // Structured data only where there is a fact to state and a type that is true — a named common
  // stock. See tickerStructuredData: no rating, no price, no offer, and nothing at all for an ETF,
  // a unit or a warrant, because Corporation would be a false claim about what the security is.
  const ld = tickerStructuredData(view, canonical(`/ticker/${sym}`));

  /**
   * ⚠️ DOES THIS SYMBOL HAVE AN INSIDER SUB-PAGE? ONE CHEAP COUNT, CACHED SIX HOURS.
   *
   * Only answer: whether to render a crawlable link to /ticker/<sym>/insiders. It must be asked
   * of the database rather than guessed from the bundle, because the bundle holds FIVE insider
   * rows and the sub-page threshold is fifteen filings from three insiders — there is no way to
   * tell from five rows whether the hundredth exists.
   *
   * ⚠️ A LINK ONLY ON A POSITIVE FINDING. The gate is tri-state and both other answers draw
   * nothing: a link rendered on an unresolved read would point at a URL that redirects straight
   * back to this page, which is a crawl loop built on purpose. Missing a link for one
   * revalidation window costs a re-crawl; building the loop costs trust in every link we emit.
   */
  const insidersPage = (await getPublicInsiderGate(sym)) === INSIDER_PAGE_ENOUGH;

  return (
    <>
      {ld ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      ) : null}
      <TickerPage symbol={sym} ssr={view} insidersPage={insidersPage} eventLinks={tickerEventLinks(view)} editorialLinks={tickerEditorialLinks(sym)} publicSummary={researchSummary(view,stockAnswers(view))} answerSection={<StockAnswers view={view} insidersPage={insidersPage} />} />
    </>
  );
}
