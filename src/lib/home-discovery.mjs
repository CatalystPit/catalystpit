// HOMEPAGE MARKET DISCOVERY — every screener-derived category from ONE scan.
//
// ── ⚠️ ONE QUERY, NOT THIRTEEN, AND THAT IS THE WHOLE COST ARGUMENT ─────────
//
// Each category here is a top-N over the same 18,354-row snapshot. Asking for them separately would
// be a dozen sequential scans of a 20 MB table on every homepage render, and screener_stocks has no
// index on change_pct, volume, rsi14 or hi52 — those sorts ARE scans. The base CTE is MATERIALIZED
// so Postgres builds the filtered universe once and every branch ranks that, which is the difference
// between one scan and thirteen.
//
// ⚠️ screener_stocks IS ALREADY A PRECOMPUTED DAILY SNAPSHOT (updated_at 2026-12-19T08:30:11Z,
// rebuilt by its own nightly job). Reading it is not "a database query per visitor" in the sense the
// cost brief forbids — it is reading a cache that already exists, and the result is then wrapped in
// unstable_cache above this layer. Nothing here fans out per ticker.
//
// ── ⚠️ THE UNIVERSE MATCHES THE PUBLISHED SCREENS, DELIBERATELY ────────────
//
// TRADABLE in screener-presets.mjs is { avgVol >= 100000, price >= 1 } and every published screen
// carries it. A homepage table that used a different universe would disagree with the screener it
// links to about the same question — a reader clicking "see all" would get a different list from the
// one they were shown, which is the defect screener-presets.mjs exists to prevent. asset_type is
// pinned to Stock for the same reason the presets pin it: 369 warrants, 236 units and 106 rights top
// a relative-volume sort on almost no actual trading.
import { db } from './db';
import { sql } from 'drizzle-orm';

const rows = (res) => (Array.isArray(res) ? res : (res?.rows ?? []));

/** How many rows each homepage table shows. Small on purpose: a dense table, not a screener. */
export const DISCOVERY_LIMIT = 10;

/**
 * ⚠️ COVERAGE IS NOT UNIFORM AND THE SURFACE MUST NOT PRETEND IT IS. Measured 2026-12-19 over
 * 18,354 rows: change_pct 14,263 · volume 16,757 · hi52/lo52 14,802 · but rel_vol only 2,438 (13%).
 * A relative-volume table is therefore drawn from a far smaller pool than a gainers table, and the
 * component states the pool rather than implying a market-wide ranking.
 */
export const COVERAGE = Object.freeze({
  changePct: 14263, volume: 16757, hi52: 14802, relVol: 2438, universe: 18354,
});

const COLS = sql`ticker, company, sector, price, change_pct, volume, rel_vol, market_cap, rsi14, hi52, lo52`;

/**
 * Every screener-derived discovery category, in one round trip.
 *
 * @returns {Promise<{asOf: string|null, gainers, losers, mostActive, unusualVolume,
 *   high52, low52, overbought, oversold, insiderBuying, insiderClusters, congressBuying,
 *   institutionalAccumulation, multipleCatalysts}>}
 */
export async function loadDiscovery({ limit = DISCOVERY_LIMIT } = {}) {
  const res = await db.execute(sql`
    with base as materialized (
      select ${COLS}, insider_net_90d, insider_buyers_90d, insider_buy_90d,
             congress_buy_90d, fund_net_qoq, has_material_8k, avg_vol, asset_type, updated_at
        from screener_stocks
       where asset_type = 'Stock'
         and price >= 1
         and avg_vol >= 100000
    ),
    -- Each branch is a ranked slice of base, tagged so one result set carries every table.
    ranked as (
      select 'gainers' as cat, * from (select *, row_number() over (order by change_pct desc) rn from base where change_pct is not null) t where rn <= ${limit}
      union all
      select 'losers', * from (select *, row_number() over (order by change_pct asc) rn from base where change_pct is not null) t where rn <= ${limit}
      union all
      select 'mostActive', * from (select *, row_number() over (order by volume desc) rn from base where volume is not null) t where rn <= ${limit}
      union all
      select 'unusualVolume', * from (select *, row_number() over (order by rel_vol desc) rn from base where rel_vol is not null and rel_vol >= 2) t where rn <= ${limit}
      -- ⚠️ "NEW" 52-WEEK HIGH MEANS THE LAST CLOSE IS AT OR THROUGH THE STORED HIGH, not merely
      -- near it. hi52 is itself a stored close-based extreme, so price >= hi52 is the honest test
      -- and needs no tolerance invented for it.
      union all
      select 'high52', * from (select *, row_number() over (order by change_pct desc nulls last) rn from base where hi52 is not null and price is not null and price >= hi52) t where rn <= ${limit}
      union all
      select 'low52', * from (select *, row_number() over (order by change_pct asc nulls last) rn from base where lo52 is not null and price is not null and price <= lo52) t where rn <= ${limit}
      union all
      select 'overbought', * from (select *, row_number() over (order by rsi14 desc) rn from base where rsi14 is not null and rsi14 >= 70) t where rn <= ${limit}
      -- rsi14 > 0 mirrors the published Oversold screen: a reading of exactly 0 needs fourteen
      -- sessions without one up-close, which describes a security that barely trades.
      union all
      select 'oversold', * from (select *, row_number() over (order by rsi14 asc) rn from base where rsi14 is not null and rsi14 > 0 and rsi14 <= 30) t where rn <= ${limit}
      union all
      select 'insiderBuying', * from (select *, row_number() over (order by insider_net_90d desc) rn from base where insider_buy_90d is true and insider_net_90d is not null) t where rn <= ${limit}
      union all
      select 'insiderClusters', * from (select *, row_number() over (order by insider_buyers_90d desc, insider_net_90d desc) rn from base where insider_buy_90d is true and insider_buyers_90d >= 2) t where rn <= ${limit}
      union all
      select 'congressBuying', * from (select *, row_number() over (order by market_cap desc) rn from base where congress_buy_90d is true) t where rn <= ${limit}
      union all
      select 'institutionalAccumulation', * from (select *, row_number() over (order by fund_net_qoq desc, market_cap desc) rn from base where fund_net_qoq >= 2) t where rn <= ${limit}
      union all
      select 'multipleCatalysts', * from (select *, row_number() over (order by insider_net_90d desc nulls last) rn from base where insider_buy_90d is true and fund_net_qoq >= 1 and has_material_8k is true) t where rn <= ${limit}
    )
    select cat, rn, ticker, company, sector, price, change_pct, volume, rel_vol, market_cap, rsi14,
           hi52, lo52, insider_net_90d, insider_buyers_90d, fund_net_qoq, updated_at
      from ranked
     order by cat, rn`);

  const out = {
    asOf: null,
    gainers: [], losers: [], mostActive: [], unusualVolume: [], high52: [], low52: [],
    overbought: [], oversold: [], insiderBuying: [], insiderClusters: [], congressBuying: [],
    institutionalAccumulation: [], multipleCatalysts: [],
  };
  for (const r of rows(res)) {
    if (!out.asOf && r.updated_at) out.asOf = new Date(r.updated_at).toISOString();
    const bucket = out[r.cat];
    if (!bucket) continue;
    bucket.push({
      ticker: String(r.ticker),
      company: r.company ? String(r.company) : null,
      sector: r.sector ? String(r.sector) : null,
      price: r.price == null ? null : Number(r.price),
      changePct: r.change_pct == null ? null : Number(r.change_pct),
      volume: r.volume == null ? null : Number(r.volume),
      relVol: r.rel_vol == null ? null : Number(r.rel_vol),
      marketCap: r.market_cap == null ? null : Number(r.market_cap),
      rsi14: r.rsi14 == null ? null : Number(r.rsi14),
      hi52: r.hi52 == null ? null : Number(r.hi52),
      lo52: r.lo52 == null ? null : Number(r.lo52),
      insiderNet90d: r.insider_net_90d == null ? null : Number(r.insider_net_90d),
      insiderBuyers90d: r.insider_buyers_90d == null ? null : Number(r.insider_buyers_90d),
      fundNetQoq: r.fund_net_qoq == null ? null : Number(r.fund_net_qoq),
    });
  }
  return out;
}

/**
 * Companies that have REPORTED, from their own Item 2.02 filings.
 *
 * ⚠️ THIS IS NOT "UPCOMING EARNINGS", AND THE DIFFERENCE IS NOT COSMETIC. resolveNextEarnings()
 * marks a date `confirmed` only from a licensed calendar or an Item 2.02 already filed; there is no
 * earnings calendar table in this database, and everything else it produces is explicitly
 * `estimated`. A forward calendar would therefore need either a licence or a per-ticker call to
 * /api/earnings for thousands of symbols — the fanout the cost brief forbids.
 *
 * What IS available, verified and cheap: 305 Item 2.02 filings in the last 30 days. A company that
 * has filed its results is a fact, not a projection, so that is what this publishes.
 */
export async function loadRecentEarnings({ limit = DISCOVERY_LIMIT, days = 14 } = {}) {
  const res = await db.execute(sql`
    select ticker, company, report_date::text as report_date, filed_at, filing_url, accession
      from eightk_filings
     where items like '%2.02%'
       and ticker is not null
       and filed_at >= now() - make_interval(days => ${days})
     order by filed_at desc
     limit ${limit}`);
  return rows(res).map((r) => ({
    ticker: String(r.ticker),
    company: r.company ? String(r.company) : null,
    reportDate: r.report_date ? String(r.report_date) : null,
    filedAt: r.filed_at ? new Date(r.filed_at).toISOString() : null,
    filingUrl: r.filing_url ? String(r.filing_url) : null,
  }));
}
