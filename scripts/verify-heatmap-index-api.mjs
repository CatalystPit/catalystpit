import assert from 'node:assert/strict';
import {indexMembership,indexCompanyKey} from '../src/lib/index-membership.mjs';
const base=(process.env.PREVIEW_URL||process.argv[2]||'').replace(/\/$/,'');
if(!base){console.error('PREVIEW_URL is required');process.exit(2);}
async function request(id,period){
  const response=await fetch(base+'/api/heatmap/performance?universe='+id+'&timeframe='+period,{signal:AbortSignal.timeout(45000)});
  assert.equal(response.status,200);
  const data=await response.json();
  assert.ok(!data.error,JSON.stringify(data));
  assert.equal(data.universe,id);
  assert.equal(data.timeframe,period);
  assert.ok(data.rows.length>0);
  assert.ok(!data.rows.some(row=>row.ticker==='FNMFO'));
  return data;
}
for(const id of ['sp500','nasdaq100','dow']){
  const expected=indexMembership(id);
  const keys=new Set(expected.tickers.map(indexCompanyKey));
  for(const period of ['1D','1M']){
    const data=await request(id,period);
    const actual=new Set(data.rows.map(row=>indexCompanyKey(row.ticker)));
    assert.ok(data.rows.every(row=>expected.tickers.includes(row.ticker)),id+' contains nonmember');
    assert.equal(actual.size,data.rows.length,id+' has duplicate company tiles');
    assert.equal(data.membership.id,id);
    assert.equal(data.membership.expectedCompanies,keys.size);
    assert.equal(data.membership.representedCompanies,actual.size);
    assert.deepEqual(data.membership.missingCompanies.slice().sort(),[...keys].filter(k=>!actual.has(k)).sort());
    assert.ok(actual.size>=keys.size*0.95,id+' missing over 5% of companies');
    console.log('PASS '+id+' '+period+' '+actual.size+'/'+keys.size+' companies; missing: '+data.membership.missingCompanies.join(', '));
  }
}
const legacy=await request('top100','1D');
assert.equal(legacy.membership,null);
console.log('PASS legacy Top 100 excludes FNMFO');
