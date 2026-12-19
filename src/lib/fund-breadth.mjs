// Maintains fund_holdings_breadth, the precomputed institutional-breadth summary that three readers
// now use instead of aggregating fund_holdings. See scripts/migrate-fund-breadth.mjs for the why and
// for the full correctness argument; this file is only the refresh.
//
// ── THE SHAPE OF THE REFRESH, AND WHY IT IS PER-QUARTER ──────────────────────
// The summary is a PURE FUNCTION of fund_holdings, recomputed per quarter and never incrementally
// adjusted. Nothing here adds or subtracts a delta. That is deliberate: an incremental counter would
// have to be told about amendments, restatements, backfills, deletions, ticker remaps and duplicate
// positions individually, and each of those is a chance to drift permanently. Recomputing a whole
// quarter cannot drift — it can only be stale, and staleness is bounded by how often this runs.
//
// 13F data is QUARTERLY. This runs from the hourly institutions-universe cron, right after the only
// writer to fund_holdings. An hour of staleness on a number that changes four times a year is not a
// freshness regression.
//
// ⚠️ THE CALLER GATES IT; DO NOT CALL THE FAST PATH ON A TIMER. refreshBreadth() with full=false
// still has to aggregate all 20.6M rows to compute the fingerprints and decide there is nothing to
// do — measured at 134,836ms on an unchanged database. So institutions-universe calls it only when
// its own ingest actually stored filings, and once a day with full=true. Calling it unconditionally
// every hour would cost ~54 minutes of compute a day to learn nothing.
import { db } from './db';
import { sql } from 'drizzle-orm';

const rows = (res) => (Array.isArray(res) ? res : (res?.rows ?? []));

/**
 * Recompute the breadth summary for every quarter whose underlying rows changed.
 *
 * @param {{full?: boolean}} opts  full=true recomputes every quarter regardless of fingerprint.
 * @returns {Promise<{quarters:number, pairs:number, pruned:number, checked:number, full:boolean}>}
 */
export async function refreshBreadth({ full = false } = {}) {
  // ⚠️ THE FINGERPRINT IS FOUR VALUES, NOT max(inserted_at). A new or amended filing moves
  // max(inserted_at); a DELETE or correction does not, but it moves count(*); a ticker remap moves
  // neither, but it moves count(distinct ticker) or max(ticker). Each column is here because one of
  // the cases on the owner's list defeats the others.
  //
  // It is still not a proof — an in-place edit preserving all four would be missed — which is why
  // the nightly call passes full:true. The fast path is an optimisation; correctness rests on the
  // full recompute, which costs ~130s for all 13 quarters.
  const changed = rows(await db.execute(sql`
    select f.quarter
      from (
        select quarter, count(*) rc, max(inserted_at) mi, count(distinct ticker) tc, max(ticker) mt
          from fund_holdings
         where put_call = '' and ticker is not null
         group by quarter
      ) f
      left join fund_holdings_breadth_state s on s.quarter = f.quarter
     where ${full ? sql`true` : sql`
           s.quarter is null
        or s.row_count    is distinct from f.rc
        or s.max_inserted is distinct from f.mi
        or s.ticker_count is distinct from f.tc
        or s.max_ticker   is distinct from f.mt`}
     order by f.quarter`));

  let pairs = 0, pruned = 0;
  for (const { quarter } of changed) {
    // Upsert what the quarter holds now, then delete pairs it no longer holds. The prune is what a
    // plain upsert would miss: a ticker whose holdings were all deleted, or remapped to another
    // symbol, would otherwise keep its last known breadth forever.
    const res = rows(await db.execute(sql`
      with fresh as (
        select ticker, count(distinct cik)::int as breadth
          from fund_holdings
         where quarter = ${quarter} and put_call = '' and ticker is not null
         group by ticker
      ), upserted as (
        insert into fund_holdings_breadth (ticker, quarter, breadth, computed_at)
        select ticker, ${quarter}, breadth, now() from fresh
        on conflict (ticker, quarter) do update
           set breadth = excluded.breadth, computed_at = now()
         where fund_holdings_breadth.breadth is distinct from excluded.breadth
        returning 1
      ), removed as (
        delete from fund_holdings_breadth b
         where b.quarter = ${quarter}
           and not exists (select 1 from fresh f where f.ticker = b.ticker)
        returning 1
      )
      select (select count(*) from fresh)::int as pairs,
             (select count(*) from removed)::int as pruned`))[0] || {};
    pairs += Number(res.pairs) || 0;
    pruned += Number(res.pruned) || 0;

    await db.execute(sql`
      insert into fund_holdings_breadth_state (quarter, row_count, max_inserted, ticker_count, max_ticker, refreshed_at)
      select ${quarter}, count(*), max(inserted_at), count(distinct ticker), max(ticker), now()
        from fund_holdings where quarter = ${quarter} and put_call = '' and ticker is not null
      on conflict (quarter) do update
         set row_count = excluded.row_count, max_inserted = excluded.max_inserted,
             ticker_count = excluded.ticker_count, max_ticker = excluded.max_ticker,
             refreshed_at = now()`);
  }

  return { quarters: changed.length, pairs, pruned, checked: changed.length, full: !!full };
}

/**
 * Does the summary disagree with the live aggregate anywhere? Returns the mismatch counts rather
 * than a boolean, so a caller can log what is wrong rather than only that something is.
 *
 * ⚠️ THIS IS THE EXPENSIVE QUERY THE SUMMARY EXISTS TO AVOID — it aggregates the whole table. It is
 * for verification scripts and manual checks, NOT for a request path or a frequent cron.
 */
export async function auditBreadth() {
  return rows(await db.execute(sql`
    with live as (
      select ticker, quarter, count(distinct cik)::int breadth
        from fund_holdings where put_call = '' and ticker is not null group by ticker, quarter
    )
    select (select count(*) from live)::int as live_pairs,
           (select count(*) from fund_holdings_breadth)::int as summary_pairs,
           (select count(*) from live l join fund_holdings_breadth b using (ticker, quarter)
             where l.breadth <> b.breadth)::int as mismatched,
           (select count(*) from live l left join fund_holdings_breadth b using (ticker, quarter)
             where b.ticker is null)::int as missing,
           (select count(*) from fund_holdings_breadth b left join live l using (ticker, quarter)
             where l.ticker is null)::int as extra`))[0] || null;
}
