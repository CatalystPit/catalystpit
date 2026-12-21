import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCREEN_COLUMNS, SCREEN_SORT_KEYS, SCREEN_VIEWS, DEFAULT_CUSTOM_COLUMNS, MAX_CUSTOM_COLUMNS,
  customColumns, resultColumns, parseTickerSearch } from '../src/lib/screener-layout.mjs';
import { readScreen, screenQuery, SCREEN_PARAMS } from '../src/lib/screener-state.mjs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const schema = read('../src/lib/schema.js').split("export const screenerStocks = pgTable('screener_stocks', {")[1].split('}, (t) =>')[0];
for (const key of SCREEN_SORT_KEYS) assert.match(schema, new RegExp('^\\s*'+key+'\\s*:', 'm'), 'Missing database column: '+key);
for (const [view, keys] of Object.entries(SCREEN_VIEWS)) {
  for (const key of keys) assert.ok(Object.hasOwn(SCREEN_COLUMNS,key), view+' contains '+key);
  assert.equal(new Set(keys).size, keys.length, view+' duplicate');
}
for (const key of ['pCash','perf5y','evSales','roa','operMargin','quickRatio','epsGrowthTtm','epsGrowthQoq','salesGrowthQoq',
  'perfYtd','perf3y','gap','beta','atr14','instOwnPct','dividendYield','payoutRatio','congressNet90d']) {
  assert.ok(SCREEN_SORT_KEYS.includes(key), key+' cannot be sorted');
}
for (const key of ['forwardPe','peg','insiderOwnPct','floatShares','shortFloat','daysToCover']) assert.ok(!Object.hasOwn(SCREEN_COLUMNS,key), key+' is unsourced');
assert.deepEqual(customColumns(['pe','pe','constructor','__proto__','price','unknown']), ['pe','price']);
assert.deepEqual(customColumns(null), DEFAULT_CUSTOM_COLUMNS);
assert.equal(customColumns(Object.keys(SCREEN_COLUMNS)).length, MAX_CUSTOM_COLUMNS);
assert.deepEqual(resultColumns('Custom',['pe','roe'],'marketCap',{priceVsSma50:{op:'above'},near52wLow:{pct:0},relVolT:{min:2}}),
  ['marketCap','pe','roe','price','sma50','lo52','relVol']);
const state = {filters:{pe:{min:0,max:15}}, sort:'roa',dir:'asc',sort2:'price',dir2:'desc',page:2,
  view:'Custom',columns:['pe','roa','perfYtd'],ticker:'AAPL, MSFT BRK.B'};
const query = screenQuery(state);
assert.deepEqual(readScreen(query,SCREEN_SORT_KEYS,Object.keys(SCREEN_VIEWS)), state);
assert.ok(SCREEN_PARAMS.includes('cols'));
assert.equal(new URLSearchParams(screenQuery(state,true)).has('cols'),false);
assert.equal(new URLSearchParams(screenQuery(state,true)).has('view'),false);
assert.equal(readScreen(screenQuery({...state, view:'Overview'}),SCREEN_SORT_KEYS,Object.keys(SCREEN_VIEWS)).columns, undefined);
assert.deepEqual(parseTickerSearch(' aapl '),{prefix:'AAPL'});
assert.deepEqual(parseTickerSearch('AAPL, MSFT brk.b,AAPL'),{symbols:['AAPL','MSFT','BRK.B']});
assert.deepEqual(parseTickerSearch('BRK.B,'),{symbols:['BRK.B']});
assert.equal(parseTickerSearch(''),null);
for (const bad of ['%', 'BRK_B', '{}','AAPL;DROP',' , ',Array(101).fill('AAPL').join(',')]) assert.throws(()=>parseTickerSearch(bad));
const client=read('../src/app/screener/ScreenerClient.jsx');
const api=read('../src/app/api/screener/route.js');
const saved=read('../src/app/api/screener/saved/route.js');
const filters=read('../src/lib/screener-filters.js');
assert.match(client,/const r = r0;/,'quote overlay must not replace ranked values');
assert.doesNotMatch(client,/price:\s*pr\.price\s*\?\?/);
assert.match(client,/Latest \{price\(pr\.price\)\}/);
assert.match(client,/resultColumns\(view, columns, rank, filters\)/);
assert.match(api,/inArray\(screenerStocks\.ticker, ticker\.symbols\)/);
assert.match(api,/ilike\(screenerStocks\.ticker, `\$\{ticker\.prefix\}%`\)/);
assert.match(api,/Invalid screen filters[^\n]*status: 400/);
assert.match(filters,/SCREEN_SORT_KEYS\.map\(key => \[key, screenerStocks\[key\]\]\)/);
assert.match(filters,/cond\.eq === 'string' && cond\.eq\) conds\.push\(eq\(c, cond\.eq\)\)/);
assert.match(saved,/blob\.screenerLayout = customColumns\(b\.customColumns\)/);
assert.match(saved,/if \(b\?\.columns\) return JSON\.stringify\(b\.columns\)/);
assert.match(client,/columns: s\.columns\?\.screenerLayout/);
console.log('Screener layout: '+Object.keys(SCREEN_COLUMNS).length+' selectable columns, '+SCREEN_SORT_KEYS.length+' accepted sort keys, '+Object.keys(SCREEN_VIEWS).length+' views; URL, saved layout, filter evidence, exact ticker lists and completed-session quote separation verified.');

for (const key of ['pFcf','salesGrowth3y','salesGrowth5y','fcfFiscalYearEnd','revenueFiscalYearEnd','evEbitda','roic','epsGrowth3y','epsGrowth5y','capitalFiscalYearEnd','epsFiscalYearEnd']) assert.ok(Object.hasOwn(SCREEN_COLUMNS,key), key+' annual metric');
