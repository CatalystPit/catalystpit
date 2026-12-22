import assert from 'node:assert/strict';
import {fundIdentity,nportReport,nportCandidates,tickerInput} from '../src/lib/research/nport.mjs';
import {orderRows,factorGroup,researchMapRows,privateMapRows,researchTypeFilter,RESEARCH_ETF_TYPE} from '../src/lib/research/market-research.mjs';
import {detectCandle,detectPattern} from '../src/lib/chart/chart-patterns.mjs';
import {similarReturnScore,checkedHistory,chartDescription} from '../src/lib/research/chart-discovery.mjs';
import {isTradingDay} from '../src/lib/market/market-session.mjs';
import {loadComparison} from '../src/lib/research/stock-comparison.mjs';
let count=0;const test=async(name,fn)=>{await fn();console.log('PASS '+name);count++};
const map={fields:['cik','seriesId','classId','symbol'],data:[[123,'S000000001','C000000001','AAA'],[123,'S000000002','C000000002','BBB']]};
const identity=fundIdentity(map,'AAA'),acc='0000000123-26-000001';
const xml=`<?xml version="1.0"?><edgarSubmission><headerData><submissionType>NPORT-P</submissionType><isConfidential>false</isConfidential><filerInfo><seriesClassInfo><seriesId>S000000001</seriesId></seriesClassInfo></filerInfo></headerData><formData><genInfo><regCik>0000000123</regCik><seriesName>Verified ETF</seriesName><seriesId>S000000001</seriesId><repPdDate>2026-09-30</repPdDate></genInfo><fundInfo><netAssets>1000</netAssets><totAssets>1100</totAssets><totLiabs>100</totLiabs></fundInfo><invstOrSecs><invstOrSec><name>A &amp; B</name><title>Common Stock</title><assetCat>EC</assetCat><valUSD>600</valUSD><pctVal>60</pctVal></invstOrSec><invstOrSec><name>Derivative</name><assetCat>DE</assetCat><pctVal>-15</pctVal></invstOrSec><invstOrSec><name>Unknown</name><assetCat>EC</assetCat></invstOrSec></invstOrSecs></formData></edgarSubmission>`;
await test('fund ticker lookup is exact and identity conflicts are refused',()=>{
 assert.equal(identity.cik,'123');assert.equal(identity.seriesId,'S000000001');assert.equal(fundIdentity(map,'AA'),null);assert.equal(tickerInput('x/../y'),null);
 assert.equal(fundIdentity({...map,data:[...map.data,[123,'S000000002','C000000002','AAA']]},'AAA'),null);
});
await test('N-PORT exact series, filing source and signed filed values preserved',()=>{
 const r=nportReport(xml,identity,acc,'2026-11-20');assert.equal(r.netAssets,1000);assert.equal(r.holdingsCount,3);assert.equal(r.weightedCount,2);assert.equal(r.holdings[0].name,'A & B');assert.equal(r.holdings[1].weightPct,-15);assert.equal(r.holdings[2].weightPct,null);assert.equal(r.allocations.find(a=>a.category==='EC').weightPct,60);assert.ok(r.url.endsWith(acc+'-index.htm'));
 assert.equal(nportReport(xml,fundIdentity(map,'BBB'),acc),null);
 assert.equal(nportReport(xml.replace('<isConfidential>false','<isConfidential>true'),identity,acc),null);
 assert.equal(nportReport(xml.replace('0000000123</regCik>','0000000124</regCik>'),identity,acc),null);
 assert.equal(nportReport('<!DOCTYPE xml>'+xml,identity,acc),null);
 assert.equal(nportReport(xml,identity,acc,'2026-08-01'),null);
});
await test('only recent public XML N-PORT filings become candidates',()=>{
 const candidates=nportCandidates({filings:{recent:{form:['NPORT-NP','NPORT-P','NPORT-P/A','NPORT-P'],accessionNumber:[acc,acc,'0000000123-26-000002','0000000123-26-000003'],filingDate:['2026-12-01','2026-11-01','2026-12-02','2026-12-10'],primaryDocument:['primary_doc.xml','xslFormNPORT-P_X01/primary_doc.xml','primary_doc.xml','malicious.html']}}});
 assert.deepEqual(candidates.map(c=>c.accession),['0000000123-26-000002',acc]);assert.equal(candidates[1].doc,'primary_doc.xml');
});
await test('research directory and short-interest filters use exact persisted exchange classes',()=>{
 assert.equal(RESEARCH_ETF_TYPE,'ETF');assert.deepEqual(researchTypeFilter('etf'),['ETF']);assert.deepEqual(researchTypeFilter('stock'),['Stock','ADRC']);assert.deepEqual(researchTypeFilter('all'),[]);
});
await test('short-interest sort does not turn unavailable into zero, in either direction',()=>{
 const rows=[{ticker:'MISSING',shortShares:null},{ticker:'ZERO',shortShares:0},{ticker:'HIGH',shortShares:100}];
 assert.deepEqual(orderRows(rows,'shortShares').map(r=>r.ticker),['HIGH','ZERO','MISSING']);
 assert.deepEqual(orderRows(rows,'shortShares','asc').map(r=>r.ticker),['ZERO','HIGH','MISSING']);
});
await test('factor cohort inputs and private map areas preserve unknown values',()=>{
 assert.equal(factorGroup({marketCap:null},'size'),'Unknown');assert.equal(factorGroup({pe:-2},'value'),'Unavailable / nonpositive P/E');assert.equal(factorGroup({perf1m:10},'momentum'),'1M gain ≥ 10%');
 const r={ticker:'AAA',marketCap:100,marketValue:400,changePct:-3,sector:'Tech'};
 assert.equal(researchMapRows([r])[0].marketCap,null);assert.equal(privateMapRows([r],'portfolio')[0].marketCap,400);assert.equal(privateMapRows([r],'watchlist')[0].marketCap,null);assert.equal(privateMapRows([{ticker:'BBB',marketValue:null}],'portfolio').length,0);assert.equal(privateMapRows([{ticker:'BBB',changePct:null}],'watchlist')[0].pct,null);
});
const dates=Array.from({length:75},(_,i)=>new Date(Date.UTC(2026,7,i+1)).toISOString().slice(0,10)).filter(isTradingDay);
let close=100;const bars=dates.map((date,i)=>{close*=1+(i%2?.012:-.004);return {date,open:close,high:close+1,low:close-1,close,volume:10000,source:'tiingo_split_adj',ticker:'AAA'}});
await test('shared pattern authority and aligned same-session return similarity',()=>{
 const end=dates.at(-1),valid=checkedHistory(bars,'AAA',end);assert.ok(valid);assert.equal(detectCandle(bars.at(-1),bars.at(-2)),'Doji');assert.equal(chartDescription(valid,end).candle,'Doji');assert.equal(chartDescription(valid,'2026-12-22'),null);
 const copy=valid.map(b=>({...b,close:b.close*2}));assert.ok(Math.abs(similarReturnScore(valid,copy)-1)<1e-9);assert.equal(similarReturnScore(valid.slice(0,10),copy),null);
 assert.equal(checkedHistory(bars.map((b,i)=>i===5?{...b,source:'polygon'}:b),'AAA',end),null);
 assert.equal(chartDescription(valid.filter((_,i)=>i!==10),end),null);
 assert.equal(detectPattern(valid),chartDescription(valid,end).pattern);
});
await test('expanded comparison loads one bounded archive batch rather than 25 vendor requests',async()=>{
 const names=Array.from({length:25},(_,i)=>'A'+i),calls=[];
 const r=await loadComparison(names,'1Y',{fetcher:async url=>{calls.push(url);return {ok:true,status:200,json:async()=>url.startsWith('/api/screener?')?{rows:names.map(ticker=>({ticker}))}:{range:'1Y',histories:names.map(symbol=>({symbol,available:false,bars:[]}))}}}});
 assert.equal(calls.length,2);assert.ok(calls[1].startsWith('/api/charts/compare?'));assert.equal(r.histories.length,25);
});
console.log(count+' market research expansion fixture groups passed');
