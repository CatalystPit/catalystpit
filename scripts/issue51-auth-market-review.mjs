import assert from 'node:assert/strict';
import postgres from 'postgres';
import {browser} from './lib/cdp.mjs';
import {resolveCatalystIdentity} from '../src/lib/markets/catalyst-identities.mjs';
const base=process.env.PREVIEW_URL;
const s=await browser({headless:true});
const db=postgres(process.env.DATABASE_URL_READONLY,{max:1});
try {
  const expected=['AEIS','ALB','ANT','ASTS','KNOP','MFM'];
  await s.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await s.goto(base+'/markets');
  await s.waitFor('!!document.querySelector(".cp-nav-quick-login") && !!document.querySelector("[aria-label=\\\"Catalyst moves; scroll for all columns\\\"] tbody tr")',{timeoutMs:30000});
  const rows=await s.eval('Array.from(document.querySelectorAll("[aria-label=\\\"Catalyst moves; scroll for all columns\\\"] tbody tr")).map(r=>({ticker:r.querySelector("a[href^=\\\"/ticker/\\\"]")?.textContent.trim(),cells:Array.from(r.cells).map(c=>c.innerText.trim())})).filter(r=>r.ticker)');
  console.log('Displayed catalyst rows:',JSON.stringify(rows));
  assert(rows.length>0);
  const symbols=[...new Set([...rows.map(r=>r.ticker),...expected])];
  const refs=await db.begin('read only',async tx=>tx`
    select t.ticker, i.name as master_name, i.source as master_source,
           a.company as stock_company, a.sector as stock_sector, a.sic_code as stock_sic,
           m.name as meta_name, m.sector as meta_sector, m.sic_code as meta_sic, m.source as meta_source
    from unnest(${tx.array(symbols)}::text[]) as t(ticker)
    left join security_identity i on i.ticker=t.ticker
    left join screener_stocks a on a.ticker=t.ticker
    left join screener_meta m on m.ticker=t.ticker
  `);
  const resolved=refs.map(resolveCatalystIdentity).filter(Boolean);
  console.log('Reported six identities (read-only approved sources):',JSON.stringify(resolved.filter(r=>expected.includes(r.ticker))));
  for(const row of rows){
    const r=resolved.find(x=>x.ticker===row.ticker);
    if(r?.company) assert(!['—','Name unavailable',''].includes(row.cells[1]),row.ticker+' company blank despite source');
    if(r?.sector) assert(!['—','Unclassified',''].includes(row.cells[2]),row.ticker+' sector blank despite source');
  }
  const nav=(selector)=>s.eval(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height,display:getComputedStyle(e).display}})()`);
  for(const selector of ['.cp-nav-quick-login','.cp-nav-burger']){
    const r=await nav(selector);console.log('Mobile navigation',selector,r);assert(r&&r.left>=0&&r.right<=390&&r.height>=38&&r.width>0);
  }
  assert(await s.eval('document.documentElement.scrollWidth <= document.documentElement.clientWidth+2'));
  await s.click('.cp-nav-burger');
  await s.waitFor('!!document.querySelector("#cp-mobile-menu a[href=\\\"/watchlist\\\"]")');
  for(const path of ['/watchlist','/portfolio']){
    assert(await s.eval('!!document.querySelector("#cp-mobile-menu a[href='+JSON.stringify(path)+']")'));
  }
  for(const path of ['/watchlist','/portfolio']){
    await s.goto(base+path);
    await s.waitFor('document.body.innerText.includes("This is a review preview.")',{timeoutMs:30000});
    const state=await s.eval('({url:location.pathname,back:new URL(location.href).searchParams.get("redirect_url"),link:Array.from(document.querySelectorAll("a")).find(a=>a.textContent.includes("Sign in on CatalystPit"))?.href,width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})');
    console.log(path,state);assert.equal(state.url,'/sign-in');assert.equal(state.back,path);assert.equal(state.link,'https://www.catalystpit.com/sign-in?redirect_url='+encodeURIComponent(path));assert(state.scroll<=state.width+2);
  }
  await s.send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await s.goto(base+'/markets');
  await s.waitFor('!!document.querySelector(".cp-nav-auth a[href=\\\"/sign-in\\\"]")');
  const desktop=await nav('.cp-nav-auth a[href="/sign-in"]');console.log('Desktop sign in',desktop);assert(desktop&&desktop.width>0&&desktop.right<=1440);
  await s.goto('https://www.catalystpit.com/sign-in?redirect_url=%2Fwatchlist');
  await s.waitFor('!!document.querySelector("input[type=email]") && !!document.querySelector("input[type=password]")',{timeoutMs:30000});
  console.log('Live production login form displayed; no credentials or account data accessed.');
  console.log('PASS: market identities, mobile/desktop sign-in, watchlist and portfolio preview boundaries, live sign-in form');
} finally {await s.close();await db.end();}
