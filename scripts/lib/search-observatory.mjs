// Private, read-only reporting helpers. No external credentials, production DB or rank scraping.
const unescapeXml = s => s.replace(/&(?:amp|lt|gt|quot|apos);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"})[m]);
export function sitemapLocations(xml){
  const kind=/<sitemapindex\b/i.test(xml)?'index':/<urlset\b/i.test(xml)?'urls':null;
  if(!kind)throw Error('Not a sitemap XML document');
  const tag=kind==='index'?'sitemap':'url';
  const entries=[...xml.matchAll(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>','gi'))].map(m=>{
    const loc=m[1].match(/<loc>\s*([^<]+?)\s*<\/loc>/i);
    if(!loc)throw Error('Missing sitemap loc');
    return unescapeXml(loc[1]);
  });
  return {kind,entries};
}
export function pathKind(path){
  const p=path.split('?')[0];
  if(/^\/ticker\/[^/]+\/insiders$/.test(p))return 'ticker-insiders';
  if(/^\/ticker\/[^/]+$/.test(p))return 'ticker';
  if(p.startsWith('/research/industries/'))return 'industry';
  if(p.startsWith('/research/compare/'))return 'comparison';
  if(p.startsWith('/research'))return 'research';
  if(p.startsWith('/catalysts'))return 'catalyst';
  if(p.startsWith('/institutions/'))return 'institution';
  if(p.startsWith('/politicians/'))return 'politician';
  return 'other';
}
export function inventory(documents,origin){
  const urls=new Set(),files=[],problems=[];
  for(const [source,xml] of Object.entries(documents)){
    const {kind,entries}=sitemapLocations(xml);
    const seen=new Set();
    for(const raw of entries){
      let u;try{u=new URL(raw);}catch{problems.push({source,url:raw,issue:'invalid-url'});continue;}
      if(u.origin!==origin||u.hash||u.username||u.password)problems.push({source,url:raw,issue:'unexpected-origin-or-fragment'});
      if(seen.has(raw))problems.push({source,url:raw,issue:'duplicate-within-sitemap'});
      seen.add(raw);
      if(kind==='urls'&&u.origin===origin)urls.add(raw);
      if(kind==='index'&&!Object.hasOwn(documents,raw))problems.push({source,url:raw,issue:'unread-child-sitemap'});
    }
    if(entries.length>50000)problems.push({source,issue:'over-50000-urls'});
    files.push({source,kind,count:entries.length,unique:seen.size});
  }
  const groups={};
  for(const url of [...urls].sort()){
    const kind=pathKind(new URL(url).pathname);
    (groups[kind]??=[]).push(url);
  }
  return {files,uniqueUrls:urls.size,groups,problems};
}
export function stratifiedSample(groups,perGroup=3){
  const choices=[];
  for(const [kind,values] of Object.entries(groups).sort(([a],[b])=>a.localeCompare(b))){
    const sorted=[...values].sort(),n=Math.min(perGroup,sorted.length);
    for(let i=0;i<n;i++)choices.push({kind,url:sorted[Math.floor((i+.5)*sorted.length/n)]});
  }
  return choices;
}
export function parseRobots(text,agent){
  const groups=[];let current=null,hasRule=false;
  for(const line of text.split(/\r?\n/)){
    const m=line.replace(/#.*$/,'').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
    if(!m)continue;
    const [,raw,value]=m,key=raw.toLowerCase();
    if(key==='user-agent'){
      if(!current||hasRule){current={agents:[],rules:[]};groups.push(current);hasRule=false;}
      current.agents.push(value.toLowerCase());
    }else if(current&&['allow','disallow'].includes(key)){
      hasRule=true;if(value)current.rules.push({key,value});
    }
  }
  const specific=groups.filter(g=>g.agents.some(a=>a!=='*'&&agent.toLowerCase().startsWith(a)));
  return (specific.length?specific:groups.filter(g=>g.agents.includes('*'))).flatMap(g=>g.rules);
}
export function robotsAllowed(path,rules){
  const matches=rules.filter(({value})=>{
    const anchor=value.endsWith('$'),pattern=(anchor?value.slice(0,-1):value).split('*').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*');
    return new RegExp('^'+pattern+(anchor?'$':'')).test(path);
  }).sort((a,b)=>b.value.length-a.value.length||(a.key==='allow'?-1:1));
  return !matches.length||matches[0].key==='allow';
}
const attributes = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].map(m=>[m[1].toLowerCase(),unescapeXml(m[2]??m[3]??m[4])]));
export function pageSignals({url,status,headers={},html=''}){
  const links=[...html.matchAll(/<link\b[^>]*>/gi)].map(m=>attributes(m[0]));
  const canonical=links.find(l=>l.rel?.toLowerCase()==='canonical')?.href??null;
  const metas=[...html.matchAll(/<meta\b[^>]*>/gi)].map(m=>attributes(m[0]));
  const directives=metas.filter(m=>['robots','googlebot','bingbot'].includes(m.name?.toLowerCase())).map(m=>m.content??'');
  directives.push(headers['x-robots-tag']??'');
  const issues=[];
  if(status!==200)issues.push('http-'+status);
  if(status===200&&!canonical)issues.push('missing-canonical');
  if(canonical){try{if(new URL(canonical,url).href!==url)issues.push('different-canonical');}catch{issues.push('invalid-canonical');}}
  if(directives.some(d=>/\b(?:noindex|none)\b/i.test(d)))issues.push('noindex');
  const title=html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]??null;
  return {url,status,canonical,title,issues};
}
export function parseCsv(csv){
  const rows=[];let row=[],field='',quote=false;
  const text=String(csv).replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quote){if(ch==='"'&&text[i+1]==='"'){field+='"';i++;}else if(ch==='"')quote=false;else field+=ch;}
    else if(ch==='"'&&!field)quote=true;
    else if(ch===','){row.push(field);field='';}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(Boolean))rows.push(row);row=[];field='';}
    else field+=ch;
  }
  if(quote)throw Error('Unclosed CSV quote');
  row.push(field);if(row.some(Boolean))rows.push(row);
  const headers=rows.shift()?.map(s=>s.trim().toLowerCase().replace(/[^a-z0-9]/g,''))??[];
  if(!headers.length||new Set(headers).size!==headers.length)throw Error('Missing or duplicate CSV headers');
  return rows.map(r=>{if(r.length!==headers.length)throw Error('CSV row width mismatch');return Object.fromEntries(headers.map((h,i)=>[h,r[i]]));});
}
const value=(row,keys)=>keys.map(k=>row[k]).find(v=>v!=null&&String(v).trim()!=='')??null;
const number=v=>v==null||!String(v).trim()?null:Number.isFinite(Number(String(v).replace(/[,%]/g,'')))?Number(String(v).replace(/[,%]/g,'')):null;
const metric=(row,keys)=>number(value(row,keys));
export function queryIntent(s){
  const x=String(s).toLowerCase();
  if(/\b(insider|form 4|ceo buying|cluster buy)\b/.test(x))return 'insider';
  if(/\b(congress|senator|politician|pelosi)\b/.test(x))return 'congress';
  if(/\b(13f|institutional|holdings|ownership)\b/.test(x))return 'ownership';
  if(/\b(earnings|revenue|financials|cash flow|margin|balance sheet)\b/.test(x))return 'financials';
  if(/\b(8-k|filing|catalyst|stock news|why.*(?:up|down))\b/.test(x))return 'catalyst';
  if(/\b(vs|versus|compare|competitors|peers)\b/.test(x))return 'comparison';
  if(/\b(short interest|short squeeze|float)\b/.test(x))return 'short-interest';
  if(/\b(stock|share price|quote|ticker|price)\b/.test(x))return 'price-or-company';
  return 'other';
}
export function searchOpportunities(csv,{source,dimension,origin}){
  if(!['google','bing'].includes(source)||!['page','query'].includes(dimension))throw Error('Specify source and dimension');
  const rows=parseCsv(csv);
  const keys=dimension==='page'?['toppages','pages','page','url','pageurl']:['topqueries','queries','query','keyword','keywords','searchquery'];
  const parsed=rows.map(r=>{
    const term=value(r,keys),clicks=metric(r,['clicks','totalclicks']),impressions=metric(r,['impressions','totalimpressions']),position=metric(r,['position','averageposition','avgposition','averagerank']);
    if(!term||clicks===null||impressions===null||clicks<0||impressions<0||clicks>impressions)throw Error('Unrecognized or invalid search export row');
    let path=null,kind=null;
    if(dimension==='page'){const u=new URL(term);if(u.origin===origin){path=u.pathname;kind=pathKind(path);}}
    const priority=position!==null&&position>0&&position<=10?'page-one':position!==null&&position<=20?'page-two':position!==null&&position<=40?'page-three-four':'other-or-unknown';
    return {term,clicks,impressions,position,ctr:impressions?clicks/impressions:null,priority,path,kind,intent:dimension==='query'?queryIntent(term):null};
  });
  return {source,dimension,rows:parsed.length,opportunities:parsed.filter(r=>r.impressions>0).sort((a,b)=>Number(a.clicks>0)-Number(b.clicks>0)||b.impressions-a.impressions||a.term.localeCompare(b.term))};
}
export function aiReport(csv,{platform}){
  if(!platform)throw Error('Specify actual platform');
  const parsed=parseCsv(csv).map(r=>{
    const page=value(r,['toppages','page','pages','url','pageurl','citedpage']);
    const query=value(r,['topqueries','query','queries','groundingquery','groundingqueries']);
    const citations=metric(r,['citations','citationcount','totalcitations']);
    const impressions=metric(r,['impressions','totalimpressions']);
    const clicks=metric(r,['clicks','totalclicks']);
    const observedAt=value(r,['date','observedat','timestamp']);
    if([citations,impressions,clicks].every(x=>x===null)||[citations,impressions,clicks].some(x=>x!==null&&x<0))throw Error('Missing measured AI metrics; expected citations, impressions or clicks');
    return {page,query,citations,impressions,clicks,observedAt};
  });
  // Separate metrics and dimensions. Never sum query and page exports or treat citation as a visit.
  return {platform,state:'measured-export',rows:parsed};
}
export const FAMILIES=['stock price and research','latest SEC filings and catalysts','insider buying and selling','financial results and cash flow','institutional ownership and congressional disclosures','industry and peer comparison'];
export function monitoringQueries(tickerUrls){
  return tickerUrls.map(url=>{
    const symbol=decodeURIComponent(new URL(url).pathname.split('/')[2]);
    return {symbol,canonicalUrl:url,queries:FAMILIES.map(f=>symbol+' '+f)};
  });
}

// Explicit exported engine reports, rather than mistaking an HTTP 200 for indexation.
export function indexCoverageReport(csv,origin){
  const rows=parseCsv(csv).map(r=>{
    const url=value(r,['url','page','pages','exampleurl','example']);
    const reason=value(r,['reason','status','indexingstatus','coverage','issuestatus']);
    if(!url||!reason)throw Error('Index coverage export requires URL and reason columns');
    const u=new URL(url);
    return {url,reason,kind:u.origin===origin?pathKind(u.pathname):'other-property',lastCrawled:value(r,['lastcrawled','lastcrawl','lastcrawl date'])};
  });
  const reasons={};for(const r of rows)reasons[r.reason]=(reasons[r.reason]||0)+1;
  return {rows,reasons};
}
// Link export must explicitly list observed hrefs. Unlinked in the export is a candidate,
// not proof of an orphan (crawl samples and Search Console link exports can omit pages).
export function linkCoverage(csv,groups,origin){
  const linked=new Set();
  for(const r of parseCsv(csv)){
    const target=value(r,['target','targeturl','url','link','href']);
    if(!target)throw Error('Link inventory requires target URL');
    const u=new URL(target,origin);if(u.origin===origin){u.hash='';linked.add(u.href);}
  }
  const candidates=Object.values(groups).flat().filter(u=>!linked.has(u));
  return {state:'observed-link-export',linkedUrls:linked.size,unlinkedCandidates:candidates};
}
export function freshTickerQueue(xml,origin){
  if(sitemapLocations(xml).kind!=='urls')throw Error('Expected URL sitemap');
  return [...xml.matchAll(/<url(?:\s[^>]*)?>([\s\S]*?)<\/url>/gi)].map(m=>{
    const raw=m[1].match(/<loc>\s*([^<]+?)\s*<\/loc>/i)?.[1];
    const changed=m[1].match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/i)?.[1];
    if(!raw||!changed||!Number.isFinite(Date.parse(changed)))return null;
    const u=new URL(unescapeXml(raw));
    return u.origin===origin&&pathKind(u.pathname)==='ticker'?{url:u.href,lastModified:changed}:null;
  }).filter(Boolean).sort((a,b)=>Date.parse(b.lastModified)-Date.parse(a.lastModified)||a.url.localeCompare(b.url));
}
