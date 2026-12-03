// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — WHERE THE TOP PLACEMENT LANDS, IN A REAL BROWSER, ON EVERY ROUTE
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-ad-anchor-browser.mjs
//   node scripts/verify-ad-anchor-browser.mjs http://127.0.0.1:3311
//
// ⚠️ THE CLAIM IS GEOMETRIC, SO SOURCE ASSERTIONS CANNOT CHECK IT. "The slot is inserted below the
// fold" is a statement about a rendered page, and it has to hold on every route and at both
// viewports or it is not a guarantee. verify-ad-shift proves the rule is correct against the shapes
// production serves; this proves production actually has those shapes.
//
// ⚠️ AND IT RUNS THE SHIPPED RULE, NOT A COPY OF IT. lib/ad-anchor.mjs is read from disk and
// evaluated inside the page, with only its `export` keywords removed. A re-implementation here
// would be a second rule that could pass while the first one failed — which is the defect this
// project has already shipped once, when a hand-copied regex in a page disagreed with the shared
// helper it was copied from.
import { readFileSync } from 'node:fs';
import { browser } from './lib/cdp.mjs';

const BASE = (process.argv[2] || 'https://www.catalystpit.com').replace(/\/$/, '');

const ROUTES = ['/', '/consensus', '/ticker/AAPL', '/ticker/NVDA', '/screener', '/insiders',
  '/scan', '/institutions', '/politicians', '/markets', '/heatmap', '/dividends', '/feed',
  '/leaderboard', '/fear-greed', '/institutions/berkshire-hathaway', '/politicians/C001055'];

// The module, with its exports stripped so it can be evaluated as plain statements in the page.
const RULE = readFileSync('src/lib/ad-anchor.mjs', 'utf8')
  .replace(/^export (const|function) /gm, '$1 ');

const PROBE = `(() => {
  ${RULE}
  const shell = document.getElementById('cp-shell');
  const spot = findBelowFoldBoundary({
    shell, viewportH: window.innerHeight, docH: document.documentElement.scrollHeight,
    scrollY: window.scrollY,
  });
  const out = {
    viewportH: window.innerHeight,
    docH: Math.round(document.documentElement.scrollHeight),
    placed: !!spot,
    // ⚠️ AD MARKUP ABOVE THE NAV IS THE DEFECT THIS REPLACED. Measured as a document position, so
    // it cannot be satisfied by a component that merely intends not to.
    insBeforeNav: (() => {
      const nav = document.querySelector('.cp-topnav');
      if (!nav) return null;
      const all = [...document.querySelectorAll('ins.adsbygoogle')];
      return all.filter((el) => nav.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING).length;
    })(),
    adHosts: document.querySelectorAll('[data-cp-ad-host]').length,
    adLabels: ((document.body.innerText || '').match(/Advertisement/g) || []).length,
  };
  if (spot) {
    const r = spot.after.getBoundingClientRect();
    out.insertAtY = Math.round(r.bottom + window.scrollY);
    out.blocksAtLevel = spot.blocks;
    out.chosenIndex = spot.afterIndex;
    out.appended = spot.before === null;
    out.insideNoAds = !!(spot.parent.closest && spot.parent.closest('[data-cp-noads]'));
    out.parent = spot.parent.tagName.toLowerCase()
      + (typeof spot.parent.className === 'string' && spot.parent.className.trim()
        ? '.' + spot.parent.className.trim().split(/\\s+/)[0] : '');
  }
  return out;
})()`;

let pass = 0;
const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); } else {
    fails.push(`${what}${detail ? `  — ${detail}` : ''}`);
    console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`);
  }
};

console.log(`\nAD ANCHOR IN A REAL BROWSER — ${BASE}`);

for (const [w, h, mob, rate, label] of [[1440, 900, false, 1, 'desktop'], [390, 844, true, 4, 'mobile']]) {
  const b = await browser();
  try {
    await b.send('Emulation.setDeviceMetricsOverride', {
      width: w, height: h, deviceScaleFactor: mob ? 2 : 1, mobile: mob,
    });
    await b.send('Emulation.setCPUThrottlingRate', { rate });
    console.log(`\n── ${label} ${w}x${h} ──`);
    for (const route of ROUTES) {
      await b.goto(BASE + route, { settleMs: 5000 });
      const r = await b.eval(PROBE);
      const shortPage = r.docH <= r.viewportH;
      if (!r.placed) {
        // ⚠️ "NO PLACEMENT" IS A LEGAL ANSWER, AND IT IS STILL SAFE. The slot then stays where the
        // layout emits it, which is AFTER the page — so it cannot shift anything above the fold
        // either. What would not be acceptable is a placement above the fold.
        ok(`${route} — no boundary; the slot stays after the content`, true);
        continue;
      }
      const belowFold = r.insertAtY >= r.viewportH || (shortPage && r.appended);
      ok(`${route} — inserts at y=${r.insertAtY} (fold ${r.viewportH}),`
        + ` after block ${r.chosenIndex + 1}/${r.blocksAtLevel} of ${r.parent}`,
      belowFold, `y=${r.insertAtY} is inside the first screen`);
      ok(`${route} — not inside protected research`, r.insideNoAds === false);
      ok(`${route} — no ad markup precedes the nav`,
        r.insBeforeNav === 0, `${r.insBeforeNav} ins element(s) above <TopNav/>`);
    }
    const errs = (b.console || []).filter((c) => c.type === 'error');
    ok(`${label} — no console error across ${ROUTES.length} routes`, errs.length === 0,
      errs.slice(0, 3).map((e) => String(e.text).slice(0, 110)).join(' | '));
  } finally { await b.close(); }
}

// ── the Pro layout: no advertising stack at all, and therefore no reserved space ────────────────
//
// ⚠️ THIS IS THE ONLY WAY TO MEASURE A PRO SESSION'S LAYOUT FROM HERE. The production Clerk keys
// are domain-locked, so no harness can hold a Pro session. But runAdsGate creates NO script element
// for a Pro subscriber — no request, no cookie — so a run with the ad hosts blocked at the network
// layer reproduces exactly the document a Pro subscriber receives.
{
  const b = await browser();
  try {
    await b.send('Network.enable');
    await b.send('Network.setBlockedURLs', {
      urls: ['*googlesyndication.com*', '*googletagservices.com*', '*doubleclick.net*',
        '*adtrafficquality.google*'],
    });
    console.log('\n── a Pro subscriber\'s layout (the ad stack blocked) ──');
    for (const route of ['/', '/consensus', '/ticker/AAPL']) {
      await b.goto(BASE + route, { settleMs: 5000 });
      const r = await b.eval(`({
        ins: document.querySelectorAll('ins.adsbygoogle').length,
        hosts: document.querySelectorAll('[data-cp-ad-host]').length,
        labels: ((document.body.innerText || '').match(/Advertisement/g) || []).length,
        reserved: [...document.querySelectorAll('div')].filter((d) => {
          const s = getComputedStyle(d);
          return d.children.length === 0 && parseFloat(s.minHeight) >= 60;
        }).length,
      })`);
      ok(`${route} — no ad unit`, r.ins === 0, String(r.ins));
      ok(`${route} — no ad host left in the document`, r.hosts === 0, String(r.hosts));
      ok(`${route} — no "Advertisement" label`, r.labels === 0, String(r.labels));
      ok(`${route} — no empty box reserving ad height`, r.reserved === 0,
        `${r.reserved} childless element(s) reserving 60px or more`);
    }
  } finally { await b.close(); }
}

// ── the shell margin is painted, not animated ──────────────────────────────────────────────────
//
// ⚠️ ALSO A BROWSER-ONLY CLAIM, AND THE ONE THAT ACTUALLY MOVED THE NUMBER. The source can show
// that the transition is scoped and that a pre-paint script exists; only a browser can show that
// the margin the script computes is the margin the dock effects then want, which is the whole
// reason nothing animates. If they ever disagree, the dock corrects it after paint and the shift
// returns — so this measures the two against each other rather than trusting either.
{
  const b = await browser();
  try {
    await b.send('Emulation.setDeviceMetricsOverride', {
      width: 1440, height: 900, deviceScaleFactor: 1, mobile: false,
    });
    // ⚠️ THE MARGIN ITSELF, SAMPLED EVERY FRAME — NOT THE SHIFT ENTRIES THAT NAME #cp-shell.
    // The first version of this attributed any entry listing #cp-shell as a source to the margin,
    // and reported 0.4728 against a fix that was working: #cp-shell is also listed whenever its
    // HEIGHT changes, which it does every time a loading block inside it is replaced. That is the
    // page's content shifting, not the shell's margin. The claim is "the margin takes one value and
    // keeps it", so the margin is what gets measured.
    await b.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__cls = 0;
        try { new PerformanceObserver((l) => { for (const e of l.getEntries())
          if (!e.hadRecentInput) window.__cls += e.value; })
          .observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
        window.__margins = [];
        (function tick() {
          try {
            const s = document.getElementById('cp-shell');
            if (s) {
              const c = getComputedStyle(s);
              const v = c.marginLeft + '/' + c.marginRight;
              const last = window.__margins[window.__margins.length - 1];
              if (!last || last.v !== v) window.__margins.push({ v, t: Math.round(performance.now()) });
            }
          } catch (e) {}
          requestAnimationFrame(tick);
        })();`,
    });
    console.log('\n── the app shell margin, on a fresh desktop profile ──');
    // ⚠️ EVERY ROUTE, NOT JUST THE HOMEPAGE. The first version checked `/` only and passed, while
    // desktop /consensus was still doing a 330 → 279.532 → 330 round trip worth 0.46 — the dock
    // effects wrote their pessimistic default before the restored preference landed, and whether
    // that was visible depended on how the page's own renders interleaved. One route is a sample,
    // not a guarantee.
    const SHELL_ROUTES = ['/', '/consensus', '/ticker/AAPL', '/screener', '/insiders', '/institutions'];
    for (const route of SHELL_ROUTES) {
      await b.goto(BASE + route, { settleMs: 7000 });
      const s = await b.eval(`({
        margins: window.__margins || [],
        armed: document.documentElement.hasAttribute('data-cp-docks-armed'),
        mounted: document.documentElement.hasAttribute('data-cp-docks-mounted'),
      })`);
      const states = s.margins.map((x) => `${x.v}@${x.t}ms`).join(' → ');
      ok(`${route} — the shell margin takes one value and keeps it`,
        s.margins.length === 1, states || '(none sampled)');
      ok(`${route} — the pre-paint script ran`, s.armed === true && s.mounted === true,
        `armed=${s.armed} mounted=${s.mounted}`);
    }
    await b.goto(`${BASE}/`, { settleMs: 7000 });
    const r = await b.eval(`(() => {
      const d = document.documentElement;
      const shell = document.getElementById('cp-shell');
      const cs = shell ? getComputedStyle(shell) : null;
      return {
        armed: d.hasAttribute('data-cp-docks-armed'),
        mounted: d.hasAttribute('data-cp-docks-mounted'),
        tape: d.style.getPropertyValue('--cp-tape').trim(),
        pit: d.style.getPropertyValue('--cp-pit').trim(),
        marginLeft: cs ? Math.round(parseFloat(cs.marginLeft)) : null,
        marginRight: cs ? Math.round(parseFloat(cs.marginRight)) : null,
        transition: cs ? cs.transitionProperty : null,
        cls: Number((window.__cls || 0).toFixed(4)),
        margins: window.__margins || [],
      };
    })()`);
    console.log(`    --cp-tape ${r.tape || '(unset)'}  --cp-pit ${r.pit || '(unset)'}`
      + `  margins ${r.marginLeft}/${r.marginRight}  CLS ${r.cls}`);
    console.log(`    margin over time: ${r.margins.map((x) => `${x.v}@${x.t}ms`).join('  →  ') || '(none sampled)'}`);
    ok('⚠️ both docks reserve their width on a first desktop visit (behaviour unchanged)',
      r.marginLeft === 330 && r.marginRight === 330, `${r.marginLeft}/${r.marginRight}`);
    // ⚠️ ONE VALUE, FROM THE FIRST FRAME. More than one means the margin changed after paint,
    // which is the shift; a cascade of them means it was animated, which is what it used to do.
    ok('⚠️ and the margin never changes after first paint',
      r.margins.length === 1, r.margins.map((x) => `${x.v}@${x.t}ms`).join(' → '));
    // ⚠️ THE PROOF THE PRE-PAINT SCRIPT RAN AT ALL. It shipped once as a SyntaxError — assembled
    // with `+` and folded wrongly by the build — and this attribute's absence was the only symptom
    // anywhere. transitionProperty "all" is the CSS default, i.e. the armed rule never matched.
    ok('⚠️ the pre-paint script ran and armed the transition, so a toggle still glides',
      r.armed === true && /margin/.test(String(r.transition)),
      `armed=${r.armed} transition-property=${r.transition}`);
    ok('⚠️ and a dock claimed the reservation, so it is not released', r.mounted === true);
    // ⚠️ AND THE DOCK STILL WORKS. Removing the shift by not reserving the width would also pass
    // the two assertions above, so the toggle is exercised: closing the Tape must release 330px.
    const tab = await b.eval(`(() => {
      const el = [...document.querySelectorAll('button,[role=button]')]
        .find((n) => /TAPE/i.test(n.textContent || ''));
      if (!el) return false;
      el.click();
      return true;
    })()`);
    if (tab) {
      await b.waitFor('getComputedStyle(document.getElementById("cp-shell")).marginLeft === "0px"',
        { timeoutMs: 4000 }).then(() => ok('⚠️ closing the Tape still releases its width', true))
        .catch((e) => ok('⚠️ closing the Tape still releases its width', false, e.message));
    } else {
      ok('⚠️ closing the Tape still releases its width', false, 'the Tape control was not found');
    }
  } finally { await b.close(); }
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log('\nFAILURES:'); for (const f of fails) console.log(`  ${f}`); }
process.exit(fails.length ? 1 : 0);
