// Read-only semantic overlap investigation. Arithmetic parity is not financial
// completeness. Never change or persist facts in this diagnostic.
import {neon} from '@neondatabase/serverless';
import {deriveFiscalQuality,fiscalTickerBatches,operatingCompany,fiscalEvEbitda} from '../src/lib/sec/fiscal-quality.mjs';
import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
import {explainQuality} from './issue41-blockers.mjs';
if(!process.env.DATABASE_URL_READONLY)throw Error('READONLY required');
const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession(),P='fiscal:quality:';
const review=new Set(['AMAT','AME','LII','TRU','URI','ADT','LOW','ELF']);
const stocks=await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,f.source from screener_stocks s left join screener_fundamentals f using(ticker) where s.asset_type='Stock' and (s.ev_ebitda is not null or s.roic is not null or s.ticker=any($1::text[]))`,[[...review]]);
const facts=new Map();
for(const batch of fiscalTickerBatches(stocks.map(s=>s.ticker)))for(const r of await q.query(`select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source from sec_xbrl_facts where ticker=any($1::text[]) and (concept like 'fiscal:quality:%' or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue')) and period_end>=current_date-interval '2400 days'`,[batch])){if(!facts.has(r.ticker))facts.set(r.ticker,[]);facts.get(r.ticker).push(r)}
const flagged=[],known=[],usedScopes={},close=(a,b)=>a==null||b==null?a==null&&b==null:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
let mismatches=0;
for(const s of stocks){
  if(!operatingCompany(s.sic_code)||s.source!=='sec')continue;
  const f=facts.get(s.ticker)||[],e=explainQuality(f,asOf),a=e.anchor;if(!a)continue;
  const d=deriveFiscalQuality(f,asOf),ev=fiscalEvEbitda({marketCap:CAP_REFERENCE_TICKERS.has(s.ticker)?null:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,ebitda:d.ebitda,adjustment:d.fiscalEvAdjustment,fiscalYearEnd:d.capitalFiscalYearEnd,asOf});
  if(!close(s.roic,d.roic)||!close(s.ev_ebitda,ev))mismatches++;
  const r={ticker:s.ticker,anchor:a,prior:{ev:s.ev_ebitda,roic:s.roic},periods:{}};
  for(const [period,end] of [['closing',a.end],['opening',a.opening]]){
    const b=Object.fromEntries(f.filter(x=>x.accn===a.accn&&x.period_end===end&&x.period_start==null&&x.concept.startsWith(P)).map(x=>[x.concept.slice(P.length),{tag:x.tag,value:x.val,unit:x.unit}]));
    r.periods[period]=b;
    // Only are calculations using the fallback affected; reported DebtCurrent
    // prevents summation. Positive maturity + positive short-term bucket is
    // an overlap risk, not confirmation until original filing reviewed.
    if(!b.debtCurrent&&b.debtMaturing?.value>0&&b.shortBorrowing?.value>0){
      let relevant=(period==='closing'&&s.ev_ebitda!==null)||s.roic!==null;
      if(relevant){flagged.push({ticker:s.ticker,period,accn:a.accn,cik:a.cik,end,short:b.shortBorrowing,maturity:b.debtMaturing,reported:{ev:s.ev_ebitda,roic:s.roic}});usedScopes[b.shortBorrowing.tag]=(usedScopes[b.shortBorrowing.tag]||0)+1;}
    }
  }
  if(review.has(s.ticker)){r.annual=Object.fromEntries(f.filter(x=>x.accn===a.accn&&x.period_start===a.start&&x.period_end===a.end&&x.concept.startsWith(P)).map(x=>[x.concept.slice(P.length),{tag:x.tag,value:x.val,unit:x.unit}]));known.push(r);}
}
for(const k of known)console.log('ISSUE41_REVIEWED_ORIGINAL_FACTS '+JSON.stringify(k));
for(const f of flagged)console.log('ISSUE41_OVERLAP_RISK '+JSON.stringify(f));
console.log('ISSUE41_OVERLAP_AUDIT '+JSON.stringify({asOf,checkedStocks:stocks.length,publishedStocks:stocks.filter(s=>s.ev_ebitda!==null||s.roic!==null).length,flaggedStocks:new Set(flagged.map(x=>x.ticker)).size,flaggedPeriods:flagged.length,usedScopes,mismatches,warning:'Overlap candidates only; a source-level semantic check is required. Arithmetic parity does not imply source accuracy.'}));
