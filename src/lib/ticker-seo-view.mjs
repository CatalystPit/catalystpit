// THE PUBLIC VIEW MODEL for server-rendered ticker pages, and the security boundary for ticker SSR.
//
// Pure functions: no database, no network, no imports, no environment. That is deliberate — it means
// the whitelist can be tested directly in plain Node, and it means nothing in this file can reach out
// and pick up something it should not be publishing.
//
// WHY A WHITELIST AND NOT A DELETE-LIST. /api/wire used to spread the decorated row and delete a
// handful of publisher fields; audited live, that shipped nine pipeline fields nobody had decided to
// publish, because every column added to primary_events appeared in the public JSON automatically.
// The same mistake in SSR is worse: an API response is fetched, but server-rendered HTML is crawled,
// cached and archived. So every object below is CONSTRUCTED FIELD BY FIELD. There is no spread of a
// database row anywhere in this file, and adding a public field has to be a decision someone makes.
//
// What must never appear in the output, and cannot, because nothing reads it:
//   source, source_name, source_kind, source_type, source_uid, source_headline, feed ids and urls,
//   raw, facts, seq, cluster_id, norm_hash, fact_key, fact_sig, content_hash, display_hash,
//   event_key, entity, first_seen_at, last_seen_at, received_at, enriched_at, enrich_attempts,
//   headline_status, pipeline_status, display_ready, importance, noise taxonomy, conviction and every
//   other internal score, cusip, cik, accession, internal row ids, table names, vendor identifiers.

// ── coercion helpers ────────────────────────────────────────────────────────
// Postgres hands back numerics as strings and dates in whatever shape the driver chose. Everything
// public is normalised here so a consumer never has to guess, and a NaN never renders as a fact.
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const int = (v) => { const n = num(v); return n === null ? null : Math.trunc(n); };
const str = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
};

/** A calendar date as YYYY-MM-DD, or null. Never a timestamp, never a locale rendering. */
const ymd = (v) => {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const m = String(v).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
};

/** An instant as a UTC ISO string, or null. */
const iso = (v) => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

// A filing link is public attribution we show ON PURPOSE — an SEC filing must link to the filing.
// It is also the one place a URL crosses into the public model at all, so it is checked rather than
// trusted: anything that is not an https sec.gov link is dropped instead of published. A stray
// vendor URL that ever landed in one of these columns cannot get out through here.
const secUrl = (v) => {
  const s = str(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && /(^|\.)sec\.gov$/i.test(u.hostname) ? u.toString() : null;
  } catch { return null; }
};

// 8-K item numbers are public EDGAR taxonomy taken from the filing itself ("2.02", "5.02"). Parsed
// against a strict shape rather than passed through, so the column can never emit free text.
const itemCodes = (v) => {
  const s = str(v);
  if (!s) return [];
  return [...new Set((s.match(/\b\d{1,2}\.\d{2}\b/g) || []))];
};

// The disclosed congressional amount BAND, exactly as filed ("$1,001 - $15,000"). The parsed
// min/mid/max columns beside it are our own derivation and are not published.
const amountBand = (v) => {
  const s = str(v);
  return s && /^[\s$\d,.–—+-]+$/.test(s) ? s : null;
};

// ── public sub-models ───────────────────────────────────────────────────────

/**
 * Company identity. Facts a filing or a listing already states.
 *
 * A COMPANY NAME IS NOT A DESCRIPTION OF THE COMPANY. screener_stocks.company used to fall back to
 * the SIC industry description, so 2,805 symbols named themselves after their industry — ZTS read
 * "PHARMACEUTICAL PREPARATIONS", XOM "PETROLEUM REFINING". That is fixed in ingestion and the live
 * count is now zero; the test below is the last gate before a name reaches crawlable HTML.
 *
 * The rest of the identity survives regardless — exchange, sector and market cap are still true
 * about the security even when we cannot state who it is.
 */
function identityOf(symbol, row, master) {
  // ⚠️ THE MASTER NAME ALONE IS ENOUGH TO HAVE AN IDENTITY. A symbol we know only through its
  // filings has no screener_stocks row, so requiring one dropped the name we hold for 2,816
  // sitemap-shaped symbols. The listing facts are simply null for those — the honest description of
  // a security we can name but have not classified.
  const masterName = master ? str(master.name) : null;
  if (!row) {
    return masterName
      ? { symbol, companyName: masterName, exchange: null, sector: null,
          industry: null, country: null, assetType: null, marketCap: null }
      : null;
  }
  // The bug that put an SIC description in the name column wrote the SAME string to `industry`, so a
  // name that is character-for-character another descriptive field on its own row is that class of
  // bug — whichever column the next one comes from. Exact, no vocabulary, nothing to go stale.
  //
  // THE SHARED-NAME RULE IS GONE, and removing it is the point rather than an oversight. It was built
  // when 2,719 tickers shared an SIC description and it was the only defence available. With the
  // fallback fixed at the root that number is 78, of which 35 of the 38 distinct names map to a
  // SINGLE issuer CIK — BRK.A/BRK.B, FOX/FOXA, NWS/NWSA, KELYA/KELYB, NYT/NYT.A. Share classes of one
  // company SHARE a company name; that is what makes them share classes. Keeping the rule cost the
  // name on exactly the pages most likely to be worth indexing, to defend against a condition that no
  // longer exists and that the exact test below already covers.
  // ⚠️ THE CONTAMINATION TEST APPLIES TO WHICHEVER COLUMN THE NAME CAME FROM. The master is the
  // source screener_stocks.company is written FROM, so a bad name would arrive through both; running
  // the test on the chosen name rather than on one column keeps the gate in front of the HTML.
  const describes = [row.industry, row.sector, row.country, row.asset_type];
  const uncontaminated = (v) => (v != null && !describes.some((d) => d != null && String(d) === String(v)))
    ? str(v) : null;
  // Master first, the screener's copy second. Not a new hierarchy — it is the one
  // screener-data.js's companyIdentity() already applies, read at its source instead of one
  // rebuild later. Measured over the 15,815 symbols carrying both: zero disagreements.
  const companyName = uncontaminated(masterName) ?? uncontaminated(row.company);
  return {
    symbol: str(row.ticker) || symbol,
    companyName,
    exchange: str(row.exchange),
    sector: str(row.sector),
    industry: str(row.industry),
    country: str(row.country),
    assetType: str(row.asset_type),
    marketCap: num(row.market_cap),
  };
}

/** Last COMPLETED daily close, always carrying its own date. Never presented as a live quote. */
function marketOf(row) {
  if (!row) return null;
  const asOf = ymd(row.date);
  const lastClose = num(row.close);
  if (!asOf || lastClose === null) return null;
  return { asOf, lastClose, volume: num(row.volume) };
}

/** One insider transaction, as the Form 4 states it. No conviction score, no performance columns. */
function insiderTrade(row) {
  return {
    transactionDate: ymd(row.transaction_date),
    filedDate: ymd(row.filing_date),
    person: str(row.executive),
    role: str(row.title),
    action: str(row.action),
    shares: num(row.shares),
    pricePerShare: num(row.price_per_share),
    value: num(row.total_value),
    // A checkbox on the form itself: was this a pre-arranged 10b5-1 plan sale? Public, and the
    // difference between "the CFO sold" and "a scheduled plan sold".
    planned10b5_1: row.rule_10b5_1 === true ? true : row.rule_10b5_1 === false ? false : null,
    filingUrl: secUrl(row.filing_url),
  };
}

/**
 * Rolling insider window. Counts and a net, not a signal.
 *
 * Published under the key `window`, never `summary`: `summary` is a primary_events column that must
 * never appear in public output, and a forbidden name is easier to enforce absolutely than
 * case-by-case.
 */
function insiderWindow(row, windowDays) {
  if (!row) return null;
  const trades = int(row.trades);
  if (!trades) return null;
  return {
    windowDays,
    trades,
    buys: int(row.buys) ?? 0,
    sells: int(row.sells) ?? 0,
    netValue: num(row.net),
    latestFilingDate: ymd(row.latest),
  };
}

/** One congressional transaction, as disclosed. */
function congressTrade(row) {
  return {
    transactionDate: ymd(row.transaction_date),
    disclosedDate: ymd(row.disclosure_date),
    member: str(row.representative),
    // The public /politicians/[slug] route identifier. Ours, but it is a URL, not internal state.
    memberSlug: str(row.member_slug),
    party: str(row.party),
    state: str(row.state),
    chamber: str(row.chamber),
    action: str(row.action),
    amountRange: amountBand(row.amount_range),
  };
}

/**
 * Institutional ownership, AGGREGATE ONLY.
 *
 * Individual fund_holdings rows are never published here and must not be. That table is 9.2M rows of
 * CUSIP-resolved 13F work; per-fund positions on a crawlable page would hand the resolved dataset to
 * anyone who wanted it. A holder count, a total and an ownership percentage say everything a reader
 * needs and reveal nothing about how they were derived.
 */
function institutionsOf(row) {
  if (!row) return null;
  const holders = int(row.filer_count);
  if (!holders) return null;
  return {
    asOfQuarter: ymd(row.as_of_quarter),
    holders,
    shares: num(row.inst_shares),
    value: num(row.inst_value),
    ownershipPercent: num(row.ownership_pct),
  };
}

/**
 * A Catalyst Pit event, rebuilt from two fields.
 *
 * THE HIGHEST-RISK MAPPING IN THE FILE. primary_events carries 35 columns, of which more than twenty
 * describe our pipeline rather than the world: which feed found it, how many found it, when we
 * received it, how it was deduped, how it was enriched, how it scored. A crawler should be able to
 * learn that this company had this news on this date. It should not be able to learn anything about
 * how we came to know.
 *
 * `summary` is excluded on purpose and not merely unused: audited against live rows it carried
 * "according to a document seen by Bloomberg", "(Source: Bloomberg)" and in one case a slab of a
 * publisher's raw markup. `category` is excluded too — it is our taxonomy, and the headline and the
 * date are what the spec needs. `original_url` and `canonical_url` point at the publisher and are
 * exactly what the wire hardening removed from the public payload.
 */
function newsItem(row) {
  const headline = str(row.headline);
  if (!headline) return null;
  return { headline, publishedAt: iso(row.published_at) };
}

/** An 8-K, as EDGAR states it, linking to the filing. Our `material` classification is not published. */
function filingItem(row) {
  const filingUrl = secUrl(row.filing_url);
  const reportDate = ymd(row.report_date);
  if (!filingUrl && !reportDate) return null;
  return { reportDate, filedAt: iso(row.filed_at), items: itemCodes(row.items), filingUrl };
}

/** FINRA short-interest snapshot, dated. */
function shortInterestOf(row) {
  if (!row) return null;
  const shares = num(row.short_int_shares);
  if (shares === null) return null;
  return {
    settlementDate: ymd(row.settlement_date),
    shares,
    daysToCover: num(row.days_to_cover),
    avgDailyVolume: num(row.avg_daily_volume),
  };
}

// ── assembly ────────────────────────────────────────────────────────────────

/**
 * Build the public view model from raw rows.
 *
 * `symbol` must already be the normalised uppercase form (see ticker-symbol.mjs). Every sub-model is
 * independent: a ticker with insider data and nothing else produces a perfectly valid model with
 * nulls and empty arrays elsewhere, because that is the honest description of what we hold.
 */
export function buildPublicView(symbol, raw = {}) {
  const insiders = (raw.insiderRecent || []).map(insiderTrade);
  const congress = (raw.congress || []).map(congressTrade);
  const news = (raw.news || []).map(newsItem).filter(Boolean);
  const filings = (raw.filings || []).map(filingItem).filter(Boolean);
  const institutions = institutionsOf(raw.institutions);
  const shortInterest = shortInterestOf(raw.shortInterest);
  const market = marketOf(raw.candle);

  return {
    symbol,
    identity: identityOf(symbol, raw.identity, raw.master),
    market,
    insiders: { recent: insiders, window: insiderWindow(raw.insiderSummary, raw.insiderWindowDays ?? 180) },
    congress: { recent: congress },
    institutions,
    news: { recent: news },
    filings: { recent: filings },
    shortInterest,
    // Dataset presence, as counts. This is what an eligibility rule and a "what do we have on this
    // company" header both need, and it says nothing about where any of it came from.
    coverage: {
      insiders: insiders.length,
      congress: congress.length,
      institutions: institutions ? institutions.holders : 0,
      news: news.length,
      filings: filings.length,
      market: market ? 1 : 0,
      shortInterest: shortInterest ? 1 : 0,
    },
  };
}

// US listing venues. Anything else — foreign listings, OTC tiers we do not verify — is not a venue we
// will claim to cover.
const US_EXCHANGES = new Set(['NYSE', 'NASDAQ', 'AMEX', 'NYSEAMERICAN', 'NYSE AMERICAN', 'NYSE MKT']);

/**
 * INTERNAL eligibility state. NOT part of the public view model and never serialized into a page.
 *
 * It returns the INPUTS to an indexability decision, not the decision. The threshold — the audit
 * proposed company name + US exchange + common stock + at least two populated datasets — belongs to
 * the step that actually renders and lists these pages, and hard-coding it here would freeze it
 * before the corpus has been looked at.
 *
 * The separation is the point. Public output is built by buildPublicView and contains finished facts;
 * this describes our own coverage and stays on the server.
 */
/**
 * THE FIVE DATASETS THAT DECIDE WHETHER A TICKER PAGE IS WORTH INDEXING.
 *
 * Named here so the per-symbol rule below and the bulk SQL in ticker-resolve.server.mjs are visibly
 * the same list. A close and a short-interest row are deliberately NOT on it: both exist for almost
 * every symbol we carry, so including either would make the count mean nothing.
 */
export const INDEX_DATASETS = Object.freeze(['insiders', 'congress', 'news', 'filings']);

/**
 * HOW MANY 13F FILERS MUST AGREE BEFORE INSTITUTIONAL OWNERSHIP ALONE MAKES A PAGE.
 *
 * ⚠️ INSTITUTIONAL OWNERSHIP IS NOT ON THE LIST ABOVE, AND THAT IS A MEASURED DECISION. 7,359 named
 * symbols hold an institutional rollup row and NONE of the four first-party datasets, and measured
 * against the live database their shape is TRTN-PA, AHL-PD, KCA-UN, CAJPY, IFJPY — preferred
 * shares, SPAC units and ADRs, several with a single filer. "One institution holds this" is not
 * meaningful research, and 7,359 pages whose only fact is that line is the thin corpus this rule
 * exists to exclude.
 *
 * ⚠️ AND verify-ticker-ssr ALREADY FORBADE USING THE ROLLUP FOR DISCOVERY, for a sharper reason:
 * fund_holdings.ticker is FILER-SUPPLIED and carries mutual-fund classes, foreign ordinaries,
 * warrants, rights, units and currency pairs. /ticker/ABIOEUR and /ticker/BYNDEUR were once
 * indexable and named nothing, existing only as a rollup row.
 *
 * So the floor is not a tuning parameter, it is CORROBORATION — the same argument Pit Consensus is
 * built on. Twenty independent 13F filers reporting the same symbol is twenty independent parties
 * agreeing the symbol is real and tradeable, which one filer's line item is not. Combined with the
 * name gate (which is what ABIOEUR lacked), that is evidence rather than a string.
 *
 * Measured: >=5 filers admits 10,339 named symbols, >=20 admits 7,862, >=50 admits 6,022.
 */
export const MIN_CORROBORATING_FILERS = 20;

/**
 * IS THIS TICKER PAGE WORTH ADVERTISING TO A SEARCH ENGINE?
 *
 * ⚠️ THE THRESHOLD buildEligibility DELIBERATELY DID NOT SET. Its own comment said the rule "belongs
 * to the step that actually renders and lists these pages, and hard-coding it here would freeze it
 * before the corpus has been looked at". The corpus has now been looked at —
 * scripts/measure-ticker-eligibility.mjs over 300 symbols spread evenly through the live sitemap:
 *
 *   has a company name                    99.7%
 *   institutional ownership               63.7%
 *   news                                  39.3%
 *   insider trades                        26.0%
 *   SEC filings                           21.0%
 *   congressional trades                   3.7%
 *   ZERO of those five                    25.7%   ≈ 5,085 of 19,791 advertised URLs
 *
 * ⚠️ SO THE RULE IS "A NAME AND AT LEAST ONE FACT", AND NOT THE AUDIT'S ORIGINAL PROPOSAL. That
 * proposal — name + US exchange + common stock + two datasets — would index 23.3% of the corpus,
 * and the measurement is why it was rejected: only 34.7% of these symbols carry an exchange we
 * verify and only 25.0% an asset type of STOCK, so most of what it excludes is excluded for a gap in
 * OUR OWN identity data rather than for any thinness of the page. Deindexing a real company because
 * we have not classified its listing venue is the wrong trade. Requiring two datasets would also
 * drop every ETF whose only fact is institutional ownership — a holder count, shares, value and
 * percentage of shares outstanding is a real fact that a generic quote page does not carry.
 *
 * What is left out is what has NOTHING a reader could research: a company name, perhaps an exchange,
 * and no insider trade, no filing, no disclosure, no news and no corroborated institutional
 * following. The brief's instruction is to not index thin, unsupported ticker pages, and that is
 * exactly this set.
 */
export function isIndexableTicker(eligibility) {
  if (!eligibility?.hasCompanyName) return false;
  if (INDEX_DATASETS.some((k) => eligibility.datasets?.[k] === true)) return true;
  // Institutional ownership qualifies only when enough independent filers corroborate the symbol.
  return (eligibility.institutionalHolders ?? 0) >= MIN_CORROBORATING_FILERS;
}

export function buildEligibility(view) {
  const id = view.identity;
  const exchange = id?.exchange ? id.exchange.toUpperCase() : null;
  const datasets = {
    insiders: view.coverage.insiders > 0,
    congress: view.coverage.congress > 0,
    institutions: view.coverage.institutions > 0,
    news: view.coverage.news > 0,
    filings: view.coverage.filings > 0,
  };
  return {
    hasIdentity: !!id,
    hasCompanyName: !!id?.companyName,
    exchange,
    isUsExchange: !!exchange && US_EXCHANGES.has(exchange),
    assetType: id?.assetType ?? null,
    isCommonStock: (id?.assetType || '').toUpperCase() === 'STOCK',
    datasets,
    // Counts only the five datasets that carry real editorial weight. A daily close and a short
    // interest row exist for almost everything and would make the count meaningless.
    datasetCount: Object.values(datasets).filter(Boolean).length,
    // ⚠️ THE COUNT, NOT THE BOOLEAN, because the indexability rule needs to know HOW MANY filers
    // agree — one is a line item, twenty is corroboration. See MIN_CORROBORATING_FILERS.
    institutionalHolders: view.coverage.institutions || 0,
  };
}
