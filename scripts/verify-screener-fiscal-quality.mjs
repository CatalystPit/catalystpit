import assert from 'node:assert/strict';
import { selectCompanyFacts, mergeSupplementalFacts } from '../src/lib/sec/xbrl-companyfacts.mjs';
import { deriveFundamentals } from '../src/lib/sec/xbrl-facts.mjs';
import { deriveFiscalQuality, fiscalEvEbitda, operatingCompany, fiscalTickerBatches } from '../src/lib/sec/fiscal-quality.mjs';
const asOf='2026-12-20',now=new Date(asOf+'T12:00:00Z'), latest=2025;
const doc={cik:1,facts:{'us-gaap':{}}};
const ac=y=>'0000000001-'+String((y+1)%100).padStart(2,'0')+'-000001';
const add=(tag,unit,year,val,report=year,instant=false,extra={})=>{
  const t=doc.facts['us-gaap'][tag]??={units:{}};
  (t.units[unit]??=[]).push({...(instant?{}:{start:year+'-01-01'}),end:year+'-12-31',val,
    filed:(report+1)+'-03-01',accn:ac(report),form:'10-K',...extra});
};
// Three annual periods in each statement, across a 4-for-1 split in 2024.
// EPS is otherwise growing 10% annually. Each statement restates its own
// comparative years: no endpoint division across incompatible share bases.
for(let r=2020;r<=latest;r++)for(let y=Math.max(2019,r-2);y<=r;y++){
  const raw=4*1.1**(y-2020),split=r>=2024?4:1;
  add('EarningsPerShareDiluted','USD/shares',y,raw/split,r);
  add('NetIncomeLoss','USD',y,40000000*1.1**(y-2020),r);
  add('Revenues','USD',y,100000000*1.1**(y-2020),r);
}
for(const [tag,val] of Object.entries({OperatingIncomeLoss:200,DepreciationDepletionAndAmortization:40,
  IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest:180,IncomeTaxExpenseBenefit:36}))
  add(tag,'USD',latest,val*1e6);
for(const y of [2024,2025]){
  const end=y===2025;
  for(const [tag,value] of Object.entries({Assets:end?1200:1000,Liabilities:end?500:400,
    StockholdersEquity:end?700:600,CashAndCashEquivalentsAtCarryingValue:end?150:100,
    DebtCurrent:end?100:80,LongTermDebtNoncurrent:end?200:120}))
    add(tag,'USD',y,value*1e6,latest,true);
}
const map=new Map([[1,['AAA']]]);
const select=d=>selectCompanyFacts(d,map,now,new Set(['AAA']));
const facts=select(doc);
const rows=facts.map(f=>({...f,period_start:f.periodStart,period_end:f.periodEnd}));
const d=deriveFundamentals(rows,{asOf});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,JSON.stringify({a,b}));
assert.equal(d.ebitda,240e6);assert.equal(d.fiscalEvAdjustment,150e6);
close(d.roic,100*160/(((700+300-150)+(600+200-100))/2));
close(d.epsGrowth3y,10);close(d.epsGrowth5y,10);
assert.equal(d.epsFiscalYearEnd,'2025-12-31');assert.equal(d.capitalFiscalYearEnd,'2025-12-31');
const ev={marketCap:1.05e9,price:10,assetType:'Stock',source:'sec',ebitda:d.ebitda,adjustment:d.fiscalEvAdjustment,fiscalYearEnd:d.capitalFiscalYearEnd,asOf};
close(fiscalEvEbitda(ev),5);
for(const patch of [{marketCap:null},{price:0},{adjustment:null},{ebitda:-1},{source:null},{assetType:'ETF'},{fiscalYearEnd:'2020-12-31'},{fiscalYearEnd:'2027-12-31'},{adjustment:-2e9}])
 assert.equal(fiscalEvEbitda({...ev,...patch}),null,JSON.stringify(patch));
assert.equal(operatingCompany('3571'),true);assert.equal(operatingCompany(6021),false);assert.equal(operatingCompany(null),false);
const missing=key=>deriveFiscalQuality(rows.filter(f=>f.concept!==key),asOf);
assert.equal(missing('fiscal:quality:da').ebitda,null);
assert.equal(missing('fiscal:quality:tax').roic,null);
assert.equal(missing('fiscal:quality:debtCurrent').ebitda,null);
assert.equal(missing('fiscal:quality:cash').ebitda,null);
assert.equal(missing('fiscal:quality:parentEquity').roic,null);
assert.equal(deriveFiscalQuality(rows.filter(f=>f.concept!=='fiscal:quality:cash'||f.period_end!=='2024-12-31'),asOf).roic,null);
const modify=(key,end,patch)=>rows.map(f=>f.concept===key&&f.period_end===end?{...f,...patch}:f);
for(const patch of [{accn:'0000000002-26-000001'},{unit:'EUR'},{val:null},{source:'sec:xbrl-frames'},{period_start:'2025-02-01'},{val:-10}])
 assert.equal(deriveFiscalQuality(modify('fiscal:quality:da','2025-12-31',patch),asOf).ebitda,null,JSON.stringify(patch));
for(const patch of [{val:-1},{val:181e6},{accn:'0000000002-26-000001'}])
 assert.equal(deriveFiscalQuality(modify('fiscal:quality:tax','2025-12-31',patch),asOf).roic,null,JSON.stringify(patch));
assert.equal(deriveFiscalQuality(modify('fiscal:quality:liabilities','2025-12-31',{val:300e6}),asOf).ebitda,null);
assert.equal(deriveFiscalQuality(modify('fiscal:eps:previous','2024-12-31',{val:-2}),asOf).epsGrowth3y,null);
assert.equal(deriveFiscalQuality(modify('fiscal:eps:incomePrevious','2024-12-31',{val:999999999}),asOf).epsGrowth3y,null);
assert.equal(deriveFiscalQuality(modify('fiscal:eps:previous','2024-12-31',{accn:'0000000002-26-000001'}),asOf).epsGrowth3y,null);
assert.equal(deriveFiscalQuality(rows.filter(f=>f.concept!=='fiscal:eps:previous'||f.period_end!=='2021-12-31'),asOf).epsGrowth5y,null);
assert.equal(deriveFiscalQuality(rows,'2028-12-20').epsGrowth5y,null);
const multi=selectCompanyFacts(doc,new Map([[1,['AAA','AAA.B']]]),now);
assert.ok(!multi.some(f=>f.concept.startsWith('fiscal:eps:')));
assert.ok(!selectCompanyFacts(doc,map,now,new Set()).some(f=>f.concept.startsWith('fiscal:eps:')));
const positivePreferred=structuredClone(doc);
positivePreferred.facts['us-gaap'].PreferredStockSharesOutstanding={units:{shares:[{end:'2025-12-31',val:1000,accn:ac(2025),form:'10-K',filed:'2026-03-01'}]}};
assert.equal(deriveFiscalQuality(select(positivePreferred),asOf).ebitda,null);
const partial=structuredClone(doc);delete partial.facts['us-gaap'].DepreciationDepletionAndAmortization;
partial.facts['us-gaap'].Depreciation={units:{USD:[{start:'2025-01-01',end:'2025-12-31',val:40e6,accn:ac(2025),form:'10-K',filed:'2026-03-01'}]}};
assert.equal(deriveFiscalQuality(select(partial),asOf).ebitda,null);
const overlap=structuredClone(doc);
overlap.facts['us-gaap'].LongTermDebtCurrent={units:{USD:[{end:'2025-12-31',val:80e6,accn:ac(2025),form:'10-K',filed:'2026-03-01'}]}};
overlap.facts['us-gaap'].ShortTermBorrowings={units:{USD:[{end:'2025-12-31',val:30e6,accn:ac(2025),form:'10-K',filed:'2026-03-01'}]}};
assert.equal(deriveFiscalQuality(select(overlap),asOf).ebitda,null,'current debt subtotal contradicts components');
assert.equal(mergeSupplementalFacts([],facts,map).filter(f=>f.concept.startsWith('fiscal:quality:')).length,facts.filter(f=>f.concept.startsWith('fiscal:quality:')).length);
console.log('PASS: exact FY operating EBITDA/EV/ROIC; same-filing 4:1 split-adjusted 3Y and 5Y EPS growth; restricted cases, no invented zeros, mismatched accession, units, periods, balance totals, missing debt/tax/DA, nonpositive EPS, restatement mismatch, financial-sector/class exclusions.');

const batchInput=Array.from({length:6437},(_,i)=>'T'+i);
const batches=fiscalTickerBatches([...batchInput,'T0']);
assert.equal(batches.length,13);
assert.ok(batches.every(b=>b.length<=500));
assert.deepEqual(batches.flat(),batchInput);
assert.throws(()=>fiscalTickerBatches(['AAA'],1000));
assert.deepEqual(fiscalTickerBatches([]),[]);
console.log('PASS: bounded indexed fact reads across 6,437 unique tickers; no duplicates or unbounded response.');

// A reported complete debt subtotal includes the short, long and finance
// lease components. It is neither a proxy using total liabilities nor a
// license to assume the missing short-term component is zero.
const complete=structuredClone(doc);
delete complete.facts['us-gaap'].DebtCurrent;
delete complete.facts['us-gaap'].LongTermDebtNoncurrent;
for(const [year,val] of [[2024,200e6],[2025,300e6]]) {
  (complete.facts['us-gaap'].DebtAndCapitalLeaseObligations??={units:{USD:[]}}).units.USD.push({
    end:year+'-12-31',val,accn:ac(2025),form:'10-K',filed:'2026-03-01'});
}
const totalOnly=deriveFiscalQuality(select(complete),asOf);
assert.equal(totalOnly.ebitda,240e6);
assert.equal(totalOnly.fiscalEvAdjustment,150e6);
close(totalOnly.roic,d.roic);
const totalRows=select(complete);
assert.equal(deriveFiscalQuality(totalRows.map(f=>f.concept==='fiscal:quality:debtTotal'&&f.periodEnd==='2025-12-31'?{...f,val:501e6}:f),asOf).ebitda,null);
assert.equal(deriveFiscalQuality(totalRows.map(f=>f.concept==='fiscal:quality:debtTotal'&&f.periodEnd==='2025-12-31'?{...f,accn:'0000000002-26-000001'}:f),asOf).ebitda,null);
for(const [tag,val] of [['DebtCurrent',301e6],['LongTermDebtNoncurrent',301e6],['FinanceLeaseLiabilityCurrent',301e6]]) {
  const conflict=structuredClone(complete);
  conflict.facts['us-gaap'][tag]={units:{USD:[{end:'2025-12-31',val,accn:ac(2025),form:'10-K',filed:'2026-03-01'}]}};
  assert.equal(deriveFiscalQuality(select(conflict),asOf).ebitda,null,tag);
}
const both=structuredClone(doc);
both.facts['us-gaap'].DebtAndCapitalLeaseObligations=structuredClone(complete.facts['us-gaap'].DebtAndCapitalLeaseObligations);
assert.equal(deriveFiscalQuality(select(both),asOf).fiscalEvAdjustment,150e6,'no double count of aggregate and components');
both.facts['us-gaap'].DebtAndCapitalLeaseObligations.units.USD[1].val=400e6;
assert.equal(deriveFiscalQuality(select(both),asOf).ebitda,null,'contradictory complete totals withheld');
console.log('PASS: same-filing debt-and-lease aggregate, no guessed zero, duplicate addition, wrong period/accession or conflicting total.');

const nonproduction=structuredClone(doc);
nonproduction.facts['us-gaap'].DepreciationAndAmortization=nonproduction.facts['us-gaap'].DepreciationDepletionAndAmortization;
delete nonproduction.facts['us-gaap'].DepreciationDepletionAndAmortization;
assert.equal(deriveFiscalQuality(select(nonproduction),asOf).ebitda,null,'nonproduction D&A is not full D&A');
assert.equal(deriveFiscalQuality(rows.map(f=>f.concept==='fiscal:quality:da'?{...f,tag:'DepreciationAndAmortization'}:f),asOf).ebitda,null,'even previously selected nonproduction D&A must be rejected');
console.log('PASS: partial nonproduction D&A cannot become published EBITDA.');
