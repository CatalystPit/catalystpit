import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewedPacket} from './project-issue41-pkoh.mjs';
const p=JSON.parse(readFileSync(new URL('./research/issue41-pkoh-proof.json',import.meta.url),'utf8'));
const r=reviewedPacket(p);
assert.equal(r.closing.debt,629000000);assert.equal(r.opening.debt,626700000);
assert.equal(r.closing.capital,967000000);assert.equal(r.opening.capital,910700000);
assert.equal(r.ebitda,99300000);assert.equal(r.closing.adjustment,586100000);
assert.ok(Math.abs(r.roic-6.231027320658252)<1e-10);
for(const mutate of [x=>x.manualFilingReview.closing.grossDebt+=1,x=>x.manualFilingReview.closing.financeLeaseCurrentIncluded=9000000,x=>x.manualFilingReview.annual.intangibleAmortization+=1,x=>x.manualFilingReview.annual.preferredSharesIssuedAndOutstanding=1,x=>x.exactChecks.find(c=>c.period==='opening').status='conflict',x=>x.exactContextFacts.pop(),x=>x.accn='0000076282-26-000008']){
  const q=structuredClone(p);mutate(q);assert.throws(()=>reviewedPacket(q));
}
console.log('PASS: actual PKOH balance-sheet facts independently reconcile to debt note, lease note, cash-flow D&A and expense note; seven negative mutations rejected. No publication authority.');
