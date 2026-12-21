// Read-only proof of one complete, reviewed filing packet. Not an ingest writer.
// Do NOT map these derived figures onto synthetic standardized SEC facts.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {currentFiscalYearEnd} from '../src/lib/sec/screener-annual-valuation.mjs';
import {fiscalEvEbitda,operatingCompany} from '../src/lib/sec/fiscal-quality.mjs';
const proof=JSON.parse(readFileSync(new URL('./research/issue41-pkoh-proof.json',import.meta.url),'utf8'));
const P='fiscal:quality:';const fail=reason=>{throw Error(reason);};
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const expect=(condition,reason)=>{if(!condition)fail(reason);};
export function reviewedPacket(p=proof) {
  expect(p.ticker==='PKOH'&&p.cik===76282&&p.accn==='0000076282-26-000007','review scope mismatch');
  const from=(period,tag)=>{
    const matches=p.exactContextFacts.filter(r=>r.period===period&&r.concept===`{http://fasb.org/us-gaap/2025}${tag}`&&r.contexts.length);
    expect(matches.length===1,'missing/ambiguous exact filing fact '+period+' '+tag);
    const v=Number(matches[0].value);expect(Number.isSafeInteger(v)&&v>=0,'invalid reviewed USD fact');return v;
  };
  const check=(period,tag)=>expect(p.exactChecks.some(c=>c.period===period&&c.root?.endsWith('}'+tag)&&c.status==='exact'),'unreconciled statement '+period+' '+tag);
  function balance(period){
    for(const root of ['Assets','LiabilitiesCurrent','LiabilitiesNoncurrent','LiabilitiesAndStockholdersEquity'])check(period,root);
    const current=from(period,'DebtCurrent'),long=from(period,'DebtAndCapitalLeaseObligations'),liabilities=from(period,'LiabilitiesCurrent')+from(period,'LiabilitiesNoncurrent'),assets=from(period,'Assets'),equity=from(period,'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'),parent=from(period,'StockholdersEquity'),cash=from(period,'CashAndCashEquivalentsAtCarryingValue');
    const review=p.manualFilingReview[period],debt=current+long;
    expect(assets===liabilities+equity,'balance sheet identity failed');
    expect(debt===review.grossDebt-review.debtIssueCosts,'net carrying debt does not reconcile to independent debt note');
    expect(review.financeLeaseCurrentIncluded>=0&&review.financeLeaseCurrentIncluded<=current&&review.financeLeaseNoncurrentIncluded>=0&&review.financeLeaseNoncurrentIncluded<=long,'finance lease scope unresolved');
    expect(debt<=liabilities&&cash<=assets&&equity>=parent,'invalid balance constraints');
    return {assets,liabilities,current,long,debt,equity,parent,cash,capital:debt+equity-cash,adjustment:debt+(equity-parent)-cash};
  }
  const closing=balance('closing'),opening=balance('opening'),a=p.manualFilingReview.annual;
  check('annual','NetCashProvidedByUsedInOperatingActivitiesContinuingOperations');
  const da=from('annual','DepreciationDepletionAndAmortization');
  expect(da===a.depreciation+a.intangibleAmortization,'D&A notes do not corroborate total');
  expect(a.preferredSharesIssuedAndOutstanding===0&&a.pretax>0&&a.tax>=0&&a.tax<=a.pretax&&closing.capital>0&&opening.capital>0,'quality exclusions apply');
  const ebitda=a.operatingIncome+da,roic=100*a.operatingIncome*(1-a.tax/a.pretax)/((closing.capital+opening.capital)/2);
  expect(ebitda>0&&finite(roic),'nonfinite or nonpositive EBITDA');
  return {closing,opening,da,ebitda,roic,operatingIncome:a.operatingIncome,pretax:a.pretax,tax:a.tax};
}

async function main(){
  if(!process.env.DATABASE_URL_READONLY)fail('existing read-only credential required');
  const {neon}=await import('@neondatabase/serverless'),{lastCompletedSession}=await import('../src/lib/market/market-session.mjs'),{CAP_REFERENCE_TICKERS}=await import('../src/lib/market/market-cap-reference.mjs');
  const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession(),p=reviewedPacket();
  const s=(await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,f.source from screener_stocks s left join screener_fundamentals f using(ticker) where s.ticker=$1`,[proof.ticker]));
  expect(s.length===1,'screener stock not unique');const stock=s[0];
  expect(stock.asset_type==='Stock'&&operatingCompany(stock.sic_code)&&stock.source==='sec','production source/eligibility gate');
  expect(currentFiscalYearEnd(proof.end,asOf),'reviewed fiscal year stale');
  const rows=await q.query(`select cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source from sec_xbrl_facts where ticker=$1 and (concept like 'fiscal:quality:%' or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'))`,[proof.ticker]);
  const anchors=rows.filter(r=>r.concept===P+'operatingIncome').sort((a,b)=>b.period_end.localeCompare(a.period_end));
  expect(anchors[0]?.accn===proof.accn&&anchors[0].period_end===proof.end&&anchors[0].period_start===proof.start&&Number(anchors[0].cik)===proof.cik,'review no longer matches current production filing anchor');
  expect(!rows.some(r=>['annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'].includes(r.concept)&&r.period_end>proof.end),'newer annual report exists');
  const corroborated=[],missing=[];
  function compare(concept,end,value,required=false){
    const matched=rows.filter(r=>r.concept===P+concept&&r.accn===proof.accn&&r.period_end===end);
    if(!matched.length){if(required)fail('missing production anchor input '+concept);missing.push(concept+'@'+end);return;}
    expect(matched.length===1&&matched[0].source==='sec:xbrl-companyfacts'&&matched[0].taxonomy==='us-gaap'&&matched[0].unit==='USD'&&Number(matched[0].cik)===proof.cik&&matched[0].val===value,'stored filing conflicts: '+concept+'@'+end);
    corroborated.push(concept+'@'+end);
  }
  for(const [k,v] of Object.entries({operatingIncome:p.operatingIncome,pretax:p.pretax,tax:p.tax,da:p.da}))compare(k,proof.end,v,k==='operatingIncome');
  for(const [period,end] of [['closing',proof.end],['opening',proof.opening]]){
    const b=p[period];for(const [k,v] of Object.entries({assets:b.assets,liabilities:b.liabilities,cash:b.cash,parentEquity:b.parent,totalEquity:b.equity,debtCurrent:b.current,debtNoncurrent:b.long}))compare(k,end,v);
    expect(!rows.some(r=>r.accn===proof.accn&&r.period_end===end&&['preferredValue','preferredShares'].map(x=>P+x).includes(r.concept)&&r.val!==0),'preferred claim reported in stored facts');
  }
  const ev=fiscalEvEbitda({marketCap:CAP_REFERENCE_TICKERS.has(stock.ticker)?null:stock.market_cap,price:stock.price,assetType:stock.asset_type,source:stock.source,ebitda:p.ebitda,adjustment:p.closing.adjustment,fiscalYearEnd:proof.end,asOf});
  console.log('ISSUE41_REVIEWED_PROJECTION '+JSON.stringify({ticker:stock.ticker,asOf,accn:proof.accn,priorPublished:{ev:stock.ev_ebitda,roic:stock.roic},reviewedFY:{ebitda:p.ebitda,evAdjustment:p.closing.adjustment,roic:p.roic,ev},corroborated,missing,scope:'one reviewed filing, read-only, never published; no changes to production'}));
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main();
