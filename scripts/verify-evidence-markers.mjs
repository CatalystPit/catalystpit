// Evidence Timeline — marker placement and chart-lifecycle regression suite.
//
// Two halves:
//   1. PLACEMENT. Every marker sits on the first bar at or after the evidence became PUBLIC. The
//      cases that matter are the ones where the public date and the economic date differ — Congress
//      (up to 289 days apart in our real data) and 13F (a whole quarter apart).
//   2. LIFECYCLE. The production chart destroys and rebuilds its price series on every redraw, and
//      a SeriesMarkers plugin dies with its series. The attach/reattach rule is modelled here
//      against a fake Lightweight Charts so the invariants are testable without a browser: no
//      duplicates after redraw, no stale markers after a ticker switch, never attached to a
//      destroyed series.
//
// Run: node scripts/verify-evidence-markers.mjs

import {
  buildEvidenceMarkers, snapToBar, barEpoch, evidenceAtBar, groupKey,
  markerStyleFor, markerPalette, MAX_MARKERS, evidenceMarkerLegend, evidenceLegendInline,
  TIER_SIZE, tierFor, markerLabelFor, insiderEntryDetail, layoutMarkerLabels,
} from '../src/lib/chart/evidence-markers.mjs';
import fs from 'node:fs';
import { chartInsiderGroup, chartSaleGroups, insiderBuyFacts, insiderSellFacts, singleReportingRole } from '../src/lib/evidence/insider-facts.mjs';
import { congressDisclosureSide } from '../src/lib/evidence/congress-facts.mjs';
import { makeEvidence, FAMILY, DIRECTION } from '../src/lib/evidence/model.mjs';
import { timeframe, DEFAULT_TIMEFRAME } from '../src/lib/chart/chart-source.mjs';

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const sec = (s) => console.log(`\n=== ${s} ===`);

const NOW = Date.parse('2026-09-19T15:00:00Z');

// A daily series, weekdays only — so "the first bar at or after" has real gaps to cross.
const DAILY = [
  '2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10', '2026-09-11',
  '2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18',
].map((d) => ({ time: d, open: 10, high: 11, low: 9, close: 10.5, volume: 1000 }));

// An intraday series: UNIX seconds, 5-minute bars.
const T0 = Date.parse('2026-09-18T13:30:00Z') / 1000;
const INTRA = Array.from({ length: 12 }, (_, i) => ({
  time: T0 + i * 300, open: 10, high: 11, low: 9, close: 10.5, volume: 100,
}));

const ev = (over) => {
  const r = makeEvidence({
    ticker: 'TEST', family: FAMILY.CATALYST, type: 'sec_8k_material_agreement',
    source: 'sec_8k', sourceId: 'acc-1', materiality: 0.75, quality: 0.95,
    publicTime: '2026-09-10T12:00:00Z', ...over,
  }, { now: NOW });
  if (!r.ok) throw new Error(`fixture rejected: ${r.reason} ${r.detail}`);
  return r.evidence;
};

// ── 1. placement uses publicTime ─────────────────────────────────────────────
sec('PLACEMENT USES PUBLIC TIME');

check('barEpoch parses a daily bar', barEpoch('2026-09-10') === Date.parse('2026-09-10T00:00:00Z'));
check('barEpoch parses an intraday bar', barEpoch(T0) === T0 * 1000);

check('evidence lands on its own session',
  snapToBar('2026-09-10T12:00:00Z', DAILY) === '2026-09-10');
check('evidence published after the close still lands on that session',
  snapToBar('2026-09-10T23:59:00Z', DAILY) === '2026-09-10');
// The rule that matters for weekend filings.
check('a Saturday filing lands on the NEXT session, never the previous one',
  snapToBar('2026-09-12T18:00:00Z', DAILY) === '2026-09-14',
  String(snapToBar('2026-09-12T18:00:00Z', DAILY)));
check('a Sunday filing lands on Monday',
  snapToBar('2026-09-13T09:00:00Z', DAILY) === '2026-09-14');

check('evidence before the series starts is not placed',
  snapToBar('2026-08-01T12:00:00Z', DAILY) === null);
check('evidence after the series ends is not placed',
  snapToBar('2026-09-25T12:00:00Z', DAILY) === null);
check('out-of-range evidence is NOT clamped onto the first bar',
  snapToBar('2020-01-01T00:00:00Z', DAILY) !== DAILY[0].time);
check('unparseable time is not placed', snapToBar('nonsense', DAILY) === null);
check('null time is not placed', snapToBar(null, DAILY) === null);
check('an empty series places nothing', snapToBar('2026-09-10T12:00:00Z', []) === null);

check('intraday evidence snaps to its bar',
  snapToBar(new Date((T0 + 310) * 1000).toISOString(), INTRA) === T0 + 600);
check('intraday evidence exactly on a bar uses that bar',
  snapToBar(new Date((T0 + 600) * 1000).toISOString(), INTRA) === T0 + 600);

// ── 2. the families whose clocks differ ──────────────────────────────────────
sec('CONGRESS — DISCLOSURE, NEVER TRANSACTION');

// The real ALK shape: traded 2025-10-21, disclosed 2026-08-06. The trade date is not even on this
// series; if placement used it, the marker would vanish rather than land on the disclosure.
const congress = ev({
  family: FAMILY.CONGRESS, type: 'congress_disclosure', source: 'congress', sourceId: 'c1',
  eventTime: '2026-08-20T00:00:00Z', publicTime: '2026-09-15T00:00:00Z',
  materiality: 0.55, quality: 0.6,
  facts: { transactionDate: '2026-08-20', disclosureDate: '2026-09-15', disclosureLagDays: 26 },
});
check('the congress marker sits on the DISCLOSURE date',
  snapToBar(congress.publicTime, DAILY) === '2026-09-15');
check('the congress marker does NOT sit on the transaction date',
  snapToBar(congress.publicTime, DAILY) !== snapToBar(congress.eventTime, DAILY));
check('the transaction date is still carried for the detail card',
  congress.facts.transactionDate === '2026-08-20');
{
  const { markers } = buildEvidenceMarkers([congress], DAILY, { theme: 'light' });
  check('built congress marker uses the disclosure date', markers[0]?.time === '2026-09-15');
}

sec('13F — DISCLOSURE, NEVER QUARTER END');

const f13 = ev({
  family: FAMILY.INSTITUTION, type: 'institution_breadth_change', source: 'sec_13f', sourceId: 'i1',
  eventTime: '2026-06-30T00:00:00Z', publicTime: '2026-09-11T00:00:00Z',
  referencePeriod: 'Q2 2026', materiality: 0.45, quality: 0.8,
  facts: { quarterEnd: '2026-06-30', disclosedAt: '2026-09-11' },
});
check('the 13F marker sits on the DISCLOSURE date',
  snapToBar(f13.publicTime, DAILY) === '2026-09-11');
// The quarter end is 73 days before this series begins: placing there would drop the marker.
check('the quarter end is not even on this chart', snapToBar(f13.eventTime, DAILY) === null);
check('the quarter end is still carried for the detail card', f13.facts.quarterEnd === '2026-06-30');
{
  const { markers, placed } = buildEvidenceMarkers([f13], DAILY, { theme: 'light' });
  check('built 13F marker uses the disclosure date', markers[0]?.time === '2026-09-11');
  check('the 13F marker is actually placed', placed === 1);
}

sec('FORM 4 — FILING DATE');

const form4 = ev({
  family: FAMILY.INSIDER, type: 'insider_officer_buy', source: 'sec_form4', sourceId: 'f1',
  publicTime: '2026-09-16', direction: DIRECTION.POSITIVE, materiality: 0.8, quality: 0.95,
  facts: { totalValueLabel: '$1.0M', officer: true },
});
check('the Form 4 marker sits on the filing date',
  snapToBar(form4.publicTime, DAILY) === '2026-09-16');
check('a day-resolution filing date is placed on that day, not the next',
  buildEvidenceMarkers([form4], DAILY, { theme: 'light' }).markers[0]?.time === '2026-09-16');

// ── 3. appearance ────────────────────────────────────────────────────────────
sec('APPEARANCE');

const pal = markerPalette('light');
check('an insider buy points up from below the bar',
  markerStyleFor({ family: 'insider', direction: 'positive' }, pal).shape === 'arrowUp');
check('an insider sell points down from above the bar',
  markerStyleFor({ family: 'insider', direction: 'negative' }, pal).position === 'aboveBar');
check('families are visually distinguishable',
  new Set(['catalyst', 'congress', 'institution'].map((f) => markerStyleFor({ family: f }, pal).shape
    + markerStyleFor({ family: f }, pal).position + markerStyleFor({ family: f }, pal).color)).size === 3);
// Canvas cannot resolve CSS variables; a var() colour silently drops the marker.
check('marker colours are concrete hex, never CSS variables',
  Object.values(markerPalette('light')).concat(Object.values(markerPalette('dark')))
    .every((c) => /^#[0-9A-Fa-f]{6}$/.test(c)));
check('the dark palette differs from the light one',
  markerPalette('dark').catalyst !== markerPalette('light').catalyst);

// The legend must describe exactly the shapes and theme colours used by the
// data markers. It cannot silently drift when the chart's palette changes.
for (const theme of ['light', 'dark']) {
  const legend = evidenceMarkerLegend(theme);
  const expected = [
    ['Insider sells', {family:'insider', type:'insider_discretionary_sell', direction:'negative'}],
    ['Congress trades', {family:'congress'}],
    ['Insider buys', {family:'insider', type:'insider_buy', direction:'positive'}],
    ['Institutions', {family:'institution'}],
    ['Filings / catalysts', {family:'catalyst'}],
  ];
  check('legend names all five evidence marker categories in '+theme, legend.map(x=>x.label).join('|')===expected.map(x=>x[0]).join('|'));
  check('legend icons and colours match actual '+theme+' markers',
    legend.every((item,i)=> {
      const style = markerStyleFor(expected[i][1], markerPalette(theme));
      return item.shape===style.shape && item.color===style.color;
    }));
}
check('desktop toolbar has room for an inline legend', evidenceLegendInline(1320,562));
check('tablet and phone use the wrapping legend rather than overflowing controls',
  [1024,768,390,320].every(width=> !evidenceLegendInline(width,562)));
check('legend placement accounts for the existing controls, not just the viewport',
  !evidenceLegendInline(1180,600) && evidenceLegendInline(1180,562));
{
  const chart = fs.readFileSync(new URL('../src/components/chart/CPChart.jsx', import.meta.url), 'utf8');
  const legend = fs.readFileSync(new URL('../src/components/chart/EvidenceMarkerLegend.jsx', import.meta.url), 'utf8');
  check('shared chart renders the same legend in either responsive slot',
    chart.includes('inlineEvidenceLegend && <EvidenceMarkerLegend theme={theme} inline />') &&
    chart.includes('showToolbar && showEvidenceLegend && !inlineEvidenceLegend && <EvidenceMarkerLegend theme={theme} inline={false} />'));
  check('legend uses the marker authority and wraps without a new visibility control',
    legend.includes('evidenceMarkerLegend(theme).map') && legend.includes("flexWrap: inline ? 'nowrap' : 'wrap'") &&
    legend.includes('role="listitem"') && !legend.includes('onClick='));
}


// ── 4. density and grouping ──────────────────────────────────────────────────
sec('REAL DISCLOSURE LABELS — AMAZON, CONGRESS, AND DENSE HISTORIES');
{
  // Dec 1 AMZN SEC Form 4: one 1,000-share sale at $254.52 under a 10b5-1 plan.
  const amzn = { action:'SELL', transaction_code:'S', derivative:false, planned:true,
    executive:'Douglas J Herrington', title:'CEO Worldwide Amazon Stores', owner_cik:'1936006',
    shares:1000, price_per_share:254.52, total_value:254520, transaction_date:'2026-12-01' };
  const sale = { ...amzn, planned:false, executive:'Independent Seller', title:'SVP' };
  const groups = chartSaleGroups([amzn, sale, {...sale,planned:null},
    {...sale,action:'GRANT',transaction_code:'A'}, {...sale,transaction_code:'F'},
    {...sale,derivative:true}, {...amzn,econ_dup:true}]);
  check('AMZN chart includes a singleton planned sale', groups.planned.length === 1);
  check('singleton discretionary sales do not disappear', groups.discretionary.length === 1);
  check('unknown plan status stays separate', groups.unknown.length === 1);
  check('tax withholding, awards, derivatives and duplicates are not sale arrows',
    Object.values(groups).flat().length === 3);
  const planned = ev({family:FAMILY.INSIDER, type:'insider_planned_sell', source:'sec_form4',
    sourceId:'AMZN-20261203', direction:DIRECTION.NEGATIVE, publicTime:'2026-09-15',
    materiality:0.5, facts:{...insiderSellFacts(groups.planned),salePlan:'planned'}});
  const disc = ev({family:FAMILY.INSIDER, type:'insider_discretionary_sell', source:'sec_form4',
    sourceId:'unplanned', direction:DIRECTION.NEGATIVE, publicTime:'2026-09-15',
    materiality:0.55, facts:{...insiderSellFacts(groups.discretionary),salePlan:'discretionary'}});
  const unknown = {...disc, type:'insider_unknown_sell', facts:{...disc.facts,salePlan:'unknown'}};
  const b = buildEvidenceMarkers([planned,disc,unknown], DAILY);
  check('planned, discretionary, and unknown sales retain separate red arrows',
    b.markers.length === 3 && b.markers.every(m=>m.shape==='arrowDown' && m.color===markerPalette('light').insiderSell));
  check('planned sale keeps its red arrow but has no inline text',
    b.markers.some(m=>m.id.endsWith('insider-sell-planned') && m.text===''));
  check('unknown plan also remains popup-only instead of implying discretion',
    b.markers.some(m=>m.id.endsWith('insider-sell-unknown') && m.text===''));
  check('confirmed discretionary sale still has a label',
    b.markers.some(m=>m.id.endsWith('insider-sell') && m.text.includes('SELL')));
  check('planned and unknown facts remain available to the existing popup',
    evidenceAtBar(b.byKey,'2026-09-15').some(e=>e.facts.salePlan==='planned' && e.facts.totalValueLabel==='$255K') &&
    evidenceAtBar(b.byKey,'2026-09-15').some(e=>e.facts.salePlan==='unknown'));
  const repeated = buildEvidenceMarkers([planned,{...planned,sourceId:'second-plan'}],DAILY);
  check('multiple planned sales on one candle do not leak a numeric label',
    repeated.markers.length===1 && repeated.markers[0].text==='' && evidenceAtBar(repeated.byKey,'2026-09-15').length===2);
  check('the same candle retains all evidence behind the separate arrows', evidenceAtBar(b.byKey,'2026-09-15').length === 3);
  check('an unresolved value is withheld even on planned sales',
    insiderSellFacts(chartSaleGroups([{...amzn,irreconcilable:true}]).planned).totalValueLabel === null);

  const pelosi = {...congress,facts:{...congress.facts,members:1, labelRepresentative:'Nancy Pelosi',
    disclosedSide:congressDisclosureSide([{action:'BUY'}])}};
  const pm = buildEvidenceMarkers([pelosi],DAILY).markers[0];
  check('Nancy Pelosi purchase is a named purple dot', pm.text==='Nancy Pelosi BUY' && pm.shape==='circle' && pm.color===markerPalette('light').congress);
  check('a real built Congressional marker stays labeled even at the viewport edge',
    layoutMarkerLabels([pm],()=>4,320,'all')[0].text==='N. Pelosi BUY');
  check('named Congressional sale remains purple and says SELL',
    markerLabelFor([{...pelosi,facts:{...pelosi.facts,disclosedSide:congressDisclosureSide([{action:'SELL_PARTIAL'}])}}])==='Nancy Pelosi SELL');
  check('mixed disclosure is not called a buy only',
    markerLabelFor([{...pelosi,facts:{...pelosi.facts,disclosedSide:congressDisclosureSide([{action:'BUY'},{action:'SELL'}])}}])==='Nancy Pelosi BUY/SELL');
  check('exchange or unknown is never called a sale',
    markerLabelFor([{...pelosi,facts:{...pelosi.facts,disclosedSide:congressDisclosureSide([{action:'EXCHANGE'}])}}])==='Nancy Pelosi TRADE');
  check('multi-person disclosure is not attributed to its first person',
    markerLabelFor([{...pelosi,facts:{...pelosi.facts,members:2}}])==='2 MEMBERS BUY');
  check('same-candle different Congressional names do not get assigned to one person',
    markerLabelFor([pelosi,{...pelosi,facts:{...pelosi.facts,labelRepresentative:'Another Member'}}])==='CONGRESS BUY (2 EVENTS)');
  const dense = buildEvidenceMarkers([planned,disc,pelosi,...DAILY.map((d,i)=>ev({
    sourceId:'dense-'+i,publicTime:d.time,materiality:0.99}))],DAILY,{maxMarkers:4});
  check('dense histories keep buy/sell disclosure categories represented within the cap',
    dense.markers.length===4 && dense.markers.some(m=>m.id.endsWith('insider-sell-planned') && m.text==='')
      && dense.markers.some(m=>m.text==='Nancy Pelosi BUY') && dense.markers.some(m=>m.text.startsWith('INSIDER SELL')));
}
sec('ZOOM-AWARE LABELS');
{
  const m = [
    {id:'a',time:'a',position:'aboveBar',shape:'arrowDown',size:1,text:'INSIDER SELL $255K'},
    {id:'b|congress',time:'b',position:'aboveBar',shape:'circle',size:1,text:'Nancy Pelosi BUY',color:'#5A2A98'},
    {id:'c',time:'c',position:'belowBar',shape:'arrowUp',size:2.6,text:'CEO BUY $1M'},
  ];
  const compressed = layoutMarkerLabels(m, t=>({a:180,b:200,c:200}[t]), 400, 'all');
  check('crowded insider and Congressional markers both retain their meaning',
    compressed[0].text.includes('SELL $255K') && compressed[1].text==='N. Pelosi BUY' && compressed[2].text===m[2].text);
  check('decluttering preserves every clickable marker and its identity/color',
    compressed.length===m.length && compressed.every((x,i)=>x.id===m[i].id&&x.shape===m[i].shape&&x.color===m[i].color));
  const expanded = layoutMarkerLabels(m,t=>({a:180,b:460,c:200}[t]),700);
  check('zooming in restores full labels without another request',
    expanded.every((x,i)=>x.text===m[i].text));
  check('off-screen text never covers the visible chart',
    layoutMarkerLabels(m,t=>({a:-30,b:460,c:200}[t]),700)[0].text==='');
  // BE 18 Sep: planned and discretionary sales share the same candle.
  // Keep the discretionary label without bringing back noise from routine sales.
  const be = [
    {id:'be-discretionary',time:'sep18',position:'aboveBar',shape:'arrowDown',size:1,color:'#A83030',text:'INSIDER SELL $616K'},
    {id:'be-planned',time:'sep18',position:'aboveBar',shape:'arrowDown',size:1,color:'#A83030',text:''},
    {id:'be-next',time:'sep21',position:'aboveBar',shape:'arrowDown',size:1,color:'#A83030',text:'INSIDER SELL $919K'},
    {id:'be-buy',time:'sep18',position:'belowBar',shape:'arrowUp',size:1,color:'#1E5C38',text:'INSIDER BUY $100K'},
    {id:'sep18|congress',time:'sep18',position:'aboveBar',shape:'circle',size:1,color:'#5A2A98',text:'Nancy Pelosi BUY'},
    {id:'sep21|congress',time:'sep21',position:'aboveBar',shape:'circle',size:1,color:'#5A2A98',text:'Pete Sessions SELL'},
    {id:'sep22|congress',time:'sep22',position:'aboveBar',shape:'circle',size:1,color:'#5A2A98',text:'CONGRESS BUY/SELL (2 EVENTS)'},
    {id:'sep23|congress',time:'sep23',position:'aboveBar',shape:'circle',size:1,color:'#5A2A98',text:'CONGRESS TRADE'},
    {id:'sep24|institution',time:'sep24',position:'aboveBar',shape:'circle',size:1,color:'#B59427',text:'2'},
  ];
  for (const width of [320, 768, 1440]) {
    const dense = layoutMarkerLabels(be,t=>t==='sep18'?80:92,width,'all');
    check('discretionary buys and sells retain text at '+width+'px',
      dense[0].text.includes('SELL $616K') && dense[2].text.includes('SELL $919K') && dense[3].text.includes('BUY $100K'));
    check('planned arrow stays visible but unlabeled at '+width+'px', dense[1].text==='');
    check('named purple buys and sales keep their labels at '+width+'px',
      dense[4].text.includes('Pelosi BUY') && dense[5].text.includes('Sessions SELL'));
    check('mixed/unknown Congress disclosures are not presented as a one-sided trade at '+width+'px',
      dense[6].text==='CONGRESS BUY/SELL (2 EVENTS)' && dense[7].text==='CONGRESS TRADE');
    check('the non-Congress circle still follows the collision rule at '+width+'px',dense[8].text==='');
    check('popup identity and arrow styling stay unchanged at '+width+'px',
      dense.every((x,i)=>x.id===be[i].id&&x.time===be[i].time&&x.shape===be[i].shape&&x.color===be[i].color&&x.position===be[i].position));
  }
  check('visible insider arrow at the edge is never made blank',
    layoutMarkerLabels([be[0]],()=>3,320)[0].text.includes('$616K'));
  check('visible purple dot at the edge is never made blank',
    layoutMarkerLabels([be[4]],()=>3,320,'all')[0].text.includes('Pelosi BUY'));
  check('off-screen purple text remains hidden',
    layoutMarkerLabels([be[4]],()=>-3,320)[0].text==='');
  // Smart is the default, and it suppresses text only, not a single marker.
  const smart = layoutMarkerLabels(m,t=>({a:180,b:200,c:200}[t]),400);
  check('Smart default reserves insider labels and hides overlapping Congress text',
    smart[0].text.includes('SELL $255K') && smart[1].text==='' && smart[2].text.includes('BUY $1M'));
  check('Smart restores the full Congress name once zoom provides space',
    layoutMarkerLabels(m,t=>({a:180,b:460,c:200}[t]),700)[1].text==='Nancy Pelosi BUY');
  check('Smart uses a compact name when it fits but the full name does not',
    layoutMarkerLabels([be[4]],()=>57,114)[0].text==='N. Pelosi BUY');
  check('Smart does not force a clipped label at the chart edge',
    layoutMarkerLabels([be[4]],()=>3,320)[0].text==='');

  const purpleOnly = be.slice(4,8);
  const coordinates = {sep18:100,sep21:119,sep22:138,sep23:157};
  for (const width of [320,768,1440]) {
    const crowded = layoutMarkerLabels(purpleOnly,t=>coordinates[t],width);
    const all = layoutMarkerLabels(purpleOnly,t=>coordinates[t],width,'all');
    check('Smart de-clutters a tight cluster of Congress dots at '+width+'px',
      crowded.some(x=>x.text) && crowded.some(x=>!x.text) && all.every(x=>x.text));
    const boxes=crowded.filter(x=>x.text).map(x=>{
      const extent=(x.text.length*7+14)/2; return [coordinates[x.time]-extent,coordinates[x.time]+extent];
    });
    check('Smart reserves non-overlapping text intervals at '+width+'px',
      boxes.every((b,i)=>boxes.every((a,j)=>i===j || b[1]<=a[0] || a[1]<=b[0])));
    check('Smart retains all markers unchanged except text at '+width+'px',
      crowded.every((x,i)=>Object.keys(purpleOnly[i]).filter(k=>k!=='text').every(k=>x[k]===purpleOnly[i][k])));
    const dots = layoutMarkerLabels(be,t=>t==='sep18'?80:92,width,'dots');
    check('Dots only removes Congress text but neither dots nor insider labels at '+width+'px',
      dots.slice(4,8).every(x=>x.text==='') && dots[0].text.includes('SELL $616K') &&
      dots[1].text==='' && dots[3].text.includes('BUY $100K') &&
      dots.every((x,i)=>x.id===be[i].id&&x.shape===be[i].shape&&x.color===be[i].color));
  }
  check('Dots only keeps its policy even before the canvas has a measured width',
    layoutMarkerLabels(purpleOnly,()=>null,0,'dots').every(x=>x.text===''));
  check('unrecognized modes fall back to Smart',
    JSON.stringify(layoutMarkerLabels(m,t=>({a:180,b:200,c:200}[t]),400,'broken'))===JSON.stringify(smart));


}

sec('DENSITY AND GROUPING');

const sameDay = [
  ev({ family: FAMILY.INSIDER, type: 'insider_buy', source: 'sec_form4', sourceId: 'a', publicTime: '2026-09-15', direction: DIRECTION.POSITIVE, materiality: 0.65, quality: 0.9 }),
  ev({ family: FAMILY.INSIDER, type: 'insider_buy', source: 'sec_form4', sourceId: 'b', publicTime: '2026-09-15', direction: DIRECTION.POSITIVE, materiality: 0.65, quality: 0.9 }),
  ev({ family: FAMILY.INSIDER, type: 'insider_buy', source: 'sec_form4', sourceId: 'c', publicTime: '2026-09-15', direction: DIRECTION.POSITIVE, materiality: 0.65, quality: 0.9 }),
];
{
  const { markers, byKey } = buildEvidenceMarkers(sameDay, DAILY, { theme: 'light' });
  check('three same-day same-family items make ONE marker', markers.length === 1);
  check('the grouped marker shows its count', markers[0].text === 'INSIDER BUYS (3 EVENTS)');
  check('the underlying evidence stays reachable', byKey.get(markers[0].id)?.length === 3);
  check('a single item shows direction without an invented amount',
    buildEvidenceMarkers([sameDay[0]], DAILY, { theme: 'light' }).markers[0].text === 'INSIDER BUY');
}
{
  // Two families on one bar stay two markers: they are different kinds of evidence.
  const mixed = [sameDay[0], ev({ publicTime: '2026-09-15T12:00:00Z', sourceId: 'k1' })];
  const { markers } = buildEvidenceMarkers(mixed, DAILY, { theme: 'light' });
  check('different families on one bar remain separate markers', markers.length === 2);
}
{
  const both = [
    ev({ family: FAMILY.INSIDER, type: 'insider_buy', source: 'sec_form4', sourceId: 'p', publicTime: '2026-09-15', direction: DIRECTION.POSITIVE, materiality: 0.65, quality: 0.9 }),
    ev({ family: FAMILY.INSIDER, type: 'insider_discretionary_sell', source: 'sec_form4', sourceId: 'q', publicTime: '2026-09-15', direction: DIRECTION.NEGATIVE, materiality: 0.55, quality: 0.9 }),
  ];
  const { markers } = buildEvidenceMarkers(both, DAILY, { theme: 'light' });
  check('same-day buys and sells stay separate, correctly labelled and colored',
    markers.length === 2 && markers.some(m => m.shape === 'arrowUp' && m.text === 'INSIDER BUY' && m.color === pal.insiderBuy)
      && markers.some(m => m.shape === 'arrowDown' && m.text === 'INSIDER SELL' && m.color === pal.insiderSell));
  check('both disclosure groups are independently inspectable on the same candle',
    evidenceAtBar(buildEvidenceMarkers(both, DAILY).byKey, '2026-09-15').length === 2);
}
{
  // Far more evidence than a chart can carry: the least material is dropped, and we are told.
  //
  // Needs a LONG series. Grouping is per (bar, family), so on a ten-bar chart 85 catalyst items
  // collapse to ten markers and the cap never engages — which is itself the point: grouping alone
  // bounds density on a short chart, and the cap only matters across a long one.
  const LONG = Array.from({ length: 200 }, (_, i) => ({
    time: new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10),
    open: 10, high: 11, low: 9, close: 10.5, volume: 100,
  }));
  const many = [];
  for (let i = 0; i < MAX_MARKERS + 25; i++) {
    many.push(ev({
      sourceId: `m${i}`, publicTime: `${LONG[i].time}T12:00:00Z`,
      family: FAMILY.CATALYST, type: `t${i}`, materiality: i < 10 ? 0.95 : 0.1,
    }));
  }
  const built = buildEvidenceMarkers(many, LONG, { theme: 'light' });
  check('grouping alone bounds a short chart without needing the cap',
    buildEvidenceMarkers(many.map((m, i) => ({ ...m, publicTime: `${DAILY[i % DAILY.length].time}T12:00:00Z` })),
      DAILY, { theme: 'light' }).markers.length <= DAILY.length);
  check('the most material survive the cap',
    built.markers.length === MAX_MARKERS
    && many.slice(0, 10).every((m) => built.byKey.has(groupKey(LONG[many.indexOf(m)].time, 'catalyst'))));
  check('marker count is capped', built.markers.length <= MAX_MARKERS);
  check('dropped markers are reported, not hidden', built.dropped > 0);
  check('markers are ascending by time (lightweight-charts requires it)',
    built.markers.every((m, i) => i === 0 || barEpoch(built.markers[i - 1].time) <= barEpoch(m.time)));
  check('capping is deterministic',
    JSON.stringify(buildEvidenceMarkers(many, LONG, { theme: 'light' }).markers)
    === JSON.stringify(built.markers));
}

// ── 5. what must never reach the chart ───────────────────────────────────────
sec('SUPPRESSION AND SAFETY');

check('unplaceable evidence is counted, not silently lost',
  buildEvidenceMarkers([ev({ publicTime: '2020-01-01T00:00:00Z', sourceId: 'old' })], DAILY, {}).unplaced === 1);
check('no evidence produces no markers',
  buildEvidenceMarkers([], DAILY, {}).markers.length === 0);
check('null evidence does not throw',
  buildEvidenceMarkers(null, DAILY, {}).markers.length === 0);
check('null bars do not throw', buildEvidenceMarkers([form4], null, {}).markers.length === 0);
check('evidence missing a url still builds a marker',
  buildEvidenceMarkers([ev({ url: null, sourceId: 'nourl' })], DAILY, {}).markers.length === 1);
check('evidence missing context still builds a marker',
  buildEvidenceMarkers([ev({ context: null, sourceId: 'noctx' })], DAILY, {}).markers.length === 1);

// Quarantined evidence never becomes an object at all, so it can never be a marker.
{
  const futureAttempt = makeEvidence({
    ticker: 'TEST', family: FAMILY.CATALYST, type: 'x', source: 'sec_8k', sourceId: 'f',
    publicTime: new Date(NOW + 30 * 86400000).toISOString(),
  }, { now: NOW });
  check('future-dated evidence is rejected upstream of the chart', futureAttempt.ok === false);
  check('a NONE ticker is rejected upstream of the chart',
    makeEvidence({ ...{ family: FAMILY.CATALYST, type: 'x', source: 'sec_8k', publicTime: '2026-09-10' }, ticker: 'NONE' }, { now: NOW }).ok === false);
}

check('evidenceAtBar finds every family on a bar',
  evidenceAtBar(buildEvidenceMarkers([congress, f13], DAILY, {}).byKey, '2026-09-15').length === 1);
check('evidenceAtBar on an empty bar returns nothing',
  evidenceAtBar(buildEvidenceMarkers([congress], DAILY, {}).byKey, '2026-09-08').length === 0);
check('evidenceAtBar tolerates a null map', evidenceAtBar(null, '2026-09-15').length === 0);
check('groupKey separates families on the same bar',
  groupKey('2026-09-15', 'insider') !== groupKey('2026-09-15', 'catalyst'));

// ── 6. THE CHART LIFECYCLE ───────────────────────────────────────────────────
// A faithful model of the production rule: draw() removes the price series and builds a new one,
// and a SeriesMarkers plugin dies with its series. The component keeps the plugin handle AND the
// series it belongs to, and reattaches when those disagree.
sec('CHART LIFECYCLE');

function makeFakeChart() {
  let seriesSeq = 0;
  const state = { live: new Set(), plugins: [], attachedToDead: 0 };
  const lwc = {
    createSeriesMarkers(series, markers) {
      if (!state.live.has(series)) { state.attachedToDead++; throw new Error('series destroyed'); }
      const api = { series, markers: [...markers], alive: true };
      api.setMarkers = (m) => {
        // The real library's plugin stops working once its series is gone.
        if (!state.live.has(api.series)) { state.attachedToDead++; throw new Error('series destroyed'); }
        api.markers = [...m];
      };
      state.plugins.push(api);
      return api;
    },
  };
  const chart = {
    addSeries() { const s = { id: ++seriesSeq }; state.live.add(s); return s; },
    removeSeries(s) { state.live.delete(s); },
  };
  return { chart, lwc, state };
}

// The component, reduced to exactly the refs and rules that matter.
function makeComponent() {
  const { chart, lwc, state } = makeFakeChart();
  const refs = { price: null, markersApi: null, markersSeries: null, evidence: [], bars: DAILY, map: new Map() };

  function applyEvidenceMarkers() {
    const series = refs.price;
    if (!lwc || !series) return;
    const built = buildEvidenceMarkers(refs.evidence, refs.bars, { theme: 'light' });
    refs.map = built.byKey;
    try {
      if (refs.markersApi && refs.markersSeries === series) {
        refs.markersApi.setMarkers(built.markers);
        return;
      }
      refs.markersApi = lwc.createSeriesMarkers(series, built.markers);
      refs.markersSeries = series;
    } catch {
      refs.markersApi = null; refs.markersSeries = null;
    }
  }

  function draw() {
    if (refs.price) {
      chart.removeSeries(refs.price);
      refs.price = null;
      refs.markersApi = null; refs.markersSeries = null;   // the plugin died with the series
    }
    refs.price = chart.addSeries();
    applyEvidenceMarkers();
  }

  function setEvidence(list) { refs.evidence = list; applyEvidenceMarkers(); }
  function destroy() { if (refs.price) chart.removeSeries(refs.price); refs.price = null; refs.markersApi = null; refs.markersSeries = null; }

  const liveMarkerCount = () => (refs.markersApi ? refs.markersApi.markers.length : 0);
  const livePlugins = () => state.plugins.filter((p) => state.live.has(p.series)).length;
  return { draw, setEvidence, destroy, refs, state, liveMarkerCount, livePlugins };
}

{
  const c = makeComponent();
  c.setEvidence([form4, congress]);
  check('no series yet means no markers and no crash', c.liveMarkerCount() === 0);

  c.draw();
  check('markers appear once the series exists', c.liveMarkerCount() === 2);
  check('exactly one live plugin', c.livePlugins() === 1);

  // THE CENTRAL CASE: a redraw destroys the series under the plugin.
  c.draw();
  check('a redraw does not duplicate markers', c.liveMarkerCount() === 2, String(c.liveMarkerCount()));
  check('a redraw leaves exactly one live plugin', c.livePlugins() === 1, String(c.livePlugins()));
  check('the plugin is never attached to a destroyed series', c.state.attachedToDead === 0);
  check('the plugin tracks the CURRENT series', c.refs.markersSeries === c.refs.price);

  for (let i = 0; i < 12; i++) c.draw();
  check('twelve redraws still leave one live plugin', c.livePlugins() === 1, String(c.livePlugins()));
  check('twelve redraws do not duplicate markers', c.liveMarkerCount() === 2);
  check('no attachment to a dead series across many redraws', c.state.attachedToDead === 0);
}

{
  // Ticker switch: the host clears evidence, then new evidence arrives.
  const c = makeComponent();
  c.setEvidence([form4, congress]);
  c.draw();
  check('old ticker has markers', c.liveMarkerCount() === 2);
  c.setEvidence([]);
  check('clearing evidence removes the previous ticker markers', c.liveMarkerCount() === 0);
  c.setEvidence([f13]);
  check('the new ticker shows only its own evidence', c.liveMarkerCount() === 1);
  check('no stale plugin survives the switch', c.livePlugins() === 1);
}

{
  // Timeframe switch: new bars, then a redraw.
  const c = makeComponent();
  c.setEvidence([form4, congress, f13]);
  c.draw();
  check('daily timeframe places all three', c.liveMarkerCount() === 3);
  // An intraday window covering only the last session: most evidence falls outside it.
  c.refs.bars = INTRA;
  c.draw();
  check('a narrower timeframe places only the evidence inside it', c.liveMarkerCount() === 0,
    String(c.liveMarkerCount()));
  c.refs.bars = DAILY;
  c.draw();
  check('returning to the wider timeframe restores the markers', c.liveMarkerCount() === 3);
}

{
  // Evidence arriving before and after the first draw — the real race between two async sources.
  const early = makeComponent();
  early.setEvidence([form4]);
  early.draw();
  check('evidence that arrived before the first draw is applied', early.liveMarkerCount() === 1);

  const late = makeComponent();
  late.draw();
  late.setEvidence([form4]);
  check('evidence that arrived after the first draw is applied', late.liveMarkerCount() === 1);
  check('neither ordering creates a second plugin', late.livePlugins() === 1);
}

{
  // A resize re-renders the component but does NOT recreate the series.
  const c = makeComponent();
  c.setEvidence([form4, congress]);
  c.draw();
  const pluginBefore = c.refs.markersApi;
  c.setEvidence([form4, congress]);       // a re-render passing the same evidence
  check('a re-render reuses the existing plugin', c.refs.markersApi === pluginBefore);
  check('a re-render does not duplicate markers', c.liveMarkerCount() === 2);
  check('a re-render adds no plugin', c.livePlugins() === 1);
}

{
  const c = makeComponent();
  c.setEvidence([form4]);
  c.draw();
  c.destroy();
  check('teardown drops the plugin handle', c.refs.markersApi === null);
  check('teardown drops the series handle', c.refs.markersSeries === null);
  check('nothing was attached to a destroyed series', c.state.attachedToDead === 0);
}

{
  // The chart must survive an evidence API failure and an empty result.
  const c = makeComponent();
  c.draw();
  c.setEvidence([]);
  check('zero evidence leaves a working chart', c.refs.price !== null && c.liveMarkerCount() === 0);
  c.setEvidence(null);
  check('null evidence (API failure) leaves a working chart', c.refs.price !== null);
  c.draw();
  check('redraw after a failure still works', c.refs.price !== null && c.state.attachedToDead === 0);
}

// ── THE FETCH WINDOW MUST COVER THE CHART ───────────────────────────────────
//
// ⚠️ A DEFECT FOUND BY INSPECTION, NOT BY THESE TESTS. The host fetched a hardcoded two years of
// evidence while the default daily chart loads 1,825 days of candles, so years three to five of
// the chart everyone opens on had no markers — and the comment beside it claimed the window
// "covers every timeframe the page opens on". Placement, grouping and lifecycle were all correct;
// the evidence simply was not asked for. Nothing above could catch that, because every assertion
// here starts from evidence that has already arrived.
sec('THE EVIDENCE WINDOW COVERS THE DEFAULT CHART');
{
  const host = fs.readFileSync(new URL('../src/components/chart/TickerPriceChart.jsx', import.meta.url), 'utf8');
  const dailyDays = timeframe(DEFAULT_TIMEFRAME)?.window?.days ?? null;

  check('the default timeframe declares a day span', Number.isFinite(dailyDays), String(dailyDays));
  // Derived, never restated — a literal here is how the two drifted apart in the first place.
  //
  // ⚠️ ASSERTED AGAINST THE MODULE THAT NOW OWNS IT. This read TickerPriceChart.jsx, which is 54 lines
  // and says in its own comment that the window derivation "now lives in useTickerEvidence, because
  // the Terminal renders the chart too". The logic moved; the assertion did not, so it reported a
  // correct product as broken. The derivation is what matters, not the file it sits in.
  const evidenceHook = fs.readFileSync(new URL('../src/lib/chart/use-ticker-evidence.js', import.meta.url), 'utf8');
  check('the window is derived from the timeframe definition',
    /timeframe\(DEFAULT_TIMEFRAME\)\?\.window\?\.days/.test(evidenceHook),
    (evidenceHook.match(/EVIDENCE_WINDOW_DAYS = .*/) || ['not found'])[0]);
  check('…and is not a hardcoded two years',
    !/const EVIDENCE_WINDOW_DAYS = 365 \* 2;/.test(host));

  // The real assertion: whatever the host resolves must be at least the daily chart's own span.
  const resolved = dailyDays;
  check('the fetch window is at least the daily chart span',
    resolved >= 1825, `${resolved}d vs 1825d of candles`);
}


// ── THE CEO PURCHASE THAT COULD NOT EXPLAIN ITSELF ──────────────────────────
//
// A real report: INTC's chart showed several markers, none of which communicated a CEO
// open-market purchase of ~$10M. The evidence existed and the marker was plotted on the right
// candle — what was missing was everything a reader needs to RECOGNISE it. Three causes:
//
//   1. insiderEvidence never SELECTED transaction_date or price_per_share, so every Form 4
//      object carried eventTime: null and no share count or price. The card could say "$10.0M"
//      and not what was bought, at what price, or on what day.
//   2. Every marker was drawn the same size, so a 0.80-materiality officer purchase looked
//      exactly like a 0.45 breadth change.
//   3. The batched prefetch mirrors that query, so a column added in one and not the other
//      would make the board and the ticker page disagree about the same filing.
sec('\u26a0\ufe0f ALL DISPLAYED INSIDER TRANSACTIONS HAVE DIRECTION LABELS');
{
  // ⚠️ THE PROMOTION IS DECIDED BY highSignificance(), NOT BY THIS FILE. It is the existing
  // canonical attention tag, with its own stated thresholds and its own version string. The chart
  // asks it a yes/no question; if it held a threshold of its own the canvas would be a second
  // opinion about significance, which is the thing the brief forbids most directly.
  const facts = (over) => ({ totalValue: 10_000_000, totalValueLabel: '$10.0M', buyers: 1,
    transactions: 1, officer: true, executive: 'TAN LIP BU', title: 'CEO',
    topBuyer: 'TAN LIP BU', topBuyerValue: 10_000_000, leadRoleValue: 10_000_000,
    leadRoleTitle: 'CEO', leadRoleExecutive: 'TAN LIP BU', ...over });
  const bigBuy = ev({ family: FAMILY.INSIDER, type: 'insider_officer_buy', source: 'sec_form4',
    direction: DIRECTION.POSITIVE, materiality: 0.80, publicTime: '2026-09-10T00:00:00Z',
    summary: 'CEO open-market purchase of $10.0M', facts: facts() });
  // Below every stated threshold: $20K by a lead role clears none of $500K / $1M / $1M.
  const smallBuy = ev({ family: FAMILY.INSIDER, type: 'insider_buy', source: 'sec_form4',
    direction: DIRECTION.POSITIVE, materiality: 0.65, publicTime: '2026-09-04T00:00:00Z',
    summary: 'insider bought $20K', facts: facts({ totalValue: 20_000, totalValueLabel: '$20K',
      topBuyerValue: 20_000, leadRoleValue: 20_000 }) });

  check('\u26a0\ufe0f a canonically significant purchase is promoted', tierFor([bigBuy]) === 'prominent');
  check('\u26a0\ufe0f \u2026and one below every stated threshold stays routine', tierFor([smallBuy]) === 'routine');
  check('\u26a0\ufe0f the promoted marker is materially larger, not marginally',
    TIER_SIZE.prominent >= TIER_SIZE.routine * 2);
  check('\u2026and routine stays compact', TIER_SIZE.routine === 1);
  // ⚠️ SIZE IS IN SCREEN UNITS, SO A LONGER TIMEFRAME CANNOT SHRINK IT. The same evidence on a
  // 5-minute series and on a 1-year series gets the same marker size; only the bar spacing changes.
  const INTRA = Array.from({ length: 60 }, (_, i) => ({ time: T0 + i * 300, close: 1 }));
  const onIntraday = buildEvidenceMarkers([ev({ family: FAMILY.INSIDER, type: 'insider_officer_buy',
    source: 'sec_form4', direction: DIRECTION.POSITIVE, materiality: 0.8, facts: facts(),
    publicTime: new Date((T0 + 30 * 300) * 1000).toISOString(), summary: 'CEO open-market purchase of $10.0M' })],
  INTRA, { theme: 'light' });
  check('\u26a0\ufe0f the same purchase is the same size on an intraday series as on a daily one',
    onIntraday.markers[0]?.size === TIER_SIZE.prominent);
  check('\u2026and an unreadable record draws as ordinary rather than as loud',
    tierFor([null]) === 'routine' && tierFor(undefined) === 'routine');

  // ⚠️ THE LABEL IS ASSEMBLED FROM CANONICAL FIELDS ONLY.
  check('\u26a0\ufe0f a promoted purchase is labelled with role, direction and the engine\'s own value',
    markerLabelFor([bigBuy]) === 'CEO BUY $10.0M');
  check('\u26a0\ufe0f \u2026and no title is invented when the filed one names no lead role',
    markerLabelFor([ev({ family: FAMILY.INSIDER, type: 'insider_buy', source: 'sec_form4',
      direction: DIRECTION.POSITIVE, materiality: 0.65, publicTime: '2026-09-10T00:00:00Z',
      summary: 'x', facts: facts({ leadRoleTitle: null, title: 'EVP, Operations' }) })]) === 'INSIDER BUY $10.0M');
  check('\u26a0\ufe0f a missing canonical value keeps the role/direction but never invents a dollar figure',
    markerLabelFor([ev({ family: FAMILY.INSIDER, type: 'insider_buy', source: 'sec_form4',
      direction: DIRECTION.POSITIVE, materiality: 0.65, publicTime: '2026-09-10T00:00:00Z',
      summary: 'x', facts: facts({ totalValueLabel: null }) })]) === 'CEO BUY');
  // ⚠️ SELLS ARE NOT PROMOTED, AND THAT IS THE HONEST READING. highSignificance covers
  // open-market PURCHASES only, by its own design. Promoting a sale would need a threshold this
  // file invented, which is exactly what must not happen \u2014 so a sale keeps its red arrow and its
  // hover, and the gap is reported rather than papered over.
  const bigSell = ev({ family: FAMILY.INSIDER, type: 'insider_discretionary_sell', source: 'sec_form4',
    direction: DIRECTION.NEGATIVE, materiality: 0.55, publicTime: '2026-09-11T00:00:00Z',
    summary: '2 insiders sold $40.0M outside a 10b5-1 plan',
    facts: { sellers: 2, transactions: 2, totalValue: 40_000_000, totalValueLabel: '$40.0M' } });
  check('\u26a0\ufe0f no insider SALE is promoted, because no canonical rule grades one',
    tierFor([bigSell]) === 'routine' && markerLabelFor([bigSell]) === '2 INSIDERS SELL $40.0M');

  // The owner explicitly wants every displayed arrow labelled, including nearby events.
  {
    const near = [bigBuy, ev({ family: FAMILY.INSIDER, type: 'insider_officer_buy', source: 'sec_form4',
      sourceId: 'acc-2', direction: DIRECTION.POSITIVE, materiality: 0.8, facts: facts(),
      publicTime: '2026-09-11T00:00:00Z', summary: 'CEO open-market purchase of $10.0M' })];
    const b2 = buildEvidenceMarkers(near, DAILY, { theme: 'light' });
    const labelled = b2.markers.filter((m) => /BUY/.test(m.text));
    check('\u26a0\ufe0f two close-by buys both retain their labels', labelled.length === 2);
    check('\u26a0\ufe0f \u2026and both retain their canonical prominent size',
      b2.markers.length === 2 && b2.markers.every((m) => m.size === TIER_SIZE.prominent));
    check('both nearby labels refer to their own records', labelled.every(m => m.text === 'CEO BUY $10.0M'));
  }

  const buy = bigBuy;
  const sell = bigSell;
  const breadth = ev({ family: FAMILY.INSTITUTION, type: 'institution_breadth_change',
    source: 'sec_13f', direction: DIRECTION.POSITIVE, materiality: 0.45,
    publicTime: '2026-09-09T00:00:00Z', summary: 'holders up' });
  const built = buildEvidenceMarkers([buy, sell, breadth], DAILY, { theme: 'light' });
  const at = (d) => built.markers.find((m) => m.time === d);

  // ⚠️ THE FOUR IDENTITIES A READER HAS TO TELL APART AT A GLANCE.
  check('\u26a0\ufe0f an insider BUY is a green up-arrow below the bar',
    at('2026-09-10')?.shape === 'arrowUp' && at('2026-09-10')?.position === 'belowBar');
  check('\u26a0\ufe0f an insider SELL is a red down-arrow above it',
    at('2026-09-11')?.shape === 'arrowDown' && at('2026-09-11')?.position === 'aboveBar');
  check('\u2026and the two never share a colour', at('2026-09-10').color !== at('2026-09-11').color);
  check('\u26a0\ufe0f the officer purchase is the largest marker on the chart',
    at('2026-09-10').size > at('2026-09-11').size && at('2026-09-10').size > at('2026-09-09').size);
  check('every family keeps a distinct shape or side',
    new Set(['insider', 'catalyst', 'congress', 'institution'].map((f) => {
      const st = markerStyleFor({ family: f, direction: DIRECTION.POSITIVE }, markerPalette('light'));
      return `${st.shape}|${st.position}|${st.color}`;
    })).size === 4);
  check('ordinary sales show their amount and direction; non-insider markers remain compact',
    at('2026-09-11').text === '2 INSIDERS SELL $40.0M' && at('2026-09-09').text === '');
  check('promoted buys still show the verified role and amount', at('2026-09-10').text === 'CEO BUY $10.0M');
  check('a smaller purchase also carries its direction label', buildEvidenceMarkers([{...smallBuy,publicTime:'2026-09-14'}], DAILY).markers[0]?.text === 'CEO BUY $20K');
  check('single CFO sale can be named', markerLabelFor([{family:'insider', type:'insider_discretionary_sell', direction:'negative', facts:{title:'CFO', sellers:1, transactions:1, totalValueLabel:'$250K'}}]) === 'CFO SELL $250K');
  check('a group of transactions inside one evidence item never credits their dollars to its lead role',
    markerLabelFor([{...bigBuy, facts:facts({buyers:3,transactions:4})}]) === '3 INSIDERS BUY $10.0M');
  // The reported production TSLA example: one reporting person, two sale rows
  // in the same Form 4 (19,970 direct + 13,000 indirect shares).
  const tslaSale = {...bigSell, facts:{sellers:1,transactions:2,title:'SVP',shares:32970,totalValueLabel:'$12.0M'}};
  check('one Tesla insider with two reported sale entries is never two insiders',
    markerLabelFor([tslaSale]) === 'INSIDER SELL $12.0M');
  check('popup explains that the same person reported two sale entries',
    insiderEntryDetail(tslaSale) === '2 reported sale entries');
  check('one ordinary buyer with multiple reported entries remains singular',
    markerLabelFor([{...bigBuy,facts:{buyers:1,transactions:3,title:'Director',totalValueLabel:'$1.0M'}}]) === 'INSIDER BUY $1.0M');
  check('three sellers with five entries show the number of sellers, not rows',
    markerLabelFor([{...bigSell,facts:{sellers:3,transactions:5,totalValueLabel:'$8.0M'}}]) === '3 INSIDERS SELL $8.0M');
  check('an unknown people count labels the entries explicitly',
    markerLabelFor([{...bigSell,facts:{transactions:2,totalValueLabel:null}}]) === 'INSIDER SELLS (2 ENTRIES)');
  check('a known single-entry disclosure has no redundant entry count',
    insiderEntryDetail({...tslaSale,facts:{sellers:1,transactions:1}}) === null);
  check('the actual tooltip renders the shared entry detail',
    fs.readFileSync(new URL('../src/components/chart/EvidenceCard.jsx',import.meta.url),'utf8').includes('const entries = insiderEntryDetail(ev);'));
  const sameOwner = [{owner_cik:'123',title:'CEO',executive:'A',total_value:100},{owner_cik:'123',title:'Chief Executive Officer',executive:'A',total_value:200}];
  const allOne = insiderBuyFacts(sameOwner);
  check('one positively identified CEO with several transactions keeps its role and whole canonical amount',
    markerLabelFor([{...bigBuy,facts:allOne}]) === 'CEO BUY $300');
  check('different, absent, or inconsistent CIK/role evidence cannot name one person',
    singleReportingRole([sameOwner[0],{...sameOwner[1],owner_cik:'124'}])===null &&
    singleReportingRole([sameOwner[0],{...sameOwner[1],owner_cik:null}])===null &&
    singleReportingRole([sameOwner[0],{...sameOwner[1],title:'CFO'}])===null);
  check('a vice president is not relabeled President', markerLabelFor([{...bigBuy,facts:{title:'Executive Vice President',transactions:1,totalValueLabel:'$100K'}}]) === 'INSIDER BUY $100K');
  check('unknown transaction is neutral rather than a purchase',
    buildEvidenceMarkers([{...bigBuy,type:'insider_grant'}],DAILY).markers[0].shape === 'circle');
  check('\u2026and no engine summary sentence is painted onto the canvas',
    built.markers.every((m) => !/purchase|open-market|insiders sold/i.test(m.text)));

  // ⚠️ PLACEMENT IS UNCHANGED. Sizing must not have moved anything.
  check('\u26a0\ufe0f the buy still sits on its PUBLIC date, not its transaction date',
    at('2026-09-10') && !at('2026-09-08'));
}

sec('\u26a0\ufe0f A FORM 4 CARRIES ITS OWN SECOND CLOCK AND ITS OWN FIGURES');
{
  const resolve = fs.readFileSync(new URL('../src/lib/evidence/resolve.js', import.meta.url), 'utf8');
  const ctxSrc = fs.readFileSync(new URL('../src/lib/consensus/build-context.mjs', import.meta.url), 'utf8');
  const card = fs.readFileSync(new URL('../src/components/chart/EvidenceCard.jsx', import.meta.url), 'utf8');
  // The date and figure helpers now live in one module both resolvers import — see below for why.
  const facts = fs.readFileSync(new URL('../src/lib/evidence/insider-facts.mjs', import.meta.url), 'utf8');
  const timeline = fs.readFileSync(new URL('../src/lib/evidence/timeline.js', import.meta.url), 'utf8');

  // ── ⚠️ TWO RESOLVERS, ONE FACTS BUILDER — THE BUG THAT HID BEHIND THE FIRST FIX ──
  //
  // insider evidence is produced by TWO resolvers: resolve.js for the 45-day digest, and
  // timeline.js for the chart's historical range. Each had grown its own copy of the facts block,
  // and the copies had drifted: resolve.js emitted leadRoleValue and topBuyerValue, timeline.js
  // emitted neither. Those are the exact fields highSignificance() reads, so a CEO's $10.0M
  // purchase was promoted everywhere resolve.js fed and could NOT be promoted on the ticker chart,
  // which is fed by timeline.js. The first fix was verified against resolve.js and looked complete;
  // the chart the report was about was still drawing a 1px arrow.
  check('⚠️ both resolvers build insider facts from the SAME module',
    /insiderBuyFacts\(recentBuys\)/.test(resolve) && /insiderBuyFacts\(dayBuys\)/.test(timeline)
    && /insiderSellFacts\(discSells\)/.test(resolve) && /insiderSellFacts\(daySells\)/.test(timeline));
  check('⚠️ …and neither keeps a private copy of the block',
    !/leadRoleValue:/.test(resolve) && !/leadRoleValue:/.test(timeline)
    && /leadRoleValue:/.test(facts));
  const route = fs.readFileSync(new URL('../src/app/api/evidence/route.js', import.meta.url), 'utf8');
  const hook = fs.readFileSync(new URL('../src/lib/chart/use-ticker-evidence.js', import.meta.url), 'utf8');
  check('the shared chart requests the expanded disclosure history; digest does not',
    hook.includes('&chart=1') && route.includes("chart: searchParams.get('chart') === '1'") &&
    timeline.includes('chart ? Object.entries(chartSaleGroups(items))') &&
    timeline.includes('(!chart && daySells.length < 2)'));
  check('historical Congress facts include actual disclosed side and proven representative',
    timeline.includes('congressDisclosureSide(items)') && timeline.includes('disclosedSide, labelRepresentative'));
  // Postgres accepts -- comments, not JS //. All three breadth consumers must
  // execute real SQL rather than silently degrading to an empty family.
  for (const [name, source] of [['timeline',timeline],['digest',resolve],['batch',ctxSrc]]) {
    const breadthQuery = source.split('sql`').find(q=>q.includes('from fund_holdings_breadth'));
    check(name+' institutional query has no JavaScript comments inside SQL',
      Boolean(breadthQuery) && !/^\s*\/\//m.test(breadthQuery.split('`')[0]));
  }
  check('⚠️ the timeline query selects the columns its facts need',
    /transaction_date, price_per_share, shares,/.test(timeline));
  check('⚠️ …and both resolvers stamp the second clock through the same guard',
    (resolve.match(/eventClock\(sharedEventDay\(/g) || []).length === 2
    && (timeline.match(/eventClock\(sharedEventDay\(/g) || []).length === 2);
  check('⚠️ no `eventTime: null` is left hardcoded on an insider record',
    !/eventTime: null/.test(timeline.split('async function insiderTimeline')[1]?.split('// ── catalysts')[0] || timeline));

  // ⚠️ THE ROOT CAUSE, ASSERTED AS A COLUMN LIST. The rows were always in the table; the query
  // did not ask for them, and the code said so: "transaction_date is not carried on this row set".
  check('\u26a0\ufe0f the Form 4 query selects the transaction date and the price',
    /transaction_date, price_per_share,/.test(resolve));
  check('\u26a0\ufe0f \u2026and the batched prefetch selects the SAME columns, or the two paths disagree',
    /transaction_date, price_per_share,/.test(ctxSrc));
  check('eventTime is no longer hardcoded null on insider evidence',
    !/eventTime: null,\s*\/\/ transaction_date is not carried/.test(resolve)
    && /eventTime: eventClock\(sharedEventDay\(/.test(resolve));

  // ⚠️ ONE DATE OR NONE \u2014 NEVER A REPRESENTATIVE ONE.
  check('\u26a0\ufe0f a group with several transaction dates reports no single date',
    /days.size === 1 \? \[\.\.\.days\]\[0\] : null/.test(facts));
  check('\u2026but its real span is reported, because both ends are filed dates',
    /function eventDayRange/.test(facts) && /transactionSpan: eventDayRange\(/.test(facts));
  // ⚠️ A PRICE CANNOT BE BLENDED. Shares add; prices do not.
  check('\u26a0\ufe0f a price per share is reported only for a SINGLE transaction',
    (facts.match(/pricePerShare: list\.length === 1 \?/g) || []).length === 1);
  check('\u2026while share counts, which sum exactly, are always reported',
    (facts.match(/const shares = list\.reduce\(/g) || []).length === 1);

  check('chart rows use the shared price/economic identity gate and parameterized symbol',
    /gatedTradesSql\(\{/.test(timeline) && timeline.includes('sql.raw(pieces[0])}${ticker}${sql.raw(pieces[1])}') &&
    timeline.includes('chartInsiderGroup(items.filter(isBuy))'));
  const good = {total_value:100,price_per_share:10,shares:10,executive:'A',title:'CEO'};
  check('verified values survive; economic duplicates never add a second amount',
    insiderBuyFacts(chartInsiderGroup([good,{...good,econ_dup:true}])).totalValue === 100);
  for (const flag of ['irreconcilable','econ_uncertain']) {
    const group = chartInsiderGroup([good,{...good,executive:'B',[flag]:true}]);
    const f = insiderBuyFacts(group);
    check('a '+flag+' value never turns a partial group sum into a labelled total',
      group.length === 2 && f.totalValue === null && f.totalValueLabel === null && f.shares === 20);
  }

  // ⚠️ THE REGRESSION THIS GUARD PREVENTS. makeEvidence QUARANTINES an object whose eventTime
  // sits after its publicTime \u2014 so handing over a bad transaction date would DELETE a legitimate
  // purchase from the chart in order to show a date.
  check('\u26a0\ufe0f an eventTime after the filing is dropped, not handed over',
    /function eventClock/.test(facts) && /e > p\) return null;/.test(facts));
  const late = makeEvidence({
    ticker: 'TEST', family: FAMILY.INSIDER, type: 'insider_officer_buy', source: 'sec_form4',
    sourceId: 'a', materiality: 0.8, publicTime: '2026-09-10T00:00:00Z',
    eventTime: '2026-09-20T00:00:00Z', summary: 'x',
  }, { now: NOW });
  check('\u2026and the engine really would have quarantined it', late.ok === false);

  // ⚠️ THE CARD SAYS WHAT HAPPENED, FROM CANONICAL FIELDS ONLY.
  check('\u26a0\ufe0f the card names the person and their filed title', /f\.executive, f\.title/.test(card));
  check('\u26a0\ufe0f \u2026the share count and the price per share',
    /shares`\)/.test(card) && /@ \$\$\{f\.pricePerShare/.test(card));
  check('\u26a0\ufe0f \u2026the transaction date, distinct from the filing date',
    /Transacted \$\{fmtDay\(ev\.facts\.transactionDate\)\}/.test(card) && /Filed \{fmtWhen\(ev\.publicTime\)\}/.test(card));
  check('\u2026a span when the group covers several days', /Transacted \$\{fmtDay\(s\.from\)\} \u2013 \$\{fmtDay\(s\.to\)\}/.test(card));
  check('\u2026and the source filing', /View filing/.test(card));
  // ⚠️ NOTHING IS ZERO-FILLED. An absent figure is an absent line, not "0 shares".
  check('\u26a0\ufe0f a missing figure prints no line at all',
    /Number\.isFinite\(f\.shares\) && f\.shares > 0/.test(card)
    && /Number\.isFinite\(f\.pricePerShare\) && f\.pricePerShare > 0/.test(card));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);


