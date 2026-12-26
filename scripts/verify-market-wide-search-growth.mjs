import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stockAnswers} from '../src/lib/seo/stock-answers.mjs';
import {marketIntelligence,marketReportCsv,publicInsiderActivity} from '../src/lib/seo/market-intelligence.mjs';
import {freshnessPlan} from '../src/lib/seo/event-freshness.mjs';
const now=Date.parse('2026-12-23T15:00:00Z');
const source='https://www.sec.gov/Archives/edgar/data/123/000000012326000001/document.htm';
const accession='0000000123-26-000001';
const sample={symbol:'SMALL',identity:{companyName:'Small Issuer Inc.'},market:{asOf:'2026-12-22',lastClose:2.25},
 performance:{asOf:'2026-12-22',changes:[{key:'d1',pct:-2.5,fromDate:'2026-12-21'}]},
 insiders:{window:{windowDays:180,trades:5,buys:2,sells:1,other:2,latestFilingDate:'2026-12-22',netValue:92000000},recent:[{person:'Jane Doe',action:'BUY',shares:40,filedDate:'2026-12-22',transactionDate:'2026-12-20',value:null,valueWithheld:true,filingUrl:source}]},
 congress:{recent:[{member:'A. Member',action:'buy',transactionDate:'2026-12-02',disclosedDate:'2026-12-22',amountRange:'$1,001 - $15,000'}]},
 institutions:{holders:5,shares:100000,asOfQuarter:'2026-09-30',ownershipPercent:null},
 fundamentals:{ttmAsOf:'2026-09-30',revenueTtm:1000000,netIncomeTtm:0,freeCashFlow:-25000,revGrowthTtm:5,netMargin:0},
 filings:{recent:[{filedAt:'2026-12-22T23:01:00Z',reportDate:'2026-12-21',items:['2.02','9.01'],eventPath:'/catalysts/'+accession,filingUrl:source}]}};
const answers=stockAnswers(sample);
assert.deepEqual(answers.map(a=>a.id),['price-move','insider-trading','congress','institutional','earnings','financials','latest-catalyst']);
assert.match(answers[0].question,/Why was SMALL stock down/);
assert.match(answers[0].answer,/do not establish why/);
assert.match(answers[0].answer,/Same-calendar-date/);
assert.match(answers[1].answer,/2 purchase and 1 sale/);
assert.match(answers[1].answer,/traded 2026-12-20, filed 2026-12-22/);
assert(!JSON.stringify(answers).includes('92000000'));
assert.match(answers[2].answer,/\$1,001 - \$15,000/);
assert.match(answers[3].answer,/2026-09-30/);
assert.match(answers[4].answer,/not a forecast/);
assert.match(answers[5].answer,/net income \$0/);
assert.match(answers[5].answer,/free cash flow -\$25,000/);
assert.equal(stockAnswers(null).length,0);
assert(stockAnswers({...sample,identity:{assetType:'ETF'}})[0].question.includes('security down'));
assert(stockAnswers({...sample,news:{recent:[{headline:'Company updates outlook',publishedAt:'2026-12-22T08:00:00Z'}]}}).some(a=>a.id==='news'&&a.answer.includes('Company updates outlook')));
assert.equal(stockAnswers({symbol:'EMPTY'}).length,0);
const blocked={...sample,performance:{...sample.performance,changes:[]}};
assert(!stockAnswers(blocked).some(x=>x.id==='price-move'));
assert(!stockAnswers({...sample,market:{...sample.market,asOf:'2026-12-21'}}).some(x=>x.id==='price-move'));
assert(!stockAnswers({...sample,fundamentals:{ttmAsOf:'2026-09-30',netIncomeTtm:null}}).some(x=>x.id==='financials'));
// A dated public close remains useful when no comparable session or disclosure is available.
const closeOnly=stockAnswers({...sample,insiders:null,congress:null,institutions:null,filings:null,fundamentals:null,performance:null});
assert.deepEqual(closeOnly.map(a=>a.id),['last-close']);
assert.match(closeOnly[0].answer,/\$2.25 on 2026-12-22/);
const harmful={...sample,filings:{recent:[{...sample.filings.recent[0],eventPath:'javascript:alert(1)',filingUrl:'https://example.com/false'}]}};
assert(!JSON.stringify(stockAnswers(harmful)).includes('javascript:'));
assert(!JSON.stringify(stockAnswers(harmful)).includes('example.com'));
// Varied eligible ticker identities, not a popularity list. All 7,000 get answers from their own view.
for(let i=0;i<7000;i++){
  const symbol='Q'+i.toString(36).toUpperCase();
  const out=stockAnswers({...sample,symbol,identity:{companyName:'Issuer '+i}});
  assert.equal(out.length,7);
  assert(out.every(a=>a.question.includes(symbol)));
  assert(out.some(a=>a.answer.includes('Issuer '+i+' ('+symbol+')')));
}
const evt=(i,symbol,filedAt,topics=['2.02'])=>({accession:'0000000123-26-'+String(i).padStart(6,'0'),symbol,filedAt,source,topics:topics.map(code=>({code,label:'Item '+code}))});
const rows=[evt(1,'AAA','2026-12-16T00:00:00Z',['2.02','2.02','1.01']),evt(2,'AAA','2026-12-22T23:59:59Z'),evt(3,'BBB','2026-12-15T23:59:59Z'),evt(4,'ZZZ','2026-12-23T00:00:00Z'),evt(5,'OLD','2026-12-08T23:59:59Z'),evt(6,'FUT','2026-12-25T00:00:00Z')];
rows.push(rows[0],{...evt(7,'FAKE','2026-12-22T00:00:00Z'),source:'https://fake.com'});
const report=marketIntelligence(rows,now);
assert.equal(report.latest.filings,2);assert.equal(report.latest.symbols,1);
assert.equal(report.prior.filings,1);assert.equal(report.prior.symbols,1);
assert.equal(report.latest.topics.find(t=>t.code==='2.02').count,2);
assert.equal(report.latest.topics.find(t=>t.code==='1.01').count,1);
assert.equal(report.latest.from,'2026-12-16');assert.equal(report.latest.to,'2026-12-22');
assert.equal(report.prior.from,'2026-12-09');assert.equal(report.prior.to,'2026-12-15');
assert.equal(report.latest.issuers[0].symbol,'AAA');assert.equal(report.latest.issuers[0].count,2);
assert.equal(marketIntelligence([],now),null);
assert.equal(marketReportCsv(null),null);
const csv=marketReportCsv(report);
assert(csv.includes('"2026-12-16","2026-12-22","unique_filings","all","2"'));
assert(!csv.includes('FAKE'));assert(!csv.includes('sec.gov'));assert(!csv.includes('FUT'));
const side={lines:2,companies:1,reconciledLines:1,reconciledValue:null,unpricedLines:1,irreconcilableLines:0,valueWithheld:9876543};
const visible=publicInsiderActivity({day:'2026-12-22',latestDayAny:'2026-12-23',withheld:2222,cutoff:'secret',buys:side,sells:side,top:{buys:[{ticker:'AAA',value:1000,filingUrl:source,private:'secret'},{ticker:'ZZZ',value:null}]},dayOptions:[{day:'2026-12-22',buys:2,sells:2}]});
assert.equal(visible.buys.value,null);assert.equal(visible.topBuys.length,1);assert(!JSON.stringify(visible).includes('secret'));assert(!JSON.stringify(visible).includes('9876543'));assert(!JSON.stringify(visible).includes('2026-12-23'));
assert.equal(publicInsiderActivity(null),null);
const plan=freshnessPlan({accessions:[accession],tickers:['AAA']});
for(const p of ['/research/market-intelligence','/research/catalyst-monitor','/research/market-intelligence/report.csv','/ticker/AAA'])assert(plan.paths.includes(p));
assert(!freshnessPlan({tickers:['AAA']}).paths.includes('/research/market-intelligence'));
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const server=read('src/lib/seo/market-intelligence.server.mjs');
assert(server.includes("cachedInsiders(eodCutoffIso('guest'))"));assert(server.includes('publicInsiderActivity(await insiderDailyActivity'));
assert(!server.includes('fetch('));
const page=read('src/app/ticker/[symbol]/page.jsx'), client=read('src/app/ticker/[symbol]/TickerPage.jsx');
assert(page.includes('answerSection={<StockAnswers view={view} insidersPage={insidersPage} />}'));assert(client.indexOf('{answerSection}')>client.indexOf('<TickerResearch symbol='));
const seo=read('src/lib/seo.js'),llms=read('src/lib/llms-directory.mjs'),hub=read('src/app/research/page.jsx');
for(const path of ['/research/market-intelligence','/research/catalyst-monitor']){
  assert(seo.includes("path: '"+path+"'"));assert(llms.includes("'"+path+"':"));assert(hub.includes('href="'+path+'"'));
}
const monitor=read('src/app/research/catalyst-monitor/page.jsx');
assert(monitor.includes('readCrossSourceViews()'));assert(monitor.includes('recentEventDossiers()'));assert(!monitor.includes('fetch('));
console.log('PASS: 7,000 varied symbols, source/date/cutoff boundaries, unique accession report, CSV, discovery and targeted refresh');
