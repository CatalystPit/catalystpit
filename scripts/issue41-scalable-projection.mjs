// Read-only research projection; source packets are leads, not publication authorization.
// No writes; no simulated CompanyFacts rows. ROIC uses equity incl. all claims;
// EV requires evidenced absence of a preferred claim in addition to valid debt.
import {readFileSync,writeFileSync} from 'node:fs';
import {neon} from '@neondatabase/serverless';
import {QUALITY_INPUTS,deriveFiscalQuality,fiscalEvEbitda,operatingCompany} from '../src/lib/sec/fiscal-quality.mjs';
import {currentFiscalYearEnd} from '../src/lib/sec/screener-annual-valuation.mjs';
import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
if(!process.env.DATABASE_URL_READONLY||process.argv.length<3)throw Error('read-only source artifacts required');
const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession();
const packets=process.argv.slice(2).flatMap(f=>JSON.parse(readFileSync(f,'utf8')));
const nn=v=>Number.isSafeInteger(v)&&v>=0, valid=Number.isSafeInteger;
const ok=(x,why)=>{if(!x)throw Error(why)};
const near=(a,b)=>a==null||b==null?a==null&&b==null:Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(b));
const candidates=[],withheld=[];
for(const p of packets){
 if(!p.packets?.closing&&!p.packets?.opening&&!p.packets?.annualDA)continue;
 try{
  ok(p.sources.length>=3&&p.sources.every(s=>s.url.startsWith('https://www.sec.gov/Archives/edgar/data/'+p.cik+'/'+p.accn.replaceAll('-','')+'/')&&/^[0-9a-f]{64}$/.test(s.sha256)),'source provenance');
  const [s]=await q.query('select s.ticker,s.asset_type,s.sic_code,s.market_cap,s.price,s.ev_ebitda,s.roic,f.source from screener_stocks s join screener_fundamentals f using(ticker) where s.ticker=$1',[p.ticker]);
  ok(s?.asset_type==='Stock'&&s.source==='sec'&&operatingCompany(s.sic_code),'security eligibility');
  const facts=await q.query("select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source from sec_xbrl_facts where ticker=$1 and (concept like 'fiscal:quality:%' or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'))",[p.ticker]);
  const a=facts.filter(f=>f.concept==='fiscal:quality:operatingIncome').sort((a,b)=>b.period_end.localeCompare(a.period_end))[0];
  ok(a&&Number(a.cik)===p.cik&&a.accn===p.accn&&a.period_start===p.start&&a.period_end===p.end&&currentFiscalYearEnd(p.end,asOf)&&!facts.some(f=>['annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'].includes(f.concept)&&f.period_end>p.end),'stale or different identity');
  const raw=(period,tag,optional=false)=>{
    const hits=p.facts.filter(f=>f.period===period&&f.tag===tag);
    if(optional&&!hits.length)return null;
    ok(hits.length===1&&valid(hits[0].value)&&hits[0].contexts.length,'source fact unavailable '+period+'.'+tag);
    return hits[0].value;
  };
  const matches=new Map(),preferred=[];
  for(const f of facts){
    if(!f.concept.startsWith('fiscal:quality:'))continue;
    if(f.period_end!==p.end&&f.period_end!==p.opening)continue;
    const k=f.concept.slice('fiscal:quality:'.length),spec=QUALITY_INPUTS[k];
    ok(spec&&f.accn===p.accn&&Number(f.cik)===p.cik&&f.source==='sec:xbrl-companyfacts'&&f.taxonomy==='us-gaap'&&f.unit===spec.unit&&f.kind===spec.kind&&spec.tags.includes(f.tag)&&valid(f.val),'stored fact identity '+k);
    const period=f.period_end===p.opening?'opening':spec.kind==='duration'?'annual':'closing';
    ok(period==='annual'?f.period_start===p.start:f.period_start==null,'stored fact context '+k);
    const key=period+'.'+k;ok(!matches.has(key),'duplicate '+key);matches.set(key,f.val);
    if(k==='preferredShares'){preferred.push(f.val);continue;} // not used in ROIC
    if(k==='preferredValue')preferred.push(f.val);
    ok(raw(period,f.tag)===f.val,'stored/source mismatch '+key);
  }
  const old=deriveFiscalQuality(facts,asOf);
  const priorEV=fiscalEvEbitda({marketCap:CAP_REFERENCE_TICKERS.has(s.ticker)?null:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,ebitda:old.ebitda,adjustment:old.fiscalEvAdjustment,fiscalYearEnd:old.capitalFiscalYearEnd,asOf});
  ok(near(priorEV,s.ev_ebitda)&&near(old.roic,s.roic),'production baseline mismatch');
  const oi=raw('annual','OperatingIncomeLoss');
  ok(oi===a.val,'operating profit mismatch');
  function balance(period){
    const packet=p.packets[period];ok(packet,'no complete debt proof '+period);
    ok(packet.parts.length>=2&&packet.parts.every(f=>nn(f.value)&&raw(period,f.tag)===f.value)&&new Set(packet.parts.map(f=>f.tag)).size===packet.parts.length,'invalid debt components '+period);
    const debt=raw(period,packet.total.tag);
    ok(nn(debt)&&debt===packet.total.value&&debt===packet.parts.reduce((t,f)=>t+f.value,0)&&packet.debtNoteRoles.length&&packet.liabilityReconciliation.every(r=>r.status==='exact'||r.status==='within_reported_rounding'),'debt reconciliation '+period);
    const assets=raw(period,'Assets'),parent=raw(period,'StockholdersEquity'),eq=raw(period,'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',true)??parent,cash=raw(period,'CashAndCashEquivalentsAtCarryingValue');
    let liabilities=raw(period,'Liabilities',true);
    if(liabilities==null){const c=raw(period,'LiabilitiesCurrent'),l=raw(period,'LiabilitiesNoncurrent');ok(nn(c)&&nn(l),'missing exact liability totals');liabilities=c+l;}
    ok(assets>0&&nn(liabilities)&&assets===liabilities+eq&&eq>=parent&&nn(cash)&&cash<=assets&&debt<=liabilities,'exact balance identity '+period);
    return {debt,capital:debt+eq-cash,adjustment:debt+eq-parent-cash};
  }
  let ev=null,roic=null,whyEV=null,whyROIC=null;
  if(s.ev_ebitda==null)try{
    const b=balance('closing'),da=raw('annual','DepreciationDepletionAndAmortization',true)??p.packets.annualDA?.value;
    ok(nn(da)&&oi+da>0,'no complete operating D&A');
    ok(p.packets.annualDA?.value===da,'no primary cash-flow D&A scope proof');
    ok(p.preferredZero?.length&&preferred.every(v=>v===0),'preferred claim not proved absent');
    ev=fiscalEvEbitda({marketCap:CAP_REFERENCE_TICKERS.has(s.ticker)?null:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,ebitda:oi+da,adjustment:b.adjustment,fiscalYearEnd:p.end,asOf});
    ok(ev!==null,'market cap or denominator not eligible');
  }catch(e){whyEV=e.message;}
  if(s.roic==null)try{
    const c=balance('closing'),o=balance('opening');
    const pretax=raw('annual','IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest'),tax=raw('annual','IncomeTaxExpenseBenefit');
    ok(pretax>0&&nn(tax)&&tax<=pretax&&c.capital>0&&o.capital>0,'tax or capital not eligible');
    roic=100*(oi-oi*tax/pretax)/((c.capital+o.capital)/2);
    ok(Number.isFinite(roic),'nonfinite ROIC');
  }catch(e){whyROIC=e.message;}
  const out={ticker:p.ticker,accn:p.accn,ev,roic,whyEV,whyROIC};candidates.push(out);console.log('SCALE_METRIC_PROJECTION '+JSON.stringify(out));
 }catch(e){withheld.push({ticker:p.ticker,reason:e.message});console.log('SCALE_PROJECTION_WITHHELD '+JSON.stringify(withheld.at(-1)));}
}
console.log('SCALE_PROJECTION_TOTAL '+JSON.stringify({packets:packets.length,passedSourceGate:candidates.length,ev:candidates.filter(x=>x.ev!=null).length,roic:candidates.filter(x=>x.roic!=null).length,published:0}));

if(process.env.ISSUE41_PROJECTION_OUTPUT)writeFileSync(process.env.ISSUE41_PROJECTION_OUTPUT,JSON.stringify({asOf,candidates,withheld,published:0}));
