import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewedDebtNote} from './project-issue41-mpc.mjs';
const p=JSON.parse(readFileSync(new URL('./research/issue41-mpc-proof.json',import.meta.url),'utf8'));
const r=reviewedDebtNote(p);
assert.equal(r.closing.debt,32876000000);assert.equal(r.opening.debt,27481000000);
assert.equal(r.ebitda,11542000000);assert.equal(r.closing.adjustment,35976000000);assert.equal(r.roic,null);
const mutations=[x=>x.review.closing.discount=0,x=>x.review.opening.issueCosts=0,x=>x.review.closing.financeLeaseTotal=0,x=>x.review.closing.borrowings.pop(),x=>x.review.annual.segmentDa[3]=0,x=>x.review.opening.redeemableNci=0,x=>x.review.closing.commercialPaper=100,x=>x.review.annual.preferredShares=100,x=>x.accn='0001510295-25-000009'];
for(const m of mutations){const z=structuredClone(p);m(z);assert.throws(()=>reviewedDebtNote(z))}
console.log('MPC independently reconciled note, 9 negative mutations passed; opening policy exclusion preserved');
