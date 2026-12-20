import { auth } from '@clerk/nextjs/server';
import { neon } from '@neondatabase/serverless';
import { convictionCoverage } from '../../../lib/insider/conviction-pipeline.mjs';
import { db } from '../../../lib/db';
import { insiderTrades } from '../../../lib/schema';
import { and, or, eq, gt, gte, ilike, inArray, desc, sql } from 'drizzle-orm';
import { resolveUserTier, eodCutoffIso } from '../../../lib/entitlements';
// ⚠️ THE SAME RULE THE TICKER PAGES APPLY, imported rather than restated. These aggregates were raw,
// which is how the Insiders page's cluster board came to be topped by one unreconcilable filing.
import { gatedTradesSql, sideTotalSql, valueWithheldSql } from '../../../lib/insider-price-sanity.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from '../../../lib/licensing/providers.mjs';
// ⚠️ THE ROW RULES NOW LIVE IN lib/insider-queries.mjs, BECAUSE app/insiders/page.jsx READS THEM TOO.
// The symbol predicate, the supersede predicate, the row-view registry and the enrichment moved
// there verbatim when this room began server-rendering its first screen. Two copies of
// NOT_SUPERSEDED is how a retracted filing comes back on one surface after being fixed on the
// other — this route was itself the eighth consumer that got missed. What stays here is its own
// filter layer: fifteen optional query parameters that belong to a request, not to a page.
import { TICKER_IS_A_SYMBOL, NOT_SUPERSEDED, WINDOW_DAYS, ROW_VIEWS, enrichRows, parseTags, insiderClusterBuys, insiderCeoCfoBuying, insiderDailyActivity }
  from '../../../lib/insider-queries.mjs';

export const runtime = 'nodejs';


// ── ⚠️ THERE IS NO ROW-COUNT GATE ON THIS ROUTE, AND THREE COMMENTS SAID THERE WAS ────────────
//
// This comment used to read: "AUTH gate (sign-in, NOT tier — mirrors /api/news): signed-in users of
// ANY tier get the full set; signed-out get a FREE_PREVIEW_ROWS preview + lockedCount, with the
// locked rows never leaving the server." That stopped being true when the row limit was deliberately
// removed — see the long note at the paginated branch, which records the reason: branching on isPro
// made a signed-in Free account worth nothing over logged-out. Free is the full EOD research
// product, paginated; what Pro buys is FRESHNESS.
//
// The removal left behind an unconditional bare block that returns before the preview path, so
// FREE_PREVIEW_ROWS and everything after it became UNREACHABLE, while this comment, the one above
// the row views and the one above pageSize all went on describing a ten-row preview. Measured on
// production: /api/insiders?view=ceo returns 50 rows to an anonymous caller and no lockedCount.
//
// ⚠️ THE DEAD CODE IS THE DANGEROUS HALF, NOT THE STALE PROSE. A gate that is described in three
// places and implemented in none is a gate the next person builds on. A page was in fact justified
// on it in this very change — "the row feed stays gated, so publish an aggregate instead" — and the
// live probe caught the claim, not the reader. The branch is gone and the comments say what the
// route does.
//
// ⚠️ WHAT IS STILL ENFORCED, and must stay: the eodCutoffIso predicate below. That is the licensed
// boundary — a Form 4 ingested during today's session cannot reach a Free or anonymous caller
// through any view, filter or page. It is untouched here.
const NO_STORE = { 'Cache-Control': 'private, no-store' };

// ── KV cache for the (heavier) aggregation endpoints — short TTL, they move slowly intra-day ──
const KV_URL = process.env.KV_REST_API_URL, KV_TOKEN = process.env.KV_REST_API_TOKEN;
async function kvGet(k) { if (!KV_URL) return null; try { const r = await fetch(`${KV_URL}/get/${encodeURIComponent(k)}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } }); if (!r.ok) return null; const { result } = await r.json(); return result ? JSON.parse(result) : null; } catch { return null; } }
async function kvSet(k, v, ttl) { if (!KV_URL) return; try { await fetch(`${KV_URL}/set/${encodeURIComponent(k)}?EX=${ttl}`, { method: 'POST', headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(v) }); } catch { /* non-fatal */ } }
const winDays = (w) => WINDOW_DAYS[w] || 30;
// Band NAMES are public (the UI shows them); the score ranges that produce them are not,
// and live only in lib/conviction.server.js.
const CONVICTION_BANDS = ['LOW', 'MODERATE', 'HIGH', 'VERY HIGH', 'EXTREME'];
const CEO_CFO_SQL = sql`(${insiderTrades.title} ilike '%chief executive%' or ${insiderTrades.title} ilike '%CEO%' or ${insiderTrades.title} ilike '%chief financial%' or ${insiderTrades.title} ilike '%CFO%')`;
// interval literal is from our own whitelist (winDays), never user input
//
// ⚠️ A STRING, NOT sql.raw(). This returned a drizzle SQL object, and three views interpolated it into
// a JavaScript template literal to build gatedTradesSql's `since` — so the clause that reached Postgres
// was `t.transaction_date >= '[object Object]'` and every uncached /api/insiders view answered 500.
// It was invisible for as long as it was, because production writes the same KV keys this preview
// reads: `insider:pulse:30d` and `insider:heatmap:30d` were being served from a HEALTHY deployment's
// cache, and only the view whose key had lapsed showed the fault. Twice in a row that was a different
// view, which is what a cache-masked hard failure looks like.
//
// Every other gatedTradesSql caller — confluence, setup-board, pit-snapshot, x-reply-context — already
// passes a plain expression string, so this makes the one odd caller match the four correct ones.
// A caller that needs it inside a drizzle template wraps it: sql.raw(since).
const sinceWindow = (w) => `current_date - interval '${winDays(w)} days'`;


// ⚠️ clusterBuys() USED TO LIVE HERE. It moved to lib/insider-queries.mjs beside the other
// insider rules, because /insiders/cluster-buys now server-renders the same aggregate and two
// copies of it is how one surface keeps a defect the other had fixed. It was also corrected on the
// way: derivatives, future-dated rows and amendments are excluded, people are counted by CIK, and
// the dollar total now obeys the same price-reconciliation rule the ticker pages do.

async function trends() {
  const sentiment = await db
    .select({
      date:  insiderTrades.filingDate,
      buys:  sql`count(*) filter (where ${insiderTrades.action} = 'BUY')`.mapWith(Number),
      sells: sql`count(*) filter (where ${insiderTrades.action} = 'SELL')`.mapWith(Number),
    })
    .from(insiderTrades)
    .where(and(sql`${insiderTrades.filingDate} >= current_date - interval '90 days'`, TICKER_IS_A_SYMBOL, NOT_SUPERSEDED))
    .groupBy(insiderTrades.filingDate)
    .orderBy(insiderTrades.filingDate);

  const trending = await db
    .select({
      ticker:  insiderTrades.ticker,
      company: sql`max(${insiderTrades.company})`,
      trades:  sql`count(*)`.mapWith(Number),
      buys:    sql`count(*) filter (where ${insiderTrades.action} = 'BUY')`.mapWith(Number),
      sells:   sql`count(*) filter (where ${insiderTrades.action} = 'SELL')`.mapWith(Number),
    })
    .from(insiderTrades)
    .where(and(sql`${insiderTrades.filingDate} >= current_date - interval '7 days'`, TICKER_IS_A_SYMBOL, NOT_SUPERSEDED))
    .groupBy(insiderTrades.ticker)
    .orderBy(sql`count(*) desc`)
    .limit(20);

  return { view: 'trends', sentiment, trending };
}

// Common/known names → the SEC LEGAL-name fragment (SEC files legal names, not nicknames, so
// "Jensen" never matches "HUANG JEN HSUN"). Extend freely. Keys matched as substrings, lowercase.
const NAME_ALIASES = {
  'jensen': 'huang jen',          // Jensen Huang — NVDA
  'jamie dimon': 'dimon jam',     // JPMorgan
  'bill gates': 'gates william',
  'bob iger': 'iger robert',      // Disney
  'zuck': 'zuckerberg',
  'sundar': 'pichai sundar',      // Alphabet
  'satya': 'nadella satya',       // Microsoft
};

// AUTOCOMPLETE: distinct insiders (person = executive + company) matching the query, most-active
// first. Public + ungated, returns before auth for a fast typeahead — NOT 50 transaction rows.
async function searchView(q) {
  const clean = q.replace(/[%_\\]/g, '');
  const lower = clean.toLowerCase();
  const terms = [clean];
  for (const [alias, legal] of Object.entries(NAME_ALIASES)) if (lower.includes(alias)) terms.push(legal);
  const where = terms.length > 1
    ? or(...terms.map((t) => ilike(insiderTrades.executive, `%${t}%`)))
    : ilike(insiderTrades.executive, `%${clean}%`);
  const rows = await db.select({
    executive: insiderTrades.executive,
    ticker: insiderTrades.ticker,
    title: sql`max(${insiderTrades.title})`,
    company: sql`max(${insiderTrades.company})`,
    trades: sql`count(*)`.mapWith(Number),
  }).from(insiderTrades)
    .where(where ? and(where, TICKER_IS_A_SYMBOL, NOT_SUPERSEDED) : and(TICKER_IS_A_SYMBOL, NOT_SUPERSEDED))
    .groupBy(insiderTrades.executive, insiderTrades.ticker)
    .orderBy(sql`count(*) desc`)
    .limit(12);
  return rows;
}

// ── INSIDER MARKET PULSE — open-market only, cached per window ──
async function pulseView(window) {
  const key = `insider:pulse:${window}`;
  const cached = await kvGet(key); if (cached) return cached;
  const since = sinceWindow(window);
  // ⚠️ THE DOLLARS ARE GATED NOW, THE COUNTS ARE NOT. These sums were raw, so the market-wide pulse
  // carried LONA's $9,919,161,281 warrant exercise and LOOP's $3,226,448,505 account restatement
  // inside "insiders bought" — two unreconcilable filings deciding a market-wide figure. The filings
  // are still counted, and their shares, people and dates are untouched; only the stated dollars are
  // left out. The rule is lib/insider-price-sanity.mjs, which every ticker page already applied.
  const agg = (await db.execute(sql`
    SELECT ${sql.raw(sideTotalSql('w', 'BUY'))} buy_val, count(*) filter (where upper(w.action)='BUY') buy_ct,
           ${sql.raw(sideTotalSql('w', 'SELL'))} sell_val, count(*) filter (where upper(w.action)='SELL') sell_ct,
           count(distinct w.ticker) filter (where upper(w.action)='BUY') companies_buying,
           count(*) filter (where upper(w.action)='BUY' and (w.title ilike '%chief executive%' or w.title ilike '%CEO%' or w.title ilike '%chief financial%' or w.title ilike '%CFO%')) ceocfo_buys,
           ${sql.raw(valueWithheldSql('w'))}::int value_withheld
    FROM (${sql.raw(gatedTradesSql({
    since, sources: LICENSED_CANDLE_SOURCES_SQL, columns: ', t.title',
  }))}) w`)).rows?.[0] || {};
  const clu = (await db.execute(sql`SELECT count(*) n FROM (SELECT ticker FROM insider_trades WHERE superseded_by IS NULL AND action='BUY' AND transaction_date >= ${sql.raw(since)} GROUP BY ticker HAVING count(distinct executive) >= 3) x`)).rows?.[0] || {};
  const buyVal = +agg.buy_val || 0, sellVal = +agg.sell_val || 0;
  const out = { window, buyValue: buyVal, buyCount: +agg.buy_ct || 0, sellValue: sellVal, sellCount: +agg.sell_ct || 0,
    buySellRatio: sellVal > 0 ? +(buyVal / sellVal).toFixed(2) : null, companiesBuying: +agg.companies_buying || 0,
    ceoCfoBuys: +agg.ceocfo_buys || 0, clusterBuys: +clu.n || 0 };
  await kvSet(key, out, 300);
  return out;
}

// ── INSIDER ACTIVITY HEATMAP — per-ticker net open-market $, sector-grouped, cached ──
async function heatmapView(window, mode) {
  const key = `insider:heatmap:${window}`;
  let cells = await kvGet(key);
  if (!cells) {
    const since = sinceWindow(window);
    // ⚠️ THIS IS A RANKING OF DOLLARS, SO AN UNRECONCILABLE DOLLAR DECIDES IT. The heatmap ordered by
    // the larger of a ticker's raw buy and sell totals and took the top 250, which put LONA and LOOP
    // at the head of the board on the strength of one filing each. `largest` was the same figure
    // again, so the biggest single transaction shown was the one we cannot state.
    const res = await db.execute(sql`
      SELECT w.ticker, max(w.company) company, m.sector,
        ${sql.raw(sideTotalSql('w', 'BUY'))} buys,
        ${sql.raw(sideTotalSql('w', 'SELL'))} sells,
        count(distinct w.executive) insiders,
        max(w.total_value) filter (where w.irreconcilable is not true) largest,
        ${sql.raw(valueWithheldSql('w'))}::int value_withheld
      FROM (${sql.raw(gatedTradesSql({
    since,
    sources: LICENSED_CANDLE_SOURCES_SQL,
    where: `and upper(t.action) in ('BUY','SELL') and t.total_value > 0`,
    columns: ', t.company',
  }))}) w
      LEFT JOIN screener_meta m ON m.ticker = w.ticker
      GROUP BY w.ticker, m.sector
      -- A ticker whose every stated figure was withheld has no dollars to rank, so it leaves the
      -- board rather than ranking at zero beside companies that genuinely netted nothing.
      HAVING ${sql.raw(sideTotalSql('w', 'BUY'))} + ${sql.raw(sideTotalSql('w', 'SELL'))} > 0
      ORDER BY greatest(${sql.raw(sideTotalSql('w', 'BUY'))}, ${sql.raw(sideTotalSql('w', 'SELL'))}) DESC
      LIMIT 250`);
    cells = (res?.rows || []).map(r => ({ ticker: r.ticker, company: r.company, sector: r.sector || 'Other',
      buys: +r.buys || 0, sells: +r.sells || 0, net: (+r.buys || 0) - (+r.sells || 0), insiders: +r.insiders || 0, largest: +r.largest || 0 }));
    await kvSet(key, cells, 300);
  }
  return { window, mode: mode || 'net', cells };
}

// ── NOTABLE INSIDER ACTIVITY — highlights, cached per window ──
async function notableView(window) {
  const key = `insider:notable:${window}`;
  const cached = await kvGet(key); if (cached) return cached;
  const since = sinceWindow(window);
  // ⚠️ EVERY ONE OF THESE SEVEN RANKED ON RAW total_value AND SO WAS DECIDED BY THE WORST ROW IN IT.
  // Production, before this change: ?view=notable&window=30d returned LOOP at $3,226,448,505 as the
  // largest purchase, and &window=90d returned LONA at ~$9.92bn — the same two filings that topped the
  // default screener. A ranking BY dollars cannot be led by a dollar figure we will not state.
  //
  // ⚠️ TWO DIFFERENT TREATMENTS, BECAUSE THESE ARE TWO DIFFERENT QUESTIONS.
  //
  //   Ranked BY dollars (largest CEO buy, largest CFO buy, largest purchase, biggest cluster): an
  //   irreconcilable row is EXCLUDED from the ranking. It cannot be "the largest" when its size is the
  //   thing in doubt, and leaving it in while blanking the number would publish a winner with no value.
  //
  //   Ranked by something else and DISPLAYING dollars (largest ownership increase — ranked on percent;
  //   highest conviction — ranked on score): the row STAYS, because the thing it won on is sound, and
  //   only the dollar figure is withheld. value: null with valueWithheld: true, so a reader is told
  //   rather than shown a blank.
  //
  // The counts are never gated in either case. The filings happened.
  const gated = (where, columns) => sql.raw(gatedTradesSql({
    since, sources: LICENSED_CANDLE_SOURCES_SQL, where, columns,
  }));
  const ROW_COLS = ', t.company, t.title, t.shares, t.shares_owned_after';
  const top = async (cond) => (await db.execute(sql`
    SELECT w.ticker, w.company, w.executive, w.title, w.total_value, w.shares, w.shares_owned_after,
           w.transaction_date
      FROM (${gated(`and ${cond}`, ROW_COLS)}) w
     WHERE w.irreconcilable is not true
     ORDER BY w.total_value DESC LIMIT 1`)).rows?.[0] || null;
  // ⚠️ ALL SEVEN AT ONCE. Three of these already ran concurrently and the other four then ran one
  // after another, each waiting on the last for no reason — they share only `since` and none reads
  // another's result. On a cache miss that was four serialised round trips to Neon stacked on top of
  // the parallel three. Same queries, same results, same order of the object below.
  const one = async (q) => (await db.execute(q)).rows?.[0] || null;
  const [ceoBuy, cfoBuy, bigBuy, mostBuyers, bigCluster, ownInc, topConv] = await Promise.all([
    // ⚠️ PLAIN STRINGS. `top` composes its condition into gatedTradesSql's `where`, which is SQL TEXT;
    // a drizzle template here became `and [object Object]`, exactly as `since` did above.
    top(`upper(t.action)='BUY' and (t.title ilike '%chief executive%' or t.title ilike '%CEO%')`),
    top(`upper(t.action)='BUY' and (t.title ilike '%chief financial%' or t.title ilike '%CFO%')`),
    top(`upper(t.action)='BUY'`),
    // ⚠️ RANKED ON PEOPLE FIRST, SO THE TIEBREAK IS WHERE THE BAD FIGURE GETS IN. The dollar total is
    // also published beside the count, so both the ordering and the number use the gated sum.
    one(sql`SELECT w.ticker, max(w.company) company, count(distinct w.executive) insiders,
                   ${sql.raw(sideTotalSql('w', 'BUY'))} total, ${sql.raw(valueWithheldSql('w'))}::int withheld
              FROM (${gated(`and upper(t.action)='BUY'`, ', t.company')}) w
             GROUP BY w.ticker HAVING count(distinct w.executive) >= 2
             ORDER BY count(distinct w.executive) DESC, ${sql.raw(sideTotalSql('w', 'BUY'))} DESC LIMIT 1`),
    one(sql`SELECT w.ticker, max(w.company) company, count(distinct w.executive) insiders,
                   ${sql.raw(sideTotalSql('w', 'BUY'))} total, ${sql.raw(valueWithheldSql('w'))}::int withheld
              FROM (${gated(`and upper(t.action)='BUY'`, ', t.company')}) w
             GROUP BY w.ticker HAVING count(distinct w.executive) >= 3
             ORDER BY ${sql.raw(sideTotalSql('w', 'BUY'))} DESC LIMIT 1`),
    // ⚠️ RANKED ON PERCENT, WHICH IS A SHARE-COUNT FACT AND IS SOUND. The row stays whatever its price
    // says; only its dollar figure is withheld. The `total_value > 25000` floor is kept as filed,
    // because it selects which increases are worth showing, not what any of them is worth.
    one(sql`SELECT w.ticker, w.company, w.executive, w.title, w.total_value, w.irreconcilable,
                   (w.shares / nullif(w.shares_owned_after - w.shares, 0)) * 100 pct
              FROM (${gated(`and upper(t.action)='BUY' and t.shares_owned_after > t.shares and t.total_value > 25000`, ROW_COLS)}) w
             ORDER BY pct DESC LIMIT 1`),
    // Highest-conviction purchase in the window. Only score, band and approved tags leave
    // the server — the engine and its inputs stay in lib/conviction.server.js.
    // ⚠️ RANKED ON CONVICTION, so the row stays; but the tiebreak was total_value, which an
    // irreconcilable figure would win, and the value is displayed. Both are handled below.
    one(sql`SELECT w.ticker, w.company, w.executive, w.title, w.total_value, w.transaction_date,
                   w.irreconcilable, w.conviction, w.conviction_band, w.conviction_tags
              FROM (${gated('and t.conviction is not null', `${ROW_COLS}, t.conviction, t.conviction_band, t.conviction_tags`)}) w
             ORDER BY w.conviction DESC,
                      (case when w.irreconcilable is true then null else w.total_value end) DESC NULLS LAST
             LIMIT 1`),
  ]);
  // ⚠️ FOUR STATES, NOT TWO, AND `|| 0` COLLAPSED THEM ALL INTO ONE. `+r.total_value || 0` turns an
  // absent figure, an unstated one and a withheld one into the same confident zero — and zero is a
  // claim. A reader seeing "$0" cannot tell "this purchase was worth nothing" from "we will not state
  // what this purchase was worth".
  //
  //   value: n, valueWithheld: false   stated, and reconcilable
  //   value: 0, valueWithheld: false   genuinely zero — 798 code-P rows file a price of 0
  //   value: null, valueWithheld: true the filing states a figure we cannot reconcile
  //   value: null, valueWithheld: false no figure was filed at all
  const money = (r) => (r?.irreconcilable === true
    ? { value: null, valueWithheld: true }
    : { value: r?.total_value == null ? null : +r.total_value, valueWithheld: false });
  const t = (r, x = {}) => (r ? {
    ticker: r.ticker, company: r.company, executive: r.executive, title: r.title,
    ...money(r), date: r.transaction_date, ...x,
  } : null);
  // A cluster's total is a SUM, so "withheld" is a count of the figures it left out rather than a flag.
  const clusterOf = (r) => (r ? {
    ticker: r.ticker, company: r.company, insiders: +r.insiders,
    value: r.total == null ? null : +r.total,
    valuePartial: Number(r.withheld) > 0, withheldCount: Number(r.withheld) || 0,
  } : null);
  const out = { window,
    largestCeoBuy: t(ceoBuy), largestCfoBuy: t(cfoBuy), largestPurchase: t(bigBuy),
    mostInsidersBuying: clusterOf(mostBuyers),
    largestCluster: clusterOf(bigCluster),
    highestConviction: topConv ? {
      ticker: topConv.ticker, company: topConv.company, executive: topConv.executive,
      title: topConv.title, ...money(topConv), date: topConv.transaction_date,
      conviction: Math.round(+topConv.conviction), band: topConv.conviction_band,
      tags: parseTags(topConv.conviction_tags),
    } : null,
    largestOwnershipIncrease: ownInc ? {
      ticker: ownInc.ticker, company: ownInc.company, executive: ownInc.executive,
      ...money(ownInc), pct: ownInc.pct != null ? +ownInc.pct : null,
    } : null };
  await kvSet(key, out, 300);
  return out;
}

/**
 * Conviction coverage, cached briefly.
 *
 * ⚠️ A FRESHNESS READ MUST NOT COST A QUERY PER REQUEST. It is four cheap aggregates, but the
 * notable view is polled, so it is memoised for a minute. A failed read reports current:false —
 * unknown is never treated as fresh.
 */
let _cov = null, _covAt = 0;
async function cachedCoverage() {
  if (_cov && Date.now() - _covAt < 60_000) return _cov;
  try {
    const q = neon(process.env.DATABASE_URL);
    _cov = await convictionCoverage((text, params = []) => q.query(text, params));
  } catch {
    _cov = { gradedThrough: null, newestEligible: null, pendingEligible: null, lastWrite: null, lagDays: null, current: false };
  }
  _covAt = Date.now();
  return _cov;
}
// Add the intelligence layer to a page of rows (bounded to the page — cheap, scales fine).
// firstOpenMarketBuy / monthsSincePriorBuy are computed from OUR history only — the UI must word
// them honestly ("in our available history") and never claim multi-year firsts until the backfill.
// conviction_tags is stored as a JSON array of APPROVED display strings. A malformed
// value must never break a row, so this degrades to an empty list.

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);

    // Autocomplete — public, before auth (fast typeahead).
    const ac = searchParams.get('ac');
    if (ac != null) {
      const q = ac.trim();
      if (q.length < 2) return Response.json({ results: [] }, { headers: NO_STORE });
      return Response.json({ results: await searchView(q) }, { headers: NO_STORE });
    }

    const { userId } = await auth();
    const loggedIn = !!userId;

    const ticker = searchParams.get('ticker')?.toUpperCase().trim() || null;
    const view = searchParams.get('view') || 'buying';
    const limitRaw = parseInt(searchParams.get('limit') ?? '200', 10);
    const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 200, 1), 1000);

    // Ticker drill-down — the ROW CAP is left ungated. It's shared with the /ticker insider tab,
    // which has no sign-in CTA; capping it there would silently truncate that page.
    // (Consequence: a signed-out ticker SEARCH on /insiders bypasses the row gate. Flagged.)
    //
    // ⚠️ FRESHNESS IS NOT THE ROW CAP, AND IT WAS LEAKING HERE. This branch returned before the
    // eodCutoffIso predicate further down, so an anonymous caller asking for ?ticker=GOOGL was served
    // 200 rows including 48 ingested after the Free end-of-day cutoff — the Pro dataset, recoverable
    // without an account, let alone a subscription. Free is the EOD research product and Pro is
    // freshness; that line is applied by /api/insiders' main list, /api/politicians and
    // /api/congress-trades, and this was the one record feed that skipped it.
    //
    // The public ticker-page SEO preview is a different thing and stays public: ticker-seo.mjs runs
    // its own query, bounded to 5 rows, which is a deliberate bounded preview rather than the feed.
    if (ticker) {
      const tickerTier = await resolveUserTier();
      const tickerCutoff = eodCutoffIso(loggedIn ? 'member' : 'guest');
      const trades = await db.select().from(insiderTrades)
        // ⚠️ THIS FEEDS THE /ticker INSIDER TAB TOO, so an unguarded read here put a retracted
        // filing on the ticker page as well as on this list.
        .where(and(
          eq(insiderTrades.ticker, ticker),
          NOT_SUPERSEDED,
          ...(tickerCutoff ? [sql`${insiderTrades.insertedAt} <= ${tickerCutoff}::timestamptz`] : []),
        ))
        .orderBy(desc(insiderTrades.filingDate), desc(insiderTrades.transactionDate))
        .limit(limit);
      console.log(`[insiders_api] ticker=${ticker} returned=${trades.length} loggedIn=${loggedIn}`);
      return Response.json({ view: 'ticker', ticker, count: trades.length, trades, loggedIn }, { headers: NO_STORE });
    }

    // Aggregate/summary views render for everyone so signed-out sees the page working.
    const window = WINDOW_DAYS[searchParams.get('window')] ? searchParams.get('window') : '30d';
    if (view === 'pulse')   return Response.json({ ...(await pulseView(window)),   loggedIn }, { headers: NO_STORE });
    if (view === 'heatmap') return Response.json({ ...(await heatmapView(window, searchParams.get('mode'))), loggedIn }, { headers: NO_STORE });
    if (view === 'notable') {
      // ⚠️ COVERAGE TRAVELS WITH THE CONVICTION FIGURES IT QUALIFIES. highestConviction is the one
      // summary card built from a score, and for fourteen days it kept rendering a two-week-old
      // purchase as the current best because a NULL band could not be told apart from an ungraded
      // one. The card can now say which date grading actually reaches.
      const payload = await notableView(window);
      return Response.json({ ...payload, conviction: await cachedCoverage(), loggedIn }, { headers: NO_STORE });
    }
    if (view === 'cluster_buys') {
      const payload = await insiderClusterBuys();
      console.log(`[insiders_api] view=cluster_buys clusters=${payload.clusters.length} loggedIn=${loggedIn}`);
      return Response.json({ ...payload, loggedIn }, { headers: NO_STORE });
    }
    // ⚠️ AN AGGREGATE, SERVED TO EVERYONE, BESIDE A ROW VIEW OF THE SAME SUBJECT.
    //
    // ⚠️ AND NOT BECAUSE THE ROW VIEW IS GATED. This comment first claimed "ROW_VIEWS.ceo below
    // still caps a signed-out caller at ten rows" — the justification the page was built on, and
    // false: the cap is dead code, as the note at the top of this file records. What is true is
    // that ROW_VIEWS.ceo reaches a reader only as JSON fetched by InsidersClient, so it has no URL,
    // no server-rendered HTML and no title; that its predicate is wrong in four measured ways
    // (insider-officer-role.mjs); and that an issuer-level aggregate is the right SHAPE for a
    // crawled page regardless. See the long note on insiderCeoCfoBuying.
    if (view === 'ceo_cfo_buying') {
      const payload = await insiderCeoCfoBuying();
      console.log(`[insiders_api] view=ceo_cfo_buying companies=${payload.companies.length} qualifying=${payload.qualifying} loggedIn=${loggedIn}`);
      return Response.json({ ...payload, loggedIn }, { headers: NO_STORE });
    }
    // ── ⚠️ THE DAY'S TOTALS, COMPUTED OVER THE DAY AND NOT OVER A PAGE ────────────────────────
    //
    // This is what makes a shared graphic honest. The row list below is paginated — 50 at a time —
    // and a card built from it would say "insiders bought $21M today" while describing the first
    // fifty lines of several hundred. insiderDailyActivity runs one statement with no LIMIT: every
    // count is a COUNT(*) over the whole eligible set and the top lists are selected from the same
    // CTE those counts come from.
    //
    // ⚠️ AND IT TAKES THE CALLER'S OWN CUTOFF. Measured: on filing_date 2026-12-04 there are 473
    // open-market lines and only 79 were ingested before that session's close, because Form 4s are
    // filed after the bell. So a Free caller's day is genuinely a seventh of a Pro caller's, and
    // the payload returns `withheld` so the UI can say which it is rather than publish a seventh
    // of a day as the day.
    if (view === 'daily') {
      const dailyTier = await resolveUserTier();
      const payload = await insiderDailyActivity({
        mode: searchParams.get('day') || 'latest',
        dateField: searchParams.get('dateField') === 'trade' ? 'trade' : 'filing',
        cutoff: eodCutoffIso(loggedIn ? 'member' : 'guest'),
      });
      console.log(`[insiders_api] view=daily mode=${payload.mode} day=${payload.day} buys=${payload.buys.lines} sells=${payload.sells.lines} withheld=${payload.withheld} loggedIn=${loggedIn}`);
      return Response.json({ ...payload, tier: dailyTier, loggedIn }, { headers: NO_STORE });
    }
    if (view === 'trends') {
      const payload = await trends();
      console.log(`[insiders_api] view=trends sentiment=${payload.sentiment.length} trending=${payload.trending.length} loggedIn=${loggedIn}`);
      return Response.json({ ...payload, loggedIn }, { headers: NO_STORE });
    }

    // Row/category views. ⚠️ NOT AUTH-GATED — this line read "AUTH-GATED. Signed-in: full.
    // Signed-out: first 10 + lockedCount" and that has been false since the row limit was removed.
    // Every one of these is paginated and public; the free EOD cutoff below is the only limit.
    // Screener params layered on top of the selected view's own WHERE.
    const num = (k) => { const n = parseInt(searchParams.get(k) ?? '', 10); return Number.isFinite(n) ? n : null; };
    const days = num('days');
    const minValue = num('minValue'), maxValue = num('maxValue');
    const minPrice = num('minPrice'), maxPrice = num('maxPrice');
    const maxDelay = num('maxDelay');                          // filing delay (days) ceiling
    const name = searchParams.get('name')?.trim() || null;    // insider-name search
    const co = searchParams.get('co')?.toUpperCase().trim() || null;  // pin to a company (disambiguates same-name people)
    const role = searchParams.get('role')?.trim() || null;    // title bucket
    const txn = searchParams.get('txn')?.trim() || null;      // transaction-type bucket
    const sector = searchParams.get('sector')?.trim() || null; // sector (via screener_meta join)
    const dateField = searchParams.get('dateField') === 'filing' ? insiderTrades.filingDate : insiderTrades.transactionDate;
    // Intelligence filters (additive — never replace the existing controls).
    const openMarketF = searchParams.get('openMarket') === '1';
    const ceocfoF = searchParams.get('ceocfo') === '1';
    const clusterF = searchParams.get('cluster') === '1';
    const firstBuyF = searchParams.get('firstbuy') === '1';
    const tenb51F = searchParams.get('tenb51') === '1';
    const discretionaryF = searchParams.get('discretionary') === '1';
    // Conviction filter/sort. The client sends a THRESHOLD or a BAND NAME only — never a
    // weight, never a factor. Bands are resolved server-side, so the model can be
    // recalibrated (thresholds moved, weights retuned) with no API or UI change.
    const minConviction = num('minConviction');
    const bandF = searchParams.get('band')?.toUpperCase().trim() || null;
    const sortBy = searchParams.get('sort')?.trim() || null;

    // Title buckets → ILIKE patterns (a title often lists several roles).
    const ROLE_PATTERNS = {
      ceo: ['%chief executive%', '%CEO%'], cfo: ['%chief financial%', '%CFO%'],
      coo: ['%chief operating%', '%COO%'], president: ['%president%'],
      chairman: ['%chair%'], director: ['%director%'], vp: ['%vice president%', '% VP%', '%VP %'],
      tenpct: ['%10%', '%ten percent%'],
    };
    // Transaction-type buckets → SEC Form-4 codes.
    const TXN_CODES = {
      purchase: ['P'], sale: ['S'], grant: ['A'], gift: ['G'], tax: ['F'],
      exercise: ['M'], conversion: ['C'], derivative: ['C', 'M'],
    };

    const cfg = ROW_VIEWS[view] ?? ROW_VIEWS.latest;
    const resolvedView = ROW_VIEWS[view] ? view : 'latest';
    // Sorting by conviction puts unscored rows LAST rather than dropping them: a grant or an
    // exercise has no conviction by design, and hiding it would silently change the view.
    const orderBy = sortBy === 'conviction'
      ? [sql`${insiderTrades.conviction} DESC NULLS LAST`, desc(insiderTrades.filingDate)]
      : cfg.orderBy;
    const conds = [];
    // Name search shows the insider's FULL history (awards/gifts/tax included, labeled). Browse views
    // apply their open-market WHERE. So skip the view filter only when searching a specific insider.
    if (cfg.where && !name) conds.push(cfg.where);
    if (days && days > 0) conds.push(sql`${dateField} >= current_date - make_interval(days => ${days})`);
    const dayParam = (searchParams.get('day') || '').trim();
    if (minValue && minValue > 0) conds.push(gte(insiderTrades.totalValue, minValue));
    if (maxValue && maxValue > 0) conds.push(sql`${insiderTrades.totalValue} <= ${maxValue}`);
    if (minPrice && minPrice > 0) conds.push(gte(insiderTrades.pricePerShare, minPrice));
    if (maxPrice && maxPrice > 0) conds.push(sql`${insiderTrades.pricePerShare} <= ${maxPrice}`);
    if (maxDelay && maxDelay > 0) conds.push(sql`(${insiderTrades.filingDate} - ${insiderTrades.transactionDate}) <= ${maxDelay}`);
    if (name) conds.push(ilike(insiderTrades.executive, `%${name.replace(/[%_\\]/g, '')}%`));
    if (co) conds.push(eq(insiderTrades.ticker, co));
    if (role && ROLE_PATTERNS[role]) conds.push(or(...ROLE_PATTERNS[role].map((p) => ilike(insiderTrades.title, p))));
    if (txn && TXN_CODES[txn]) conds.push(inArray(insiderTrades.transactionCode, TXN_CODES[txn]));
    // Sector via the screener_meta reference (already Polygon-populated) — subquery keeps the flat select.
    if (sector) conds.push(sql`${insiderTrades.ticker} IN (SELECT ticker FROM screener_meta WHERE sector = ${sector})`);
    if (openMarketF) conds.push(inArray(insiderTrades.action, ['BUY', 'SELL']));
    if (ceocfoF) conds.push(CEO_CFO_SQL);
    if (tenb51F) conds.push(eq(insiderTrades.rule10b5_1, true));
    if (discretionaryF) conds.push(eq(insiderTrades.rule10b5_1, false));
    // The client sends a flag, not a cutoff. Which bands count as "high conviction" is
    // decided here, so retuning the model cannot strand a hardcoded number in the UI.
    if (searchParams.get('highconv') === '1') conds.push(inArray(insiderTrades.convictionBand, ['HIGH', 'VERY HIGH', 'EXTREME']));
    if (clusterF) conds.push(sql`${insiderTrades.ticker} IN (SELECT ticker FROM insider_trades WHERE superseded_by IS NULL AND action='BUY' AND transaction_date >= current_date - interval '90 days' GROUP BY ticker HAVING count(distinct executive) >= 3)`);
    if (minConviction != null && minConviction > 0) conds.push(sql`${insiderTrades.conviction} >= ${minConviction}`);
    if (bandF && CONVICTION_BANDS.includes(bandF)) conds.push(eq(insiderTrades.convictionBand, bandF));
    if (firstBuyF) conds.push(sql`${insiderTrades.transactionCode} = 'P' AND NOT EXISTS (SELECT 1 FROM insider_trades e WHERE e.superseded_by IS NULL AND e.executive = ${insiderTrades.executive} AND e.ticker = ${insiderTrades.ticker} AND e.transaction_code = 'P' AND e.transaction_date < ${insiderTrades.transactionDate})`);

    // A BASE condition, not one more optional filter: no query string can turn it off, and any
    // filter added below inherits it for free.
    conds.push(TICKER_IS_A_SYMBOL);
    conds.push(NOT_SUPERSEDED);

    const tier = await resolveUserTier();
    const isPro = tier === 'pro' || tier === 'elite';

    // ⚠️ FREE IS END-OF-DAY, ENFORCED HERE RATHER THAN IN THE RESPONSE. This is the one place every
    // row view and the total count are built from, so a Form 4 processed during today's session
    // cannot reach a Free client through any view, filter or page — and the count they are shown
    // matches the rows they can actually reach.
    //
    // ⚠️ THE COLUMN IS inserted_at, NOT filing_date. filing_date is the SEC's date and is not a
    // statement about when we processed anything; gating on it would both hide historical research
    // (a filing dated today that we ingested last week) and leak (a backfilled old filing ingested
    // minutes ago). Historical source dates are untouched — this is an access rule, not a mutation.
    const cutoff = eodCutoffIso(loggedIn ? 'member' : 'guest');
    if (cutoff) conds.push(sql`${insiderTrades.insertedAt} <= ${cutoff}::timestamptz`);

    // ── ⚠️ A SINGLE DAY, APPLIED IN THE DATABASE, BEFORE THE LIMIT ────────────────────────────
    //
    // The day filter has to be here and not in the client, and that is the whole point of the
    // feature: a reader who picks "today's buys" and shares the result is making a claim about the
    // day. A client-side filter would narrow the FIFTY ROWS this route had already chosen and
    // leave the count, the pagination and every total describing something else.
    //
    // ⚠️ AND THE BOUNDARY IS EASTERN, NOT UTC. The database runs UTC, so between 19:00 and 23:59
    // ET current_date is already tomorrow: "today" computed from it is empty every evening, at
    // exactly the hours Form 4s arrive. today and yesterday resolve from America/New_York; an
    // explicit yyyy-mm-dd is bound as a date and needs no clock at all.
    //
    // ⚠️ AND IT SITS AFTER THE CUTOFF, WHICH IS NOT COSMETIC. `latest` means "the newest day this
    // caller can actually see": measured on 2026-12-04, 473 open-market lines were filed and only
    // 79 had been ingested by that session's close, because Form 4s are filed after the bell. The
    // subquery therefore repeats the SAME cutoff — resolving it without one would point a Free
    // reader at a day they are served nothing from, which looks exactly like a broken page.
    const DAY_COL = sql.raw(searchParams.get('dateField') === 'filing' ? 'filing_date' : 'transaction_date');
    if (dayParam === 'today') {
      conds.push(sql`${dateField} = (now() at time zone 'America/New_York')::date`);
    } else if (dayParam === 'yesterday') {
      conds.push(sql`${dateField} = (now() at time zone 'America/New_York')::date - 1`);
    } else if (dayParam === 'latest') {
      conds.push(sql`${dateField} = (
        select max(d.${DAY_COL}) from insider_trades d
         where d.superseded_by is null and d.action in ('BUY','SELL')
           and d.is_derivative is not true and d.is_amendment is not true
           and d.transaction_date <= (now() at time zone 'America/New_York')::date
           ${cutoff ? sql`and d.inserted_at <= ${cutoff}::timestamptz` : sql``}
      )`);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(dayParam)) {
      conds.push(sql`${dateField} = ${dayParam}::date`);
    }
    // ⚠️ WHEN A DAY IS SELECTED, THE ROWS OBEY THE SAME EXCLUSIONS AS THE DAY'S TOTALS.
    //
    // insiderDailyActivity drops derivative lines (a written option premium is not a share price:
    // 1,154 BUY and 1,329 SELL rows in this table carry is_derivative) and amendment lines (an
    // unlinked 4/A counts its filer twice). The browse views do not, because they are the general
    // feed with other callers. Under a daily heading that divergence would put a line in the table
    // that the total above it does not count — the one inconsistency a reader finds and nobody can
    // explain.
    //
    // ⚠️ THE DEDUPLICATION IS NOT REPRODUCED HERE, AND THE PAGE SAYS SO. The aggregate collapses
    // an identical (action, ticker, insider, date, shares, value) quintuple to one line — 82 groups
    // and 92 surplus lines over 30 days, 3 on 2026-12-04 — so the table can show more lines than
    // the total counts. Both are true: the table shows every filing with its SEC link, the total
    // counts every transaction once, and the daily panel publishes the number collapsed.
    if (dayParam) {
      conds.push(sql`${insiderTrades.isDerivative} is not true`);
      conds.push(sql`${insiderTrades.isAmendment} is not true`);
    }

    const whereClause = conds.length === 1 ? conds[0] : and(...conds);

    // Server-side pagination, for everyone. ⚠️ THIS SAID "(Pro). Free tier keeps the 10-row
    // preview + lockedCount (unchanged)" — there is no preview and no lockedCount.
    const pageSize = [25, 50, 100].includes(num('pageSize')) ? num('pageSize') : 50;
    const page = Math.max(0, num('page') || 0);

    let base = db.select().from(insiderTrades);
    if (whereClause) base = base.where(whereClause);
    let countQ = db.select({ n: sql`count(*)`.mapWith(Number) }).from(insiderTrades);
    if (whereClause) countQ = countQ.where(whereClause);

    // ⚠️ THE ROW LIMIT IS ABOUT HAVING AN ACCOUNT, NOT ABOUT PAYING. This branched on isPro, so a
    // signed-in Free user got the same ten-row preview as an anonymous visitor — which made Free
    // worth nothing over logged-out and contradicted the tier model. Free is the EOD research
    // product: full history, paginated. What Pro buys is FRESHNESS, and that is the eodCutoffIso
    // predicate above, not this page size.
    // All paginated historical research is publicly available. ⚠️ THE BARE BLOCK AND THE
    // TEN-ROW PREVIEW PATH BELOW IT ARE GONE: the block returned unconditionally, so the preview
    // was unreachable, and three comments went on describing it as the live behaviour. See the
    // note at the top of this file.
    const rows = await base.orderBy(...orderBy).limit(pageSize).offset(page * pageSize);
    const [{ n: total }] = await countQ;
    const trades = await enrichRows(rows);
    return Response.json({ view: resolvedView, trades, page, pageSize, total, tier, loggedIn }, { headers: NO_STORE });
  } catch (e) {
    console.log(`[insiders_api] failed: ${e.message}`);
    return Response.json({ error: e.message }, { status: 500, headers: NO_STORE });
  }
}
