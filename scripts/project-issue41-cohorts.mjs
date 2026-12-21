// Non-publishing counterfactual: direct official filed-instance facts are not
// CompanyFacts. Adapt them ONLY in a private in-memory gate test, and never
// persist the adapter or present these projections as approved data.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {QUALITY_INPUTS,deriveFiscalQuality,fiscalEvEbitda,operatingCompany,fiscalTickerBatches} from '../src/lib/sec/fiscal-quality.mjs';
import {explainQuality} from './issue41-blockers.mjs';
const P='fiscal:quality:';
const eq=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
const fail=msg=>{throw Error(msg)};
const close=(a,b)=>a==null||b==null?a==null&&b==null:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
const keys={'annual.da':'da','closing.debtCurrent':'debtCurrent','opening.debtCurrent':'debtCurrent','closing.shortBorrowing':'shortBorrowing','opening.shortBorrowing':'shortBorrowing'};
export function adaptForGateTest(candidate,rows){
  const extra=[];
  for(const [k,v] of Object.entries(candidate.proofs||{})){
    const concept=keys[k],s=QUALITY_INPUTS[concept],period=k.split('.')[0];
    if(!s||!s.tags.includes(v.tag)||!/^\{http:\/\/fasb\.org\/us-gaap\/\d{4}\}/.test(v.concept)||!v.concept.endsWith('}'+v.tag)||!Number.isSafeInteger(v.value)||v.value<0||!v.contexts?.length||v.reconciliation?.status!=='exact')fail('invalid evidence '+k);
    if(!candidate.provenance?.length||candidate.provenance.some(x=>!x.url.startsWith('https://www.sec.gov/Archives/edgar/data/'+candidate.cik+'/'+candidate.accn.replaceAll('-','')+'/')||!/^[0-9a-f]{64}$/.test(x.sha256)))fail('unverified accession provenance');
    const end=period==='opening'?candidate.opening:candidate.end;
    if(rows.some(x=>x.concept===P+concept&&x.period_end===end&&x.accn===candidate.accn))fail('existing fact would be overwritten or conflicts');
    // This object exists only on the stack to exercise the current production
    // calculator. Its source enum is an adapter, not source provenance.
    extra.push({ticker:candidate.ticker,cik:candidate.cik,concept:P+concept,taxonomy:'us-gaap',tag:v.tag,unit:'USD',kind:s.kind,period_start:s.kind==='duration'?candidate.start:null,period_end:end,val:v.value,accn:candidate.accn,source:'sec:xbrl-companyfacts'});
  }
  return [...rows,...extra];
}
async function main(){
  if(!process.env.DATABASE_URL_READONLY||!process.argv[2])fail('existing read-only credential and evidence required');
  const {neon}=await import('@neondatabase/serverless'),{lastCompletedSession}=await import('../src/lib/market/market-session.mjs'),{CAP_REFERENCE_TICKERS}=await import('../src/lib/market/market-cap-reference.mjs');
  const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession();
  const candidates=JSON.parse(readFileSync(process.argv[2],'utf8')).filter(r=>Object.keys(r.proofs||{}).length);
  const stockMap=new Map(),factMap=new Map(),results=[],rejected=[];
  for(const batch of fiscalTickerBatches(candidates.map(x=>x.ticker))){
    for(const s of await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,f.source from screener_stocks s left join screener_fundamentals f using(ticker) where s.ticker=any($1::text[])`,[batch])){if(stockMap.has(s.ticker))fail('nonunique stock');stockMap.set(s.ticker,s)}
    for(const r of await q.query(`select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source from sec_xbrl_facts where ticker=any($1::text[]) and (concept like 'fiscal:quality:%' or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue')) and period_end>=current_date-interval '2400 days'`,[batch])){if(!factMap.has(r.ticker))factMap.set(r.ticker,[]);factMap.get(r.ticker).push(r)}
  }
  for(const c of candidates){
    try{
      const s=stockMap.get(c.ticker),rows=factMap.get(c.ticker)||[];
      if(!s||s.asset_type!=='Stock'||s.source!=='sec'||!operatingCompany(s.sic_code))fail('stock scope changed');
      const old=deriveFiscalQuality(rows,asOf),e=explainQuality(rows,asOf),a=e.anchor;
      if(!a||a.accn!==c.accn||Number(a.cik)!==c.cik||a.start!==c.start||a.end!==c.end||a.opening!==c.opening)fail('current filing changed');
      const ev=(d)=>fiscalEvEbitda({marketCap:CAP_REFERENCE_TICKERS.has(s.ticker)?null:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,ebitda:d.ebitda,adjustment:d.fiscalEvAdjustment,fiscalYearEnd:d.capitalFiscalYearEnd,asOf});
      if(!close(ev(old),s.ev_ebitda)||!close(old.roic,s.roic))fail('baseline mismatches production');
      if(c.cohorts.includes('ev-da')&&!eq(e.ev,['full_da_missing_or_invalid']))fail('D&A scope changed');
      if(c.cohorts.includes('ev-debt')&&!eq(e.ev,['closing.current_debt_and_short_borrowing_missing_or_invalid']))fail('EV debt scope changed');
      if(c.cohorts.includes('roic-debt')&&!eq(e.roic,['closing.current_debt_and_short_borrowing_missing_or_invalid','opening.current_debt_and_short_borrowing_missing_or_invalid']))fail('ROIC debt scope changed');
      const d=deriveFiscalQuality(adaptForGateTest(c,rows),asOf),n={ev:ev(d),roic:d.roic};
      if((s.ev_ebitda!=null&&!close(n.ev,s.ev_ebitda))||(s.roic!=null&&!close(n.roic,s.roic)))fail('existing ratio would change');
      const newValues={};
      if(c.cohorts.some(x=>x.startsWith('ev-'))&&s.ev_ebitda==null&&n.ev!=null)newValues.ev=n.ev;
      if(c.cohorts.includes('roic-debt')&&s.roic==null&&n.roic!=null)newValues.roic=n.roic;
      const r={ticker:c.ticker,accn:c.accn,cohorts:c.cohorts,asOf,proofs:Object.fromEntries(Object.entries(c.proofs).map(([k,v])=>[k,{tag:v.tag,value:v.value}])),newValues};
      results.push(r);if(Object.keys(newValues).length)console.log('ISSUE41_PROJECTED_CANDIDATE '+JSON.stringify(r));
    }catch(e){rejected.push({ticker:c.ticker,reason:e.message})}
  }
  console.log('ISSUE41_COHORT_PROJECTION '+JSON.stringify({asOf,exactProofStocks:candidates.length,projectedStocks:results.filter(x=>Object.keys(x.newValues).length).length,ev:results.filter(x=>x.newValues.ev!=null).length,roic:results.filter(x=>x.newValues.roic!=null).length,rejected,nonRecoveries:results.filter(x=>!Object.keys(x.newValues).length).map(x=>x.ticker),published:0,warning:'Counterfactual gate tests only; debt and D&A completeness still require independent review.'}));
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main();
