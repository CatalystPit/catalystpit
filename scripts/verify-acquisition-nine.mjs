import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stockFeed,stockFeedPath,weeklyReportSvg} from '../src/lib/seo/acquisition-nine.mjs';
import {marketIntelligence} from '../src/lib/seo/market-intelligence.mjs';
import {FILING_STORIES} from '../src/lib/research/filing-stories.mjs';
const canonical=p=>'https://www.catalystpit.com'+p;
const symbols=['A','ALL','ON','BRK.B','CFTR-PRA','ABNFX','PHXE.P','MTNB',...Array.from({length:12502},(_,i)=>'Q'+i.toString(36).toUpperCase())];
if(process.argv[2]){
  const sitemap=readFileSync(process.argv[2],'utf8');
  const actual=[...sitemap.matchAll(/<loc>https:\/\/www\.catalystpit\.com\/ticker\/([^/<]+)<\/loc>/g)].map(m=>decodeURIComponent(m[1]));
  assert(actual.length>12000);symbols.push(...actual);
}
for(const s of new Set(symbols)){
  assert.equal(stockFeedPath(s),'/ticker/'+s+'/feed.xml');
  const feed=stockFeed({symbol:s},canonical);
  assert(feed.startsWith('<?xml'));assert(feed.includes(canonical(stockFeedPath(s))));assert(!feed.includes('<item>'));
}
assert.equal(stockFeedPath('BRK-B'),'/ticker/BRK.B/feed.xml');
for(const s of ['NULL','!!!','Q..Q','','<script>','TOOLONGSYMBOL'])assert.equal(stockFeedPath(s),null);
const url='https://www.sec.gov/Archives/edgar/data/123/000000012326000001/primary_doc.htm';
const insider='https://www.sec.gov/Archives/edgar/data/123/000000012326000002/xslF345X06/primary_doc.xml';
const view={symbol:'MTNB',market:{lastClose:12345678},insiders:{recent:[{filingUrl:insider,person:'NO_PERSON',filedDate:'2026-12-22',value:987654321},{filingUrl:insider,filedDate:'2026-12-22'}]},filings:{recent:[{filingUrl:url,filedAt:'2026-12-23T15:00:00Z',items:['2.02','2.02','<script>']},{filingUrl:url,filedAt:'2026-12-23T15:00:00Z'},{filingUrl:'https://example.com',filedAt:'2026-12-22'},{filingUrl:url.replace('000001','000003'),filedAt:'2026-02-30'}]}};
const feed=stockFeed(view,canonical);
assert.equal((feed.match(/<item>/g)||[]).length,2);
assert(feed.indexOf('Form 8-K')<feed.indexOf('Form 4 filed'));
assert(feed.includes('sec:0000000123-26-000002'));
assert(feed.includes('SEC items 2.02'));
for(const disallowed of ['987654321','12345678','NO_PERSON','example.com','<script>'])assert(!feed.includes(disallowed));
const row=(i,symbol,date)=>({accession:'0000000123-26-'+String(i).padStart(6,'0'),symbol,filedAt:date,topics:[{code:'2.02',label:'Results'}],source:url});
const report=marketIntelligence([row(1,'ABC','2026-12-23T12:00:00Z'),row(2,'XYZ','2026-12-20T12:00:00Z'),row(3,'ABC','2026-12-13T12:00:00Z'),row(4,'TODAY','2026-12-24T12:00:00Z')],Date.parse('2026-12-24T18:00:00Z'));
const svg=weeklyReportSvg(report,canonical);
assert(svg.includes('2 filings · 2 distinct stock symbols'));assert(svg.includes('1 filings · 1 distinct stock symbols'));
assert(svg.includes('2026-12-17 to 2026-12-23'));assert(!svg.includes('TODAY'));
assert.equal(weeklyReportSvg(null,canonical),null);
const story=FILING_STORIES.find(s=>s.slug==='united-bancorp-repeat-insider-purchases-december-2026');
const rows=story.table.rows.slice(0,-1);
const sum=i=>rows.reduce((n,r)=>n+Number(r[i].replaceAll(',','')),0);
assert.equal(sum(1),10228);assert.equal(sum(2),10534);
assert.equal(sum(1)*1493+sum(2)*1475,30808054);
assert(story.answer.includes('$308,080.54'));
console.log('PASS: '+new Set(symbols).size+' stock RSS paths, deduplication, raw-source validation, guest-safe projection, weekly chart and article arithmetic');
