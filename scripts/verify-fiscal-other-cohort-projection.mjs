// Whole-universe source reconciliation. Writes only on an explicitly approved exact-base main release push.
import {readFileSync} from 'node:fs';
import {writeReviewedUpdates} from './lib/write-reviewed-debt.mjs';
import {deriveFiscalQuality,fiscalEvEbitda,operatingCompany,fiscalTickerBatches} from '../src/lib/sec/fiscal-quality.mjs';
import {deriveFiscalQuality as oldDerive} from '../src/lib/sec/fiscal-quality-baseline.tmp.mjs';
import {OTHER_COHORT_PACKETS as evidence} from '../src/lib/sec/fiscal-cohort-other-packets.mjs';
import {evaluateCohort} from '../src/lib/sec/fiscal-cohort-recovery.mjs';
import {QUALITY_INPUTS} from '../src/lib/sec/fiscal-quality.mjs';

import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
const apply=process.argv.includes('--apply');
if(apply&&(!process.env.DATABASE_URL||process.env.ISSUE41_APPLY!=='reviewed-other-cohort-v1'||process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_EVENT_NAME!=='push'||JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')).before!=='1837d115043edd985f60a95f2583c0f523f5fff0'))throw Error('Apply requires explicit approval and exact-base main push');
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
// Independent exact source inputs in USD, taken from the retained audited
// primary statement facts and separately reviewed debt and lease note values.
// Cross-check the runtime equity + debt equation using assets minus all
// non-debt liabilities, and the filed NCI bridge for EV where applicable.
const reviewed={"JBL":{"accn":"0001628280-26-067038","c":[27435000000,25818000000,3698000000,1739000000,4000000],"o":[18543000000,17026000000,3250000000,1933000000,4000000],"i":[1704000000,1408000000,368000000,681000000]},"DFIN":{"accn":"0001193125-26-054586","c":[800400000,421200000,174400000,24500000,0],"o":[841600000,405500000,127700000,57300000,0],"i":[141100000,43100000,10700000,59300000]},"TILE":{"accn":"0000715787-26-000006","c":[1206522000,565848000,191551000,71323000,0],"o":[1170816000,681668000,311211000,99226000,0],"i":[163995000,136851000,20753000,38916000]},"EXLS":{"accn":"0001297989-26-000008","c":[1702235000,789530000,300758000,146326000,0],"o":[1618403000,688541000,290268000,153355000,0],"i":[313750000,315052000,63728000,59084000]},"DINO":{"accn":"0001915657-26-000016","c":[16510000000,7261000000,2858000000,978000000,65000000],"o":[16643000000,7297000000,2720000000,800000000,68000000],"i":[927000000,732000000,146000000,909000000]},"FICO":{"accn":"0000814547-26-000042","c":[2075022000,5948233000,5262081000,217599000,0],"o":[1868133000,3613917000,3062898000,134136000,0],"i":[1265694000,1100050000,265083000]},"SUNB":{"accn":"0001628280-26-044888","c":[22268000000,14859000000,7754000000,29000000,0],"o":[21970000000,14171000000,7676000000,21000000,0],"i":[2181000000,1801000000,476000000]},"OTEX":{"accn":"0001002638-26-000068","c":[13106504000,9090438000,5770826000,956024000,1962000],"o":[13774064000,9843476000,6380255000,1156496000,1721000],"i":[1082597000,858877000,215614000]},"VVV":{"accn":"0001674910-26-000083","c":[3606000000,3178800000,1965100000,163000000,0],"o":[2670400000,2331900000,1318500000,51600000,0],"i":[288500000,162000000,74100000,148600000]},"WYNN":{"accn":"0001174922-26-000013","c":[13108117000,14139396000,10648371000,1463442000,-755787000],"o":[12977963000,13946566000,10631693000,2426155000,-744442000],"i":[1118384000,514140000,105005000]},"G":{"accn":"0001398659-26-000004","c":[5843267000,3293866000,1561609000,853836000,0],"o":[4987153000,2597542000,1238832000,648246000,0],"i":[750207000,730147000,177653000]},"GTES":{"accn":"0001628280-26-007719","c":[7151400000,3462200000,2235800000,812100000,355200000],"o":[6786300000,3446000000,2352800000,682000000,316700000],"i":[465300000,340200000,63100000]},"RBC":{"accn":"0001213900-26-057626","c":[5122700000,1761700000,921700000,57300000,0],"o":[4685200000,1653800000,969400000,36800000,0],"i":[421000000,369300000,81700000,128800000]},"HLF":{"accn":"0001193125-26-057113","c":[2785900000,3295300000,1992600000,353100000,5700000],"o":[2728100000,3529200000,2260100000,415300000,0],"i":[481000000,275100000,47300000]},"ZWS":{"accn":"0001628280-26-006372","c":[2679400000,1076100000,496500000,300500000,0],"o":[2648500000,1061700000,495600000,198000000,0],"i":[278900000,256300000,63900000]}};
function independentlyCalculate(p,s,rows,a){
  const v=reviewed[p.ticker];if(!v||v.accn!==p.accn)throw Error('Independent source review missing');
  const cap=([assets,liabilities,debt,cash])=>assets-(liabilities-debt)-cash;
  const [oi,pretax,tax,da]=v.i;
  const roic=200*(oi-oi*tax/pretax)/(cap(v.c)+cap(v.o));
  const ebitda=da===undefined?s.ebitda:oi+da;
  const adjustment=da===undefined?s.fiscal_ev_adjustment:v.c[2]+Math.max(0,v.c[4])-v.c[3];
  const ev=da===undefined?s.ev_ebitda:(s.market_cap+adjustment)/ebitda;
  if(da!==undefined&&(!(s.market_cap>0)||!(s.price>0)||CAP_REFERENCE_TICKERS.has(s.ticker)))throw Error('EV market cap not eligible');
  return {ev,ebitda,adjustment,roic,debt:v.c[2]};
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

  if(!modified){if(p){const diagnostic=evaluateCohort(rows.map(r=>({...r,start:r.period_start,end:r.period_end})),{...a,start:a.period_start,end:a.period_end},QUALITY_INPUTS);console.log('OTHER_COHORT_NOT_RECOVERED '+JSON.stringify({ticker:s.ticker,asset:s.asset_type,source:s.source,old:old.roic,candidate:n.roic,reason:diagnostic.reason}));}continue;}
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
if(baselineMismatches||sourceMismatches||unexpected||changes.length!==evidence.length||after.ev-before.ev!==evidence.filter(p=>p.ev).length||after.roic-before.roic!==evidence.filter(p=>!p.evOnly).length||updates.length!==evidence.length||JSON.stringify(changes.map(c=>c.ticker).sort())!==JSON.stringify(evidence.map(p=>p.ticker).sort()))throw Error('whole-universe recovery gate failed');
if(apply)return await writeReviewedUpdates(q,updates,close,dateEq);
}
const {default:postgres}=await import('postgres');
const db=postgres(apply?process.env.DATABASE_URL:process.env.DATABASE_URL_READONLY,{max:1,ssl:'require',connect_timeout:15,prepare:false});
try{const written=await db.begin(apply?'isolation level serializable':'isolation level serializable read only',tx=>reconcile({query:(s,args=[])=>tx.unsafe(s,args)}));if(apply)console.log('RECOVERY_COMMITTED '+JSON.stringify({written}));}
finally{await db.end({timeout:5});}

