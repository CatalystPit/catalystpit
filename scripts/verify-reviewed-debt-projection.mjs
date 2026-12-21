// Whole-universe comparison against the deployed pre-fix implementation and
// independent source arithmetic. Default read-only. Explicit guarded apply runs
// the same checks again inside a serializable transaction; only reviewed fiscal
// columns are updated, with no raw-fact writes or unrelated changes.
import {neon} from '@neondatabase/serverless';
import {readFileSync} from 'node:fs';
import {writeReviewedUpdates} from './lib/write-reviewed-debt.mjs';
import {deriveFiscalQuality,fiscalEvEbitda,operatingCompany,fiscalTickerBatches} from '../src/lib/sec/fiscal-quality.mjs';
import {deriveFiscalQuality as oldDerive} from '../src/lib/sec/fiscal-quality-baseline.tmp.mjs';
import {FISCAL_DEBT_EVIDENCE as evidence} from '../src/lib/sec/fiscal-debt-evidence.mjs';
import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
const apply=process.argv.includes('--apply'),transactionCheck=process.argv.includes('--transaction-check');
const mainRelease=()=>process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_EVENT_NAME==='push'&&
  JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')).before==='3352a4aabe8d0c372f76b398177629bf8a87fee9';
if(apply&&(!mainRelease()||process.env.ISSUE41_APPLY!=='reviewed-debt-v1'||!process.env.DATABASE_URL))
  throw Error('Apply requires the exact approved main release push');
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
const changes=[],internalChanges=[],updates=[],errors=[];let baselineMismatches=0,sourceMismatches=0,unexpected=0;
let before={ev:0,roic:0,eps3:0,eps5:0},after={...before};
const riskRecord=(a,end)=>evidence.find(x=>x.cik===Number(a?.cik)&&x.accn===a?.accn&&x.end===end);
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
function independentlyCalculate(rows,a,end,record){
  const get=k=>rows.find(f=>f.accn===a.accn&&f.period_end===end&&f.period_start==null&&f.concept===P+k);
  const short=get('shortBorrowing'),mat=get('debtMaturing');
  if(record&&(!short||!mat||short.tag!==record.short.tag||short.val!==record.short.value||mat.tag!==record.maturity.tag||mat.val!==record.maturity.value||Number(short.cik)!==record.cik||Number(mat.cik)!==record.cik))throw Error('reviewed source no longer exactly matches stored facts');
  const c=record?.current??get('debtCurrent')?.val??(short?.val+mat?.val);
  const l=get('debtNoncurrent')?.val??(get('debtInclusive')?.val-mat?.val);
  const equity=get('totalEquity')?.val??get('parentEquity')?.val;
  const nci=equity-get('parentEquity')?.val,cash=get('cash')?.val;
  if(![c,l,equity,nci,cash].every(Number.isFinite))throw Error('independent inputs incomplete');
  return {capital:c+l+equity-cash,adjustment:c+l+Math.max(0,nci)-cash,debt:c+l};
}
for(const s of stocks){
  const rows=facts.get(s.ticker)||[],a=rows.filter(f=>f.concept===P+'operatingIncome').sort((x,y)=>y.period_end.localeCompare(x.period_end))[0];
  const old=quality(s,rows,oldDerive),n=quality(s,rows,deriveFiscalQuality);
  const pairs=[[s.ev_ebitda,old.ev],[s.roic,old.roic],[s.eps_growth_3y,old.epsGrowth3y],[s.eps_growth_5y,old.epsGrowth5y]];
  if(s.source==='sec')pairs.push([s.ebitda,old.ebitda],[s.fiscal_ev_adjustment,old.fiscalEvAdjustment],[s.stored_roic,old.roic],[s.stored_eps3,old.epsGrowth3y],[s.stored_eps5,old.epsGrowth5y]);
  if(pairs.some(([x,y])=>!close(x,y))||!dateEq(s.capital_fiscal_year_end,old.publicCapitalDate)||!dateEq(s.eps_fiscal_year_end,old.publicEpsDate)||!dateEq(s.stored_capital_date,old.capitalFiscalYearEnd)||!dateEq(s.stored_eps_date,old.epsFiscalYearEnd)){
    baselineMismatches++;if(errors.length<25)errors.push({ticker:s.ticker,reason:'deployed baseline parity mismatch'});
  }
  for(const [k,v] of Object.entries({ev:old.ev,roic:old.roic,eps3:old.epsGrowth3y,eps5:old.epsGrowth5y}))if(v!=null)before[k]++;
  for(const [k,v] of Object.entries({ev:n.ev,roic:n.roic,eps3:n.epsGrowth3y,eps5:n.epsGrowth5y}))if(v!=null)after[k]++;
  if(!close(old.epsGrowth3y,n.epsGrowth3y)||!close(old.epsGrowth5y,n.epsGrowth5y)||old.epsFiscalYearEnd!==n.epsFiscalYearEnd){unexpected++;continue;}
  const pubChanged=!close(old.ev,n.ev)||!close(old.roic,n.roic);
  const changedInternal=!close(old.ebitda,n.ebitda)||!close(old.fiscalEvAdjustment,n.fiscalEvAdjustment)||!close(old.roic,n.roic)||old.capitalFiscalYearEnd!==n.capitalFiscalYearEnd;
  if(!pubChanged&&!changedInternal)continue;
  let end=a?.period_end,open=a?new Date(Date.parse(a.period_start)-86400000).toISOString().slice(0,10):null;
  const c=riskRecord(a,end),o=riskRecord(a,open);
  if(pubChanged){
    try{
      if(!c&&!o)throw Error('unreviewed published metric changed');
      const b=independentlyCalculate(rows,a,end,c);
      const get=k=>rows.find(f=>f.accn===a.accn&&f.period_end===end&&f.period_start===a.period_start&&f.concept===P+k)?.val;
      const expEv=old.ev==null?null:c?.preferredClaim?null:(s.market_cap+b.adjustment)/(a.val+get('da'));
      let expRoic=null,openingDebt=null;
      if(old.roic!=null){const openB=independentlyCalculate(rows,a,open,o);openingDebt=openB.debt;expRoic=100*a.val*(1-get('tax')/get('pretax'))/((b.capital+openB.capital)/2);}
      if(!close(expEv,n.ev)||!close(expRoic,n.roic))throw Error('new metrics disagree with independent reviewed source arithmetic '+JSON.stringify({expEv,expRoic,actual:{ev:n.ev,roic:n.roic}}));
      const change={ticker:s.ticker,accn:a.accn,old:{ev:old.ev,roic:old.roic},new:{ev:n.ev,roic:n.roic},debt:{closing:b.debt,opening:openingDebt},fiscalEnd:end};
      changes.push(change);console.log('REVIEWED_DEBT_CHANGE '+JSON.stringify(change));
    }catch(err){sourceMismatches++;errors.push({ticker:s.ticker,reason:err.message});}
  }else if(changedInternal){
    internalChanges.push({ticker:s.ticker,old:{ebitda:old.ebitda,adjustment:old.fiscalEvAdjustment},new:{ebitda:n.ebitda,adjustment:n.fiscalEvAdjustment}});
  }
  updates.push({ticker:s.ticker,new:n,source:s.source,snapshot:s});
}
console.log('REVIEWED_DEBT_INTERNAL '+JSON.stringify(internalChanges));
console.log('REVIEWED_DEBT_TOTAL '+JSON.stringify({asOf,securities:stocks.length,sourceFacts,before,after,changes:changes.length,internalChanges:internalChanges.length,baselineMismatches,sourceMismatches,unexpected,errors}));
// Exact reviewed stock set, not merely a net count. Future changes demand a
// fresh source review and a new release gate rather than this one-shot apply.
const expected=['AMAT','ASUR','AXON','CPRI','IRDM','JBSS','NTWK','PCYO','RDNT','TROX'];
const names=changes.map(x=>x.ticker).sort();
const pass=!baselineMismatches&&!sourceMismatches&&!unexpected&&JSON.stringify(names)===JSON.stringify(expected)&&
  after.roic===before.roic&&after.ev===before.ev-1&&after.eps3===before.eps3&&after.eps5===before.eps5&&
  updates.length===11&&internalChanges.length===1&&internalChanges[0].ticker==='SFWL'&&internalChanges[0].new.ebitda===null&&internalChanges[0].new.adjustment===null;
if(!pass)throw Error('Whole-universe reviewed-debt release gate failed; no writes');
if(!apply)return;
return await writeReviewedUpdates(q,updates,close,dateEq);
}
if(apply||transactionCheck){
  const {default:postgres}=await import('postgres');
  const db=postgres(apply?process.env.DATABASE_URL:process.env.DATABASE_URL_READONLY,{max:1,ssl:'require',connect_timeout:15,prepare:false});
  try{
    const written=await db.begin(apply?'isolation level serializable':'isolation level serializable read only',async tx=>reconcile({query:(s,args=[])=>tx.unsafe(s,args)}));
    console.log(apply?'REVIEWED_DEBT_COMMITTED '+JSON.stringify({written}):'REVIEWED_DEBT_TRANSACTION_CHECK passed (read only)');
  }finally{await db.end({timeout:5});}
}else await reconcile(neon(process.env.DATABASE_URL_READONLY));
