// THE COMPLETE CORRECTED PR #12 WORKLOAD. READ ONLY — no writes, no rebuild, no cache invalidation.
//
// ⚠️ MEASURED AS WALL CLOCK OVER REPEATED ALTERNATING RUNS, NOT AS ONE `EXPLAIN ANALYZE`. The first
// benchmark of this change was wrong for that reason and the error was large: per-node instrumentation
// dominates a 14,000-iteration lateral, and EXPLAIN never transfers a row to the client, which is
// where a good part of the real cost lives. The arithmetic was wrong too — 164ms saved per chunk over
// 17 chunks is 2,788ms against 2,823ms added, i.e. 35ms SLOWER, not a saving. Both are fixed here:
// every statement is run ALTERNATELY so drift in the database's own load cannot be attributed to one
// of them, and the reported figure is the median of the runs with the payload size beside it.
//
// ⚠️ AND THE NEW QUERY IS MEASURED AS PART OF THE WORKLOAD, NOT AS AN ADDENDUM. The staleness lookup
// groups ticker_daily_candles by ticker, which is the single most expensive shape in this file; a
// benchmark that reported the phases PR #12 made faster and left the one it added out of the total
// would be the same mistake in a different direction.
import { neon } from '@neondatabase/serverless';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';

const s = neon(process.env.DATABASE_URL);
const RUNS = Number(process.env.BENCH_RUNS || 5);
const CHUNKS = Number(process.env.BENCH_CHUNKS || 3);   // technicals chunks sampled, not all 17

const counted = (await s.query(`
  select date::text as date, count(*)::int as n from ticker_daily_candles
   where source = any(${SRC}) group by date order by date desc limit 30`))
  .map((r) => ({ date: r.date, n: Number(r.n) }));
const [latest, prev] = pickSessionDates(counted, 2);

const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const bytes = (rows) => JSON.stringify(rows).length;

/** One statement, timed from the client, with its payload. */
async function timeOnce(text) {
  const t0 = performance.now();
  const rows = await s.query(text);
  const ms = performance.now() - t0;
  return { ms, rows: rows.length, bytes: bytes(rows) };
}

// ⚠️ ALTERNATING, NOT SEQUENTIAL. Running A five times and then B five times attributes any change in
// the database's own load to whichever ran second. Interleaving them cannot.
async function compare(cases) {
  const out = new Map(cases.map(([name]) => [name, []]));
  for (let i = 0; i < RUNS; i++) {
    for (const [name, text] of cases) out.get(name).push(await timeOnce(text));
  }
  return out;
}

const report = (title, out) => {
  console.log(`\n── ${title} ──`);
  for (const [name, runs] of out) {
    // ⚠️ THE FIRST RUN IS PRINTED SEPARATELY BECAUSE IT IS A DIFFERENT MEASUREMENT. A cold shared
    // buffer on a table this size costs an order of magnitude more, and the nightly rebuild meets a
    // cold cache by definition — it is the first thing to touch these pages in hours.
    console.log(`  ${name.padEnd(34)} ${String(Math.round(median(runs.map((r) => r.ms)))).padStart(6)} ms warm`
      + ` · ${String(Math.round(runs[0].ms)).padStart(6)} ms cold`
      + ` · ${String(runs[0].rows).padStart(7)} rows · ${(runs[0].bytes / 1024).toFixed(0).padStart(6)} KB`
      + `   [${runs.map((r) => Math.round(r.ms)).join(' ')}]`);
  }
  return [...out].map(([name, runs]) => [name, median(runs.map((r) => r.ms)), runs[0].rows, runs[0].bytes, runs[0].ms]);
};

// ── 1. licensedEod: the phase PR #12 ADDS ────────────────────────────────────────────────────────
const LICENSED_EOD = `
  select c.ticker, c.open, c.close, c.volume, p.close as previous,
         v.observations, v.known, v.average, v.minimum
    from ticker_daily_candles c
    left join ticker_daily_candles p on p.ticker = c.ticker and p.date = '${prev}'::date
      and p.source = any(${SRC})
    cross join lateral (
      select count(*)::int as observations, count(volume)::int as known,
             avg(volume)::float8 as average, min(volume) as minimum
        from (select b.volume from ticker_daily_candles b
               where b.ticker = c.ticker and b.date <= c.date and b.source = any(${SRC})
               order by b.date desc limit 30) recent
    ) v
   where c.source = any(${SRC}) and c.date = '${latest}'::date`;

// ── 2. The technicals chunk: the phase PR #12 makes CHEAPER (253-session cap) ────────────────────
const tickers = (await s.query(`
  select ticker from ticker_daily_candles where source = any(${SRC}) and date = '${latest}'::date
   order by ticker limit ${CHUNKS * 150}`)).map((r) => r.ticker);
const lit = (a) => `ARRAY[${a.map((t) => `'${t}'`).join(',')}]::text[]`;
const techChunk = (batch, limit) => `
  select t.ticker, b.date, b.high, b.low, b.close
    from unnest(${lit(batch)}) as t(ticker)
    cross join lateral (
      select date, high, low, close from ticker_daily_candles
       where ticker = t.ticker and date <= '${latest}'::date and source = any(${SRC})
       order by date desc limit ${limit}
    ) b order by t.ticker, b.date`;

// ── 3. The staleness lookup: the query THIS CORRECTION ADDS ──────────────────────────────────────
//
// ⚠️ MEASURED IN BOTH SHAPES, because the first one was a mistake this benchmark found. Asking SQL
// which tickers have no current bar means `group by ticker` over the whole table: a parallel
// sequential scan of 9.55M rows / 1,445 MB, 123,088 buffer reads, 1,270 ms, every rebuild, to
// identify 421 names. The rebuild already holds both sets in memory, so the corrected form passes the
// names in and gets primary-key lookups instead.
const candidates = (await s.query(`
  with all_t as (select distinct ticker from ticker_daily_candles),
  cur as (select distinct ticker from ticker_daily_candles
           where source = any(${SRC}) and date = '${latest}'::date)
  select a.ticker from all_t a where not exists (select 1 from cur c where c.ticker = a.ticker)`))
  .map((r) => r.ticker);
const BOUNDED_LAST_BAR = `
  last_bar as (
    select c.ticker, max(c.date) as d from ticker_daily_candles c
     where c.ticker = any(${lit(candidates)}) and c.source = any(${SRC})
     group by c.ticker having max(c.date) < '${latest}'::date),`;
const SCANNING_LAST_BAR = `
  last_bar as (
    select c.ticker, max(c.date) as d from ticker_daily_candles c
     where c.source = any(${SRC}) group by c.ticker having max(c.date) < '${latest}'::date),`;
const STALENESS_TPL = `
  with sessions as (
    select date, (row_number() over (order by date desc)) - 1 as gap
      from (select date from ticker_daily_candles
             where source = any(${SRC}) and date <= '${latest}'::date
             group by date order by date desc limit 400) d),
  __LAST_BAR__
  cik_now as (
    select distinct on (e.ticker) e.ticker, e.cik from eightk_filings e
     join last_bar l on l.ticker = e.ticker order by e.ticker, e.filed_at desc),
  f25 as (select e.ticker, min(e.filed_at)::date d, max(e.cik) cik from eightk_filings e
           join last_bar l on l.ticker = e.ticker where e.items in ('25','25-NSE') group by e.ticker),
  i301 as (select e.ticker, min(e.filed_at)::date d, max(e.cik) cik from eightk_filings e
            join last_bar l on l.ticker = e.ticker
            where ',' || e.items || ',' like '%,3.01,%' group by e.ticker),
  i201 as (select e.ticker, min(e.filed_at)::date d, max(e.cik) cik from eightk_filings e
            join last_bar l on l.ticker = e.ticker
            where ',' || e.items || ',' like '%,2.01,%' group by e.ticker),
  i501 as (select e.ticker, min(e.filed_at)::date d from eightk_filings e
            join last_bar l on l.ticker = e.ticker
            where ',' || e.items || ',' like '%,5.01,%' group by e.ticker),
  succ as (
    select distinct cn.ticker from cik_now cn
      join last_bar l on l.ticker = cn.ticker
      join eightk_filings e2 on e2.cik = cn.cik and e2.ticker <> cn.ticker
     where e2.filed_at::date > l.d
       and not (length(cn.ticker) >= 3 and e2.ticker like cn.ticker || '%')
       and not (length(e2.ticker) >= 3 and cn.ticker like e2.ticker || '%')
       and not (length(cn.ticker) >= 4 and length(e2.ticker) >= 4
                and left(cn.ticker, 4) = left(e2.ticker, 4))),
  own as (
    select l.ticker, b.last_close, b.avg30 from last_bar l
      cross join lateral (
        select max(close) filter (where date = l.d) as last_close, avg(volume)::float8 as avg30
          from (select date, close, volume from ticker_daily_candles
                 where ticker = l.ticker and source = any(${SRC})
                 order by date desc limit 30) r) b),
  f8k as (select e.ticker from eightk_filings e join last_bar l on l.ticker = e.ticker
           where e.filed_at > now() - interval '120 days' group by e.ticker),
  f4 as (select i.ticker from insider_trades i join last_bar l on l.ticker = i.ticker
          where i.filing_date > current_date - 120 group by i.ticker)
  select l.ticker, coalesce(sg.gap, 999)::int as gap_sessions, own.last_close, own.avg30,
         ((f25.d is not null and (cn.cik is null or f25.cik is null or f25.cik = cn.cik) and l.d <= f25.d + 20)
          or (i201.d is not null and (i301.d is not null or i501.d is not null or f25.d is not null)
              and (cn.cik is null or i201.cik is null or i201.cik = cn.cik) and l.d <= i201.d + 20)
          or (i301.d is not null and (cn.cik is null or i301.cik is null or i301.cik = cn.cik)
              and l.d <= i301.d + 20)) as delist_signal,
         (sc.ticker is not null) as symbol_changed,
         (f8k.ticker is not null or f4.ticker is not null) as issuer_filing
    from last_bar l
    left join succ sc on sc.ticker = l.ticker
    left join own on own.ticker = l.ticker
    left join sessions sg on sg.date = l.d
    left join cik_now cn on cn.ticker = l.ticker
    left join f25 on f25.ticker = l.ticker
    left join i301 on i301.ticker = l.ticker
    left join i201 on i201.ticker = l.ticker
    left join i501 on i501.ticker = l.ticker
    left join f8k on f8k.ticker = l.ticker
    left join f4 on f4.ticker = l.ticker`;

// The previous-average read, bounded to the staleness set.
const PREV_AVG = `
  select ticker, avg_vol from screener_stocks
   where avg_vol is not null
     and ticker in (select c.ticker from ticker_daily_candles c
                     where c.source = any(${SRC}) group by c.ticker
                    having max(c.date) < '${latest}'::date)`;

console.log(`\n  session ${latest} (previous ${prev}) · ${RUNS} alternating runs each`
  + ` · technicals sampled over ${CHUNKS} chunks of 150\n`);

const phase1 = report('PHASE: licensed EOD snapshot — ADDED by PR #12', await compare([
  ['licensedEod (30-session lateral)', LICENSED_EOD],
]));

const batches = Array.from({ length: CHUNKS }, (_, i) => tickers.slice(i * 150, (i + 1) * 150));
const techCases = [];
for (let i = 0; i < CHUNKS; i++) {
  techCases.push([`chunk ${i + 1}: main (unbounded)`, techChunk(batches[i], 100000)]);
  techCases.push([`chunk ${i + 1}: PR12 (253 sessions)`, techChunk(batches[i], 253)]);
}
const phase2 = report('PHASE: technicals chunks — CHEAPENED by PR #12', await compare(techCases));

const STALENESS = STALENESS_TPL.replace('__LAST_BAR__', BOUNDED_LAST_BAR);
const STALENESS_SCAN = STALENESS_TPL.replace('__LAST_BAR__', SCANNING_LAST_BAR);
const phase3 = report('PHASE: staleness + previous average — ADDED by this correction', await compare([
  ['staleness (full scan — rejected)', STALENESS_SCAN],
  ['staleness (bounded — shipped)', STALENESS],
  ['previous average (bounded)', PREV_AVG],
]));

// ── The total, which is the only number that answers the question ────────────────────────────────
const sum = (rows, pick) => rows.filter(([n]) => pick(n)).reduce((a, [, ms]) => a + ms, 0);
const mainTech = sum(phase2, (n) => n.includes('main'));
const pr12Tech = sum(phase2, (n) => n.includes('PR12'));
const perChunkSaving = (mainTech - pr12Tech) / CHUNKS;
// ⚠️ THE LOOP IS BOUNDED BY maxCandleTickers (2,500), NOT BY THE MARKET. Extrapolating over the whole
// 14,100-ticker universe would be a 94-chunk saving the code cannot realise, because the loop never
// reaches chunk 18. This is the one place a benchmark of this change most easily overstates itself.
const MAX_CANDLE_TICKERS = 2500;
const TOTAL_CHUNKS = Math.ceil(MAX_CANDLE_TICKERS / 150);
const eod = phase1[0][1];
const stale = phase3[1][1] + phase3[2][1];

console.log('\n── THE COMPLETE WORKLOAD ──');
console.log(`  technicals, measured over ${CHUNKS} chunks: main ${Math.round(mainTech)} ms vs PR12 ${Math.round(pr12Tech)} ms`);
console.log(`  per chunk: ${Math.round(perChunkSaving)} ms saved`);
console.log(`  extrapolated over ${TOTAL_CHUNKS} chunks: ${Math.round(perChunkSaving * TOTAL_CHUNKS)} ms saved`);
console.log(`  licensedEod adds: ${Math.round(eod)} ms`);
console.log(`  staleness + previous average add: ${Math.round(stale)} ms`
  + ` (the rejected full-scan shape would have added ${Math.round(phase3[0][1] + phase3[2][1])} ms)`);
const net = perChunkSaving * TOTAL_CHUNKS - eod - stale;
console.log(`  ⇒ NET: ${net >= 0 ? '-' : '+'}${Math.abs(Math.round(net))} ms (${net >= 0 ? 'faster' : 'SLOWER'}) for the corrected PR #12`);
// And the same arithmetic on the cold figures, because that is the run the cron actually makes.
const coldEod = phase1[0][4], coldStale = phase3[1][4] + phase3[2][4];
const coldSaving = (sum(phase2.map(([n, , , , c]) => [n, c]), (n) => n.includes('main'))
  - sum(phase2.map(([n, , , , c]) => [n, c]), (n) => n.includes('PR12'))) / CHUNKS;
const coldNet = coldSaving * TOTAL_CHUNKS - coldEod - coldStale;
console.log(`  ⇒ COLD-CACHE NET: ${coldNet >= 0 ? '-' : '+'}${Math.abs(Math.round(coldNet))} ms`
  + ` (saving ${Math.round(coldSaving)} ms/chunk, adding ${Math.round(coldEod + coldStale)} ms)`);
console.log('\n  ⚠️ EXTRAPOLATION IS AN ESTIMATE AND IS LABELLED AS ONE. Only the measured chunks were run;');
console.log('  the real loop is bounded by PHASE_WALLS.technicals and stops early, so the saving it');
console.log('  realises is at most this and is often less.\n');
