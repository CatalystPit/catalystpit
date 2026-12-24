// Owner-only local CLI. Exports are supplied by the owner/current monitoring workflow, never published.
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {inventory} from './lib/search-observatory.mjs';
import {candidateInventory,compareQueryDemand} from './lib/search-demand.mjs';
const args=process.argv.slice(2),arg=k=>{const i=args.indexOf('--'+k);return i<0?null:args[i+1]};
const need=k=>{const v=arg(k);if(!v)throw Error('Missing --'+k);return v};
const origin=new URL(arg('origin')||'https://www.catalystpit.com').origin;
const dir=need('sitemaps'),documents={};
for(const f of await readdir(dir))if(/^sitemap.*\.xml$/.test(f))documents[origin+'/'+f]=await readFile(join(dir,f),'utf8');
if(!Object.keys(documents).length)throw Error('No sitemap exports');
const audit=inventory(documents,origin),candidates=candidateInventory(Object.values(audit.groups).flat(),origin);
const period={from:need('from'),to:need('to')},reports=[];
for(const source of ['google','bing']){
 const current=arg(source+'-query'),previous=arg(source+'-previous-query');
 if(previous&&!current)throw Error('Previous report requires current report');
 if(current)reports.push(compareQueryDemand({source,origin,currentCsv:await readFile(current,'utf8'),currentPeriod:period,
 previousCsv:previous?await readFile(previous,'utf8'):null,previousPeriod:previous?{from:need('previous-from'),to:need('previous-to')}:null}));
}
const result={period,origin,reports,candidates,sitemapIssues:audit.problems,unavailableEngines:['google','bing'].filter(x=>!reports.some(r=>r.source===x))};
await writeFile(need('output'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({tickerCandidates:candidates.ticker.length,featureCandidates:candidates.features.length,remainingIndexedUrls:candidates.remaining.length,
 measured:reports.map(r=>({source:r.source,queries:r.measuredRows,top10ZeroClick:r.rows.filter(x=>x.action==='review-observed-result').length})),unavailableEngines:result.unavailableEngines,sitemapIssues:audit.problems.length}));
