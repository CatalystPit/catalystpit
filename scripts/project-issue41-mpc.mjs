// Reviewed carrying-debt note path; no synthesized zero or database write.
// Deliberately preserves current policy exclusion for opening temporary equity.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {deriveFiscalQuality,fiscalEvEbitda,operatingCompany} from '../src/lib/sec/fiscal-quality.mjs';
import {currentFiscalYearEnd} from '../src/lib/sec/screener-annual-valuation.mjs';
const proof=JSON.parse(readFileSync(new URL('./research/issue41-mpc-proof.json',import.meta.url),'utf8'));
const P='fiscal:quality:',expect=(c,m)=>{if(!c)throw Error(m)},money=v=>Number.isSafeInteger(v)&&v>=0;
const close=(a,b)=>a==null||b==null?a==null&&b==null:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
export function reviewedDebtNote(p=proof){
  expect(p.ticker==='MPC'&&p.cik===1510295&&p.accn==='0001510295-26-000009'&&p.start==='2025-01-01'&&p.end==='2025-12-31'&&p.opening==='2024-12-31','reviewed accession scope mismatch');
  const provenanceBase='https://www.sec.gov/Archives/edgar/data/1510295/000151029526000009/';
  expect(p.provenance.length===3&&p.provenance.every(x=>x.url.startsWith(provenanceBase)&&/^[a-f0-9]{64}$/.test(x.sha256))&&p.review.source.startsWith(provenanceBase)&&p.review.debtNote.startsWith(provenanceBase),'bad provenance');
  const from=(category,period,tag)=>{
    const rows=p.roles.filter(r=>r.category===category).flatMap(r=>r.exact_context_leads).filter(x=>x.period===period&&x.concept===`{http://fasb.org/us-gaap/2025}${tag}`&&x.contexts.length);
    expect(rows.length===1,'not an exact unique SEC fact: '+period+' '+tag);
    const val=Number(rows[0].value);expect(money(val),'invalid USD source fact');return val;
  };
  function check(category,period,tag){
    expect(p.roles.filter(r=>r.category===category).some(r=>r.checks.some(x=>x.period===period&&x.root.endsWith('}'+tag)&&x.status==='exact')),'primary statement does not reconcile: '+period+' '+tag);
  }
  const balance=period=>{
    const f=tag=>from('balance',period,tag);
    check('balance',period,'Liabilities');check('balance',period,'LiabilitiesCurrent');check('balance',period,'LiabilitiesAndStockholdersEquity');
    const assets=f('Assets'),liabilities=f('Liabilities'),parent=f('StockholdersEquity'),equity=f('StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'),cash=f('CashAndCashEquivalentsAtCarryingValue'),current=f('LongTermDebtAndCapitalLeaseObligationsCurrent'),long=f('LongTermDebtAndCapitalLeaseObligations'),n=p.review[period];
    expect(n.borrowings.length===5&&n.borrowings.every(money)&&n.borrowings.reduce((a,b)=>a+b,0)===n.gross,'outstanding borrowing table is incomplete');
    expect([n.gross,n.issueCosts,n.discount,n.financeLeaseTotal,n.redeemableNci].every(money),'invalid note values');
    const debt=n.gross-n.issueCosts-n.discount;
    expect(debt===current+long,'carrying debt does not reconcile to complete borrowings note');
    expect(n.financeLeaseTotal===n.borrowings[2]+n.borrowings[4]&&n.financeLeaseTotal<=debt,'finance leases not reconciled');
    expect(assets===liabilities+equity+n.redeemableNci&&equity>=parent&&debt<=liabilities&&cash<=assets,'balance sheet scope conflicts');
    return {assets,liabilities,parent,equity,cash,current,long,debt,financeLeaseTotal:n.financeLeaseTotal,redeemableNci:n.redeemableNci,capital:debt+equity-cash,adjustment:debt+(equity-parent)-cash};
  };
  const closing=balance('closing'),opening=balance('opening'),a=p.review.annual;
  expect(p.review.closing.commercialPaper===0&&closing.redeemableNci===0&&a.preferredShares===0,'closing enterprise claims unresolved');
  check('cashflow','annual','NetCashProvidedByUsedInOperatingActivities');
  const da=from('cashflow','annual','DepreciationDepletionAndAmortization');
  expect(da===a.consolidatedDa&&a.segmentDa.every(money)&&a.segmentDa.reduce((x,y)=>x+y,0)===da,'consolidated D&A does not reconcile independently');
  expect([a.operatingIncome,a.pretax,a.tax].every(money)&&a.pretax>0&&a.tax<=a.pretax,'invalid income statement');
  const ebitda=a.operatingIncome+da;expect(ebitda>0,'nonpositive EBITDA');
  // Preserve the existing assets=liabilities+permanent equity gate. Do not
  // allocate redeemable NCI to a different category to increase coverage.
  const roic=opening.redeemableNci===0&&closing.capital>0&&opening.capital>0?100*a.operatingIncome*(1-a.tax/a.pretax)/((closing.capital+opening.capital)/2):null;
  return {closing,opening,ebitda,da,roic,operatingIncome:a.operatingIncome,pretax:a.pretax,tax:a.tax};
}
async function main(){
  if(!process.env.DATABASE_URL_READONLY)throw Error('existing read-only credential required');
  const {neon}=await import('@neondatabase/serverless'),{lastCompletedSession}=await import('../src/lib/market/market-session.mjs'),{CAP_REFERENCE_TICKERS}=await import('../src/lib/market/market-cap-reference.mjs');
  const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession(),p=reviewedDebtNote();
  const s=await q.query(`select s.ticker,s.asset_type,s.sic_code,s.price,s.market_cap,s.ev_ebitda,s.roic,f.source from screener_stocks s left join screener_fundamentals f using(ticker) where s.ticker=$1`,[proof.ticker]);
  expect(s.length===1&&s[0].asset_type==='Stock'&&operatingCompany(s[0].sic_code)&&s[0].source==='sec','stock/source eligibility gate');const stock=s[0];
  const facts=await q.query(`select cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source from sec_xbrl_facts where ticker=$1 and (concept like 'fiscal:quality:%' or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'))`,[proof.ticker]);
  const anchors=facts.filter(r=>r.concept===P+'operatingIncome').sort((a,b)=>b.period_end.localeCompare(a.period_end));
  expect(anchors[0]?.accn===proof.accn&&anchors[0].period_end===proof.end&&anchors[0].period_start===proof.start&&Number(anchors[0].cik)===proof.cik&&currentFiscalYearEnd(proof.end,asOf),'review no longer current');
  expect(!facts.some(r=>['annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'].includes(r.concept)&&r.period_end>proof.end),'newer annual filing exists');
  const evFor=(d)=>fiscalEvEbitda({marketCap:CAP_REFERENCE_TICKERS.has(stock.ticker)?null:stock.market_cap,price:stock.price,assetType:stock.asset_type,source:stock.source,ebitda:d.ebitda,adjustment:d.fiscalEvAdjustment,fiscalYearEnd:d.capitalFiscalYearEnd,asOf});
  const old=deriveFiscalQuality(facts,asOf);expect(close(evFor(old),stock.ev_ebitda)&&close(old.roic,stock.roic),'baseline changed');
  const corroborated=[],missing=[];
  const observed=(concept,end,required=false)=>{
    const hits=facts.filter(r=>r.concept===P+concept&&r.accn===proof.accn&&r.period_end===end);
    if(!hits.length){expect(!required,'missing required '+concept);missing.push(concept+'@'+end);return null;}
    expect(hits.length===1&&hits[0].source==='sec:xbrl-companyfacts'&&hits[0].taxonomy==='us-gaap'&&Number(hits[0].cik)===proof.cik&&Number.isFinite(hits[0].val),'conflicting stored identity '+concept);
    return hits[0].val;
  };
  const compare=(concept,end,value,required=false)=>{const v=observed(concept,end,required);if(v!==null){expect(v===value,'conflicting stored value '+concept);corroborated.push(concept+'@'+end)}};
  for(const [k,v] of Object.entries({operatingIncome:p.operatingIncome,pretax:p.pretax,tax:p.tax,da:p.da}))compare(k,proof.end,v,k==='operatingIncome');
  for(const [period,end] of [['closing',proof.end],['opening',proof.opening]]){
    const b=p[period];
    for(const [k,v] of Object.entries({assets:b.assets,liabilities:b.liabilities,cash:b.cash,parentEquity:b.parent,totalEquity:b.equity,debtCurrent:b.current,debtMaturing:b.current,debtNoncurrent:b.long,debtInclusive:b.debt}))compare(k,end,v);
    // The comprehensive note establishes debt without inventing a reported
    // zero short-borrowing tag; a present contradictory fact excludes it.
    const short=observed('shortBorrowing',end);
    expect(short==null||short===0,'short borrowing conflicts with exhaustive note');
    const lc=observed('financeLeaseCurrent',end),ll=observed('financeLeaseNoncurrent',end);
    expect((lc==null||money(lc)&&lc<=b.financeLeaseTotal)&&(ll==null||money(ll)&&ll<=b.financeLeaseTotal)&&(lc==null||ll==null||lc+ll===b.financeLeaseTotal),'stored finance lease scope conflict');
  }
  const pv=observed('preferredValue',proof.end),ps=observed('preferredShares',proof.end);expect((pv==null||pv===0)&&(ps==null||ps===0),'preferred claim gate');
  const ev=evFor({ebitda:p.ebitda,fiscalEvAdjustment:p.closing.adjustment,capitalFiscalYearEnd:proof.end});
  expect(stock.ev_ebitda==null||close(stock.ev_ebitda,ev),'existing EV changed');expect(stock.roic==null||close(stock.roic,p.roic),'existing ROIC changed');
  console.log('ISSUE41_MPC_REVIEWED '+JSON.stringify({ticker:stock.ticker,asOf,accn:proof.accn,priorPublished:{ev:stock.ev_ebitda,roic:stock.roic},projected:{ev,roic:p.roic},ebitda:p.ebitda,carryingDebt:{closing:p.closing.debt,opening:p.opening.debt},openingRedeemableNci:p.opening.redeemableNci,corroborated,missing,published:0}));
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main();
