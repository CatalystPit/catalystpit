// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — THE PUBLIC PROFILES IN A REAL BROWSER
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-profile-browser.mjs
//   node scripts/verify-profile-browser.mjs http://127.0.0.1:3311
//
// ⚠️ THE RISK HERE CANNOT BE SEEN FROM THE SOURCE OR FROM THE SERVED HTML.
//
// Both profile pages render their interactive view over the server's markup once their mount
// fetches land, and Googlebot runs JavaScript — so the DOM that gets indexed is the hydrated one.
// The research block was deliberately placed outside the loading branch so it survives, and the
// member page's h1 had to be moved to the server with the client's copy demoted to a plain element
// so the document carries exactly one. Whether either actually holds is a measurement.
//
// A hydration mismatch would also throw the server's markup away silently: the copy a crawler read
// would be the copy nobody looks at, and no regex over the .jsx would notice.
import { browser } from './lib/cdp.mjs';
const BASE = process.argv[2] || 'https://www.catalystpit.com';
const b = await browser();
const fails = [];
const ok = (w, c, d = '') => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${w}${d ? '  — ' + d : ''}`); if (!c) fails.push(w); };
try {
  for (const [url, waitFor, label] of [
    [`${BASE}/institutions/berkshire-hathaway`, 'document.querySelectorAll("img").length > 3', 'manager'],
    [`${BASE}/politicians/C001055`, 'document.body.innerText.includes("matching")', 'member'],
  ]) {
    console.log(`\n${label}: ${url}`);
    await b.goto(url, { settleMs: 4000 });
    try { await b.waitFor(waitFor, { timeoutMs: 20000 }); ok(`${label}: hydrated`, true); }
    catch (e) { ok(`${label}: hydrated`, false, e.message); }
    const d = await b.eval(`({
      // ⚠️ THE CONSENT DIALOG HAS ITS OWN h1, ON EVERY PAGE. Funding Choices injects it inside
      // .fc-dialog-header, so a raw count is 2 on production and 1 on a local build where the CMP
      // never loads — a measurement that reports a defect only in the environment that has no
      // consent banner. The document's own headings are what this asserts.
      h1: [...document.querySelectorAll('h1')].filter((h) => !h.closest('[class^=fc-], [class*=" fc-"]')).length,
      h2: document.querySelectorAll('h2').length,
      times: document.querySelectorAll('time').length,
      tbody: document.querySelectorAll('tbody').length,
      details: document.querySelectorAll('details').length,
      tickerLinks: new Set([...document.querySelectorAll('a[href^="/ticker/"]')].map(a=>a.getAttribute('href'))).size,
      secLinks: [...document.querySelectorAll('a')].filter(a=>/sec\.gov|house\.gov|senate\.gov/.test(a.href)).length,
      words: document.body.innerText.trim().split(/\s+/).length,
      hasSummary: /WHAT WE HOLD ON|DISCLOSED STOCK TRANSACTIONS/.test(document.body.innerText),
      hasLimits: /DOES AND DOES NOT SHOW/.test(document.body.innerText),
      badText: (document.body.innerText.match(/\b(null|undefined|NaN)\b/g)||[]).length
    })`);
    console.log('   ', JSON.stringify(d));
    ok(`${label}: exactly one h1 after hydration`, d.h1 === 1, String(d.h1));
    ok(`${label}: the research headings survived`, d.h2 >= 4, String(d.h2));
    ok(`${label}: the dates survived`, d.times >= 15, String(d.times));
    ok(`${label}: the tables survived`, d.tbody >= 2, String(d.tbody));
    ok(`${label}: the limits are in the accessibility tree`, d.details >= 1, String(d.details));
    ok(`${label}: the answer paragraph survived`, d.hasSummary === true);
    ok(`${label}: the limits survived`, d.hasLimits === true);
    ok(`${label}: no placeholder text`, d.badText === 0, String(d.badText));
    ok(`${label}: official source links present`, d.secLinks >= 1, String(d.secLinks));
    const errs = (b.console || []).filter((c) => c.type === 'error');
    ok(`${label}: no console error`, errs.length === 0, errs.map((e) => String(e.text).slice(0, 110)).join(' | '));
    // ⚠️ FOUR EXCLUSIONS, AND EVERY ONE IS THE HARNESS RATHER THAN THE PAGE. Measured locally:
    // /_vercel/insights/script.js is a 404 anywhere but Vercel; clerk.catalystpit.com answers 400
    // because the production Clerk keys are domain-locked and this run uses a syntactically valid
    // fake; /api/pit/token depends on that same session. Running this against production exercises
    // all four for real, which is where they belong.
    const bad = (b.failures || []).filter((f) => !/favicon|logo|conversion/.test(String(f)))
      .filter((f) => !/_vercel\/insights|clerk\.catalystpit\.com|\/api\/pit\/token/.test(String(f)));
    ok(`${label}: no failing request`, bad.length === 0, bad.join(' | '));
    const hyd = (b.console || []).filter((c) => /hydrat|did not match|Minified React error #4\d\d/i.test(String(c.text)));
    ok(`${label}: no hydration mismatch`, hyd.length === 0, hyd.map((h) => String(h.text).slice(0, 140)).join(' | '));
    // mobile
    await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await b.goto(url, { settleMs: 3500 });
    const mob = await b.eval(`({ overflow: document.documentElement.scrollWidth - window.innerWidth,
      h2: document.querySelectorAll('h2').length })`);
    ok(`${label}: no horizontal page overflow at 390px`, mob.overflow <= 2, String(mob.overflow));
    ok(`${label}: the research is present at 390px`, mob.h2 >= 4, String(mob.h2));
    await b.send('Emulation.clearDeviceMetricsOverride');
  }
} finally { await b.close(); }
console.log(`\n${fails.length ? 'FAILURES:\n  ' + fails.join('\n  ') : 'all clear'}`);
process.exit(fails.length ? 1 : 0);
