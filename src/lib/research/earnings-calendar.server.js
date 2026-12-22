import {db} from '../db';
import {sql} from 'drizzle-orm';
import {EQUITY_TYPES} from '../market/security-type.mjs';
import {estimateCalendar} from './earnings-calendar.mjs';
// Only the top 500 stock snapshots; bounded indexed lookups, no per-symbol SEC/market API calls.
export async function loadEstimatedCalendar(){
  const res=await db.execute(sql`with universe as (
    select ticker, company from screener_stocks where asset_type in (${sql.join([...EQUITY_TYPES].map(t=>sql`${t}`),sql`, `)}) and market_cap>0 order by market_cap desc nulls last, ticker limit 500
  ) select u.ticker,u.company,e.cik,e.report_date,e.filed_at from universe u join lateral (
      select cik,report_date,filed_at from eightk_filings where ticker=u.ticker
        and filed_at>=now()-interval '3 years' and '2.02'=any(regexp_split_to_array(coalesce(items,''),' *, *'))
        order by filed_at desc limit 24
    ) e on true`);
  return estimateCalendar((res.rows??res).map(r=>({ticker:r.ticker,company:r.company,cik:r.cik,reportDate:r.report_date,filedAt:r.filed_at})));
}
