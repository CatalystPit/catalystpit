// Additive migration: fear_greed_panel_daily — the cached panel series behind Fear & Greed.
//
// ── WHY ──────────────────────────────────────────────────────────────────────
// job:fear-greed was returning HTTP 500 intermittently. Measured, not inferred:
//
//   buildFearGreed total      293,946ms   against maxDuration = 300 (6s of headroom)
//   loadPanelSeries             287,622ms   99.4% of it
//   everything else combined        ~400ms
//   the panel CTE alone           2,183ms   returning 5,203 tickers
//
// The route's own comment records 212s when the ceiling was raised to 300. The panel has since grown
// from "~1,000 tickers" to 5,203 and the build with it. The cost is four window functions over
// 9.47M candle rows — arithmetic, not scanning — so it cannot be indexed away.
//
// It is also pure waste: the build computes ~1,033 dates every day and the store discards 1,020 of
// them (`skipped: 1020`) to write 10. This table keeps the computed rows so a run computes the tail.
//
// ── WHAT IS AND IS NOT SAFE TO CACHE ────────────────────────────────────────
// A panel row is (eligible, breadth, strength) for one session. Two things can change it:
//
//   · the candles inside its windows — corrections and late arrivals. ticker_daily_candles has NO
//     timestamp column, so a change cannot be detected directly. fear-greed/store.mjs already
//     answers this with REWRITE_TAIL = 10: "a vendor can restate a close, and a bar can arrive late
//     enough to be missing when the index first ran. Ten sessions is comfortably longer than any
//     correction window we have seen." This table reuses that constant rather than inventing a
//     second policy — one correction window, in one place.
//
//   · the eligible ticker set, which the panel CTE recomputes daily as
//     (count(*) >= PANEL_MIN_SESSIONS and max(date) >= current_date - PANEL_MAX_STALE_DAYS). A
//     delisting removes a ticker from EVERY historical date's breadth.
//
// ⚠️ THE SECOND ONE IS ALREADY TRUE OF PRODUCTION AND IS NOT A REGRESSION. saveHistory() skips any
// session already stored outside the tail, so published scores for old sessions are frozen at first
// computation and have never been recomputed when the panel drifted. Caching the panel series
// preserves that behaviour exactly; it does not introduce it. panel_size is stored per row so the
// drift is visible rather than silent, and a full recompute remains available.
//
// Rollback: drop table fear_greed_panel_daily. loadPanelSeries falls back to computing in full.
import { neon } from '@neondatabase/serverless';
import { readFileSync } from 'node:fs';

const sql = neon(process.env.DATABASE_URL);
const ORACLE = (process.argv.find((a) => a.startsWith('--oracle=')) || '').slice(9);
const say = (s) => console.log(s);
const t0 = Date.now();

say('=== fear_greed_panel_daily migration ===');

// ── 1. schema, additive and idempotent ──
await sql`
  create table if not exists fear_greed_panel_daily (
    date        date             primary key,
    eligible    integer          not null,
    breadth     double precision not null,
    strength    double precision,
    panel_size  integer,
    computed_at timestamptz      not null default now()
  )`;
say('  schema ready');

// ── 2. backfill from the CANONICAL computation ──
//
// ⚠️ THE ORACLE IS THE EXISTING QUERY, UNCHANGED AND UNBOUNDED. The backfill is seeded from the
// output of loadPanelSeries() as it ships today, so the stored history is by construction identical
// to what production has been publishing. Anything faster is validated AGAINST this, never used to
// create it — an optimisation that seeds its own baseline proves nothing.
if (!ORACLE) {
  say('  no --oracle=<file> given; nothing to backfill.');
  say('  Capture one with scripts/capture-fear-greed-panel.mjs first.');
  process.exit(1);
}
const series = JSON.parse(readFileSync(ORACLE, 'utf8'));
if (!Array.isArray(series) || !series.length) throw new Error('oracle file holds no rows');
say(`  oracle: ${series.length} rows (${series[0].date} .. ${series[series.length - 1].date})`);

// Chunked so one statement never carries 1,000+ rows, and upserting so the migration is idempotent.
const CHUNK = 200;
let written = 0;
for (let i = 0; i < series.length; i += CHUNK) {
  const part = series.slice(i, i + CHUNK);
  const res = await sql`
    insert into fear_greed_panel_daily (date, eligible, breadth, strength, computed_at)
    select (r->>'date')::date, (r->>'eligible')::int, (r->>'breadth')::float8,
           nullif(r->>'strength','')::float8, now()
      from jsonb_array_elements(${JSON.stringify(part)}::jsonb) r
    on conflict (date) do update
       set eligible = excluded.eligible, breadth = excluded.breadth,
           strength = excluded.strength, computed_at = now()
     where fear_greed_panel_daily.eligible   is distinct from excluded.eligible
        or fear_greed_panel_daily.breadth    is distinct from excluded.breadth
        or fear_greed_panel_daily.strength   is distinct from excluded.strength
    returning 1`;
  written += (res.rows ?? res).length;
}
say(`  upserted: ${written} of ${series.length} (unchanged rows are not rewritten)`);

const chk = await sql`
  select count(*)::int n, min(date)::text mn, max(date)::text mx,
         pg_size_pretty(pg_total_relation_size('fear_greed_panel_daily')) size
    from fear_greed_panel_daily`;
say(`  table: ${chk[0].n} rows, ${chk[0].mn} .. ${chk[0].mx}, ${chk[0].size}`);
say(`=== done in ${((Date.now() - t0) / 1000).toFixed(1)}s ===`);
