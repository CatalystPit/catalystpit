import { notFound, redirect, permanentRedirect } from 'next/navigation';
import { canonical, SITE_NAME, OG_IMAGE } from '../../../../lib/seo';
import { normalizeSymbol, tickerPath } from '../../../../lib/ticker-symbol.mjs';
import { canonicalSymbol } from '../../../../lib/ticker-alias.mjs';
import { symbolExistence, SYMBOL_ABSENT } from '../../../../lib/ticker-resolve.server.mjs';
import { getPublicTickerInsiderPage } from '../../../../lib/ticker-insiders.server.mjs';
import { INSIDER_PAGE_ENOUGH, INSIDER_PAGE_UNRESOLVED } from '../../../../lib/ticker-insiders.mjs';
import { insiderPageTitle, insiderPageDescription, insiderPageStructuredData } from '../../../../lib/ticker-insiders-meta.mjs';
import TickerInsidersView from './TickerInsidersView';

// ── /ticker/[symbol]/insiders — THE FIRST CRAWLABLE PER-TICKER INSIDER PAGE ─
//
// ⚠️ WHY THIS IS NOT A DUPLICATE OF THE CANONICAL TICKER PAGE. That page renders FIVE insider
// filings, a hard LIMIT 5 in BUNDLE_SQL, plus a 180-day count. CRWV has 5,038 filings, DELL 3,548
// across 27 insiders, HSY 1,024 across 29. The rest reached a reader only through a client-fetched
// tab — /api/insiders?ticker= — which no crawler executes, so for every symbol on the site the deep
// insider record was data we held and never published. The per-insider rollup this page leads with
// exists nowhere on the canonical page in any form.
//
// ⚠️ AND IT IS GATED ON HAVING SOMETHING TO SAY: 15 filings and 3 distinct insiders, which qualifies
// 3,589 of 19,679 named symbols. The other 16,090 never get this URL. A page per symbol regardless
// of record is the thin-page explosion the brief forbids, and it is also how a site earns a sitewide
// quality problem — the same argument isIndexableTicker() records for the canonical pages.
//
// ⚠️ WHAT IT MAY PUBLISH IS BOUNDED BY THE FREE CUTOFF, enforced in ticker-insiders.server.mjs,
// which takes no tier at all. Free is the end-of-day research product and Pro buys freshness; this
// is public HTML read by everyone, so showing a filing an anonymous visitor cannot see would be both
// a paywall hole and cloaking. Nothing on this page is entitled, which is what makes a shared
// cached copy correct.

// Six hours, matching the canonical ticker route, and for the same reason: the HTML cannot change
// faster than the model it is built from, which holds for six hours — so an hourly window spent
// five sixths of its regenerations rebuilding identical bytes. Measured 2026-12-19: 44,493 ISR
// write units in 24h on this route, 294,968,152 bytes, ~6.6KB per unit.
//
// ⚠️ AND IT WITHHOLDS NOTHING, because of the free cutoff recorded below: this page is already
// bounded to the end-of-day research product and shows no entitled filing to anyone. Pro buys
// freshness through the client-fetched tab, which this window does not touch. A six-hour server
// window therefore cannot delay a filing that an anonymous visitor was ever going to be shown.
//
// ⚠️ A LITERAL, NOT AN IMPORTED CONSTANT. Next statically analyses this export at build time and an
// imported identifier is accepted and then silently ignored — the defect that left ~19,750 ticker
// pages uncacheable through a deploy that looked correct.
export const revalidate = 21600;

// ⚠️ AN EMPTY LIST, AND DELETING IT PUTS THE ROUTE BACK ON private, no-store. A dynamic segment only
// joins the incremental cache once generateStaticParams EXISTS; `revalidate` alone does nothing.
// Measured and written up at length on the canonical route. It returns nothing on purpose — every
// one of these pages is cached on its first request anyway, so build cost stays flat.
export async function generateStaticParams() { return []; }

const NOT_FOUND_META = {
  title: 'Symbol not found',
  description: 'That symbol could not be found on CatalystPit.',
  robots: { index: false, follow: true },
};

export async function generateMetadata({ params }) {
  const { symbol } = await params;
  const raw = String(symbol ?? '');
  const sym = normalizeSymbol(raw);
  if (!sym) return NOT_FOUND_META;

  // About to be answered with a 308, so the document is never indexed.
  if (raw !== canonicalSymbol(sym)) return { title: sym, robots: { index: false, follow: true } };

  const res = await getPublicTickerInsiderPage(sym);
  const view = res?.public || null;

  // ⚠️ THIS BRANCH IS A REDIRECT IN Page(), SO WHAT IT SAYS BARELY MATTERS — EXCEPT THAT IT MUST
  // NOT CLAIM TO BE INDEXABLE. metadata cannot set a status code, so both the thin and the
  // unresolved cases fall here while Page() does the actual redirecting.
  if (res?.status !== INSIDER_PAGE_ENOUGH || !view) {
    return { title: sym, robots: { index: false, follow: true } };
  }

  const url = canonical(`/ticker/${sym}/insiders`);
  const title = insiderPageTitle(view);
  const description = insiderPageDescription(view);
  return {
    // A SELF-CANONICAL. The root layout sets alternates.canonical:'/' and metadata is inherited, so
    // without this the page would tell Google it is the homepage.
    alternates: { canonical: url },
    title,
    description,
    openGraph: { title: `${title} · ${SITE_NAME}`, description, url, siteName: SITE_NAME, type: 'website', images: [OG_IMAGE] },
    twitter: { card: 'summary_large_image', title: `${title} · ${SITE_NAME}`, description, images: [OG_IMAGE.url] },
  };
}

export default async function Page({ params }) {
  const { symbol } = await params;
  const raw = String(symbol ?? '');
  const sym = normalizeSymbol(raw);

  if (!sym) notFound();

  // ⚠️ THIS ROUTE OWNS ITS OWN CASING REDIRECT, because middleware explicitly does not: 
  // tickerCanonicalRedirect returns null for any path with a second segment, so /ticker/aapl/insiders
  // would otherwise RENDER at a non-canonical URL and duplicate the uppercase one.
  //
  // ⚠️ AND IT READS NO searchParams TO DO IT. There is no tab to preserve one level down, which is
  // what keeps this route cacheable — reading searchParams is the single thing that made all ~19,750
  // canonical ticker URLs dynamic and no-store.
  const canonicalSym = canonicalSymbol(sym);
  if (raw !== canonicalSym) permanentRedirect(`${tickerPath(canonicalSym)}/insiders`);

  // A symbol we hold nothing on at all is a 404 here exactly as it is on the canonical page — not a
  // redirect to a page that would itself 404. Cached per symbol for six hours, so this is free.
  //
  // ⚠️ ABSENT ONLY, NEVER UNRESOLVED: a failed read must not 404 the site. See the three states in
  // ticker-resolve.server.mjs for what that outage would have looked like.
  if (await symbolExistence(sym) === SYMBOL_ABSENT) notFound();

  const res = await getPublicTickerInsiderPage(sym);

  /**
   * ⚠️ TWO DIFFERENT REDIRECTS, AND THE DIFFERENCE IS THE WHOLE SAFETY PROPERTY.
   *
   * 'thin' is a positive finding — the read ran and this security has fewer than 15 filings or
   * fewer than 3 insiders — so the URL genuinely should not exist and a PERMANENT redirect
   * consolidates it onto the canonical ticker page, where that reader is better served anyway.
   *
   * 'unresolved' means the read could not run. A permanent redirect there would retire ~3,589
   * indexed URLs because a query timed out, which is precisely the mistake the soft-404 fix was
   * built to avoid: on 2026-12-10 ticker_institutional_ownership held zero rows for six hours and a
   * rule reading "no rows means it should not exist" would have converted that into a sitewide
   * deindexing. So an unresolved read gets a TEMPORARY redirect — the reader still lands on a
   * working page carrying the five-filing preview, and nothing permanent is claimed.
   */
  if (res?.status === INSIDER_PAGE_UNRESOLVED) redirect(tickerPath(sym));
  if (res?.status !== INSIDER_PAGE_ENOUGH || !res.public) permanentRedirect(tickerPath(sym));

  const view = res.public;
  const ld = insiderPageStructuredData(view, canonical(`/ticker/${sym}/insiders`));

  return (
    <>
      {ld ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      ) : null}
      <TickerInsidersView view={view} />
    </>
  );
}
