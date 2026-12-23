// TITLE, DESCRIPTION AND STRUCTURED DATA FOR ONE TICKER PAGE — pure functions over the public view.
//
// Separate from the route so it can be exercised in plain Node against real bundles: the thing worth
// testing is what the strings SAY, and a test that can only run inside Next tests nothing.
//
// ⚠️ IT SPEAKS ONLY FROM THE PUBLIC VIEW MODEL. Same object the visible page renders from, so the
// title, the meta description, the JSON-LD and the heading cannot name different companies — that
// agreement is structural here rather than a thing to remember.
//
// ⚠️ AND IT MAKES NO CLAIM ABOUT THE SECURITY. No performance, no valuation, no recommendation, no
// "best", no "should you buy". Every clause is either an identifier (who this is, where it lists,
// what sector it is in) or a statement about which of OUR datasets carry rows. A description that
// promises data we do not hold is worse than a short one, so the dataset clause is assembled from
// the coverage counts rather than from a fixed sentence.

// SITE_NAME comes from the one canonical definition beside the canonical() helper, not a second copy.
import { SITE_NAME } from './seo.js';
import { displayCompanyName, shortCompanyName } from './company-name.mjs';

const DESC_MAX = 158;      // what Google renders before truncating on desktop; not a hard limit

/** Use a neutral, coverage-backed price-history clause only when a snippet otherwise lacks useful detail. */
const MIN_USEFUL_DESC = 90;
const str = (v) => { const s = typeof v === 'string' ? v.trim() : ''; return s || null; };

/** Stored EDGAR legal names are normalized by the shared display-name helper. */
export const companyLabel = (view) => displayCompanyName(view?.identity?.companyName);

/** The identity clause every string starts from: "Apple Inc. (AAPL)", or just "AAPL". */
export function identityLabel(view) {
  const sym = str(view?.symbol);
  const name = companyLabel(view);
  if (!sym) return null;
  return name ? `${name} (${sym})` : sym;
}

/** The same thing with the legal form dropped — used only where a title needs the room. */
export function shortIdentityLabel(view) {
  const sym = str(view?.symbol);
  const name = companyLabel(view);
  if (!sym) return null;
  return name ? `${shortCompanyName(name)} (${sym})` : sym;
}

// Which datasets actually carry rows, in the order a reader cares about them. Named for what they
// are, not for where they came from. The ORDER IS FIXED so a title is stable across rebuilds rather
// than reshuffling whenever a count changes.
/**
 * ⚠️ ORDERED BY WHAT A GENERIC QUOTE PAGE CANNOT ANSWER, which is a change from the order a
 * reader "cares about" — the two are not the same thing in a search result. Every incumbent on a
 * ticker SERP leads with price and news; the Form 4s, the 13F holders and the congressional
 * disclosures are the part of this page nobody above us is offering.
 *
 * ⚠️ AND THE DESCRIPTION NAMES THE FORM, NOT THE CATEGORY. "Form 4 insider trades" and "13F
 * institutional ownership" state where the data comes from in the words the filings use, which is
 * both more specific and checkable; "insider trades" alone is what every aggregator says.
 */
const DATASETS = [
  ['insiders', 'Form 4 insider trades', 'Insider Trades'],
  ['congress', 'congressional trades', 'Congress Trades'],
  ['institutions', '13F institutional ownership', 'Institutional Holdings'],
  ['filings', 'SEC filings', 'SEC Filings'],
  ['news', 'market news', 'News'],
];

/** The categories this particular page can actually show. */
const present = (view) => DATASETS.filter(([k]) => (view?.coverage?.[k] ?? 0) > 0);

/** Use the real coverage counts; never promise a category without evidence. */
/** The title length budget includes the root layout brand suffix. */
const BRAND_SUFFIX_LEN = ' · CatalystPit'.length;
const TITLE_BUDGET = 62;

// Search Console, Dec 23: the ten highest-impression ticker landing pages received
// 12,517 impressions and zero clicks. Change only this measured cohort, never the
// indexability gate or the rest of the corpus. Each claim is checked against public coverage.
const STOCK_RESEARCH_PILOT = new Set(['CMG', 'BABA', 'MELI', 'CATO', 'BH-A', 'CHGG', 'AXXA', 'ABNB', 'SNSC', 'RKLB']);
const hasFiledResearch = view => (view?.coverage?.fundamentals ?? 0) > 0
  || (view?.coverage?.shortInterest ?? 0) > 0 || present(view).length > 0;
const pilotEligible = view => STOCK_RESEARCH_PILOT.has(view?.symbol)
  && !!companyLabel(view) && (view?.coverage?.market ?? 0) > 0
  && (hasFiledResearch(view) || (view?.coverage?.performance ?? 0) > 0);

function stockResearchTitle(view) {
  if (!pilotEligible(view)) return null;
  const label = shortIdentityLabel(view);
  const core = label + (hasFiledResearch(view) ? ' Stock Research' : ' Stock Price & Performance');
  const differentiator = (view?.coverage?.insiders ?? 0) > 0 ? ' & Insider Trades'
    : (view?.coverage?.fundamentals ?? 0) > 0 ? ' & Financials'
    : (view?.coverage?.shortInterest ?? 0) > 0 ? ' & Short Interest' : '';
  const withEvidence = core + differentiator;
  // Include the research differentiator when it actually fits; keep the established brand and
  // length handling. A long identity is never cut or replaced with guessed company shorthand.
  if (withEvidence.length + BRAND_SUFFIX_LEN <= TITLE_BUDGET) return { text: withEvidence, absolute: false };
  if (withEvidence.length <= TITLE_BUDGET) return { text: withEvidence, absolute: true };
  if (core.length <= TITLE_BUDGET) return { text: core, absolute: core.length + BRAND_SUFFIX_LEN > TITLE_BUDGET };
  return null;
}

function stockResearchDescription(view, identity) {
  if (!pilotEligible(view)) return null;
  const items = [(view?.coverage?.performance ?? 0) > 0 ? 'last close and historical performance' : 'last close'];
  if ((view?.coverage?.fundamentals ?? 0) > 0) items.push('SEC financials');
  if ((view?.coverage?.shortInterest ?? 0) > 0) items.push('reported short interest');
  items.push(...present(view).map(([, label]) => label));
  const head = identity + (hasFiledResearch(view) ? ' stock research: ' : ' stock price history: ');
  const kept = [];
  for (const item of items) {
    const candidate = head + oxford([...kept, item]) + '.';
    if (candidate.length > DESC_MAX) break;
    kept.push(item);
  }
  return kept.length ? head + oxford(kept) + '.' : null;
}

/** Prioritize distinctive public evidence over a generic quote when coverage exists. */
export function tickerTitleMeta(view) {
  const label = identityLabel(view);
  if (!label) return null;
  const pilot = stockResearchTitle(view);
  if (pilot) return pilot;
  const parts = present(view).map(([, , heading]) => heading);

  // Nothing of ours to enumerate. Price history is the only thing left to name, and where there is
  // not even that, say what the page is and claim nothing about what is on it.
  if (!parts.length) {
    const only = (view?.coverage?.market ?? 0) > 0 ? `${label} · Stock Price` : `${label} · Stock Overview`;
    // Same rule as the bare fallback below: the brand is what gets dropped when it is the thing
    // pushing a title past what a result renders.
    return { text: only, absolute: only.length + BRAND_SUFFIX_LEN > TITLE_BUDGET };
  }

  // THREE AT MOST, and fewer whenever the name needs the room. A title listing five is a keyword
  // list rather than a title, so the count cap stays as the outer bound on the length cap.
  const fit = (lab, budget) => {
    const kept = [];
    for (const p of parts.slice(0, 3)) {
      const candidate = `${lab} · ${[...kept, p].join(', ')}`;
      if (candidate.length > budget) break;
      kept.push(p);
    }
    return kept.length ? `${lab} · ${kept.join(', ')}` : null;
  };

  /** Shorten only recognized corporate legal suffixes if the full name and category do not fit. */
  const BRANDED = TITLE_BUDGET - BRAND_SUFFIX_LEN;
  const branded = fit(label, BRANDED) || fit(shortIdentityLabel(view), BRANDED);
  if (branded) return { text: branded, absolute: false };

  /** If the branded title cannot fit a full category, prefer a complete unbranded title. Never truncate a category. */
  const brandFree = fit(label, TITLE_BUDGET) || fit(shortIdentityLabel(view), TITLE_BUDGET);
  if (brandFree) return { text: brandFree, absolute: true };

  /** When no category fits, preserve the full identity and omit the brand suffix if necessary. */
  return { text: label, absolute: label.length + BRAND_SUFFIX_LEN > TITLE_BUDGET };
}

/**
 * The title as a plain string, which is what every caller before the brand-free stage wanted.
 * Callers that write <title> must use tickerTitleMeta and honour `absolute`, or a brand-free
 * title gets the brand appended again by the root layout and blows the budget it was built for.
 */
export function tickerTitle(view) {
  return tickerTitleMeta(view)?.text ?? null;
}

const oxford = (parts) => (parts.length <= 1 ? (parts[0] || '')
  : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

/**
 * Meta description: who it is, where it lists, and what we hold. Nothing else.
 *
 * Returns null when we cannot even name the symbol, so the caller keeps its own fallback rather than
 * publishing a sentence with a hole in it.
 */
export function tickerDescription(view) {
  const label = identityLabel(view);
  if (!label) return null;
  const id = view.identity || {};
  const name = companyLabel(view);
  const sym = str(view?.symbol);
  const exchange = str(id.exchange);

  /** Keep the exchange in the identity. Do not advertise a coarse SIC sector as a verified business category. */
  const where = exchange;
  const head = name
    ? `${name} (${exchange ? `${exchange}: ` : ''}${sym})`
    : label;
  const pilot = stockResearchDescription(view, head);
  if (pilot) return pilot;

  const have = present(view).map(([, l]) => l);
  // ⚠️ NOT A FIXED SENTENCE. A page with no congressional trades must not advertise congressional
  // trades; with nothing at all, the description stops after the identity rather than promising
  // coverage we cannot show.
  const holds = have.length ? `Latest ${oxford(have)}.` : null;

  // ⚠️ A DESCRIPTION MADE OF NOTHING IS WORSE THAN NO DESCRIPTION. With no name, no venue and no
  // rows, this produced the single word "AAPL." — a valid string that tells a crawler nothing and
  // displaces the caller's own fallback. Null hands the decision back.
  if (!str(id.companyName) && !where && !have.length) return null;

  // A named security with no venue and no rows: the identity alone is a 28-character description that
  // reads like a truncation. It gets one neutral clause saying what the page IS — not a claim that it
  // holds data, which is exactly what `holds` above refuses to fabricate.
  const tail = holds || (where ? null : `Symbol overview on ${SITE_NAME}.`);
  // The colon introduces the list; with nothing to introduce, the identity is a sentence of its own.
  const opener = tail ? `${head}:` : `${head}.`;
  const base = [opener, tail].filter(Boolean).join(' ');

  /** Only name price history in a sparse snippet when the public view confirms coverage. Do not embed a mutable quote in search metadata. */
  const out = base.length >= MIN_USEFUL_DESC ? base : (() => {
    const priced = (view?.coverage?.market ?? 0) > 0;
    if (!priced) return base;
    const dated = (view?.coverage?.performance ?? 0) > 0;
    const clause = dated ? 'Last close and dated price performance.' : 'Last close.';
    // Ahead of the dataset clause: it is the more concrete of the two, and on these pages it is
    // also the larger part of what the reader will actually find.
    return [`${head}:`, clause, tail].filter(Boolean).join(' ');
  })();

  return out.length <= DESC_MAX ? out : `${out.slice(0, DESC_MAX - 1).replace(/[\s,·]+\S*$/, '')}…`;
}

/**
 * schema.org for the security, or null.
 *
 * ⚠️ DELIBERATELY THIN, AND DELIBERATELY NOT FORCED. Organization/Corporation carries `tickerSymbol`,
 * which is exactly the fact a ticker page exists to state, and `name`. That is all that is emitted.
 * There is no rating, no price, no offer, no aggregateRating and no financial claim — those
 * properties exist in the vocabulary and every one of them would be fabricated here.
 *
 * Gated on assetType === 'Stock' because Corporation is a claim about what the security IS. An ETF,
 * a unit, a warrant or a preferred line is not a corporation, and labelling one as its issuer would
 * be a worse error than emitting nothing. A symbol we cannot name gets nothing either: a Corporation
 * with no name says only "something exists", which is not worth a script tag.
 */
export function tickerStructuredData(view, url) {
  // The same display name the title and the heading use: three renderings of one object must not
  // disagree about how the company is spelled either.
  const name = companyLabel(view);
  const sym = str(view?.symbol);
  const assetType = str(view?.identity?.assetType);
  if (!name || !sym || !url) return null;
  if ((assetType || '').toUpperCase() !== 'STOCK') return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Corporation',
    name,
    tickerSymbol: sym,
    url,
  };
}

