// Deterministic: independent SEC filing values transcribed into CompanyFacts-shaped fixtures,
// plus adversarial identity, period, currency, restatement, cache and technical tests.
import assert from 'node:assert/strict';
import { buildStatementHistory } from '../src/lib/sec/statement-history.mjs';
import { secFilingIndex } from '../src/lib/sec/statement-links.mjs';
import { buildDailyResearch } from '../src/lib/chart/daily-research.mjs';
import { selectStatementTrend } from '../src/lib/sec/statement-trends.mjs';
let count=0;
function check(name,actual,expected) {assert.deepEqual(actual,expected,name); count++; console.log('PASS '+name);}
function near(name,actual,expected,tolerance=1e-8) {assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance,name+': '+actual+' != '+expected);count++;console.log('PASS '+name);}
const mk=(start,end,val,opts={})=>({...(start?{start}:{}),end,val,form:'10-K',filed:end.slice(0,4)+'-12-31',accn:'0000320193-24-000123',fp:'FY',...opts});
const tag=(rows,unit='USD')=>({units:{[unit]:rows}});
const wrap=(g,taxonomy='us-gaap')=>({cik:320193,entityName:'Fixture',facts:{[taxonomy]:g}});
const get=(h,mode,section,key,end)=>{const t=h[mode]?.[section],i=t?.columns.indexOf(end);return t?.rows.find(r=>r.key===key)?.values[i]??null};
const evidence=(h,mode,section,key,end)=>{const t=h[mode]?.[section],i=t?.columns.indexOf(end);return t?.rows.find(r=>r.key===key)?.evidence[i]??null};
const FY='2024-09-28',Q3='2024-06-29',Q2='2024-03-30',start='2023-10-01';
const a=(end,val,periodStart=start)=>mk(periodStart,end,val*1e6,{filed:'2024-11-01',accn:'0000320193-24-000123',form:'10-K'});
const q=(end,val,quarter)=>mk(start,end,val*1e6,{filed:quarter===3?'2024-08-02':'2024-05-03',accn:quarter===3?'0000320193-24-000081':'0000320193-24-000069',form:'10-Q',fp:'Q'+quarter});
// Source: Apple FY2024 10-K, consolidated statements pages 29,31,33:
// https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm
// Six- and nine-month cash flow statements from the 10-Q filings:
// https://www.sec.gov/Archives/edgar/data/320193/000032019324000069/aapl-20240330.htm
// https://www.sec.gov/Archives/edgar/data/320193/000032019324000081/aapl-20240629.htm
// This is a selected, manually transcribed statement fixture, NOT a complete raw CompanyFacts dump.
const apple={
  RevenueFromContractWithCustomerExcludingAssessedTax:tag([a(FY,391035),a('2023-09-30',383285,'2022-09-25')]),
  GrossProfit:tag([a(FY,180683)]),OperatingIncomeLoss:tag([a(FY,123216)]),NetIncomeLoss:tag([a(FY,93736)]),
  Assets:tag([mk(null,FY,364980e6,{filed:'2024-11-01'})]),
  NetCashProvidedByUsedInOperatingActivities:tag([a(FY,118254),q(Q3,91443,3),q(Q2,62585,2)]),
  PaymentsToAcquirePropertyPlantAndEquipment:tag([a(FY,9447),q(Q3,6539,3),q(Q2,4388,2)]),
};
const ah=buildStatementHistory(wrap(apple));
check('Apple 2024 reported revenue',get(ah,'annual','income','contractRevenue',FY),391035e6);
check('Apple 2024 reported net income',get(ah,'annual','income','net',FY),93736e6);
check('Apple 2024 total assets',get(ah,'annual','balance','assets',FY),364980e6);
check('Apple 2024 free cash flow = 118254 − 9447 million',get(ah,'annual','cashflow','fcf',FY),108807e6);
check('Apple Q4 operating cash flow = 118254 − 91443 million',get(ah,'quarterly','cashflow','cfo',FY),26811e6);
check('Apple Q3 operating cash flow = 91443 − 62585 million',get(ah,'quarterly','cashflow','cfo',Q3),28858e6);
check('Apple Q4 free cash flow = 26811 − 2908 million',get(ah,'quarterly','cashflow','fcf',FY),23903e6);
check('Q4 cash flow proof has both exact accessions',evidence(ah,'quarterly','cashflow','cfo',FY).sources.map(s=>s.accn),['0000320193-24-000123','0000320193-24-000081']);
check('Missing Q1 blocks Q2 cash flow even though 6-month cumulative is available',get(ah,'quarterly','cashflow','cfo',Q2),null);
near('Apple operating income / contract revenue independent division',get(ah,'annual','ratios','operatingContractRatio',FY),123216/391035*100);
check('SEC index points to exact source accession',secFilingIndex(320193,'0000320193-24-000123'),'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/0000320193-24-000123-index.htm');
check('Malformed accession refused',secFilingIndex(320193,'https://other.invalid'),null);
const end='2024-12-31',s='2024-01-01',annual=mk(s,end,100),rev=tag([annual]);
const base={RevenueFromContractWithCustomerExcludingAssessedTax:rev};
const h=(more)=>buildStatementHistory(wrap({...base,...more}));
check('Same-period annual amendment supersedes old value',get(h({RevenueFromContractWithCustomerExcludingAssessedTax:tag([annual,mk(s,end,120,{form:'10-K/A',filed:'2025-02-01',accn:'0000320193-25-000001'})])}),'annual','income','contractRevenue',end),120);
check('Conflicting latest filing date refuses the row',get(h({NetIncomeLoss:tag([mk(s,end,10),mk(s,end,9)])}),'annual','income','net',end),null);
check('EPS must not be differenced',get(h({EarningsPerShareDiluted:tag([mk(s,end,4),mk(s,'2024-09-30',3,{form:'10-Q',filed:'2024-11-01'})],'USD/shares')}),'quarterly','income','epsDiluted',end),null);
check('Nine-month YTD is not an isolated quarter',get(h({NetIncomeLoss:tag([mk(s,'2024-09-30',9,{form:'10-Q',filed:'2024-11-01'})])}),'quarterly','income','net','2024-09-30'),null);
check('Nonannual form cannot supply annual duration',get(h({NetIncomeLoss:tag([mk(s,end,9,{form:'8-K'})])}),'annual','income','net',end),null);
check('Wrong unit is not converted or silently substituted',get(h({NetIncomeLoss:tag([mk(s,end,9)],'EUR')}),'annual','income','net',end),null);
check('Explicit zero is retained',get(h({NetIncomeLoss:tag([mk(s,end,0)])}),'annual','income','net',end),0);
check('No implied zero when cash PP&E purchases absent',get(h({NetCashProvidedByUsedInOperatingActivities:tag([mk(s,end,12)])}),'annual','cashflow','fcf',end),null);
check('Negative cash PP&E payment cannot create FCF',get(h({NetCashProvidedByUsedInOperatingActivities:tag([mk(s,end,12)]),PaymentsToAcquirePropertyPlantAndEquipment:tag([mk(s,end,-3)])}),'annual','cashflow','fcf',end),null);
check('Debt components are not summed or imputed',get(h({LongTermDebt:tag([mk(null,end,22)])}),'annual','balance','noncurrentDebt',end),null);
check('Broad revenue and customer-contract revenue are distinct scopes',get(h({Revenues:tag([mk(s,end,99)])}),'annual','income','revenue',end),99);
check('Contract revenue is not replaced by broad revenue',get(h({Revenues:tag([mk(s,end,99)])}),'annual','income','contractRevenue',end),100);
check('Contract-revenue-only company does not show standardized net margin',get(h({NetIncomeLoss:tag([mk(s,end,15)])}),'annual','ratios','netMargin',end),null);
check('Literal scoped net income / contract revenue ratio',get(h({NetIncomeLoss:tag([mk(s,end,15)])}),'annual','ratios','netContractRatio',end),15);
check('The conventional ratio uses only explicit broad revenue',get(h({Revenues:tag([mk(s,end,200)]),NetIncomeLoss:tag([mk(s,end,15)])}),'annual','ratios','netMargin',end),7.5);
check('Cross-period margin blocked',get(h({NetIncomeLoss:tag([mk('2024-01-02',end,15)])}),'annual','ratios','netContractRatio',end),null);
check('Noncalendar 53-week year is accepted',get(ah,'annual','income','contractRevenue','2023-09-30'),383285e6);
const fx=buildStatementHistory(wrap({Revenue:tag([mk(s,end,100,{form:'20-F'})],'EUR'),ProfitLossAttributableToOwnersOfParent:tag([mk(s,end,12,{form:'20-F'})],'EUR')},'ifrs-full'));
check('IFRS reporting currency kept',fx.currency,'EUR');
check('IFRS 20-F reported revenue',get(fx,'annual','income','revenue',end),100);
check('IFRS parent net income',get(fx,'annual','income','net',end),12);
const periods=Array.from({length:13},(_,i)=>mk((2012+i)+'-01-01',(2012+i)+'-12-31',i+1));
const full=buildStatementHistory(wrap({RevenueFromContractWithCustomerExcludingAssessedTax:tag(periods)}));
check('Ten annual periods maximum',full.annual.income.columns.length,10);
check('Ten annual periods newest first',full.annual.income.columns[0],'2024-12-31');
// Display-only regression: Apple's annual view has separate revenue scopes, with
// eight blanks in the broad scope; never join the two series to fill gaps.
const trendDates=Array.from({length:10},(_,i)=>(2026-i)+'-12-31');
const trend=(key,values)=>({group:'income',row:{key,label:key==='revenue'?'Reported revenue':key==='contractRevenue'?'Revenue from customer contracts':key,values},columns:trendDates});
const broadTrend=trend('revenue',[null,null,null,null,null,null,null,null,265.6,229.23]);
const contractTrend=trend('contractRevenue',[478.83,416.16,391.04,383.29,394.33,365.82,274.52,260.17,265.6,229.23]);
const trends=[broadTrend,contractTrend,trend('gross',Array(10).fill(1))];
check('Sparse broad revenue defaults to complete contract revenue with its own label',selectStatementTrend(trends),contractTrend);
check('Explicit broad revenue selection is preserved',selectStatementTrend(trends,'revenue'),broadTrend);
check('Explicit alternative metric selection is preserved',selectStatementTrend(trends,'gross'),trends[2]);
check('Default never combines differently scoped revenue series',selectStatementTrend(trends).row.values,contractTrend.row.values);
check('Equal coverage prefers broad reported revenue',selectStatementTrend([trend('revenue',Array(10).fill(0)),contractTrend]).row.key,'revenue');
check('Broad revenue with greater coverage stays default',selectStatementTrend([trend('revenue',[0,1]),trend('contractRevenue',[1,null])]).row.key,'revenue');
check('Zeros count; null, NaN and infinities do not',selectStatementTrend([trend('revenue',[0,0,null]),trend('contractRevenue',[1,NaN,Infinity])]).row.key,'revenue');
check('Contract-only history defaults to contract revenue',selectStatementTrend([contractTrend]).row.key,'contractRevenue');
check('No revenue falls back to first populated supported metric',selectStatementTrend([trend('revenue',[null]),trends[2]]).row.key,'gross');
check('Unavailable prior manual selection falls back to scoped default',selectStatementTrend(trends,'unavailable').row.key,'contractRevenue');
check('Empty trends have no selection',selectStatementTrend([]),undefined);
const diff=mk(s,'2024-09-30',75,{form:'10-Q',filed:'2024-11-01',accn:'0000320193-24-000081'});
check('Changed prior cumulative leg blocks cross-filing Q4',get(h({NetCashProvidedByUsedInOperatingActivities:tag([mk(s,end,100),diff,{...diff,val:76,filed:'2024-11-15',accn:'0000320193-24-000082'}])}),'quarterly','cashflow','cfo',end),null);
check('Wrong filing identity format rejected',get(h({NetIncomeLoss:tag([mk(s,end,12,{accn:'not-a-filing'})])}),'annual','income','net',end),null);
const meta={timeframe:'1D',source:'tiingo',kind:'daily',priceContinuity:{usable:true,possibleBreaks:0},providerStale:false};
const bars=Array.from({length:252},(_,i)=>({time:new Date(Date.UTC(2023,0,1+i)).toISOString().slice(0,10),open:101+i,high:102+i,low:100+i,close:101+i,volume:i===251?200:100}));
const t=buildDailyResearch(bars,meta,'TEST');
check('Technical snapshot uses last completed bar',t.close,352);
near('SMA20 from arithmetic sequence',t.sma[20].value,342.5);
near('SMA50 from arithmetic sequence',t.sma[50].value,327.5);
near('SMA200 from arithmetic sequence',t.sma[200].value,252.5);
check('RSI up-only = 100',t.rsi,100);
near('MACD constant-slope EMA spread',t.macd.line,7);
near('MACD signal constant-slope',t.macd.signal,7);
near('ATR known two-unit range',t.atr,2);
near('Relative volume excludes latest bar from denominator',t.relativeVolume,2);
check('252-bar high and low',t.highLow,{high:353,low:100});
check('Long history needed for SMA200',buildDailyResearch(bars.slice(-199),meta,'TEST').sma[200],null);
check('No 252-bar range on short history',buildDailyResearch(bars.slice(-251),meta,'TEST').highLow,null);
check('Intraday is not daily research',buildDailyResearch(bars,{...meta,timeframe:'5m'},'TEST'),null);
check('Unlicensed source rejected',buildDailyResearch(bars,{...meta,source:'other'},'TEST'),null);
check('Series break suppresses technical values',buildDailyResearch(bars,{...meta,priceContinuity:{usable:true,possibleBreaks:1}},'TEST').available,false);
check('Missing relative volume window is not zero',buildDailyResearch(bars.map((b,i)=>i===250?{...b,volume:null}:b),meta,'TEST').relativeVolume,null);
check('Missing continuity is not presumed verified',buildDailyResearch(bars,{...meta,priceContinuity:null},'TEST').available,false);
check('Flat series does not pretend RSI is 100',buildDailyResearch(bars.map(b=>({...b,open:50,high:50,low:50,close:50})),meta,'TEST').rsi,null);
check('Stale licensed data flagged',buildDailyResearch(bars,{...meta,providerStale:true},'TEST').stale,true);

// API mock is entirely local (no SEC requests, test credentials are fictitious).
process.env.KV_REST_API_URL='https://kv.fixture.invalid';
process.env.KV_REST_API_TOKEN='test-only';
const original=globalThis.fetch,cache=new Map([['sec:cik_map',JSON.stringify({AAPL:'0000320193',FAIL:'0000320193'})]]);
let requests=0,providerResponse=wrap(apple),providerStatus=200;
try {
  globalThis.fetch=async (input,init={})=>{
    const u=new URL(input);
    if(u.hostname==='kv.fixture.invalid') {
      const [_,verb,encoded]=u.pathname.split('/'),key=decodeURIComponent(encoded);
      if(verb==='get')return Response.json({result:cache.get(key)??null});
      if(verb==='set'){cache.set(key,init.body);return Response.json({result:'OK'});}
    }
    if (u.hostname==='data.sec.gov') {requests++;return Response.json(providerResponse,{status:providerStatus});}
    throw new Error('unexpected fetch: '+u.hostname);
  };
  const {GET}=await import('../src/app/api/financials/route.js');
  let r=await GET(new Request('https://fixture.invalid/api/financials?ticker=AAPL'));
  let body=await r.json(); check('API returns exact source-backed financials',get(body,'annual','income','contractRevenue',FY),391035e6);
  check('API fetched one SEC payload',requests,1);
  r=await GET(new Request('https://fixture.invalid/api/financials?ticker=AAPL&refresh=1'));
  body=await r.json();check('Public refresh cannot bypass cache',body.cached,true);check('No duplicate SEC request',requests,1);
  providerResponse={...wrap(apple),cik:999};
  r=await GET(new Request('https://fixture.invalid/api/financials?ticker=FAIL'));
  check('CompanyFacts identity mismatch rejected',r.status,503);
  check('Failed data never cached as empty',cache.has('financials:v2:FAIL'),false);
  providerStatus=429;
  r=await GET(new Request('https://fixture.invalid/api/financials?ticker=FAIL'));
  check('SEC throttle reports unavailable not no-filings',r.status,503);check('No inline retry after SEC throttling',requests,3);
  r=await GET(new Request('https://fixture.invalid/api/financials?ticker=FAIL'));
  check('Subsequent cold request pauses after throttle',r.status,503);
  check('No SEC request during backoff',requests,3);
  check('Shared backoff stored in existing KV',Number(cache.get('sec:financials:backoff'))>Date.now(),true);
} finally {globalThis.fetch=original;}
console.log('Ticker research checks: '+count+' passed, 0 failed');
