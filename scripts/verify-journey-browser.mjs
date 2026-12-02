// THE JOURNEY, COUNTED IN A REAL BROWSER.
//
//   node scripts/verify-journey-browser.mjs [--url=https://www.catalystpit.com]
//
// Screener → Ticker Research → Catalyst Intelligence → Watchlist or Portfolio → Alerts.
//
// ⚠️ THIS SUITE EXISTS BECAUSE THE JOURNEY LOOKED FINE IN THE SOURCE AND WAS BROKEN IN THE PAGE.
// Every destination had a route, a page and a nav entry, so grepping proved the product correct.
// Counting the links a reader can actually SEE told a different story:
//
//     /screener      52 links to ticker pages      discovery → research works
//     /consensus    400 links to ticker pages      the board → research works
//     /ticker/AAPL    2 links to ticker pages      research → anything: a dead end
//
// and in the header at 1440×900 — an ordinary desktop — exactly one of the seven primary nav links
// was visible, because the open docks consume the container the overflow rule measures. Screener
// was last in the priority order, so it was inside the More menu at 1920 as well.
//
// So the assertions here are about VISIBLE, FOLLOWABLE ANCHORS at real widths, which is the only
// form of "the navigation works" that a reader or a crawler experiences.
import { browser } from './lib/cdp.mjs';

const arg = (k, d) => { const v = (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1]; return v || d; };
const BASE = arg('url', 'https://www.catalystpit.com');
const SYM = 'AAPL';

let pass = 0; const fails = []; const notes = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); }
  else { fails.push(`${what}${detail ? `  — ${detail}` : ''}`); console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`); }
};
const section = (t) => console.log(`\n${t}`);

/** Internal anchors, bucketed by destination, with how many are actually visible. */
const LINKS = `(() => {
  const out = {};
  for (const a of document.querySelectorAll('a[href^="/"]')) {
    const href = (a.getAttribute('href') || '').split('?')[0].split('#')[0];
    const key = href.startsWith('/ticker/') ? '/ticker/*'
      : href.startsWith('/politicians/') ? '/politicians/*' : href;
    const r = a.getBoundingClientRect();
    out[key] = out[key] || { total: 0, visible: 0 };
    out[key].total += 1;
    if (r.width > 0 && r.height > 0) out[key].visible += 1;
  }
  return out;
})()`;

/** Header anchors only, so nav coverage is measured where navigation lives. */
const HEADER = `(() => {
  const h = document.querySelector('header') || document.body;
  return [...h.querySelectorAll('a[href^="/"]')].map((a) => ({
    href: a.getAttribute('href'),
    text: (a.textContent || '').trim().slice(0, 20),
    visible: a.getBoundingClientRect().width > 0,
  })).filter((x) => x.text);
})()`;

const b = await browser();
try {
  // ── 1. THE NAV CARRIES THE JOURNEY'S ENTRY POINT ─────────────────────────
  section('1. the primary navigation at real widths');
  for (const [w, h, label] of [[1920, 1080, 'wide desktop'], [1440, 900, 'desktop'], [390, 844, 'phone']]) {
    await b.viewport(w, h, { mobile: w < 500 });
    await b.goto(`${BASE}/ticker/${SYM}`, { settleMs: 6000 });
    const nav = await b.eval(HEADER);
    const hrefs = nav.map((x) => x.href);
    const visible = nav.filter((x) => x.visible).map((x) => x.href);
    console.log(`        ${label} ${w}px: ${visible.filter((x) => !x.startsWith('/u/')).length} visible header links`);

    // ⚠️ PRESENT IN THE DOM IS THE FLOOR, because the More menu renders its contents on open and a
    // crawler still follows them. Screener must at least be there.
    ok(`${label}: the Screener is in the header markup`, hrefs.includes('/screener'),
      JSON.stringify(hrefs.filter((x) => !x.startsWith('/u/')).slice(0, 10)));
    if (w >= 1440) {
      // At a desktop width the journey's entry point must be a link a reader can see without
      // opening a menu. This is the assertion the reordering was made for.
      ok(`${label}: the Screener link is VISIBLE without opening a menu`,
        visible.includes('/screener'),
        `visible: ${JSON.stringify(visible.filter((x) => !x.startsWith('/u/')))}`);
      ok(`${label}: Pit Consensus is visible too`, visible.includes('/consensus'),
        JSON.stringify(visible.filter((x) => !x.startsWith('/u/'))));
    } else {
      // A phone collapses to the hamburger by design; the links must still exist to be reachable.
      ok(`${label}: the nav collapses to a menu rather than dropping links`,
        hrefs.includes('/screener') && hrefs.includes('/consensus'));
    }
  }

  await b.viewport(1440, 900);

  // ── 2. DISCOVERY → RESEARCH ──────────────────────────────────────────────
  section('2. the screener feeds ticker research');
  await b.goto(`${BASE}/screener`, { settleMs: 7000 });
  const screener = await b.eval(LINKS);
  console.log(`        /screener → ${screener['/ticker/*']?.visible ?? 0} visible ticker links`);
  ok('the screener offers many routes into ticker research',
    (screener['/ticker/*']?.visible ?? 0) >= 20, String(screener['/ticker/*']?.visible ?? 0));

  // ── 3. RESEARCH → EVERYTHING ELSE (the step that was missing) ────────────
  section('3. a ticker page is not a dead end');
  await b.goto(`${BASE}/ticker/${SYM}`, { settleMs: 7000 });
  const ticker = await b.eval(LINKS);
  const vis = (k) => ticker[k]?.visible ?? 0;
  console.log(`        /ticker/${SYM} → consensus ${vis('/consensus')} · screener ${vis('/screener')}`
    + ` · watchlist ${vis('/watchlist')} · portfolio ${vis('/portfolio')} · sign-up ${vis('/sign-up')}`);
  ok('it links on to Catalyst Intelligence', vis('/consensus') >= 1, String(vis('/consensus')));
  ok('it links back to discovery', vis('/screener') >= 1, String(vis('/screener')));
  // Signed out, the watchlist and portfolio links would lead to a sign-in wall, so the honest
  // offer is the account itself. Whichever is rendered, there must be a way to keep the research.
  ok('it offers a way to keep the research (account, watchlist or portfolio)',
    vis('/sign-up') >= 1 || vis('/watchlist') >= 1 || vis('/portfolio') >= 1,
    `sign-up ${vis('/sign-up')} watchlist ${vis('/watchlist')} portfolio ${vis('/portfolio')}`);
  const nextBlock = await b.eval(`/CONTINUE YOUR RESEARCH/i.test(document.body.innerText || '')`);
  ok('the onward step is labelled rather than left as bare links', !!nextBlock);
  // ⚠️ AN ALERT IS AN ACTION ON THIS PAGE, NOT A DESTINATION, so it is asserted as a control.
  const alerts = await b.eval(`!!document.querySelector('[title*="Alert"], [aria-label*="Alert"]')
    || /Alerts?\\s*·?\\s*Pro/i.test(document.body.innerText || '')`);
  ok('an alert can be set from the research page', !!alerts);

  // ── 4. THE BOARD → RESEARCH ──────────────────────────────────────────────
  section('4. Catalyst Intelligence feeds research back');
  await b.goto(`${BASE}/consensus`, { settleMs: 8000 });
  const consensus = await b.eval(LINKS);
  console.log(`        /consensus → ${consensus['/ticker/*']?.visible ?? 0} visible ticker links`);
  ok('the evidence board routes into ticker research',
    (consensus['/ticker/*']?.visible ?? 0) >= 20, String(consensus['/ticker/*']?.visible ?? 0));

  // ── 5. ONE UPGRADE PROMPT PER PAGE, AND NOT ON EVERY PAGE ────────────────
  section('5. the upgrade prompt is an offer, not a drumbeat');
  await b.goto(`${BASE}/ticker/${SYM}`, { settleMs: 7000 });
  const prompts = await b.eval(`[...document.querySelectorAll('button')]
    .filter(x => /Go Pro/.test(x.textContent || '')).length`);
  console.log(`        "Go Pro" buttons on the ticker page: ${prompts}`);
  ok('at most one upgrade prompt renders on a research page', prompts <= 1, String(prompts));
  const dismissable = await b.eval(`[...document.querySelectorAll('button')]
    .some(x => /Not now/i.test(x.textContent || ''))`);
  if (prompts >= 1) {
    ok('the prompt can be declined', !!dismissable);
    // ⚠️ ONE DECLINE, EVERY SURFACE. A per-surface dismissal still meets the reader on the next
    // page, which is the behaviour the brief forbids. Declined here, then checked on /screener.
    await b.eval(`[...document.querySelectorAll('button')].find(x => /Not now/i.test(x.textContent||'')).click()`);
    await new Promise((r) => setTimeout(r, 600));
    const gone = await b.eval(`![...document.querySelectorAll('button')].some(x => /Go Pro/.test(x.textContent||''))`);
    ok('declining removes it from this page', !!gone);
    await b.goto(`${BASE}/screener`, { settleMs: 6000 });
    const elsewhere = await b.eval(`[...document.querySelectorAll('button')]
      .filter(x => /Go Pro/.test(x.textContent || '')).length`);
    ok('and it stays away on the NEXT page too', elsewhere === 0, `${elsewhere} prompt(s) on /screener`);
  } else {
    notes.push('section 5: no upgrade prompt rendered — /api/billing/status may report the offer unavailable');
  }

  // ── 6. MOBILE: THE JOURNEY STILL WORKS AT 390px ──────────────────────────
  section('6. the journey on a phone');
  await b.viewport(390, 844, { mobile: true });
  for (const path of ['/screener', `/ticker/${SYM}`, '/consensus']) {
    await b.goto(`${BASE}${path}`, { settleMs: 7000 });
    const geom = await b.eval(`({
      hScroll: document.documentElement.scrollWidth > window.innerWidth + 2,
      scrollWidth: document.documentElement.scrollWidth, inner: window.innerWidth,
      tickers: [...document.querySelectorAll('a[href^="/ticker/"]')]
        .filter(a => a.getBoundingClientRect().width > 0).length,
    })`);
    ok(`${path}: no horizontal page scroll at 390px`, !geom.hScroll, `${geom.scrollWidth} > ${geom.inner}`);
    if (path !== `/ticker/${SYM}`) {
      ok(`${path}: ticker links are tappable at 390px`, geom.tickers >= 10, String(geom.tickers));
    }
  }
  const mobileNext = await b.eval(`(() => {
    const a = [...document.querySelectorAll('a[href]')];
    const c = a.find(x => x.getAttribute('href') === '/consensus' && x.getBoundingClientRect().width > 0);
    const s = a.find(x => x.getAttribute('href') === '/screener' && x.getBoundingClientRect().width > 0);
    return { consensus: !!c, screener: !!s };
  })()`);
  await b.goto(`${BASE}/ticker/${SYM}`, { settleMs: 7000 });
  const mNext = await b.eval(`(() => {
    const a = [...document.querySelectorAll('a[href]')].filter(x => x.getBoundingClientRect().width > 0);
    return {
      consensus: a.some(x => x.getAttribute('href') === '/consensus'),
      screener: a.some(x => x.getAttribute('href') === '/screener'),
      fits: a.filter(x => x.getBoundingClientRect().right > window.innerWidth + 1).length,
    };
  })()`);
  ok('the onward links are visible on a phone too', mNext.consensus && mNext.screener, JSON.stringify(mNext));
  ok('no onward link overflows the phone viewport', mNext.fits === 0, `${mNext.fits} overflowing`);

  await b.screenshot(`${process.env.TEMP || '/tmp'}/cp-journey-phone.png`);
  console.log(`        screenshot: ${process.env.TEMP || '/tmp'}/cp-journey-phone.png`);
} finally {
  await b.close();
}

console.log(`\n${pass} passed, ${fails.length} failed`);
for (const n of notes) console.log(`  note  ${n}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
console.log('\nSCOPE: signed out. A Pro session cannot be created here (Clerk production keys are');
console.log('domain-locked), so "a subscriber never sees an upgrade prompt" is held by ProUpsell\'s');
console.log('tier gate and verify-pro-benefits, not by this suite.');
process.exit(fails.length ? 1 : 0);
