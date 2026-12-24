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
import { db } from './db.js';
import { insiderTrades } from './schema.js';
import { and, or, eq, gt, gte, ilike, inArray, desc, sql } from 'drizzle-orm';
import { ownershipChangePct as ownPctShared } from './insider-format.js';
// The cluster aggregate sums dollars, so it answers to the same rule the ticker pages do — one
// threshold, imported, never retyped. See insiderClusterBuys at the foot of this file.
import { MAX_RECONCILABLE_PRICE_RATIO } from './insider-price-sanity.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from './licensing/providers.mjs';
// ⚠️ THE ROLE RULE IS ONE RULE RUN BY TWO ENGINES. These are the pattern SOURCES, bound into
// Postgres as parameters below and compiled with new RegExp(src, 'i') inside the module itself.
// Not two regexes that look alike -- the same strings, so there is nothing here to drift.
// verify-insider-officer-role compares the two engines over every distinct title in the table.
import {
  CEO_TITLE_RE_SRC, CFO_TITLE_RE_SRC, FORMER_TITLE_RE_SRC,
  UNIT_WORD_RE_SRC, ROLE_OF_RE_SRC, ISSUER_SCOPE_RE_SRC,
} from './insider-officer-role.mjs';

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
           -- ⚠️ NULL WHEN NOTHING RECONCILES, NOT 0. The view already refuses to print a zero here,
           -- so the page was never wrong; the PAYLOAD was, and /api/insiders serves it to callers
           -- that have no such guard. SelectQuote (SLQT) is the live case: five insiders, six
           -- filings, all six irreconcilable, $446,271 stated and nothing we can stand behind. A 0
           -- there reads as "they bought nothing", which is the opposite of what happened.
           case when count(*) filter (where price_state = 'reconciled') = 0 then null
                else sum(case when price_state = 'reconciled' then total_value else 0 end)
           end                                                            as reconciled_value,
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
     --
     -- ⚠️ AND THE TIEBREAK KEEPS THE RAW SUM, DELIBERATELY, rather than the nulled column above.
     -- They sort identically -- 0 and NULLS LAST both land at the end -- so the published order
     -- does not move when the payload stops saying 0. Making the payload honest was not a licence
     -- to reorder a page that is already indexed.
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

// ── /insiders/ceo-cfo-buying: WHAT THE SITTING CEO AND CFO ACTUALLY BOUGHT ──
//
// ⚠️ THIS IS AN AGGREGATE BECAUSE THAT IS THE RIGHT SHAPE FOR A CRAWLED PAGE -- NOT BECAUSE THE
// ROW FEED IS GATED.
//
// The first version of this note said /api/insiders "serves a signed-out caller its first ten rows
// and a lockedCount", and built the whole design on not trading that access control for traffic.
// IT WAS FALSE. The row limit was removed on purpose long ago (Free is the full paginated EOD
// research product; what Pro buys is freshness), and the removal left an unreachable preview branch
// behind three comments that went on describing it. The live probe asked production for
// view=ceo and got 50 rows and no lockedCount, which is how the claim was caught -- by a check, not
// by a reader. The dead branch is gone and route.js now says what it does.
//
// The reason that survives is the one that was always doing the work: /insiders has had a 'ceo'
// CATEGORY for months (ROW_VIEWS.ceo, above) and it is CLIENT STATE. Clicking it moves a React
// variable and fetches JSON; the URL never changes. A JSON endpoint is not an indexable page. So
// what a search engine can see of "CEO and CFO activity" is nothing at all, and the object worth
// publishing is one row per ISSUER -- no per-filing shares, price or value, no pagination, no
// filters -- the same public-aggregate shape /api/insiders already serves as pulse, heatmap,
// notable, cluster_buys and trends.
//
// ⚠️ AND IT CORRECTS THE CATEGORY IT REPLACES. ROW_VIEWS.ceo is
//
//     action = BUY and (title ilike '%chief executive%' or title ilike '%CEO%')
//
// which is wrong in four ways that insider-officer-role.mjs measures and fixes: it matches
// "E.V.P. - ChoiceOne Bank (Sub.)" on the substring CEO, counts a FORMER chief executive as the
// chief executive, counts a DIVISION's chief executive as the company's, and has no CFO half at all
// despite the room's own description advertising "CEO and CFO activity". It also admits
// derivatives, amendments and future-dated rows, which is the same list of four the cluster query
// was corrected for. ⚠️ ROW_VIEWS.ceo IS LEFT ALONE HERE ON PURPOSE -- it is a logged-in
// browsing filter with its own UI, and changing what it returns is a product change. What is
// published to the open web is this.
//
// ── WHAT ONE ROW OF THIS PAGE MAY AND MAY NOT CLAIM ────────────────────────
//
// It may claim: this many sitting CEOs and CFOs of this issuer filed open-market purchases in the
// window, on these transaction dates, disclosed on these filing dates, and here are the filings.
//
// It may NOT claim a dollar total that includes a figure we cannot stand behind. The price rule is
// the imported one -- MAX_RECONCILABLE_PRICE_RATIO, never retyped -- and BOTH the share count and
// the dollar total are summed over EXACTLY the rows that pass it. One rule, one set of rows.
//
// ⚠️ SHARES ARE SUMMED UNDER THE PRICE RULE TOO, WHICH IS NOT OBVIOUS. The instinct is that a share
// count cannot be wrong about a price, so it can be summed freely. It can: one of the five defects
// in insider-price-sanity.mjs is an ADS UNIT MISMATCH, where Toyota's officer bought ordinary
// shares and our close is for an ADS worth ten of them. That filing's share count is correct about
// ordinary shares and wrong by a factor of ten about the security this page names. The price ratio
// is the only signal we have that the two are different instruments, so it governs both columns.
//
// ⚠️ AND AN EMPTY SUM IS NULL, NOT ZERO. If every filing for an issuer fails the price rule, the
// dollar total is NULL and the page says the total cannot be stated -- it does not print $0, which
// reads as "they bought nothing". This is live on the cluster page today: SelectQuote (SLQT) has
// five insiders and six filings, all six irreconcilable, $446,271 stated.

/** The lookback. Matches CLUSTER_WINDOW_DAYS so the two insider pages describe the same month. */
export const CEO_CFO_WINDOW_DAYS = 30;
/**
 * How many issuers the page publishes, newest purchase first.
 *
 * ⚠️ IT IS A CAP, NOT THE ANSWER. 269 issuers qualify over the current 30 days, so the page carries
 * the full qualifying count beside the hundred it shows. A reader who is told "100" when the real
 * number is 269 has been given the limit as a finding.
 */
export const CEO_CFO_LIMIT = 100;

/**
 * "This row names a sitting officer of the issuer" -- the two role exclusions, written once.
 *
 * ⚠️ IT APPEARS IN THE QUERY SIX TIMES: once to select the rows that count, and five times inside
 * FILTER clauses that count what the exclusions removed and how far the filers' own officer
 * checkbox agrees. Six copies of a predicate is how a page starts reporting statistics about a
 * different set of rows than the one it publishes.
 */
const SITTING_OFFICER_SQL = sql`former is not true and unit_scoped is not true`;

/**
 * Issuers whose sitting CEO or CFO filed an open-market purchase inside CEO_CFO_WINDOW_DAYS.
 *
 * Ordered by the most recent TRANSACTION date, not by dollars. Two reasons, both load-bearing:
 * recency is the thing no competitor's page has (every SERP observed on 2026-12-04 failed on
 * freshness), and a dollar ordering inherits every price defect -- it is the mistake the cluster
 * page documents at length, where ranking by money puts a $54.9m total we hold no price series for
 * at the top. Dollars are a tiebreak and nothing more.
 *
 * Each row carries its own accounting:
 *   officers         distinct people, by CIK, whose title names a sitting CEO or CFO
 *   purchases        TRANSACTION LINES -- a Form 4 commonly carries several
 *   form4s           distinct Form 4s those lines arrived in
 *   shares/value     summed over the lines that pass the price rule -- NULL if none do
 *   valueWithheld    filings whose stated price is irreconcilable with our licensed close
 *   unpricedFilings  filings for a security we hold no licensed close for
 *   lastBuy          most recent TRANSACTION date  (when the purchase happened)
 *   lastFiled        most recent FILING date       (when the SEC was told)
 *
 * @returns {Promise<object>} view payload; see the page and ROLE EXCLUSIONS below
 */
export async function insiderCeoCfoBuying() {
  const res = await db.execute(sql`
    with window_rows as (
      -- ⚠️ NOT ALIASED. The two imported predicates name the table, so an alias breaks them and
      -- re-expressing them here would be the second copy this file exists to prevent. The cluster
      -- query learned this with a 500 on production.
      select insider_trades.ticker, insider_trades.company, insider_trades.executive,
             insider_trades.owner_cik, insider_trades.title, insider_trades.shares,
             insider_trades.total_value, insider_trades.price_per_share,
             insider_trades.transaction_date, insider_trades.filing_date,
             insider_trades.filing_url, insider_trades.accession, insider_trades.id,
             -- Carried only to be COUNTED, never to gate. See the officer-flag note below.
             insider_trades.is_officer,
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
         -- A written option premium is not a share price.
         and insider_trades.is_derivative is not true
         -- Both halves: an unlinked 4/A would otherwise count its filer twice.
         and insider_trades.is_amendment is not true
         and ${NOT_SUPERSEDED}
         and ${TICKER_IS_A_SYMBOL}
         and insider_trades.transaction_date
               >= current_date - ${sql.raw(String(CEO_CFO_WINDOW_DAYS))}
         -- One open-market BUY row in this table is dated 2026-12-24.
         and insider_trades.transaction_date <= current_date
         -- The role gate, from insider-officer-role.mjs. Bound as PARAMETERS, not interpolated:
         -- these are regular expressions and they stay data.
         and (insider_trades.title ~* ${CEO_TITLE_RE_SRC}
              or insider_trades.title ~* ${CFO_TITLE_RE_SRC})
    ),
    roled as (
      select w.*,
             (w.title ~* ${CEO_TITLE_RE_SRC}) as ceo_mention,
             (w.title ~* ${CFO_TITLE_RE_SRC}) as cfo_mention,
             (w.title ~* ${FORMER_TITLE_RE_SRC}) as former,
             (w.title ~* ${UNIT_WORD_RE_SRC}
              or (w.title ~* ${ROLE_OF_RE_SRC} and w.title !~* ${ISSUER_SCOPE_RE_SRC}))
               as unit_scoped,
             case
               when w.price_per_share > 0 and w.ref_close > 0
                 and (w.price_per_share / w.ref_close
                        > ${sql.raw(String(MAX_RECONCILABLE_PRICE_RATIO))}
                      or w.price_per_share / w.ref_close
                        < 1.0 / ${sql.raw(String(MAX_RECONCILABLE_PRICE_RATIO))})
                 then 'irreconcilable'
               when w.price_per_share > 0 and w.ref_close > 0 then 'reconciled'
               else 'unpriced'
             end as price_state
        from window_rows w
    ),
    counted as (
      select * from roled where ${SITTING_OFFICER_SQL}
    ),
    -- ⚠️ ROLE EXCLUSIONS ARE COUNTED, NOT DISCARDED. A page that drops rows silently is a page
    -- whose totals cannot be checked. Both figures are published as prose on the page, and both
    -- are 0 over the current window -- which is a measurement, not a reason to stop counting.
    --
    -- ⚠️ AND EVERY FIGURE THE PAGE'S PROSE USES IS COMPUTED HERE, not written into the page. The
    -- first draft of the view had "1,289 of 1,357", "all 68" and "776 lines inside 485 Form 4s"
    -- typed into its sentences. All three were true the day they were measured and all three
    -- become false with the next ingest, on a page whose entire argument is that it is the fresh
    -- one. A measurement a page states about itself has to be taken by the page.
    window_stats as (
      select count(*) filter (where former)::int                            as former_filings,
             count(*) filter (where former is not true and unit_scoped)::int as unit_filings,
             count(*) filter (where ${SITTING_OFFICER_SQL})::int                     as counted_lines,
             count(distinct accession) filter (where ${SITTING_OFFICER_SQL})::int    as counted_form4s,
             -- ⚠️ THE STRUCTURED COLUMN IS VALIDATED, NOT USED. is_officer cannot gate this page
             -- -- it is blank on 95% of these rows -- but where the filer DID tick it, it is
             -- independent evidence about the same question, so the page publishes the agreement
             -- rather than asserting the title rule is sound. flag_contradicting is the number
             -- that would matter: a filing whose title names an officer and whose checkbox says
             -- they are not one.
             count(*) filter (where ${SITTING_OFFICER_SQL} and is_officer is true)::int  as flag_officer,
             count(*) filter (where ${SITTING_OFFICER_SQL} and is_officer is null)::int  as flag_blank,
             count(*) filter (where ${SITTING_OFFICER_SQL} and is_officer is false)::int as flag_contradicting
        from roled
    )
    select ticker,
           max(company)                                                    as company,
           count(distinct coalesce(owner_cik, executive))::int             as officers,
           -- ⚠️ TWO DIFFERENT NUMBERS, AND CALLING EITHER ONE "FILINGS" WOULD BE WRONG. A row of
           -- insider_trades is a TRANSACTION LINE, not a filing: over the current 30-day window
           -- the counted set is 776 lines inside 485 Form 4s. Atlassian's chief executive is the
           -- extreme case -- 84 lines in about sixteen Form 4s, one per trading day, each splitting
           -- the day's purchase across three to nine price tranches, which is what a 10b5-1
           -- programme looks like on the wire. Publishing 84 under a heading that says "filings"
           -- would overstate the activity more than fivefold for the single largest buyer on the
           -- page, so the page shows both and names each for what it is.
           count(*)::int                                                   as purchase_lines,
           count(distinct accession)::int                                  as form4s,
           bool_or(ceo_mention)                                            as has_ceo,
           bool_or(cfo_mention)                                            as has_cfo,
           -- Both columns over exactly the rows that pass the price rule, and NULL when none do.
           case when count(*) filter (where price_state = 'reconciled') = 0 then null
                else sum(case when price_state = 'reconciled' then shares else 0 end)
           end                                                             as reconciled_shares,
           case when count(*) filter (where price_state = 'reconciled') = 0 then null
                else sum(case when price_state = 'reconciled' then total_value else 0 end)
           end                                                             as reconciled_value,
           count(*) filter (where price_state = 'irreconcilable')::int      as value_withheld,
           count(*) filter (where price_state = 'unpriced')::int            as unpriced_filings,
           min(transaction_date)                                           as first_buy,
           max(transaction_date)                                           as last_buy,
           -- ⚠️ A SEPARATE COLUMN, AND THE WHOLE POINT. The transaction date is when the officer
           -- bought; the filing date is when the SEC was told, up to two business days later and
           -- sometimes far more. XRN's chief executive bought on 2026-12-02 and it was disclosed on
           -- 2026-12-04. Collapsing the two is the commonest misstatement on pages like this one.
           max(filing_date)                                                as last_filed,
           -- The primary source for the most recent of these purchases. All 776 rows in the current
           -- window carry an sec.gov index URL and an accession, so this is never a dead link.
           (array_agg(filing_url order by filing_date desc, transaction_date desc, id desc))[1]
                                                                           as latest_filing_url,
           array_agg(distinct executive)                                   as executives,
           -- Full qualifying count: a window function is evaluated after HAVING and before LIMIT,
           -- so this is every issuer that qualifies while the rows stay capped. Parenthesised
           -- before the cast, or the cast lands on the empty frame instead of the count.
           (count(*) over ())::int                                         as qualifying,
           -- Window-wide, constant across every row: scalar subqueries over a single-row CTE, so
           -- they need no place in the GROUP BY.
           (select former_filings     from window_stats)                   as excl_former,
           (select unit_filings       from window_stats)                   as excl_unit,
           (select counted_lines      from window_stats)                   as window_lines,
           (select counted_form4s     from window_stats)                   as window_form4s,
           (select flag_officer       from window_stats)                   as flag_officer,
           (select flag_blank         from window_stats)                   as flag_blank,
           (select flag_contradicting from window_stats)                   as flag_contradicting
      from counted
     group by ticker
     -- Recency decides. See the note above: dollars cannot order these rows honestly.
     order by max(transaction_date) desc,
              max(filing_date) desc,
              case when count(*) filter (where price_state = 'reconciled') = 0 then null
                   else sum(case when price_state = 'reconciled' then total_value else 0 end)
              end desc nulls last,
              ticker asc
     limit ${sql.raw(String(CEO_CFO_LIMIT))}
  `);
  const rows = res.rows ?? res;
  const day = (v) => (v ? String(v).slice(0, 10) : null);
  const n = (v) => (v == null ? null : Number(v));
  return {
    view: 'ceo_cfo_buying',
    windowDays: CEO_CFO_WINDOW_DAYS,
    limit: CEO_CFO_LIMIT,
    // Zero rows is a real answer, not a missing one.
    qualifying: rows.length ? (Number(rows[0].qualifying) || rows.length) : 0,
    // Published as prose, so a reader can see what the totals leave out.
    roleExclusions: {
      formerOfficerFilings: rows.length ? Number(rows[0].excl_former) || 0 : 0,
      unitScopedFilings: rows.length ? Number(rows[0].excl_unit) || 0 : 0,
    },
    // ⚠️ THE WHOLE WINDOW, NOT THE HUNDRED PUBLISHED. The page's "purchases are lines, not
    // filings" paragraph quotes these, so they must describe the set the rule selected rather
    // than the page's own cap.
    window: {
      purchases: rows.length ? Number(rows[0].window_lines) || 0 : 0,
      form4s: rows.length ? Number(rows[0].window_form4s) || 0 : 0,
    },
    // How far the filers' own officer checkbox corroborates the title rule. See the SQL note:
    // validated and published, never used as a gate.
    officerFlag: {
      ticked: rows.length ? Number(rows[0].flag_officer) || 0 : 0,
      blank: rows.length ? Number(rows[0].flag_blank) || 0 : 0,
      contradicting: rows.length ? Number(rows[0].flag_contradicting) || 0 : 0,
    },
    companies: rows.map((r) => ({
      ticker: r.ticker,
      company: r.company ?? null,
      // 'CEO', 'CFO' or 'CEO & CFO' -- which offices bought, not which people.
      roles: r.has_ceo && r.has_cfo ? 'CEO & CFO' : r.has_ceo ? 'CEO' : 'CFO',
      officers: Number(r.officers) || 0,
      // Transaction lines and the Form 4s that carry them. See the SQL note: they differ by 1.6x
      // across the window and by 5x for the largest buyer on the page.
      purchases: Number(r.purchase_lines) || 0,
      form4s: Number(r.form4s) || 0,
      // ⚠️ null, NOT 0, when nothing passes the price rule.
      shares: n(r.reconciled_shares),
      value: n(r.reconciled_value),
      valueWithheld: Number(r.value_withheld) || 0,
      unpricedFilings: Number(r.unpriced_filings) || 0,
      firstBuy: day(r.first_buy),
      lastBuy: day(r.last_buy),
      lastFiled: day(r.last_filed),
      filingUrl: r.latest_filing_url ?? null,
      executives: Array.isArray(r.executives)
        ? [...new Set(r.executives.filter(Boolean))].sort()
        : [],
    })),
  };
}

// ── DAILY INSIDER ACTIVITY ─────────────────────────────────────────────────
//
// One day of open-market insider transactions, aggregated server-side over the WHOLE eligible
// dataset and then shaped for a page, a share card and a caption. The rules, the measurements
// behind them and the day arithmetic are documented in lib/insider-daily.mjs; this is the SQL.
//
// ⚠️ ONE STATEMENT, AND THE FIGURES COME FROM IT RATHER THAN FROM A PAGE OF ROWS. The brief's
// sharpest requirement is "do not accidentally share only the first page of results while claiming
// totals for the whole day", and the shape of this function is the answer to it: nothing here
// paginates, the counts are COUNT(*) over every qualifying line, and the top lists are selected
// from the same CTE the counts are taken from.
//
// ⚠️ SCAN WINDOW ON THE CHOSEN DATE FIELD ONLY. The day modes never reach further back than
// "the latest day with anything in it", so a 45-day scan is generous; bounding both dates with an
// OR would defeat the index on each.
const DAILY_SCAN_DAYS = 45;
/** How many recent days the UI may offer as alternatives when the chosen one is empty. */
const DAILY_DAY_OPTIONS = 10;
/** Top-list length. Five fit a 1080x1350 card; the page shows the same five. */
export const DAILY_TOP_N = 5;

/**
 * @param {object}  o
 * @param {'today'|'yesterday'|'latest'} [o.mode='latest']
 * @param {'filing'|'trade'} [o.dateField='filing']
 * @param {?string} [o.cutoff]  eodCutoffIso(tier) — ISO instant, or null for Pro/Elite
 */
export async function insiderDailyActivity({ mode = 'latest', dateField = 'filing', cutoff = null, includeWeek = false } = {}) {
  // ⚠️ AN EXPLICIT DATE IS A FOURTH MODE, because a SHARED LINK has to reproduce the day it was
  // shared about. "?day=latest" means something different tomorrow; "?day=2026-12-04" does not,
  // and a post that still resolves to the day it quotes a week later is the difference between a
  // citation and a moving target. Validated against the shape here, so nothing from the query
  // string reaches the statement except as a bound date.
  const explicit = /^\d{4}-\d{2}-\d{2}$/.test(String(mode)) ? String(mode) : null;
  const m = ['today', 'yesterday', 'latest'].includes(mode) ? mode : 'latest';
  const basis = dateField === 'trade' ? 'trade' : 'filing';
  // ⚠️ A WHITELISTED COLUMN NAME, RAW. It is chosen from a two-element set three lines above and
  // never touches the request string; binding it as a parameter would compare the column to a
  // literal instead of selecting it.
  const DF = sql.raw(basis === 'trade' ? 'transaction_date' : 'filing_date');
  // Built here rather than inline: a conditional sql`` inside a template reads as if the branch
  // were part of the statement, and this one decides whether a column exists at all.
  const VISIBLE = cutoff
    ? sql`(insider_trades.inserted_at <= ${cutoff}::timestamptz)`
    : sql`true`;
  // ⚠️ THE DAY IS CHOSEN IN JAVASCRIPT AND BOUND, NOT DECIDED BY A SQL `case` OVER A PARAMETER.
  // A case had to compare an untyped bound parameter against string literals, which is where
  // "could not determine data type of parameter" comes from, and it put a date-shape regex --
  // backslashes and all -- inside a JS template literal, where \d does not survive.
  const DAY_EXPR = explicit ? sql`${explicit}::date`
    : m === 'today' ? sql`(select et_today from bounds)`
      : m === 'yesterday' ? sql`(select et_today from bounds) - 1`
        // ⚠️ RESOLVED OVER VISIBLE ROWS ONLY. Pointing a Free caller at a day whose rows are all
        // beyond their cutoff would be an empty page with a confident date on it.
        : sql`(select max(${DF}) from deduped where visible)`;

  // Optional market-wide seven-calendar-day view, using the very same visible,
  // deduplicated economic records and price reconciliation as the daily report.
  // The aggregate is computed before the presentation limit; no per-stock reads.
  const weekly = includeWeek === true && basis === 'filing' && !explicit && m === 'latest';
  const WEEK_CTE = weekly ? sql`
    , week_by_symbol as (
      select ticker, count(*)::int as lines,
             count(*) filter (where price_state = 'reconciled')::int as reconciled,
             sum(total_value) filter (where price_state = 'reconciled') as value,
             (array_agg(filing_url order by filing_date desc, id desc)
                 filter (where price_state = 'reconciled'))[1] as filing_url
        from deduped
       where visible and action = 'BUY'
         and filing_date between (select day from target)-6 and (select day from target)
       group by ticker
    ), week_summary as (
      select json_build_object(
        'from', (select day from target)-6,
        'to', (select day from target),
        'symbols', (select count(*)::int from week_by_symbol),
        'rankedSymbols', (select count(*)::int from week_by_symbol where value > 0),
        'rows', (select coalesce(json_agg(t order by t.value desc, t.ticker), '[]'::json)
                   from (select ticker, lines, reconciled, value, filing_url
                           from week_by_symbol where value > 0
                          order by value desc, ticker limit 15) t)
      ) as j
    )` : sql``;
  const res = await db.execute(sql`
    with bounds as (
      -- ⚠️ NOT current_date. The database runs UTC, so from 19:00 ET onwards current_date is
      -- already tomorrow and "today's filings" would be empty every evening.
      select (now() at time zone 'America/New_York')::date as et_today
    ),
    eligible as (
      -- ⚠️ NOT ALIASED: the two imported predicates name the table.
      select insider_trades.action, insider_trades.ticker, insider_trades.company,
             insider_trades.executive, insider_trades.title, insider_trades.shares,
             insider_trades.total_value, insider_trades.price_per_share,
             insider_trades.transaction_date, insider_trades.filing_date,
             insider_trades.filing_url, insider_trades.accession, insider_trades.id,
             upper(btrim(insider_trades.executive)) as exec_key,
             -- ⚠️ THE CUTOFF IS A COLUMN, NOT A WHERE. Carried as a flag so the rows beyond it can
             -- be COUNTED without being read: the withheld count below is the only thing computed from
             -- them, and no column of theirs is selected, aggregated or returned anywhere.
             ${VISIBLE} as visible,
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
       where insider_trades.action in ('BUY', 'SELL')
         -- ⚠️ action IS AN EXACT PROXY FOR THE SEC CODE AND NOTHING MORE. Measured over the whole
         -- table: BUY <-> 'P' and SELL <-> 'S' with no exceptions, every other code is 'OTHER'. So
         -- grants (A, 40,013 rows), tax withholding (F, 30,532), option exercises (M, 27,212),
         -- gifts (G) and conversions (C) are already out. What action does NOT exclude is a
         -- DERIVATIVE purchase or sale -- 1,154 BUY and 1,329 SELL rows carry is_derivative --
         -- because a written option is still coded P or S. A premium is not a share price, so:
         and insider_trades.is_derivative is not true
         -- Both halves, as in the cluster and officer aggregates: an unlinked 4/A would otherwise
         -- count its filer twice.
         and insider_trades.is_amendment is not true
         and ${NOT_SUPERSEDED}
         and ${TICKER_IS_A_SYMBOL}
         -- Three rows in this table are dated in the future, the furthest 2028-03-19.
         and insider_trades.transaction_date <= (select et_today from bounds)
         and insider_trades.${DF} >= (select et_today from bounds) - ${sql.raw(String(DAILY_SCAN_DAYS))}
    ),
    priced as (
      select e.*,
             case
               when e.price_per_share > 0 and e.ref_close > 0
                 and (e.price_per_share / e.ref_close
                        > ${sql.raw(String(MAX_RECONCILABLE_PRICE_RATIO))}
                      or e.price_per_share / e.ref_close
                        < 1.0 / ${sql.raw(String(MAX_RECONCILABLE_PRICE_RATIO))})
                 then 'irreconcilable'
               when e.price_per_share > 0 and e.ref_close > 0 then 'reconciled'
               else 'unpriced'
             end as price_state
        from eligible e
    ),
    -- ⚠️ ONE TRANSACTION, ONE LINE. Claritev on 2026-12-04 arrived as two Form 4s from ARES
    -- MANAGEMENT LLC, 61 seconds apart, each reporting the same 200,000 shares at $4,100,000 on
    -- the same date, under two accessions and with owner_cik NULL on both. 82 such groups and 92
    -- surplus lines in the last 30 days. Collapsing the quintuple is what stops the dollar total
    -- counting one sponsor's transaction twice and stops the top list rendering what looks like a
    -- duplicate-row bug. The earliest accession is the one kept, so the result is stable.
    deduped as (
      select distinct on (action, ticker, exec_key, transaction_date, shares, total_value) *
        from priced
       order by action, ticker, exec_key, transaction_date, shares, total_value, accession, id
    ),
    target as (select ${DAY_EXPR} as day),
    day_rows as (
      select d.* from deduped d where d.${DF} = (select day from target)
    ),
    shown as (select * from day_rows where visible),
    -- Day-scoped, so the figure published beside the day's totals is the number of surplus lines
    -- collapsed OUT OF THOSE TOTALS -- not a 45-day count that cannot be checked against anything
    -- on the page.
    dupes as (
      select (select count(*) from priced
               where ${DF} = (select day from target) and visible)
           - (select count(*) from deduped
               where ${DF} = (select day from target) and visible) as collapsed
    ),
    agg as (
      select
        count(*) filter (where action = 'BUY')::int                              as buy_lines,
        count(distinct ticker)    filter (where action = 'BUY')::int             as buy_companies,
        count(distinct exec_key)  filter (where action = 'BUY')::int             as buy_insiders,
        count(distinct accession) filter (where action = 'BUY')::int             as buy_filings,
        count(*) filter (where action = 'BUY' and price_state = 'reconciled')::int    as buy_reconciled,
        count(*) filter (where action = 'BUY' and price_state = 'irreconcilable')::int as buy_irreconcilable,
        count(*) filter (where action = 'BUY' and price_state = 'unpriced')::int      as buy_unpriced,
        -- ⚠️ AN EMPTY SUM IS NULL, NOT ZERO, AND THE CASE IS WHAT MAKES IT SO. sum() over no rows
        -- already returns NULL, but sum(case ... else 0 end) over rows that all fail the price
        -- rule returns 0 -- a figure, where there is none. The counts decide; the sum follows.
        case when count(*) filter (where action = 'BUY' and price_state = 'reconciled') = 0 then null
             else sum(case when action = 'BUY' and price_state = 'reconciled' then total_value else 0 end)
        end                                                                      as buy_value,
        case when count(*) filter (where action = 'BUY' and price_state = 'reconciled') = 0 then null
             else sum(case when action = 'BUY' and price_state = 'reconciled' then shares else 0 end)
        end                                                                      as buy_shares,
        -- The dollars we refused to publish, published. On 2026-12-04 this was larger than the
        -- total we did publish, which is the whole argument for the price rule.
        sum(case when action = 'BUY' and price_state <> 'reconciled' then total_value else 0 end)
                                                                                 as buy_value_withheld,
        count(*) filter (where action = 'SELL')::int                             as sell_lines,
        count(distinct ticker)    filter (where action = 'SELL')::int            as sell_companies,
        count(distinct exec_key)  filter (where action = 'SELL')::int            as sell_insiders,
        count(distinct accession) filter (where action = 'SELL')::int            as sell_filings,
        count(*) filter (where action = 'SELL' and price_state = 'reconciled')::int    as sell_reconciled,
        count(*) filter (where action = 'SELL' and price_state = 'irreconcilable')::int as sell_irreconcilable,
        count(*) filter (where action = 'SELL' and price_state = 'unpriced')::int      as sell_unpriced,
        case when count(*) filter (where action = 'SELL' and price_state = 'reconciled') = 0 then null
             else sum(case when action = 'SELL' and price_state = 'reconciled' then total_value else 0 end)
        end                                                                      as sell_value,
        case when count(*) filter (where action = 'SELL' and price_state = 'reconciled') = 0 then null
             else sum(case when action = 'SELL' and price_state = 'reconciled' then shares else 0 end)
        end                                                                      as sell_shares,
        sum(case when action = 'SELL' and price_state <> 'reconciled' then total_value else 0 end)
                                                                                 as sell_value_withheld,
        min(transaction_date)                                                    as first_traded,
        max(transaction_date)                                                    as last_traded,
        min(filing_date)                                                         as first_filed,
        max(filing_date)                                                         as last_filed
      from shown
    ),
    -- ⚠️ GROUPED BY (TICKER, INSIDER), NOT BY ROW. A 10b5-1 programme reaches this table as one
    -- line per price tranche -- Atlassian's chief executive was 84 lines inside 15 filings over
    -- one 30-day window -- so a top list of ROWS shows one person eleven times and understates
    -- their size in every entry. Ranked on corroborated value only: a line with no usable price
    -- cannot be ordered against one that has, and the counts above say how many there were.
    top_buys as (
      select coalesce(json_agg(t order by t.value desc), '[]'::json) as j from (
        select ticker, max(company) as company, max(executive) as executive, max(title) as role,
               count(*)::int as lines, count(distinct accession)::int as filings,
               sum(shares) as shares, sum(total_value) as value,
               min(transaction_date) as traded_first, max(transaction_date) as traded_last,
               max(filing_date) as filed,
               (array_agg(filing_url order by filing_date desc, id desc))[1] as filing_url
          from shown
         where action = 'BUY' and price_state = 'reconciled'
         group by ticker, exec_key
         order by sum(total_value) desc
         limit ${sql.raw(String(DAILY_TOP_N))}
      ) t
    ),
    top_sells as (
      select coalesce(json_agg(t order by t.value desc), '[]'::json) as j from (
        select ticker, max(company) as company, max(executive) as executive, max(title) as role,
               count(*)::int as lines, count(distinct accession)::int as filings,
               sum(shares) as shares, sum(total_value) as value,
               min(transaction_date) as traded_first, max(transaction_date) as traded_last,
               max(filing_date) as filed,
               (array_agg(filing_url order by filing_date desc, id desc))[1] as filing_url
          from shown
         where action = 'SELL' and price_state = 'reconciled'
         group by ticker, exec_key
         order by sum(total_value) desc
         limit ${sql.raw(String(DAILY_TOP_N))}
      ) t
    ),
    -- Days a reader can be offered instead, when the one they picked is empty. Visible rows only,
    -- for the same reason target resolves over visible rows.
    day_options as (
      select coalesce(json_agg(o order by o.day desc), '[]'::json) as j from (
        select ${DF} as day,
               count(*) filter (where action = 'BUY')::int  as buys,
               count(*) filter (where action = 'SELL')::int as sells
          from deduped where visible
         group by ${DF} order by ${DF} desc limit ${sql.raw(String(DAILY_DAY_OPTIONS))}
      ) o
    )
    ${WEEK_CTE}
    select (select day from target)                                     as day,
           (select et_today from bounds)                                as et_today,
           -- Metadata about EXISTENCE, not content: a Free caller is told a newer filing day is
           -- there rather than left to conclude the market stopped filing.
           (select max(${DF}) from deduped)                             as latest_day_any,
           (select max(${DF}) from deduped where visible)               as latest_day_visible,
           (select count(*) from day_rows where not visible)::int        as withheld,
           (select collapsed from dupes)::int                           as collapsed_lines,
           (select j from top_buys)                                     as top_buys,
           (select j from top_sells)                                    as top_sells,
           (select j from day_options)                                  as day_options,
           a.* ${weekly ? sql`, (select j from week_summary) as weekly` : sql``}
      from agg a
  `);

  const r = (res.rows ?? res)[0] ?? {};
  const day = (v) => (v ? String(v).slice(0, 10) : null);
  const n = (v) => (v == null ? null : Number(v));
  const i = (v) => Number(v) || 0;
  const list = (v) => {
    const a = typeof v === 'string' ? JSON.parse(v || '[]') : (v ?? []);
    return (Array.isArray(a) ? a : []).map((t) => ({
      ticker: t.ticker, company: t.company ?? null, executive: t.executive ?? null,
      role: t.role ?? null, lines: i(t.lines), filings: i(t.filings),
      shares: n(t.shares), value: n(t.value),
      tradedFirst: day(t.traded_first), tradedLast: day(t.traded_last), filed: day(t.filed),
      filingUrl: t.filing_url ?? null,
    }));
  };
  const side = (p) => ({
    lines: i(r[`${p}_lines`]), companies: i(r[`${p}_companies`]),
    insiders: i(r[`${p}_insiders`]), filings: i(r[`${p}_filings`]),
    reconciledLines: i(r[`${p}_reconciled`]),
    irreconcilableLines: i(r[`${p}_irreconcilable`]),
    unpricedLines: i(r[`${p}_unpriced`]),
    // ⚠️ null, NOT 0, when nothing passes the price rule.
    reconciledValue: n(r[`${p}_value`]), reconciledShares: n(r[`${p}_shares`]),
    valueWithheld: i(r[`${p}_value_withheld`]),
  });

  return {
    mode: explicit ? 'date' : m,
    requestedDay: explicit,
    dateField: basis,
    day: day(r.day),
    etToday: day(r.et_today),
    latestDayAny: day(r.latest_day_any),
    latestDayVisible: day(r.latest_day_visible),
    cutoff: cutoff ?? null,
    withheld: i(r.withheld),
    collapsedLines: i(r.collapsed_lines),
    buys: side('buy'),
    sells: side('sell'),
    tradedRange: { first: day(r.first_traded), last: day(r.last_traded) },
    filedRange: { first: day(r.first_filed), last: day(r.last_filed) },
    top: { buys: list(r.top_buys), sells: list(r.top_sells) },
    dayOptions: (typeof r.day_options === 'string' ? JSON.parse(r.day_options || '[]') : (r.day_options ?? []))
      .map((o) => ({ day: day(o.day), buys: i(o.buys), sells: i(o.sells) })),
    ...(weekly ? { weekly: typeof r.weekly === 'string' ? JSON.parse(r.weekly) : r.weekly ?? null } : {}),
    scanDays: DAILY_SCAN_DAYS,
  };
}
