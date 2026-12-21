import assert from 'node:assert/strict';
import {DISJOINT_REVIEWED_PACKETS as packets} from '../src/lib/sec/fiscal-disjoint-packets.mjs';
import {disjointRecovery} from '../src/lib/sec/fiscal-disjoint-recovery.mjs';
import {QUALITY_INPUTS,deriveFiscalQuality} from '../src/lib/sec/fiscal-quality.mjs';
const P='fiscal:quality:';
for(const p of packets){
 const rows=[];
 for(const [k,s] of Object.entries(QUALITY_INPUTS))for(const period of s.kind==='duration'?['annual']:['closing','opening']){
  const raw=s.tags.map(tag=>p.facts.find(f=>f.period===period&&f.tag===tag)).find(Boolean);
  if(raw)rows.push({cik:p.cik,concept:P+k,taxonomy:'us-gaap',tag:raw.tag,unit:s.unit,kind:s.kind,start:period==='annual'?p.start:null,end:period==='opening'?p.opening:p.end,val:raw.value,accn:p.accn,source:'sec:xbrl-companyfacts'});
 }
 const anchor=rows.find(f=>f.concept===P+'operatingIncome');
 const calc=disjointRecovery(rows,anchor,QUALITY_INPUTS);
 assert(calc,p.ticker+' valid source rejected');
 const stored=rows.map(f=>({...f,period_start:f.start,period_end:f.end}));
 const d=deriveFiscalQuality(stored,'2026-12-18');
 assert.equal(d.roic,calc.roic,p.ticker);
 const value=(period,tag)=>p.facts.find(x=>x.period===period&&x.tag===tag)?.value;
 const capital=period=>p.balance[period].total+(value(period,'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest')??value(period,'StockholdersEquity'))-value(period,'CashAndCashEquivalentsAtCarryingValue');
 const expected=100*(value('annual','OperatingIncomeLoss')-value('annual','OperatingIncomeLoss')*value('annual','IncomeTaxExpenseBenefit')/value('annual','IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest'))/((capital('closing')+capital('opening'))/2);
 assert(Math.abs(calc.roic-expected)<1e-10);
 if(p.kind==='disjoint-both')assert.equal(calc.ebitda,441000000);
 else assert.equal(calc.ebitda,null);
 for(const mutate of [
  q=>q.balance.closing.total++,q=>q.balance.opening.components[0].value++,q=>q.balance.closing.components.push(q.balance.closing.components[0]),
  q=>q.balance.closing.recs[0].components[0].value='1',q=>q.balance.opening.recs[0].missing.push('unresolved'),
  q=>q.sources[0].sha256='wrong',q=>q.scope.debt='',q=>q.facts.find(f=>f.tag==='Assets').value++,
  q=>q.facts.find(f=>f.tag==='OperatingIncomeLoss').contexts=[]
 ]){
  const q=structuredClone(p);mutate(q);assert.equal(disjointRecovery(rows,anchor,QUALITY_INPUTS,[q]),null,p.ticker+' mutation accepted');
 }
 for(const alter of [{accn:'0000000001-26-000001'},{cik:p.cik+1},{val:anchor.val+1},{unit:'EUR'}]){
  assert.equal(disjointRecovery(rows.map(f=>f===anchor?{...f,...alter}:f),anchor,QUALITY_INPUTS),null);
 }
 assert.equal(disjointRecovery([...rows,anchor],anchor,QUALITY_INPUTS),null);
 assert.equal(deriveFiscalQuality(stored,'2030-12-18').roic,null);
 console.log(p.ticker+' ROIC '+calc.roic+' EBITDA '+calc.ebitda+' exact recovery and mutation checks passed');
}
