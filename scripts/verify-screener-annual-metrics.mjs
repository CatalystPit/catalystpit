import assert from 'node:assert/strict';
import { selectCompanyFacts } from '../src/lib/sec/xbrl-companyfacts.mjs';
import { annualRevenueGrowth, deriveFundamentals } from '../src/lib/sec/xbrl-facts.mjs';
import { priceToFiscalFreeCashFlow } from '../src/lib/sec/screener-annual-valuation.mjs';
const now=new Date('2026-12-20T12:00:00Z'), asOf='2026-12-20';
const row=(y,val,form='10-K')=>({start:y+'-01-01',end:y+'-12-31',val,filed:(y+1)+'-03-01',form,accn:'0000000001-26-000001'});
const annual=Array.from({length:6},(_,i)=>row(2020+i,100*1.1**i));
const doc={cik:1,facts:{'us-gaap':{Revenues:{units:{USD:[...annual,{...row(2025,10000,'10-Q'),start:'2024-10-01',end:'2025-09-30',filed:'2025-11-01'}]}},
 NetCashProvidedByUsedInOperatingActivities:{units:{USD:[row(2025,150)]}},
 PaymentsToAcquirePropertyPlantAndEquipment:{units:{USD:[row(2025,50)]}}}}};
const selected=selectCompanyFacts(doc,new Map([[1,['AAA']]]),now);
const facts=selected.map(f=>({...f,period_start:f.periodStart,period_end:f.periodEnd}));
const fiscal=facts.filter(f=>f.concept==='fiscal:revenue');
assert.equal(fiscal.length,6);
assert.ok(fiscal.every(f=>f.val!==10000 && f.source==='sec:xbrl-companyfacts'));
assert.ok(facts.filter(f=>f.concept==='annual:revenue').every(f=>f.period_end>='2023-11-06'));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
near(annualRevenueGrowth(facts,3,asOf).value,10);
near(annualRevenueGrowth(facts,5,asOf).value,10);
const d=deriveFundamentals(facts,{asOf});
near(d.salesGrowth3y,10); near(d.salesGrowth5y,10);
assert.equal(d.revenueFiscalYearEnd,'2025-12-31');
assert.equal(d.freeCashFlow,100);
assert.equal(d.fcfFiscalYearEnd,'2025-12-31');
assert.equal(deriveFundamentals(facts.filter(f=>!f.concept.startsWith('fiscal:')),{asOf}).fcfFiscalYearEnd,null);
assert.equal(annualRevenueGrowth(facts.filter(f=>f.period_end!=='2023-12-31'),5,asOf).value,null);
for(const patch of [{val:null},{period_start:'2024-02-01'},{tag:'SalesRevenueNet'},{unit:'EUR'},{accn:null},{source:'sec:xbrl-frames'}]) {
 const bad=fiscal.map(f=>f.period_end==='2024-12-31'?{...f,...patch}:f);
 assert.equal(annualRevenueGrowth(bad,3,asOf).value,null,JSON.stringify(patch));
}
assert.equal(annualRevenueGrowth(fiscal,5,'2028-12-20').value,null);
assert.equal(annualRevenueGrowth(fiscal.map(f=>f.period_end==='2020-12-31'?{...f,val:0}:f),5,asOf).value,null);
const p={marketCap:1000,freeCashFlow:d.freeCashFlow,fiscalYearEnd:d.fcfFiscalYearEnd,asOf,assetType:'Stock',source:'sec',price:10};
assert.equal(priceToFiscalFreeCashFlow(p),10);
for (const patch of [{freeCashFlow:0},{freeCashFlow:-10},{freeCashFlow:null},{marketCap:null},{price:null},{price:0},{source:null},{assetType:'ETF'},{fiscalYearEnd:'2020-12-31'},{fiscalYearEnd:'2027-01-01'},{fiscalYearEnd:'2025-02-30'}]) assert.equal(priceToFiscalFreeCashFlow({...p,...patch}),null,JSON.stringify(patch));
console.log('PASS: complete filed fiscal-year series, exact 3Y and 5Y growth, period and source refusal, verified fiscal FCF and missing/negative/stale valuation.');
