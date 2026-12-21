// Whole-universe read-only candidate gate: no writes, no changes to existing values.
import {readFileSync} from 'node:fs';
import {writeReviewedUpdates} from './lib/write-reviewed-debt.mjs';
import {deriveFiscalQuality,fiscalEvEbitda,operatingCompany,fiscalTickerBatches} from '../src/lib/sec/fiscal-quality.mjs';
import {deriveFiscalQuality as oldDerive} from '../src/lib/sec/fiscal-quality-baseline.tmp.mjs';
import {NEXT_REVIEWED_PACKETS,STATEMENT_REVIEWED_PACKETS} from '../src/lib/sec/fiscal-recovery-next-packets.mjs';
const evidence=[...NEXT_REVIEWED_PACKETS,...STATEMENT_REVIEWED_PACKETS];
import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
const apply=process.argv.includes('--apply');
if(apply&&(!process.env.DATABASE_URL||process.env.ISSUE41_APPLY!=='reviewed-recovery-v2'||process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_EVENT_NAME!=='push'||JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')).before!=='d8d45cb71dd8fe3b41780191c248c3982bca7f7a'))throw Error('Apply requires explicitly approved exact main release push');
if(!apply&&!process.env.DATABASE_URL_READONLY)throw Error('READONLY required');
async function reconcile(q){
const asOf=lastCompletedSession(),P='fiscal:quality:';
const stocks=await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,s.eps_growth_3y,s.eps_growth_5y,
  s.capital_fiscal_year_end::text,s.eps_fiscal_year_end::text,f.ebitda,f.fiscal_ev_adjustment,f.roic as stored_roic,
  f.eps_growth_3y as stored_eps3,f.eps_growth_5y as stored_eps5,f.capital_fiscal_year_end::text as stored_capital_date,
  f.eps_fiscal_year_end::text as stored_eps_date,f.source from screener_stocks s left join screener_fundamentals f using(ticker)`);
const facts=new Map();
let sourceFacts=0;
for(const batch of fiscalTickerBatches(stocks.map(s=>s.ticker))){
  for(const r of await q.query(`select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source
    from sec_xbrl_facts where ticker=any($1::text[]) and (concept like 'fiscal:quality:%' or concept like 'fiscal:eps:%'
      or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'))
      and period_end>=current_date-interval '2400 days'`,[batch])){
    sourceFacts++;if(!facts.has(r.ticker))facts.set(r.ticker,[]);facts.get(r.ticker).push(r);
  }
}
const close=(a,b)=>a==null||b==null?a==null&&b==null:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(b));
const dateEq=(a,b)=>(a??null)===(b??null);
const changes=[],updates=[],errors=[];let baselineMismatches=0,sourceMismatches=0,unexpected=0;
let before={ev:0,roic:0,eps3:0,eps5:0},after={...before};

function quality(s,rows,derive){
  const d=derive(rows,asOf);
  if(s.asset_type!=='Stock'||!operatingCompany(s.sic_code)||s.source!=='sec'){
    d.ebitda=null;d.fiscalEvAdjustment=null;d.roic=null;d.capitalFiscalYearEnd=null;
  }
  if(s.asset_type!=='Stock'||s.source!=='sec'||CAP_REFERENCE_TICKERS.has(s.ticker)){
    d.epsGrowth3y=null;d.epsGrowth5y=null;d.epsFiscalYearEnd=null;
  }
  const ev=fiscalEvEbitda({marketCap:CAP_REFERENCE_TICKERS.has(s.ticker)?null:s.market_cap,price:s.price,assetType:s.asset_type,
    source:s.source,ebitda:d.ebitda,adjustment:d.fiscalEvAdjustment,fiscalYearEnd:d.capitalFiscalYearEnd,asOf});
  return {...d,ev,publicCapitalDate:ev!=null||d.roic!=null?d.capitalFiscalYearEnd:null,publicEpsDate:d.epsGrowth3y!=null||d.epsGrowth5y!=null?d.epsFiscalYearEnd:null};
}
function independentlyCalculate(p,s,rows,a){
  const source=(period,tag)=>{const hits=p.facts.filter(f=>f.period===period&&f.tag===tag);if(hits.length!==1)throw Error('nonunique source fact '+tag);return hits[0].value};
  const stored=(period,k)=>rows.find(f=>f.concept===P+k&&f.accn===p.accn&&f.period_end===(period==='opening'?p.opening:p.end)&&f.period_start===(period==='annual'?p.start:null))?.val;
  function b(period){
    const d=p.kind==='full'?source(period,'DebtCurrent')+source(period,'DebtAndCapitalLeaseObligations'):p.kind==='debt'?p.review[period].total:p.kind==='statement-split-roic'?['CommercialPaper','LongTermDebtCurrent','LongTermDebtNoncurrent','FinanceLeaseLiabilityCurrent','FinanceLeaseLiabilityNoncurrent'].reduce((t,k)=>t+source(period,k),0):p.kind.startsWith('statement-')?source(period,'DebtAndCapitalLeaseObligations'):p.closingDebt;
    const parent=source(period,'StockholdersEquity'),eqFact=p.facts.find(f=>f.period===period&&f.tag==='StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'),equity=eqFact?.value??parent;
    const cash=source(period,'CashAndCashEquivalentsAtCarryingValue');
    return {capital:d+equity-cash,adjustment:d+equity-parent-cash,debt:d};
  }
  const oi=source('annual','OperatingIncomeLoss'),c=b('closing'),da=p.kind==='da'?p.review.total:p.kind==='statement-both'?source('annual','DepreciationAndAmortization'):p.kind.endsWith('-roic')?null:source('annual','DepreciationDepletionAndAmortization');
  const ebitda=da==null?null:oi+da;
  let roic=s.roic;
  if(p.kind!=='da'){
    const o=b('opening'),pretax=source('annual','IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest'),tax=source('annual','IncomeTaxExpenseBenefit');
    roic=100*(oi-oi*tax/pretax)/((c.capital+o.capital)/2);
  }
  return {ev:ebitda==null?s.ev_ebitda:(s.market_cap+c.adjustment)/ebitda,ebitda:ebitda==null?s.ebitda:ebitda,adjustment:ebitda==null?s.fiscal_ev_adjustment:c.adjustment,roic,debt:c.debt};
}
for(const s of stocks){
  const rows=facts.get(s.ticker)||[],a=rows.filter(f=>f.concept===P+'operatingIncome').sort((x,y)=>y.period_end.localeCompare(x.period_end))[0];
  const old=quality(s,rows,oldDerive),n=quality(s,rows,deriveFiscalQuality);
  const pairs=[[s.ev_ebitda,old.ev],[s.roic,old.roic],[s.eps_growth_3y,old.epsGrowth3y],[s.eps_growth_5y,old.epsGrowth5y]];
  if(s.source==='sec')pairs.push([s.ebitda,old.ebitda],[s.fiscal_ev_adjustment,old.fiscalEvAdjustment],[s.stored_roic,old.roic],[s.stored_eps3,old.epsGrowth3y],[s.stored_eps5,old.epsGrowth5y]);
  if(pairs.some(([x,y])=>!close(x,y))||!dateEq(s.capital_fiscal_year_end,old.publicCapitalDate)||!dateEq(s.eps_fiscal_year_end,old.publicEpsDate)||!dateEq(s.stored_capital_date,old.capitalFiscalYearEnd)||!dateEq(s.stored_eps_date,old.epsFiscalYearEnd)){
    baselineMismatches++;if(errors.length<25)errors.push({ticker:s.ticker,reason:'deployed baseline parity mismatch'});
  }
  const values=d=>({ev:d.ev,roic:d.roic,eps3:d.epsGrowth3y,eps5:d.epsGrowth5y});
  for(const [k,v] of Object.entries(values(old)))if(v!=null)before[k]++;
  for(const [k,v] of Object.entries(values(n)))if(v!=null)after[k]++;
  const p=evidence.find(x=>x.ticker===s.ticker&&x.cik===Number(a?.cik)&&x.accn===a?.accn&&x.end===a?.period_end);
  const fields=['ev','roic','ebitda','fiscalEvAdjustment','epsGrowth3y','epsGrowth5y'];
  const modified=fields.some(k=>!close(old[k],n[k]))||old.capitalFiscalYearEnd!==n.capitalFiscalYearEnd||old.epsFiscalYearEnd!==n.epsFiscalYearEnd;

  if(!modified)continue;
  if(!p||s.asset_type!=='Stock'||s.source!=='sec'||!operatingCompany(s.sic_code)||CAP_REFERENCE_TICKERS.has(s.ticker)||
      fields.some(k=>old[k]!=null&&!close(old[k],n[k]))||!close(old.epsGrowth3y,n.epsGrowth3y)||!close(old.epsGrowth5y,n.epsGrowth5y)||old.epsFiscalYearEnd!==n.epsFiscalYearEnd||
      (old.capitalFiscalYearEnd!=null&&old.capitalFiscalYearEnd!==n.capitalFiscalYearEnd)){
    unexpected++;errors.push({ticker:s.ticker,reason:'non-additive or out-of-scope change'});continue;
  }
  try{
    const exp=independentlyCalculate(p,s,rows,a);
    if((p.kind.endsWith('-roic')?!close(old.ev,n.ev):old.ev!=null||n.ev==null)||!close(n.ev,exp.ev)||!close(n.ebitda,exp.ebitda)||!close(n.fiscalEvAdjustment,exp.adjustment)||!close(n.roic,exp.roic)||n.capitalFiscalYearEnd!==p.end||
        (p.kind==='da'?!close(old.roic,n.roic):old.roic!=null||n.roic==null))throw Error('independent source arithmetic or metric scope mismatch');
    changes.push({ticker:s.ticker,old:{ev:old.ev,roic:old.roic},new:{ev:n.ev,roic:n.roic},debt:exp.debt,fiscalEnd:p.end});
    updates.push({ticker:s.ticker,new:n,source:s.source,snapshot:s});
    console.log('RECOVERY_ADDITION '+JSON.stringify(changes.at(-1)));
  }catch(err){sourceMismatches++;errors.push({ticker:s.ticker,reason:err.message});}
}
console.log('RECOVERY_TOTAL '+JSON.stringify({asOf,securities:stocks.length,sourceFacts,before,after,changes,baselineMismatches,sourceMismatches,unexpected,errors}));
if(baselineMismatches||sourceMismatches||unexpected||changes.length!==evidence.length||after.ev-before.ev!==evidence.filter(p=>!p.kind.endsWith('-roic')).length||after.roic-before.roic!==evidence.filter(p=>p.kind!=='da').length||updates.length!==5||JSON.stringify(changes.map(c=>c.ticker).sort())!==JSON.stringify(['AAPL','LMB','MUSA','NCLH','NX']))throw Error('whole-universe recovery gate failed');
if(apply)return await writeReviewedUpdates(q,updates,close,dateEq);
}
const {default:postgres}=await import('postgres');
const db=postgres(apply?process.env.DATABASE_URL:process.env.DATABASE_URL_READONLY,{max:1,ssl:'require',connect_timeout:15,prepare:false});
try{const written=await db.begin(apply?'isolation level serializable':'isolation level serializable read only',tx=>reconcile({query:(s,args=[])=>tx.unsafe(s,args)}));if(apply)console.log('RECOVERY_COMMITTED '+JSON.stringify({written}));}
finally{await db.end({timeout:5});}
