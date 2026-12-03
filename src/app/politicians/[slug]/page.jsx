import { notFound } from 'next/navigation';
import { canonical, SITE_NAME, OG_IMAGE } from '../../../lib/seo';
import { getMemberProfile, isMemberSlug } from '../../../lib/profile-seo.server.mjs';
import { dayLong, count, withoutHonorific } from '../../../lib/profile-seo.mjs';
import PoliticianDetail from './PoliticianDetail';

// ── ⚠️ THIS ROUTE SERVED private, no-store, 64 WORDS AND NO HEADING AT ALL ──
//
// Measured on production at d096a221, as Googlebot:
//
//   /politicians/C001055   200  Cache-Control: private, no-cache, no-store
//                               x-vercel-cache: MISS   words: 64   h1: 0   h2: 0   <time>: 0
//
// Zero h1. The member's name was inside PoliticianDetail's loaded branch, so a crawler received a
// document with no heading, no date and no transaction on a URL whose title promises congressional
// stock trades. Both mount effects ran after the HTML was already sent.
//
// `revalidate` is safe here because nothing the server renders is per-viewer: getMemberProfile
// reads one member's disclosures under the FREE end-of-day boundary and returns the same object to
// everyone — which is exactly what an anonymous caller of /api/congress-trades already receives,
// ten rows and whole-set aggregates. Return-since-trade prices, the filters and the paged table
// stay the client component's work.
//
// ⚠️ ONE HOUR, MATCHING THE BUNDLE. Congressional disclosures are ingested continuously but the
// public view is pinned to the last completed session's close, which only moves once a day.
export const revalidate = 3600;

// ⚠️ AN EMPTY LIST, AND DELETING IT PUTS THE ROUTE BACK ON private, no-store. `revalidate` alone
// does nothing: a dynamic segment joins the incremental cache only once generateStaticParams
// EXISTS. Measured on /ticker/[symbol] at dd09c1d7. It returns nothing because 209 members are
// cached on first request anyway, and the sitemap is what advertises them.
export async function generateStaticParams() { return []; }

export async function generateMetadata({ params }) {
  const { slug } = await params;

  // ⚠️ NO NAME INVENTED FROM THE URL. A confident "John Smith" title on a page that renders
  // "not found" is worse than a generic one.
  if (!isMemberSlug(slug)) {
    return {
      title: 'Congressional Trade History',
      description: 'Stock trades disclosed under the Stock Act, with transaction and disclosure dates.',
      robots: { index: false, follow: true },
    };
  }

  const url = canonical(`/politicians/${slug}`);
  const base = { alternates: { canonical: url } };
  const v = await getMemberProfile(slug);

  if (!v) {
    return {
      ...base,
      title: 'Congressional Trade History',
      description: 'Stock trades disclosed under the Stock Act, with transaction and disclosure dates.',
      robots: { index: false, follow: true },
    };
  }

  const who = v.title ? `${v.title} ${withoutHonorific(v.name)}` : v.name;
  const where = [v.party, v.state].filter(Boolean).join('-');
  const title = `${who} · Stock Trades & Disclosures`;

  /**
   * ⚠️ `verified` IS THE INDEXING GATE AND IT IS A THRESHOLD, NOT A LOOKUP. A member row with a
   * name and one undated transaction is not research. MIN_MEMBER_TRADES decides, and the sitemap
   * derives its member list from the same constant so the file and the route cannot disagree.
   */
  const description = v.verified
    ? `${count(v.trades)} stock transactions disclosed by ${who}${where ? ` (${where})` : ''} under the`
      + ` Stock Act${v.lastDisclosed ? `, most recently filed ${dayLong(v.lastDisclosed)}` : ''}.`
      + ' Transaction dates, disclosure dates, reported amount bands and the official filings.'
    : `Stock transactions disclosed by ${who} under the Stock Act, with transaction and disclosure dates.`;

  return {
    ...base,
    title,
    description,
    ...(v.verified ? {} : { robots: { index: false, follow: true } }),
    openGraph: { title: `${title} · ${SITE_NAME}`, description, url, siteName: SITE_NAME, type: 'profile', images: [OG_IMAGE] },
    twitter: { card: 'summary_large_image', title: `${title} · ${SITE_NAME}`, description, images: [OG_IMAGE.url] },
  };
}

export default async function Page({ params }) {
  const { slug } = await params;

  // ⚠️ A REAL 404 FOR A STRING THAT IS NOT A BIOGUIDE ID. Every arbitrary path under /politicians/
  // previously answered 200 with a page that said "not found" after hydration — a soft 404.
  if (!isMemberSlug(slug)) notFound();

  const v = await getMemberProfile(slug);

  // A well-formed id we hold no disclosure for is a 404: unlike a ticker, there is no sense in
  // which the URL describes something we can show. A member below the research threshold is NOT —
  // that page keeps working and is served noindex above.
  if (!v) notFound();

  // ⚠️ NO Person STRUCTURED DATA, AND THAT IS A DECISION RATHER THAN AN OMISSION. A Person entity
  // would need us to assert an identity for a named living individual — job title, affiliation,
  // image — from a trade-disclosure table that holds a name, a party and a state. The dataset is
  // what we can describe, so that is what is described: a dated collection of public filings with
  // its own temporal coverage, and nothing claimed about the person.
  const ld = v.verified ? {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: `${v.title ? `${v.title} ` : ''}${withoutHonorific(v.name)} — disclosed stock transactions`,
    description: `${count(v.trades)} stock transactions disclosed under the Stock Act`
      + `${v.tickers ? ` across ${count(v.tickers)} securities` : ''}, with transaction dates,`
      + ' disclosure dates and reported amount bands.',
    url: canonical(`/politicians/${slug}`),
    temporalCoverage: v.firstTransacted && v.lastTransacted ? `${v.firstTransacted}/${v.lastTransacted}` : undefined,
    isAccessibleForFree: true,
    creator: { '@type': 'Organization', name: SITE_NAME, url: canonical('/') },
    // The record itself is the chamber's, not ours.
    citation: v.chamberBody === 'the U.S. Senate'
      ? 'https://efdsearch.senate.gov/search/'
      : 'https://disclosures-clerk.house.gov/PublicDisclosure',
  } : null;

  return (
    <>
      {ld ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} /> : null}
      <PoliticianDetail slug={slug} ssr={v} />
    </>
  );
}
