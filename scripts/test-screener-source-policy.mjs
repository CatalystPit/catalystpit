import assert from 'node:assert/strict';
import {sanitizeFilters,sanitizeSort,stripUnsourcedScreenerFields,UNSOURCED_SCREENER_FIELDS} from '../src/lib/screener-entitlement.mjs';
import {SCREEN_COLUMNS,SCREEN_SORT_KEYS,SCREEN_VIEWS,customColumns} from '../src/lib/screener-layout.mjs';
import {readFileSync} from 'node:fs';
const keys=UNSOURCED_SCREENER_FIELDS;
for(const k of keys){
 assert(!Object.hasOwn(SCREEN_COLUMNS,k));assert(!SCREEN_SORT_KEYS.includes(k));
 assert(!Object.values(SCREEN_VIEWS).some(v=>v.includes(k)));
 assert(!customColumns([k,'price']).includes(k));
 for(const pro of [true,false]){
  assert.equal(sanitizeSort(k,{pro}).refused,true);
  assert.deepEqual(sanitizeFilters({[k]:{min:1},pe:{max:15}},{pro}),{filters:{pe:{max:15}},dropped:[k]});
 }
 assert.deepEqual(stripUnsourcedScreenerFields({ticker:'AAPL',[k]:50,price:10}),{ticker:'AAPL',price:10});
}
assert.deepEqual(sanitizeFilters({insiderBuy90d:{eq:true},pe:{max:15}},{pro:true}).dropped,[]);
assert.deepEqual(sanitizeFilters({insiderBuy90d:{eq:true},pe:{max:15}},{pro:false}).dropped,['insiderBuy90d']);
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const filters=read('../src/lib/screener-filters.js');
assert.match(filters,/const NO_SOURCE_YET = \[[^\]]*'floatShares', 'shortFloat', 'daysToCover'/s);
assert.match(read('../src/app/api/screener/route.js'),/rows\.map\(stripUnsourcedScreenerFields\)/);
assert.match(read('../src/lib/screener-data.js'),/shortFloat: null, daysToCover: null/);
console.log('Unsupported short-interest filters, columns, rankings, CSV and saved URL policy verified; ordinary research filters unchanged.');
