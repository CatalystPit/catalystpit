import assert from 'node:assert/strict';
import { PUBLIC_SCREENS, PRESETS, PRESET_VIEW, screenConditions, screenHref } from '../src/lib/screener-presets.mjs';
import { screenQuery, readScreen, lastValidPage } from '../src/lib/screener-state.mjs';
import { INDEXABLE_ROUTES, canonical } from '../src/lib/seo.js';

const sorts = Object.values(PRESET_VIEW).map(v => v.sort);
const views = Object.values(PRESET_VIEW).map(v => v.view);
const read = q => readScreen(q, sorts, views);
for (const [name, filters] of Object.entries(PRESETS)) {
  const state = {filters, ...PRESET_VIEW[name], page:2, ticker:'VOO'};
  assert.deepEqual(read(screenQuery(state)), state);
  const api = new URLSearchParams(screenQuery(state, true));
  assert.deepEqual(JSON.parse(api.get('filters')), filters);
  assert.equal(api.get('ticker'), 'VOO');
  assert.equal(api.get('page'), '2');
  assert.equal(screenQuery({...state, view:'News'},true), api.toString());
}
for (const def of PUBLIC_SCREENS) {
  const route = '/research/screens/' + def.slug;
  assert.equal(INDEXABLE_ROUTES.filter(r => r.path === route).length, 1);
  assert.equal(new URL(canonical(route)).pathname, route);
  const state = read(new URL(screenHref(def),'https://example.org').search);
  assert.deepEqual(state.filters, screenConditions(def));
  assert.equal(state.sort,def.sort);
  assert.equal(state.dir,def.dir);
  assert.equal(state.view,PRESET_VIEW[def.name].view);
}
assert.deepEqual(read('?f=%257B%257D').filters,{});
assert.deepEqual(read('?f='+encodeURIComponent(JSON.stringify({industry:{contains:'5%'}}))).filters,{industry:{contains:'5%'}});
for (const q of ['?f=[]','?f=oops','?f=null','?page=-3','?page=NaN','?view=constructor','?sort=bad','?dir=no']) assert.throws(()=>read(q));
assert.equal(lastValidPage(1,5,50),0);
assert.equal(lastValidPage(4,100,50),1);
assert.equal(lastValidPage(2,0,50),0);
assert.equal(lastValidPage(1,51,50),1);
console.log(Object.keys(PRESETS).length, 'preset round trips,', PUBLIC_SCREENS.length, 'research routes, malformed links and pagination passed');

const { chartSymbols, priceLine } = await import('../src/lib/screener-charts.mjs');
assert.deepEqual(chartSymbols('voo,BRK.B,VOO'),['VOO','BRK.B']);
for (const bad of ['', 'A/B', 'TEST,A%', 'A,,B', Array(13).fill('A').join(',')]) assert.deepEqual(chartSymbols(bad),[]);
assert.equal(priceLine([{close:7}]), null);
const line = priceLine([{close:15},{close:10}]);
assert.equal(line.change,50);
assert.equal(line.path,'2.00,82.00 278.00,8.00');
assert.equal(priceLine([{close:7},{close:7}]).change,0);
assert.equal(readScreen('?view=Charts',sorts,['Charts']).view,'Charts');
console.log('Chart bounds, chronology, returns and unchanged prices passed');
