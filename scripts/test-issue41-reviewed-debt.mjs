import assert from 'node:assert/strict';
import {QUALITY_INPUTS} from '../src/lib/sec/fiscal-quality.mjs';
import {projectReviewedDebt} from './project-issue41-reviewed-debt.mjs';
const P='fiscal:quality:',end='2025-12-31',start='2025-01-01',opening='2024-12-31',accn='0000000001-26-000001',asOf='2026-12-18';
const row=(k,val,period)=>({concept:P+k,val,tag:QUALITY_INPUTS[k].tags[0],kind:QUALITY_INPUTS[k].kind,unit:'USD',source:'sec:xbrl-companyfacts',taxonomy:'us-gaap',period_start:period==='annual'?start:null,period_end:period==='opening'?opening:end,accn,cik:1});
const facts=[...Object.entries({operatingIncome:200,da:40,pretax:180,tax:36}).map(([k,v])=>row(k,v,'annual')),...['closing','opening'].flatMap(p=>Object.entries({assets:1200,liabilities:500,parentEquity:700,cash:150,debtMaturing:100,debtNoncurrent:200}).map(([k,v])=>row(k,v,p)))];
const note={parts:[310,10],adjustments:[-20],total:300,current:100,noncurrent:200,leases:10};
const p={ticker:'TEST',cik:1,accn,start,end,opening,review:{closing:structuredClone(note),opening:structuredClone(note)},proofs:Object.fromEntries(['closing','opening'].flatMap(k=>['current','noncurrent'].map(c=>[k+'.'+c,{value:note[c],contexts:[['ctx','id','INF']],check:{status:'exact'}}]))),exactStandardFacts:facts.map(f=>({period:f.kind==='duration'?'annual':f.period_end===opening?'opening':'closing',tag:f.tag,value:f.val,contexts:[['ctx','id','INF']]}))};
const out=projectReviewedDebt(p,facts,asOf);
assert.equal(out.ebitda,240);assert.equal(out.adjustment,150);assert.equal(out.closing.debt,300);assert.equal(out.roic,100*160/850);
for(const mutate of [x=>x.review.closing.adjustments[0]=0,x=>x.review.opening.parts.pop(),x=>x.review.closing.leases=-1,x=>x.proofs['opening.current'].value++,x=>x.exactStandardFacts[0].value++,x=>x.accn='0000000002-26-000001']){
 const x=structuredClone(p);mutate(x);assert.throws(()=>projectReviewedDebt(x,facts,asOf));
}
assert.throws(()=>projectReviewedDebt(p,facts.filter(x=>x.concept!==P+'debtMaturing'),asOf));
// A separately reported gross schedule never substitutes for actual carrying
// debt. It is acceptable only when its exact original gross scope is reviewed
// and independent noncurrent carrying debt exists.
const gross=row('debtInclusive',320,'closing');const pp=structuredClone(p);
pp.exactStandardFacts.push({period:'closing',tag:gross.tag,value:320,contexts:[['ctx','gross','INF']]});
assert.throws(()=>projectReviewedDebt(pp,[...facts,gross],asOf));
pp.review.closing.grossReference=320;pp.review.grossReferenceScope='Independently reviewed gross principal before carrying adjustments.';
assert.equal(projectReviewedDebt(pp,[...facts,gross],asOf).closing.debt,300);
pp.review.closing.grossReference=319;assert.throws(()=>projectReviewedDebt(pp,[...facts,gross],asOf));

console.log('Reviewed debt note projections: 9 negative mutation tests passed.');
