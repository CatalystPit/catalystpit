import assert from 'node:assert/strict';
import { PUBLIC_SCREENS, PRESETS, PRESET_VIEW, screenConditions, screenHref } from '../src/lib/screener-presets.mjs';
import { screenQuery, readScreen, lastValidPage } from '../src/lib/screener-state.mjs';
import { INDEXABLE_ROUTES, canonical } from '../src/lib/seo.js';

const sorts = Object.values(PRESET_VIEW).map(v => v.sort);
const views = Object.values(PRESET_VIEW).map(v => v.view);
const read = q => readScreen(q, sorts, views);
for (const [name, filters] of Object.entries(PRESETS)) {
  const state = {filters, ...PRESET_VIEW[name], page:2, ticker:'VOO'};
  // ⚠️ A LEGACY STATE ROUND-TRIPS UNCHANGED AND CARRIES NO SECONDARY SORT. readScreen now returns
  // sort2/dir2, so a bare deepEqual against the old state object fails on the two new keys. Asserting
  // the subset would weaken it, so this asserts BOTH halves: every original field survives the round
  // trip untouched, AND the new fields are explicitly null for a link that never asked for them —
  // which is the property that matters, since a non-null secondary sort would silently re-rank an
  // existing saved screen.
  assert.deepEqual(read(screenQuery(state)), {...state, sort2: null, dir2: null});
  assert.equal(read(screenQuery(state)).sort2, null);
  assert.equal(read(screenQuery(state)).dir2, null);
  // ⚠️ AND screenQuery MUST NOT EMIT THE PARAMETERS IT WAS NOT GIVEN, or every shared link would
  // grow two redundant query parameters.
  assert.ok(!screenQuery(state).includes('sort2'));
  assert.ok(!screenQuery(state).includes('dir2'));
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
// ⚠️ MALFORMED FILTERS STILL THROW. A filter that cannot be parsed cannot be honoured, and falling
// back to a narrower default is the safe direction. These must never be clamped.
for (const q of ['?f=[]','?f=oops','?f=null']) assert.throws(()=>read(q));

// ⚠️ UNUSABLE SETTINGS ARE CLAMPED, AND THE FILTERS MUST SURVIVE. This list used to assert.throws
// alongside the malformed filters above, and that throw was the defect: readScreen's only caller
// catches it and restores the DEFAULT screen, so an unrecognised SORT discarded the reader's
// FILTERS and rendered all 18,354 rows. Measured on the preview before the fix: two discovery links
// whose sort key the client did not yet know returned the entire table.
//
// So the assertion is no longer "it throws" but the stronger pair — the bad field is replaced by a
// known-good default AND every filter in the link is still there. A test that only checked the
// fallback value would pass even if the filters were dropped again.
const KEPT = {assetType:{eq:'Stock'}, price:{min:5}};
const withFilters = q => '?f=' + encodeURIComponent(JSON.stringify(KEPT)) + '&' + q;
for (const [q, field, want] of [
  ['page=-3', 'page', 0],
  ['page=NaN', 'page', 0],
  ['view=constructor', 'view', 'Overview'],
  ['sort=bad', 'sort', 'insiderNet90d'],
  ['dir=no', 'dir', 'desc'],
  ['sort2=bad', 'sort2', null],
  ['dir2=sideways', 'dir2', null],
]) {
  const got = read(withFilters(q));
  assert.equal(got[field], want, `${q}: ${field} should clamp to ${want}, got ${got[field]}`);
  assert.deepEqual(got.filters, KEPT, `${q}: filters must survive a clamped setting`);
  assert.equal(got.settingsRefused, true, `${q}: the reader must be told the link was altered`);
}
// ⚠️ AND A VALID LINK MUST NOT CLAIM IT WAS ALTERED, or the notice becomes noise nobody reads.
// The sort is taken from this file's own `sorts` list rather than written in: that list is derived
// from PRESET_VIEW and is narrower than the screener's real whitelist, so a hardcoded column name
// clamps here and the assertion would be testing the test.
assert.ok(sorts.includes('insiderNet90d'), 'the clamp target must itself be a valid sort');
assert.equal(read(withFilters(`sort=${sorts[0]}&dir=asc`)).settingsRefused, undefined);
// A secondary sort survives its own round trip, since that is the feature the clamping guards.
const two = read(`?sort=${sorts[0]}&dir=desc&sort2=insiderNet90d&dir2=desc`);
assert.equal(two.sort2, 'insiderNet90d');
assert.equal(two.dir2, 'desc');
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
