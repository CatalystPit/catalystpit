// TITLE, DESCRIPTION AND JSON-LD for /ticker/[symbol]/insiders.
//
// Pure functions over the published model, so verify-ticker-insiders.mjs can assert what they say
// about real symbols without rendering anything. Same split, same reason, as ticker-seo-meta.mjs.
//
// ── ⚠️ THE ONE RULE THESE EXIST TO ENFORCE ──────────────────────────────────
//
// Never claim insider BUYING for a company whose record is sales. The brief is explicit about it and
// the corpus makes it the common case rather than the edge case: measured over named symbols, HSY's
// 1,024 filings are 3 buys against 950 sells, AAPL's 120 are 0 buys against 85 sells, DE's 43 are 0
// against 27. A template reading "{Company} insider buying activity" would be false on all three,
// and false in the one line Google prints.
//
// So the wording is derived from the counts every time. A page with purchases says so; a page
// without them says "Form 4 filings" and nothing more, which is both true and still the phrase the
// query family is built on.

/** Company name when we have one, else the bare symbol. Never a guess. */
const label = (v) => (v.name ? `${v.name} (${v.symbol})` : v.symbol);

const n = (v) => Number(v || 0).toLocaleString('en-US');

/**
 * ⚠️ LEADS WITH THE PHRASE THE QUERY FAMILY USES, AND IT IS NOT KEYWORD STUFFING.
 *
 * "Insider Trading" and "Form 4" are the terms a searcher types and the terms Finviz, Fintel,
 * OpenInsider and TipRanks title their own pages with; "SEC Form 4" is the name of the document
 * itself. The counts that follow are what distinguishes this result from theirs in the SERP, and
 * they are facts read off the page it links to.
 *
 * The brand suffix is omitted: the root layout's title template appends it, and adding it here is
 * what once produced "... · CatalystPit · CatalystPit" on the canonical ticker page.
 */
export function insiderPageTitle(view) {
  if (!view) return null;
  const t = view.totals || {};
  const who = label(view);
  // Purchases are the stronger intent ("insider buys", "CEO stock purchases") and may be named ONLY
  // when the record carries them.
  //
  // ⚠️ AND IT STAYS SHORT ENOUGH TO SURVIVE THE SERP. Google truncates around 60
  // characters and the root template still appends the brand, so the company name, the ticker and
  // the words a searcher typed all have to land before the cut. An earlier draft read "3 Buys of
  // 1,024 Form 4 Filings" for HSY, which spent the headline on three transactions out of a
  // thousand and ran to 74 characters doing it.
  if (t.buys > 0) {
    return `${who} Insider Trading · ${n(t.filings)} Form 4 Filings, ${n(t.buys)} ${t.buys === 1 ? "Buy" : "Buys"}`;
  }
  return `${who} Insider Trading · ${n(t.filings)} SEC Form 4 Filings`;
}

/**
 * The snippet. States what the page can be checked against: how many filings, how many people, the
 * date of the newest, and that every row links to the filing on sec.gov.
 *
 * ⚠️ NO "ACCUMULATION", NO "SELLING PRESSURE", NO SENTIMENT OF ANY KIND. The brief forbids
 * unsupported bullish or bearish judgement and the data does not support one: a 10b5-1 plan sale and
 * a conviction purchase are both "a sale" and "a buy" to a counter.
 */
export function insiderPageDescription(view) {
  if (!view) return null;
  const t = view.totals || {};
  const who = view.name ? `${view.name} (${view.symbol})` : view.symbol;
  const parts = [];
  parts.push(`${n(t.filings)} SEC Form 4 insider filings for ${who} from ${n(t.insiders)} named insiders`);
  // Pluralised, because a single transaction is the common case on a thinly traded name and
  // "1 open-market purchases" in a snippet reads as a template someone forgot to finish.
  const buys = `${n(t.buys)} open-market ${t.buys === 1 ? "purchase" : "purchases"}`;
  const sells = `${n(t.sells)} ${t.sells === 1 ? "sale" : "sales"}`;
  if (t.buys > 0 && t.sells > 0) parts.push(`${buys} and ${sells}`);
  else if (t.buys > 0) parts.push(buys);
  else if (t.sells > 0) parts.push(`${n(t.sells)} open-market ${t.sells === 1 ? "sale" : "sales"}`);
  if (t.lastFiling) parts.push(`most recent filed ${t.lastFiling}`);
  return `${parts.join(', ')}. Every transaction links to the original Form 4 on sec.gov.`;
}

/**
 * ⚠️ THE H1 IS NOT THE TITLE TAG, AND MAKING THEM IDENTICAL WOULD BE A MISTAKE.
 *
 * The title competes in a SERP and carries the counts; the h1 names what the reader is now looking
 * at. It keeps the company name and the ticker — the brief's instruction for descriptive headings —
 * without repeating a number the page prints three lines below it.
 */
export function insiderPageHeading(view) {
  if (!view) return null;
  return `${view.name || view.symbol} (${view.symbol}) Insider Trading`;
}

/**
 * JSON-LD. A Dataset, which is what this page actually is: a described collection of records with a
 * stated source and a stated coverage window.
 *
 * ⚠️ Dataset, NOT FinancialProduct AND NOT A RATING. There is no price here, no offer, no
 * aggregateRating and no judgement — publishing one would be a false claim about what the page
 * contains, and the canonical ticker page's structured data takes the same line for the same reason.
 *
 * ⚠️ isAccessibleForFree IS TRUE AND IT IS A FACT ABOUT THIS URL, not about the product. Everything
 * rendered here is bounded by the Free end-of-day cutoff, so there is no paywalled portion of this
 * page to misrepresent.
 */
export function insiderPageStructuredData(view, url) {
  if (!view || !url) return null;
  const t = view.totals || {};
  if (!t.filings) return null;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: insiderPageHeading(view),
    description: insiderPageDescription(view),
    url,
    isAccessibleForFree: true,
    creator: { '@type': 'Organization', name: 'CatalystPit', url: 'https://www.catalystpit.com' },
    // The records are the SEC's; we are the publisher of this view of them.
    isBasedOn: 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&type=4',
    variableMeasured: ['Insider name', 'Insider role', 'Transaction date', 'Filing date',
      'Transaction type', 'Shares', 'Price per share', 'Transaction value'],
  };
  // Only a window we can actually state. Both ends or neither.
  if (t.firstFiling && t.lastFiling) ld.temporalCoverage = `${t.firstFiling}/${t.lastFiling}`;
  return ld;
}
