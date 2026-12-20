// Actual interaction on the delivered browser layout. No paid provider calls as a guest.
import assert from 'node:assert/strict';
import { browser } from './lib/cdp.mjs';
const BASE=(process.env.PREVIEW_URL || process.argv[2] || '').replace(/\/$/,'');
if(!BASE){console.error('PREVIEW_URL is required');process.exit(2);}
const b=await browser({headless:true});
const select=async(selector,value)=>{
 const changed=await b.eval(`(() => {const el=document.querySelector(${JSON.stringify(selector)});if(!el||!Array.from(el.options).some(o=>o.value===${JSON.stringify(value)}))return false;el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
 assert.equal(changed,true);
};
const fit=()=>b.eval('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2');
const tiles=()=>b.eval(`[...document.querySelectorAll('.cp-hm-board [data-heatmap-ticker]')].map(el=>{const r=el.getBoundingClientRect();return {ticker:el.dataset.heatmapTicker,area:r.width*r.height}})`);
const listRows=()=>b.eval(`[...document.querySelectorAll('#hm-constituents-list tbody tr')].map(el=>[...el.cells].map(c=>c.innerText.trim()))`);
const listOpen=()=>b.waitFor('!!document.querySelector("#hm-constituents-list tbody tr")',{timeoutMs:20000});
try{
 for(const width of [1440,390]){
   await b.viewport(width,844,{mobile:width===390});
   await b.goto(BASE+'/heatmap',{settleMs:3000});
   await b.waitFor('document.querySelectorAll(".cp-hm-board [data-heatmap-ticker]").length > 10',{timeoutMs:30000});
   assert.ok(await fit(),`initial board fits ${width}`);
   assert.deepEqual(await b.eval(`[...document.querySelectorAll('select[aria-label="Universe"] option')].map(o=>o.value)`),['sp500','nasdaq100','dow']);
   assert.equal(await b.eval(`document.querySelector('select[aria-label="Universe"]').value`),'sp500');
   assert.ok(await b.eval(`!document.querySelector('[data-heatmap-ticker="FNMFO"]')`),'preferred stock never appears');

   // First paint: at least half the viewport shows colored map, not controls or supporting tables.
   // Measure the actual board rectangle at scrollY=0, not its CSS or the total document height.
   const initialMap=await b.eval(`(() => {
     const map=document.querySelector('.cp-hm-board'), r=map.getBoundingClientRect();
     const list=document.querySelector('#heatmap-constituents').getBoundingClientRect();
     const summary=document.querySelector('#cp-sector-perf').getBoundingClientRect();
     return {y:scrollY,top:r.top,height:r.height,viewport:innerHeight,
       visible:Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(0,r.top)),
       listTop:list.top,summaryTop:summary.top,bottom:r.bottom};
   })()`);
   assert.equal(initialMap.y,0,'fresh navigation should begin at the top');
   assert.ok(initialMap.top<=initialMap.viewport*0.38,'map starts in the upper 38%: '+JSON.stringify(initialMap));
   assert.ok(initialMap.visible>=initialMap.viewport*0.48,'map occupies nearly half or more of initial viewport: '+JSON.stringify(initialMap));
   assert.ok(initialMap.listTop>=initialMap.bottom && initialMap.summaryTop>=initialMap.bottom,'tables below the map');
   console.log('PASS map first at '+width+'px: '+JSON.stringify(initialMap));
   // A sector with multiple stocks is obtained from the actual served choices.
   const sector=await b.eval(`[...document.querySelectorAll('select[aria-label="Sector"] option')].find(o=>o.innerText.includes('Technology'))?.value`);
   assert.ok(sector,'Technology sector exists');
   await select('select[aria-label="Sector"]',sector);
   await b.waitFor('document.querySelector("#hm-constituents-title").textContent.includes("Technology")');
   await select('select[aria-label="Tile sizing"]','cap');
   await b.waitFor("document.body.innerText.includes('Tiles sized by market capitalization')");
   const cap=await tiles();
   assert.ok(cap.length>2);
   await select('select[aria-label="Tile sizing"]','equal');
   await b.waitFor(`document.querySelector('select[aria-label="Tile sizing"]').value==='equal' && document.body.innerText.includes('equal security weights')`);
   await b.waitFor(`(() => {const a=[...document.querySelectorAll('.cp-hm-board [data-heatmap-ticker]')].map(e=>{const r=e.getBoundingClientRect();return r.width*r.height});return a.length>2&&Math.max(...a)/Math.min(...a)<1.12;})()`);
   const equal=await tiles();
   assert.ok(equal.length>=cap.length,'equal weight draws at least as many stocks in sector');
   assert.ok(await fit(),'equal-weight map fits viewport');
   assert.equal((await b.click('[data-heatmap-list-toggle]')).covered,false);
   await listOpen();
   assert.ok(await b.eval('document.querySelector(".cp-hm-board").getBoundingClientRect().bottom <= document.querySelector("#heatmap-constituents").getBoundingClientRect().top'),"expanded list never pushes map down");
   const initial=await listRows();
   assert.ok(initial.length>0 && initial.length<=25);
   assert.ok(await b.eval(`[...document.querySelectorAll('#hm-constituents-list tbody tr a')].every(a=>a.getAttribute('href').startsWith('/ticker/'))`));
   await select('select[aria-label="Sort securities"]','gainers');
   const ranked=await listRows();
   const numbers=ranked.map(r=>r[2]==='—'?null:Number(r[2].replace('%','')));
   assert.ok(numbers.every((v,i)=>v==null || i===0 || (numbers[i-1]!=null&&numbers[i-1]>=v)),'returns descending with unknown last');
   if(await b.eval('!!document.querySelector("[data-heatmap-list-next]:not(:disabled)")')){
     assert.equal((await b.click('[data-heatmap-list-next]')).covered,false);
     assert.notEqual((await listRows())[0][0],ranked[0][0]);
     assert.equal((await b.click('[data-heatmap-list-prev]')).covered,false);
   }
   assert.ok(await fit(),'open constituent list fits');
   const drill=await b.eval(`document.querySelector('button[data-heatmap-sector]')?.dataset.heatmapSector`);
   assert.ok(drill);
   assert.equal((await b.click('button[data-heatmap-sector]')).covered,false,'sector table drilldown physically clickable');
   await b.waitFor(`document.querySelector('select[aria-label="Sector"]').value===${JSON.stringify(drill)}`);
   await listOpen();
   assert.ok((await b.eval('document.querySelector("#hm-constituents-title").textContent')).includes(drill));
   // A new period must change both the table and list labels only when the new board arrives.
   assert.equal((await b.click('button[aria-pressed]',{index:1})).covered,false);
   await b.waitFor('document.querySelector("#cp-sector-perf").textContent.includes("1W")',{timeoutMs:30000});
   assert.ok(await b.eval(`document.querySelector('#hm-constituents-list thead').textContent.includes('1W return')`));
   assert.ok(await fit(),'changed window fits');
   for(const [id,label,expected] of [['dow','Dow Jones 30',30],['nasdaq100','Nasdaq-100',100],['sp500','S&P 500',500]]){
     await select('select[aria-label="Universe"]',id);
     await b.waitFor(`document.querySelector('[data-heatmap-membership]')?.textContent.includes('of ${expected} index companies') && document.querySelectorAll('.cp-hm-board [data-heatmap-ticker]').length > 0`,{timeoutMs:30000});
     assert.ok(await b.eval(`document.body.innerText.includes(${JSON.stringify(label)}) && !document.querySelector('[data-heatmap-ticker="FNMFO"]')`));
   }
   const hydration=b.console.filter(c=>/hydrat|did not match|Minified React error #(418|423|425)/i.test(c));
   assert.equal(hydration.length,0,hydration.join(' | '));
   console.log(`PASS ${width}px: cap/equal map, sector drilldown, constituent sort/page/links, window labels and viewport`);
 }
}finally{await b.close();}
