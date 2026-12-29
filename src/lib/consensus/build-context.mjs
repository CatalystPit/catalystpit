// BUILD CONTEXT — the same rows, fetched once for many tickers instead of once per ticker.
//
// ── ⚠️ WHAT THIS IS, AND WHAT IT IS EMPHATICALLY NOT ────────────────────────
//
// It is a DATA ACCESS layer and nothing else. It issues the same queries the evidence resolvers
// issue, with `ticker = $1` widened to `ticker = ANY($1)`, and hands each resolver exactly the rows
// its own query would have returned. Every calculation, threshold, window, weight and conclusion
// stays where it already lives and runs on the same input.
//
// It is NOT a second evidence engine. Nothing here interprets a filing, scores a family or decides
// what qualifies. If you find yourself adding a rule to this file, it belongs somewhere else.
//
// ── ⚠️ THE PROBLEM IT SOLVES ────────────────────────────────────────────────
//
// A board build resolves two evidence engines plus a reaction attach per candidate, which
// instrumentation put at 16 database round trips each:
//
//   3,309 candidates x 16 = 52,944 round trips
//
// Individual queries are fast — every one except the 13F aggregate is sub-millisecond in isolation.
// The build did not fit in a 300s invocation because of the COUNT of round trips, not their cost.
// Production measured ~116-122ms per ticker across four runs, needing ~400s.
//
// ── ⚠️ CHUNKED, NOT ALL-AT-ONCE ─────────────────────────────────────────────
//
// Twelve years of daily candles for 3,309 tickers is ~2.2M bars, which is not something to hold in
// one map inside a 3009MB function. The board loads a CHUNK of candidates, builds those setups from
// memory, drops the chunk and moves on. Round trips become (candidates / CHUNK) x families rather
// than candidates x families, and peak memory stays proportional to the chunk.
//
// ── ⚠️ TWO DISJOINT PRICE WINDOWS SERVE TWO READERS ──────────────────────────
//
// Market facts read 400 days of OHLC; reactions use only date and close over the longer evidence
// window. Split the history at one conservative UTC boundary, never fetch volume, and keep the
// full-history structure reader on its own independent query.

import { CONSTANTS } from './consensus-v1.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../licensing/providers.mjs';
import { lastCompletedSession } from '../market/market-session.mjs';
import { HISTORY_WINDOW_DAYS, DISPLAY_WINDOW_DAYS } from '../evidence/resolve.js';
import { BAR_DAYS } from './market-facts.js';
import { ANCHOR_PAD_DAYS } from '../evidence/reaction-data.js';
import { MAX_RELEVANCE_DAYS } from '../evidence/company-events.mjs';
import { HISTORY_DAYS as CANDLE_DAYS } from '../structure/structure-data.js';

const rowsOf = (res) => res?.rows ?? res ?? [];
const upper = (t) => String(t || '').toUpperCase();

/**
 * How many candidates are loaded and built at a time.
 *
 * ⚠️ A MEMORY BOUND, NOT A PERFORMANCE KNOB. The dominant term is candles: ~700 bars per ticker on
 * average and 3,015 at the worst, so 400 tickers is roughly 280k bars in flight. Raising it buys
 * almost nothing — the round-trip count is already down by two orders of magnitude — and risks the
 * function's memory ceiling on a chunk of large-cap names.
 */
export const CHUNK = 400;

/**
 * ⚠️ EVERY WINDOW IS IMPORTED FROM THE MODULE THAT OWNS IT. NEVER RETYPED.
 *
 * This is not stylistic. The first version of this file hard-coded 45 days for the consensus
 * families because that looked like the obvious number; the real values are insiders 90, congress
 * 90, catalysts 14. The equivalence test caught it as 70 of 120 setups differing — CRM flipped from
 * MIXED to NEGATIVE because its congress family saw 5 events instead of 8 and a catalyst appeared
 * that the real window excludes. A duplicated constant here is a silent methodology change.
 */
/**
 * ⚠️ A STRICT margin over the deepest anchor, not a round-up. reaction-data computes fromISO from a
 * JS timestamp (toISOString) while the candle query bounds on Postgres current_date, so the two can
 * disagree by a day either side of midnight UTC. verify-consensus-build-context asserts STRICTLY
 * greater than resolveHistoryDays + 12 for that reason, and it is right to.
 */
const CANDLE_BOUNDARY_MARGIN_DAYS = 3;
export const WINDOWS = Object.freeze({
  consensusInsiderDays: CONSTANTS.activationWindowDays.insiders,
  consensusCongressDays: CONSTANTS.activationWindowDays.congress,
  consensusCatalystDays: CONSTANTS.activationWindowDays.catalysts,
  resolveHistoryDays: HISTORY_WINDOW_DAYS,
  /** form 144 reads only the display window */
  resolveDisplayDays: DISPLAY_WINDOW_DAYS,
  /** the press-release query's own bound */
  pressDays: MAX_RELEVANCE_DAYS,
  /**
   * ⚠️ SIZED FOR THE READERS THAT ACTUALLY RUN HERE, NOT FOR tickerStructure.
   *
   * This was CANDLE_DAYS — HISTORY_DAYS from structure-data.js, 365*12 = 4,380 days. But
   * tickerStructure() is imported in exactly two places: /api/structure/route.js, and this file,
   * which imports only the CONSTANT and never the function. Structure does not execute on the
   * batch path at all, so every chunk was loading twelve years of candles for a reader that was
   * not there. /api/structure keeps its own per-ticker full-history load (ctx is null there), so
   * its window is untouched.
   *
   * The two readers that DO run here are strict subsets, exactly as loadDailyHistory says:
   *   market-facts.js      BAR_DAYS                          = 400
   *   reaction-data.js     HISTORY_WINDOW_DAYS + ANCHOR_PAD   = 1460 + 12 = 1472
   * reaction-data anchors no earlier than HISTORY_WINDOW_DAYS and pads 12 days behind it, which
   * is the bound its own comment records, so 1,472 is the deepest row either can read.
   *
   * ⚠️ DERIVED, NOT A LITERAL. The WINDOWS doc above warns that a duplicated constant here is a
   * silent methodology change; the same applies to a hand-copied 1472. If either reader widens
   * its window this follows automatically, and verify-consensus-windows.mjs asserts the identity.
   *
   * Measured 2026-12-19 on a real 400-ticker chunk: 338,183 rows at 4,380 days vs 219,650 at
   * 1,472 — 1.54x, 118,533 fewer rows per call. pg_stat_statements had this query at 31,246
   * calls returning 10,218,240,879 rows (327,025/call) and 18.8 hours of execution over 19 days,
   * the largest single source of Neon egress on the account.
   */
  candleDays: Math.max(BAR_DAYS, HISTORY_WINDOW_DAYS + ANCHOR_PAD_DAYS + CANDLE_BOUNDARY_MARGIN_DAYS),
  /** evidence/resolve.js institutionEvidence BREADTH_LOOKBACK_DAYS / BREADTH_QUARTERS */
  breadthDays: 900,
  breadthQuarters: 9,
});

/**
 * Group flat rows into Map<ticker, rows[]>, preserving the order the database returned them in.
 *
 * ⚠️ ORDER IS PART OF THE CONTRACT. Every per-ticker query carried an ORDER BY, and downstream code
 * reads `r[0]` as "the newest". The batched queries order by (ticker, <the same key>) so that
 * slicing by ticker reproduces each original result set exactly.
 */
function groupByTicker(rows, key = 'ticker') {
  const m = new Map();
  for (const r of rows) {
    const t = upper(r[key]);
    if (!t) continue;
    const list = m.get(t);
    if (list) list.push(r); else m.set(t, [r]);
  }
  return m;
}

/**
 * The loaded rows for one chunk of candidates.
 *
 * `rows(family, ticker)` always returns an array — empty when that ticker has none — so a resolver
 * can use it exactly where it used its own query result.
 */
export class BuildContext {
  constructor(tickers, families) {
    this.tickers = new Set(tickers.map(upper));
    this.families = families;                      // Map<string, Map<ticker, rows[]>>
  }

  /** Whether this context covers the ticker at all. A miss must fall back, never return empty. */
  covers(ticker) { return this.tickers.has(upper(ticker)); }

  has(family) { return this.families.has(family); }

  rows(family, ticker) {
    if (!this.covers(ticker)) return null;         // ⚠️ null means "not loaded", not "none"
    const f = this.families.get(family);
    if (!f) return null;
    return f.get(upper(ticker)) || [];
  }
}

/**
 * Load every per-ticker evidence input for a chunk of candidates.
 *
 * ⚠️ EACH QUERY BELOW IS THE RESOLVER'S OWN QUERY, WIDENED. Same columns, same predicates, same
 * ORDER BY, and the per-ticker LIMIT reproduced with row_number() over a ticker partition — because
 * three of these limits genuinely truncate (measured: insider 4,790 rows against a 2,000 limit,
 * consensus insider 874 against 400, press releases 402 against 60) and dropping the limit would
 * hand the resolver more rows than it asked for.
 *
 * @param {string[]} tickers the chunk
 * @returns {Promise<BuildContext>}
 */
export async function loadBuildContext(db, sql, tickers, { now = Date.now() } = {}) {
  const list = [...new Set(tickers.map(upper))].filter(Boolean);
  const arr = `{${list.join(',')}}`;
  const families = new Map();
  if (!list.length) return new BuildContext(list, families);

  const W = WINDOWS;
  // A single UTC date boundary defines both queries, even if the chunk crosses midnight.
  // Market facts use wall-clock Date.now(), so pad that same clock for in-flight chunk work.
  const marketFrom = new Date(Date.now() - (BAR_DAYS + CANDLE_BOUNDARY_MARGIN_DAYS) * 86400000).toISOString().slice(0, 10);
  const through = lastCompletedSession();

  // Every load is independent; they go out together and the chunk waits once.
  const [
    consInsider, consCongress, consCatalyst, consInstitution,
    resInsider, resCongress, resCatalyst, res144, res13d, resPress, resBreadth,
    oldCloses, recentBars, priceQuality, priceBreaks,
  ] = await Promise.all([
    // ── consensus/evidence.js ────────────────────────────────────────────────
    db.execute(sql`
      select * from (
        select ticker, id, action, transaction_code, total_value, executive, filing_date, accession,
               coalesce(rule_10b5_1, false) as planned,
               coalesce(is_officer, false) as officer, coalesce(is_director, false) as director,
               row_number() over (partition by ticker order by filing_date desc, accession desc, id desc) rn
          from insider_trades
         where ticker = any(${arr}::text[])
           and filing_date >= (current_date - make_interval(days => ${W.consensusInsiderDays}))
           and total_value > 0) t
       where rn <= 400
       order by ticker, filing_date desc, accession desc, id desc`),
    db.execute(sql`
      select * from (
        select ticker, id, action, amount_mid, member_slug, disclosure_date, transaction_date,
               row_number() over (partition by ticker order by disclosure_date desc, id desc) rn
          from congress_trades
         where ticker = any(${arr}::text[])
           and disclosure_date >= (current_date - make_interval(days => ${W.consensusCongressDays}))) t
       where rn <= 200
       order by ticker, disclosure_date desc, id desc`),
    db.execute(sql`
      select * from (
        select ticker, items, material, filed_at, accession, report_date,
               row_number() over (partition by ticker order by filed_at desc) rn
          from eightk_filings
         where ticker = any(${arr}::text[])
           and filed_at >= (now() - make_interval(days => ${W.consensusCatalystDays}))) t
       where rn <= 40
       order by ticker, filed_at desc`),
    // ⚠️ THE 13F ROLL-UP, AGGREGATED SERVER-SIDE PER TICKER. The per-ticker version opened with two
    // max(quarter) probes; batched, the latest two quarters are derived once for the whole chunk.
    // Same definition: the newest quarter the ticker appears in, and the newest strictly before it.
    db.execute(sql`
      with t(ticker) as (select unnest(${arr}::text[])),
      -- ⚠️ ONE INDEX PROBE PER TICKER, STILL ONE ROUND TRIP. A select-distinct over ticker+quarter
      -- across the chunk reads every historical row for 400 names; a correlated max() rides
      -- idx_fund_holdings_ticker_quarter backwards and stops at the first entry.
      tq as (
        select t.ticker,
               (select max(h.quarter) from fund_holdings h where h.ticker = t.ticker) as cur
          from t),
      tq2 as (
        select tq.ticker, tq.cur,
               (select max(h.quarter) from fund_holdings h
                 where h.ticker = tq.ticker and h.quarter < tq.cur) as prev
          from tq where tq.cur is not null),
      -- ⚠️ TWO EQUALITY SEEKS, NOT AN OR. "h.quarter = cur OR h.quarter = prev" cannot use
      -- idx_fund_holdings_qoq (quarter, ticker) INCLUDE (cik, shares); expanding the two quarters
      -- into rows and joining on equality can. Measured on a 400-ticker chunk: 9,619ms -> 1,924ms,
      -- byte-identical output.
      tq3 as (
        select ticker, cur as quarter, true as is_cur from tq2
        union all
        select ticker, prev, false from tq2 where prev is not null),
      -- ⚠️ ONLY MANAGERS WHO REPORTED FOR BOTH QUARTERS ARE COMPARABLE, and this must stay
      -- byte-for-byte equivalent to the per-ticker query in consensus/evidence.js — that file
      -- carries the measurement of what counting the others cost (NVDA -0.65 → +0.13).
      --
      -- Keyed on the DISTINCT (cur, prev) pairs in the chunk rather than per ticker: almost every
      -- ticker shares one pair, so this is a few thousand rows instead of a filer list per name.
      -- Measured warm against production at the size the board actually builds — 160 tickers —
      -- 5.9s against 6.4s before, i.e. no regression; at the CHUNK maximum of 400 it is 10.7s
      -- against 9.1s. The cron publishes its own duration, so a chunk that grows into a problem
      -- says so on the heartbeat.
      -- Materialize the comparable list once per distinct quarter pair. Otherwise the planner
      -- can inline the CTE and re-probe fund_filings per holding.
      pairs as materialized (select distinct cur, prev from tq2 where prev is not null),
      filed_both as materialized (
        select p.cur, p.prev, f.cik
          from pairs p
          join fund_filings f on f.quarter = p.cur
         where exists (select 1 from fund_filings g where g.cik = f.cik and g.quarter = p.prev)),
      quarter_disclosure as materialized (
        select f.quarter, max(f.filed_date)::text as disclosed_at
          from fund_filings f
          join (select distinct cur from tq2) q on q.cur = f.quarter
         group by f.quarter),
      per_fund as (
        select h.ticker, h.cik,
               sum(case when tq3.is_cur then h.shares else 0 end) as cur_sh,
               sum(case when not tq3.is_cur then h.shares else 0 end) as prev_sh
          from tq3
          join fund_holdings h on h.quarter = tq3.quarter and h.ticker = tq3.ticker
         where h.put_call = ''
         group by h.ticker, h.cik),
      marked as (
        select pf.*, (fb.cik is not null) as comparable
          from per_fund pf
          join tq2 on tq2.ticker = pf.ticker
          left join filed_both fb
            on fb.cur = tq2.cur and fb.prev = tq2.prev and fb.cik = pf.cik)
      select tq2.ticker,
             tq2.cur::text as quarter_end,
             qd.disclosed_at,
             count(*) filter (where pf.comparable and pf.cur_sh > pf.prev_sh)::int as increased,
             count(*) filter (where pf.comparable and pf.cur_sh < pf.prev_sh and pf.cur_sh > 0)::int as reduced,
             count(*) filter (where pf.comparable and pf.prev_sh = 0 and pf.cur_sh > 0)::int as initiated,
             count(*) filter (where pf.comparable and pf.cur_sh = 0 and pf.prev_sh > 0)::int as exited,
             count(*) filter (where pf.cur_sh > 0)::int as holders,
             count(*) filter (where not pf.comparable and pf.prev_sh > 0 and pf.cur_sh = 0)::int as not_yet_reported
        from tq2 left join marked pf on pf.ticker = tq2.ticker
        left join quarter_disclosure qd on qd.quarter = tq2.cur
       group by tq2.ticker, tq2.cur, qd.disclosed_at`),

    // ── evidence/resolve.js ──────────────────────────────────────────────────
    db.execute(sql`
      select * from (
        select ticker, id, action, transaction_code, total_value, shares, executive, title,
               filing_date, accession, filing_url,
               -- ⚠️ MIRRORS insiderEvidence's OWN SELECT, AND MUST. This hands the resolver the
               -- rows its query would have returned; a column missing here is a field the resolver
               -- silently sees as null on the batched path only, so the Consensus board and the
               -- alert worker would disagree with the ticker page about the same filing.
               transaction_date, price_per_share,
               coalesce(rule_10b5_1, false) as planned,
               coalesce(is_derivative, false) as derivative,
               coalesce(superseded_by, '') as superseded,
               coalesce(is_officer, false) as officer, coalesce(is_director, false) as director,
               row_number() over (partition by ticker order by filing_date desc, accession desc, id desc) rn
          from insider_trades
         where ticker = any(${arr}::text[])
           and filing_date >= (current_date - make_interval(days => ${W.resolveHistoryDays}))
           and total_value > 0) t
       where rn <= 2000
       order by ticker, filing_date desc, accession desc, id desc`),
    db.execute(sql`
      select * from (
        select ticker, id, action, amount_mid, amount_min, amount_range, member_slug, representative,
               party, chamber, state, disclosure_date, transaction_date, link,
               row_number() over (partition by ticker order by disclosure_date desc, id desc) rn
          from congress_trades
         where ticker = any(${arr}::text[])
           and disclosure_date >= (current_date - make_interval(days => ${W.resolveHistoryDays}))) t
       where rn <= 1000
       order by ticker, disclosure_date desc, id desc`),
    db.execute(sql`
      select * from (
        select ticker, items, coalesce(material, false) as material, filed_at, accession,
               report_date, filing_url, primary_doc_url,
               row_number() over (partition by ticker order by filed_at desc) rn
          from eightk_filings
         where ticker = any(${arr}::text[])
           and filed_at >= (now() - make_interval(days => ${W.resolveHistoryDays}))) t
       where rn <= 1000
       order by ticker, filed_at desc`),
    db.execute(sql`
      select * from (
        select ticker, accession, seller, relationship, shares, aggregate_value, shares_outstanding,
               approx_sale_date, filed_at, primary_doc_url, filing_url,
               row_number() over (partition by ticker order by filed_at desc) rn
          from form144_filings
         where ticker = any(${arr}::text[])
           and filed_at >= (now() - make_interval(days => ${W.resolveDisplayDays}))) t
       where rn <= 100
       order by ticker, filed_at desc`),
    db.execute(sql`
      select * from (
        select ticker, accession, issuer_name, security_class, form_type, is_amendment, filer_name,
               filer_type, pct_of_class, shares, item4_codes, date_of_event, group_key, filed_at,
               primary_doc_url, filing_url,
               row_number() over (partition by ticker order by filed_at desc) rn
          from schedule13d_filings
         where ticker = any(${arr}::text[])
           and filed_at >= (now() - make_interval(days => ${W.resolveHistoryDays}))) t
       where rn <= 200
       order by ticker, filed_at desc`),
    // ⚠️ primary_events MATCHES ON AN ARRAY COLUMN, so one row can belong to several candidates.
    // unnest expands it to one row per (candidate, event), which is what the per-ticker query
    // returned for each of them. The `&&` prefilter keeps the scan off rows for nobody in the chunk.
    db.execute(sql`
      select * from (
        select tk.ticker, p.seq, p.source,
               coalesce(p.source_headline, p.headline) as headline, p.summary,
               p.published_at, p.canonical_url, p.original_url, p.content_hash,
               row_number() over (partition by tk.ticker order by p.published_at desc, p.seq desc) rn
          from primary_events p
          cross join lateral unnest(p.tickers) as tk(ticker)
         where p.tickers && ${arr}::text[]
           and tk.ticker = any(${arr}::text[])
           and p.published_at >= (now() - make_interval(days => ${W.pressDays}))) t
       where rn <= 60
       order by ticker, published_at desc, seq desc`),
    db.execute(sql`
      select * from (
        -- fund_holdings_breadth — the precomputed summary, see scripts/migrate-fund-breadth.mjs.
        -- Identical result, validated across all 123,692 (ticker,quarter) pairs with zero mismatches.
        -- An empty put_call is BAKED INTO the summary, which is why that filter is gone here.
        -- ⚠️ breadth::bigint IS LOAD-BEARING. count(distinct cik) is bigint and the driver returns it as a
        -- STRING (6198 quoted); the summary column is integer and returns a NUMBER. Without the cast the
        -- row shape changes and a strict comparison downstream silently changes behaviour. Measured.
        select ticker, quarter, breadth::bigint as breadth,
               row_number() over (partition by ticker order by quarter desc) rn
          from fund_holdings_breadth
         where ticker = any(${arr}::text[])
           and quarter >= (current_date - make_interval(days => ${W.breadthDays}))) t
       where rn <= ${W.breadthQuarters}
       order by ticker, quarter desc`),

    // Disjoint date ranges: old sessions need only close for reactions; recent bars serve both.
    // Full-history structure is deliberately NOT loaded; its independent query remains intact.
    db.execute(sql`
      select ticker, date::text as date, close
        from ticker_daily_candles
       where ticker = any(${arr}::text[])
         and date >= (current_date - make_interval(days => ${W.candleDays}))
         and date < ${marketFrom}::date
         and date <= ${through}::date
         and source = any(${sql.raw(SRC)})
         and extract(isodow from date) between 1 and 5
       order by ticker, date asc`),
    db.execute(sql`
      select ticker, date::text as date, open, high, low, close
        from ticker_daily_candles
       where ticker = any(${arr}::text[])
         and date >= (current_date - make_interval(days => ${W.candleDays}))
         and date >= ${marketFrom}::date
         and date <= ${through}::date
         and source = any(${sql.raw(SRC)})
         and extract(isodow from date) between 1 and 5
       order by ticker, date asc`),
    db.execute(sql`
      select ticker, coalesce(usable, true) as usable, reason,
             last_break::text as last_break, break_count
        from ticker_price_quality where ticker = any(${arr}::text[])`),
    db.execute(sql`
      select ticker, break_date::text as break_date
        from ticker_price_breaks where ticker = any(${arr}::text[])`),
  ]);

  families.set('consensus.insider', groupByTicker(rowsOf(consInsider)));
  families.set('consensus.congress', groupByTicker(rowsOf(consCongress)));
  families.set('consensus.catalyst', groupByTicker(rowsOf(consCatalyst)));
  families.set('consensus.institution', groupByTicker(rowsOf(consInstitution)));
  families.set('resolve.insider', groupByTicker(rowsOf(resInsider)));
  families.set('resolve.congress', groupByTicker(rowsOf(resCongress)));
  families.set('resolve.catalyst', groupByTicker(rowsOf(resCatalyst)));
  families.set('resolve.form144', groupByTicker(rowsOf(res144)));
  families.set('resolve.sched13d', groupByTicker(rowsOf(res13d)));
  families.set('resolve.press', groupByTicker(rowsOf(resPress)));
  families.set('resolve.breadth', groupByTicker(rowsOf(resBreadth)));
  // Append the disjoint recent segment in date order. Both maps share recent row references.
  families.set('price.reaction-closes', groupByTicker([...rowsOf(oldCloses), ...rowsOf(recentBars)]));
  families.set('price.market-bars', groupByTicker(rowsOf(recentBars)));
  families.set('price.quality', groupByTicker(rowsOf(priceQuality)));
  families.set('price.breaks', groupByTicker(rowsOf(priceBreaks)));

  return new BuildContext(list, families);
}

/** Split the candidate list into chunks of at most CHUNK. */
export function chunkTickers(tickers, size = CHUNK) {
  const out = [];
  for (let i = 0; i < tickers.length; i += size) out.push(tickers.slice(i, i + size));
  return out;
}
