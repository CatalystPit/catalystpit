// ── THE INSIDER READ, DEFINED ONCE ─────────────────────────────────────────
//
// ⚠️ MOVED OUT OF /api/insiders BECAUSE THE SERVER NOW RENDERS THAT ROOM TOO.
//
// These four predicates and the row-view registry decided what /api/insiders would serve, and they
// lived inside the route — which was correct while a browser fetch was the only way to reach them.
// app/insiders/page.jsx now renders the room's first screen at generation time, so "which Form 4
// rows may be shown, in what order" is asked from two places. Two copies of a predicate like
// NOT_SUPERSEDED is how a retracted filing comes back: one caller is fixed and the other is not.
//
// So the RULES live here and both callers import them. What stays in the route is its own filter
// layer — fifteen optional query parameters that belong to a request, not to a page.
//
// ⚠️ NOTHING IN THIS FILE CHANGED ITS MEANING IN THE MOVE. Same SQL, same view configs, same
// enrichment, same comments. verify-rooms-ssr asserts the route no longer defines its own copy.
import { db } from './db';
import { insiderTrades } from './schema';
import { and, or, eq, gt, gte, ilike, inArray, desc, sql } from 'drizzle-orm';
import { ownershipChangePct as ownPctShared } from './insider-format';
// The cluster aggregate sums dollars, so it answers to the same rule the ticker pages do — one
// threshold, imported, never retyped. See insiderClusterBuys at the foot of this file.
import { MAX_RECONCILABLE_PRICE_RATIO } from './insider-price-sanity.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from './licensing/providers.mjs';

// ⚠️ A ROW WHOSE TICKER IS NOT A SYMBOL MUST NOT LEAVE THIS QUERY.
//
// /api/insiders was serving "NONE · $9.8M · 5C Lending Partners Corp · LIBERTY MUTUAL HOLDING Co
// INC." — the exact row, by accession, that the security master was written about after it reached
// the homepage. Every other ticker-facing surface gates on isRenderableTicker; this one never did,
// so the one list whose entire subject is insider filings was also the one still showing the
// unusable ones.
//
// The ingest gate added to /api/refresh stops new rows arriving, but rows already in the table
// outlive it, so the read needs its own guard. This is the SQL twin of isIngestableTicker in
// lib/security-identity.mjs, deliberately matching the standard the table now admits rather than
// the stricter card rule: the card rule would additionally hide AXIA3 (391 rows), BRK.A and NYT.A
// from the list, which is a product decision, not a dirt fix.
//
// It filters the READ. Nothing is deleted here, and a row hidden by this predicate is still in the
// table with its accession and CIK intact.
export const TICKER_IS_A_SYMBOL = sql`${insiderTrades.ticker} is not null
  and trim(${insiderTrades.ticker}) <> ''
  and length(trim(${insiderTrades.ticker})) <= 10
  and upper(trim(${insiderTrades.ticker})) not in
    ('NONE','NULL','N/A','UNKNOWN','UNDEFINED','NIL','TBD','ERROR','MISSING','PLACEHOLDER')
  and upper(trim(${insiderTrades.ticker})) ~ '^[A-Z][A-Z0-9]*([.-][A-Z0-9]+)*$'`;

// ⚠️ A FILING THE FILER HAS ALREADY RETRACTED MUST NOT LEAVE THIS QUERY EITHER.
//
// The Form 4/A work populated superseded_by on 1,591 rows and added the guard to eight consumers.
// /api/insiders was not one of them — the single most insider-centric surface in the product — so
// it still served the version a 4/A was filed to correct. In production the `top` view, which
// sorts by value descending, had as its #1 row:
//
//   MYNZ  BUY  643,850 shares @ $402,000  =  $258,827,700,000
//
// The filer had mistyped the price and corrected it the same week to 685,000 @ $1.51 ($1.03M). Our
// lineage caught the amendment and marked the original superseded; the response even carried
// supersededBy back to the client. Nothing read it, so a $258 billion insider purchase that never
// happened was the headline number on the page.
//
// ⚠️ THE SUPERSESSION HALF ONLY, NOT `is_amendment is not true` AS WELL. ticker-seo and
// x-reply-context pair both predicates because they quote a short digest and a restatement there
// reads as a second event. This is the transaction LIST, and pairing both would drop the amendment
// too — hiding MYNZ's real $1.03M purchase along with the phantom one. Excluding only superseded
// rows leaves exactly one version of every filing: the original when it was never amended, the
// correction when it was. That is the lossless reading of the same canonical rule.
export const NOT_SUPERSEDED = sql`insider_trades.superseded_by IS NULL`;

export const WINDOW_DAYS = { '7d': 7, '30d': 30, '90d': 90 };

export const ROW_VIEWS = {
  latest: {
    // Open-market only (P/S). Awards, gifts, tax-withholding, option exercises etc. are NOT trades —
    // they only surface here as 'all' or in an insider NAME search (labeled).
    where: inArray(insiderTrades.action, ['BUY', 'SELL']),
    orderBy: [desc(insiderTrades.filingDate), desc(insiderTrades.id)],
  },
  all: {
    // Raw firehose — EVERY Form 4 of every type (award/gift/tax/exercise/buy/sell), newest first.
    where: null,
    orderBy: [desc(insiderTrades.filingDate), desc(insiderTrades.id)],
  },
  buying: {
    where: eq(insiderTrades.action, 'BUY'),
    orderBy: [desc(insiderTrades.filingDate), desc(insiderTrades.totalValue)],
  },
  selling: {
    where: eq(insiderTrades.action, 'SELL'),
    orderBy: [desc(insiderTrades.filingDate), desc(insiderTrades.totalValue)],
  },
  ceo: {
    where: and(
      eq(insiderTrades.action, 'BUY'),
      or(ilike(insiderTrades.title, '%chief executive%'), ilike(insiderTrades.title, '%CEO%')),
    ),
    orderBy: [desc(insiderTrades.filingDate), desc(insiderTrades.totalValue)],
  },
  top: {
    where: and(inArray(insiderTrades.action, ['BUY', 'SELL']), gt(insiderTrades.totalValue, 0)),
    orderBy: [desc(insiderTrades.totalValue)],
  },
  significant: {
    // P or S and value ≥ $1M, OR an open-market buy ≥ $100k. Excludes OTHER grants.
    where: or(
      and(inArray(insiderTrades.action, ['BUY', 'SELL']), gte(insiderTrades.totalValue, 1000000)),
      and(eq(insiderTrades.action, 'BUY'), gte(insiderTrades.totalValue, 100000)),
    ),
    orderBy: [desc(insiderTrades.filingDate), desc(insiderTrades.totalValue)],
  },
  transactions: {
    where: inArray(insiderTrades.action, ['BUY', 'SELL']),
    orderBy: [desc(insiderTrades.filingDate), desc(insiderTrades.totalValue)],
  },
};

export function parseTags(v) {
  if (!v) return [];
  try { const a = JSON.parse(v); return Array.isArray(a) ? a.slice(0, 6) : []; } catch { return []; }
}

export async function enrichRows(rows) {
  // Canonical calc lives in lib/insider-format; this route no longer keeps its own copy.
  const shaped = rows.map((r) => ({ ...r,
    ceoCfo: /chief executive|\bCEO\b|chief financial|\bCFO\b/i.test(r.title || ''),
    openMarket: r.transactionCode === 'P' || r.transactionCode === 'S',
    // Unrounded on the wire. Rounding here threw away the sub-1% precision the shared
    // formatter needs, and left every consumer to invent its own rounding.
    ownershipChangePct: ownPctShared(r),
    // Conviction reaches the client as score + band + approved tags ONLY. The engine,
    // its weights and every intermediate factor stay server-side (lib/conviction.server.js).
    conviction: r.conviction == null ? null : Math.round(r.conviction),
    convictionBand: r.convictionBand ?? null,
    convictionTags: parseTags(r.convictionTags),
    // Prefer the precomputed context; these were a per-request history query before,
    // which is exactly the multi-year lookup that should never run per row.
    firstOpenMarketBuy: r.isFirstOmBuy === true,
    monthsSincePriorBuy: r.monthsSincePrevBuy == null ? null : Math.round(r.monthsSincePrevBuy),
  }));
  // Fallback only for rows the context job has not reached yet (it runs after each
  // backfill chunk). Once ctx_computed_at is set everywhere this does no work at all.
  const pRows = shaped.filter((r) => r.transactionCode === 'P' && r.ctxComputedAt == null);
  if (pRows.length) {
    const tks = [...new Set(pRows.map((r) => r.ticker))], exs = [...new Set(pRows.map((r) => r.executive))];
    const hist = await db.select({ executive: insiderTrades.executive, ticker: insiderTrades.ticker, date: insiderTrades.transactionDate })
      .from(insiderTrades).where(and(eq(insiderTrades.transactionCode, 'P'), inArray(insiderTrades.ticker, tks), inArray(insiderTrades.executive, exs), NOT_SUPERSEDED));
    const byKey = new Map();
    for (const h of hist) { const k = `${h.executive}|${h.ticker}`; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(h.date); }
    for (const r of pRows) {
      const prior = (byKey.get(`${r.executive}|${r.ticker}`) || []).filter((d) => d && d < r.transactionDate);
      r.firstOpenMarketBuy = prior.length === 0;
      if (prior.length) { const last = prior.sort().pop(); r.monthsSincePriorBuy = Math.max(0, Math.round((new Date(r.transactionDate) - new Date(last)) / (30 * 86400000))); }
    }
  }
  return shaped;
}

/**
 * The room's FIRST SCREEN: one unfiltered page of a row view, enriched, plus the matching total.
 *
 * ⚠️ THIS IS THE ROUTE'S OWN DEFAULT PATH WITH NO FILTERS APPLIED, NOT A SECOND INTERPRETATION.
 * InsidersClient's first fetch carries no filter at all — view 'latest', page 0 — so the shape it
 * renders first is exactly this. The three guards (view config, symbol predicate, supersede
 * predicate) and the enrichment are the SAME objects the route uses, imported above, so there is
 * nothing here for a future change to one of them to miss.
 *
 * ⚠️ cutoff IS THE CALLER'S DECISION AND IT IS NOT OPTIONAL IN PRACTICE. Pass the value of
 * eodCutoffIso(tier). A server-rendered public page passes the FREE cutoff, because shared HTML is
 * read by everyone; the route passes the caller's own. Freshness is what Pro buys, and it is
 * enforced here on inserted_at — the column that records when WE processed a filing — never on
 * filing_date, which is the SEC's date and says nothing about our ingest.
 *
 * @param {object}  o
 * @param {string}  [o.view='latest']  a key of ROW_VIEWS
 * @param {?string} o.cutoff           ISO instant, or null for no freshness limit
 * @param {number}  [o.page=0]
 * @param {number}  [o.pageSize=50]    matches the route's own default
 * @returns {Promise<{view: string, trades: object[], page: number, pageSize: number, total: number}>}
 */
export async function insiderRoomRows({ view = 'latest', cutoff = null, page = 0, pageSize = 50 } = {}) {
  const resolvedView = ROW_VIEWS[view] ? view : 'latest';
  const cfg = ROW_VIEWS[resolvedView];
  const conds = [TICKER_IS_A_SYMBOL, NOT_SUPERSEDED];
  if (cfg.where) conds.push(cfg.where);
  if (cutoff) conds.push(sql`${insiderTrades.insertedAt} <= ${cutoff}::timestamptz`);
  const whereClause = and(...conds);

  const [rows, counted] = await Promise.all([
    db.select().from(insiderTrades).where(whereClause)
      .orderBy(...cfg.orderBy).limit(pageSize).offset(page * pageSize),
    db.select({ n: sql`count(*)`.mapWith(Number) }).from(insiderTrades).where(whereClause),
  ]);
  return {
    view: resolvedView,
    trades: await enrichRows(rows),
    page,
    pageSize,
    total: counted?.[0]?.n ?? rows.length,
  };
}

// ── /insiders cluster buys, DEFINED ONCE FOR THE API AND THE PAGE ──────────
//
// ⚠️ MOVED OUT OF /api/insiders FOR THE REASON AT THE TOP OF THIS FILE, and then corrected in five
// ways. The old version lived in the route as `clusterBuys()` and was reachable only as client
// state at /insiders: no URL, no server-rendered HTML, no title. It is the dataset competitors put
// behind paywalls -- insiderscreener.com gates cluster_buys above its Plus tier and GuruFocus makes
// it premium -- and ours was invisible to a crawler.
//
// What the old query got wrong, each measured against production:
//
//   1. IT SUMMED total_value WITH NO PRICE CHECK, so it inherited the whole defect fixed in
//      insider-price-sanity.mjs. Within the clusters this actually publishes, 9 filings on 3
//      tickers state a price irreconcilable with our own close.
//   2. IT COUNTED DERIVATIVES. Wynn Resorts' "insider buying" is written call options whose price
//      is a PREMIUM ($3.72-$7.36) and not a share price ($82.85). 596 such BUY/SELL filings exist
//      across 84 tickers.
//   3. IT HAD NO UPPER DATE BOUND. One open-market BUY row is dated 2026-12-24, in the future.
//   4. IT ADMITTED AMENDMENTS. NOT_SUPERSEDED alone leaves a 4/A's original in when the amendment
//      has not yet been linked, and a cluster counts DISTINCT PEOPLE, so one filer lands twice.
//   5. IT COUNTED DISTINCT executive, A NAME. owner_cik identifies the person; the name is a label
//      that can be spelled more than one way. ⚠️ THIS CHANGES NOTHING TODAY -- measured, the two
//      agree on every current cluster and no CIK carries two spellings -- so it is robustness, not
//      a fix, and is recorded as such rather than claimed as one.
//
// ── ⚠️ WHY THE ORDER IS INSIDERS AND NOT DOLLARS ───────────────────────────
//
// Because a dollar total cannot order these rows honestly, and the cluster count can. Measured over
// the 30-day window, inside the clusters that reach three distinct insiders:
//
//     reconciled with our close    688 filings   98 tickers   $209,172,951
//     irreconcilable (>10x)          9 filings    3 tickers        $446,272
//     between 2x and 10x            44 filings    4 tickers        $970,696
//     NO LICENSED CLOSE AT ALL       3 filings    1 ticker      $54,875,014
//
// That last line is the decisive one. All three rows are Windward Bio Group (WWB): three directors
// buying 1,176,471 / 1,176,471 / 875,000 shares at a uniform $17.00 on a single date, for a
// security we hold no price history for whatsoever. Ordered by dollars, that is the number one
// entry on the page -- and a uniform round price across three buyers on one day is the shape of a
// private placement, not of three people deciding independently to buy at the market. We cannot
// PROVE that from the filings, and we do not assert it. What we can state is exactly what we know:
// there is no licensed close to check it against.
//
// So dollars never decide the ordering. Distinct insiders do, which is the definition of a cluster
// and is immune to currency, unit and price defects alike. The 2x-10x band is left in the total on
// purpose: those rows are almost entirely PREFERRED lines (GAM's 5.95% preferred, BHR's Series B
// and D) priced against the common stock our candle tracks, plus Taiwan Semiconductor's officers
// filing the local 2330.TW line in TWD at a 0.19 ratio. Real instruments, legitimately priced
// differently, and 0.37% of the total.
//
// ⚠️ AND UNKNOWN IS HANDLED DIFFERENTLY HERE THAN ON A TICKER PAGE, DELIBERATELY. The predicate is
// the same one, single-sourced and three-valued; the POLICY on its null differs because the
// question differs. A ticker page's net describes one security, so an unpriceable row keeps
// counting rather than blanking the net for every ticker outside the licensed candle set. This page
// RANKS securities against each other, so a row that cannot be priced cannot be compared with one
// that can -- it is counted, disclosed, and kept out of the total.

/** Distinct insiders needed before a group of purchases is a cluster. The common convention. */
export const CLUSTER_MIN_INSIDERS = 3;
/** The lookback, in days. Also the convention, and what the UI has always said: "3+ insiders · 30d". */
export const CLUSTER_WINDOW_DAYS = 30;
/** How many clusters the page and the API publish. */
export const CLUSTER_LIMIT = 50;

/**
 * Issuers where at least CLUSTER_MIN_INSIDERS distinct people filed open-market purchases inside
 * CLUSTER_WINDOW_DAYS, newest window first by insider count.
 *
 * Each row carries its own accounting, because a total that silently omits filings is its own
 * misstatement:
 *   insiders        distinct people, by CIK
 *   filings         Form 4 transaction rows behind them
 *   reconciledValue dollars from filings whose stated price agrees with our licensed close
 *   valueWithheld   filings whose stated price is irreconcilable with it
 *   unpricedFilings filings for a security we hold no licensed close for
 *
 * @returns {Promise<{view: string, windowDays: number, minInsiders: number, clusters: object[]}>}
 */
export async function insiderClusterBuys() {
  const res = await db.execute(sql`
    with window_buys as (
      -- ⚠️ THE TABLE IS NOT ALIASED, AND THAT IS NOT A STYLE CHOICE. The first version of this
      -- query wrote: from insider_trades t -- and failed on production with a 500: the two imported
      -- predicates reference the table by its real name — NOT_SUPERSEDED is literally
      -- "insider_trades.superseded_by IS NULL", and TICKER_IS_A_SYMBOL renders through drizzle as
      -- "insider_trades"."ticker" — so under an alias neither resolves. Re-expressing them against
      -- the alias t would have been the second copy of a predicate this whole file exists to prevent, so
      -- the alias goes instead.
      select insider_trades.ticker, insider_trades.company, insider_trades.executive,
             insider_trades.owner_cik, insider_trades.title, insider_trades.total_value,
             insider_trades.price_per_share, insider_trades.transaction_date,
             ref.close as ref_close
        from insider_trades
        -- left join: no licensed close must not delete the filing, only its contribution.
        left join lateral (
          select c.close from ticker_daily_candles c
           where c.ticker = insider_trades.ticker
             and c.source = any(${sql.raw(LICENSED_CANDLE_SOURCES_SQL)})
             and c.date <= insider_trades.transaction_date and c.close > 0
           order by c.date desc limit 1
        ) ref on true
       where insider_trades.action = 'BUY'
         -- A written call option's price is a premium, not a share price. See note 2 above.
         and insider_trades.is_derivative is not true
         -- Both halves, or an unlinked 4/A counts its filer twice. See note 4.
         and insider_trades.is_amendment is not true
         and ${NOT_SUPERSEDED}
         and ${TICKER_IS_A_SYMBOL}
         and insider_trades.transaction_date
               >= current_date - ${sql.raw(String(CLUSTER_WINDOW_DAYS))}
         -- See note 3: one BUY row is dated 2026-12-24.
         and insider_trades.transaction_date <= current_date
    ),
    priced as (
      select w.*,
             case
               when w.price_per_share > 0 and w.ref_close > 0
                 and (w.price_per_share / w.ref_close > ${sql.raw(String(MAX_RECONCILABLE_PRICE_RATIO))}
                      or w.price_per_share / w.ref_close
                         < 1.0 / ${sql.raw(String(MAX_RECONCILABLE_PRICE_RATIO))})
                 then 'irreconcilable'
               when w.price_per_share > 0 and w.ref_close > 0 then 'reconciled'
               else 'unpriced'
             end as price_state
        from window_buys w
    )
    select ticker,
           max(company)                                                  as company,
           count(distinct coalesce(owner_cik, executive))::int           as insiders,
           count(*)::int                                                 as filings,
           sum(case when price_state = 'reconciled' then total_value else 0 end) as reconciled_value,
           count(*) filter (where price_state = 'irreconcilable')::int    as value_withheld,
           count(*) filter (where price_state = 'unpriced')::int          as unpriced_filings,
           min(transaction_date)                                         as first_buy,
           max(transaction_date)                                         as last_buy,
           -- ⚠️ HOW MANY ISSUERS QUALIFY IN TOTAL, NOT HOW MANY ARE RETURNED. A window function is
           -- evaluated after HAVING and before LIMIT, so this is the full qualifying count while the
           -- rows themselves stay capped at CLUSTER_LIMIT. Without it the page can only report the
           -- number it happens to show, and "50 companies" would be the cap talking, not the market.
           -- Parenthesised before the cast: count(*) over ()::int casts the empty window frame,
           -- not the count.
           (count(*) over ())::int                                       as qualifying
      from priced
     group by ticker
    having count(distinct coalesce(owner_cik, executive))
             >= ${sql.raw(String(CLUSTER_MIN_INSIDERS))}
     -- ⚠️ INSIDERS FIRST, DOLLARS ONLY AS A TIEBREAK. See the note above: ordering by dollars puts a
     -- $54.9m cluster we hold no price series for at the top of the page.
     order by count(distinct coalesce(owner_cik, executive)) desc,
              sum(case when price_state = 'reconciled' then total_value else 0 end) desc nulls last,
              ticker asc
     limit ${sql.raw(String(CLUSTER_LIMIT))}
  `);
  const rows = res.rows ?? res;
  return {
    view: 'cluster_buys',
    windowDays: CLUSTER_WINDOW_DAYS,
    minInsiders: CLUSTER_MIN_INSIDERS,
    limit: CLUSTER_LIMIT,
    // Zero rows means zero qualifying issuers, which is a real answer and not a missing one.
    qualifying: rows.length ? (Number(rows[0].qualifying) || rows.length) : 0,
    clusters: rows.map((r) => ({
      ticker: r.ticker,
      company: r.company ?? null,
      buyers: Number(r.insiders) || 0,
      trades: Number(r.filings) || 0,
      // ⚠️ NAMED FOR WHAT IT IS. The old payload called this `totalValue`, which claimed to be every
      // filing's dollars; it is the dollars we can stand behind, and the two counts beside it say
      // what is not in here.
      reconciledValue: r.reconciled_value == null ? null : Number(r.reconciled_value),
      valueWithheld: Number(r.value_withheld) || 0,
      unpricedFilings: Number(r.unpriced_filings) || 0,
      firstBuy: r.first_buy ? String(r.first_buy).slice(0, 10) : null,
      lastBuy: r.last_buy ? String(r.last_buy).slice(0, 10) : null,
    })),
  };
}
