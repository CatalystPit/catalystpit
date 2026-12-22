import assert from 'node:assert/strict';
import {build} from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import {createServer} from 'node:http';
import {browser} from '../lib/cdp.mjs';
const root=process.cwd(), tmp=path.join(root,'node_modules','.cache','cp-populated-mobile');
fs.mkdirSync(tmp,{recursive:true});
const cl=path.join(tmp,'clerk.mjs'), next=path.join(tmp,'next.mjs');
fs.writeFileSync(cl, 'export const useAuth=()=>({isLoaded:true,isSignedIn:true,userId:"layout-fixture-user"});export const useUser=()=>({isLoaded:true,isSignedIn:true,user:{id:"layout-fixture-user",firstName:"Fixture"}});export const useClerk=()=>({signOut(){},openUserProfile(){}});export const SignedIn=({children})=>children;export const SignedOut=()=>null;export const UserButton=()=>null;export const ClerkProvider=({children})=>children;');
fs.writeFileSync(next, 'export const useRouter=()=>({push(){},replace(){},refresh(){},prefetch(){}});export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(location.search);export const useParams=()=>({});export default function Stub(){return null;}');
const entry=path.join(tmp,'entry.jsx'), out=path.join(tmp,'client.js');
fs.writeFileSync(entry, 'import React from "react";import {createRoot} from "react-dom/client";import Watchlist from '+JSON.stringify(path.join(root,'src/components/WatchlistSection.jsx'))+';import Portfolio from '+JSON.stringify(path.join(root,'src/components/PortfolioClient.jsx'))+';import {BrandStyles,TopNav} from '+JSON.stringify(path.join(root,'src/lib/cp-shared.jsx'))+';const watch=location.pathname==="/watchlist";createRoot(document.querySelector("#app")).render(<><BrandStyles/><TopNav active={watch?"Watchlist":"Portfolio"}/><main style={{fontFamily:"DM Sans, sans-serif",maxWidth:watch?880:1000,margin:"0 auto",padding:"24px 24px 48px"}}>{watch?<Watchlist/>:<Portfolio/>}</main></>);');
await build({entryPoints:[entry],outfile:out,bundle:true,platform:'browser',format:'iife',jsx:'automatic',alias:{'@clerk/nextjs':cl,'next/navigation':next,'next/image':next,'next/link':next},banner:{js:'var process = {env:{NODE_ENV:"production"}};'},define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_LOGO_TOKEN':'""'},logLevel:'warning'});
// Deliberately synthetic holdings/quotes. No account, production API, DB, or provider in this test.
const symbols=['INTC','AAPL','NBIS','NVDA','ABCDEFGHIJKLMNO'];
const rows=symbols.map((ticker,i)=>({ticker,price:i===2?null:1234.56,changePct:i%2?-12.34:5.67,freshness:'Previous completed session',changeBasis:'Previous close',lastForm4:{action:i%2?'SELL':'BUY',date:'2026-12-16'},added_at:'2026-09-14'}));
const holdings=rows.map((r,i)=>({id:i+1,...r,company:i===4?'Long synthetic company name for layout verification':'Fixture company '+i,sector:'Technology',industry:'Semiconductors and components',shares:123.456,avgCost:99.99,marketValue:i===2?null:152415.56,costBasis:12344.36,unrealizedPL:140071.20,unrealizedPct:1134.68,weightPct:25}));
const pf={rows:holdings,totals:{marketValue:609662.24,costBasis:61721.8,positions:5,complete:false,priced:4,unpricedCount:1,pricedCostBasis:49377.44,unrealizedPL:560284.8,unrealizedPct:1134.68},allocation:{slices:[{label:'Technology',pct:100,value:609662.24}],omittedPositions:1},freshness:{label:'Previous completed session'},portfolios:[{id:1,name:'Default portfolio name with many words',positions:5}],portfolio:{id:1,isDefault:true},portfolioLimit:10};
const payload={'/api/notifications':{notifications:[],unread:0},'/api/evidence-alerts/inbox':{alerts:[],unread:0},'/api/watchlist/lists':{lists:[{id:1,name:'My default watchlist with a long name',count:5,isDefault:true}],defaultId:1},'/api/watchlist':rows,'/api/portfolio':pf,'/api/earnings':{next:{date:'2027-01-20'}},'/api/evidence-alerts':{pro:true,tickers:['INTC','MSFT']},'/api/watchlist/changes':{changes:[{family:'insider',ticker:'INTC',tickerUrl:'/ticker/INTC',summary:'Fixture disclosure with long text to verify mobile wrapping.',publicTime:'2026-12-21T00:00:00Z'}],byTicker:{},sinceSource:'last_seen'}};
const css=fs.readFileSync(path.join(root,'src/app/layout.jsx'),'utf8').match(/<style>\{`([\s\S]*?)`\}<\/style>/)[1];
const server=createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;if(p==='/client.js'){res.writeHead(200,{'content-type':'text/javascript'});res.end(fs.readFileSync(out));return;}if(p==='/watchlist'||p==='/portfolio'){res.writeHead(200,{'content-type':'text/html','content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'"});res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}'+css+'</style></head><body><div id="app"></div><script src="/client.js"></script></body></html>');return;}if(p.startsWith('/api/')){res.writeHead(req.method==='GET'&&p in payload?200:404,{'content-type':'application/json'});res.end(JSON.stringify(payload[p]??{}));return;}res.writeHead(204);res.end();});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port,s=await browser({headless:true});
await s.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__fixtureErrors=[];window.addEventListener('error',e=>window.__fixtureErrors.push((e.message||'load error')+' '+(e.error?.stack||'')));window.addEventListener('unhandledrejection',e=>window.__fixtureErrors.push(String(e.reason?.stack||e.reason)));`});
const violations=[];
const sizes=[320,360,390,430,600,700,701,768,1024,1440];
async function checkWatch(w){
 await s.send('Emulation.setDeviceMetricsOverride',{width:w,height:900,deviceScaleFactor:1,mobile:w<800});
 const result=await s.eval('(()=>{const overflow=[];for(const row of document.querySelectorAll(".cp-watch-row")){const rr=row.getBoundingClientRect();const cells=[...row.children];for(let i=0;i<cells.length;i++){const el=cells[i],r=el.getBoundingClientRect();if(r.left<rr.left-1||r.right>rr.right+1||el.scrollWidth>el.clientWidth+2)overflow.push({ticker:row.firstElementChild.innerText,cell:i,w:el.clientWidth,scroll:el.scrollWidth});for(let j=i+1;j<cells.length;j++){let b=cells[j].getBoundingClientRect();if(Math.min(r.right,b.right)-Math.max(r.left,b.left)>1&&Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1)overflow.push({ticker:row.firstElementChild.innerText,overlap:[i,j]});}}}return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,rows:document.querySelectorAll(".cp-watch-row").length,columns:getComputedStyle(document.querySelector(".cp-watch-row")).gridTemplateColumns,overflow};})()');
 console.log('Watchlist',w,JSON.stringify(result));
 if(result.rows!==5||result.scroll>w+2||result.overflow.length)violations.push({page:'watchlist',w,result});
}
try{
 await s.send('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
 await s.goto(base+'/watchlist',{settleMs:200});
 await s.waitFor('document.querySelectorAll(".cp-watch-row").length===5 && !!document.querySelector(".cp-watch-row button[aria-label*=\\"Monitor\\"]")',{timeoutMs:20000});
 for(const w of sizes)await checkWatch(w);
 await s.send('Emulation.setDeviceMetricsOverride',{width:320,height:900,deviceScaleFactor:1,mobile:true});
 const nav=await s.eval(`(()=>{const selectors=['.cp-nav-logo','.cp-nav-mobile-search','.cp-nav-notifications > button','.cp-nav-burger'];const boxes=selectors.map(q=>document.querySelector(q).getBoundingClientRect());return boxes.every(r=>r.left>=0&&r.right<=320&&r.width>0)&&boxes.every((a,i)=>boxes.every((b,j)=>i===j||Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1));})()`);
 assert(nav,'signed-in nav controls fit without overlap');
 const opened=await s.click('.cp-nav-notifications > button');
 assert(!opened.covered,'notification bell receives real click');
 await s.waitFor('!!document.querySelector(".cp-notification-panel")');
 const panel=await s.eval('(()=>{const r=document.querySelector(".cp-notification-panel").getBoundingClientRect();return r.left>=0&&r.right<=320&&r.width>0;})()');
 assert(panel,'signed-in notification panel fits at 320px');
 for(const type of ['mousePressed','mouseReleased'])await s.send('Input.dispatchMouseEvent',{type,x:150,y:800,button:'left',clickCount:1});
 await s.waitFor('!document.querySelector(".cp-notification-panel")');
 console.log('PASS: signed-in header and notification panel fit at 320px (mock auth).');
 // Actual mobile interaction against the local fixture only: date appears instead of Check.
 await s.send('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
 const checkIdx=await s.eval('Array.from(document.querySelectorAll(".cp-watch-row:first-of-type button")).findIndex(b=>b.innerText==="Check")');
 const index=await s.eval('Array.from(document.querySelectorAll(".cp-watch-row button")).findIndex(b=>b.innerText==="Check")');
 assert(index>=0);
 await s.click('.cp-watch-row button',{index});
 await s.waitFor('document.querySelector(".cp-watch-row").innerText.includes("2027-01-20")');
 await checkWatch(390);
 await s.goto(base+'/portfolio',{settleMs:200});
 await s.waitFor('document.querySelectorAll(".cp-portfolio-scroll tbody tr").length===5');
 for(const w of sizes){
   await s.send('Emulation.setDeviceMetricsOverride',{width:w,height:900,deviceScaleFactor:1,mobile:w<800});
   const r=await s.eval('(()=>{const el=document.querySelector(".cp-portfolio-scroll");return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,tableWidth:el.clientWidth,tableScroll:el.scrollWidth,rows:el.querySelectorAll("tbody tr").length}})()');
   console.log('Portfolio',w,JSON.stringify(r));
   if(r.scroll>w+2||r.rows!==5||r.tableWidth>w)violations.push({page:'portfolio',w,result:r});
 }
 assert.deepEqual(violations,[]);
 console.log('PASS: populated actual Watchlist and Portfolio components at 10 widths, plus filing-date interaction. Synthetic data; no account access.');
} catch(e){console.error(JSON.stringify({message:String(e),state:await s.eval('({body:document.body.innerText.slice(0,1500),errors:window.__fixtureErrors,rows:document.querySelectorAll(".cp-watch-row").length})'),console:s.console.slice(-15),http:s.failures.slice(-15)}));throw e;} finally {await s.close();await new Promise(r=>server.close(r));}
