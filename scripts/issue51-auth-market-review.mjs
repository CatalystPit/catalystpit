import assert from 'node:assert/strict';
import {browser} from './lib/cdp.mjs';
const base=process.env.PREVIEW_URL;
const s=await browser({headless:true});
const visible=async selector=>s.eval(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=0&&r.right<=document.documentElement.clientWidth})()`);
const exists=selector=>'!!document.querySelector('+JSON.stringify(selector)+')';
try {
  await s.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await s.goto(base+'/markets');
  await s.waitFor(exists('.cp-nav-quick-login'));
  assert(await visible('.cp-nav-quick-login'));
  await s.click('.cp-nav-quick-login');
  await s.waitFor('document.body.innerText.includes("This is a review preview.")',{timeoutMs:30000});
  assert.equal(await s.eval('location.pathname'),'/sign-in');
  console.log('390px direct Log In click works');
  await s.goto(base+'/markets');
  await s.click('.cp-nav-burger');
  for(const path of ['/watchlist','/portfolio']){
    await s.waitFor(exists('#cp-mobile-menu a[href="'+path+'"]'));
  }
  console.log('390px hamburger contains Watchlist and Portfolio');
  for(const path of ['/watchlist','/portfolio']){
    await s.goto(base+path);
    await s.waitFor('document.body.innerText.includes("This is a review preview.")',{timeoutMs:30000});
    const state=await s.eval('({url:location.pathname,back:new URL(location.href).searchParams.get("redirect_url"),link:Array.from(document.querySelectorAll("a")).find(a=>a.textContent.includes("Sign in on CatalystPit"))?.href,width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})');
    console.log(path,state);assert.equal(state.url,'/sign-in');assert.equal(state.back,path);assert.equal(state.link,'https://www.catalystpit.com/sign-in?redirect_url='+encodeURIComponent(path));assert(state.scroll<=state.width+2);
  }
  await s.send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await s.goto(base+'/markets');
  await s.waitFor(exists('.cp-nav-auth a[href="/sign-in"]'));
  assert(await visible('.cp-nav-auth a[href="/sign-in"]'));
  console.log('1440px desktop Log In visible');
  await s.goto('https://www.catalystpit.com/sign-in?redirect_url=%2Fwatchlist');
  await s.waitFor('!!document.querySelector("input[type=email],input[name=identifier]") && !!document.querySelector("input[type=password]")',{timeoutMs:30000});
  console.log('Production login form visible; no account access attempted.');
  console.log('PASS: remaining sign-in navigation and private page boundary QA');
} finally {await s.close();}
