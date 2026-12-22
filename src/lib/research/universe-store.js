import { db } from '../db';
import { sql } from 'drizzle-orm';
import { RESEARCH_EQUITY_TYPES, RESEARCH_ETF_TYPE, researchTypeFilter } from './market-research.mjs';
const FIELDS=sql`ticker, company, sector, industry, exchange, price, change_pct as "changePct",
  market_cap as "marketCap", volume, pe, perf_1w as "perf1w", perf_1m as "perf1m",
  perf_ytd as "perfYtd", perf_1y as "perf1y", updated_at as "updatedAt"`;
// Use the existing screener's affirmative asset type. ETF market cap is deliberately not AUM.
export async function researchUniverse(mode){
  const result=mode==='etf'?await db.execute(sql`
    select ${FIELDS} from screener_stocks where asset_type=${RESEARCH_ETF_TYPE}
    order by ticker limit 6000`):await db.execute(sql`
    select ${FIELDS} from screener_stocks where asset_type in (${sql.join(RESEARCH_EQUITY_TYPES.map(t=>sql`${t}`),sql`, `)}) and market_cap>0 and price>0
    order by market_cap desc,ticker limit 500`);
  return result.rows??result;
}
export const SHORT_SORTS=Object.freeze({ticker:'i.ticker',issueName:'i.issue_name',assetType:'s.asset_type',shortShares:'i.short_int_shares',previousShares:'i.prev_short_int_shares',avgVolume:'i.avg_daily_volume',daysToCover:'i.days_to_cover',changePercent:'i.change_percent',marketCenter:'i.market_center'});
export const SHORT_PAGE=50;
export async function marketShortInterest({sort='shortShares',dir='desc',kind='all',query='',page=0}={}){
  const field=Object.hasOwn(SHORT_SORTS,sort)?SHORT_SORTS[sort]:SHORT_SORTS.shortShares;
  const direction=dir==='asc'?'asc':'desc';
  const q=String(query).slice(0,80).trim();
  const types=researchTypeFilter(kind);
  const type=types.length?sql`and s.asset_type in (${sql.join(types.map(t=>sql`${t}`),sql`, `)})`:kind==='unknown'?sql`and s.asset_type is null`:sql``;
  const search=q?sql`and (strpos(lower(i.ticker),lower(${q}))>0 or strpos(lower(coalesce(i.issue_name,'')),lower(${q}))>0 or strpos(lower(coalesce(s.company,'')),lower(${q}))>0)`:sql``;
  const offset=Math.min(1000,Math.max(0,Number.isInteger(page)?page:0))*SHORT_PAGE;
  const result=await db.execute(sql`
    with report as (select max(settlement_date) as settlement_date from short_interest where source='finra')
    select report.settlement_date::text as "settlementDate", ranked.*
    from report left join lateral (
      select i.ticker, i.issue_name as "issueName", i.short_int_shares as "shortShares",
        i.prev_short_int_shares as "previousShares", i.avg_daily_volume as "avgVolume",
        i.days_to_cover as "daysToCover", i.change_percent as "changePercent",
        i.market_center as "marketCenter", s.company,s.sector,s.asset_type as "assetType",
        count(*) over()::int as total
      from short_interest i left join screener_stocks s on s.ticker=i.ticker
      where i.settlement_date=report.settlement_date and i.source='finra' ${type} ${search}
      order by ${sql.raw(field)} ${sql.raw(direction)} nulls last, i.ticker asc
      limit ${SHORT_PAGE} offset ${offset}
    ) ranked on true`);
  const raw=result.rows??result;
  return {settlementDate:raw[0]?.settlementDate??null,total:raw[0]?.total??0,rows:raw.filter(r=>r.ticker).map(({total,...r})=>r),page,source:'FINRA consolidated short interest'};
}
export async function etfProfile(ticker){
  const result=await db.execute(sql`select ${FIELDS} from screener_stocks where asset_type=${RESEARCH_ETF_TYPE} and ticker=${ticker} limit 1`);
  return (result.rows??result)[0]??null;
}
