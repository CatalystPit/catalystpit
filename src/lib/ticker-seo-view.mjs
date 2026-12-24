// THE PUBLIC VIEW MODEL for server-rendered ticker pages, and the security boundary for ticker SSR.
//
// Pure functions: no database, no network, no environment, and the only imports are the two pure
// publishability rules — price-continuity.mjs for returns, insider-price-sanity.mjs for Form 4
// dollar figures. That is deliberate — it means the whitelist can be tested directly in plain Node,
// and it means nothing in this file can reach out and pick up something it should not be publishing.
// (Both imports are themselves importless and do no I/O; they are here because a rule deciding
// whether a FIGURE may be published has to run where the figure is built, not one layer away where
// somebody can forget to call it.)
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

import { verifiedFiling } from './seo/catalyst-evidence.mjs';
import { returnBlocked, BLOCK_COPY } from './price-continuity.mjs';
// The second such module, and it qualifies on the same terms: importless, no I/O, and it decides
// whether a figure may be published — so it has to run where the figure is built.
import { valueIsIrreconcilable } from './insider-price-sanity.mjs';
import { equityProfileFromView, publicIdentityName } from './seo/equity-profile.mjs';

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
/**
 * THE SMALLEST SHARE COUNT THAT CAN BE A SHARE COUNT.
 *
 * ⚠️ MEASURED ON THE LIVE TABLE, NOT CHOSEN AS A ROUND NUMBER. Rafael Holdings and Clywedog
 * Therapeutics both carry shares_out = 100 — a cover-page figure that is not an outstanding share
 * count — and the market cap derived from it is $132 and $558 respectively. The ticker page printed
 * those as "Market cap". Seventeen symbols publish a market cap under $10,000 and 169 under $1M.
 *
 * ⚠️ AND THE RULE SUPPRESSES, IT DOES NOT CORRECT. Nothing is scaled, inferred or clamped: we do not
 * know this company's share count, so neither the count nor the capitalisation derived from it is
 * published, and the page says the figure is unavailable rather than showing a questionable one.
 * The real smallest listed float on this market is in the hundreds of thousands, so 10,000 is below
 * every genuine value and above every one of these artefacts.
 *
 * ⚠️ AND IT IS SIZED, NOT ASSUMED. Measured against the live tables: of 4,521 symbols that publish a
 * market cap today, 4,515 keep it and SIX lose it. Deliberately not all seventeen of the sub-$10,000
 * capitalisations — several of those are genuine, a real share count times a sub-penny price, and
 * the rule is about whether the DENOMINATOR is credible rather than whether the result looks small.
 * A separate 5,992 symbols gain a published share count they never had.
 */
export const MIN_CREDIBLE_SHARES = 10000;

/**
 * THE LARGEST 13F OVERAGE ORDINARY AGGREGATION CAN EXPLAIN.
 *
 * ⚠️ A 13F SUM ABOVE 100% OF THE SHARE COUNT IS NORMAL AND IS NOT WHAT THIS CATCHES. Two managers
 * sharing voting authority both report the same block, a sub-adviser and its parent both file, the
 * holdings are as-of quarter end while the share count is later, and stale filings linger. The
 * page already says so in the `13f-over-100` note and deliberately does not cap the ratio.
 *
 * ⚠️ WHAT IT CATCHES IS A SHARE COUNT FOR A DIFFERENT SECURITY THAN THE HOLDINGS. Biglari Holdings
 * is the case that found this: /ticker/BH published "Market cap $74.95M" and "206,864 shares
 * outstanding" — the CLASS A count — while stating on the same page that 113 institutions hold
 * 2,073,044 shares worth $708.63M of the Class B line. Holders cannot own ten times a company's
 * shares or 9.45 times its market value. One of those figures was wrong and the page asserted both.
 *
 * ⚠️ MEASURED, NOT CHOSEN AS A ROUND NUMBER — and the FIRST measurement was wrong, which is worth
 * recording because it is the trap this kind of threshold sets. Sampling every 29th sitemap URL
 * gave a maximum of 1.569x and an apparent affected population of two symbols. That sample is
 * dominated by small caps and ETFs; the worst contamination is on mega-caps, which it barely
 * touched. MA alone sits at 7.32x and was invisible to it.
 *
 * Re-measured over 189 symbols carrying both figures — 140 large caps scanned explicitly plus a
 * random draw through the sitemap:
 *
 *   median          0.903x
 *   p90             1.134x
 *   p95             1.234x
 *   ── a clean gap: nothing at all lands between 1.24x and 1.88x ──
 *   APH             1.879x
 *   GBX             2.102x
 *   ARES            2.303x
 *   V               3.579x
 *   MA              7.322x
 *
 * plus ZD at 1.569x and HEI at 1.835x from the first sample. Ordinary aggregation therefore sits
 * below ~1.25x with a thin tail to 1.57x, and the contaminated counts sit above 1.8x. Any
 * threshold in that gap selects the same set; 1.75 is placed in the middle of it.
 *
 * It withholds a capitalisation on 5 of 189 sampled pages — 2.6%. Two of those are checkable
 * without leaving the page: MA reports 122,530,193 shares outstanding against 897,221,132 held,
 * and BH 206,864 against 2,073,044.
 *
 * ⚠️ AND IT SUPPRESSES, IT DOES NOT CORRECT — the same rule as MIN_CREDIBLE_SHARES above. Nothing
 * is scaled, summed across classes or inferred: we cannot tell which of the two figures is wrong,
 * so the one we can least vouch for (a single vendor field) is withheld and the one backed by
 * filings we parse ourselves (the 13F total, its manager count and its quarter) is published in
 * full. A market capitalisation derived from a share count we have just refused goes with it.
 */
export const MAX_EXPLAINABLE_OWNERSHIP_RATIO = 1.75;

/**
 * True when the institutional total disproves the share count beside it.
 *
 * Pure and exported so the rule can be exercised against real figures without a database — the
 * thing worth testing is where the boundary falls, and a test that needs a connection tests nothing.
 */
export function shareCountIsContradicted(sharesOutstanding, institutionalShares) {
  if (!Number.isFinite(sharesOutstanding) || sharesOutstanding <= 0) return false;
  if (!Number.isFinite(institutionalShares) || institutionalShares <= 0) return false;
  return institutionalShares / sharesOutstanding > MAX_EXPLAINABLE_OWNERSHIP_RATIO;
}

function identityOf(symbol, row, master, meta) {
  // ⚠️ THE MASTER NAME ALONE IS ENOUGH TO HAVE AN IDENTITY. A symbol we know only through its
  // filings has no screener_stocks row, so requiring one dropped the name we hold for 2,816
  // sitemap-shaped symbols. The listing facts are simply null for those — the honest description of
  // a security we can name but have not classified.
  const masterName = master ? str(master.name) : null;
  // The servable share count, or null. Everything about the capitalisation hangs off it.
  const sharesRaw = meta ? num(meta.shares_out) : null;
  const sharesOutstanding = sharesRaw !== null && sharesRaw >= MIN_CREDIBLE_SHARES ? sharesRaw : null;
  if (!row) {
    return masterName
      ? { symbol, companyName: masterName, exchange: null, sector: null,
          industry: null, country: null, assetType: null, marketCap: null,
          sharesOutstanding }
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
  // Master first, the screener's copy second. Not a new hierarchy — it is the one
  // screener-data.js's companyIdentity() already applies, read at its source instead of one
  // rebuild later. Measured over the 15,815 symbols carrying both: zero disagreements.
  const companyName = publicIdentityName(row, masterName);
  return {
    symbol: str(row.ticker) || symbol,
    companyName,
    exchange: str(row.exchange),
    sector: str(row.sector),
    industry: str(row.industry),
    country: str(row.country),
    assetType: str(row.asset_type),
    // ⚠️ ONLY WHERE A CREDIBLE SHARE COUNT SUPPORTS IT. A capitalisation is a share count times a
    // price; with no share count we can vouch for there is no capitalisation to publish. See
    // MIN_CREDIBLE_SHARES for the seventeen symbols this removes and why none of them was a fact.
    marketCap: sharesOutstanding === null ? null : num(row.market_cap),
    sharesOutstanding,
  };
}

/**
 * The declared annual dividend per share, and the yield against the last licensed close.
 *
 * ⚠️ BOTH INPUTS PASS THE LICENSING GATE, WHICH IS WHY THE QUOTIENT MAY BE PUBLISHED. The rate comes
 * from screener_meta under the sec+tiingo clause and the close from a licensed candle source. This
 * is the exact inverse of the institutional-ownership defect: there, a ratio laundered an
 * unservable denominator out through division. Here the gate holds on both sides, so it holds on
 * the result — and if either side is missing, nothing is published.
 *
 * ⚠️ A DECLARED RATE IS NOT A PAYMENT AND NOT A FORECAST. It is the trailing annual rate per share
 * as last recorded, dated by the row's own updated_at, and it says nothing about whether the next
 * dividend will be declared. 2,858 of the 8,205 servable rows carry one.
 */
function dividendOf(meta, candle) {
  if (!meta) return null;
  const perShare = num(meta.annual_dividend);
  if (perShare === null || perShare <= 0) return null;
  const close = candle ? num(candle.close) : null;
  // A yield only where there is a licensed close to divide by, and only where it is sane: a rate
  // above its own share price is a stale rate or a reverse split, not a 300% yield.
  const yieldPct = close !== null && close > 0 && perShare / close <= 1
    ? (perShare / close) * 100 : null;
  return {
    perShareAnnual: perShare,
    yieldPct,
    yieldBasisClose: yieldPct === null ? null : close,
    yieldBasisDate: yieldPct === null ? null : ymd(candle.date),
    asOf: ymd(meta.updated_at),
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

// ── completed-session performance ───────────────────────────────────────────
//
// FIVE RULES, AND NONE OF THEM IS A PRESENTATION PREFERENCE.
//
// 1. A PERCENTAGE IS TWO LICENSED CLOSES AND THE TWO DATES THEY FALL ON. Both endpoints and both
//    dates are published; a comparison missing either is ABSENT, never zero. "We do not know" and
//    "it did not move" are different answers and must look different.
// 2. THE BASELINE IS COUNTED IN SESSIONS, NOT DAYS. "21 sessions ago" is a real close on a real
//    date; "30 days ago" lands on a weekend or a holiday and silently resolves to whichever close
//    came next.
// 3. EVERY BASELINE PASSES THE CONTINUITY GATE. returnBlocked() refuses a comparison that spans a
//    ticker reuse, an unapplied reverse split or a sub-penny series — the defect that once rendered
//    one congressional trade as +23,169.6%. A refused comparison publishes the REASON, in the
//    reader's words, rather than a blank.
// 4. NOTHING IS ANNUALISED, EXTRAPOLATED OR COMPARED TO A SECTOR. The page states what happened
//    between two closes. Anything beyond that is an opinion this file has no basis to hold.
// 5. THE RANGE IS THE SESSION HIGHS AND LOWS, and it is labelled with the number of sessions it
//    actually covers. A symbol with 40 sessions of history has no 52-week high, and calling its
//    40-session high one would be a fabrication of exactly the kind this file exists to prevent.

const BASELINES = [
  { key: 'd1', back: 1,  label: '1 day',    dateKey: 'prev_date', closeKey: 'prev_close' },
  { key: 'w1', back: 5,  label: '1 week',   dateKey: 'w1_date',   closeKey: 'w1_close' },
  { key: 'm1', back: 21, label: '1 month',  dateKey: 'm1_date',   closeKey: 'm1_close' },
  { key: 'm3', back: 63, label: '3 months', dateKey: 'm3_date',   closeKey: 'm3_close' },
];

/** (now - then) / then, as a percentage, or null. A non-positive denominator is refused. */
const pctChange = (now, then) => {
  const a = num(now); const b = num(then);
  if (a === null || b === null || !(b > 0)) return null;
  return Math.round(((a - b) / b) * 10000) / 100;
};

/**
 * Dated completed-session performance, or null when we cannot state even one comparison.
 *
 * `quality` is the ticker_price_quality row or null. Unscanned is treated as allowed — absence of
 * evidence of a break is not evidence of one — which is the same reading every other consumer of
 * that table applies.
 */
function performanceOf(history, rawQuality) {
  if (!history) return null;
  /**
   * ⚠️ THE ROW ARRIVES IN snake_case AND returnBlocked READS camelCase. The bundle selects
   * `last_break::text as last_break` and hands the jsonb row straight through, while
   * price-continuity.mjs — written for drizzle callers — reads `quality.lastBreak`. Passing the raw
   * row made returnBlocked() see `undefined` for every break and silently allow EVERY comparison,
   * including ones spanning a ticker reuse. The gate looked present and refused nothing; its own
   * suite caught it. Normalised once, here, so the shape the rule needs is the shape it gets.
   */
  const quality = rawQuality ? {
    usable: rawQuality.usable,
    reason: rawQuality.reason,
    lastBreak: rawQuality.lastBreak ?? rawQuality.last_break ?? null,
  } : null;
  const asOf = ymd(history.as_of);
  const lastClose = num(history.close ?? history.last_close);
  const sessions = int(history.sessions) ?? 0;
  if (!asOf || !sessions) return null;

  // The series-wide refusal (sub-penny quotes, a history with too many breaks) kills every
  // comparison at once and is stated once, at the top, instead of repeated on five blank rows.
  const seriesBlock = quality && quality.usable === false
    ? (str(quality.reason) || 'unusable_series') : null;

  const changes = [];
  if (!seriesBlock) {
    for (const b of BASELINES) {
      const fromDate = ymd(history[b.dateKey]);
      const fromClose = num(history[b.closeKey]);
      if (!fromDate || fromClose === null) continue;
      // ⚠️ PER-BASELINE, NOT ONCE FOR THE PAGE. A break four months back leaves the one-week and
      // one-month comparisons perfectly sound, and blanking them too would withhold facts we hold.
      const blocked = returnBlocked(quality, fromDate);
      if (blocked) continue;
      const pct = pctChange(lastClose, fromClose);
      if (pct === null) continue;
      changes.push({ key: b.key, label: b.label, sessions: b.back, pct, fromDate, fromClose });
    }
  }

  const firstDate = ymd(history.first_date);
  const firstClose = num(history.first_close);
  const windowSessions = sessions - 1;
  if (!seriesBlock && firstDate && firstClose !== null && windowSessions > 63 && !returnBlocked(quality, firstDate)) {
    const pct = pctChange(lastClose, firstClose);
    // Labelled "1 year" only where a year of sessions is actually there; otherwise it says how many.
    if (pct !== null) changes.push({
      key: 'window',
      label: windowSessions >= 240 ? '1 year' : `${windowSessions} sessions`,
      sessions: windowSessions, pct, fromDate: firstDate, fromClose: firstClose,
    });
  }

  const high = num(history.high);
  const low = num(history.low);
  const range = (high !== null && low !== null) ? {
    high, low,
    highDate: ymd(history.high_date),
    lowDate: ymd(history.low_date),
    sessions,
    // How far below the window high this close sits. A fact about two numbers already published.
    fromHighPct: pctChange(lastClose, high),
  } : null;

  if (!changes.length && !range) return null;
  return {
    asOf,
    sessions,
    changes,
    range,
    avgVolume21d: num(history.avg_volume_21d),
    // ⚠️ HOW MANY SESSIONS THE AVERAGE IS OVER, because for a new listing it is not 21. CLYD has
    // SEVEN sessions of history; labelling its seven-session mean "21-day average volume" would be
    // a false statement about the window, and the window is most of what an average volume means.
    avgVolumeSessions: Math.min(21, sessions),
    // The reader-facing sentence for a refusal, from the module that owns the rule. Null when
    // nothing was refused, so a page cannot print a caveat it has no cause for.
    unavailableReason: seriesBlock,
    unavailableNote: seriesBlock ? (BLOCK_COPY[seriesBlock] || BLOCK_COPY.unusable_series) : null,
  };
}

// ── SEC-derived fundamentals ────────────────────────────────────────────────
//
// ⚠️ ALREADY GATED IN THE QUERY (source = 'sec'), AND STILL CONSTRUCTED FIELD BY FIELD HERE for the
// reason the header of this file gives: screener_fundamentals carries ingest bookkeeping — attempts,
// last_attempt_at — beside the facts, and a spread would publish how hard we had to try.
//
// ⚠️ A BASIS IS PUBLISHED WHERE ONE EXISTS. 'revenue-less-cost' gross profit and
// 'LongTermDebt-inclusive' total debt are DERIVED readings of a filing rather than a tagged fact,
// and a reader comparing our number to the filing deserves to be told which. Same argument as the
// P/E basis: a figure with no stated basis is how a quarterly number gets read as an annual one.
/**
 * A MARGIN WHOSE DENOMINATOR IS IMMATERIAL IS ARITHMETIC, NOT INFORMATION.
 *
 * ⚠️ MEASURED, NOT SUPPOSED. Rafael Holdings reports $93,000 of trailing revenue against a $20.7M
 * loss, which is a net margin of −22,310.75% and an operating margin of −39,170.97%. Both are
 * correctly computed and both are useless: they describe a company with essentially no revenue, and
 * the informative fact there is the revenue itself, which the page publishes. A page carrying
 * "−22,310.75%" also reads as broken, and an AI answer quoting it would be quoting noise.
 *
 * So a margin beyond ten times revenue in either direction is withheld while every absolute figure
 * it was derived from is still published. The bound is a stated rule rather than a clamp: nothing is
 * rewritten to 100%, and nothing questionable is presented as verified.
 */
const MARGIN_SANE_MAX = 1000;
const margin = (v) => { const n = num(v); return n !== null && Math.abs(n) <= MARGIN_SANE_MAX ? n : null; };

/**
 * ⚠️ EXACTLY ZERO ON A BALANCE-SHEET TOTAL IS A MISSING TAG, NOT A FACT. Clywedog Therapeutics
 * arrives with assets 0, liabilities 0, cash 0 and equity $57,134,000 — an arithmetic impossibility
 * and plainly a partial extraction. No filer has zero total assets. Zero is therefore read as
 * unreported for these three, while a genuine zero elsewhere (no debt, no capex) survives.
 */
const sheet = (v) => { const n = num(v); return n === 0 ? null : n; };

function fundamentalsOf(row) {
  if (!row) return null;
  // ⚠️ NO PERIOD END, NO PUBLICATION. This is the gate, not a nicety: the whole discipline of this
  // section is that a fundamental is as of a filing rather than as of now, and a value we cannot
  // date cannot be presented under that discipline at all. Measured on the live table it also
  // removes exactly the partial extractions — CLYD's impossible balance sheet, AACG's cash-flow
  // figures with no statement behind them — that a column-by-column null check let through.
  const ttmAsOf = ymd(row.ttm_end_date);
  if (!ttmAsOf) return null;
  const out = {
    ttmAsOf,
    epsDilutedTtm: num(row.eps_diluted_ttm),
    epsBasicTtm: num(row.eps_basic_ttm),
    revenueTtm: num(row.revenue_ttm_sec),
    netIncomeTtm: num(row.net_income_ttm),
    grossProfitTtm: num(row.gross_profit_ttm),
    operatingCashFlow: num(row.operating_cash_flow),
    capex: num(row.capex),
    freeCashFlow: num(row.free_cash_flow),
    assets: sheet(row.assets),
    liabilities: sheet(row.liabilities),
    equity: sheet(row.equity),
    cash: num(row.cash),
    totalDebt: num(row.total_debt),
    grossMargin: margin(row.gross_margin),
    operMargin: margin(row.oper_margin),
    netMargin: margin(row.net_margin),
    // The same bound, for the same reason: a return on an equity base near zero is a division
    // artefact. Apple's 119.9% is real and well inside it.
    roe: margin(row.roe),
    roa: margin(row.roa),
    currentRatio: num(row.current_ratio),
    debtEquity: num(row.debt_equity),
    revGrowthTtm: num(row.rev_growth_ttm),
    epsGrowthTtm: num(row.eps_growth_ttm),
    grossProfitBasis: str(row.gross_profit_basis),
    totalDebtBasis: str(row.total_debt_basis),
  };
  // ⚠️ A ROW THAT EXISTS IS NOT A ROW THAT SAYS ANYTHING. 362 tickers hold a fundamentals row whose
  // every servable column is null — a backfill attempt, recorded so the queue moves past it. Without
  // this test the page would head a section "Financial performance (TTM)" over nothing at all.
  const FACTS = ['epsDilutedTtm', 'revenueTtm', 'netIncomeTtm', 'freeCashFlow', 'assets',
    'equity', 'grossMargin', 'netMargin', 'roe', 'operatingCashFlow'];
  if (!FACTS.some((k) => out[k] !== null)) return null;
  return out;
}

/**
 * One insider transaction, as the Form 4 states it. No conviction score, no performance columns.
 *
 * ── ⚠️ EXCEPT FOR A DOLLAR FIGURE THE SECURITY'S OWN PRICE CONTRADICTS ──────
 *
 * The filing's price per share arrives beside `ref_close`, our licensed close on or before the
 * transaction date, and where the two cannot be reconciled the value and the per-share price are
 * withheld. Everything the Form 4 actually asserts — who, what role, how many shares, which dates,
 * and the link to the filing — survives untouched, because all of it is still true.
 *
 * ⚠️ WHAT IS WITHHELD IS A PRODUCT OF THE TWO DISAGREEING NUMBERS, WHICH IS WHY BOTH GO. `value` is
 * shares × price, so a price that cannot be right makes the value wrong too; publishing the price
 * alone would just move the misstatement one column left. The share count is NOT a product of
 * either and stays.
 */
function insiderTrade(row) {
  // ⚠️ valueIsIrreconcilable TAKES THE ACTION, and leaving it out was this rule's worst bug. Only an
  // open-market purchase or sale is transacted at a market price; an option exercise is struck at
  // terms set years earlier, so Musk's 303,960,630 Tesla options at a $23.34 strike against a
  // $404.66 close is a 0.06x ratio and $7.09bn genuinely paid. A price-only test withheld it.
  //
  // ⚠️ AND IT IS THE POSITIVE PREDICATE, NOT !reconciles. The price comparison is three-valued and
  // the negation of "unknown" is not "bad": a filing that states no price, or a ticker we hold no
  // licensed close for, must publish exactly what it did before this gate existed.
  const irreconcilable = valueIsIrreconcilable(row.action, row.price_per_share, row.ref_close);
  return {
    transactionDate: ymd(row.transaction_date),
    filedDate: ymd(row.filing_date),
    person: str(row.executive),
    role: str(row.title),
    action: str(row.action),
    shares: num(row.shares),
    pricePerShare: irreconcilable ? null : num(row.price_per_share),
    value: irreconcilable ? null : num(row.total_value),
    // ⚠️ A FLAG, NOT A SILENT null. `value: null` already happens for a filing that states no price
    // at all, and a reader — or a template — cannot tell those two apart. This says which it is, so
    // the page can print the reason instead of an empty cell.
    valueWithheld: irreconcilable,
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
  const buys = int(row.buys) ?? 0;
  const sells = int(row.sells) ?? 0;
  return {
    windowDays,
    trades,
    buys,
    sells,
    // ⚠️ THE THIRD BUCKET, PUBLISHED RATHER THAN LEFT TO SUBTRACTION. Rafael Holdings files four
    // Form 4 transactions in the window of which NONE is a purchase or a sale — all four are
    // grants, option exercises or gifts. "4 transactions, 0 buys, 0 sells" reads as a fault in us;
    // "4 transactions: 0 purchases, 0 sales, 4 grants, exercises or gifts" is the same three
    // numbers and the actual answer. Apple's window is 61, 0 and 41, so twenty of those are here.
    other: Math.max(0, trades - buys - sells),
    netValue: num(row.net),
    // ⚠️ HOW MANY FILINGS THE NET LEAVES OUT, AND IT HAS TO TRAVEL WITH THE NET. The counts above
    // include every filing in the window; the sum excludes those whose stated price this security's
    // own closing price contradicts. Without this number the two disagree in public and nothing
    // says why — "4 purchases" over a net that three of them account for. Zero on almost every
    // ticker, which is the point: it is the exception that needs a sentence, not the rule.
    netValueExcludedFilings: int(row.value_withheld) ?? 0,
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
function institutionsOf(row, servableShares, { capWithheld = false } = {}) {
  if (!row) return null;
  const holders = int(row.filer_count);
  if (!holders) return null;
  const shares = num(row.inst_shares);
  const rollupDenominator = num(row.shares_out);
  /**
   * ⚠️ THE PERCENTAGE IS PUBLISHED ONLY WHERE ITS DENOMINATOR IS A SHARE COUNT WE MAY SERVE.
   *
   * MEASURED: 3,737 of 8,697 published ownership percentages — 43% — divide a 13F sum by a
   * screener_meta share count whose `source` is NULL. NULL means UNKNOWN, every one of those rows
   * predates the provenance audit, and every one of them was Polygon-derived; the licensing gate
   * refuses to SERVE them, and /api/ticker and the fundamentals read above both honour that. The
   * rollup's own denominator is `coalesce(sm.shares_out, tf.outstanding_shares)` with no source
   * clause at all, so the quotient carried the unservable value out through a derivation. VOO is
   * one: 1,487,789,042 shares, source NULL, last written 2026-09-25.
   *
   * That is the write-gate-is-not-a-read-gate shape exactly — a provider's rows stay readable
   * through any path that nobody gated, and a DERIVED value is a path. So the test here is not
   * "is there a denominator" but "is the denominator the one we are cleared to publish": the
   * rollup's shares_out must equal the share count read under the licensing clause.
   *
   * ⚠️ AND THE 13F FACTS SURVIVE THE SUPPRESSION. Manager count, shares held, value and the quarter
   * are Form 13F facts from SEC filings and are published either way. What is withheld is one
   * ratio, and the page says why rather than leaving a gap.
   */
  const denominatorIsServable = rollupDenominator !== null && servableShares !== null
    && servableShares !== undefined && Math.round(rollupDenominator) === Math.round(servableShares);
  const sharesOutstanding = denominatorIsServable ? rollupDenominator : null;
  const ownershipPercent = denominatorIsServable ? num(row.ownership_pct) : null;
  return {
    asOfQuarter: ymd(row.as_of_quarter),
    holders,
    shares,
    value: num(row.inst_value),
    // ⚠️ THE QUOTIENT AND ITS DENOMINATOR ARE PUBLISHED TOGETHER OR NOT AT ALL.
    //
    // The rollup already refuses a ratio whose denominator one single reported position exceeds —
    // that is arithmetic, not a threshold, and it withholds shares_out with it for the stated
    // reason that publishing a denominator beside a suppressed quotient just invites the reader to
    // divide it themselves. The mirror of that rule belongs here: a percentage with no visible
    // denominator is a number nobody can check, and this page was publishing exactly that.
    //
    // ⚠️ AND CROSSING 100% IS NOT CLAMPED, DELIBERATELY. Two managers sharing voting authority over
    // the same shares both report them, so 13F sums legitimately exceed the share count; 1,652 of
    // 8,697 published ratios are above 100% on a denominator that survives the impossibility test.
    // Capping them at 100% would publish a number no filing supports. What the page does instead is
    // show both inputs and say what the figure is — see institutionsNote() in ticker-research.mjs.
    ownershipPercent,
    ownershipDenominator: sharesOutstanding,
    // Why there is no percentage, when there is none and there are holdings to divide. The page
    // prints a reason rather than an empty row; null when the ratio is published.
    ownershipUnavailable: ownershipPercent === null && shares !== null
      ? (rollupDenominator === null
        ? 'no-denominator'      // the rollup withheld it: a single position exceeds the share count
        : 'denominator-not-servable')
      : null,
    // ⚠️ A SEPARATE FLAG, NOT A VARIANT OF THE ONE ABOVE. `ownershipUnavailable` explains a missing
    // RATIO; this explains a missing CAPITALISATION, and on these pages the ratio is present. They
    // co-occur freely and folding them together would force the page to tell one of two truths.
    // True when the 13F total disproved the share count the capitalisation rested on.
    marketCapWithheld: capWithheld,
    // When the rollup was built. The holdings ingest runs hourly and this rollup rebuilds every six
    // hours, so a manager count can be up to one rebuild behind the filings — which is a fact about
    // our pipeline and is stated as one rather than left for a reader to discover.
    builtAt: iso(row.updated_at),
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
  const event = verifiedFiling(row);
  return { reportDate, filedAt: iso(row.filed_at), items: itemCodes(row.items), filingUrl, ...(event ? {eventPath:event.path} : {}) };
}

/**
 * One other security carrying the same classification. THREE FIELDS, and the third is only the
 * ordering made visible.
 *
 * ⚠️ NO PRICE, NO RETURN, NO SCORE AND NOTHING ABOUT THIS COMPANY'S RELATIONSHIP TO THE ONE WHOSE
 * PAGE IT APPEARS ON. The link exists because our classification says both are in the same
 * industry; publishing a performance figure beside it would turn a classification into an implied
 * comparison, which is a claim the classification cannot support.
 */
function peerItem(row) {
  const symbol = str(row.ticker);
  const companyName = str(row.company);
  if (!symbol || !companyName) return null;
  return { symbol, companyName, marketCap: num(row.market_cap) };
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
  // ⚠️ IDENTITY IS BUILT FIRST BECAUSE THE 13F RATIO DEPENDS ON IT. identityOf applies both gates
  // on the share count — the licensing one in the query and the credibility one here — and the
  // institutional percentage may only be published against the figure that survives both. Building
  // it inline in the return object would have left institutionsOf with nothing to check against.
  const identityRaw = identityOf(symbol, raw.identity, raw.master, raw.meta);
  /**
   * ⚠️ THE 13F TOTAL IS ALSO A TEST OF THE SHARE COUNT — BUT ONLY THE CAPITALISATION IS WITHHELD.
   *
   * The ratio and the capitalisation are two different publishing decisions and the first draft of
   * this guard wrongly treated them as one.
   *
   *   THE RATIO STAYS. It is shown with BOTH of its inputs — "732.24% of the 122,530,193 shares
   *   outstanding in our data" — and a note saying it is not a verified ownership share. A reader
   *   can see the arithmetic and judge it. That is a deliberate, documented choice (see the
   *   13f-over-100 note) and it is the right one; nothing here caps, hides or adjusts it.
   *
   *   THE CAPITALISATION GOES. It is ONE number with no visible inputs, and nothing on the face of
   *   it tells a reader it was derived from a share count the ratio has just shown to be partial.
   *   /ticker/MA reports 122,530,193 shares outstanding while 13F filers report 897,221,132 — so
   *   the published capitalisation is off by roughly seven times, and reads as a fact.
   *
   * ⚠️ THE COUNT ITSELF ALSO STAYS, for the same reason the ratio does: it is the ratio's
   * denominator, and the rule one screen down is that a percentage is never published without it.
   * Withholding it to protect the capitalisation would break the figure that is honest.
   *
   * So `identityRaw.sharesOutstanding` — not the suppressed copy — is what institutionsOf divides
   * by. See MAX_EXPLAINABLE_OWNERSHIP_RATIO for the measurement behind the threshold.
   */
  const shareCountContradicted = shareCountIsContradicted(
    identityRaw?.sharesOutstanding ?? null,
    num(raw.institutions?.inst_shares),
  );
  const identity = identityRaw && shareCountContradicted
    ? { ...identityRaw, marketCap: null }
    : identityRaw;
  const institutions = institutionsOf(raw.institutions, identityRaw?.sharesOutstanding ?? null,
    { capWithheld: shareCountContradicted });
  const shortInterest = shortInterestOf(raw.shortInterest);
  const market = marketOf(raw.candle);
  const performance = performanceOf(raw.history, raw.priceQuality);
  const fundamentals = fundamentalsOf(raw.fundamentals);
  // ⚠️ AFTER market, BECAUSE THE YIELD NEEDS THE LICENSED CLOSE. Both inputs are already gated, so
  // the quotient is too — see dividendOf.
  const dividend = dividendOf(raw.meta, raw.candle);
  const peers = (raw.peers || []).map(peerItem).filter(Boolean);

  return {
    symbol,
    identity,
    market,
    // Dated completed-session comparisons and the window range. Never a quote; see the five rules
    // above performanceOf.
    performance,
    // One TTM window of filed facts, with the period they describe. Null unless a servable,
    // SEC-sourced row carries at least one of them.
    fundamentals,
    // The declared annual rate per share and, where a licensed close supports one, the yield.
    // Null for the 5,244 symbols whose dividend sits on an unservable row and for every symbol
    // that declares none.
    dividend,
    insiders: { recent: insiders, window: insiderWindow(raw.insiderSummary, raw.insiderWindowDays ?? 180) },
    congress: { recent: congress },
    institutions,
    news: { recent: news },
    filings: { recent: filings },
    shortInterest,
    // Other securities our classification places in the same industry. A link graph, not a peer
    // group — see peerItem.
    peers,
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
      // ⚠️ NOT ADDED TO INDEX_DATASETS, AND THAT IS DELIBERATE. Both of these exist for a large
      // majority of the universe — a close is held for 14,489 symbols — so counting either toward
      // indexability would reinstate exactly the thin corpus the rule excludes. They are here
      // because the page needs to know whether to draw a section, which is a different question.
      performance: performance ? performance.changes.length : 0,
      fundamentals: fundamentals ? 1 : 0,
      peers: peers.length,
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
  // A verified named screener stock/ADR has its own public identity and coverage profile, even
  // before a first observed disclosure. This is not a price-only or broad known-symbol bypass.
  if (eligibility.equityProfile === true) return true;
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
    equityProfile: !!equityProfileFromView(view),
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
