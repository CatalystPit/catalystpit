// ─────────────────────────────────────────────────────────────────────────────
// WHAT /consensus COSTS A PHONE, MEASURED RATHER THAN ESTIMATED.
//
//   node scripts/measure-consensus-weight.mjs
//   node scripts/measure-consensus-weight.mjs --base http://127.0.0.1:3311
//   node scripts/measure-consensus-weight.mjs --url /scan
//
// ⚠️ THE FIRST THING THIS MEASURED OVERTURNED THE PREMISE. /consensus was described as "an
// approximately 3 MB HTML response", and the document really is 2.31 MB of text — but it transfers
// in 149,009 bytes under brotli and 167,975 under gzip. The cost of this page was never bandwidth;
// it is parse, allocation and main-thread time, which is a different problem with a different fix.
//
// So three things are measured separately, because they are three different costs:
//
//   1. BYTES ON THE WIRE, per encoding, with no automatic decompression.
//   2. THE DOCUMENT'S COMPOSITION — markup against the RSC flight payload, decompressed, because
//      that is what the browser must parse and keep.
//   3. WHAT THE PAGE THEN FETCHES ANYWAY, on a throttled mobile profile, with the real timings.
//
// ── BASELINE, production at 34c18ba4, Pixel-7 metrics, 4× CPU throttle ──────
//
//   wire (brotli)      149,009 B        document (decompressed)  2,309,002 B
//   markup               924,286 B      flight payload           1,387,292 B
//   mount fetch        /api/consensus-board?view=board   1,226,407 B decompressed
//   → the board is downloaded TWICE per visit: once inside the document as the server's props,
//     once again on mount. The client reads four fields of it — rows, universe, builtAt,
//     lockedCount — and the server reader already supplies all four.
// ─────────────────────────────────────────────────────────────────────────────
import { browser } from './lib/cdp.mjs';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const BASE = argOf('--base', 'https://www.catalystpit.com').replace(/\/$/, '');
const PATH = argOf('--url', '/consensus');
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;

// ── 1. bytes on the wire ───────────────────────────────────────────────────
console.log(`\n${BASE}${PATH}   ${new Date().toISOString()}`);
console.log('\n1. BYTES ON THE WIRE');
const wire = {};
for (const enc of ['br', 'gzip', 'identity']) {
  const r = await fetch(BASE + PATH, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1) CatalystPit-Verify/1.0', 'accept-encoding': enc },
  });
  // fetch() decompresses transparently, so the transferred size has to come from the header.
  const len = Number(r.headers.get('content-length')) || null;
  const body = await r.text();
  wire[enc] = len;
  console.log(`   accept-encoding ${enc.padEnd(9)} content-encoding=${(r.headers.get('content-encoding') || '-').padEnd(9)}`
    + `content-length=${len === null ? 'not sent (chunked)' : kb(len)}   decompressed=${kb(body.length)}`);
  if (enc === 'identity') {
    const scripts = [...body.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const flight = scripts.filter((s) => s.includes('self.__next_f')).reduce((a, b) => a + b.length, 0);
    const markup = body.replace(/<script[\s\S]*?<\/script>/g, '').length;
    console.log('\n2. DOCUMENT COMPOSITION, decompressed');
    console.log(`   markup          ${kb(markup).padStart(12)}   ${(markup / body.length * 100).toFixed(1)}%`);
    console.log(`   flight payload  ${kb(flight).padStart(12)}   ${(flight / body.length * 100).toFixed(1)}%`
      + '   (the server props, serialized for hydration)');
    console.log(`   <time> elements ${String((body.match(/<time[\s>]/g) || []).length).padStart(12)}`);
    console.log(`   h2 elements     ${String((body.match(/<h2[\s>]/g) || []).length).padStart(12)}`);
    console.log(`   ticker links    ${String(new Set([...body.matchAll(/href="(\/ticker\/[^"#?]+)"/g)].map((m) => m[1])).size).padStart(12)}`);
  }
}

// ── 3. what the page does on a phone ───────────────────────────────────────
console.log('\n3. ON A THROTTLED PHONE');
const b = await browser();
try {
  await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  // 4× is the mid-tier Android multiplier Lighthouse uses for a mobile run.
  await b.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // ⚠️ THE OBSERVERS HAVE TO EXIST BEFORE THE DOCUMENT DOES. getEntriesByType('longtask') returns
  // an empty list unless a PerformanceObserver was registered, and an LCP entry recorded before any
  // script ran is only reachable through a buffered observer. Both are installed on every new
  // document, so the numbers describe the whole load rather than the part after the harness woke up.
  await b.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__m = { long: [], lcp: 0, cls: 0 };
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.long.push(e.duration); })
        .observe({ type: 'longtask', buffered: true }); } catch (e) {}
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; })
        .observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; })
        .observe({ type: 'layout-shift', buffered: true }); } catch (e) {}`,
  });

  const t0 = Date.now();
  await b.goto(BASE + PATH, { settleMs: 9000 });
  const wall = Date.now() - t0;

  const vitals = await b.eval(`(() => {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const paints = performance.getEntriesByType('paint');
    const fcp = (paints.find((p) => p.name === 'first-contentful-paint') || {}).startTime || null;
    const mm = window.__m || { long: [], lcp: 0, cls: 0 };
    const res = performance.getEntriesByType('resource');
    const api = res.filter((r) => /consensus-board|api\\//.test(r.name))
      .map((r) => ({ name: r.name.split('/').slice(3).join('/').slice(0, 60),
        transfer: r.transferSize, decoded: r.decodedBodySize, ms: Math.round(r.duration) }));
    return {
      domContentLoaded: Math.round(nav.domContentLoadedEventEnd || 0),
      loadEvent: Math.round(nav.loadEventEnd || 0),
      fcp: fcp === null ? null : Math.round(fcp),
      transferTotal: res.reduce((a, r) => a + (r.transferSize || 0), 0),
      decodedTotal: res.reduce((a, r) => a + (r.decodedBodySize || 0), 0),
      docTransfer: nav.transferSize || null,
      docDecoded: nav.decodedBodySize || null,
      lcp: Math.round(mm.lcp || 0),
      cls: Number((mm.cls || 0).toFixed(4)),
      longTaskCount: mm.long.length,
      longTaskMs: Math.round(mm.long.reduce((a, t) => a + t, 0)),
      longestTaskMs: Math.round(Math.max(0, ...mm.long)),
      api,
      cards: document.querySelectorAll('h2').length,
      rows: document.querySelectorAll('a[href^="/ticker/"]').length,
    };
  })()`);

  console.log(`   wall clock to settle        ${wall} ms`);
  console.log(`   first contentful paint      ${vitals.fcp ?? '-'} ms`);
  console.log(`   largest contentful paint    ${vitals.lcp || '-'} ms`);
  console.log(`   cumulative layout shift     ${vitals.cls}`);
  console.log(`   DOMContentLoaded            ${vitals.domContentLoaded} ms`);
  console.log(`   load event                  ${vitals.loadEvent} ms`);
  console.log(`   document transfer           ${vitals.docTransfer ? kb(vitals.docTransfer) : '-'}`
    + `   decoded ${vitals.docDecoded ? kb(vitals.docDecoded) : '-'}`);
  console.log(`   all subresources transfer   ${kb(vitals.transferTotal)}   decoded ${kb(vitals.decodedTotal)}`);
  console.log(`   long tasks (>50ms)          ${vitals.longTaskCount}, ${vitals.longTaskMs} ms total,`
    + ` longest ${vitals.longestTaskMs} ms`);
  console.log(`   h2 after hydration          ${vitals.cards}`);
  console.log(`   ticker links after hydration ${vitals.rows}`);
  console.log('   API calls this page made:');
  for (const a of vitals.api) {
    console.log(`     ${a.name.padEnd(46)} transfer ${kb(a.transfer).padStart(10)}  decoded ${kb(a.decoded).padStart(10)}  ${a.ms} ms`);
  }
  // ⚠️ THE ONE TO WATCH. A board fetched here is a second copy of what the document already
  // carried — the whole point of the measurement.
  const dup = vitals.api.find((a) => /consensus-board/.test(a.name));
  console.log(`\n   → board refetched on mount: ${dup ? `YES, ${kb(dup.decoded)} decoded` : 'no'}`);

  const errs = (b.console || []).filter((c) => c.type === 'error');
  console.log(`   → console errors: ${errs.length}${errs.length ? ` (${errs.map((e) => String(e.text).slice(0, 80)).join(' | ')})` : ''}`);
} finally { await b.close(); }
