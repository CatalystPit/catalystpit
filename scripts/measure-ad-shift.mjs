// ═══════════════════════════════════════════════════════════════════════════
//  MEASURE — WHAT THE ADVERTISEMENT DOES TO THE LAYOUT
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/measure-ad-shift.mjs
//   node scripts/measure-ad-shift.mjs --base http://127.0.0.1:3311
//   node scripts/measure-ad-shift.mjs --urls /consensus,/ticker/AAPL
//
// ⚠️ A CLS NUMBER ON ITS OWN IS NOT A DIAGNOSIS. 0.12 says the page moved; it does not say which
// element moved, what pushed it, when, or whether an advertisement was involved at all. This records
// EVERY layout-shift entry with its sources — the node that moved, its rect before and after, and
// the timestamp — so the ad's contribution is separated from everything else on the page rather
// than assumed.
//
// ⚠️ AND IT MEASURES BOTH VIEWPORTS, because the two have different answers. CLS counts only
// elements VISIBLE IN THE VIEWPORT, so an insertion below the fold on a 390px phone can score zero
// while the same insertion on a 1440px desktop scores a shift — and the reverse is true for a tall
// first block. A single-viewport measurement would license a wrong conclusion either way.
//
// ⚠️ IT ALSO REPORTS WHAT AD MARKUP EXISTS. There are two independent sources of advertising on
// this site: the <AdSlot/> placements in the repository, and Auto ads, which Google injects from an
// account setting with no code here at all (.google-auto-placed). A fix aimed at the wrong one
// would measure as no change.
import { browser } from './lib/cdp.mjs';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const BASE = argOf('--base', 'https://www.catalystpit.com').replace(/\/$/, '');
const URLS = argOf('--urls', '/,/consensus,/ticker/AAPL,/screener,/insiders').split(',');
const RUNS = Number(argOf('--runs', '1'));
// ⚠️ BLOCKING THE LOADER IS THE PRO EXPERIENCE, EXACTLY. A Pro subscriber never has the AdSense
// script created for them at all (see runAdsGate: no element, no request, no cookie), so a run with
// pagead2 blocked reproduces a Pro session's LAYOUT without needing a Pro session's credentials —
// and it is the only way to separate "the page shifts" from "the advertisement shifts it".
const BLOCK_ADS = args.includes('--block-ads');
const AD_HOSTS = ['*googlesyndication.com*', '*googletagservices.com*', '*doubleclick.net*',
  '*googleads.g.doubleclick.net*', '*adtrafficquality.google*'];

const VIEWPORTS = [
  { name: 'desktop 1440x900', width: 1440, height: 900, mobile: false, cpu: 1 },
  { name: 'mobile  390x844 4x', width: 390, height: 844, mobile: true, cpu: 4 },
];

// ⚠️ INSTALLED ON EVERY NEW DOCUMENT, NOT AFTER LOAD. A layout-shift entry that happened before the
// harness woke up is only reachable through a buffered observer registered before the document
// exists; polling getEntriesByType later returns what the buffer still holds, which is not the same
// guarantee. Same requirement as LCP and longtask.
const OBSERVER = `window.__s = { cls: 0, shifts: [] };
  const describe = (n) => {
    if (!n || !n.tagName) return '(detached)';
    let d = n.tagName.toLowerCase();
    if (n.id) d += '#' + n.id;
    const c = typeof n.className === 'string' ? n.className.trim() : '';
    if (c) d += '.' + c.split(/\\s+/).slice(0, 3).join('.');
    if (n.getAttribute && n.getAttribute('data-ad-status')) d += '[ad-status=' + n.getAttribute('data-ad-status') + ']';
    return d.slice(0, 90);
  };
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__s.cls += e.value;
        window.__s.shifts.push({
          value: Number(e.value.toFixed(4)),
          at: Math.round(e.startTime),
          sources: [...(e.sources || [])].slice(0, 4).map((s) => ({
            node: describe(s.node),
            fromY: s.previousRect ? Math.round(s.previousRect.y) : null,
            toY: s.currentRect ? Math.round(s.currentRect.y) : null,
            dy: s.previousRect && s.currentRect ? Math.round(s.currentRect.y - s.previousRect.y) : null,
          })),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch (e) {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__s.lcp = e.startTime; })
    .observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}`;

// What ad markup exists, where it sits, and whether it is above the fold.
const PROBE = `(() => {
  const vh = window.innerHeight;
  const ins = [...document.querySelectorAll('ins.adsbygoogle')].map((el) => {
    const r = el.getBoundingClientRect();
    const box = el.closest('div');
    return {
      slot: el.getAttribute('data-ad-slot') || '(auto)',
      status: el.getAttribute('data-ad-status') || el.getAttribute('data-adsbygoogle-status') || '(none)',
      h: Math.round(r.height),
      docY: Math.round(r.top + window.scrollY),
      aboveFold: r.top + window.scrollY < vh,
      containerH: box ? Math.round(box.getBoundingClientRect().height) : null,
    };
  });
  const text = document.body.innerText || '';
  return {
    ins,
    autoPlaced: document.querySelectorAll('.google-auto-placed').length,
    adLabels: (text.match(/Advertisement/g) || []).length,
    firstBlockH: (() => {
      const shell = document.getElementById('cp-shell');
      if (!shell) return null;
      return [...shell.children].slice(0, 6).map((c) => ({
        tag: c.tagName.toLowerCase() + (c.id ? '#' + c.id : ''),
        h: Math.round(c.getBoundingClientRect().height),
      }));
    })(),
    viewportH: vh,
    docH: Math.round(document.documentElement.scrollHeight),
  };
})()`;

console.log(`\nAD LAYOUT SHIFT — ${BASE} — ${new Date().toISOString()}`);
console.log(BLOCK_ADS
  ? "MODE: advertising BLOCKED — this is the layout a Pro subscriber gets"
  : 'MODE: advertising allowed — this is the layout a signed-out or free visitor gets');
console.log('='.repeat(96));

for (const vp of VIEWPORTS) {
  console.log(`\n\n${'#'.repeat(96)}\n## ${vp.name}\n${'#'.repeat(96)}`);
  const b = await browser();
  try {
    await b.send('Emulation.setDeviceMetricsOverride', {
      width: vp.width, height: vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile,
    });
    await b.send('Emulation.setCPUThrottlingRate', { rate: vp.cpu });
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVER });
    if (BLOCK_ADS) {
      await b.send('Network.enable');
      await b.send('Network.setBlockedURLs', { urls: AD_HOSTS });
    }

    for (const path of URLS) {
      for (let run = 0; run < RUNS; run += 1) {
        await b.goto(BASE + path, { settleMs: 9000 });
        const s = await b.eval('window.__s');
        const p = await b.eval(PROBE);
        console.log(`\n${path}${RUNS > 1 ? `  run ${run + 1}` : ''}`);
        console.log(`  CLS ${Number(s.cls || 0).toFixed(4)}   LCP ${Math.round(s.lcp || 0)} ms`
          + `   doc ${p.docH}px in a ${p.viewportH}px viewport`);
        if (!s.shifts.length) console.log('  no layout shift recorded');
        for (const sh of s.shifts) {
          console.log(`  shift ${sh.value.toFixed(4)} at ${sh.at} ms`);
          for (const src of sh.sources) {
            console.log(`      ${src.node}   y ${src.fromY} -> ${src.toY}`
              + `${src.dy === null ? '' : `  (${src.dy > 0 ? '+' : ''}${src.dy}px)`}`);
          }
        }
        console.log(`  ad units: ${p.ins.length}   auto-placed: ${p.autoPlaced}`
          + `   "Advertisement" labels: ${p.adLabels}`);
        for (const i of p.ins) {
          console.log(`      slot ${i.slot}  status ${i.status}  ins ${i.h}px  container ${i.containerH}px`
            + `  at y=${i.docY}  ${i.aboveFold ? 'ABOVE THE FOLD' : 'below the fold'}`);
        }
        if (p.firstBlockH) {
          console.log(`  #cp-shell children: ${p.firstBlockH.map((c) => `${c.tag} ${c.h}px`).join('  |  ')}`);
        }
      }
    }
  } finally { await b.close(); }
}

console.log('\n' + '='.repeat(96));
console.log('⚠️  CLS counts only elements visible in the viewport, so a placement below the fold on one'
  + '\n    viewport can score zero and score on another. Both numbers above are the result.');
