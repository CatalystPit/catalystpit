// Real desktop and mobile interactions, using the existing CDP harness.
// PREVIEW_URL is required; never silently exercise production instead.
import assert from 'node:assert/strict';
import { browser } from './lib/cdp.mjs';
import { PRESETS, PRESET_VIEW } from '../src/lib/screener-presets.mjs';
import { screenQuery } from '../src/lib/screener-state.mjs';

const base = process.env.PREVIEW_URL || process.argv[2];
if (!base) { console.error('PREVIEW_URL is required'); process.exit(2); }

const name = 'Insider Accumulation';
const query = screenQuery({ filters: PRESETS[name], ...PRESET_VIEW[name], page:0, ticker:'' });
const trigger = 'button[aria-label^="Why "]';
const modal = 'dialog.cp-evidence-dialog[open]';
const b = await browser({ headless:true });
try {
  for (const width of [1440,390]) {
    await b.viewport(width, 844, {mobile:width===390});
    await b.goto(base.replace(/\/$/,'')+'/screener?'+query);
    await b.waitFor(`document.querySelectorAll(${JSON.stringify(trigger)}).length > 1`, {timeoutMs:30000});
    const initial = await b.eval(`[location.href, document.querySelector(${JSON.stringify(trigger)}).getAttribute('aria-label')]`);
    const click = await b.click(trigger);
    assert.equal(click.covered,false,'Why here? must be physically clickable');
    await b.waitFor(`!!document.querySelector(${JSON.stringify(modal)})`);
    const read = () => b.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(modal)});
      const r = el.getBoundingClientRect();
      return { title: el.querySelector('h2').textContent, text: el.innerText,
        fits: r.left>=0 && r.right<=document.documentElement.clientWidth+1 && r.top>=0 && r.bottom<=innerHeight+1,
        focused: el.contains(document.activeElement),
        url:location.href, links:[...el.querySelectorAll('a')].map(a=>a.getAttribute('href')) };
    })()`);
    const first = await read();
    assert.equal(first.title, initial[1].replace(/^Why (.+) matches$/, 'Why $1 is here'));
    assert.match(first.text, /Reported buyer names \(90 days\)/);
    assert.match(first.text, /Required: ≥ 2/);
    assert.match(first.text, /Matches/);
    assert.ok(first.links.some(link=>link.endsWith('/insiders')));
    assert.ok(first.fits && first.focused,'dialog fits and contains focus');
    assert.equal(first.url,initial[0],'row action must not navigate');
    assert.equal((await b.click(modal+' button', {index:2})).covered,false);
    assert.notEqual((await read()).title,first.title,'next result changes the evidence');
    assert.equal((await b.click(modal+' button', {index:1})).covered,false);
    assert.equal((await read()).title,first.title,'previous returns to original evidence');
    for (const type of ['keyDown','keyUp']) await b.send('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await b.waitFor(`!document.querySelector(${JSON.stringify(modal)})`);
    assert.equal(await b.eval('location.href'),initial[0]);
    // Chart view has the same affordance and the same filter values.
    await b.goto(base.replace(/\/$/,'')+'/screener?'+screenQuery({filters: PRESETS[name], ...PRESET_VIEW[name], view:'Charts',page:0,ticker:''}));
    await b.waitFor(`!!document.querySelector('article button[aria-label^="Why "]')`,{timeoutMs:30000});
    assert.equal((await b.click('article '+trigger)).covered,false);
    await b.waitFor(`!!document.querySelector(${JSON.stringify(modal)})`);
    assert.match((await read()).text,/Required: ≥ 2/);
    assert.equal((await b.click(modal+' button')).covered,false);
    await b.waitFor(`!document.querySelector(${JSON.stringify(modal)})`);
    console.log(`PASS ${width}px: table and chart evidence, source link, no navigation, focus, close and next/previous`);
  }
} finally { await b.close(); }
