// Additive migration: fund_holdings_breadth, the precomputed institutional breadth summary.
//
// ── WHY ──────────────────────────────────────────────────────────────────────
// Two queries compute the SAME value and together are the largest compute consumer on the account.
// Confirmed by queryid in pg_stat_statements over 19 days:
//
//   7775442697281584331  per-ticker   576,822 calls   77.08 h   2.70B blks read (~21.6 TB)
//   1189328836145143156  batched       31,273 calls   43.64 h  12.35B blks read (~98.8 TB),
//                                                              111,062,785 temp blks (~888 GB)
//
// Both reduce to: breadth = count(distinct cik) per (ticker, quarter) where put_call = ''.
// There are only 123,692 such pairs across 13 quarters, so the answer is tiny and the work is not.
// The batched one spills ~888 GB to temp files because work_mem is 4 MB and it sorts for both
// count(distinct) and a window function.
//
// ⚠️ THIS IS A COMPUTE FIX, NOT A TRANSFER FIX. shared_blks_read is pageserver traffic, which is
// internal to Neon and bills as compute; `rows` is what bills as public egress. Breadth reads ~6.3 TB
// of blocks a day to return very little, which is why it shows up in CU-hours and not in the GB line.
//
// ── CORRECTNESS ─────────────────────────────────────────────────────────────
// The summary is a pure function of fund_holdings, recomputed PER QUARTER, never incrementally
// adjusted. That is the decision that makes every case on the owner's list fall out for free:
//
//   new 13F filings      new rows in a quarter -> that quarter's fingerprint changes -> recomputed
//   amendments           same, whether they INSERT or UPDATE
//   restatements         same
//   historical backfills a backfill lands in an OLD quarter; fingerprints are per quarter, so that
//                        quarter is recomputed even though it is years old
//   deleted/corrected    a DELETE lowers count(*), which the fingerprint includes, so it is caught;
//                        this is why the fingerprint is not max(inserted_at) alone
//   duplicate holdings   uq_fund_holding (cik, quarter, cusip, class, put_call) already dedupes, and
//                        count(DISTINCT cik) is idempotent across a fund's many positions anyway
//   quarter transitions  a new quarter has no fingerprint row, so it is computed on first sight
//   ticker changes       a remap rewrites ticker on existing rows; counts stay equal and
//                        inserted_at may not move, so the fingerprint ALSO carries
//                        count(distinct ticker) and max(ticker) to catch it. See the caveat below.
//   put/call exclusions  the WHERE clause is put_call = '' verbatim, matching both live queries
//
// ⚠️ FINGERPRINT CAVEAT, STATED RATHER THAN HIDDEN. A fingerprint can in principle miss an in-place
// edit that preserves row count, max(inserted_at), distinct-ticker count AND max(ticker). That is why
// refreshBreadth() accepts { full: true }, and why the nightly path uses it: correctness does not
// depend on the fingerprint being perfect, only the hourly fast path does.
//
// Rollback: drop table fund_holdings_breadth, fund_holdings_breadth_state. The readers fall back to
// the live aggregate on their own (see breadthFor()).
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const t0 = Date.now();
const say = (s) => console.log(s);

say('=== fund_holdings_breadth migration ===');

// ── 1. schema (additive only) ──
await sql`
  create table if not exists fund_holdings_breadth (
    ticker      text        not null,
    quarter     date        not null,
    breadth     integer     not null,
    computed_at timestamptz not null default now(),
    primary key (ticker, quarter)
  )`;
// The readers ask for one ticker over a quarter RANGE, newest first. (ticker, quarter desc) serves
// that as an index-only scan; breadth is in the index so the heap is never touched.
await sql`
  create index if not exists idx_fhb_ticker_quarter
    on fund_holdings_breadth (ticker, quarter desc) include (breadth)`;
await sql`
  create table if not exists fund_holdings_breadth_state (
    quarter        date        primary key,
    row_count      bigint      not null,
    max_inserted   timestamptz,
    ticker_count   bigint      not null,
    max_ticker     text,
    refreshed_at   timestamptz not null default now()
  )`;
say('  schema ready');

// ── 2. populate every quarter present ──
const quarters = await sql`
  select distinct quarter from fund_holdings where put_call = '' and ticker is not null
   order by quarter`;
say(`  quarters to compute: ${quarters.length}`);

let totalPairs = 0;
for (const { quarter } of quarters) {
  const q0 = Date.now();
  // Recompute this quarter wholesale, then reconcile: upsert what exists now and delete what no
  // longer does. A plain upsert would leave a stale row behind for a ticker whose holdings were all
  // deleted or remapped away, which is exactly the "deleted or corrected records" case.
  const ins = await sql`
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
    ), pruned as (
      delete from fund_holdings_breadth b
       where b.quarter = ${quarter}
         and not exists (select 1 from fresh f where f.ticker = b.ticker)
      returning 1
    )
    select (select count(*) from fresh)::int    as pairs,
           (select count(*) from upserted)::int as written,
           (select count(*) from pruned)::int   as removed`;
  const r = ins[0];
  totalPairs += Number(r.pairs);

  await sql`
    insert into fund_holdings_breadth_state (quarter, row_count, max_inserted, ticker_count, max_ticker, refreshed_at)
    select ${quarter}, count(*), max(inserted_at), count(distinct ticker), max(ticker), now()
      from fund_holdings where quarter = ${quarter} and put_call = '' and ticker is not null
    on conflict (quarter) do update
       set row_count = excluded.row_count, max_inserted = excluded.max_inserted,
           ticker_count = excluded.ticker_count, max_ticker = excluded.max_ticker,
           refreshed_at = now()`;

  say(`    ${String(quarter).slice(0, 10)}  pairs=${String(r.pairs).padStart(6)}  written=${String(r.written).padStart(6)}  pruned=${String(r.removed).padStart(4)}  ${Date.now() - q0}ms`);
}

say(`  total pairs: ${totalPairs}`);
const size = await sql`select pg_size_pretty(pg_total_relation_size('fund_holdings_breadth')) as s`;
say(`  table size:  ${size[0].s}  (fund_holdings is 8345 MB)`);
say(`=== done in ${((Date.now() - t0) / 1000).toFixed(1)}s ===`);
