import assert from 'node:assert/strict';
import {deriveFiscalQuality,QUALITY_INPUTS} from '../src/lib/sec/fiscal-quality.mjs';
import {explainQuality} from './issue41-blockers.mjs';
const p='fiscal:quality:',end='2025-12-31',start='2025-01-01',open='2024-12-31',asOf='2026-12-18',accn='0000000001-26-000001';
const fact=(k,val,date=end,tag=QUALITY_INPUTS[k].tags[0])=>({concept:p+k,val,tag,source:'sec:xbrl-companyfacts',taxonomy:'us-gaap',unit:QUALITY_INPUTS[k].unit,kind:QUALITY_INPUTS[k].kind,period_start:QUALITY_INPUTS[k].kind==='duration'?start:null,period_end:date,accn,cik:1});
const annual=[fact('operatingIncome',200),fact('da',40),fact('pretax',180),fact('tax',36)];
const balances=[end,open].flatMap(d=>[fact('assets',1200,d),fact('liabilities',500,d),fact('parentEquity',700,d),fact('cash',150,d),fact('debtCurrent',100,d),fact('debtNoncurrent',200,d)]);
const base=[...annual,...balances];
function expect(rows,ev,roic,reason) {
  const e=explainQuality(rows,asOf),d=deriveFiscalQuality(rows,asOf);
  assert.equal(!e.ev.length,ev,JSON.stringify(e));assert.equal(!e.roic.length,roic,JSON.stringify(e));
  assert.equal(d.ebitda!=null,ev);assert.equal(d.roic!=null,roic);
  if(reason)assert.ok([...e.ev,...e.roic].includes(reason),JSON.stringify(e));
}
const remove=(rows,k,date)=>rows.filter(f=>f.concept!==p+k||date&&f.period_end!==date);
expect(base,true,true);
expect(remove(base,'da'),false,true,'full_da_missing_or_invalid');
expect([...remove(base,'da'),fact('da',40,end,'DepreciationAndAmortization')],false,true,'full_da_missing_or_invalid');
expect(remove(base,'debtCurrent'),false,false,'closing.current_debt_and_short_borrowing_missing_or_invalid');
expect(remove(base,'cash',open),true,false,'opening.cash_missing_or_invalid');
expect(remove(base,'tax'),true,false,'tax_missing_or_negative');
expect(base.map(f=>f.concept===p+'debtCurrent'?{...f,val:0}:f),true,true);
expect([...remove(base,'debtCurrent'),fact('debtMaturing',100),fact('shortBorrowing',0),fact('debtMaturing',100,open),fact('shortBorrowing',0,open)],true,true);
expect([...base,fact('debtMaturing',120)],false,false,'closing.current_debt_component_conflict');
expect([...remove(base,'debtNoncurrent',end),fact('debtNoncurrent',200,end,'LongTermDebtNoncurrent'),fact('financeLeaseNoncurrent',20)],false,false,'closing.noncurrent_finance_lease_scope_unresolved');
expect([...base,fact('preferredValue',15)],false,true,'preferred_claim_present');
expect(base.map(f=>f.concept===p+'liabilities'?{...f,val:4999}:f),false,false,'closing.assets_liabilities_equity_not_reconciled');
// The actual SEC examples motivate these negative fixtures (USD millions):
// TNL 2025 has separate $3,474m and $2,124m debt; PKOH $620.7m and $8.3m;
// MPC gross $33,305m differs from carrying debt $32,876m. These are not
// imported as companyfacts. A synthetic aggregate-only packet cannot pass.
for(const gross of [3474,620.7,33305]){
  const withoutComponents=remove(remove(base,'debtCurrent'),'debtNoncurrent');
  expect([...withoutComponents,fact('debtInclusive',gross)],false,false,'closing.current_debt_and_maturities_missing_or_invalid');
}
// Check each isolated missing fact and malformed/foreign-period variant
// against the actual production derivation, not a self-referential oracle.
let checked=0;
for(let i=0;i<base.length;i++)for(const mutation of [{val:null},{val:-1},{accn:'0000000002-26-000001'},{unit:'EUR'},{source:'other'}]){
  const rows=base.map((f,j)=>j===i?{...f,...mutation}:f),e=explainQuality(rows,asOf),d=deriveFiscalQuality(rows,asOf);
  assert.equal(!e.ev.length,d.ebitda!=null,JSON.stringify({i,mutation,e}));assert.equal(!e.roic.length,d.roic!=null,JSON.stringify({i,mutation,e}));checked++;
}
console.log('PASS: exact production gate parity across '+checked+' mutations and 15 targeted research fixtures; no estimates or source substitutions.');
