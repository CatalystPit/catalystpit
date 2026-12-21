// Read-only, one-shot post-rebuild reconciliation. No owner credential and
// no additional scheduled scan. Compare stored facts -> derived row -> public
// screener value/date for every stock, including withheld values.
import { neon } from '@neondatabase/serverless';
import { deriveFiscalQuality, fiscalEvEbitda, operatingCompany, fiscalTickerBatches } from '../src/lib/sec/fiscal-quality.mjs';
import { lastCompletedSession } from '../src/lib/market/market-session.mjs';
import { CAP_REFERENCE_TICKERS } from '../src/lib/market/market-cap-reference.mjs';
if(!process.env.DATABASE_URL_READONLY){console.error('DATABASE_URL_READONLY required');process.exit(2);}
const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession();
const stocks=await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,s.eps_growth_3y,s.eps_growth_5y,
  s.capital_fiscal_year_end::text,s.eps_fiscal_year_end::text,f.ebitda,f.fiscal_ev_adjustment,f.roic as stored_roic,
  f.eps_growth_3y as stored_eps3,f.eps_growth_5y as stored_eps5,f.capital_fiscal_year_end::text as stored_capital_date,
  f.eps_fiscal_year_end::text as stored_eps_date,f.source from screener_stocks s left join screener_fundamentals f using(ticker)`);
const facts=new Map();
let sourceFactCount=0;
for(const batch of fiscalTickerBatches(stocks.map(s=>s.ticker))) {
  const rows=await q.query(`select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source
    from sec_xbrl_facts where ticker=any($1::text[]) and (concept like 'fiscal:quality:%' or concept like 'fiscal:eps:%'
      or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'))
      and period_end>=current_date-interval '2400 days'`,[batch]);
  sourceFactCount+=rows.length;
  for(const r of rows){if(!facts.has(r.ticker))facts.set(r.ticker,[]);facts.get(r.ticker).push(r);}
}
const near=(a,b)=>(a==null||b==null)?a==null&&b==null:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
let mismatches=0;
const covered={evEbitda:0,roic:0,epsGrowth3y:0,epsGrowth5y:0};
for(const s of stocks) {
  const d=deriveFiscalQuality(facts.get(s.ticker)||[],asOf);
  if(s.asset_type!=='Stock'||!operatingCompany(s.sic_code)||s.source!=='sec'){
    d.ebitda=null;d.fiscalEvAdjustment=null;d.roic=null;d.capitalFiscalYearEnd=null;
  }
  if(s.asset_type!=='Stock'||s.source!=='sec'||CAP_REFERENCE_TICKERS.has(s.ticker)){d.epsGrowth3y=null;d.epsGrowth5y=null;d.epsFiscalYearEnd=null;}
  const ev=fiscalEvEbitda({marketCap:CAP_REFERENCE_TICKERS.has(s.ticker)?null:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,
    ebitda:d.ebitda,adjustment:d.fiscalEvAdjustment,fiscalYearEnd:d.capitalFiscalYearEnd,asOf});
  const capitalDate=ev!=null||d.roic!=null?d.capitalFiscalYearEnd:null;
  const epsDate=d.epsGrowth3y!=null||d.epsGrowth5y!=null?d.epsFiscalYearEnd:null;
  const pairs=[[s.ev_ebitda,ev],[s.roic,d.roic],[s.eps_growth_3y,d.epsGrowth3y],[s.eps_growth_5y,d.epsGrowth5y]];
  if(s.source==='sec')pairs.push([s.ebitda,d.ebitda],[s.fiscal_ev_adjustment,d.fiscalEvAdjustment],[s.stored_roic,d.roic],
    [s.stored_eps3,d.epsGrowth3y],[s.stored_eps5,d.epsGrowth5y]);
  const dates=[[s.capital_fiscal_year_end,capitalDate],[s.eps_fiscal_year_end,epsDate],
    [s.stored_capital_date,d.capitalFiscalYearEnd],[s.stored_eps_date,d.epsFiscalYearEnd]];
  if(pairs.some(([a,b])=>!near(a,b))||dates.some(([a,b])=>(a??null)!==(b??null))) {
    if(++mismatches<=20)console.error('MISMATCH',s.ticker,JSON.stringify({pairs,dates}));
  }
  for(const [key,value] of Object.entries({evEbitda:s.ev_ebitda,roic:s.roic,epsGrowth3y:s.eps_growth_3y,epsGrowth5y:s.eps_growth_5y}))
    if(value!=null)covered[key]++;
}
console.log('VERIFIED',JSON.stringify({securities:stocks.length,sourceFacts:sourceFactCount,covered,mismatches}));
if(mismatches||Object.values(covered).some(n=>n<1))process.exitCode=1;

