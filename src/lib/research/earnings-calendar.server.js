import {db} from '../db';
import {sql} from 'drizzle-orm';
import {EQUITY_TYPES} from '../market/security-type.mjs';
import {estimateCalendar,estimateFromSubmission} from './earnings-calendar.mjs';
import {licensedFetch} from '../licensing/providers.mjs';
const allowed=()=>sql.join([...EQUITY_TYPES].map(t=>sql`${t}`),sql`, `);
const SEC_HEADERS={'User-Agent':'CatalystPit contact@catalystpit.com'};
// The local rolling archive may not hold four releases for any stock yet. Only then
// fetch up to 12 largest classified equity symbols, cached for a day; never fan out to all 500.
// Official, free SEC submissions, no paid requests or new scheduling.
async function secJson(url){
  const response=await licensedFetch(url,{headers:SEC_HEADERS,next:{revalidate:86400},redirect:'error',signal:AbortSignal.timeout(3500)});
  if(!response.ok)throw Error('SEC unavailable');
  return response.json();
}
async function limitedSecFallback(){
  const [result,map]=await Promise.all([
    db.execute(sql`select ticker,company from screener_stocks where asset_type in (${allowed()}) and market_cap>0 order by market_cap desc nulls last,ticker limit 12`),
    secJson('https://www.sec.gov/files/company_tickers.json')
  ]);
  const ids=new Map(Object.values(map).filter(r=>r?.ticker&&/^\d+$/.test(String(r.cik_str))).map(r=>[r.ticker,String(r.cik_str).padStart(10,'0')]));
  const universe=(result.rows??result).filter(r=>ids.has(r.ticker));
  const out=[];
  for(let i=0;i<universe.length;i+=2){
    // Two concurrent calls, at most four starts/sec even with zero-latency responses.
    const started=Date.now();
    const group=await Promise.allSettled(universe.slice(i,i+2).map(async r=>{
      const cik=ids.get(r.ticker);
      const submission=await secJson('https://data.sec.gov/submissions/CIK'+cik+'.json');
      return estimateFromSubmission({...r,cik,submission});
    }));
    out.push(...group.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]));
    if(i+2<universe.length&&Date.now()-started<500)await new Promise(resolve=>setTimeout(resolve,500-(Date.now()-started)));
  }
  return out.sort((a,b)=>a.next.date.localeCompare(b.next.date)||a.ticker.localeCompare(b.ticker));
}
export async function loadEstimatedCalendar(){
  const res=await db.execute(sql`with universe as (
    select ticker,company from screener_stocks where asset_type in (${allowed()}) and market_cap>0 order by market_cap desc nulls last,ticker limit 500
  ) select u.ticker,u.company,e.cik,e.report_date::text as report_date,e.filed_at from universe u join lateral (
      select cik,report_date,filed_at from eightk_filings where ticker=u.ticker
        and filed_at>=now()-interval '3 years' and '2.02'=any(regexp_split_to_array(coalesce(items,''),' *, *'))
        order by filed_at desc limit 24
    ) e on true`);
  const results=estimateCalendar((res.rows??res).map(r=>({ticker:r.ticker,company:r.company,cik:r.cik,reportDate:r.report_date,filedAt:r.filed_at})));
  if(results.length)return results;
  return limitedSecFallback();
}
