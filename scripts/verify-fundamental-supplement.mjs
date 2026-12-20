import assert from 'node:assert/strict';
import { annualFrameCandidates, fetchFrame } from '../src/lib/sec/xbrl-frames.mjs';
import { selectCompanyFacts, mergeSupplementalFacts, COMPANYFACTS_SOURCE, COMPANYFACTS_Q4_SOURCE, supplementalQueue } from '../src/lib/sec/xbrl-companyfacts.mjs';
import { computeTtm, deriveFundamentals } from '../src/lib/sec/xbrl-facts.mjs';
const now=new Date('2026-12-20T12:00:00Z');
assert.ok(annualFrameCandidates(now).includes('CY2026'));
assert.ok(annualFrameCandidates(now).includes('CY2025'));
assert.ok(annualFrameCandidates(new Date('2027-01-01')).includes('CY2025'));
const mapping=new Map([[1,['EXAMPLE','EXAMPLE.B']],[2,['OTHER']]]);
const row=(start,end,val,filed='2026-08-10',form='10-Q')=>({start,end,val,filed,form,accn:'0000000001-26-000001'});
const docs={cik:1,facts:{'us-gaap':{
  Revenues:{units:{USD:[
    row('2025-07-01','2025-09-30',10),
    row('2025-10-01','2025-12-31',20),
    row('2026-01-01','2026-03-31',30),
    row('2025-07-01','2026-06-30',100,'2026-08-10','10-K'),
    row('2026-01-01','2026-06-30',9999),
    row('2026-07-01','2026-09-30',50,'2026-11-01'),
    row('2026-10-01','2026-12-31',10000,'2027-01-10'),
    row('2026-07-01','2026-09-30',null,'2026-11-02'),
  ],EUR:[row('2026-07-01','2026-09-30',9000,'2026-11-01')]}},
  EarningsPerShareDiluted:{units:{'USD/shares':[row('2026-07-01','2026-09-30',0,'2026-11-01')]}},
  Assets:{units:{USD:[row(undefined,'2026-09-30',1000,'2026-11-01'),row(undefined,'2026-09-30',2000,'2026-11-01')]}},
},dei:{EntityCommonStockSharesOutstanding:{units:{shares:[row(undefined,'2026-09-30',1000,'2026-11-01')]}}}}};
const facts=selectCompanyFacts(docs,mapping,now);
assert.equal(facts.filter(f=>f.concept==='sharesOutstanding').length,0);
assert.equal(facts.filter(f=>f.concept==='assets').length,0);
assert.equal(facts.filter(f=>f.concept==='epsDiluted').length,0);
assert.equal(selectCompanyFacts(docs,new Map([[1,['EXAMPLE']]]),now).find(f=>f.concept==='epsDiluted').val,0);
assert.ok(facts.every(f=>f.val!==9999 && f.val!==9000 && f.val!==10000));
assert.equal(facts.filter(f=>f.concept==='annual:revenue').length,2);
assert.equal(facts.filter(f=>f.concept==='revenue').length,8);
const merged=mergeSupplementalFacts([],facts,mapping);
const q4=merged.find(f=>f.ticker==='EXAMPLE' && f.concept==='revenue' && f.periodEnd==='2026-06-30');
assert.equal(q4.val,40);
assert.equal(q4.source,COMPANYFACTS_Q4_SOURCE);
const q=merged.filter(f=>f.ticker==='EXAMPLE' && f.concept==='revenue').map(f=>({start:f.periodStart,end:f.periodEnd,val:f.val}));
assert.equal(computeTtm(q).value,140);
const direct={...q4,source:'sec:xbrl-frames',val:41};
assert.equal(mergeSupplementalFacts([direct],facts,mapping).find(f=>f.ticker==='EXAMPLE'&&f.concept==='revenue'&&f.periodEnd===q4.periodEnd).val,41);
const corrected=mergeSupplementalFacts([{...direct,periodEnd:'2026-03-31',periodStart:'2026-01-01',val:35}],facts,mapping);
assert.equal(corrected.find(f=>f.ticker==='EXAMPLE'&&f.concept==='revenue'&&f.periodEnd===q4.periodEnd).val,35);
assert.equal(mergeSupplementalFacts([],facts,new Map()).length,0);
assert.ok(facts.every(f=>f.source===COMPANYFACTS_SOURCE));
const invalid=await fetchFrame({taxonomy:'us-gaap',tag:'Revenues',unit:'USD',frame:'CY2026',fetchImpl:async()=>({ok:true,status:200,json:async()=>({})})});
assert.equal(invalid.ok,false);
assert.equal(invalid.reason,'invalid-frame-payload');
console.log('PASS: annual coverage, fiscal Q4, class/units/filings/date guards, zero vs missing, conflict refusal, rederivation and frame failure');

const dbShape=f=>({...f,period_start:f.periodStart,period_end:f.periodEnd});
const annualOnly=facts.filter(f=>f.ticker==='EXAMPLE'&&f.concept==='annual:revenue').map(dbShape);
assert.equal(deriveFundamentals(annualOnly,{asOf:'2026-12-20'}).revenueTtm,100);
assert.equal(deriveFundamentals([...annualOnly,...facts.filter(f=>f.ticker==='EXAMPLE'&&f.concept==='revenue'&&f.periodEnd==='2026-09-30').map(dbShape)],{asOf:'2026-12-20'}).revenueTtm,null);
assert.equal(deriveFundamentals(annualOnly,{asOf:'2028-12-20'}).revenueTtm,null);
console.log('PASS: full-year filing is TTM when current; newer incomplete quarter and stale year refused');

assert.equal(selectCompanyFacts(docs,new Map([[1,['ADR']]]),now,new Set()).filter(f=>f.concept==='epsDiluted').length,0);
assert.deepEqual(supplementalQueue([],new Map([[1,['EXAMPLE']],[2,['ADR']]]),new Map([['EXAMPLE',100]]),now),[1]);
console.log('PASS: no ADR per-share supplementation; bounded stock-only refresh queue');

// The real archive contained a member without a CIK. Run the streaming-reader fixture too.
const {spawnSync}=await import('node:child_process');
const {fileURLToPath}=await import('node:url');
const py=spawnSync(process.platform==='win32'?'python':'python3',[fileURLToPath(new URL('./read-companyfacts-archive.py',import.meta.url)),'--self-test'],{encoding:'utf8'});
assert.equal(py.status,0,py.error?.message||py.stderr);
console.log(py.stdout.trim());
