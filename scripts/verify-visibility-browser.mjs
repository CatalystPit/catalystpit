// Optional owner-review lab benchmark, using the existing GHA runner's installed Chrome.
// No paid API, package install, tracking, credentials or production mutations.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const BASE='https://www.catalystpit.com';
const PREVIEW=process.argv[2];
if(!PREVIEW||!/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(PREVIEW))throw Error('Pass the verified branch preview origin');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// Wait only for the existing preview deployment, never request a second deployment.
let ready=false;
for(let i=0;i<12;i++){
 const r=await fetch(PREVIEW+'/',{signal:AbortSignal.timeout(15000)}).catch(()=>null);
 if(r?.ok){const html=await r.text();if(html.includes('href="/research/stocks"')&&(!process.argv.includes('--stability')||html.includes('aria-label="Market snapshot quotes"'))){ready=true;break;}}
 await sleep(10000);
}
assert(ready,'current branch preview not ready');
const chrome=process.env.CHROME_BIN||'google-chrome';
const dir=await mkdtemp(join(tmpdir(),'cp-visibility-'));
const proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
let spawnError;proc.on('error',e=>spawnError=e);
let port;
try{
 for(let i=0;i<80&&!port;i++){if(spawnError)throw spawnError;try{port=(await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0];}catch{await sleep(250);}}
 assert(port,'Chrome did not start');
 async function target(){
  const t=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
  const ws=new WebSocket(t.webSocketDebuggerUrl);let id=0;const pending=new Map(),events=[];
  await new Promise((res,rej)=>{ws.addEventListener('open',res,{once:true});ws.addEventListener('error',rej,{once:true});});
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}}else events.push(m);});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
  return {send,events,close:async()=>{ws.close();await fetch('http://127.0.0.1:'+port+'/json/close/'+t.id).catch(()=>{});}};
 }
 const routes=['/','/screener','/insiders','/politicians','/institutions','/heatmap','/news','/ticker/AAPL','/research','/research/stocks','/research/stock-act-disclosures','/research/research-platforms'];
 const stability=process.argv.includes('--stability');
 if(stability||process.argv.includes('--distribution'))routes.push('/markets','/scan','/consensus','/etfs','/earnings-calendar','/dividends','/fear-greed','/short-interest','/filings/material-8k','/insiders/cluster-buys','/research/data','/research/market-intelligence','/learn','/learn/what-is-the-stock-market','/learn/options-short-selling-and-leverage','/learn/final-exam','/learn/research-project');
 const baseline=new Set(['/','/screener','/insiders','/politicians','/ticker/AAPL','/research']);
 const results=[];
 for(const [origin,phase] of [[BASE,'before'],[PREVIEW,'after']]){
  for(const path of routes.filter(p=>phase==='after'||stability||baseline.has(p))){
   for(const width of [1366,390]){
    const t=await target();
    try{
     await t.send('Page.enable');await t.send('Runtime.enable');await t.send('Network.enable');
     await t.send('Network.setCacheDisabled',{cacheDisabled:true});
     // Do not load advertisements or analytics during an artificial performance run. Preserve actual
     // first-party application assets and signed-out reads; no interaction with account/admin actions.
     await t.send('Network.setBlockedURLs',{urls:['*/api/internal/conversion*','*/_vercel/insights/*','*youtube-nocookie.com/*','*youtube.com/embed/*','*googlesyndication.com/*','*doubleclick.net/*','*google-analytics.com/*','*googletagmanager.com/*','*adtrafficquality.google/*']});
     await t.send('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:900,deviceScaleFactor:1,mobile:width===390});
     if(width===390)await t.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
     await t.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__visibilityMetrics={lcp:null,cls:0,longTasks:0,shiftSources:[]};let firstShift=0,lastShift=0,sessionCLS=0;for(const [type,fn] of [['largest-contentful-paint',e=>{window.__visibilityMetrics.lcp=e.startTime}],['layout-shift',e=>{if(!e.hadRecentInput){if(!firstShift||e.startTime-lastShift>1000||e.startTime-firstShift>5000){firstShift=e.startTime;sessionCLS=0;}lastShift=e.startTime;sessionCLS+=e.value;window.__visibilityMetrics.cls=Math.max(window.__visibilityMetrics.cls,sessionCLS);if(e.value>.01){window.__visibilityMetrics.shiftSources.push({value:e.value,time:Math.round(e.startTime),nodes:e.sources.map(s=>({tag:s.node?.nodeName,id:s.node?.id||'',class:String(s.node?.className||'').slice(0,100),from:[s.previousRect.x,s.previousRect.y,s.previousRect.width,s.previousRect.height],to:[s.currentRect.x,s.currentRect.y,s.currentRect.width,s.currentRect.height]}))});window.__visibilityMetrics.shiftSources=window.__visibilityMetrics.shiftSources.sort((a,b)=>b.value-a.value).slice(0,5);}}}],['longtask',e=>{window.__visibilityMetrics.longTasks+=Math.max(0,e.duration-50)}]]){try{new PerformanceObserver(l=>l.getEntries().forEach(fn)).observe({type,buffered:true})}catch{}}`});
     const nav=await t.send('Page.navigate',{url:origin+path});assert(!nav.errorText,nav.errorText);
     // Wait for DOM readiness then let initial hydration settle, bounded to 14s.
     const start=Date.now();let state;
     do{await sleep(350);const e=await t.send('Runtime.evaluate',{expression:'document.readyState',returnByValue:true}).catch(()=>null);state=e?.result?.value;}while(state!=='complete'&&Date.now()-start<14000);
     await sleep(1500);
     const e=await t.send('Runtime.evaluate',{expression:`JSON.stringify({path:location.pathname,viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,h1:[...document.querySelectorAll('h1')].map(x=>x.innerText),canonical:document.querySelector('link[rel=canonical]')?.href,robots:document.querySelector('meta[name=robots]')?.content,adSlots:[...document.querySelectorAll('ins.adsbygoogle')].map(x=>({inProtected:!!x.closest('[data-cp-noads]'),width:x.getBoundingClientRect().width})),filterExpanded:document.querySelector('button[aria-controls="cp-screener-filters"]')?.getAttribute('aria-expanded'),tiles:document.querySelectorAll('[data-heatmap-ticker]').length,optionalFonts:!!document.querySelector('link[href*="display=optional"]'),widget:!!document.querySelector('img[src="/research/market-intelligence/weekly-purchases.svg"]'),loading:(document.body.innerText.match(/\\bloading\\b/gi)||[]).length,nav:performance.getEntriesByType('navigation')[0]?.toJSON(),fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime,...window.__visibilityMetrics})`,returnByValue:true});
     const d=JSON.parse(e.result.value);
     const row={phase,path,width,actualWidth:d.viewport,scrollWidth:d.scrollWidth,h1Count:d.h1.length,canonical:d.canonical,robots:d.robots,loading:d.loading,adSlots:d.adSlots,widget:d.widget,ttfb:d.nav?.responseStart,fcp:d.fcp,lcp:d.lcp,cls:d.cls,longTaskBlockingMs:d.longTasks,shiftSources:d.shiftSources,filterExpanded:d.filterExpanded,tiles:d.tiles,optionalFonts:d.optionalFonts};
     results.push(row);console.log(JSON.stringify(row));
     assert.equal(d.path,path);assert.equal(d.h1.length,1,'single H1 '+path);
     assert(Math.abs(d.viewport-width)<=1,'actual viewport mismatch '+path);
     if(phase==='after'){
      assert(d.scrollWidth<=width+2,'horizontal page overflow '+path+' at '+width+': '+d.scrollWidth);
      assert(d.adSlots.every(x=>!x.inProtected&&x.width<=width+2),'slot inside protected area or wider than viewport '+path);
      if(stability){
       assert(d.optionalFonts,'late-swap font policy missing '+path);
       if(path==='/screener'){
        assert.equal(d.filterExpanded,'false','filters should not open after hydration');
        await t.send('Runtime.evaluate',{expression:"document.querySelector('button[aria-controls=cp-screener-filters]').click()"});
        let opened=false;
        for(let k=0;k<12;k++){const e=await t.send('Runtime.evaluate',{expression:"document.querySelector('button[aria-controls=cp-screener-filters]')?.getAttribute('aria-expanded')==='true' && !!document.querySelector('#cp-screener-filters select')",returnByValue:true});if(e.result.value){opened=true;break;}await sleep(250);}
        assert(opened,'screener filter controls failed to open '+width);
       }
       if(path==='/heatmap')assert(d.tiles>0,'heatmap has no rendered tiles '+width);
       if(path==='/'){
        const e=await t.send('Runtime.evaluate',{expression:`JSON.stringify((()=>{const rail=document.querySelector('[aria-label="Market snapshot quotes"]');return rail?{height:rail.getBoundingClientRect().height,scrollHeight:rail.scrollHeight,rows:rail.querySelectorAll('.hov').length,overflow:getComputedStyle(rail).overflowY}:null})())`,returnByValue:true});
        const rail=JSON.parse(e.result.value);assert(rail&&Math.abs(rail.height-234)<=1&&rail.overflow==='auto','market snapshot rail not stable '+width);
        if(rail.rows>6)assert(rail.scrollHeight>rail.height,'additional quote rows should be accessible by scrolling');console.log('Home quote rail '+width+' '+JSON.stringify(rail));
       }
      }
      if((stability||process.argv.includes('--distribution'))&&path==='/research/market-intelligence')assert(d.widget,'weekly graphic missing '+path);
     }
    }finally{await t.close();}
   }
  }
 }
 console.log('Browser lab: '+results.length+' real Chromium page loads; LCP/session-window CLS observations and long-task blocking, not field INP/CWV or ranking results.');
}finally{proc.kill();await sleep(250);await rm(dir,{recursive:true,force:true}).catch(()=>{});}
