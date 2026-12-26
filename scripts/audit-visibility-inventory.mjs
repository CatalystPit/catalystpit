// Bounded, read-only audit. One read per sitemap, directory and static public route,
// not a request per security. This exercises the actual HTML and entire link inventory.
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {INDEXABLE_ROUTES} from '../src/lib/seo.js';
const origin=process.argv[2]||'https://www.catalystpit.com';
const paths=['/sitemap.xml','/sitemap-insiders.xml','/sitemap-research.xml','/sitemap-catalysts.xml','/sitemap-events.xml','/sitemap-news.xml','/sitemap-industries.xml'];
const get=async p=>{const r=await fetch(origin+p,{headers:{'User-Agent':'OAI-SearchBot'},signal:AbortSignal.timeout(45000)});assert(r.ok,p+' '+r.status);return {body:await r.text(),status:r.status,robots:r.headers.get('x-robots-tag')};};
const inv=new Set();
for(const p of paths){
 const {body}=await get(p);const doc=new JSDOM(body,{contentType:'text/xml'}).window.document;
 const entries=[...doc.querySelectorAll('loc')].map(n=>new URL(n.textContent).pathname);
 assert(entries.length,p+' empty');entries.forEach(x=>inv.add(x));console.log(p,entries.length);
}
const graph=new Map(),results=[];
const mapLinks=doc=>new Set([...doc.querySelectorAll('a[href]')].map(a=>{try{const u=new URL(a.getAttribute('href'),origin);return (u.origin===origin||u.hostname==='www.catalystpit.com')?u.pathname:null;}catch{return null;}}).filter(Boolean));
const probe=async p=>{const {body,status,robots}=await get(p);const win=new JSDOM(body).window;const doc=win.document;
 const h1=doc.querySelectorAll('h1').length,canonical=doc.querySelector('link[rel=canonical]')?.href,title=doc.title,description=doc.querySelector('meta[name=description]')?.content,metaRobots=doc.querySelector('meta[name=robots]')?.content;
 const links=mapLinks(doc);win.close();graph.set(p,links);
 assert.equal(h1,1,p+' H1');assert(title&&description,p+' title/description');assert.equal(new URL(canonical).pathname,p,p+' canonical');
 assert(!/noindex/i.test(metaRobots||''),p+' meta noindex');
 results.push({path:p,status,h1,canonical,title,description,metaRobots,robots,links:links.size});
};
const letters=Array.from({length:26},(_,i)=>'/research/stocks/'+String.fromCharCode(97+i));
const core=INDEXABLE_ROUTES.map(r=>r.path).filter(p=>!p.startsWith('/learn')&&inv.has(p));
const categories=['/ticker/','/politicians/','/institutions/','/research/industries/','/catalysts/'];
const reps=categories.flatMap(prefix=>{const a=[...inv].filter(p=>p.startsWith(prefix)).sort();return [a[0],a[Math.floor(a.length/2)],a.at(-1)];}).filter(Boolean);
const targets=[...new Set([...core,...letters,...reps])];
// Fixed low concurrency, no database or vendor access, no repeated origin-wide crawl.
for(let i=0;i<targets.length;i+=3)await Promise.all(targets.slice(i,i+3).map(probe));
const dist=new Map([['/',0]]),queue=['/'];
for(let i=0;i<queue.length;i++)for(const n of graph.get(queue[i])||[]){if(!dist.has(n)){dist.set(n,dist.get(queue[i])+1);queue.push(n);}}
const tickers=[...inv].filter(p=>/^\/ticker\/[^/]+$/.test(p));
const history=[...inv].filter(p=>/^\/ticker\/[^/]+\/insiders$/.test(p));
const industries=[...inv].filter(p=>p.startsWith('/research/industries/'));
for(const [kind,a] of [['ticker',tickers],['insider-history',history],['industry',industries]]){
 const missing=a.filter(p=>!(dist.get(p)<=3));console.log(kind,'inventory',a.length,'within 3 clicks',a.length-missing.length,'missing',missing.slice(0,10));
 assert.equal(missing.length,0,kind+' discovery depth');
}
console.log('PASS',results.length,'actual HTML routes;',inv.size,'sitemap URL identities; no per-ticker origin crawl.');
