// Deterministic, zero vendor/database requests. Run in the fast gate on every PR.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRESETS } from '../src/lib/screener-presets.mjs';
import { evidenceCriteria, rowEvidence } from '../src/lib/screener-evidence.mjs';

const criteria = evidenceCriteria(PRESETS['Multiple Catalysts']);
assert.deepEqual(criteria.map(c => c.key), ['assetType','insiderBuy90d','fundNetQoq','hasMaterial8k']);
const ticker = {ticker:'ABC', assetType:'Stock', insiderBuy90d:true, fundNetQoq:1, hasMaterial8k:true};
const byKey = (row, cs = criteria) => Object.fromEntries(rowEvidence(row,cs).map(e => [e.key,e]));
let evidence = byKey(ticker);
assert.ok(Object.values(evidence).every(e => e.status === 'match'));
assert.equal(evidence.fundNetQoq.actual, '1');
assert.equal(evidence.fundNetQoq.required, '≥ 1');
assert.equal(evidence.insiderBuy90d.href, '/ticker/ABC/insiders');
assert.equal(evidence.hasMaterial8k.href, '/scan');
assert.equal(evidence.fundNetQoq.href, '/institutions');

// A null or malformed field is neither zero nor a qualifying value.
for (const value of [null, undefined, '', '1', NaN, Infinity]) {
  evidence = byKey({...ticker,fundNetQoq:value});
  assert.equal(evidence.fundNetQoq.status, 'unknown');
  assert.equal(evidence.fundNetQoq.actual, 'Unavailable');
}
for (const value of [0,-1]) {
  evidence = byKey({...ticker,fundNetQoq:value});
  assert.equal(evidence.fundNetQoq.status, 'mismatch');
  assert.equal(evidence.fundNetQoq.actual, String(value));
}
assert.equal(byKey({...ticker,insiderBuy90d:null}).insiderBuy90d.status, 'unknown');
assert.equal(byKey({...ticker,insiderBuy90d:false}).insiderBuy90d.status, 'mismatch');
assert.equal(byKey({...ticker,insiderBuy90d:'true'}).insiderBuy90d.status, 'unknown');
assert.equal(byKey({...ticker,assetType:'ETF'}).assetType.status, 'mismatch');

// Uses the real preset, and a reader's edited cutoff, not the preset's old cutoff.
const accumulation = evidenceCriteria(PRESETS['Insider Accumulation']);
assert.equal(byKey({...ticker,insiderBuyers90d:2}, accumulation).insiderBuyers90d.status,'match');
assert.equal(byKey({...ticker,insiderBuyers90d:1}, accumulation).insiderBuyers90d.status,'mismatch');
const changed = evidenceCriteria({...PRESETS['Insider Accumulation'], insiderBuyers90d:{min:'3',max:'5'}});
for (const n of [3,5]) assert.equal(byKey({...ticker,insiderBuyers90d:n},changed).insiderBuyers90d.status,'match');
for (const n of [2,6]) assert.equal(byKey({...ticker,insiderBuyers90d:n},changed).insiderBuyers90d.status,'mismatch');
assert.equal(byKey({...ticker,insiderBuyers90d:3},changed).insiderBuyers90d.required,'≥ 3 and ≤ 5');

// A dropped or unsupported predicate is never claimed to be explained.
assert.equal(evidenceCriteria(PRESETS['Multiple Catalysts'],['fundNetQoq']).some(c=>c.key==='fundNetQoq'),false);
assert.deepEqual(evidenceCriteria({near52wHigh:{pct:5},unknown:{eq:true},relVol:{min:'bad'},rsi14:{max:' '}}),[]);
assert.deepEqual(evidenceCriteria({insiderBuy90d:{eq:'true'},rsi14:{min:'',max:null}}),[]);
assert.deepEqual(evidenceCriteria({constructor:{eq:'anything'}}),[]);
assert.equal(byKey({ticker:'A/B',insiderBuy90d:true},evidenceCriteria({insiderBuy90d:{eq:true}})).insiderBuy90d.href,'/ticker/A%2FB/insiders');

// Close-to-cutoff values remain exact; there are no rounded-but-contradictory labels.
const tech = evidenceCriteria({rsi14:{max:30},relVol:{min:2},price:{min:1},avgVol:{min:0}});
evidence = byKey({ticker:'X',rsi14:30.0001,relVol:1.9999,price:1,avgVol:0},tech);
assert.equal(evidence.rsi14.status,'mismatch');
assert.equal(evidence.rsi14.actual,'30.0001');
assert.equal(evidence.relVol.status,'mismatch');
assert.equal(evidence.relVol.actual,'1.9999×');
assert.equal(evidence.price.status,'match');
assert.equal(evidence.avgVol.status,'match');
assert.equal(evidence.avgVol.required,'≥ 0');

// The page must not tell a public research visitor they need to pay or create an account.
const client = readFileSync(new URL('../src/app/screener/ScreenerClient.jsx', import.meta.url),'utf8');
assert.match(client,/Screen insider, congressional and institutional disclosures using the Presets above, without an account/);
assert.doesNotMatch(client,/Screens that need an account|flow is part of CatalystPit Pro|Pro ranks by this/);

console.log('Screener evidence fixtures passed: real presets, cutoffs, missing and mismatched values, excluded predicates, source links and precision.');
