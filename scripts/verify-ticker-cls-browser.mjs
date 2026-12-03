// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY IN REAL CHROME — THE TICKER TEMPLATE'S FIRST PAINT IS ITS FINAL LAYOUT
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-ticker-cls-browser.mjs
//   node scripts/verify-ticker-cls-browser.mjs --base http://127.0.0.1:3317
//   node scripts/verify-ticker-cls-browser.mjs --cold          (cache disabled per load)
//   node scripts/verify-ticker-cls-browser.mjs --block-ads      (the Pro layout)
//
// ⚠️ A SOURCE ASSERTION CANNOT VERIFY THIS ONE. The claim is "the identity card's height never
// changes after it is first painted", which is a statement about frames in a browser, not about
// text in a file. The last change shipped an inline script that was a SyntaxError in the built page
// while every source assertion passed; the only thing that caught it was a browser assertion that
// checked for the attribute the script was supposed to set. Same rule here.
//
// ⚠️ AND IT SAMPLES THE COMPUTED HEIGHT EVERY FRAME RATHER THAN READING layout-shift SOURCES.
// A layout-shift entry names a node whenever its RECT changes, height included — so the identity
// card is named every time anything inside it loads, whether or not the card moved. Attributing
// those entries to this fix would both over- and under-report it. One distinct height across every
// frame after the card exists is the claim, and it is unambiguous.
import { browser } from './lib/cdp.mjs';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const BASE = argOf('--base', 'https://www.catalystpit.com').replace(/\/$/, '');
const COLD = args.includes('--cold');
const BLOCK_ADS = args.includes('--block-ads');
const AD_HOSTS = ['*googlesyndication.com*', '*googletagservices.com*', '*doubleclick.net*',
  '*googleads.g.doubleclick.net*', '*adtrafficquality.google*'];

// A mega cap with every family populated, a mid cap, a cyclical, a recent listing and a mega cap
// whose consensus was measured as the slowest of the set — not five of the same shape.
const SYMBOLS = (argOf('--symbols', 'AAPL,MSFT,F,PLTR,KO')).split(',');
const CLS_TARGET = Number(argOf('--target', '0.1'));
const CLS_GOAL = Number(argOf('--goal', '0.05'));

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, mobile: false, cpu: 1 },
  { name: 'mobile', width: 390, height: 844, mobile: true, cpu: 4 },
];

let pass = 0;
const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`    ok    ${what}`); } else {
    fails.push(`${what}${detail ? `  — ${detail}` : ''}`);
    console.log(`    FAIL  ${what}${detail ? `  — ${detail}` : ''}`);
  }
};

// ⚠️ INSTALLED BEFORE THE DOCUMENT EXISTS. A buffered observer registered after load cannot reach a
// shift that happened during it, and the frame sampler has to be running before the first paint.
const OBSERVER = `window.__v = { cls: 0, shifts: [], frames: [], lcp: 0, mountedAt: null };
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__v.cls += e.value;
        window.__v.shifts.push({ value: Number(e.value.toFixed(4)), at: Math.round(e.startTime) });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch (e) {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__v.lcp = e.startTime; })
    .observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  var tick = function () {
    try {
      var root = document.querySelectorAll('#cp-shell > div > div')[1];
      if (root) {
        var kids = [].slice.call(root.children).map(function (c) {
          return Math.round(c.getBoundingClientRect().height);
        }).filter(function (h) { return h > 0; });
        // ⚠️ THE LOADING STATE HAS THREE BLOCKS (shell, research, next-steps) AND THE LOADED PAGE
        // HAS THIRTEEN-ODD, because Hero returns a fragment. Five is the threshold that says
        // ValidView is on screen; below it, the first block is the SEO shell and its height is a
        // different measurement entirely.
        var mounted = kids.length >= 5;
        var f = { at: Math.round(performance.now()), n: kids.length, first: kids[0] || 0,
          sig: kids.join('|'), mounted: mounted };
        var last = window.__v.frames[window.__v.frames.length - 1];
        if (!last || last.sig !== f.sig) window.__v.frames.push(f);
        if (mounted && window.__v.mountedAt == null) window.__v.mountedAt = f.at;
      }
    } catch (e) {}
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);`;

// What the finished page actually contains.
const PROBE = `(() => {
  const root = document.querySelectorAll('#cp-shell > div > div')[1];
  const kids = root ? [].slice.call(root.children) : [];
  const h = (el) => el ? Math.round(el.getBoundingClientRect().height) : null;
  const text = document.body.innerText || '';
  // An element that reserves real height and holds nothing is the empty-box defect.
  //
  // ⚠️ SCOPED TO THE IDENTITY CARD, AND REPORTED SITEWIDE SEPARATELY. The page-wide count is 3 on
  // every ticker URL and was 3 before this change — they are the chart's own sizing containers, and
  // asserting on them here would fail a correct fix for something it did not do. What this fix must
  // not do is reserve space for a panel that may not arrive, and that space would be in the
  // identity card, so that is what the assertion looks at.
  const emptyIn = (scope) => (scope ? [].slice.call(scope.querySelectorAll('div')) : []).filter((el) => {
    if (el.children.length || (el.textContent || '').trim()) return false;
    return el.getBoundingClientRect().height >= 60;
  });
  const identity = kids[0] || null;
  const pageEmpty = emptyIn(document.getElementById('cp-shell'));
  return {
    blocks: kids.map(h).filter((x) => x > 0),
    identityH: h(identity),
    consensusInIdentity: !!(identity && /PIT CONSENSUS/.test(identity.innerText || '')),
    consensusAnywhere: /PIT CONSENSUS/.test(text),
    hasChart: !!document.querySelector('.tk-hero-grid') && /Price chart/i.test(text),
    chartH: (() => {
      const el = [].slice.call(kids).find((c) => /Price chart/i.test(c.innerText || ''));
      return h(el);
    })(),
    // ⚠️ THE PAGE'S OWN h1, NOT THE DOCUMENT'S. The consent platform injects an h1 of its own on
    // every page on this site, so a document-wide count is 2 everywhere and says nothing about the
    // ticker template. #cp-shell is our markup.
    h1: document.querySelectorAll('#cp-shell h1').length,
    h1text: (document.querySelector('#cp-shell h1') || {}).innerText || '',
    emptyReserved: emptyIn(identity).length,
    pageEmpty: pageEmpty.length,
    pageEmptyWhere: pageEmpty.slice(0, 4).map((el) => {
      const p = el.parentElement;
      return (p ? (p.className || p.tagName).toString().slice(0, 30) : '?') + ' > ' + Math.round(el.getBoundingClientRect().height) + 'px';
    }),
    overflow: Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth),
    docH: Math.round(document.documentElement.scrollHeight),
    adUnits: document.querySelectorAll('ins.adsbygoogle').length,
  };
})()`;

console.log(`\nTICKER FIRST-PAINT STABILITY — ${BASE} — ${new Date().toISOString()}`);
console.log(`cache ${COLD ? 'COLD (disabled)' : 'warm'}   advertising ${BLOCK_ADS ? 'BLOCKED (the Pro layout)' : 'allowed (free / signed-out)'}`);
console.log(`target CLS < ${CLS_TARGET}, goal < ${CLS_GOAL}`);
console.log('='.repeat(100));

const table = [];

for (const vp of VIEWPORTS) {
  console.log(`\n\n${'#'.repeat(100)}\n## ${vp.name}  ${vp.width}x${vp.height}${vp.cpu > 1 ? `  ${vp.cpu}x CPU` : ''}\n${'#'.repeat(100)}`);
  const b = await browser();
  try {
    await b.send('Emulation.setDeviceMetricsOverride', {
      width: vp.width, height: vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile,
    });
    await b.send('Emulation.setCPUThrottlingRate', { rate: vp.cpu });
    await b.send('Network.enable');
    if (COLD) await b.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (BLOCK_ADS) await b.send('Network.setBlockedURLs', { urls: AD_HOSTS });
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVER });

    for (const sym of SYMBOLS) {
      const url = `${BASE}/ticker/${sym}`;
      await b.goto(url, { settleMs: 6000 });
      const v = await b.eval('window.__v');
      const p = await b.eval(PROBE);
      const errs = (b.console || []).filter((c) => /error/i.test(c));

      console.log(`\n  /ticker/${sym}`);
      if (!v || v.__err || !p || p.__err) { ok(`${sym}: the probe ran`, false, (v && v.__err) || (p && p.__err)); continue; }

      const mountedFrames = v.frames.filter((f) => f.mounted);
      const heights = [...new Set(mountedFrames.map((f) => f.first))];
      console.log(`    CLS ${v.cls.toFixed(4)}   LCP ${Math.round(v.lcp)} ms   page complete at ${v.mountedAt == null ? 'n/a' : `${v.mountedAt} ms`}   doc ${p.docH}px`);
      console.log(`    identity card ${p.identityH}px, heights seen after it was painted: ${heights.join(', ') || 'none'}`);
      if (v.shifts.length) {
        console.log(`    shifts: ${v.shifts.map((s) => `${s.value.toFixed(4)}@${s.at}ms`).join('  ')}`);
      } else console.log('    shifts: none');

      table.push({ vp: vp.name, sym, cls: v.cls, lcp: Math.round(v.lcp), complete: v.mountedAt,
        identityH: p.identityH, heights: heights.length });

      // ── THE CLAIM ────────────────────────────────────────────────────────────────────────────
      ok(`${sym}: ⚠️ the identity card is painted at its final height and never changes`,
        heights.length === 1,
        heights.length === 0 ? 'the card never appeared at all' : `${heights.length} different heights: ${heights.join(' → ')}`);

      ok(`${sym}: CLS is under ${CLS_TARGET}`, v.cls < CLS_TARGET, `CLS ${v.cls.toFixed(4)}`);
      ok(`${sym}: CLS is under the ${CLS_GOAL} goal`, v.cls < CLS_GOAL, `CLS ${v.cls.toFixed(4)}`);

      // ── NOTHING WAS HIDDEN OR REMOVED TO GET THERE ──────────────────────────────────────────
      ok(`${sym}: the consensus reading is on the page`, p.consensusAnywhere,
        'no PIT CONSENSUS panel — the research was dropped, not stabilised');
      ok(`${sym}: and it is still inside the identity card where it has always been`,
        p.consensusInIdentity, 'it moved out of the identity card — that is a layout change, not this fix');
      ok(`${sym}: the chart is present`, p.hasChart, 'the chart or the hero grid is missing');
      ok(`${sym}: exactly one h1 in our own markup, naming the security`,
        p.h1 === 1 && p.h1text.includes(sym),
        `${p.h1} h1(s) inside #cp-shell, first reads "${p.h1text.replace(/\n/g, ' ').slice(0, 40)}"`);

      // ── AND NOTHING EMPTY WAS RESERVED ──────────────────────────────────────────────────────
      ok(`${sym}: ⚠️ the identity card reserves no empty space`, p.emptyReserved === 0,
        `${p.emptyReserved} childless box(es) of 60px+ in the identity card`);
      if (p.pageEmpty) console.log(`    (sitewide, pre-existing: ${p.pageEmpty} childless 60px+ box(es) — ${p.pageEmptyWhere.join(', ')})`);

      // ── NO COLLATERAL ───────────────────────────────────────────────────────────────────────
      ok(`${sym}: no horizontal overflow`, p.overflow <= 1, `${p.overflow}px wider than the viewport`);
      ok(`${sym}: no console error (a hydration mismatch logs one)`, errs.length === 0,
        errs.slice(0, 2).join(' | '));
      if (BLOCK_ADS) {
        ok(`${sym}: a Pro layout carries no ad unit`, p.adUnits === 0, `${p.adUnits} ins.adsbygoogle`);
      }
    }
  } finally {
    await b.close();
  }
}

console.log(`\n\n${'='.repeat(100)}`);
console.log('SUMMARY');
console.log(`${'viewport'.padEnd(9)}${'symbol'.padEnd(8)}${'CLS'.padStart(8)}${'LCP'.padStart(8)}${'complete'.padStart(10)}${'identity'.padStart(10)}${'heights'.padStart(9)}`);
for (const r of table) {
  console.log(`${r.vp.padEnd(9)}${r.sym.padEnd(8)}${r.cls.toFixed(4).padStart(8)}${String(r.lcp).padStart(8)}${String(r.complete == null ? '-' : `${r.complete}ms`).padStart(10)}${String(`${r.identityH}px`).padStart(10)}${String(r.heights).padStart(9)}`);
}
const worst = table.reduce((a, r) => (r.cls > a ? r.cls : a), 0);
console.log(`\nworst CLS across ${table.length} measurements: ${worst.toFixed(4)}`);
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log('\nfailures:');
  for (const f of fails) console.log(`  - ${f}`);
}
process.exit(fails.length ? 1 : 0);
