// One-time read-only research. No update/insert/delete, no raw vendor output.
import {writeFileSync} from 'node:fs';
import {neon} from '@neondatabase/serverless';
import {deriveFiscalQuality,fiscalEvEbitda,operatingCompany,fiscalTickerBatches} from '../src/lib/sec/fiscal-quality.mjs';
import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
import {explainQuality} from './issue41-blockers.mjs';
if(!process.env.DATABASE_URL_READONLY||!process.argv[2])throw Error('READONLY and local candidate output required');
const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession();
const stocks=await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,f.source
  from screener_stocks s left join screener_fundamentals f using(ticker) where s.asset_type='Stock'`);
const potential=stocks.filter(s=>operatingCompany(s.sic_code));
const all=new Map();
let sourceFactCount=0;
for(const batch of fiscalTickerBatches(potential.map(s=>s.ticker))) {
  const rows=await q.query(`select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source
    from sec_xbrl_facts where ticker=any($1::text[]) and (concept like 'fiscal:quality:%' or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'))
    and period_end>=current_date-interval '2400 days'`,[batch]);
  sourceFactCount+=rows.length;
  for(const row of rows){if(!all.has(row.ticker))all.set(row.ticker,[]);all.get(row.ticker).push(row);}
}
const near=(a,b)=>(a==null||b==null)?a==null&&b==null:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
const results={ev:{policyUniverse:0,published:0,missing:0,blockers:{},patterns:{},samples:{}},roic:{policyUniverse:0,published:0,missing:0,blockers:{},patterns:{},samples:{}}};
const candidates=[];let parityFailures=0,publishedMismatches=0;
const record=(metric,s,reasons)=>{
  const m=results[metric];m.policyUniverse++;
  const actual=metric==='ev'?s.ev_ebitda:s.roic;
  if(actual!=null){m.published++;return;}
  m.missing++;
  const key=[...new Set(reasons)].sort().join('|')||'unexplained';
  m.patterns[key]=(m.patterns[key]||0)+1;
  for(const reason of new Set(reasons)) {
    m.blockers[reason]=(m.blockers[reason]||0)+1;
    const samples=m.samples[reason]??=[];if(samples.length<5)samples.push(s.ticker);
  }
};
for(const s of potential) {
  const rows=all.get(s.ticker)||[],d=deriveFiscalQuality(rows,asOf),e=explainQuality(rows,asOf);
  if((d.ebitda!=null)!==(e.ev.length===0)||(d.roic!=null)!==(e.roic.length===0)){
    if(++parityFailures<=20)console.error('EXPLAINER_PARITY_FAILURE',s.ticker,JSON.stringify(e));
  }
  const classExcluded=CAP_REFERENCE_TICKERS.has(s.ticker);
  const actualEV=fiscalEvEbitda({marketCap:classExcluded?null:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,ebitda:d.ebitda,adjustment:d.fiscalEvAdjustment,fiscalYearEnd:d.capitalFiscalYearEnd,asOf});
  const actualROIC=s.source==='sec'?d.roic:null;
  if(!near(s.ev_ebitda,actualEV)||!near(s.roic,actualROIC)){
    if(++publishedMismatches<=20)console.error('PUBLISHED_PARITY_FAILURE',s.ticker);
  }
  const ev=[...e.ev],roic=[...e.roic];
  if(s.source!=='sec'){ev.push('no_sec_fundamental_source');roic.push('no_sec_fundamental_source');}
  if(!(Number.isFinite(s.price)&&s.price>0))ev.push('no_positive_completed_price');
  if(!(Number.isFinite(s.market_cap)&&s.market_cap>0))ev.push('no_positive_authorized_cap');
  if(!ev.length&&actualEV==null)ev.push('nonpositive_enterprise_value_or_other_market_gate');
  if(!classExcluded)record('ev',s,ev);
  record('roic',s,roic);
  // Only current, accession-specific anchors enter the primary filing survey;
  // one row per stock, not one per source fact or statement line.
  if(e.anchor&&((!classExcluded&&s.ev_ebitda==null&&ev.some(v=>/debt|lease|full_da/.test(v)))||(s.roic==null&&roic.some(v=>/debt|lease/.test(v)))))
    candidates.push({ticker:s.ticker,...e.anchor,ev:!classExcluded&&s.ev_ebitda==null?ev:[],roic:s.roic==null?roic:[]});
}
const countSort=o=>Object.fromEntries(Object.entries(o).sort((a,b)=>b[1]-a[1]));
for(const m of Object.values(results)){m.blockers=countSort(m.blockers);m.patterns=Object.fromEntries(Object.entries(countSort(m.patterns)).slice(0,20));}
console.log('ISSUE41_COVERAGE '+JSON.stringify({asOf,stockUniverse:stocks.length,potentialOperatingStocks:potential.length,nonOperatingOrUnknownSIC:stocks.length-potential.length,sourceFactCount,parityFailures,publishedMismatches,sourceCandidates:candidates.length,results}));
if(parityFailures||publishedMismatches)throw Error('Read-only diagnostic parity failed; no evidence candidates exported');
writeFileSync(process.argv[2],JSON.stringify(candidates));
