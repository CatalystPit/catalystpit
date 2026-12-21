import assert from 'node:assert/strict';
import {QUALITY_INPUTS} from '../src/lib/sec/fiscal-quality.mjs';
import {projectReviewedDA} from './project-issue41-reviewed-da.mjs';
const P='fiscal:quality:',end='2025-12-31',start='2025-01-01',accn='0000000001-26-000001',asOf='2026-12-18';
const facts=Object.entries({operatingIncome:200,assets:1200,liabilities:500,parentEquity:700,cash:150,debtCurrent:100,debtNoncurrent:200}).map(([k,val])=>({concept:P+k,val,tag:QUALITY_INPUTS[k].tags[0],kind:QUALITY_INPUTS[k].kind,unit:'USD',source:'sec:xbrl-companyfacts',taxonomy:'us-gaap',period_start:k==='operatingIncome'?start:null,period_end:end,accn,cik:1}));
const p={ticker:'TEST',cik:1,accn,start,end,review:{total:40,components:[25,15]},proof:{value:40,contexts:[['annual','f1','INF']],check:{status:'exact'}},exactStandardFacts:facts.map(f=>({period:f.kind==='duration'?'annual':'closing',tag:f.tag,value:f.val,contexts:[['ctx','id','INF']]}))};
const out=projectReviewedDA(p,facts,asOf);
assert.equal(out.ebitda,240);assert.equal(out.adjustment,150);
for(const mutate of [x=>x.review.components[0]++,x=>x.proof.value++,x=>x.proof.check.status='incomplete',x=>x.accn='0000000002-26-000001',x=>x.exactStandardFacts[0].value++,x=>x.exactStandardFacts.pop()]){
 const x=structuredClone(p);mutate(x);assert.throws(()=>projectReviewedDA(x,facts,asOf));
}
assert.throws(()=>projectReviewedDA(p,facts.filter(x=>x.concept!==P+'debtCurrent'),asOf));
console.log('Reviewed D&A isolated-gate projection: 7 negative mutations passed.');
