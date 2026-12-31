import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildDirectory} from '../src/lib/seo/universe-research.mjs';
import {alphabeticalDirectory,filingDataset,filingCsv,filingChart,datasetSchema} from '../src/lib/seo/growth-assets.mjs';
import {collectEventDossiers} from '../src/lib/seo/catalyst-evidence.mjs';
import {tickerDescription} from '../src/lib/ticker-seo-meta.mjs';
import {performanceExport,pairedOpportunities,searchComparison,serpObservations,crawlReport,analyticsReport,engineSummary,referringDomains,renderOps} from './lib/growth-ops.mjs';
const origin='https://www.catalystpit.com',canonical=p=>origin+p;
const symbols=Array.from({length:12500},(_,i)=>String.fromCharCode(65+i%26)+String(Math.floor(i/26)).padStart(4,'0'));
const names=symbols.slice(0,7000).map((ticker,i)=>({ticker,name:'Example Company '+i,asset_type:'Stock',sector:i%2?'Technology':'Financials',industry:'Industry '+i%19}));
names.push({ticker:'UNLISTED',name:'Unclassified Company',asset_type:'Stock'});
const all=alphabeticalDirectory(buildDirectory(names,symbols),[...symbols,'BRK.B','BRK-B','!!!']);
assert.equal(all.total,12502);
assert.equal(all.indexable,12501);
assert.equal(all.groups.length,26);
const flat=all.groups.flatMap(g=>g.stocks);
assert.equal(new Set(flat.map(s=>s.href)).size,12502);
assert.ok(flat.find(s=>s.symbol==='UNLISTED'&&!s.indexable));
assert.ok(flat.find(s=>s.symbol===symbols.at(-1)&&s.indexable));
assert.ok(flat.every(s=>s.href.startsWith('/ticker/')));
for(let i=0;i<7000;i++){
  const view={symbol:symbols[i],identity:{companyName:names[i].name,assetType:'Stock'},market:{asOf:'2026-12-22',lastClose:12.34},coverage:{market:1,insiders:1}};
  const desc=tickerDescription(view);
  assert.ok(desc.includes('last close $12.34 (2026-12-22)'));
  assert.ok(desc.includes('Form 4 insider trades')&&desc.length<=158);
  assert.ok(!tickerDescription({...view,market:{asOf:null,lastClose:12.34}}).includes('$12.34'));
}
console.log('ok 12,500 security universe + aliases + unclassified; 7,000 dated snippets, full evidence');
const now=Date.parse('2026-12-23T12:00:00Z');
function filing(i,cik,code,day=22){
  const accession=String(cik).padStart(10,'0')+'-26-'+String(i).padStart(6,'0');
  return {accession,ticker:symbols[i],company:i===0?'=Example Holdings':'Issuer '+i,cik:String(cik),items:code,material:true,primary_doc_url:'https://www.sec.gov/Archives/edgar/data/'+cik+'/'+accession.replaceAll('-','')+'/filing.htm',report_date:'2026-12-'+day,filed_at:'2026-12-'+day+'T10:00:00Z'};
}
const f=[filing(0,100,'2.02, 5.02'),filing(1,101,'2.02'),filing(2,102,'1.01',21),filing(3,100,'5.02'),filing(1,101,'2.02'),{...filing(4,103,'2.02'),primary_doc_url:'https://example.org/fake'}];
const d=filingDataset(collectEventDossiers(f,now));
assert.equal(d.rows.length,4);assert.equal(d.issuers,3);
assert.equal(d.topics.find(t=>t.code==='2.02').rows.length,2);assert.equal(d.topics.find(t=>t.code==='5.02').issuers,1);
assert.deepEqual(d.counts,[['2026-12-21',1],['2026-12-22',3]]);
assert.equal(filingDataset([]),null);
assert.equal(filingCsv(d).trim().split('\r\n').length,5);
assert.ok(filingCsv(d).includes("'=Example Holdings"));
assert.ok(filingCsv(d).includes('https://www.sec.gov/Archives/'));
assert.ok(filingChart(d,canonical).includes('4 unique accessions'));
assert.ok(!filingChart(d,canonical).includes('<script'));
assert.equal(datasetSchema(d,canonical).distribution[0].contentUrl,origin+'/research/data/material-filings.csv');
console.log('ok verified accession dataset, deduplication, item topics, CIK counts, CSV injection, chart and schema');
const p=performanceExport('Top pages,Clicks,Impressions,Position\n'+origin+'/ticker/A,0,100,7\n'+origin+'/ticker/B,5,50,3\n'+origin+'/ticker/C,0,20,',{source:'google',dimension:'page',origin});
assert.equal(p.bands.find(b=>b.band==='4–10').ctr,0);
assert.equal(p.bands.find(b=>b.band==='1–3').ctr,.1);
assert.equal(p.bands.find(b=>b.band==='unknown').position,null);
assert.equal(searchComparison(p,p)[0].ctrChange,0);
assert.throws(()=>searchComparison(p,{...p,source:'bing'}));
assert.equal(pairedOpportunities('query,page,clicks,impressions,position\nA stock,'+origin+'/ticker/A,0,100,7',origin,'google')[0].query,'A stock');
assert.throws(()=>pairedOpportunities('query,page,clicks,impressions,position\nA stock,https://other.test,1,1,1',origin,'google'));
const {aiReport}=await import('./lib/search-observatory.mjs');
const googleAi=aiReport('Top pages,Clicks,Impressions,CTR\n'+origin+'/ticker/A,1,4,25%',{platform:'google-ai'});
assert.equal(googleAi.rows[0].page,origin+'/ticker/A');assert.equal(googleAi.rows[0].impressions,4);assert.equal(googleAi.rows[0].citations,null);
const serp=serpObservations('engine,query,url,observed_at,title,snippet,position\ngoogle,A stock,'+origin+'/ticker/A,2026-12-22,<script>,Observed snippet,7');
assert.equal(serp[0].title,'<script>');
const crawl=crawlReport('timestamp,user_agent,path,status,duration_ms,verified_bot\n2026-12-21,Googlebot,/ticker/A,200,100,true\n2026-12-21,Googlebot,/ticker/B,503,200,true\n2026-12-21,Googlebot,/ticker/C,200,5,false\n2026-12-21,bingbot,/ticker/A?session=private,301,15,true',origin,[canonical('/ticker/A'),canonical('/ticker/B'),canonical('/ticker/C')]);
assert.equal(crawl.unverifiedExcluded,1);
assert.equal(crawl.groups[0].p95Ms,200);assert.equal(crawl.groups[0].serverErrors,1);
assert.deepEqual(crawl.observedCoverage[0].notSeenInExport,['/ticker/C']);
assert.ok(!JSON.stringify(crawl).includes('session=private'));
const ipRanges={prefixes:[{ipv4Prefix:'192.0.2.0/24'},{ipv6Prefix:'2001:db8::/32'}]};
const oai=crawlReport('timestamp,user_agent,path,status,verified_bot,trusted_client_ip\n2026-12-21,OAI-SearchBot,/ticker/A,200,false,192.0.2.4\n2026-12-21,OAI-SearchBot,/ticker/B,200,true,198.51.100.5\n2026-12-21,OAI-SearchBot,/ticker/C,200,false,2001:db8::1\n2026-12-21,ChatGPT-User,/ticker/D,200,true,192.0.2.4',origin,[],ipRanges);
assert.equal(oai.groups[0].requests,2);assert.equal(oai.unverifiedExcluded,1);assert(!JSON.stringify(oai).includes('192.0.2.4'));
assert.throws(()=>crawlReport('',origin,[],{prefixes:[{ipv4Prefix:'0.0.0.0/0'}]}));
const analytics=analyticsReport('period_start,period_end,source,metric,count\n2026-12-01,2026-12-21,google,sessions,23\n2026-12-01,2026-12-21,google,newslettersignups,0');
assert.equal(analytics[1].count,0);
assert.throws(()=>analyticsReport('period_start,period_end,source,metric,count\n2026-12-01,2026-12-21,google,sessions,'));
const referrals=referringDomains('referring_url,target_url,observed_at,verified_link,editorial\nhttps://news.example/a,'+origin+'/research/data,2026-12-22,true,true\nhttps://news.example/b,'+origin+'/research/data,2026-12-22,true,true\nhttps://unknown.example/a,'+origin+'/research/data,2026-12-22,false,false',origin);
assert.equal(referrals.domains,1);assert.equal(referrals.editorialDomains,1);
const actualSummary=engineSummary('engine,report,metric,value,unit,period,observed_at\ngoogle,Crawl stats,OK,98,percent,last 90 days,2026-12-23');
assert.equal(actualSummary[0].value,'98');
assert.throws(()=>engineSummary('engine,report,metric,value,unit,period,observed_at\ngoogle,Crawl stats,OK,98,,last 90 days,2026-12-23'));
const html=renderOps({observedAt:'2026-12-23',performance:[p],serp,crawl,analytics,referrals,engineSummary:actualSummary,ai:[{platform:'chatgpt',state:'not-measured'}]});
assert.ok(html.includes('&lt;script&gt;')&&!html.includes('<script>'));
assert.ok(html.includes('not-measured')&&html.includes('Observed zero-click opportunities'));
console.log('ok measured CTR and actual query pairs, SERP escaping, verified crawler logs, retention, links and offline HTML');
for(const path of ['/research/stocks','/research/catalyst-topics','/research/data']){
  for(const file of ['src/lib/seo.js','src/lib/llms-directory.mjs','src/app/research/page.jsx']){
    assert.ok(readFileSync(new URL('../'+file,import.meta.url),'utf8').includes(path),file);
  }
}
console.log('ok public navigation, directory and sitemap registration');
