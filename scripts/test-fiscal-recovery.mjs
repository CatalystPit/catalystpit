import assert from 'node:assert/strict';
import {FISCAL_RECOVERY_PACKETS as originalPackets} from '../src/lib/sec/fiscal-recovery-packets.mjs';
import {deriveFiscalQuality,QUALITY_INPUTS} from '../src/lib/sec/fiscal-quality.mjs';
import {reviewedRecovery} from '../src/lib/sec/fiscal-recovery.mjs';
import {NEXT_REVIEWED_PACKETS,STATEMENT_REVIEWED_PACKETS} from '../src/lib/sec/fiscal-recovery-next-packets.mjs';
const packets=[...originalPackets,...NEXT_REVIEWED_PACKETS,...STATEMENT_REVIEWED_PACKETS];
const P='fiscal:quality:',asOf='2026-12-18';
for(const p of packets){
  const rows=[];
  for(const [key,spec] of Object.entries(QUALITY_INPUTS)){
    for(const period of spec.kind==='duration'?['annual']:['closing','opening']){
      if(p.kind==='da'&&period==='opening')continue;
      const raw=spec.tags.map(tag=>p.facts.find(f=>f.period===period&&f.tag===tag)).find(Boolean);
      if(!raw)continue;
      rows.push({cik:p.cik,concept:P+key,taxonomy:'us-gaap',tag:raw.tag,unit:spec.unit,kind:spec.kind,start:period==='annual'?p.start:null,end:period==='opening'?p.opening:p.end,val:raw.value,accn:p.accn,source:'sec:xbrl-companyfacts'});
    }
  }
  const a=rows.find(f=>f.concept===P+'operatingIncome');
  assert(a,p.ticker);
  const ending=p.kind==='da'?{debt:p.closingDebt,evAdjustment:p.closingDebt,preferred:false}:null;
  const r=reviewedRecovery(rows,a,QUALITY_INPUTS,ending,null);
  assert(r,p.ticker+' source fixture rejected');
  if(p.kind==='statement-roic'){assert.equal(r.ebitda,null);assert.equal(r.adjustment,null);}else assert(r.ebitda>0);
  if(p.kind!=='da')assert(Number.isFinite(r.roic));
  for(const changes of [{cik:p.cik+1},{accn:'0000000001-26-000001'},{start:'2020-01-01'},{end:'2020-12-31'},{val:a.val+1}]){
    assert.equal(reviewedRecovery(rows,{...a,...changes},QUALITY_INPUTS,ending,null),null,p.ticker+' mutated anchor');
  }
  for(const alter of [{val:a.val+1},{unit:'EUR'},{source:'other'},{taxonomy:'ifrs-full'},{cik:p.cik+1}]){
    const bad=rows.map(f=>f===a?{...f,...alter}:f);
    assert.equal(reviewedRecovery(bad,a,QUALITY_INPUTS,ending,null),null,p.ticker+' mutated source fact');
  }
  assert.equal(reviewedRecovery([...rows,a],a,QUALITY_INPUTS,ending,null),null);
  assert.equal(reviewedRecovery([...rows,{...a,concept:P+'preferredShares',tag:'PreferredStockSharesOutstanding',kind:'instant',unit:'shares',start:null,val:1}],a,QUALITY_INPUTS,ending,null),null);
  if(p.kind==='da')assert.equal(reviewedRecovery(rows,a,QUALITY_INPUTS,{...ending,debt:ending.debt+1},null),null);
  const stale=deriveFiscalQuality(rows,'2030-01-01');assert.equal(stale.ebitda,null);assert.equal(stale.roic,null);
  console.log('RECOVERY_TEST '+p.ticker+' passed');
}
