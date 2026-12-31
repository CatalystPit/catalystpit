import {readFile,writeFile} from 'node:fs/promises';
import {performanceExport,pairedOpportunities,searchComparison,serpObservations,crawlReport,analyticsReport,engineSummary,referringDomains,renderOps} from './lib/growth-ops.mjs';
import {aiReport,indexCoverageReport} from './lib/search-observatory.mjs';
const args=process.argv.slice(2),opt=k=>{const i=args.indexOf('--'+k);if(i<0)return null;if(!args[i+1]||args[i+1].startsWith('--'))throw Error('Missing value for '+k);return args[i+1];};
const read=async k=>{const path=opt(k);return path?readFile(path,'utf8'):null;};
const origin=new URL(opt('origin')||'https://www.catalystpit.com').origin;
const report={observedAt:new Date().toISOString(),period:opt('period'),baselinePeriod:opt('baseline-period'),origin,performance:[],paired:[],comparison:[],ai:[],indexReports:[]};
for(const source of ['google','bing']){
  for(const dimension of ['page','query']){
    const name=source+'-'+dimension,csv=await read(name);if(!csv)continue;
    const p=performanceExport(csv,{source,dimension,origin});report.performance.push(p);
    const baseline=await read(name+'-baseline');
    if(baseline){
      if(!report.period||!report.baselinePeriod||report.period===report.baselinePeriod)throw Error('Specify distinct comparable current and baseline periods');
      report.comparison.push({source,dimension,rows:searchComparison(p,performanceExport(baseline,{source,dimension,origin}))});
    }
  }
  const paired=await read(source+'-paired');
  if(paired)report.paired.push({source,rows:pairedOpportunities(paired,origin,source)});
  const idx=await read(source+'-index');
  if(idx)report.indexReports.push({engine:source,...indexCoverageReport(idx,origin)});
}
for(const platform of ['bing-ai','google-ai','chatgpt','gemini','claude','grok','perplexity']){
  const csv=await read(platform);report.ai.push(csv?aiReport(csv,{platform}):{platform,state:'not-measured'});
}
const serp=await read('serp');if(serp)report.serp=serpObservations(serp);
const crawl=await read('crawler-logs'),inventory=await read('inventory');
const openAiRanges=await read('openai-searchbot-ranges');
if(openAiRanges&&!crawl)throw Error('OpenAI ranges require trusted crawler logs');
if(crawl)report.crawl=crawlReport(crawl,origin,inventory?inventory.split(/\r?\n/).filter(Boolean):[],openAiRanges?JSON.parse(openAiRanges):null);
const analytics=await read('analytics');if(analytics)report.analytics=analyticsReport(analytics);
const summary=await read('engine-summary');if(summary)report.engineSummary=engineSummary(summary);
const refs=await read('referrals');if(refs)report.referrals=referringDomains(refs,origin);
if(!opt('output'))throw Error('Specify --output private-report.html');
await writeFile(opt('output'),renderOps(report));
if(opt('json'))await writeFile(opt('json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({performanceRows:report.performance.reduce((n,r)=>n+r.rows,0),pairedRows:report.paired.reduce((n,r)=>n+r.rows.length,0),ai:report.ai.map(p=>({platform:p.platform,state:p.state})),crawl:report.crawl?.state??'not-measured',analytics:report.analytics?.length??'not-measured',referringDomains:report.referrals?.domains??'not-measured'},null,2));
