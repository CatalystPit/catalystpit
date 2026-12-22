// One-time, read-only candidate source verification. No production or Tiingo requests.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {buildStatementHistory} from '../src/lib/sec/statement-history.mjs';
const ua={'User-Agent':'CatalystPit contact@catalystpit.com'};
let requests=0,blocked=false;
async function get(url){
 if(blocked)throw Error('SEC requests paused');
 if(requests)await new Promise(r=>setTimeout(r,1200));requests++;
 const r=await fetch(url,{headers:ua,signal:AbortSignal.timeout(20000)});
 if(r.status===403||r.status===429){blocked=true;throw Error('SEC '+r.status+'; stopping all requests');}
 if(!r.ok)throw Error('SEC '+r.status);
 return r.json();
}
const symbols=['AAPL','MSFT','JPM','BRK-B','SAP','NEE'];
const results=[];
function sourceMatch(raw,source){
 const [taxonomy,tag]=source.tag.split(':');
 return (raw.facts?.[taxonomy]?.[tag]?.units?.[source.unit]||[]).some(f=>f.val===source.val&&(f.start||null)===source.start&&f.end===source.end&&f.accn===source.accn&&f.filed===source.filed&&f.form===source.form);
}
function at(periods,section,key,end){
 const sec=periods[section],idx=sec?.columns.indexOf(end);
 return sec?.rows.find(r=>r.key===key)?.evidence[idx]??null;
}
try{
 const map=await get('https://www.sec.gov/files/company_tickers.json');
 const identities=new Map(Object.values(map).map(x=>[x.ticker,String(x.cik_str).padStart(10,'0')]));
 for(const symbol of symbols){
  if(blocked)break;
  const cik=identities.get(symbol);
  if(!cik){results.push({symbol,status:'not_mapped'});continue;}
  try {
   const raw=await get('https://data.sec.gov/api/xbrl/companyfacts/CIK'+cik+'.json');
   assert.equal(Number(raw.cik),Number(cik),'CIK mismatch');
   const history=buildStatementHistory(raw);let cells=0,proofs=0,computed=0;
   const coverage={};
   for(const mode of ['annual','quarterly']){
    const periods=history[mode];coverage[mode]={};
    for(const [group,section] of Object.entries(periods)){
     if(!section)continue;
     coverage[mode][group]={columns:section.columns,rows:section.rows.length,cells:section.rows.reduce((a,r)=>a+r.values.filter(v=>v!==null).length,0)};
     for(const row of section.rows)for(let i=0;i<row.values.length;i++){
      const v=row.values[i],e=row.evidence[i],end=section.columns[i];
      if(v===null){assert.equal(e,null);continue;}
      assert.ok(Number.isFinite(v));assert.equal(e.value,v);assert.equal(e.end,end);cells++;
      assert.ok(e.sources.length);
      for(const source of e.sources){assert.ok(sourceMatch(raw,source),'source not present in raw payload '+source.tag);proofs++;}
      if(e.method==='reported'){assert.equal(e.sources.length,1);assert.equal(v,e.sources[0].val);assert.equal(e.start,e.sources[0].start);}
      else if(e.method==='cumulative_difference'){
       const [a,b]=e.sources;assert.equal(e.sources.length,2);
       assert.equal(a.start,b.start);assert.equal(a.tag,b.tag);assert.equal(a.unit,b.unit);assert.equal(v,a.val-b.val);
       assert.equal(Date.parse(e.start)-Date.parse(b.end),86400000);
       const days=(Date.parse(e.end)-Date.parse(e.start))/86400000;assert.ok(days>=80&&days<=100);computed++;
      } else {
       let a,b,expected;
       if(e.method==='subtract_ppe'){a=at(periods,'cashflow','cfo',end);b=at(periods,'cashflow','capex',end);expected=a.value-b.value;}
       else if(e.method==='margin_percent'||e.method==='contract_revenue_ratio_percent'){const key={grossMargin:'gross',operatingMargin:'operating',netMargin:'net',grossContractRatio:'gross',operatingContractRatio:'operating',netContractRatio:'net'}[row.key];a=at(periods,'income',key,end);b=at(periods,'income',e.method==='margin_percent'?'revenue':'contractRevenue',end);expected=a.value/b.value*100;}
       else throw Error('unexpected calculation '+e.method);
       assert.equal(a.start,b.start);assert.equal(e.start,a.start);assert.equal(v,expected);assert.deepEqual(e.sources,[...a.sources,...b.sources]);computed++;
      }
     }
    }
   }
   results.push({symbol,cik,status:'verified',available:history.available,currency:history.currency,taxonomy:history.taxonomy,cells,proofs,computed,coverage});
   console.log(symbol+' '+cells+' displayed cells, '+proofs+' exact raw source facts, '+computed+' calculations, '+history.currency);
  }catch(e){results.push({symbol,status:'failed',reason:String(e.message)});console.error(symbol+': '+e.message);if(blocked)break;}
 }
}catch(e){results.push({status:'failed',reason:String(e.message)});console.error(e.message);}
await fs.writeFile('ticker-history-live-proof.json',JSON.stringify({requests,blocked,requested:symbols,results},null,2));
if(blocked||results.some(x=>x.status==='failed')||results.filter(x=>x.status==='verified').length!==symbols.length)process.exitCode=1;
