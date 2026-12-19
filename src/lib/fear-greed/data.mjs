// FEAR & GREED — the database half. Read-only, and it computes nothing it does not have to.
//
// Three queries supply every component. The panel query does its aggregation server-side because
// the alternative is shipping a million bars to Node to count how many closed above a moving
// average; the two price queries return raw closes because series.mjs owns that arithmetic.

import { sql } from 'drizzle-orm';
import { db } from '../db.js';

const rows = (res) => res?.rows ?? res ?? [];

/** The broad-market proxy. Our own licensed EOD bars, back to 1993. */
export const MARKET_SYMBOL = 'SPY';
/** High-yield corporate credit. */
export const CREDIT_RISK_SYMBOL = 'HYG';
/**
 * The safe leg of the credit comparison: 1-3 year Treasuries.
 *
 * ── ⚠️ WHY THIS IS SHY AND NOT IEF, WHICH IS WHAT IT USED TO BE ─────────────
 *
 * The component is called Credit Risk Appetite and it was not measuring credit. Against IEF
 * (7-10 year Treasuries), over 742 shared sessions:
 *
 *     corr(spread, IEF return) = -0.662  →  44% of the spread's variance was the TREASURY leg
 *     corr(spread, HYG return) = +0.153  →   2% was the CREDIT leg
 *
 * IEF's duration meant a rates move arrived as "credit appetite" whether or not credit had done
 * anything. The failure it produced is easy to state: on 67 of the 108 sessions where BOTH bond
 * ETFs fell — 62% of them — the component printed GREED, because Treasuries had fallen harder
 * than junk. 2026-09-25 was exactly that: HYG -2.52%, IEF -3.46%, component 71.7 GREED.
 *
 * Measured over the same history, against SHY:
 *
 *     corr(spread, HYG return) = +0.946  →  89% of the variance is the CREDIT leg
 *     corr(spread, SHY return) = +0.220  →   5% is the Treasury leg
 *     both legs down and the signal says GREED:  0 of 107.
 *
 * A short-duration control leg still asks the right question — is credit being paid for, relative
 * to government paper — while carrying almost none of the duration that was drowning the answer.
 *
 * ⚠️ SHY IS NOT A NEW DATA SOURCE. Same table, same licensed Tiingo EOD bars, same 762-session
 * coverage as HYG and IEF, loaded by the same loadCloses call. Nothing about ingestion changes.
 */
export const CREDIT_SAFE_SYMBOL = 'SHY';
/**
 * The volatility market, as a traded instrument. NOT the VIX — see volMarketSeries in series.mjs
 * and METHODOLOGY.excluded in model.mjs. Proprietary: this symbol appears in nothing the API
 * serves.
 */
export const VOL_MARKET_SYMBOL = 'UVXY';

/**
 * ⚠️ A LONGER LOAD FOR THE VOLATILITY MARKET, AND ONLY FOR IT.
 *
 * Every published score is ranked against a FULL 504-session window — MIN_WINDOW equals
 * NORM_WINDOW precisely so no point is ranked against a shorter history than any other. A component
 * therefore needs its moving-average warmup PLUS the whole window behind the first session it can
 * score, and this instrument's stored history begins later than SPY's.
 *
 * Measured against the store: loaded over the standard 1,500 days the first scoreable session is
 * 2024-10-29, which is 28 sessions AFTER the reporting calendar starts, so the component would be
 * absent from the opening month of the chart for no reason other than how much was fetched. Loaded
 * over its full stored history the first scoreable session is 2023-11-29 — comfortably before the
 * calendar — and every published session has it.
 *
 * This changes no arithmetic. It is how far back the query reaches, not how anything is computed:
 * the window a given session ranks against is still the 504 sessions ENDING at that session.
 */
export const VOL_MARKET_WARMUP_DAYS = 2600;

/**
 * ⚠️ THE BREADTH PANEL IS FIXED COVERAGE, NOT "EVERY TICKER WE HOLD".
 *
 * Measured: the count of tickers with 252 sessions of history behind them jumps 195 -> 1,140 ->
 * 7,000 across three dates. Those steps are BACKFILL ARTIFACTS, not changes in the market. Ranking
 * today's breadth across 7,036 names against a distribution mostly built from 1,140 names compares
 * two different populations and calls the difference sentiment.
 *
 * So the panel is the set of tickers carrying enough history to be present for the WHOLE
 * normalisation window plus the 52-week lookback. Measured at 1,068 names — roughly S&P 1500 scale
 * — with the daily eligible count varying only 1,025-1,068 (4%) across the window, which is
 * ordinary reporting lag rather than a change of universe.
 */
export const PANEL_MIN_SESSIONS = 756;
/** A panel member has to still be trading; a delisted name must not sit in the denominator. */
export const PANEL_MAX_STALE_DAYS = 7;

/** Sessions of 52-week high/low lookback. */
export const HIGH_LOW_LOOKBACK = 252;

/**
 * ⚠️ HOW MANY RECENT SESSIONS THE CACHED PANEL RECOMPUTES ON EVERY RUN.
 *
 * Deliberately the same number as store.mjs REWRITE_TAIL, and for the same reason, which that file
 * states: a past session's panel row does not drift, but its INPUTS can be corrected — a vendor can
 * restate a close, and a bar can arrive late enough to be missing when the panel first ran. Ten
 * sessions is comfortably longer than any correction window this project has seen.
 *
 * ⚠️ IT IS NOT IMPORTED FROM store.mjs ON PURPOSE: store imports the model, and a data -> store edge
 * would close a cycle. verify-fear-greed asserts the two constants are equal instead, so they cannot
 * drift apart silently.
 *
 * ticker_daily_candles carries no inserted_at or updated_at, so a correction genuinely cannot be
 * detected by query — this window IS the correction policy, not a shortcut around one.
 */
export const PANEL_REFRESH_TAIL = 10;
/** Sessions in the breadth moving average. */
export const BREADTH_MA = 50;

/**
 * Per-session breadth and net-new-highs across the stable panel.
 *
 * Both are RATIOS of the eligible count for that session, so the small day-to-day variation in
 * reporting does not move the measure.
 *
 * @returns {Promise<Array<{date,eligible,breadth,strength}>>} oldest first
 */
/**
 * ⚠️ THE CANONICAL PANEL COMPUTATION, UNBOUNDED AND UNCHANGED. Every optimisation is validated
 * against THIS, and it remains the path taken whenever the cache is empty or a caller asks for
 * `full`. An optimisation that also seeds its own baseline proves nothing, so this function is
 * deliberately left exactly as it was — 287,622ms and all.
 */
export async function loadPanelSeriesFull(dbc = db, sqlc = sql, { sinceDays = 1500 } = {}) {
  const res = await dbc.execute(sqlc`
    with panel as (
      select ticker from ticker_daily_candles
       where close > 0
       group by ticker
      having count(*) >= ${PANEL_MIN_SESSIONS}
         and max(date) >= (current_date - make_interval(days => ${PANEL_MAX_STALE_DAYS}))),
    w as (
      select c.ticker, c.date, c.close,
             avg(c.close) over (partition by c.ticker order by c.date
                                rows between ${BREADTH_MA - 1} preceding and current row) sma,
             count(*)     over (partition by c.ticker order by c.date
                                rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) n,
             max(c.close) over (partition by c.ticker order by c.date
                                rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) hi,
             min(c.close) over (partition by c.ticker order by c.date
                                rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) lo
        from ticker_daily_candles c
        join panel p on p.ticker = c.ticker
       where c.close > 0)
    select date::text as date,
           count(*)::int as eligible,
           avg(case when close > sma then 1.0 else 0.0 end)::float8 as breadth,
           ((count(*) filter (where close >= hi) - count(*) filter (where close <= lo))::float8
             / nullif(count(*), 0)) as strength
      from w
     where n >= ${HIGH_LOW_LOOKBACK}
       and date >= (current_date - make_interval(days => ${sinceDays}))
     group by date
     order by date`);
  return rows(res).map((r) => ({
    date: String(r.date),
    eligible: Number(r.eligible),
    breadth: Number(r.breadth),
    strength: Number(r.strength),
  }));
}


// ═══════════════════════════════════════════════════════════════════════════
//  THE CACHED PANEL SERIES — fear_greed_panel_daily
// ═══════════════════════════════════════════════════════════════════════════
//
// loadPanelSeriesFull above is 287,622ms of a 293,946ms build, against maxDuration = 300. The panel
// grew from the "~1,000 tickers" its route comment describes to 5,203, and the build with it; the
// job was returning intermittent 500s with six seconds of headroom. It is also pure waste — the
// build computed ~1,033 sessions a day so the store could discard 1,020 of them.
//
// ── ⚠️ WHY THE OBVIOUS FIX IS WRONG, AND HOW THAT WAS ESTABLISHED ───────────
//
// Bounding the window input by CALENDAR DAYS looks correct and is not. Measured against the stored
// canonical rows at three depths:
//
//     420d    20,099ms   15/15 sessions wrong, worst Δeligible 13
//     730d    70,614ms   15/15 wrong, worst Δ 4
//    1095d   134,959ms   15/15 wrong, worst Δ 1
//
// It converges and never arrives. The frame is `rows between 251 preceding`, so a ticker's 252-row
// window reaches back as far as THAT TICKER's history is sparse — for some securities, years. No
// number of calendar days is simultaneously correct for 5,203 tickers. A first attempt at this
// shipped-quality mistake changed 251 of 1,033 rows, each by exactly one ticker.
//
// ROWS is the unit the frame uses, so the bound is expressed in rows: take each panel ticker's most
// recent (HIGH_LOW_LOOKBACK + tail) sessions through the (ticker, date) unique index, and the frame
// sees precisely the rows it would have seen unbounded. Exact by construction, not by margin.
//
// Measured, versus the 285,999ms unbounded baseline, with ZERO mismatches at every size:
//     tail=1    11,671ms  24.5x      tail=30   16,839ms  17.0x
//     tail=10   13,372ms  21.4x      tail=60   43,843ms   6.5x

const panelRow = (r) => ({
  date: String(r.date),
  eligible: Number(r.eligible),
  breadth: Number(r.breadth),
  strength: r.strength == null ? null : Number(r.strength),
});

/** Cached sessions within the requested reach, oldest first. */
async function readPanelCache(dbc, sqlc, sinceDays) {
  const res = await dbc.execute(sqlc`
    select date::text as date, eligible, breadth, strength
      from fear_greed_panel_daily
     where date >= (current_date - make_interval(days => ${sinceDays}))
     order by date asc`);
  return rows(res).map(panelRow);
}

/**
 * Recompute the most recent `tail` sessions exactly, bounded by rows per ticker.
 *
 * ⚠️ THE SLICE IS HIGH_LOW_LOOKBACK + tail, NOT HIGH_LOW_LOOKBACK. The oldest session in the tail
 * still needs 251 rows beneath it, so the per-ticker slice carries the tail on top of a full frame.
 * Taking only 252 would silently truncate the oldest tail rows' windows.
 */
export async function computePanelTail(dbc = db, sqlc = sql, { tail = PANEL_REFRESH_TAIL } = {}) {
  const perTicker = HIGH_LOW_LOOKBACK + tail;
  const res = await dbc.execute(sqlc`
    with panel as (
      select ticker from ticker_daily_candles
       where close > 0
       group by ticker
      having count(*) >= ${PANEL_MIN_SESSIONS}
         and max(date) >= (current_date - make_interval(days => ${PANEL_MAX_STALE_DAYS}))),
    recent as (
      select p.ticker, c.date, c.close
        from panel p
        cross join lateral (
          select c2.date, c2.close
            from ticker_daily_candles c2
           where c2.ticker = p.ticker and c2.close > 0
           order by c2.date desc
           limit ${perTicker}
        ) c),
    w as (
      select ticker, date, close,
             avg(close) over (partition by ticker order by date
                              rows between ${BREADTH_MA - 1} preceding and current row) sma,
             count(*)   over (partition by ticker order by date
                              rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) n,
             max(close) over (partition by ticker order by date
                              rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) hi,
             min(close) over (partition by ticker order by date
                              rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) lo
        from recent)
    select date::text as date,
           count(*)::int as eligible,
           avg(case when close > sma then 1.0 else 0.0 end)::float8 as breadth,
           ((count(*) filter (where close >= hi) - count(*) filter (where close <= lo))::float8
             / nullif(count(*), 0)) as strength
      from w
     where n >= ${HIGH_LOW_LOOKBACK}
     group by date
     order by date desc
     limit ${tail}`);
  return rows(res).map(panelRow).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * Upsert computed sessions.
 *
 * ⚠️ CONCURRENCY IS HANDLED BY THE SHAPE, NOT BY A LOCK HELD ACROSS THE COMPUTE. Each row is an
 * independent function of stored candles, the primary key is the session, and the upsert writes only
 * where a value actually differs — so two overlapping runs converge on identical rows and neither
 * can leave a partial session behind. There is nothing a second writer could interleave into.
 */
async function savePanelRows(dbc, sqlc, series) {
  if (!series.length) return 0;
  let n = 0;
  for (const r of series) {
    const res = await dbc.execute(sqlc`
      insert into fear_greed_panel_daily (date, eligible, breadth, strength, computed_at)
      values (${r.date}::date, ${r.eligible}, ${r.breadth}, ${r.strength}, now())
      on conflict (date) do update
         set eligible = excluded.eligible, breadth = excluded.breadth,
             strength = excluded.strength, computed_at = now()
       where fear_greed_panel_daily.eligible is distinct from excluded.eligible
          or fear_greed_panel_daily.breadth  is distinct from excluded.breadth
          or fear_greed_panel_daily.strength is distinct from excluded.strength
      returning 1`);
    n += rows(res).length;
  }
  return n;
}

/**
 * The panel series, served from cache with a freshly recomputed tail.
 *
 * ⚠️ IT FALLS BACK TO THE CANONICAL COMPUTATION, NEVER TO A GAP. An empty cache (a fresh database, or
 * the table dropped as a rollback) takes the full path, so removing the table restores the previous
 * behaviour with no code change. A FAILED tail recompute returns the cache unchanged rather than
 * throwing: build.mjs publishes only what it can compute and leaves the previous index in place, and
 * serving yesterday's panel is strictly better than failing the run — which is the behaviour
 * requirement this replaced.
 */
export async function loadPanelSeries(dbc = db, sqlc = sql, { sinceDays = 1500, tail = PANEL_REFRESH_TAIL, full = false } = {}) {
  if (full) return loadPanelSeriesFull(dbc, sqlc, { sinceDays });

  let cached = [];
  try {
    cached = await readPanelCache(dbc, sqlc, sinceDays);
  } catch (e) {
    console.warn(`[fear-greed] panel cache unreadable, computing in full: ${e.message}`);
    return loadPanelSeriesFull(dbc, sqlc, { sinceDays });
  }
  if (!cached.length) {
    console.log('[fear-greed] panel cache empty — computing in full and seeding it');
    const fullSeries = await loadPanelSeriesFull(dbc, sqlc, { sinceDays });
    try { await savePanelRows(dbc, sqlc, fullSeries); } catch (e) {
      console.warn(`[fear-greed] panel cache seed failed: ${e.message}`);
    }
    return fullSeries;
  }

  let fresh = [];
  try {
    fresh = await computePanelTail(dbc, sqlc, { tail });
    await savePanelRows(dbc, sqlc, fresh);
  } catch (e) {
    // The cache is a complete, previously-canonical series; serving it is a correct answer.
    console.warn(`[fear-greed] panel tail recompute failed, serving cache: ${e.message}`);
    return cached;
  }

  // The tail wins wherever the two overlap — it is the newer computation of the same sessions.
  const merged = new Map(cached.map((r) => [r.date, r]));
  for (const r of fresh) merged.set(r.date, r);
  return [...merged.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Daily closes for one symbol, oldest first. */
export async function loadCloses(dbc = db, sqlc = sql, symbol, { sinceDays = 1500 } = {}) {
  const res = await dbc.execute(sqlc`
    select date::text as date, close::float8 as close
      from ticker_daily_candles
     where ticker = ${String(symbol).toUpperCase()}
       and close > 0
       and date >= (current_date - make_interval(days => ${sinceDays}))
     order by date asc`);
  return rows(res).map((r) => ({ date: String(r.date), close: Number(r.close) }));
}

/** How many sessions of price history each component needs behind its first reported value. */
export const WARMUP_DAYS = 1500;

/**
 * ⚠️ THE MARKET SERIES WAS SELF-LIMITED, AND FOR NO REASON.
 *
 * Momentum and Realized Volatility both read SPY. The table holds 8,472 SPY sessions back to
 * 1993-01-29, but the default reach above fetched only 1,030 of them, so Momentum scored 403
 * sessions and Realized Volatility 506 — out of a possible 7,845 and 7,948. That was a query
 * limit masquerading as a data limit.
 *
 * ⚠️ IT CHANGES NO CURRENT SCORE, AND THAT IS THE POINT. Every session still ranks against the
 * 504 observations ENDING at it, so a longer reach cannot touch a reading that already had a
 * full window. What it changes is coverage at the FRONT of the record: sessions where these two
 * components were reported absent purely because the fetch had not reached far enough back now
 * carry them, and the composite for those sessions is built from more components.
 *
 * ⚠️ AND IT DOES NOT TOUCH THE BREADTH PANEL, deliberately. See PANEL_MIN_SESSIONS: the eligible
 * universe is 1-8 names before 2019 and 191 as recently as 2024-09-11, so reaching further back
 * there would rank a thousand-name breadth reading against a handful of large caps and call the
 * difference sentiment. SPY is one instrument with one continuous history and has no such
 * problem.
 */
export const MARKET_WARMUP_DAYS = 12500;

/**
 * ⚠️ SAFE-HAVEN DEMAND READS THE ADJUSTED STORE, NOT THE CANDLE TABLE.
 *
 * The equity leg and the defensive legs must be on the SAME basis, and that basis has to be total
 * return: our candle table is split-adjusted only, so a bond leg read from it is missing its
 * coupons. TLT's price-only return since 2002 is -4% against a +121% total return — a price-only
 * stocks-versus-bonds spread is largely a yield-differential artifact. See adjusted-store.mjs.
 *
 * ⚠️ THE DEFENSIVE LEG IS INTERMEDIATE TREASURIES AND GOLD, in equal parts, because Treasuries
 * alone invert during a rate shock — measured at 50.2 against 24.8 on the 175 sessions where long
 * Treasuries were in their worst decile while equities fell. Gold is in the basket for being a
 * non-rates defensive asset, not for improving any particular reading.
 */
export const SAFE_HAVEN_EQUITY_SYMBOL = 'SPY';
export const SAFE_HAVEN_DEFENSIVE_SYMBOLS = ['IEF', 'GLD'];
