// ═══════════════════════════════════════════════════════════════════════════
//  MEASURE — THE TICKER TEMPLATE'S LOADING → LOADED SWAP
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/measure-ticker-swap.mjs
//   node scripts/measure-ticker-swap.mjs --urls /ticker/AAPL,/ticker/F
//   node scripts/measure-ticker-swap.mjs --base http://127.0.0.1:3311 --cold
//
// ⚠️ "div y 209 -> 766" IS NOT AN ATTRIBUTION. measure-ad-shift reports the shifting nodes on this
// template as bare `div` — no id, no class — because the whole page is inline-styled. That names
// the symptom and nothing else. This script exists to answer WHICH COMPONENT, by recording:
//
//   1. a DOM PATH and a text sample for every layout-shift source, so a node is identifiable;
//   2. the top-level block list of the content region BEFORE the swap and AFTER it, with heights,
//      which is what makes the height delta arithmetic rather than inference;
//   3. the heading text of each block, so "the block that grew 558px" has a name.
//
// ⚠️ THE SWAP IS A TREE REPLACEMENT, NOT A RESIZE. TickerPage renders TickerSeoShell while
// /api/ticker is in flight and ValidView afterwards; they are different components, so every block
// in the first tree is DETACHED and every block in the second is NEW. A detached node reports
// `currentRect` all zeroes, which is why the shift log shows `-> 0` moves that are not movements at
// all. Treating those as travel would put the fix in the wrong place.
import { browser } from './lib/cdp.mjs';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const BASE = argOf('--base', 'https://www.catalystpit.com').replace(/\/$/, '');
const URLS = argOf('--urls', '/ticker/AAPL').split(',');
const COLD = args.includes('--cold');

const VIEWPORTS = [
  { name: 'desktop 1440x900', width: 1440, height: 900, mobile: false, cpu: 1 },
  { name: 'mobile  390x844 4x', width: 390, height: 844, mobile: true, cpu: 4 },
];

// ⚠️ THE SAMPLER RUNS BEFORE THE DOCUMENT EXISTS and keeps running to the end of the load, because
// the swap it is here to catch happens once, at an unpredictable moment, and cannot be re-staged.
const OBSERVER = `window.__t = { cls: 0, shifts: [], frames: [], lcp: 0 };
  const idOf = (n) => {
    if (!n || !n.tagName) return '(detached)';
    let d = n.tagName.toLowerCase();
    if (n.id) d += '#' + n.id;
    const c = typeof n.className === 'string' ? n.className.trim() : '';
    if (c) d += '.' + c.split(/\\s+/).slice(0, 2).join('.');
    return d;
  };
  const pathOf = (n) => {
    const parts = [];
    let el = n;
    for (let i = 0; i < 5 && el && el.tagName; i += 1) {
      const sibs = el.parentNode ? [...el.parentNode.children].filter((s) => s.tagName === el.tagName) : [];
      const ix = sibs.length > 1 ? '[' + (sibs.indexOf(el) + 1) + ']' : '';
      parts.unshift(idOf(el) + ix);
      el = el.parentNode;
    }
    return parts.join(' > ');
  };
  const textOf = (n) => {
    if (!n || !n.innerText) return '';
    return n.innerText.replace(/\\s+/g, ' ').trim().slice(0, 70);
  };
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__t.cls += e.value;
        window.__t.shifts.push({
          value: Number(e.value.toFixed(4)),
          at: Math.round(e.startTime),
          sources: [...(e.sources || [])].slice(0, 5).map((s) => {
            const pr = s.previousRect; const cr = s.currentRect;
            const gone = cr && cr.width === 0 && cr.height === 0;
            return {
              path: pathOf(s.node),
              text: textOf(s.node),
              fromY: pr ? Math.round(pr.y) : null,
              toY: cr ? Math.round(cr.y) : null,
              fromH: pr ? Math.round(pr.height) : null,
              toH: cr ? Math.round(cr.height) : null,
              gone,
            };
          }),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch (e) {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__t.lcp = e.startTime; })
    .observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}

  // ⚠️ SAMPLED EVERY FRAME, NOT ON AN INTERVAL. The swap and the shift it causes happen in one
  // frame; a 100ms poll can land either side of it and report a tree that never shifted.
  var tick = function () {
    try {
      // ⚠️ THE CONTENT CONTAINER, NOT THE PAGE WRAPPER. The wrapper's children are only
      // [nav, content, footer], whose heights say the document grew and nothing about which block
      // grew. Hero returns a FRAGMENT, so its blocks are direct children of the content container
      // and this is the level the layout-shift paths actually name.
      var root = document.querySelectorAll('#cp-shell > div > div')[1] || null;
      if (root) {
        var blocks = [...root.children].map(function (c) {
          var r = c.getBoundingClientRect();
          var h2 = c.querySelector('h1,h2,h3');
          return { tag: idOf(c), h: Math.round(r.height), y: Math.round(r.top + window.scrollY),
            head: h2 ? (h2.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 34) : '' };
        }).filter(function (b) { return b.h > 0; });
        var sig = blocks.map(function (b) { return b.tag + ':' + b.h; }).join('|');
        var last = window.__t.frames[window.__t.frames.length - 1];
        if (!last || last.sig !== sig) {
          window.__t.frames.push({ at: Math.round(performance.now()), sig: sig, blocks: blocks,
            docH: Math.round(document.documentElement.scrollHeight) });
        }
      }
    } catch (e) {}
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);`;

console.log(`\nTICKER SWAP — ${BASE} — ${new Date().toISOString()}`);
console.log(COLD ? 'CACHE: cold (cache disabled per load)' : 'CACHE: warm (default browser cache)');
console.log('='.repeat(100));

for (const vp of VIEWPORTS) {
  console.log(`\n\n${'#'.repeat(100)}\n## ${vp.name}\n${'#'.repeat(100)}`);
  const b = await browser();
  try {
    await b.send('Emulation.setDeviceMetricsOverride', {
      width: vp.width, height: vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile,
    });
    await b.send('Emulation.setCPUThrottlingRate', { rate: vp.cpu });
    if (COLD) {
      await b.send('Network.enable');
      await b.send('Network.setCacheDisabled', { cacheDisabled: true });
    }
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVER });

    for (const u of URLS) {
      await b.goto(`${BASE}${u}`, { settleMs: 6000 });
      const r = await b.eval('window.__t');
      if (!r || r.__err) { console.log(`\n${u}\n  probe failed: ${r && r.__err}`); continue; }

      console.log(`\n${u}`);
      console.log(`  CLS ${r.cls.toFixed(4)}   LCP ${Math.round(r.lcp)} ms`);

      console.log(`\n  ── layout-shift entries, attributed ──`);
      if (!r.shifts.length) console.log('    none');
      for (const s of r.shifts) {
        console.log(`    ${s.value.toFixed(4)} at ${s.at} ms`);
        for (const src of s.sources) {
          const move = src.gone
            ? 'DETACHED (was ' + src.fromH + 'px at y=' + src.fromY + ')'
            : `y ${src.fromY}->${src.toY} (${src.toY - src.fromY >= 0 ? '+' : ''}${src.toY - src.fromY}px)  h ${src.fromH}->${src.toH}`;
          console.log(`        ${move}`);
          console.log(`          ${src.path}`);
          if (src.text) console.log(`          "${src.text}"`);
        }
      }

      console.log(`\n  ── the content region's top-level blocks, each time the list changed ──`);
      for (const f of r.frames) {
        console.log(`    @${f.at} ms   doc ${f.docH}px`);
        for (const blk of f.blocks) {
          console.log(`        ${String(blk.h).padStart(5)}px  y=${String(blk.y).padStart(5)}  ${blk.tag}${blk.head ? '   “' + blk.head + '”' : ''}`);
        }
      }
    }
  } finally {
    await b.close();
  }
}

console.log(`\n${'='.repeat(100)}`);
console.log('⚠️  A DETACHED source is a tree replacement, not a movement. The fix for those is to make');
console.log('    the two trees agree on height above the fold, not to animate or delay anything.');
