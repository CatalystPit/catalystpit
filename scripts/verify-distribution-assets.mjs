import assert from 'node:assert/strict';
import fs from 'node:fs';
import { disclosureCards,issuerActivity,issuerActivityCsv,issuerActivitySchema,issuerActivityWidget,widgetEmbed } from '../src/lib/seo/distribution-assets.mjs';
import { filingDataset } from '../src/lib/seo/growth-assets.mjs';
import { publicInsiderActivity } from '../src/lib/seo/market-intelligence.mjs';
import { stockAnswers } from '../src/lib/seo/stock-answers.mjs';
const canonical=p=>'https://www.catalystpit.com'+p;
const forms=['BRK.B','CFTR-PRA','AAPU','ABNFX','MTNB','A','ALL','ON','PHXE.P'];
const symbols=[...forms,...Array.from({length:12502},(_,i)=>'Q'+i.toString(36).toUpperCase())];
for(const symbol of symbols){
  const cards=disclosureCards(symbol,[]);
  assert.equal(cards[0].id,'research');assert(cards.some(c=>c.id==='market-moves'));assert(cards.some(c=>c.id==='earnings-calendar'));
}
for(const s of ['BRK-B','NULL','aapl','ZZ..Z','<script>',''])assert.equal(disclosureCards(s,[]).length,0);
const source='https://www.sec.gov/Archives/edgar/data/123/000000012326000001/document.htm';
const answers=stockAnswers({symbol:'ABC',identity:{companyName:'Test Company'},market:{asOf:'2026-12-22',lastClose:217.125},insiders:{window:{windowDays:180,trades:1,buys:1,sells:0,latestFilingDate:'2026-12-22',netValue:923456789},recent:[]},institutions:{holders:2,shares:12,asOfQuarter:'2026-09-30'}});
const out=disclosureCards('ABC',answers);
assert(out.some(c=>c.id==='insider-trading'));assert(out.some(c=>c.id==='institutional'));
assert(!JSON.stringify(out).includes('217.125'));assert(!JSON.stringify(out).includes('923456789'));
assert(!out.some(c=>c.id==='last-close'||c.id==='price-move'||c.id==='news'));
const row=(i,symbol,filedAt,company='Verified company')=>{
  const n=String(i).padStart(6,'0'),accession='0000000123-26-'+n;
  return {accession,symbol,company,filedAt,reportDate:filedAt.slice(0,10),
    source:'https://www.sec.gov/Archives/edgar/data/123/000000012326'+n+'/document.htm',
    path:'/catalysts/'+accession,topics:[{code:'2.02',label:'Results'}]};
};
const rows=[...symbols.map((s,i)=>row(i+1,s,'2026-12-22T15:00:00Z')),row(20000,'MTNB','2026-12-23T15:00:00Z','=Formula'),row(20001,'OLD','2026-12-16T14:59:59Z'),row(20002,'EDGE','2026-12-16T15:00:00Z')];
rows.push(rows[0],{...row(20003,'FAKE','2026-12-23T15:00:00Z'),source:'https://example.com/'});
const d=filingDataset(rows);
const report=issuerActivity(d);
assert.equal(report.rows.length,symbols.length+1);assert.equal(report.rows.find(r=>r.symbol==='MTNB').filings,2);
assert(!report.rows.some(r=>r.symbol==='OLD'||r.symbol==='FAKE'));
assert.equal(report.from,'2026-12-16T15:00:00.000Z');assert.equal(report.to,'2026-12-23T15:00:00.000Z');
const csv=issuerActivityCsv(report);assert.equal(csv.trimEnd().split('\r\n').length,symbols.length+2);
assert(csv.includes('https://www.sec.gov/Archives/edgar/data/123/'));assert(!csv.includes('example.com'));
const svg=issuerActivityWidget(report,canonical);assert(svg.startsWith('<svg'));assert(svg.includes('MTNB: 2 verified accessions'));assert(svg.includes('observed catalog, not all filings'));assert(!svg.includes('script'));
assert(widgetEmbed(canonical).includes('https://www.catalystpit.com/research/data/issuer-activity.svg'));
assert.equal(issuerActivitySchema(report,canonical).temporalCoverage,report.from+'/'+report.to);
assert.equal(issuerActivity(null),null);assert.equal(issuerActivityCsv(null),null);assert.equal(issuerActivityWidget(null,canonical),null);
const side={lines:2,companies:1,reconciledLines:1,reconciledValue:100,unpricedLines:1,irreconcilableLines:0,valueWithheld:98654321};
const raw={day:'2026-12-22',buys:side,sells:side,weekly:{from:'2026-12-16',to:'2026-12-22',symbols:100,rankedSymbols:85,rows:[{ticker:'MTNB',lines:3,reconciled:2,value:1000,filing_url:source,rawPrivate:'NO_LEAK'},{ticker:'ABC',value:null},{ticker:'BAD',lines:1,reconciled:1,value:500,filing_url:'https://fake.example/'}]}};
const publicView=publicInsiderActivity(raw);
assert.equal(publicView.weekly.rows.length,2);assert.equal(publicView.weekly.rows[1].filingUrl,null);
assert.equal(publicView.weekly.symbols,100);assert.equal(publicView.weekly.rows[0].reconciled,2);
assert(!JSON.stringify(publicView).includes('NO_LEAK'));assert(!JSON.stringify(publicView).includes('98654321'));
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('src/lib/insider-queries.mjs');
assert(sql.includes("where visible and action = 'BUY'"));assert(sql.includes('from deduped'));assert(sql.includes('group by ticker'));assert(sql.includes('order by value desc, ticker limit 15'));
const server=read('src/lib/seo/market-intelligence.server.mjs');assert(server.includes('includeWeek:true'));assert(server.includes("cachedInsiders(eodCutoffIso('guest'))"));assert(server.includes("sort:'buys'"));
const congress=read('src/lib/congress-overview.js');assert(congress.includes("sort === 'buys' ? sql"));
const client=read('src/app/research/DisclosureCard.jsx');assert(client.includes('canvas.toBlob'));assert(!client.includes('fetch('));
for(const ext of ['csv','svg']){
  const route=read('src/app/research/data/issuer-activity.'+ext+'/route.js');
  assert(route.includes('readFilingDataset()'));assert(route.includes('status:503'));assert(route.includes('no-store'));
}
console.log('PASS: '+symbols.length+' security graphics, full-universe SEC activity export, source-backed widget, guest-safe weekly projection and cached discovery');
