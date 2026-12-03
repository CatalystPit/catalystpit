import { notFound } from 'next/navigation';
import { canonical, SITE_NAME, OG_IMAGE } from '../../../lib/seo';
import { getFundProfile, isFundSlug } from '../../../lib/profile-seo.server.mjs';
import { dayLong, money, count } from '../../../lib/profile-seo.mjs';
import FundProfile from './FundProfile';

// ── ⚠️ THIS ROUTE SERVED private, no-store AND 63 CRAWLABLE WORDS ───────────
//
// Measured on production at d096a221, as Googlebot:
//
//   /institutions/berkshire-hathaway   200  Cache-Control: private, no-cache, no-store
//                                           x-vercel-cache: MISS   words: 63   h2: 0   <time>: 0
//
// Sixty-three words is the nav, the footer and a loading skeleton. Every fact — the filing, the
// quarter, the holdings, the activity — arrived in FundProfile's mount effect, so a crawler read a
// page whose title promises 13F holdings and found none of them. And the response told every
// intermediary not to store it, so each crawl was an origin render. That is the same pair of
// defects /ticker/[symbol] carried before dd09c1d7, on a URL our own ticker and institutions pages
// link INTO — this batch added 55 such links, which is why it had to be fixed now rather than later.
//
// `revalidate` is what makes it cacheable and the reason it is safe here is that nothing the server
// renders is per-viewer: getFundProfile reads one manager's filings under the FREE end-of-day
// boundary and returns the same object to everyone, which is exactly what an anonymous caller of
// /api/institutions?slug= already receives. Prices, the holding map, the import button and the
// signed-in view stay the client component's work.
//
// ⚠️ ONE HOUR, ON A SIX-HOUR BUNDLE. The HTML cannot change faster than the object it is built
// from, and that object holds for six hours. An hour is a deliberately conservative fraction.
export const revalidate = 3600;

// ⚠️ AN EMPTY LIST, AND DELETING IT PUTS THE ROUTE BACK ON private, no-store. `revalidate` alone
// does nothing: a dynamic segment only joins the incremental cache once generateStaticParams
// EXISTS — it is what declares that params not produced at build time should be generated on demand
// and then kept. Measured on /ticker/[symbol] at dd09c1d7, where setting revalidate without this
// left the route printing `ƒ (Dynamic)` and still answering no-store.
//
// ⚠️ AND IT RETURNS NOTHING ON PURPOSE. The brief is explicit about not prerendering ten thousand
// manager pages, and there would be nothing to gain: every profile is cached on its first request
// anyway, and prerendering the registry would put 9,887 database reads and renders into every
// deploy. The sitemap advertises the curated managers; the cache fills from real traffic.
export async function generateStaticParams() { return []; }

const NOT_FOUND_META = {
  title: 'Manager not found',
  description: 'That institutional manager could not be found on CatalystPit.',
  robots: { index: false, follow: true },
};

export async function generateMetadata({ params }) {
  const { slug } = await params;
  if (!isFundSlug(slug)) return NOT_FOUND_META;

  const url = canonical(`/institutions/${slug}`);
  // A SELF-CANONICAL. The root layout sets alternates.canonical:'/' and metadata is inherited, so
  // without this every manager profile told Google it was the homepage.
  const base = { alternates: { canonical: url } };

  // ⚠️ THE SAME VIEW THE PAGE RENDERS FROM, so the title, the description and the visible heading
  // are three views of ONE object and cannot name different managers. Cached per slug, so asking
  // twice is one database read.
  const v = await getFundProfile(slug);

  // Family roll-ups ("family--blackrock") have no institutions row, and so does any stale link.
  // A generic title rather than a name invented from the URL.
  if (!v) {
    return {
      ...base,
      title: '13F Holdings & Institutional Activity',
      description: 'Quarterly 13F holdings and quarter-over-quarter position changes, filed with the SEC.',
      robots: { index: false, follow: true },
    };
  }

  /**
   * ⚠️ RESOLVING IS NOT THE SAME AS BEING WORTH INDEXING. The registry holds 10,014 managers and a
   * row with a name but no filing behind it is exactly the thin page this work is not allowed to
   * publish. `verified` means a named filer with a dated 13F whose reported total we hold. A page
   * that fails it keeps working, keeps its self-canonical and keeps passing crawl equity through
   * its links — we simply stop advertising it as research. The sitemap derives from the same rule.
   */
  const q = v.latest?.quarterEnd ? dayLong(v.latest.quarterEnd) : null;
  const title = `${v.label} · 13F Holdings & Portfolio`;
  const description = v.verified
    ? `${v.label} reported ${count(v.latest.positions) || 'its'} positions worth`
      + ` ${money(v.latest.reportedValue)} on Form 13F-HR for the quarter ended ${q}`
      + `${v.latest.disclosed ? `, disclosed ${dayLong(v.latest.disclosed)}` : ''}.`
      + ' Largest positions, quarter-over-quarter changes and the primary SEC filing.'
    : `${v.label} portfolio holdings from SEC Form 13F-HR filings, with position sizes, values and`
      + ' quarter-over-quarter buys, sells and exits.';

  return {
    ...base,
    title,
    description,
    ...(v.verified ? {} : { robots: { index: false, follow: true } }),
    openGraph: { title: `${title} · ${SITE_NAME}`, description, url, siteName: SITE_NAME, type: 'website', images: [OG_IMAGE] },
    twitter: { card: 'summary_large_image', title: `${title} · ${SITE_NAME}`, description, images: [OG_IMAGE.url] },
  };
}

export default async function Page({ params }) {
  const { slug } = await params;

  // ⚠️ A REAL 404 FOR A STRING THAT CANNOT BE ONE OF OUR SLUGS. Previously every arbitrary path
  // under /institutions/ answered 200 with a fully-formed page that rendered "Fund not found" after
  // hydration — a soft 404, which is the shape Google treats as a site-quality problem.
  if (!isFundSlug(slug)) notFound();

  const v = await getFundProfile(slug);

  // ⚠️ AND NOT A 404 MERELY BECAUSE WE HOLD NO FILING. Family roll-ups are rendered by the client
  // component from a different endpoint, and a manager awaiting ingestion is a real manager. Those
  // pages keep working and are served noindex by generateMetadata above, which is the honest
  // combination: usable for a reader, not advertised as research.
  const ld = v?.verified ? {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: v.secName || v.label,
    alternateName: v.secName ? v.label : undefined,
    url: canonical(`/institutions/${slug}`),
    identifier: v.cik ? { '@type': 'PropertyValue', propertyID: 'SEC CIK', value: v.cik } : undefined,
    sameAs: v.edgarUrl || undefined,
  } : null;

  return (
    <>
      {ld ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} /> : null}
      <FundProfile slug={slug} ssr={v} />
    </>
  );
}
