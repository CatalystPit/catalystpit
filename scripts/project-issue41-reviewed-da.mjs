// Research projection using the actual disclosed D&A value, no synthetic facts.
// Require the current production balance gate to pass and all monetary balance
// inputs to corroborate original filed exact contexts. No publication/writes.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {QUALITY_INPUTS,deriveFiscalQuality,operatingCompany,fiscalTickerBatches,fiscalEvEbitda} from '../src/lib/sec/fiscal-quality.mjs';
import {explainQuality} from './issue41-blockers.mjs';
const P='fiscal:quality:',ensure=(c,m)=>{if(!c)throw Error(m)};
const near=(a,b)=>a==null||b==null?a==null&&b==null:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
export function projectReviewedDA(p,rows,asOf){
  const e=explainQuality(rows,asOf),a=e.anchor;
  ensure(e.ev.length===1&&e.ev[0]==='full_da_missing_or_invalid','not exclusively missing full D&A');
  ensure(a&&Number(a.cik)===p.cik&&a.accn===p.accn&&a.start===p.start&&a.end===p.end,'stale or wrong filing');
  ensure(p.proof.value===p.review.total&&p.review.components.reduce((a,b)=>a+b,0)===p.review.total&&p.proof.contexts.length&&['exact','within_reported_rounding'].includes(p.proof.check.status),'reviewed D&A evidence failure');
  const matched=[];
  function get(k,annual=false){
    const spec=QUALITY_INPUTS[k],hits=rows.filter(f=>f.concept===P+k&&f.accn===p.accn&&f.period_end===p.end&&(annual?f.period_start===p.start:f.period_start==null));
    if(!hits.length)return null;
    ensure(hits.length===1,'ambiguous standardized input '+k);
    const f=hits[0];
    ensure(Number(f.cik)===p.cik&&f.source==='sec:xbrl-companyfacts'&&f.taxonomy==='us-gaap'&&f.unit==='USD'&&f.kind===spec.kind&&spec.tags.includes(f.tag)&&Number.isFinite(f.val),'invalid standardized input '+k);
    const exact=p.exactStandardFacts.filter(x=>x.period===(annual?'annual':'closing')&&x.tag===f.tag);
    ensure(exact.length===1&&exact[0].value===f.val&&exact[0].contexts.length,'original filing conflict '+k);
    matched.push(k);
    return f.val;
  }
  const oi=get('operatingIncome',true);
  ensure(oi!==null&&(p.review.operatingIncome==null||oi===p.review.operatingIncome),'reported operating income conflict');
  const current=get('debtCurrent'),maturing=get('debtMaturing'),short=get('shortBorrowing'),long=get('debtNoncurrent'),inclusive=get('debtInclusive');
  const lc=get('financeLeaseCurrent'),ll=get('financeLeaseNoncurrent');
  const assets=get('assets'),liabilities=get('liabilities'),parent=get('parentEquity'),total=get('totalEquity')??parent,cash=get('cash');
  ensure([assets,liabilities,parent,total,cash].every(Number.isFinite),'missing standardized balance input');
  const c=current??(maturing!==null&&short!==null?maturing+short:null),l=long??(inclusive!==null&&maturing!==null?inclusive-maturing:null);
  ensure(c!==null&&l!==null&&c>=0&&l>=0,'debt incomplete'); // gate already checked overlap and leases
  const ebitda=oi+p.review.total,adjustment=c+l+Math.max(0,total-parent)-cash;
  ensure(ebitda>0&&Number.isFinite(adjustment),'invalid EBITDA/adjustment');
  return {ebitda,adjustment,matched,closingDebt:c+l};
}
async function main(){
  if(!process.env.DATABASE_URL_READONLY||!process.argv[2])throw Error('READONLY and verified evidence required');
  const {neon}=await import('@neondatabase/serverless'),{lastCompletedSession}=await import('../src/lib/market/market-session.mjs'),{CAP_REFERENCE_TICKERS}=await import('../src/lib/market/market-cap-reference.mjs');
  const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession(),packets=JSON.parse(readFileSync(process.argv[2],'utf8'));
  const recovered=[],rejected=[];
  for(const p of packets){
    try{
      const stocks=await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,f.source from screener_stocks s left join screener_fundamentals f using(ticker) where s.ticker=$1`,[p.ticker]);
      ensure(stocks.length===1,'nonunique stock');const s=stocks[0];
      ensure(s.asset_type==='Stock'&&s.source==='sec'&&operatingCompany(s.sic_code)&&!CAP_REFERENCE_TICKERS.has(s.ticker),'source/share class eligibility');
      const rows=await q.query(`select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source from sec_xbrl_facts where ticker=$1 and (concept like 'fiscal:quality:%' or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue')) and period_end>=current_date-interval '2400 days'`,[p.ticker]);
      const baseline=deriveFiscalQuality(rows,asOf);
      ensure(s.ev_ebitda==null&&baseline.ebitda==null&&near(s.roic,baseline.roic),'prior gate parity failure');
      const calc=projectReviewedDA(p,rows,asOf);
      const ev=fiscalEvEbitda({marketCap:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,ebitda:calc.ebitda,adjustment:calc.adjustment,fiscalYearEnd:p.end,asOf});
      ensure(ev!=null,'market value gate');const result={ticker:p.ticker,accn:p.accn,asOf,priorEV:s.ev_ebitda,projectedEV:ev,da:p.review.total,ebitda:calc.ebitda,closingDebt:calc.closingDebt,priorROIC:s.roic,unchangedROIC:baseline.roic,corroborated:calc.matched,scope:'reviewed D&A + existing closing debt policy, not yet independently reviewed for all debt notes'};
      recovered.push(result);console.log('ISSUE41_DA_PROJECTED '+JSON.stringify(result));
    }catch(e){rejected.push({ticker:p.ticker,reason:e.message})}
  }
  console.log('ISSUE41_DA_PROJECTION_TOTAL '+JSON.stringify({asOf,tested:packets.length,projected:recovered.length,rejected,published:0}));
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main();
