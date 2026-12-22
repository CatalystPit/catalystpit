import { launch } from '../lib/cdp.mjs';
const base = process.env.BASE_URL;
if (!base || !/^https:\/\//.test(base)) throw Error('BASE_URL is required');
const strict = process.env.STRICT === '1';
// Default is a complete bounded public-template pass. ROUTE_ONLY is for a specific failed
// template, not a second whole-site sweep. This is a manually invoked test, not a schedule.
const routes = process.env.ROUTE_ONLY ? [process.env.ROUTE_ONLY] : ['/', '/markets','/screener','/ticker/AAPL','/ticker/AAPL/insiders','/charts','/heatmap','/scan','/consensus','/insiders','/insiders/cluster-buys','/insiders/ceo-cfo-buying','/politicians','/institutions','/news','/filings/earnings-8k','/filings/material-8k','/dividends','/fear-greed','/feed','/crypto','/leaderboard','/market-discovery','/research','/research/berkshire-delta-december-2026','/research/hershey-trust-share-conversion-december-2026','/pricing','/contact','/affiliates','/privacy','/terms','/disclaimer','/watchlist','/portfolio','/account','/settings/profile','/sign-in','/sign-up'];
const widths = [320,390,430,768];
const auth = new Set(['/watchlist','/portfolio','/account','/settings/profile']);
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
function measure(){
  const root=document.documentElement, width=root.clientWidth;
  const visible=e=>{const r=e.getBoundingClientRect();const c=getComputedStyle(e);return r.width>0&&r.height>0&&c.visibility!=='hidden'&&c.display!=='none'};
  const info = e=>({tag:e.tagName.toLowerCase(), cls:typeof e.className==='string'?e.className.slice(0,80):'',style:e.getAttribute('style')?.slice(0,160),text:e.innerText?.trim().replace(/\s+/g,' ').slice(0,65),right:Math.round(e.getBoundingClientRect().right)});
  const constrained=e=>{for(let p=e.parentElement;p&&p!==root&&p!==document.body;p=p.parentElement){const c=getComputedStyle(p),r=p.getBoundingClientRect();if(/auto|scroll|hidden|clip/.test(c.overflowX)&&r.right<=width+2&&r.left>=-2)return true;}return false;};
  const all=[...document.querySelectorAll('body *')].filter(e=>e instanceof HTMLElement&&visible(e));
  const offenders=all.filter(e=>{const r=e.getBoundingClientRect();return (r.right>width+2||r.left<-2)&&getComputedStyle(e).position!=='fixed'&&!constrained(e)});
  const outer=offenders.filter(e=>!offenders.includes(e.parentElement));
  const nav=[...document.querySelectorAll('.cp-topnav > a,.cp-nav-controls > button,.cp-nav-controls > a,.cp-nav-controls > span a,.cp-nav-notifications > button')].filter(e=>visible(e)&&e.getBoundingClientRect().top>=0&&e.getBoundingClientRect().top<100);
  const overlaps=[];
  for(let i=0;i<nav.length;i++)for(let j=i+1;j<nav.length;j++){const a=nav[i],b=nav[j];if(a.contains(b)||b.contains(a))continue;const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>3&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>3)overlaps.push([info(a),info(b)]);}
  return {width,doc:root.scrollWidth,heading:document.querySelector('h1')?.innerText?.slice(0,100),offenders:outer.slice(0,5).map(info),navOverlaps:overlaps.slice(0,3)};
}
const browser=await launch();const s=await browser.connect();let failures=0,checked=0,authRedirects=0;
try{
  await s.send('Network.setBlockedURLs',{urls:['*/api/internal/conversion*','*googlesyndication.com/*','*doubleclick.net/*','*googleadservices.com/*','*fundingchoicesmessages.google.com/*','*google-analytics.com/*','*googletagmanager.com/*']});
  for (const route of routes){
    try{
      await s.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
      await s.goto(base.replace(/\/$/,'')+route,{settleMs:750});
      if(s.failures.some(f=>/^(403|429) /.test(f)&&f.includes(new URL(base).host+'/')))throw new Error('STOP: site returned 403/429');
      const state=await s.eval('({path:location.pathname,title:document.title,body:document.body.innerText.slice(0,180)})');
      if(/404|Application error|Internal Server Error/i.test(state.title+' '+state.body))throw Error('Page error: '+JSON.stringify(state));
      if(auth.has(route)&&state.path.startsWith('/sign-in')){authRedirects++;console.log(JSON.stringify({route,auth:'sign-in redirect; populated fixture needed'}));continue;}
      if(state.path!==route&&!state.path.startsWith(route+'/'))throw Error('Unexpected redirect '+state.path);
      // The initial SEO shell is not the interactive ticker workspace. Do not measure it as though it were.
      if(strict&&route==='/ticker/AAPL') await s.waitFor("[...document.querySelectorAll('#ticker-research-tabs button')].some(b=>b.textContent.trim()==='Financials')",{timeoutMs:30000});
      const results=[];
      for(const w of widths){
        await s.send('Emulation.setDeviceMetricsOverride',{width:w,height:844,deviceScaleFactor:1,mobile:true});
        await sleep(200);
        results.push(await s.eval('('+measure.toString()+')()'));
      }
      if(strict){
        await s.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
        const dark=await s.eval(`(()=>{const el=document.documentElement;const prev=el.getAttribute('data-theme');el.setAttribute('data-theme','dark');const result=(${measure.toString()})(); if(prev===null)el.removeAttribute('data-theme');else el.setAttribute('data-theme',prev);return {...result,theme:'dark'};})()`);
        results.push(dark);
      }
      const issues=results.filter(r=>r.doc>r.width+2||r.navOverlaps.length||r.offenders.length);
      if(strict && route==='/'){
        // Test real interaction; never count synthetic clicks through another element as a pass.
        await s.send('Emulation.setDeviceMetricsOverride',{width:320,height:844,deviceScaleFactor:1,mobile:true});
        await sleep(250);
        const initial=await s.eval("!document.querySelector('.cp-mobile-tape') && ![...document.querySelectorAll('button[aria-label=\"Open the Tape\"]')].some(e=>e.getBoundingClientRect().width>0)");
        if(!initial)throw Error('Tape overlays a closed mobile page');
        const search=await s.click('.cp-nav-mobile-search');
        await s.waitFor("document.activeElement===document.querySelector('#cp-mobile-menu input[aria-label=\"Search ticker symbol\"]')",{timeoutMs:3000});
        if(search.covered)throw Error('Mobile search is covered');
        const menu=await s.click('.cp-mobile-tape-launch');
        await s.waitFor("!!document.querySelector('.cp-mobile-tape[open]')",{timeoutMs:3000});
        if(menu.covered)throw Error('Tape menu control is covered');
        const fits=await s.eval("document.querySelector('.cp-mobile-tape').getBoundingClientRect().right <= document.documentElement.clientWidth");
        if(!fits)throw Error('Tape modal overflows');
        const close=await s.click('.cp-mobile-tape button[aria-label=\"Collapse tape\"]');
        await s.waitFor("!document.querySelector('.cp-mobile-tape[open]')",{timeoutMs:3000});
        if(close.covered)throw Error('Tape close control is covered');
        console.log(JSON.stringify({interaction:'320px search focus, Tape open/close, no floating launcher',pass:true}));
      }
      if(strict && route==='/ticker/AAPL'){
        await s.send('Emulation.setDeviceMetricsOverride',{width:320,height:844,deviceScaleFactor:1,mobile:true});
        const available=await s.eval("[...document.querySelectorAll('#ticker-research-tabs button')].findIndex(b=>b.textContent.trim()==='Financials')");
        if(available<0) throw Error('Financials tab missing');
        const click=await s.click('#ticker-research-tabs button',{index:available});
        await s.waitFor("!!document.querySelector('[aria-label*=\"historical periods\"]')",{timeoutMs:15000});
        if(click.covered)throw Error('Financials tab is covered');
        const financials=[];
        for(const w of widths){
          await s.send('Emulation.setDeviceMetricsOverride',{width:w,height:844,deviceScaleFactor:1,mobile:true});
          await sleep(250);
          financials.push(await s.eval('('+measure.toString()+')()'));
        }
        const bad=financials.filter(r=>r.doc>r.width+2||r.offenders.length||r.navOverlaps.length);
        console.log(JSON.stringify({interaction:'Populated financial statements at four widths',widths:financials.map(r=>[r.width,r.doc]),issues:bad,pass:!bad.length}));
        if(bad.length)throw Error('Financials tab overflow '+JSON.stringify(bad));
      }
      checked++;
      if(issues.length)failures++;
      console.log(JSON.stringify({route,title:state.title,widths:results.map(r=>[r.width,r.doc,r.theme||'light']),issues:issues.map(r=>({width:r.width,theme:r.theme,offenders:r.offenders,navOverlaps:r.navOverlaps})),http:s.failures.filter(f=>/^(500|502|503|504) /.test(f)).slice(0,3)}));
      if(!process.env.ROUTE_ONLY&&(route==='/institutions'||route==='/politicians'||route==='/research'||route==='/insiders'||route==='/screener')){
        const href=await s.eval(`[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')).find(h=>h.startsWith(${JSON.stringify(route==='/screener'?'/research/screens/':route+'/')})&&h.split('/').length===${route==='/insiders'?5:(route==='/research'||route==='/screener')?4:3}&&!h.includes('?')&&!['/insiders/cluster-buys','/insiders/ceo-cfo-buying'].includes(h))||null`);
        if(href&&!routes.includes(href))routes.push(href);
      }
    }catch(e){failures++;console.log(JSON.stringify({route,error:String(e),state:await s.eval('({body:document.body.innerText.slice(0,600),tabs:[...document.querySelectorAll("#ticker-research-tabs button")].map(b=>b.textContent)})').catch(()=>null),http:s.failures.slice(0,6)}));if(String(e).includes('STOP:'))break;}
  }
}finally{await s.close();}
console.log(JSON.stringify({checked,failures,authRedirects,total:routes.length,widths}));
if(strict&&(failures||checked+authRedirects!==routes.length))process.exitCode=1;
