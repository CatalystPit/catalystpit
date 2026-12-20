// Market-wide audit regressions: use the shipped pure candle and evidence
// authorities and pin the route's storage predicates, not an imagined query.
import assert from 'node:assert/strict';
import { chartContinuity } from '../src/lib/price-continuity.mjs';
import { readFileSync } from 'node:fs';
import { validatedChartDailyRows } from '../src/lib/market/candles.mjs';
import { chartInsiderGroup, chartSaleGroups, insiderBuyFacts, insiderSellFacts, eventClock, sharedEventDay } from '../src/lib/evidence/insider-facts.mjs';
import { lastCompletedSession } from '../src/lib/market/market-session.mjs';
const read=p=>readFileSync(new URL('../'+p, import.meta.url),'utf8');
let checks=0;
const check=(name, value)=>{assert.ok(value,name); checks++;console.log('PASS '+name);};
const endDate=lastCompletedSession(Date.parse('2026-12-18T18:00:00Z'));
check('Friday before market close uses Thursday daily bar',endDate==='2026-12-17');
const good={ticker:'AAPL',source:'tiingo_split_adj',date:endDate,open:100,high:110,low:99,close:105,volume:50};
const invalid=[
  {...good,source:'polygon'}, {...good,source:'tiingo'}, {...good,source:null},
  {...good,ticker:'MSFT'}, {...good,date:'2026-12-18'}, {...good,date:'2026-12-13'},
  {...good,close:0}, {...good,close:Infinity}, {...good,high:101}, {...good,volume:-1}
];
const r=validatedChartDailyRows([good,...invalid],{ticker:'AAPL',endDate});
check('the chart preserves the exact verified candle',r.bars.length===1&&r.bars[0].close===105&&r.bars[0].volume===50);
check('all bad sources, symbols, future/weekend dates and impossible candles are counted',r.rejected===invalid.length);
check('no licensed history is not fabricated',validatedChartDailyRows(invalid,{ticker:'AAPL',endDate}).bars.length===0);
// The chart must not silently present a suspected split or reused-symbol seam.
const step=Array.from({length:60},(_,i)=>({date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),close:i<30?10:100}));
const before=JSON.stringify(step);
const continuity=chartContinuity(step);
check('sharp sustained level shift is flagged, not repaired by inventing prices',continuity.possibleBreaks===1&&continuity.lastBreak===step[30].date&&JSON.stringify(step)===before);
check('ordinary stable data has no continuity warning',chartContinuity(step.map(b=>({...b,close:10}))).possibleBreaks===0);
check('the warning is delivered and rendered by the shared chart',read('src/app/api/chart-daily/route.js').includes('priceContinuity: chartContinuity(finalRows)')&&read('src/lib/chart/chart-source.mjs').includes('payload?.meta?.priceContinuity')&&read('src/components/chart/CPChart.jsx').includes('Possible price-series break'));
const route=read('src/app/api/chart-daily/route.js');
const coverage=route.slice(route.indexOf('const [cov]'),route.indexOf('const minStored'));
const response=route.slice(route.indexOf('const storedRows'),route.indexOf('const { bars: finalRows'));
for(const [name,q] of [['cache coverage',coverage],['response query',response]]) {
  check(name+' applies licensed-source predicate', q.includes('inArray(tickerDailyCandles.source, LICENSED_CANDLE_SOURCES)'));
  check(name+' applies completed-session predicate',q.includes('lte(tickerDailyCandles.date, endDate)'));
}
check('write boundary filters provider rows before split-adjusting',route.includes("data.filter(row => String(row?.date || '').slice(0, 10) <= endDate)"));
check('only unlicensed existing rows can be replaced by licensed data',route.includes('setWhere: sql\u0060not (${inArray(tickerDailyCandles.source, LICENSED_CANDLE_SOURCES)})\u0060'));
check('missing or malformed history is not disguised as successful data',route.includes('validatedChartDailyRows(storedRows, { ticker, endDate })')&&route.includes('rejected > 0')&&route.includes("error: 'data_unavailable'"));
const buy={action:'BUY',transaction_code:'P',shares:100,price_per_share:10,total_value:1000,executive:'Buyer',transaction_date:'2026-12-01',filing_date:'2026-12-03'};
for (const amount of [null,0,-1,NaN]) {
  const group=chartInsiderGroup([buy,{...buy,executive:'B',total_value:amount}]);
  const facts=insiderBuyFacts(group);
  check('missing/unusable buy value '+String(amount)+' preserves both entries and shares, never a partial total',group.length===2&&facts.shares===200&&facts.totalValue===null&&facts.totalValueLabel===null);
}
const sale={...buy,action:'SELL',transaction_code:'S',planned:true,total_value:0};
const sells=chartSaleGroups([sale,{...sale,action:'OTHER',transaction_code:'F'}]);
check('zero-value Form 4 sale survives; withholding is not a sale',sells.planned.length===1&&insiderSellFacts(sells.planned).shares===100&&insiderSellFacts(sells.planned).totalValue===null);
check('a valid independent amount still publishes',insiderBuyFacts(chartInsiderGroup([buy])).totalValue===1000);
check('superseded economic duplicate never inflates totals',insiderBuyFacts(chartInsiderGroup([buy,{...buy,econ_dup:true}])).totalValue===1000);
const validSpan=insiderBuyFacts([buy,{...buy,transaction_date:'2026-12-02'}]);
check('two valid filed transaction dates produce the actual date span, not a representative day',
  validSpan.transactionDate===null&&validSpan.transactionSpan.from==='2026-12-01'&&validSpan.transactionSpan.to==='2026-12-02');
const reversed={...buy,transaction_date:'2026-12-05'};
check('impossible source transaction date is withheld, public filing survives',eventClock(sharedEventDay([reversed]),reversed.filing_date)===null&&insiderBuyFacts([reversed]).transactionDate===null&&insiderBuyFacts([reversed]).transactionSpan===null);
const timeline=read('src/lib/evidence/timeline.js');
check('chart selection retains nonderivative P/S shares without a positive-dollar gate',timeline.includes("and t.transaction_code in ('P','S') and coalesce(t.is_derivative,false)=false and t.shares > 0")&&timeline.includes(": 'and t.total_value > 0'"));
check('chart has no silent 4000-row truncation; digest remains bounded',timeline.includes("sql.raw(chart ? '' : 'limit 4000')"));
check('Congress public disclosure stays valid even if transaction date is impossible or mixed',timeline.includes('eventClock(transactionDay, day)')&&timeline.includes('eventTime: transactionClock')&&timeline.includes('transactionDate: disclosedTransactionDate'));
const reactionData=read('src/lib/evidence/reaction-data.js');
check('market reaction also inspects already loaded completed closes for unrecorded breaks',reactionData.includes('const continuity = analyzeSeries(bars)')&&reactionData.includes('q.usable !== false && continuity.usable')&&reactionData.includes('...continuity.breaks.map(b => b.date)'));
console.log(checks+' chart data boundary assertions passed');
