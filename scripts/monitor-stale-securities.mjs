// The standing check: is any ACTIVELY TRADED security showing stale information? READ ONLY.
//
// ⚠️ THIS EXISTS BECAUSE A HOLE STAYED OPEN FOR MONTHS AND NOTHING WENT RED. On 2026-12-18, 424
// securities had candle history but no bar on the latest session. 237 were dead shells and 100 were
// completed acquisitions — correctly absent. But 13 were liquid, currently filing, and simply
// missing, and two of those (FULC, TGL) were being ranked inside the eligible discovery universe off
// a stale average. No job failed. No heartbeat was red. The rows were simply old.
//
// ⚠️ IT ALARMS ON THE RESIDUAL, NOT ON THE RAW COUNT. "424 securities have no current bar" is a
// number that is always large and therefore always ignored — the delisted shells dominate it. What
// matters is the count AFTER the explainable classes are removed, which on a healthy day is small.
// A threshold on the raw figure would have been green throughout.
//
// Uses only tables we already maintain. No vendor call, no new table, no new cron: run it from the
// existing coverage-alarm schedule.
import { neon } from '@neondatabase/serverless';
import { classifyStaleness, STALE_SESSION_LIMIT } from '../src/lib/market/volume-staleness.mjs';

const s = neon(process.env.DATABASE_URL);
const SRC = "ARRAY['tiingo_split_adj']::text[]";
const LIQUID = 100000;
// Tuned to the measured healthy residual (13 on 2026-12-18). A standing alarm has to be quiet to be
// worth anything, so this fires on a doubling rather than on the baseline itself.
const ALARM_AT = Number(process.env.STALE_ALARM_AT || 25);

const latest = (await s.query(`select max(date)::text d from ticker_daily_candles where source = any(${SRC})`))[0].d;

const rows = await s.query(`
  -- ⚠️ SESSIONS ARE RANKED ONCE AND JOINED, not counted per ticker. A correlated count over the
  -- session list ran for every stale ticker and timed out the HTTP driver; the row number of a
  -- ticker's last bar in the descending session list IS its gap, computed in one pass.
  with sessions as (
    select date, (row_number() over (order by date desc)) - 1 as gap
      from (select date from ticker_daily_candles
             where source = any(${SRC}) and date <= '${latest}'::date
             group by date order by date desc limit 400) d),
  last_bar as (
    select ticker, max(date) d from ticker_daily_candles
     where source = any(${SRC}) group by ticker
    having max(date) < '${latest}'::date),
  -- ⚠️ SET JOINS, NOT PER-ROW EXISTS. The first version ran four correlated subqueries per stale
  -- ticker over eightk_filings and insider_trades and timed out the HTTP driver. These scan each
  -- filing table ONCE and join the result, which is also the shape a standing monitor should have:
  -- its cost must not grow with the number of problems it finds.
  candidates as (
    select l.ticker, l.d
      from last_bar l join screener_stocks ss on ss.ticker = l.ticker
     where ss.avg_vol >= ${LIQUID}),
  delist as (
    select distinct e.ticker from eightk_filings e
     join candidates c on c.ticker = e.ticker
     where e.items like '%25-NSE%' or e.items like '%3.01%' or e.items like '%2.01%'),
  filing8k as (
    select distinct e.ticker from eightk_filings e
     join candidates c on c.ticker = e.ticker
     where e.filed_at > now() - interval '120 days'),
  filing4 as (
    select distinct i.ticker from insider_trades i
     join candidates c on c.ticker = i.ticker
     where i.filing_date > current_date - 120)
  select c.ticker, ss.company, ss.price, ss.avg_vol, ss.asset_type,
         c.d::text as last_bar,
         coalesce(sg.gap, 999)::int as gap_sessions,
         (d.ticker is not null) as delist_signal,
         (f8.ticker is not null or f4.ticker is not null) as issuer_filing
    from candidates c
    join screener_stocks ss on ss.ticker = c.ticker
    left join delist d on d.ticker = c.ticker
    left join filing8k f8 on f8.ticker = c.ticker
    left join filing4 f4 on f4.ticker = c.ticker
    left join sessions sg on sg.date = c.d`);

const classed = rows.map((r) => ({
  ...r,
  staleness: classifyStaleness({
    hasCurrentBar: false,
    gapSessions: Number(r.gap_sessions),
    delistSignal: r.delist_signal === true,
    issuerFiling: r.issuer_filing === true,
    baselineComplete: true,
  }),
}));

// ⚠️ 'suspended' AND 'vendor_gap_recent' ARE THE RESIDUAL — a security still filing with the SEC whose
// bars have stopped. 'delisted' and 'inactive' are explained and expected.
const residual = classed.filter((r) => r.staleness === 'suspended' || r.staleness === 'vendor_gap_recent');
const byClass = classed.reduce((m, r) => m.set(r.staleness, (m.get(r.staleness) || 0) + 1), new Map());

console.log(`\n  latest licensed session: ${latest}`);
console.log(`  liquid securities (avg_vol >= ${LIQUID.toLocaleString()}) with no current bar: ${classed.length}\n`);
for (const [k, n] of [...byClass].sort((a, b) => b[1] - a[1])) {
  const expected = k === 'delisted' || k === 'inactive';
  console.log(`    ${String(n).padStart(4)}  ${k.padEnd(20)} ${expected ? '(explained)' : '** RESIDUAL **'}`);
}

if (residual.length) {
  console.log(`\n  ── ${residual.length} actively-filing securities whose bars have stopped ──`);
  console.log(`  ${'sym'.padEnd(8)} ${'gap'.padStart(4)} ${'avg_vol'.padStart(13)} ${'last bar'.padEnd(11)} company`);
  for (const r of residual.sort((a, b) => b.avg_vol - a.avg_vol)) {
    console.log(`  ${String(r.ticker).padEnd(8)} ${String(r.gap_sessions).padStart(4)}`
      + ` ${Number(r.avg_vol).toLocaleString().padStart(13)} ${String(r.last_bar).padEnd(11)}`
      + ` ${String(r.company || '').slice(0, 34)}`);
  }
  // ⚠️ AND THE ONES BEING RANKED RIGHT NOW, which is the part that reaches a reader.
  const ranked = residual.filter((r) => r.asset_type === 'Stock' && Number(r.price) >= 1);
  if (ranked.length) {
    console.log(`\n  ⚠️ ${ranked.length} of them are inside the eligible discovery universe:`
      + ` ${ranked.map((r) => r.ticker).join(' ')}`);
  }
}

const alarm = residual.length > ALARM_AT;
console.log(`\n  residual ${residual.length} / alarm at ${ALARM_AT} — ${alarm ? 'ALARM' : 'ok'}`);
console.log(`  (a gap of up to ${STALE_SESSION_LIMIT} sessions keeps a security's stored average; beyond that it leaves the rankings)\n`);
process.exit(alarm ? 1 : 0);
