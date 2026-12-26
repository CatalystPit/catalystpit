import assert from 'node:assert/strict';
import {evaluateCohort,reviewedCohortRecovery} from '../src/lib/sec/fiscal-cohort-recovery.mjs';
import {OTHER_COHORT_PACKETS} from '../src/lib/sec/fiscal-cohort-other-packets.mjs';
import {QUALITY_INPUTS,deriveFiscalQuality} from '../src/lib/sec/fiscal-quality.mjs';
const P='fiscal:quality:';
function rows(p){
  const out=[];
  for(const period of ['annual','closing','opening'])for(const [k,s] of Object.entries(QUALITY_INPUTS)){
    if((period==='annual')!==(s.kind==='duration'))continue;
    const f=s.tags.map(t=>p.facts.find(f=>f.period===period&&f.tag===t)).find(Boolean);
    if(f)out.push({ticker:p.ticker,cik:p.cik,concept:P+k,taxonomy:'us-gaap',tag:f.tag,unit:s.unit,kind:s.kind,start:period==='annual'?p.start:null,end:period==='opening'?p.opening:p.end,val:f.value,accn:p.accn,source:'sec:xbrl-companyfacts'});
  }
  return out;
}
let errors=[];
for(const p of OTHER_COHORT_PACKETS){
  const r=rows(p),anchor=r.find(x=>x.concept===P+'operatingIncome');
  const a=evaluateCohort(r,anchor,QUALITY_INPUTS);
  if(!a.result){errors.push({ticker:p.ticker,reason:a.reason});continue;}
  console.log(p.ticker,a.result);
  assert.ok(Number.isFinite(a.result.roic));
  assert.equal(a.result.ebitda!=null,!!p.ev);
  assert.equal(reviewedCohortRecovery(r,{...anchor,accn:'0000000000-26-000001'},QUALITY_INPUTS),null);
  assert.equal(reviewedCohortRecovery(r,{...anchor,ticker:'WRONG'},QUALITY_INPUTS),null);
  for(const key of ['operatingIncome','tax','pretax','assets','cash','debtMaturing','debtNoncurrent','financeLeaseCurrent','financeLeaseNoncurrent','shortBorrowing']){
    const f=r.find(x=>x.concept===P+key);
    if(f){
      for(const mutation of [{val:f.val+1},{unit:'EUR'},{cik:999999},{source:'estimate'}])assert.equal(reviewedCohortRecovery(r.map(x=>x===f?{...x,...mutation}:x),anchor,QUALITY_INPUTS),null,p.ticker+' '+key);
      assert.equal(reviewedCohortRecovery([...r,f],anchor,QUALITY_INPUTS),null);
    }
  }
  const nm=structuredClone(p);nm.balance.closing.noteDebt+=1;assert.equal(reviewedCohortRecovery(r,anchor,QUALITY_INPUTS,[nm]),null);
  const lm=structuredClone(p);lm.balance.opening.financeLeaseTotal+=1;assert.equal(reviewedCohortRecovery(r,anchor,QUALITY_INPUTS,[lm]),null);
  const overlap=structuredClone(p);
  overlap.balance.closing.leaseContainers[0]=p.mode==='term-plus-other-leases'?'LongTermDebtCurrent':'AccruedLiabilitiesCurrent';
  assert.equal(reviewedCohortRecovery(r,anchor,QUALITY_INPUTS,[overlap]),null,p.ticker+' lease overlap');
  const missing=structuredClone(p);
  missing.facts=missing.facts.filter(x=>!(x.period==='opening'&&x.tag==='FinanceLeaseLiabilityNoncurrent'));
  assert.equal(reviewedCohortRecovery(r,anchor,QUALITY_INPUTS,[missing]),null,p.ticker+' missing lease cannot be zero');
  if(p.ticker==='GTES'){
    const m=structuredClone(p);m.balance.closing.otherOperatingLeaseNoncurrent++;
    assert.equal(reviewedCohortRecovery(r,anchor,QUALITY_INPUTS,[m]),null,'combined operating lease split');
  }
  if(p.ev){
    const d=structuredClone(p);d.ev.daParts[0].value+=1;assert.equal(reviewedCohortRecovery(r,anchor,QUALITY_INPUTS,[d]),null);
    if(p.ev.daCorroborations){const e=structuredClone(p);e.ev.daCorroborations[0][0]++;assert.equal(reviewedCohortRecovery(r,anchor,QUALITY_INPUTS,[e]),null);}
    assert.equal(reviewedCohortRecovery([...r.filter(x=>x.concept!==P+'preferredValue'),{...anchor,concept:P+'preferredValue',tag:'PreferredStockValue',unit:'USD',kind:'instant',start:null,val:1}],anchor,QUALITY_INPUTS),null);
  }
  if(p.mode==='separate-other-and-redeemable-nci'){
    const x=structuredClone(p);x.balance.closing.redeemableNci=0;assert.equal(reviewedCohortRecovery(r,anchor,QUALITY_INPUTS,[x]),null);
    const y=structuredClone(p);y.pretaxBridge.total++;assert.equal(reviewedCohortRecovery(r,anchor,QUALITY_INPUTS,[y]),null);
  }
  const derived=deriveFiscalQuality(r.map(x=>({...x,period_start:x.start,period_end:x.end})),'2026-12-18');
  assert.ok(Number.isFinite(derived.roic),p.ticker+' integration');
}
assert.deepEqual(errors,[]);console.log('Cohort integrated and adversarial proof tests passed for '+OTHER_COHORT_PACKETS.length+' identities');
