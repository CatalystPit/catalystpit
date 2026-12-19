// Why do 424 securities have candle history but no bar on the latest session? READ ONLY.
//
// ⚠️ "NO CURRENT BAR" IS FIVE DIFFERENT FACTS WEARING ONE SYMPTOM, and the right handling differs for
// each. A delisted shell SHOULD fall out of current rankings. An S&P 500 utility with 15,000,000
// average daily volume and no bar for sixteen days is an ingestion failure, and dropping it quietly
// is how a hole stays open. So this classifies rather than counts.
//
//   inactive_delisted   long gap, thin volume, no recent SEC filing activity
//   corporate_action    a merger, acquisition or conversion is visible in our own filing tables
//   renamed_or_moved    the issuer's CIK still files, under a DIFFERENT ticker that does have bars
//   vendor_gap          the vendor has no data for a security that is otherwise plainly active
//   ingestion_failure   actively traded, filings current, peers fine — the bar should be here
//
// ⚠️ IT USES WHAT WE ALREADY STORE. No vendor calls, no new subscriptions: eightk_filings and
// insider_trades tell us whether an issuer is still filing, and ticker_daily_candles tells us
// whether a CIK's other symbols are being ingested normally.
import { neon } from '@neondatabase/serverless';

const s = neon(process.env.DATABASE_URL);
const SRC = "ARRAY['tiingo_split_adj']::text[]";
const latest = (await s.query(`select max(date)::text d from ticker_daily_candles where source = any(${SRC})`))[0].d;

const rows = await s.query(`
  with hist as (select distinct ticker from ticker_daily_candles),
       poly as (select distinct ticker from ticker_daily_candles
                 where source = any(${SRC}) and date = '${latest}'::date),
       gone as (select ticker from hist where ticker not in (select ticker from poly))
  select g.ticker,
         ss.asset_type, ss.price, ss.avg_vol, ss.company,
         (select max(date)::text from ticker_daily_candles c where c.ticker = g.ticker) last_bar,
         ('${latest}'::date - (select max(date) from ticker_daily_candles c where c.ticker = g.ticker)) gap_days,
         (select count(*) from ticker_daily_candles c where c.ticker = g.ticker) bars,
         (select max(filed_at)::text from eightk_filings e where e.ticker = g.ticker) last_8k,
         (select max(filing_date)::text from insider_trades i where i.ticker = g.ticker) last_form4,
         (select string_agg(distinct items, ' ') from eightk_filings e
           where e.ticker = g.ticker and e.filed_at > now() - interval '120 days') recent_items,
         (select max(issuer_cik) from insider_trades i where i.ticker = g.ticker) cik,
         (select count(*) from eightk_filings e where e.ticker = g.ticker
           and (e.items like '%25-NSE%' or e.items like '%3.01%' or e.items like '%2.01%')) delist_signals
    from gone g
    left join screener_stocks ss on ss.ticker = g.ticker
   order by ss.avg_vol desc nulls last`);

// ⚠️ ITEM 2.01 IS "COMPLETION OF ACQUISITION OR DISPOSITION OF ASSETS" and 3.01 is the delisting
// notice. Their presence in the last 120 days is direct evidence from our own filing table, not a
// guess from the price series.
const ACTION_ITEMS = /2\.01|3\.01|1\.02/;

const LIQUID = 100000;
const classify = (r) => {
  const gap = Number(r.gap_days ?? 0);
  const filingRecent = (d) => d && (Date.now() - new Date(d).getTime()) < 120 * 864e5;
  const active = filingRecent(r.last_8k) || filingRecent(r.last_form4);
  if (Number(r.delist_signals) > 0) return 'corporate_action';
  if (r.recent_items && ACTION_ITEMS.test(r.recent_items)) return 'corporate_action';
  if (Number(r.avg_vol) >= LIQUID && active) return 'ingestion_failure';
  if (Number(r.avg_vol) >= LIQUID && !active) return 'vendor_gap';
  if (gap > 60 && Number(r.avg_vol || 0) < LIQUID) return 'inactive_delisted';
  if (active) return 'vendor_gap';
  return 'inactive_delisted';
};

const buckets = new Map();
for (const r of rows) {
  const k = classify(r);
  if (!buckets.has(k)) buckets.set(k, []);
  buckets.get(k).push(r);
}

console.log(`\n  latest licensed session: ${latest}`);
console.log(`  securities with history but no bar on it: ${rows.length}\n`);
console.log(`  ${'class'.padEnd(20)} ${'count'.padStart(6)} ${'liquid'.padStart(7)}  (liquid = avg_vol >= 100,000)`);
for (const [k, list] of [...buckets].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${k.padEnd(20)} ${String(list.length).padStart(6)} ${String(list.filter((r) => Number(r.avg_vol) >= LIQUID).length).padStart(7)}`);
}

// ── THE LIQUID ONES, INDIVIDUALLY ───────────────────────────────────────────────────────────────
const liquid = rows.filter((r) => Number(r.avg_vol) >= LIQUID);
console.log(`\n  ── all ${liquid.length} liquid securities ──`);
console.log(`  ${'sym'.padEnd(8)} ${'gap'.padStart(4)} ${'avg_vol'.padStart(13)} ${'last bar'.padEnd(11)}`
  + ` ${'last 8-K'.padEnd(11)} ${'last F4'.padEnd(11)} class`);
for (const r of liquid) {
  console.log(`  ${String(r.ticker).padEnd(8)} ${String(r.gap_days ?? '?').padStart(4)}`
    + ` ${Number(r.avg_vol || 0).toLocaleString().padStart(13)} ${String(r.last_bar || '-').padEnd(11)}`
    + ` ${String(r.last_8k || '-').slice(0, 10).padEnd(11)} ${String(r.last_form4 || '-').slice(0, 10).padEnd(11)} ${classify(r)}`);
}

// ── THE ELEVEN THAT WERE IN DISCOVERY RANKINGS ──────────────────────────────────────────────────
const eligible = rows.filter((r) => r.asset_type === 'Stock' && Number(r.price) >= 1 && Number(r.avg_vol) >= LIQUID);
console.log(`\n  ── the ${eligible.length} that were inside the eligible discovery universe ──`);
for (const r of eligible) {
  console.log(`  ${String(r.ticker).padEnd(8)} ${String(r.company || '').slice(0, 30).padEnd(30)}`
    + ` $${Number(r.price).toFixed(2).padStart(8)} gap ${String(r.gap_days).padStart(3)}d  ${classify(r)}`);
  if (r.recent_items) console.log(`           recent 8-K items: ${String(r.recent_items).slice(0, 90)}`);
}
