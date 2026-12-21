// Complete independently reviewed carrying-debt total, not a fabricated short
// borrowing zero. Original standardized input facts must corroborate the filed
// instance for each required date. Only in-memory projections, no writes.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {QUALITY_INPUTS,deriveFiscalQuality,operatingCompany,fiscalEvEbitda} from '../src/lib/sec/fiscal-quality.mjs';
import {explainQuality} from './issue41-blockers.mjs';
const P='fiscal:quality:',ensure=(c,m)=>{if(!c)throw Error(m)},nn=v=>Number.isFinite(v)&&v>=0;
const near=(a,b)=>a==null||b==null?a==null&&b==null:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
export function projectReviewedDebt(p,rows,asOf){
  const e=explainQuality(rows,asOf),a=e.anchor;
  ensure(a&&Number(a.cik)===p.cik&&a.accn===p.accn&&a.start===p.start&&a.end===p.end&&a.opening===p.opening,'stale/wrong fiscal anchor');
  const closingBlock='closing.current_debt_and_short_borrowing_missing_or_invalid',openingBlock='opening.current_debt_and_short_borrowing_missing_or_invalid';
  ensure(e.ev.length===1&&e.ev[0]===closingBlock&&e.roic.length===2&&e.roic.includes(closingBlock)&&e.roic.includes(openingBlock),'non-debt or changed metric gate');
  const corroborated=[];
  function get(k,period,required=false){
    const spec=QUALITY_INPUTS[k],annual=period==='annual',end=period==='opening'?p.opening:p.end;
    const hits=rows.filter(f=>f.concept===P+k&&f.accn===p.accn&&f.period_end===end&&(annual?f.period_start===p.start:f.period_start==null));
    if(!hits.length){ensure(!required,'missing required existing input '+k+' '+period);return null}
    ensure(hits.length===1,'ambiguous stored '+k+' '+period);
    const f=hits[0];
    ensure(Number(f.cik)===p.cik&&f.source==='sec:xbrl-companyfacts'&&f.taxonomy==='us-gaap'&&f.unit==='USD'&&f.kind===spec.kind&&spec.tags.includes(f.tag)&&Number.isFinite(f.val),'invalid standardized fact '+k+' '+period);
    const exact=p.exactStandardFacts.filter(x=>x.period===period&&x.tag===f.tag);
    ensure(exact.length===1&&exact[0].value===f.val&&exact[0].contexts.length,'original filing conflict '+k+' '+period);
    corroborated.push(k+'@'+period);return f.val;
  }
  function balance(period){
    const n=p.review[period];
    ensure(n.parts.length&&n.parts.every(nn)&&n.adjustments.every(x=>Number.isFinite(x)&&x<=0)&&n.parts.reduce((a,b)=>a+b,0)+n.adjustments.reduce((a,b)=>a+b,0)===n.total&&n.total===n.current+n.noncurrent&&nn(n.leases)&&n.leases<=n.total,'reviewed note arithmetic failed');
    for(const k of ['current','noncurrent']){const f=p.proofs[period+'.'+k];ensure(f?.value===n[k]&&f.contexts.length&&['exact','within_reported_rounding'].includes(f.check.status),'carrying component proof missing')}
    const current=get('debtCurrent',period),mat=get('debtMaturing',period,true),long=get('debtNoncurrent',period),incl=get('debtInclusive',period),short=get('shortBorrowing',period);
    ensure((current==null||current===n.current)&&mat===n.current&&(long==null||long===n.noncurrent)&&(incl==null||incl===n.total||(long!==null&&nn(n.grossReference)&&incl===n.grossReference&&typeof p.review.grossReferenceScope==='string'&&p.review.grossReferenceScope.length>20))&&(short==null||short===0),'debt component conflict');
    ensure(long!==null||incl!==null,'existing noncurrent balance gate unavailable');
    const lc=get('financeLeaseCurrent',period),ll=get('financeLeaseNoncurrent',period);
    ensure((lc==null||nn(lc)&&lc<=n.leases)&&(ll==null||nn(ll)&&ll<=n.leases)&&(lc==null||ll==null||lc+ll===n.leases),'finance lease scope conflict');
    const assets=get('assets',period,true),liabilities=get('liabilities',period,true),cash=get('cash',period,true),parent=get('parentEquity',period,true),equity=get('totalEquity',period)??parent;
    ensure(assets===liabilities+equity&&equity>=parent&&nn(cash)&&cash<=assets&&n.total<=liabilities,'balance identity or claim exclusion');
    return {debt:n.total,adjustment:n.total+Math.max(0,equity-parent)-cash,capital:n.total+equity-cash};
  }
  const closing=balance('closing'),opening=balance('opening');
  const oi=get('operatingIncome','annual',true),da=get('da','annual',true),pretax=get('pretax','annual',true),tax=get('tax','annual',true);
  ensure(nn(da)&&oi+da>0&&pretax>0&&nn(tax)&&tax<=pretax&&closing.capital>0&&opening.capital>0,'income or capital gate');
  const roic=100*oi*(1-tax/pretax)/((closing.capital+opening.capital)/2);
  ensure(Number.isFinite(roic),'nonfinite ROIC');
  return {ebitda:oi+da,adjustment:closing.adjustment,roic,closing,opening,corroborated};
}
async function main(){
  if(!process.env.DATABASE_URL_READONLY||!process.argv[2])throw Error('READONLY and source evidence required');
  const {neon}=await import('@neondatabase/serverless'),{lastCompletedSession}=await import('../src/lib/market/market-session.mjs'),{CAP_REFERENCE_TICKERS}=await import('../src/lib/market/market-cap-reference.mjs');
  const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession(),packets=JSON.parse(readFileSync(process.argv[2],'utf8')),recovered=[],rejected=[];
  for(const p of packets){
    try{
      const stocks=await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,f.source from screener_stocks s left join screener_fundamentals f using(ticker) where s.ticker=$1`,[p.ticker]);
      ensure(stocks.length===1,'nonunique stock');const s=stocks[0];
      ensure(s.asset_type==='Stock'&&s.source==='sec'&&operatingCompany(s.sic_code)&&!CAP_REFERENCE_TICKERS.has(s.ticker),'source/share class eligibility gate');
      const rows=await q.query(`select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source from sec_xbrl_facts where ticker=$1 and (concept like 'fiscal:quality:%' or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue')) and period_end>=current_date-interval '2400 days'`,[p.ticker]);
      const old=deriveFiscalQuality(rows,asOf);
      ensure(s.ev_ebitda==null&&s.roic==null&&old.ebitda==null&&old.roic==null,'prior gates changed');
      const x=projectReviewedDebt(p,rows,asOf),ev=fiscalEvEbitda({marketCap:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,ebitda:x.ebitda,adjustment:x.adjustment,fiscalYearEnd:p.end,asOf});
      ensure(ev!=null,'market gate failed');const r={ticker:p.ticker,accn:p.accn,asOf,prior:{ev:s.ev_ebitda,roic:s.roic},projected:{ev,roic:x.roic},carryingDebt:{closing:x.closing.debt,opening:x.opening.debt},ebitda:x.ebitda,corroborated:x.corroborated};
      recovered.push(r);console.log('ISSUE41_DEBT_PROJECTED '+JSON.stringify(r));
    }catch(e){rejected.push({ticker:p.ticker,reason:e.message})}
  }
  console.log('ISSUE41_DEBT_PROJECTION_TOTAL '+JSON.stringify({asOf,tested:packets.length,projected:recovered.length,rejected,published:0}));
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main();
