import assert from 'node:assert/strict';
import {distributionInventory,competitorEvidence} from './lib/distribution-evidence.mjs';
const origin='https://www.catalystpit.com';
const inputs=[...Array.from({length:12758},(_,i)=>origin+'/ticker/Q'+i),origin+'/',origin+'/learn/what-is-the-stock-market',origin+'/research/stocks/A',origin+'/ticker/ABC/insiders',origin+'/catalysts/0000000123-26-000001',origin+'/research/industries/test'];
const rows=distributionInventory([...inputs,inputs[0],origin+'/account',origin+'/api/abc',origin+'/ticker/ABC?q=1',origin+'/ticker/ABC#x','https://evil.example/'],origin);
assert.equal(rows.length,inputs.length);
for(const row of rows)for(const [source,link] of Object.entries(row.links)){
 const u=new URL(link);assert.equal(u.searchParams.get('utm_source'),source);assert.equal(u.searchParams.get('utm_medium'),'social');u.search='';assert.equal(u.href,row.url);
}
const date='2026-12-26T00:00:00Z';
const r=(platform,query,outcome,citedUrls=[])=>({platform,query,outcome,citedUrls,observedAt:date,expectedTickerUrl:origin+'/ticker/ABC'});
const out=competitorEvidence([{results:[r('chatgpt','a','not-cited',['https://www.sec.gov/a','https://sec.gov/b','https://example.com/a']),r('chatgpt','b','cited',[origin+'/ticker/ABC','https://sec.gov/c']),r('chatgpt','c','not-tested'),r('claude','a','not-tested')]}],origin);
assert.equal(out[0].tested,2);assert.equal(out[0].cited,1);assert.equal(out[0].planned,3);assert.equal(out[0].domains[0].observations,2);assert.equal(out[0].gaps.length,1);assert.equal(out[1].tested,0);assert.equal(out[1].gaps.length,0);
assert.throws(()=>competitorEvidence([{results:[r('chatgpt','a','cited')]}],origin));
assert.throws(()=>competitorEvidence([{results:[r('chatgpt','a','not-tested'),r('chatgpt','a','not-tested')]}],origin));
console.log('PASS: '+rows.length+' distinct fixture destinations, five links each; per-provider source deduplication, untested separation, mismatch refusal');
import {weeklyPurchaseWidget,purchaseWidgetEmbed} from '../src/lib/seo/weekly-purchase-widget.mjs';
const canonical=p=>origin+p;
const weekly={from:'2026-12-16',to:'2026-12-22',symbols:100,rankedSymbols:85,rows:[{ticker:'AAA',value:100,private:'secret'},{ticker:'BRK.B',value:1000},{ticker:'ZZZ',value:500}]};
const graphic=weeklyPurchaseWidget(weekly,canonical);
assert(graphic.includes('BRK.B: $1,000.00'));assert(graphic.indexOf('BRK.B:')<graphic.indexOf('AAA:'));assert(!graphic.includes('secret'));
assert(graphic.includes('filing date, not transaction date'));
assert(purchaseWidgetEmbed(canonical).includes('/weekly-purchases.svg'));
assert.equal(weeklyPurchaseWidget({...weekly,from:'2026-12-15'},canonical),null);
assert.equal(weeklyPurchaseWidget({...weekly,rows:[{ticker:'<script>',value:100}]},canonical),null);
assert.equal(weeklyPurchaseWidget({...weekly,rows:[]},canonical),null);
assert.equal(weeklyPurchaseWidget({...weekly,rows:[weekly.rows[0],weekly.rows[0]]},canonical),null);
console.log('PASS: weekly graphic date window, ranking, exact amounts, source link, duplicate/malformed/empty refusal');
