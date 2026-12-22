import assert from 'node:assert/strict';
import {browser} from './lib/cdp.mjs';
const base=process.env.PREVIEW_URL;
const s=await browser({headless:true});
const result=[];
const evalPage=expr=>s.eval(expr);
async function fit(name){
  const metrics=await evalPage('({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})');
  console.log(name,JSON.stringify(metrics));assert.ok(metrics.w===390,name+' wrong viewport');assert.ok(metrics.scroll<=metrics.w+2,name+' overflow');result.push(name);
}
async function clickText(label) {
  const i=await evalPage('Array.from(document.querySelectorAll("button")).findIndex(b=>b.textContent.trim()==='+JSON.stringify(label)+')');
  assert.ok(i>=0,label+' missing');const hit=await s.click('button',{index:i});console.log('click',label,hit);
}
try {
  await s.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await s.goto(base+'/ticker/AAPL');
  await s.waitFor('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="Financials")',{timeoutMs:30000});
  await fit('AAPL overview');
  await clickText('Financials');
  await s.waitFor('document.body.innerText.includes("Liquidity, debt & profitability")',{timeoutMs:30000});
  await fit('AAPL financial statements');
  await clickText('Load industry comparison');
  await s.waitFor('!!document.querySelector("[aria-label=\\\"Same industry comparison; scroll for all columns\\\"]")',{timeoutMs:30000});
  await fit('AAPL industry comparison');
  console.log('financial table',await evalPage('Array.from(document.querySelectorAll("[role=region]")).filter(e=>e.getAttribute("aria-label")?.includes("Liquidity")).map(e=>({client:e.clientWidth,scroll:e.scrollWidth}))'));
  await s.goto(base+'/markets'); await s.waitFor('!!document.querySelector("[aria-label=\\\"Sort sector returns\\\"]")');
  await fit('Markets sector and catalysts');
  const region=await evalPage('Array.from(document.querySelectorAll(".cp-market-scroll")).map(e=>({client:e.clientWidth,scroll:e.scrollWidth,columns:e.querySelectorAll("thead th").length}))');
  console.log('market table scroll and visible column counts',JSON.stringify(region));assert.ok(region.length===2&&region.every(r=>r.scroll>r.client&&r.columns>=7));
  await s.goto(base+'/news?ticker=GOOGL');
  await s.waitFor('document.querySelector("[aria-label=\\\"Search headlines and summaries\\\"]")&&document.querySelector("#cp-news-ticker")?.value==="GOOGL"');
  await fit('News filters');
  const controls=await evalPage('Array.from(document.querySelectorAll(".cp-news-research-controls input,.cp-news-research-controls select")).map(e=>Math.round(e.getBoundingClientRect().height))');
  console.log('news touch targets',controls);assert.ok(controls.length===4&&controls.every(x=>x>=44));
  for(const path of ['/watchlist','/portfolio']){
    await s.goto(base+path);assert.ok((await evalPage('location.pathname'))==='/sign-in');await fit(path+' signed-out boundary');
  }
  console.log('PR 51 mobile checks passed:',result.join(', '));
} finally {await s.close();}
