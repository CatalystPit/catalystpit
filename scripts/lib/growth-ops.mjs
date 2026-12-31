import {BlockList,isIP} from 'node:net';
import { parseCsv, pathKind, searchOpportunities } from './search-observatory.mjs';
const int=(v,label)=>{
  if(v==null||String(v).trim()==='')return null;
  const n=Number(String(v).replaceAll(',',''));
  if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid '+label);
  return n;
};
const decimal=(v,label)=>{
  if(v==null||String(v).trim()==='')return null;
  const n=Number(String(v).replaceAll(',',''));
  if(!Number.isFinite(n)||n<0)throw Error('Invalid '+label);
  return n;
};
const band=n=>n==null||n<=0?'unknown':n<=3?'1–3':n<=10?'4–10':n<=20?'11–20':n<=40?'21–40':'41+';
export function ctrBands(report){
  const groups=new Map();
  for(const r of report.opportunities){
    const b=band(r.position);
    if(!groups.has(b))groups.set(b,{band:b,rows:0,impressions:0,clicks:0,rankWeight:0,rankImpressions:0});
    const g=groups.get(b);g.rows++;g.impressions+=r.impressions;g.clicks+=r.clicks;
    if(r.position>0){g.rankWeight+=r.position*r.impressions;g.rankImpressions+=r.impressions;}
  }
  return [...groups.values()].map(({rankWeight,rankImpressions,...g})=>({...g,ctr:g.impressions?g.clicks/g.impressions:null,position:rankImpressions?rankWeight/rankImpressions:null}));
}
export function performanceExport(csv,options){
  const report=searchOpportunities(csv,options);
  if(new Set(report.opportunities.map(r=>r.term)).size!==report.opportunities.length)throw Error('Duplicate search row; export one reporting segment');
  return {...report,bands:ctrBands(report)};
}
export function pairedOpportunities(csv,origin,engine){
  if(!['google','bing'].includes(engine))throw Error('Unknown search engine');
  const seen=new Set();
  return parseCsv(csv).map(r=>{
    const url=new URL(r.page||r.url),query=r.query;
    if(url.origin!==origin||!query)throw Error('Expected same-origin page + actual query');
    const key=url.href+'\n'+query;if(seen.has(key))throw Error('Duplicate query/page row; export one reporting segment');seen.add(key);
    const clicks=int(r.clicks,'clicks'),impressions=int(r.impressions,'impressions'),position=decimal(r.position,'position');
    if(clicks==null||impressions==null||clicks>impressions)throw Error('Missing or impossible search counts');
    return {url:url.href,query,clicks,impressions,position,band:band(position),ctr:impressions?clicks/impressions:null};
  }).sort((a,b)=>Number(a.clicks>0)-Number(b.clicks>0)||b.impressions-a.impressions);
}
const observedDate=s=>{if(!s||!Number.isFinite(Date.parse(s)))throw Error('Missing valid observation date');return new Date(s).toISOString();};
export function serpObservations(csv){
  return parseCsv(csv).map(r=>{
    if(!['google','bing'].includes(r.engine)||!r.query||!r.title)throw Error('Incomplete SERP observation');
    const url=new URL(r.url);
    if(!['https:','http:'].includes(url.protocol))throw Error('Invalid observed URL');
    return {engine:r.engine,query:r.query,url:url.href,observedAt:observedDate(r.observedat),title:r.title,snippet:r.snippet||null,position:decimal(r.position,'position')};
  });
}
export function searchComparison(current,baseline){
  if(current.source!==baseline.source||current.dimension!==baseline.dimension)throw Error('Compare like exports only');
  const old=new Map(baseline.opportunities.map(r=>[r.term,r]));
  return current.opportunities.flatMap(r=>{
    const p=old.get(r.term);if(!p)return [];
    return [{term:r.term,impressionsBefore:p.impressions,impressionsAfter:r.impressions,clicksBefore:p.clicks,clicksAfter:r.clicks,ctrBefore:p.ctr,ctrAfter:r.ctr,ctrChange:r.ctr==null||p.ctr==null?null:r.ctr-p.ctr,positionBefore:p.position,positionAfter:r.position}];
  });
}
const bot=ua=>/\bGooglebot\b/i.test(ua)?'Googlebot':/\bbingbot\b/i.test(ua)?'Bingbot':/\bOAI-SearchBot\b/i.test(ua)?'OAI-SearchBot':/\bClaude-SearchBot\b/i.test(ua)?'Claude-SearchBot':/\bPerplexityBot\b/i.test(ua)?'PerplexityBot':null;
const pct95=a=>a.length?a.sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1]:null;
// Use only trusted edge-export client IPs, never user-supplied forwarding headers.
export function openAiSearchMatcher(document){
  if(!Array.isArray(document?.prefixes)||!document.prefixes.length)throw Error('Missing official OpenAI searchbot prefixes');
  const list=new BlockList();
  for(const row of document.prefixes){
    const cidr=row.ipv4Prefix??row.ipv6Prefix;
    const [ip,bits,...extra]=String(cidr??'').split('/');
    const family=isIP(ip),n=Number(bits);
    if(!family||extra.length||!/^\d+$/.test(bits??'')||!Number.isInteger(n)||n<1||n>(family===4?32:128)||Boolean(row.ipv4Prefix)===Boolean(row.ipv6Prefix)||family!==(row.ipv4Prefix?4:6))throw Error('Invalid OpenAI prefix');
    list.addSubnet(ip,n,family===4?'ipv4':'ipv6');
  }
  return ip=>{const family=isIP(ip);return family!==0&&list.check(ip,family===4?'ipv4':'ipv6');};
}
export function crawlReport(csv,origin,inventory=[],openAiRanges=null){
  const match=openAiRanges?openAiSearchMatcher(openAiRanges):null;
  const groups=new Map(),visited=new Map();let first=null,last=null,unverified=0;
  for(const row of parseCsv(csv)){
    const actor=bot(row.useragent||'');if(!actor)continue;
    // Source must explicitly certify bot identity. UA strings can be forged.
    const verified=actor==='OAI-SearchBot'&&match?match(row.trustedclientip||''):/^(true|1|yes)$/i.test(row.verifiedbot||'');
    if(!verified){unverified++;continue;}
    const stamp=observedDate(row.timestamp);
    first=!first||stamp<first?stamp:first;last=!last||stamp>last?stamp:last;
    const u=new URL(row.path,origin);if(u.origin!==origin)continue;
    const kind=pathKind(u.pathname),status=int(row.status,'status'),duration=decimal(row.durationms,'duration');
    if(status==null||status<100||status>599)throw Error('Invalid HTTP status');
    const key=actor+' '+kind;
    if(!groups.has(key))groups.set(key,{actor,kind,requests:0,success:0,redirects:0,notFound:0,clientErrors:0,serverErrors:0,durations:[],paths:new Set()});
    const g=groups.get(key);g.requests++;g.paths.add(u.pathname);
    if(status>=200&&status<300)g.success++;else if(status>=300&&status<400)g.redirects++;else if(status>=400&&status<500){g.clientErrors++;if(status===404)g.notFound++;}else if(status>=500)g.serverErrors++;
    if(duration!=null)g.durations.push(duration);
    if(!visited.has(actor))visited.set(actor,new Set());
    visited.get(actor).add(u.pathname);
  }
  const paths=[...new Set(inventory.map(u=>new URL(u,origin)).filter(u=>u.origin===origin).map(u=>u.pathname))];
  return {state:'measured-export',openAiVerification:match?'official-ip-range-and-user-agent':'provider-verified-only',first,last,unverifiedExcluded:unverified,groups:[...groups.values()].map(({durations,paths,...g})=>({...g,uniquePaths:paths.size,p95Ms:pct95(durations)})),observedCoverage:[...visited].map(([actor,set])=>({actor,inventoryPaths:paths.length,seen:paths.filter(p=>set.has(p)).length,notSeenInExport:paths.filter(p=>!set.has(p))}))};
}
export function analyticsReport(csv){
  const seen=new Set();
  const allowed=new Set(['sessions','users','returningusers','newslettersignups','accountregistrations']);
  return parseCsv(csv).map(r=>{
    if(!allowed.has(r.metric)||!r.source)throw Error('Unknown metric or source');
    const start=observedDate(r.periodstart),end=observedDate(r.periodend);
    if(start>end)throw Error('Invalid analytics period');
    const key=[start,end,r.source,r.metric].join('|');if(seen.has(key))throw Error('Duplicate analytics metric');seen.add(key);
    const count=int(r.count,'count');if(count==null)throw Error('Missing analytics count');
    return {start,end,source:r.source,metric:r.metric,count};
  });
}
// Engine-reported aggregate metrics are separate from sampled URL exports and
// verified hosting logs. A metric's source, reporting period and units travel with it.
export function engineSummary(csv){
  return parseCsv(csv).map(r=>{
    if(!r.engine||!r.report||!r.metric||!r.unit||!r.period||r.value==null||!String(r.value).trim())throw Error('Incomplete engine summary observation');
    return {engine:r.engine,report:r.report,metric:r.metric,value:r.value,unit:r.unit,period:r.period,observedAt:observedDate(r.observedat)};
  });
}
export function referringDomains(csv,origin){
  const seen=new Map();
  for(const r of parseCsv(csv)){
    const ref=new URL(r.referringurl),target=new URL(r.targeturl);
    if(ref.origin===origin||!['http:','https:'].includes(ref.protocol)||target.origin!==origin||!r.observedat)throw Error('Invalid external link observation');
    if(!/^(true|1|yes)$/i.test(r.verifiedlink||''))continue;
    const key=ref.href+'|'+target.href;seen.set(key,{domain:ref.hostname.toLowerCase().replace(/^www\./,''),referringUrl:ref.href,targetUrl:target.href,observedAt:observedDate(r.observedat),editorial:/^(true|1|yes)$/i.test(r.editorial||'')});
  }
  return {links:[...seen.values()],domains:new Set([...seen.values()].map(r=>r.domain)).size,editorialDomains:new Set([...seen.values()].filter(r=>r.editorial).map(r=>r.domain)).size};
}
const esc=v=>String(v??'Not measured').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function renderOps(report){
  const table=(title,rows,columns)=>'<section><h2>'+esc(title)+'</h2>'+(rows?.length?'<div class="scroll"><table><thead><tr>'+columns.map(([_,label])=>'<th>'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+columns.map(([k])=>'<td>'+esc(r[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>Not measured in provided exports.</p>')+'</section>';
  const pct=n=>n==null?null:(100*n).toFixed(2)+'%';
  const perf=report.performance??[], bandRows=perf.flatMap(p=>p.bands.map(b=>({...b,source:p.source,dimension:p.dimension,ctr:pct(b.ctr),position:b.position?.toFixed(2)})));
  const opportunities=perf.flatMap(p=>p.opportunities.filter(r=>r.clicks===0&&r.position>0&&r.position<=20).map(r=>({...r,source:p.source,dimension:p.dimension}))).sort((a,b)=>b.impressions-a.impressions);
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Catalyst Pit organic acquisition</title><style>body{font:15px system-ui;background:#f4f6f3;color:#182a21;margin:24px}main{max-width:1240px;margin:auto}section{background:white;border:1px solid #d9e2d9;border-radius:8px;margin:20px 0;padding:18px}.scroll{overflow:auto}table{width:100%;border-collapse:collapse}th,td{text-align:left;border-bottom:1px solid #e5ece7;padding:8px;overflow-wrap:anywhere}th{background:#edf4ee}h1,h2{color:#24583e}</style><main><h1>Catalyst Pit organic acquisition</h1><p>Report generated '+esc(report.observedAt)+' · '+esc(report.period||'Reporting period not supplied')+' · Baseline: '+esc(report.baselinePeriod)+'. Private, offline report. Search dimensions and sources are not additive. Missing evidence is not zero.</p>'+
    table('Reported engine totals and controls',report.engineSummary,[['engine','Engine'],['report','Source report'],['metric','Metric'],['value','Value'],['unit','Unit'],['period','Reporting period'],['observedAt','Observed UTC']])+
    table('Search result performance by position',bandRows,[['source','Engine'],['dimension','Dimension'],['band','Position'],['impressions','Impressions'],['clicks','Clicks'],['ctr','CTR'],['position','Weighted position']])+
    table('Observed zero-click opportunities (all reported rows)',opportunities,[['source','Engine'],['dimension','Dimension'],['term','Page or query'],['impressions','Impressions'],['position','Position']])+
    table('Observed page/query associations',report.paired?.flatMap(p=>p.rows.map(r=>({...r,source:p.source,ctr:pct(r.ctr)}))),[['source','Engine'],['query','Query'],['url','Page'],['impressions','Impressions'],['clicks','Clicks'],['ctr','CTR'],['position','Position']])+
    table('Comparable export changes',report.comparison?.flatMap(p=>p.rows.map(r=>({...r,source:p.source,dimension:p.dimension,ctrBefore:pct(r.ctrBefore),ctrAfter:pct(r.ctrAfter)}))),[['source','Engine'],['dimension','Dimension'],['term','Page or query'],['impressionsBefore','Previous impressions'],['impressionsAfter','Current impressions'],['clicksBefore','Previous clicks'],['clicksAfter','Current clicks'],['ctrBefore','Previous CTR'],['ctrAfter','Current CTR']])+
    table('Observed result titles and snippets',report.serp,[['engine','Engine'],['query','Query'],['url','Result URL'],['position','Position'],['title','Title'],['snippet','Snippet'],['observedAt','Observed UTC']])+
    table('Verified crawler log samples',report.crawl?.groups,[['actor','Bot'],['kind','Family'],['requests','Requests'],['uniquePaths','Paths'],['success','2xx'],['redirects','3xx'],['clientErrors','4xx'],['serverErrors','5xx'],['p95Ms','p95 ms']])+
    table('Observed crawler inventory coverage',report.crawl?.observedCoverage?.map(r=>({...r,notSeenInExport:r.notSeenInExport.length})),[['actor','Bot'],['inventoryPaths','Inventory paths'],['seen','Observed paths'],['notSeenInExport','Not observed in log export']])+
    table('Search engine index coverage',report.indexReports?.flatMap(p=>Object.entries(p.reasons??{}).map(([reason,count])=>({engine:p.engine,reason,count}))),[['engine','Engine'],['reason','Reported status'],['count','Exported rows']])+
    table('Actual AI search measurements',report.ai?.flatMap(p=>p.state==='measured-export'?p.rows.map(r=>({...r,platform:p.platform,state:p.state})):[{platform:p.platform,state:p.state}]),[['platform','Platform'],['state','Evidence'],['page','Page'],['query','Query'],['citations','Citations'],['impressions','Impressions'],['clicks','Clicks']])+
    table('Acquisition and retention',report.analytics,[['start','Period start'],['end','Period end'],['source','Traffic source'],['metric','Metric'],['count','Count']])+
    '<section><h2>Verified referring domains</h2><p>'+esc(report.referrals?.domains)+' unique domains; '+esc(report.referrals?.editorialDomains)+' editorial domains in recorded link observations.</p></section>'+
    table('Observed referring links',report.referrals?.links,[['domain','Domain'],['referringUrl','Referring URL'],['targetUrl','Target'],['editorial','Editorial'],['observedAt','Observed UTC']])+'</main></html>';
}
