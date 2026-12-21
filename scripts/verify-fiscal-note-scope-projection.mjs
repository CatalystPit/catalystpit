// Whole-universe source reconciliation. Writes only on an explicitly approved exact-base main release push.
import {readFileSync} from 'node:fs';
import {writeReviewedUpdates} from './lib/write-reviewed-debt.mjs';
import {deriveFiscalQuality,fiscalEvEbitda,operatingCompany,fiscalTickerBatches} from '../src/lib/sec/fiscal-quality.mjs';
import {deriveFiscalQuality as oldDerive} from '../src/lib/sec/fiscal-quality-baseline.tmp.mjs';
import {NOTE_SCOPE_PACKETS} from '../src/lib/sec/fiscal-note-scope-packets.mjs';
import {COHORT_PACKETS} from '../src/lib/sec/fiscal-cohort-packets.mjs';
import {evaluateCohort} from '../src/lib/sec/fiscal-cohort-recovery.mjs';
import {QUALITY_INPUTS} from '../src/lib/sec/fiscal-quality.mjs';
const evidence=[...NOTE_SCOPE_PACKETS,...COHORT_PACKETS];
import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
const apply=process.argv.includes('--apply');
if(apply&&(!process.env.DATABASE_URL||process.env.ISSUE41_APPLY!=='reviewed-cohort-v1'||process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_EVENT_NAME!=='push'||JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')).before!=='4593365a83825e2a8f2ad0a2830fcb8be2558e3d'))throw Error('Apply requires explicit approval and exact-base main push');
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
// Independent source transcription (USD millions): [Assets, total liabilities,
// reviewed debt incl finance leases, unrestricted cash] both comparison dates;
// [GAAP Operating income, pretax, tax, operating D&A where reviewed].
// The independently computed capital equation uses assets minus non-debt
// liabilities minus cash, rather than the runtime equity + debt bridge.
const reviewed={
 DUK:{accn:'0001326160-26-000014',c:[195736,142717,89836,245],o:[186343,135087,84273,314],i:[8626,5712,642]},
 FTI:{accn:'0001681459-26-000010',c:[10118.2,6712.9,522.2,1031.9],o:[9869.2,6730.8,998.9,1157.7],i:[1436.1,1270,302.9]},
 RRR:{accn:'0001653653-26-000004',c:[4167.073,3834.789,3436.681,142.471],o:[4045.531,3738.698,3407.480,164.383],i:[597.427,402.320,46.650]},
 JHX:{accn:'0001159152-26-000045',c:[13688.6,7263.1,4638.5,269.2],o:[5229.9,3068.4,1122.5,562.7],i:[447.6,206.7,102.7]},
 IBP:{accn:'0001580905-26-000004',c:[2068,1358.1,893.3,321.9],o:[2059.9,1354.6,883.0,327.6],i:[386.4,357,91.6,107.3]},
 WEN:{accn:'0000030697-26-000009',c:[4956.561,4839.178,3433.640,300.833],o:[5034.843,4775.491,3338.165,450.512],i:[343.452,227.246,62.171]},
 MYE:{accn:'0001193125-26-092521',c:[851.321,557.095,353.805,45.050],o:[860.815,583.303,383.574,32.222],i:[74.556,45.135,10.207]},
 MYRG:{accn:'0000700923-26-000007',c:[1644.079,983.656,61.061,150.156],o:[1488.804,888.444,77.357,3.464],i:[166.872,161.284,42.868,66.512]},
 BA:{accn:'0001628280-26-004357',c:[168235,162778,54098,10921],o:[156363,160277,53864,13801],i:[4281,2635,397]},
 TNC:{accn:'0000097134-26-000008',c:[1268.9,665.5,273.6,106.2],o:[1190.1,568,199.5,99.6],i:[68.3,57.9,14.1]},
 LIN:{accn:'0001628280-26-011430',c:[86817,47076,27203,5056],o:[80147,40659,21827,4850],i:[8923,8897,1989]}
};
function independentlyCalculate(p,s,rows,a){
  const v=reviewed[p.ticker];
  if(!v||v.accn!==p.accn)throw Error('Independent source review missing');
  const cap=([assets,liabilities,debt,cash])=>assets-(liabilities-debt)-cash;
  const [oi,pretax,tax,da]=v.i;
  const roic=200*(oi-oi*tax/pretax)/(cap(v.c)+cap(v.o));
  const ebitda=da===undefined?s.ebitda:Math.round((oi+da)*1e6);
  const adjustment=da===undefined?s.fiscal_ev_adjustment:Math.round((v.c[2]-v.c[3])*1e6);
  const ev=da===undefined?s.ev_ebitda:(s.market_cap+adjustment)/ebitda;
  if(da!==undefined&&(!(s.market_cap>0)||!(s.price>0)||CAP_REFERENCE_TICKERS.has(s.ticker)))throw Error('EV market cap not eligible');
  return {ev,ebitda,adjustment,roic,debt:Math.round(v.c[2]*1e6)};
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

  if(!modified){if(p){const diagnostic=evaluateCohort(rows.map(r=>({...r,start:r.period_start,end:r.period_end})),{...a,start:a.period_start,end:a.period_end},QUALITY_INPUTS);console.log('NOTE_SCOPE_NOT_RECOVERED '+JSON.stringify({ticker:s.ticker,asset:s.asset_type,source:s.source,old:old.roic,candidate:n.roic,reason:diagnostic.reason}));}continue;}
  if(!p||s.asset_type!=='Stock'||s.source!=='sec'||!operatingCompany(s.sic_code)||CAP_REFERENCE_TICKERS.has(s.ticker)||
      fields.some(k=>old[k]!=null&&!close(old[k],n[k]))||!close(old.epsGrowth3y,n.epsGrowth3y)||!close(old.epsGrowth5y,n.epsGrowth5y)||old.epsFiscalYearEnd!==n.epsFiscalYearEnd||
      (old.capitalFiscalYearEnd!=null&&old.capitalFiscalYearEnd!==n.capitalFiscalYearEnd)){
    unexpected++;errors.push({ticker:s.ticker,reason:'non-additive or out-of-scope change'});continue;
  }
  try{
    const exp=independentlyCalculate(p,s,rows,a);
    if((p.ev?old.ev!=null||n.ev==null:!close(old.ev,n.ev))||!close(n.ev,exp.ev)||!close(n.ebitda,exp.ebitda)||!close(n.fiscalEvAdjustment,exp.adjustment)||!close(n.roic,exp.roic)||n.capitalFiscalYearEnd!==p.end||(p.evOnly?old.roic==null||!close(old.roic,n.roic):old.roic!=null||n.roic==null))throw Error('independent source arithmetic or metric scope mismatch');
    changes.push({ticker:s.ticker,old:{ev:old.ev,roic:old.roic},new:{ev:n.ev,roic:n.roic},debt:exp.debt,fiscalEnd:p.end});
    updates.push({ticker:s.ticker,new:n,source:s.source,snapshot:s});
    console.log('RECOVERY_ADDITION '+JSON.stringify(changes.at(-1)));
  }catch(err){sourceMismatches++;errors.push({ticker:s.ticker,reason:err.message});}
}
console.log('RECOVERY_TOTAL '+JSON.stringify({asOf,securities:stocks.length,sourceFacts,before,after,changes,baselineMismatches,sourceMismatches,unexpected,errors}));
if(baselineMismatches||sourceMismatches||unexpected||changes.length!==evidence.length||after.ev-before.ev!==COHORT_PACKETS.filter(p=>p.ev).length||after.roic-before.roic!==evidence.filter(p=>!p.evOnly).length||updates.length!==evidence.length||JSON.stringify(changes.map(c=>c.ticker).sort())!==JSON.stringify(evidence.map(p=>p.ticker).sort()))throw Error('whole-universe recovery gate failed');
if(apply)return await writeReviewedUpdates(q,updates,close,dateEq);
}
const {default:postgres}=await import('postgres');
const db=postgres(apply?process.env.DATABASE_URL:process.env.DATABASE_URL_READONLY,{max:1,ssl:'require',connect_timeout:15,prepare:false});
try{const written=await db.begin(apply?'isolation level serializable':'isolation level serializable read only',tx=>reconcile({query:(s,args=[])=>tx.unsafe(s,args)}));if(apply)console.log('RECOVERY_COMMITTED '+JSON.stringify({written}));}
finally{await db.end({timeout:5});}

