import assert from 'node:assert/strict';
import {deriveFiscalQuality,QUALITY_INPUTS} from '../src/lib/sec/fiscal-quality.mjs';
import {FISCAL_DEBT_EVIDENCE as E} from '../src/lib/sec/fiscal-debt-evidence.mjs';
const P='fiscal:quality:', keys=new Set();
for(const e of E){
  const k=[e.cik,e.accn,e.end].join('|');assert(!keys.has(k));keys.add(k);
  assert(e.cik>0&&/^[0-9]{10}-[0-9]{2}-[0-9]{6}$/.test(e.accn)&&e.source.startsWith('https://www.sec.gov/Archives/'));
  assert(e.short.unit==='USD'&&e.maturity.unit==='USD'&&e.short.value>0&&e.maturity.value>0);
  if(e.mode==='distinct')assert.equal(e.current,e.short.value+e.maturity.value);
  else if(e.mode==='overlap')assert.equal(e.current,Math.max(e.short.value,e.maturity.value));
  else {assert.equal(e.mode,'additional');assert(e.extra>0);assert.equal(e.current,e.short.value+e.maturity.value+e.extra);assert(e.noncurrent>0);}
}
function fixture(e,patch={}){
  const end=e.end,start=new Date(Date.parse(end)-364*86400000).toISOString().slice(0,10),opening=new Date(Date.parse(start)-86400000).toISOString().slice(0,10);
  const base={ticker:e.ticker,cik:e.cik,accn:e.accn,taxonomy:'us-gaap',source:'sec:xbrl-companyfacts',unit:'USD'};
  const mk=(key,val,d=end,tag=QUALITY_INPUTS[key].tags[0])=>({...base,concept:P+key,kind:QUALITY_INPUTS[key].kind,tag,val,period_end:d,period_start:QUALITY_INPUTS[key].kind==='duration'?start:null});
  const long=e.noncurrent??(e.current+1e9),liab=e.current+long+5e9,equity=7e9,cash=1e9;
  let f=[mk('operatingIncome',2e9),mk('da',1e9),mk('tax',2e8),mk('pretax',1e9),
    mk('assets',liab+equity),mk('liabilities',liab),mk('parentEquity',equity),mk('cash',cash),mk('debtNoncurrent',long),
    mk('shortBorrowing',e.short.value,end,e.short.tag),mk('debtMaturing',e.maturity.value,end,e.maturity.tag),
    mk('assets',liab+equity,opening),mk('liabilities',liab,opening),mk('parentEquity',equity,opening),mk('cash',cash,opening),
    mk('debtCurrent',e.current,opening),mk('debtNoncurrent',long,opening)];
  const modify=(key,p)=>f.map(x=>x.concept===P+key&&x.period_end===end?{...x,...p}:x);
  for(const [key,p] of Object.entries(patch))f=modify(key,p);
  return {f,long,equity,cash,asOf:end};
}
// Test closing fixtures for every reviewed mode, with no reliance on market price.
for(const e of E.filter(x=>x.period==='closing')){
  const {f,long,cash,equity,asOf}=fixture(e),d=deriveFiscalQuality(f,asOf);
  assert.equal(d.ebitda,e.preferredClaim?null:3e9,e.ticker);
  assert.equal(d.fiscalEvAdjustment,e.preferredClaim?null:e.current+long-cash,e.ticker);
  // opening record may itself have exact evidence for this period; that means
  // our synthetic opening substitutes a subtotal and must fail closed.
  const opening=f.find(x=>x.concept===P+'debtCurrent').period_end;
  if(!E.some(x=>x.cik===e.cik&&x.accn===e.accn&&x.end===opening))
    assert.equal(d.roic,100*2e9*.8/(e.current+long+equity-cash),e.ticker);
  // Any changed fact, tag, issuer, accession or period invalidates the proof.
  for(const p of [{shortBorrowing:{val:e.short.value+1}},{debtMaturing:{val:e.maturity.value+1}},
    {shortBorrowing:{cik:e.cik+1}},{debtMaturing:{accn:'0000000001-26-111111'}},
    {shortBorrowing:{unit:'EUR'}},{shortBorrowing:{period_end:'2020-01-01'}}]){
    assert.equal(deriveFiscalQuality(fixture(e,p).f,asOf).ebitda,null,JSON.stringify([e.ticker,p]));
  }
}
const base=E.find(x=>x.ticker==='AMAT'),fx=fixture(base);
for(const transform of [
 f=>f.map(x=>({...x,cik:123456789})),
 f=>f.map(x=>({...x,accn:'0000000001-26-123456'})),
 f=>f.map(x=>x.concept===P+'shortBorrowing'?{...x,val:base.maturity.value}:x),
])assert.equal(deriveFiscalQuality(transform(fx.f),fx.asOf).ebitda,null,'unreviewed overlapping pair');
console.log('PASS: 51 accession-bound source decisions; corrected overlap, distinct components, additional financing, preferred claim withholding and negative mutation guards.');
