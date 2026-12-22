import assert from 'node:assert/strict';
import {barsUrl,isPublicDailyBarsUrl} from '../src/lib/chart/chart-source.mjs';
import {validatedChartDailyRows,CANDLE_SOURCE} from '../src/lib/market/candles.mjs';
import {readFileSync} from 'node:fs';
import {isTradingDay} from '../src/lib/market/market-session.mjs';
import {cleanWorkspace,cleanTemplates,storeTemplate,workspaceKey,workspaceFromSearch,parseSymbols,workspaceLink,comparisonLink} from '../src/lib/research/chart-workspace.mjs';
import {exactScreenerRows,metricDisplay,comparisonHistory,alignComparison,pearson,annualComparisonSnapshot,loadComparison,loadAnnualSnapshots} from '../src/lib/research/stock-comparison.mjs';
import {setChartScope,__resetChartScope} from '../src/lib/chart/chart-scope.mjs';
import {loadView,saveView,DEFAULT_VIEW,loadIndicators,saveIndicators} from '../src/lib/chart/chart-settings.mjs';
import {loadDrawings,saveDrawings} from '../src/lib/chart/chart-drawing-store.mjs';

let count=0;const test=async(name,fn)=>{await fn();console.log('PASS '+name);count++;};
const sessions=Array.from({length:55},(_,i)=>new Date(Date.UTC(2026,7,3+i)).toISOString().slice(0,10)).filter(isTradingDay);
const source=(symbol,closes,dates=sessions)=>({ticker:symbol,range:'3M',count:dates.length,
  meta:{source:'tiingo',priceContinuity:{usable:true,possibleBreaks:0},rejected:0,providerStale:false},
  candles:dates.map((date,i)=>({ticker:symbol,date,open:closes[i],high:closes[i]+1,low:closes[i]-.1,close:closes[i]}))});
const closes=[100];for(let i=1;i<sessions.length;i++)closes.push(closes.at(-1)*(1+(i%2?0.01:-0.005)));
const a=source('AAPL',closes),b=source('MSFT',closes.map(v=>2*v));
const read=(p)=>comparisonHistory(p.ticker,'3M',p);

await test('layout, symbol, timeframe and share URLs are strictly bounded',()=>{
  assert.equal(cleanWorkspace({layout:13}).layout,1);
  assert.equal(cleanWorkspace({layout:12}).layout,12);
  assert.equal(cleanWorkspace({layout:12}).panels.length,12);
  assert.equal(cleanWorkspace({panels:[{symbol:'x%foo',tf:'not-served'}]}).panels[0].tf,'1D');
  assert.deepEqual(parseSymbols(' aapl , msft AAPL '),['AAPL','MSFT']);
  assert.equal(parseSymbols('AAPL, A%'),null);assert.equal(parseSymbols(Array.from({length:26},(_,i)=>'A'+i)),null);
  assert.equal(parseSymbols(Array.from({length:25},(_,i)=>'A'+i)).length,25);
  assert.equal(workspaceFromSearch('?symbols=AAPL,MSFT&tf=1W,1D').layout,2);
  assert.equal(workspaceFromSearch('?symbols=AAPL,MSFT&tf=1W,1D').panels[0].tf,'1W');
  assert.equal(workspaceFromSearch('?symbols=%2A'),null);
  assert.equal(workspaceLink(['AAPL','MSFT']),'/charts?symbols=AAPL%2CMSFT');
  assert.equal(comparisonLink(['AAPL','MSFT'],'junk'),'/compare?symbols=AAPL%2CMSFT&range=1Y');
});
await test('named layout templates capped, defensive, update existing rather than duplicating',()=>{
  const d=cleanWorkspace({layout:4});let l=[];
  for(let i=0;i<8;i++)l=storeTemplate(l,'Layout '+i,d);
  assert.equal(l.length,8);assert.equal(storeTemplate(l,'New',d),null);
  assert.equal(storeTemplate(l,'layout 0',cleanWorkspace({layout:2}))[0].workspace.layout,2);
  assert.equal(cleanTemplates([{name:'X',workspace:d},{name:'x',workspace:d},{name:'',workspace:d}]).length,1);
});
await test('workspace storage and panel settings separate unresolved, signed-out, and account identities',()=>{
  assert.equal(workspaceKey(false,'A'),null);assert.notEqual(workspaceKey(true,null),workspaceKey(true,'A'));
  assert.notEqual(workspaceKey(true,'A'),workspaceKey(true,'B'));
  const m=new Map();global.window={localStorage:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
  __resetChartScope();setChartScope('first',{resolved:true});
  saveView({...DEFAULT_VIEW,logScale:true},'workspace-1');
  saveView({...DEFAULT_VIEW,chartType:'Line'},'workspace-2');
  saveIndicators([{id:'rsi',key:'rsi-1',params:{length:14},visible:true}], 'workspace-1');
  // A workspace slot cannot overwrite the regular ticker view or any other slot.
  assert.equal(loadView().logScale,false);assert.equal(loadView('workspace-1').logScale,true);
  assert.equal(loadView('workspace-2').chartType,'Line');assert.equal(loadView('workspace-2').logScale,false);
  assert.equal(loadIndicators('workspace-1')[0].id,'rsi');assert.equal(loadIndicators('workspace-2')[0].id,'volume');
  const drawing={id:'line1',type:'horizontal',points:[{time:1,price:100}]};
  // Use the production coercer; legacy suite independently checks actual shape writes.
  saveDrawings('AAPL',[drawing],'workspace-1');
  assert.equal(loadDrawings('AAPL','workspace-1').length,1);
  assert.equal(loadDrawings('AAPL','workspace-2').length,0);
  assert.equal(loadDrawings('AAPL').length,0);
  const c=m.size;saveView({...DEFAULT_VIEW,logScale:true},'invalid');assert.equal(m.size,c);
  setChartScope('second',{resolved:true});assert.equal(loadView('workspace-1').logScale,false);assert.equal(loadView('workspace-2').chartType,DEFAULT_VIEW.chartType);
  setChartScope(null,{resolved:false});saveView({...DEFAULT_VIEW,logScale:true},'workspace-3');assert.equal(m.size,c);
  setChartScope('first',{resolved:true});assert.equal(loadView('workspace-1').logScale,true);
  delete global.window;__resetChartScope();
});
await test('exact ticker results do not alias prefix, duplicate or turn null into zero',()=>{
  const rows=exactScreenerRows(['AAPL','MSFT'],{rows:[{ticker:'AAPLE',pe:300},{ticker:'AAPL',pe:0,roic:null},{ticker:'MSFT',pe:10}]});
  assert.equal(rows.AAPL.pe,0);assert.equal(rows.AAPLE,undefined);assert.equal(metricDisplay('pe',rows.AAPL),'0.00');
  assert.equal(metricDisplay('roic',rows.AAPL),'—');assert.equal(metricDisplay('pe',{pe:''}),'—');
  assert.equal(metricDisplay('shortFloat',{shortFloat:99}),'—');
  assert.equal(exactScreenerRows(['AAPL'],{rows:[{ticker:'AAPL'},{ticker:'AAPL'}]}).AAPL,undefined);
  assert.equal(exactScreenerRows(['AAPL'],{rows:[],error:'unavailable'}),null);
});
await test('strict source identification, date and price continuity guards',()=>{
  assert.equal(read(a).available,true);assert.equal(comparisonHistory('AMZN','3M',a).available,false);
  assert.equal(comparisonHistory('AAPL','1Y',a).available,false);
  // Exercise the actual server serializer, not just a synthetic per-candle ticker.
  const actual=validatedChartDailyRows(a.candles.map(b=>({...b,source:CANDLE_SOURCE.TIINGO})), {ticker:'AAPL',endDate:sessions.at(-1)});
  assert.equal(actual.rejected,0);assert.equal(actual.bars[0].ticker,undefined);
  assert.equal(read({...a,candles:actual.bars}).available,true);
    const copy=()=>structuredClone(a);
  let c=copy();c.meta.source='unknown';assert.equal(read(c).available,false);
  c=copy();c.meta.priceContinuity.possibleBreaks=1;assert.equal(read(c).available,false);
  c=copy();c.meta.rejected=1;assert.equal(read(c).available,false);
  c=copy();c.candles[2].ticker='MSFT';assert.equal(read(c).available,false);
  c=copy();c.candles[2].close=null;assert.equal(read(c).available,false);
  c=copy();c.candles[2].date=c.candles[1].date;assert.equal(read(c).available,false);
  c=copy();c.count++;assert.equal(read(c).available,false);
});
await test('common start/end return measurement with independent expected arithmetic',()=>{
  const c=source('MSFT',closes.slice(4).map(v=>v*2),sessions.slice(4));
  const m=alignComparison([read(a),read(c)]);
  assert.equal(m.from,sessions[4]);assert.equal(m.to,sessions.at(-1));assert.equal(m.series[0].points[0].value,0);
  assert.ok(Math.abs(m.series[0].change-(closes.at(-1)-closes[4])/closes[4]*100)<1e-11);
  assert.ok(Math.abs(m.series[1].change-m.series[0].change)<1e-11);
  assert.ok(Math.abs(m.correlations[0][1]-1)<1e-10);
});
await test('daily correlation uses consecutive trading dates, not synthetic missing-session returns',()=>{
  const missing=10,d=sessions.filter((_,i)=>i!==missing),p=closes.filter((_,i)=>i!==missing);
  const m=alignComparison([read(a),read(source('MSFT',p,d))]);
  assert.equal(m.dates.length,sessions.length-1);
  assert.equal(m.pairs,sessions.length-3);
  assert.ok(Math.abs(m.correlations[0][1]-1)<1e-10);
  const x=Array.from({length:25},(_,i)=>i),y=x.map(n=>-n);
  assert.equal(pearson(x,y),-1);assert.equal(pearson(x,x.map(()=>0)),null);
  assert.equal(pearson(x.slice(0,19),y.slice(0,19)),null);
});
await test('refused symbol remains explicitly excluded; no same-date or missing-data fiction',()=>{
  const unavailable={symbol:'UNKNOWN',available:false,reason:'No source'};
  const m=alignComparison([read(a),read(b),unavailable]);assert.deepEqual(m.included,['AAPL','MSFT']);assert.equal(m.excluded[0].symbol,'UNKNOWN');
  assert.equal(alignComparison([read(a),unavailable]).series.length,0);
  assert.equal(alignComparison([read(a),{symbol:'MSFT',available:true,bars:[{time:'2020-01-02',close:20},{time:'2020-01-03',close:21}]}]).series.length,0);
});
const end='2025-09-27',old='2024-09-28',accn='0000320193-25-000101';
const proof={value:100,end,method:'reported',sources:[{accn,end,unit:'USD',val:100,filed:'2025-10-31'}]};
const statement={ticker:'AAPL',cik:'0000320193',available:true,currency:'USD',meta:{source:'sec-edgar'},
  annual:{income:{columns:[end,old],rows:[{key:'revenue',values:[100,99],evidence:[proof,null]},
    {key:'net',values:[null,20],evidence:[null,null]},{key:'contractRevenue',values:[4,3],evidence:[null,null]}]}}};
await test('annual financials keep exact current period, currency, source accession and no older fallback',()=>{
  const s=annualComparisonSnapshot('AAPL',statement);assert.equal(s.end,end);assert.equal(s.currency,'USD');
  assert.equal(s.cells.revenue.value,100);assert.ok(s.cells.revenue.links[0].url.endsWith(accn+'-index.htm'));
  assert.equal(s.cells.net,undefined);assert.equal(s.cells.contractRevenue,undefined);
  assert.equal(annualComparisonSnapshot('MSFT',statement),null);
  const c=structuredClone(statement);c.annual.income.rows[0].evidence[0].sources[0].unit='EUR';
  assert.equal(annualComparisonSnapshot('AAPL',c).cells.revenue,undefined);
});
const response=(status,data)=>({status,ok:status>=200&&status<300,json:async()=>data});
await test('price request uses one exact multi-stock screen, existing daily route, stops on 429 and never retries',async()=>{
  let calls=[];const f=async(u)=>{calls.push(u);if(u.startsWith('/api/screener?'))return response(200,{rows:[{ticker:'AAPL'}]});if(u.includes('AAPL'))return response(200,a);return response(429,{});};
  const result=await loadComparison(['AAPL','MSFT','NVDA'],'3M',{fetcher:f});
  assert.equal(calls.length,3);assert.ok(calls[0].includes('ticker=AAPL%2CMSFT%2CNVDA%2C'));
  assert.equal(result.histories[0].available,true);assert.equal(result.histories[2].available,false);
});
await test('SEC 503/403/429 and stale source pause stop remaining requests; no retries',async()=>{
  for(const status of [503,403,429]){
    let calls=[];const r=await loadAnnualSnapshots(['AAPL','MSFT','NVDA'],{fetcher:async u=>{calls.push(u);return response(status,{});}});
    assert.equal(calls.length,1);assert.equal(Object.keys(r.errors).length,3);
  }
  let calls=[];const r=await loadAnnualSnapshots(['AAPL','MSFT'],{fetcher:async u=>{calls.push(u);return response(200,{...statement,meta:{source:'sec-edgar',stale:true}});}});
  assert.equal(calls.length,1);assert.equal(r.result.AAPL.stale,true);
});
await test('cancelling an old request stops subsequent ticker loads',async()=>{
  const ctrl=new AbortController();let calls=0;
  await assert.rejects(loadComparison(['AAPL','MSFT'],'3M',{signal:ctrl.signal,fetcher:async()=>{calls++;ctrl.abort();return response(200,{rows:[]});}}),/cancelled/);assert.equal(calls,1);
});
await test('new host uses existing chart/polling and no intraday payload cache across accounts',()=>{
  const chart=readFileSync('src/components/chart/CPChart.jsx','utf8');
  assert.equal(isPublicDailyBarsUrl(barsUrl('AAPL','1D')),true);assert.equal(isPublicDailyBarsUrl(barsUrl('AAPL','5m')),false);
  assert.equal(isPublicDailyBarsUrl(null),false);assert.equal(isPublicDailyBarsUrl('/api/chart-daily-other?ticker=AAPL'),false);
  assert.match(chart,/publicDaily\s*&&\s*!fresh/);assert.match(chart,/if \(publicDaily && r.ok/);
  assert.match(chart,/if \(!refreshEnabled\) return undefined/);
  assert.match(chart,/!incremental && !isIntraday\(tf\) \? getBars/);
  assert.match(chart,/if \(m.kind === 'daily'\) putBars/);
  const host=readFileSync('src/app/charts/ChartsWorkspace.jsx','utf8');
  assert.match(host,/refreshEnabled=\{focused\}/);assert.match(host,/key=\{key\?\?'unresolved'\} storageKey=\{key\}/);
  assert.match(host,/if\(!ready\|\|!storageKey\)return/);assert.match(host,/if\(storageKey\) local=JSON.parse/);
  assert.match(chart,/if \(!requestScope && isIntraday\(tf\)\)/);
  assert.match(host,/preferenceSlot=\{'workspace-'\+\(index\+1\)\}/);
  const compare=readFileSync('src/app/compare/StockComparison.jsx','utf8');
  assert.doesNotMatch(compare,/setInterval|\/api\/quotes|\/api\/chart-intraday/);
});
console.log(count+' comparison/workspace test groups passed');

