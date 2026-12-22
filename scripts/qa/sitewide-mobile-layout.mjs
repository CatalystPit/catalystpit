import { launch } from '../lib/cdp.mjs';
const base = process.env.BASE_URL;
if (!base || !/^https:\/\//.test(base)) throw Error('BASE_URL is required');
const routes = ['/', '/markets','/screener','/ticker/AAPL','/ticker/AAPL/insiders','/charts','/heatmap','/scan','/consensus','/insiders','/insiders/cluster-buys','/insiders/ceo-cfo-buying','/politicians','/institutions','/news','/filings/earnings-8k','/filings/material-8k','/dividends','/fear-greed','/feed','/crypto','/leaderboard','/market-discovery','/research','/research/berkshire-delta-december-2026','/research/hershey-trust-share-conversion-december-2026','/pricing','/contact','/affiliates','/privacy','/terms','/disclaimer','/watchlist','/portfolio','/account','/settings/profile','/sign-in','/sign-up'];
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
  const nav=[...document.querySelectorAll('header a,header button,header input,nav a,nav button,nav input')].filter(e=>visible(e)&&e.getBoundingClientRect().top>=0&&e.getBoundingClientRect().top<100);
  const overlaps=[];
  for(let i=0;i<nav.length;i++)for(let j=i+1;j<nav.length;j++){const a=nav[i],b=nav[j];if(a.contains(b)||b.contains(a))continue;const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>3&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>3)overlaps.push([info(a),info(b)]);}
  return {width,doc:root.scrollWidth,heading:document.querySelector('h1')?.innerText?.slice(0,100),offenders:outer.slice(0,5).map(info),navOverlaps:overlaps.slice(0,3)};
}
const browser=await launch();const s=await browser.connect();let failures=0,checked=0;
try{
  await s.send('Network.setBlockedURLs',{urls:['*/api/internal/conversion*','*googlesyndication.com/*','*doubleclick.net/*','*googleadservices.com/*','*fundingchoicesmessages.google.com/*','*google-analytics.com/*','*googletagmanager.com/*']});
  for (const route of routes){
    try{
      await s.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
      await s.goto(base.replace(/\/$/,'')+route,{settleMs:750});
      if(s.failures.some(f=>/^(403|429) https:\/\/([^/]*\.)?catalystpit\.com\//.test(f)))throw new Error('STOP: site returned 403/429');
      const state=await s.eval('({path:location.pathname,title:document.title,body:document.body.innerText.slice(0,180)})');
      if(/404|Application error|Internal Server Error/i.test(state.title+' '+state.body))throw Error('Page error: '+JSON.stringify(state));
      if(auth.has(route)&&state.path.startsWith('/sign-in')){console.log(JSON.stringify({route,auth:'sign-in redirect; populated fixture needed'}));continue;}
      if(state.path!==route&&!state.path.startsWith(route+'/'))throw Error('Unexpected redirect '+state.path);
      const results=[];
      for(const w of widths){
        await s.send('Emulation.setDeviceMetricsOverride',{width:w,height:844,deviceScaleFactor:1,mobile:true});
        await sleep(200);
        results.push(await s.eval('('+measure.toString()+')()'));
      }
      checked++;
      const issues=results.filter(r=>r.doc>r.width+2||r.navOverlaps.length||r.offenders.length);
      if(issues.length)failures++;
      console.log(JSON.stringify({route,title:state.title,widths:results.map(r=>[r.width,r.doc]),issues:issues.map(r=>({width:r.width,offenders:r.offenders,navOverlaps:r.navOverlaps})),http:s.failures.filter(f=>/^(500|502|503|504) /.test(f)).slice(0,3)}));
      if(route==='/institutions'||route==='/politicians'||route==='/research'||route==='/insiders'){
        const href=await s.eval(`[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')).find(h=>h.startsWith(${JSON.stringify(route+'/')})&&h.split('/').length===${route==='/insiders'?5:route==='/research'?4:3}&&!h.includes('?')&&!['/insiders/cluster-buys','/insiders/ceo-cfo-buying'].includes(h))||null`);
        if(href&&!routes.includes(href))routes.push(href);
      }
    }catch(e){failures++;console.log(JSON.stringify({route,error:String(e)}));if(String(e).includes('STOP:'))break;}
  }
}finally{await s.close();}
console.log(JSON.stringify({checked,failures,total:routes.length,widths}));
if(process.env.STRICT==='1'&&(failures||checked<routes.length-auth.size))process.exitCode=1;
