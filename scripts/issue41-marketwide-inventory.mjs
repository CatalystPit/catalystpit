// Read-only exhaustive market classification. "Policy universe" is not the
// entire securities table; unknown eligibility is reported separately.
import {writeFileSync} from 'node:fs';
import {neon} from '@neondatabase/serverless';
import {deriveFiscalQuality,QUALITY_INPUTS,operatingCompany,fiscalEvEbitda,fiscalTickerBatches} from '../src/lib/sec/fiscal-quality.mjs';
import {currentFiscalYearEnd} from '../src/lib/sec/screener-annual-valuation.mjs';
import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
if(!process.env.DATABASE_URL_READONLY||!process.argv[2])throw Error('READONLY and artifact path required');
const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession(),P='fiscal:quality:';
const stocks=await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,s.eps_growth_3y,s.eps_growth_5y,
s.capital_fiscal_year_end::text,f.source from screener_stocks s left join screener_fundamentals f using(ticker)`);
const by=new Map();let sourceFacts=0;
for(const batch of fiscalTickerBatches(stocks.map(s=>s.ticker))){
  for(const f of await q.query(`select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source
  from sec_xbrl_facts where ticker=any($1::text[]) and (concept like 'fiscal:quality:%' or concept like 'fiscal:eps:%'
    or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue')) and period_end>=current_date-interval '2400 days'`,[batch])){
    sourceFacts++;if(!by.has(f.ticker))by.set(f.ticker,[]);by.get(f.ticker).push(f);
  }
}
const close=(a,b)=>a==null||b==null?a==null&&b==null:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(b));
const counts={},buckets={ev:{},roic:{}},missingInputs={ev:{},roic:{}},targets=[],errors=[];
const inc=(obj,key)=>obj[key]=(obj[key]||0)+1;
const positive=x=>Number.isFinite(x)&&x>0;
let op=0,stock=0,evDen=0,roicDen=0,evCovered=0,roicCovered=0,anchorReady=0;
for(const s of stocks){
 const rows=by.get(s.ticker)||[],asset=s.asset_type==='Stock',operating=asset&&operatingCompany(s.sic_code);
 if(asset)stock++;if(operating)op++;
 const classExcluded=CAP_REFERENCE_TICKERS.has(s.ticker),licensed=positive(s.market_cap)&&positive(s.price)&&!classExcluded;
 let d=deriveFiscalQuality(rows,asOf);
 if(!operating||s.source!=='sec'){d={...d,ebitda:null,fiscalEvAdjustment:null,roic:null,capitalFiscalYearEnd:null};}
 let ev=fiscalEvEbitda({marketCap:classExcluded?null:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,ebitda:d.ebitda,adjustment:d.fiscalEvAdjustment,fiscalYearEnd:d.capitalFiscalYearEnd,asOf});
 if(!close(s.ev_ebitda,ev)||!close(s.roic,d.roic))errors.push(s.ticker);
 const anchors=rows.filter(r=>r.concept===P+'operatingIncome').sort((a,b)=>b.period_end.localeCompare(a.period_end));
 const a=anchors[0],latest=rows.filter(r=>['annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'].includes(r.concept)).reduce((v,r)=>r.period_end>v?r.period_end:v,'');
 const current=a&&Number.isSafeInteger(Number(a.cik))&&Number(a.cik)>0&&a.source==='sec:xbrl-companyfacts'&&a.taxonomy==='us-gaap'&&a.unit==='USD'&&a.kind==='duration'&&a.tag==='OperatingIncomeLoss'&&Number.isFinite(a.val)&&/^\d{10}-\d{2}-\d{6}$/.test(a.accn||'')&&a.period_end>=latest&&currentFiscalYearEnd(a.period_end,asOf)&&Number.isFinite(Date.parse(a.period_start))&&[...anchors.filter(x=>x.period_end===a.period_end)].length===1;
 const opening=current?new Date(Date.parse(a.period_start)-86400000).toISOString().slice(0,10):null;
 const report=(metric,actual)=>{
   const isEv=metric==='ev';
   let category;
   if(!asset)category='not_stock';
   else if(!operating)category=s.sic_code==null?'sic_unknown':'not_operating_by_policy';
   else if(isEv&&classExcluded)category='issuer_cap_class_excluded';
   else if(isEv&&!licensed)category='missing_positive_authorized_cap_or_price';
   else if(s.source!=='sec')category='no_SEC_fundamental_source';
   else if(actual!=null)category='published';
   else if(!a)category='no_operating_income_anchor';
   else if(!current)category='stale_or_invalid_anchor';
   else category='current_filing_missing_or_conflicting_inputs';
   inc(buckets[metric],category);return category;
 };
 const e=report('ev',s.ev_ebitda),r=report('roic',s.roic);
 if(operating&&s.source==='sec'){roicDen++;if(s.roic!=null)roicCovered++;if(licensed){evDen++;if(s.ev_ebitda!=null)evCovered++;}if(current)anchorReady++;}
 if(e!=='current_filing_missing_or_conflicting_inputs'&&r!=='current_filing_missing_or_conflicting_inputs')continue;
 const missing={};
 for(const [key,spec] of Object.entries(QUALITY_INPUTS)){
   for(const [period,end,start] of spec.kind==='duration'?[['annual',a.period_end,a.period_start]]:[['closing',a.period_end,null],['opening',opening,null]]){
     const f=rows.filter(x=>x.concept===P+key&&x.accn===a.accn&&x.period_end===end&&x.period_start===start&&x.unit===spec.unit&&x.kind===spec.kind&&x.source==='sec:xbrl-companyfacts'&&x.taxonomy==='us-gaap'&&spec.tags.includes(x.tag)&&Number.isFinite(x.val));
     if(f.length!==1){(missing[period]??=[]).push(key);if(e==='current_filing_missing_or_conflicting_inputs')inc(missingInputs.ev,period+'.'+key);if(r==='current_filing_missing_or_conflicting_inputs')inc(missingInputs.roic,period+'.'+key);}
   }
 }
 targets.push({ticker:s.ticker,cik:Number(a.cik),accn:a.accn,start:a.period_start,end:a.period_end,opening,ev:e==='current_filing_missing_or_conflicting_inputs',roic:r==='current_filing_missing_or_conflicting_inputs',missing,marketCap:s.market_cap??null});
}
const output={asOf,securities:stocks.length,stock,operating:op,sourceFacts,marketReady:{ev:evDen,roic:roicDen},covered:{ev:evCovered,roic:roicCovered},eligibleCoverage:{ev:evCovered/evDen,roic:roicCovered/roicDen},currentAnchors:anchorReady,targets:targets.length,classification:buckets,missingInputObservations:missingInputs,mismatches:errors.length};
// Observations are not causal blockers: different facts can legitimately overlap.
console.log('MARKETWIDE_INVENTORY '+JSON.stringify(output));
if(errors.length)throw Error('stored market baseline disagrees '+errors.slice(0,15).join(','));
targets.sort((a,b)=>Number(b.ev&&b.roic)-Number(a.ev&&a.roic)||(b.marketCap||0)-(a.marketCap||0)||a.ticker.localeCompare(b.ticker));
writeFileSync(process.argv[2],JSON.stringify({summary:output,targets}));
const expected=['ADT','AME','LII','LOW','PKOH','TRU','URI','AAPL','NCLH','MUSA','LMB','NX'];
const url='https://www.catalystpit.com/api/screener?ticker='+expected.join('%2C')+'&pageSize=20';
const res=await fetch(url,{headers:{'User-Agent':'CatalystPit production verification','Cache-Control':'no-cache'},signal:AbortSignal.timeout(30000)});
if(!res.ok)throw Error('public screener HTTP '+res.status);
const data=await res.json();
const observed=[];
for(const t of expected){
 const row=data.rows?.find(x=>x.ticker===t),s=stocks.find(x=>x.ticker===t);
 if(!row||!s||!close(row.evEbitda,s.ev_ebitda)||!close(row.roic,s.roic))throw Error('public API mismatch '+t+' field keys '+JSON.stringify(Object.keys(row||{})));
 observed.push({ticker:t,ev:row.evEbitda,roic:row.roic});
}
console.log('PUBLIC_SCREENER_VERIFIED '+JSON.stringify(observed));
