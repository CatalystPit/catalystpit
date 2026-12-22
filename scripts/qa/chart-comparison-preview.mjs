import assert from 'node:assert/strict';
import { launch } from '../lib/cdp.mjs';
const base=process.env.BASE_URL;
const browser=await launch();const s=await browser.connect();
const stop=()=>{const found=s.failures.find(f=>/^(403|429) /.test(f)&&f.includes(new URL(base).host+'/'));if(found)throw Error('STOP '+found);};
const wait=async(expr,timeoutMs=30000)=>{await s.waitFor(expr,{timeoutMs});stop();};
const click=async(selector,index=0)=>{stop();const r=await s.click(selector,{index});assert.equal(r.method,'mouse',JSON.stringify({selector,index,r}));stop();};
const panelCount=n=>`document.querySelectorAll('.cp-workspace-panel').length===${n}`;
const allCharts=n=>`document.querySelectorAll('.cp-workspace-panel').length===${n}&&[...document.querySelectorAll('.cp-workspace-panel')].every(e=>!!e.querySelector('canvas')&&/C\\s+\\d+\\.\\d{2}/.test(e.innerText))`;
async function widths(label,selector){
  const checks=[];
  for(const width of [320,390,430,768,1440]){
    await s.viewport(width,844,{mobile:width<768});
    const report=await s.eval(`(()=>{const root=document.documentElement,w=root.clientWidth; const elements=[...document.querySelectorAll(${JSON.stringify(selector)})];return {width:w,doc:root.scrollWidth,count:elements.length,outside:elements.filter(e=>{const b=e.getBoundingClientRect();return b.left<-2||b.right>w+2}).map(e=>e.className)}})()`);
    checks.push(report);stop();
  }
  console.log(JSON.stringify({label,checks}));
  assert.ok(checks.every(r=>r.doc<=r.width+2&&r.count>0&&!r.outside.length),label+' exceeds viewport');
}
try {
  await s.send('Network.setBlockedURLs',{urls:['*/api/internal/conversion*','*googlesyndication.com/*','*doubleclick.net/*','*googleadservices.com/*','*fundingchoicesmessages.google.com/*','*google-analytics.com/*','*googletagmanager.com/*']});
  await s.viewport(390,844,{mobile:true});
  await s.goto(base+'/charts',{settleMs:800});
  await wait(panelCount(1));await wait(allCharts(1));
  await widths('Single populated chart','.cp-workspace-panel,.cp-workspace-controls');
  await click('.cp-workspace-layouts button',1);await wait(allCharts(2));
  await widths('Two populated charts','.cp-workspace-panel,.cp-workspace-controls');
  const accountResolved=await s.eval("!document.querySelector('.cp-workspace-main')?.innerText.includes('Account status is unavailable.')");
  if(accountResolved){
    await s.type('input[aria-label="New layout name"]','QA layout');
    await click('.cp-workspace-templates button[type="submit"]');
    await wait("document.querySelector('.cp-workspace-main').innerText.includes('Layout saved on this device.')");
  }else{
    assert.equal(await s.eval("document.querySelector('.cp-workspace-templates button[type=submit]').disabled"),true);
    console.log('Unresolved account: daily research available; persistent layout writes disabled.');
  }
  await click('.cp-workspace-layouts button',2);await wait(allCharts(4));
  await widths('Four populated charts','.cp-workspace-panel,.cp-workspace-controls');
  if(accountResolved){await click('.cp-workspace-templates button[type="button"]',0);await wait(panelCount(2));console.log('Saved layout restored');}
  await s.viewport(390,844,{mobile:true});
  await s.goto(base+'/compare?symbols=AAPL,MSFT&range=3M',{settleMs:800});
  await wait("document.querySelector('.cp-compare-form input')?.value==='AAPL, MSFT'");
  await click('.cp-compare-form button[type=submit]');
  await wait("document.querySelectorAll('.cp-compare-legend>div').length===2");
  await wait("!!document.querySelector('[aria-label^=\"Correlation matrix\"]') && !!document.querySelector('[aria-label^=\"Comparison table\"]')");
  const compare=await s.eval(`({legend:document.querySelector('.cp-compare-legend').innerText,profile:document.querySelector('[aria-label^="Comparison table"]').innerText.slice(0,600),correlation:document.querySelector('[aria-label^="Correlation matrix"]').innerText})`);
  console.log(JSON.stringify(compare));assert.match(compare.profile,/AAPL/);assert.match(compare.profile,/MSFT/);assert.match(compare.correlation,/1\.000/);assert.doesNotMatch(compare.profile,/No exact row/);
  const annualButton=await s.eval("[...document.querySelectorAll('.cp-compare-main button')].findIndex(e=>e.textContent.trim()==='Load annual statements')");
  assert.ok(annualButton>=0);await click('.cp-compare-main button',annualButton);
  await wait("!!document.querySelector('[aria-label^=\"Annual financial statement comparison\"]')",40000);
  const annual=await s.eval(`({sources:[...document.querySelectorAll('[aria-label^="Annual financial statement comparison"] a[href^="https://www.sec.gov/"]')].length,header:document.querySelector('[aria-label^="Annual financial statement comparison"] thead').innerText})`);
  console.log(JSON.stringify(annual));assert.ok(annual.sources>=2,'Expected SEC source links');
  await widths('Populated compare tables and chart','.cp-compare-table,.cp-compare-form,.cp-compare-main>section');
  console.log('PASS: chart workspace and comparison live preview');
} catch(e){console.log(JSON.stringify({error:String(e),body:await s.eval("document.body.innerText.slice(0,1800)").catch(()=>null),http:s.failures.slice(0,12),console:s.console.filter(x=>/error/i.test(x)).slice(0,5)}));throw e;}
finally{await s.close();}
