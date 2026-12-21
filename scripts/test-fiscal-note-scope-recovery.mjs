import assert from 'node:assert/strict';
import {recoverNoteScopeRoic} from '../src/lib/sec/fiscal-note-scope-recovery.mjs';
import {NOTE_SCOPE_PACKETS} from '../src/lib/sec/fiscal-note-scope-packets.mjs';
const p=NOTE_SCOPE_PACKETS[0], keys={OperatingIncomeLoss:'operatingIncome',IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest:'pretax',IncomeTaxExpenseBenefit:'tax',Assets:'assets',StockholdersEquity:'parentEquity',StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest:'totalEquity',CashAndCashEquivalentsAtCarryingValue:'cash',ShortTermBorrowings:'shortBorrowing',LongTermDebtCurrent:'debtMaturing',LongTermDebtNoncurrent:'debtNoncurrent',LongTermDebt:'debtInclusive',FinanceLeaseLiabilityCurrent:'financeLeaseCurrent',FinanceLeaseLiabilityNoncurrent:'financeLeaseNoncurrent'};
const rows=p.facts.filter(f=>keys[f.tag]).map(f=>({ticker:p.ticker,cik:p.cik,concept:'fiscal:quality:'+keys[f.tag],taxonomy:'us-gaap',tag:f.tag,unit:'USD',kind:f.period==='annual'?'duration':'instant',start:f.period==='annual'?p.start:null,end:f.period==='opening'?p.opening:p.end,val:f.value,accn:p.accn,source:'sec:xbrl-companyfacts'}));
const a=rows.find(r=>r.concept==='fiscal:quality:operatingIncome');
const value=recoverNoteScopeRoic(rows,a);
assert.ok(Math.abs(value-5.511729392557887)<1e-12);
for(const key of ['operatingIncome','pretax','tax','assets','parentEquity','totalEquity','cash','shortBorrowing','debtMaturing','debtNoncurrent']){
  for(const date of [p.end,p.opening]){
    const ix=rows.findIndex(r=>r.concept==='fiscal:quality:'+key&&r.end===date);
    if(ix<0)continue;
    assert.equal(recoverNoteScopeRoic(rows.filter((_,i)=>i!==ix),a),null,key+' absent');
    for(const patch of [{val:rows[ix].val+1},{cik:999},{ticker:'OTHER'},{unit:'EUR'},{source:'estimated'},{tag:'OtherTag'}]){
      assert.equal(recoverNoteScopeRoic(rows.map((r,i)=>i===ix?{...r,...patch}:r),a),null,key+' mismatch');
    }
    assert.equal(recoverNoteScopeRoic([...rows,rows[ix]],a),null,key+' duplicate');
  }
}
for(const key of ['debtInclusive','financeLeaseCurrent','financeLeaseNoncurrent']){
  assert.equal(recoverNoteScopeRoic(rows.map(r=>r.concept==='fiscal:quality:'+key?{...r,val:r.val+1}:r),a),null);
}
assert.equal(recoverNoteScopeRoic(rows,{...a,accn:'0001326160-26-000015'}),null);
assert.equal(recoverNoteScopeRoic(rows,{...a,ticker:'OTHER'}),null);
assert.equal(recoverNoteScopeRoic(rows,{...a,end:'2026-12-31'}),null);
const mutated=structuredClone(p);mutated.balance.closing.current[1]++;
assert.equal(recoverNoteScopeRoic(rows,a,[mutated]),null);
const mutated2=structuredClone(p);mutated2.facts.find(f=>f.period==='closing'&&f.tag==='DebtAndCapitalLeaseObligations').value+=55000000;
assert.equal(recoverNoteScopeRoic(rows,a,[mutated2]),null,'double counted lease');
assert.equal(recoverNoteScopeRoic([...rows,{...a,concept:'fiscal:quality:preferredValue',tag:'TemporaryEquityCarryingAmount',end:p.end,val:1}],a),null);
console.log('Note-scope recovery and adversarial tests passed; ROIC '+value);
