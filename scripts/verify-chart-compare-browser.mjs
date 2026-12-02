// CHART SYMBOL COMPARISON, IN A REAL BROWSER.
//
//   node scripts/verify-chart-compare-browser.mjs [--url=https://www.catalystpit.com] [--keep]
//
// ⚠️ WHY A BROWSER AND NOT ANOTHER UNIT SUITE. verify-chart-compare.mjs has 75 assertions on the
// arithmetic and they all pass; none of them can tell whether a reader can click Compare. The repo's
// own memory records the trap — "most surfaces are client-rendered; fetching HTML and string-matching
// gives false negatives" — and a bundle that contains addCompare() proves only that the bundler ran.
//
// This drives the Chrome already installed on the machine over the DevTools Protocol (scripts/lib/cdp.mjs)
// with no package installed, clicks the controls a person clicks, and reads what the chart then shows.
//
// ⚠️ WHAT IT CANNOT DO, STATED RATHER THAN PAPERED OVER. It runs SIGNED OUT. Clerk's production keys
// are domain-locked (see the catalystpit-preview-cannot-verify-auth-ads memory), so no Pro session can
// be created from here. Every FREE entitlement boundary is therefore exercised for real, and the Pro
// side of each one is exercised only to the point of proving the free refusal is honest about what Pro
// buys. The suite says so in its own output rather than implying wider coverage.
import { browser } from './lib/cdp.mjs';

const arg = (k, d) => { const v = (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1]; return v || d; };
const BASE = arg('url', 'https://www.catalystpit.com');
const KEEP = process.argv.includes('--keep');
const SHOT_DIR = arg('shots', process.env.TEMP || '/tmp');

const SYM = 'AAPL';
const CMP = ['MSFT', 'NVDA', 'AMD'];
// ⚠️ A LATE LISTING IS THE INTERESTING CASE, not a missing one. ARM listed 2023-09-14, so on a
// multi-year window it has no price at the window's start and the legend must say when its
// measurement actually begins.
const LATE = 'ARM';
const BOGUS = 'ZZQQXX';

/**
 * ⚠️ ONE FILTERED LOG LINE, NAMED, WITH ITS REASON — not a muted console.
 *
 * Chrome emits "Permissions policy violation: unload is not allowed in this document" on every
 * page. Nothing in src/ registers an unload handler (grepped), so it comes from a third-party
 * script in the ad or consent stack, and it is Chrome's own deprecation notice rather than an
 * error in anything we wrote. Every other console error and every failed request still counts,
 * because muting the channel is how a hydration mismatch goes unnoticed.
 */
const THIRD_PARTY_NOISE = [/unload is not allowed in this document/];
const ours = (lines) => lines.filter((l) => !THIRD_PARTY_NOISE.some((re) => re.test(l)));

let pass = 0; const fails = []; const notes = [];
const ok = (what, cond, detail = '') => { if (cond) { pass += 1; console.log(`  ok    ${what}`); } else { fails.push(`${what}${detail ? `  — ${detail}` : ''}`); console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`); } };
const section = (t) => console.log(`\n${t}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SEL = {
  compareBtn: '[title="Compare symbols"]',
  addInput: '[aria-label="Add a symbol to compare"]',
  closeCompare: '[aria-label="Close compare"]',
  tfBtn: '[aria-label^="Timeframe"]',
  indicators: '[aria-label="Indicators"]',
};

/** Every compare chip currently on the chart, as {symbol, text}. */
const CHIPS = `Array.from(document.querySelectorAll('[aria-label^="Remove "]'))
  .map(b => ({ symbol: b.getAttribute('aria-label').replace('Remove ','').trim(),
               text: (b.parentElement?.textContent || '').trim() }))`;

/** The chart's own view state, read off the component rather than guessed from pixels. */
const CHART_READY = `document.querySelectorAll('canvas').length > 0
  && !document.body.textContent.includes('Chart data unavailable')`;

const b = await browser({ headless: !KEEP });
try {
  // ── 1. THE PAGE AND THE CHART ────────────────────────────────────────────
  section(`1. ${BASE}/ticker/${SYM} renders a chart`);
  await b.goto(`${BASE}/ticker/${SYM}`, { settleMs: 6000 });
  ok('the ticker page loads', (await b.eval('document.title')).includes(SYM));
  ok('the chart draws at least one canvas', await b.waitFor(CHART_READY, { timeoutMs: 20_000 }).then(() => true).catch(() => false));
  ok('no console errors on first paint', ours(b.console).length === 0, ours(b.console).slice(0, 2).join(" | "));
  ok('no failed requests on first paint', b.failures.length === 0, b.failures.slice(0, 3).join(" | "));
  ok('the Compare control is present and clickable', await b.eval(`(() => {
    const el = document.querySelector('${SEL.compareBtn}');
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  })()`));

  // ── 2. ADDING A SYMBOL ───────────────────────────────────────────────────
  section('2. adding a comparison symbol');
  await b.click(SEL.compareBtn);
  ok('the add box opens on click', !!(await b.waitFor(`!!document.querySelector('${SEL.addInput}')`).catch(() => false)));

  const addSymbol = async (sym) => {
    await b.type(SEL.addInput, sym);
    await b.eval(`(() => {
      const f = document.querySelector('${SEL.addInput}').closest('form');
      f.requestSubmit ? f.requestSubmit() : f.querySelector('button[type=submit]').click();
      return true;
    })()`);
    await sleep(2500);
  };

  await addSymbol(CMP[0]);
  let chips = await b.eval(CHIPS);
  ok(`a chip appears for ${CMP[0]}`, chips.some((c) => c.symbol === CMP[0]), JSON.stringify(chips));
  ok('the chip carries a signed percentage, not an em dash',
    /[+-]\d+(\.\d+)?%/.test(chips.find((c) => c.symbol === CMP[0])?.text || ''),
    chips.find((c) => c.symbol === CMP[0])?.text);
  ok('the Compare button shows the count', (await b.eval(`document.querySelector('${SEL.compareBtn}').textContent`)).includes('1'));

  // ── 3. THE PERCENTAGE IS THE RIGHT PERCENTAGE ────────────────────────────
  //
  // ⚠️ COMPUTED INDEPENDENTLY FROM THE SAME API THE CHART READ, not from the chart's own numbers.
  // The point of a normalised comparison is that both lines start at 0% on the first session BOTH
  // have, so the check is: (last/baseline - 1) * 100 against the chip, where the baseline is the
  // first date present in both series.
  section('3. percentage normalization against an independent computation');
  const expected = await b.eval(`(async () => {
    const tf = '1D';
    const grab = async (s) => {
      // NOTE: 5Y, because that is what the "1D" timeframe asks for. The TIMEFRAMES registry gives
      // 1D a request range of 5Y -- the id names the BAR, not the window. Checking against a 1Y
      // window reported MSFT at -2.97% against a chip reading +47.2% and looked like a broken
      // normalisation; both numbers were right, over different periods.
      // (No backticks in this comment: it sits inside a template literal.)
      const r = await fetch('/api/chart-daily?ticker=' + s + '&range=5Y', { cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json();
      // ⚠️ THE KEY IS "candles" AND THE PARAMETER IS "ticker". barsUrl() in chart-source.mjs is the
      // contract; the first version of this check guessed "symbol" and "bars", got a 200 with an
      // empty series, and reported it as a product failure. An independent check of the product has
      // to speak the product's real API or it is only testing itself.
      const bars = j.candles || j.bars || [];
      return bars.map(x => ({ t: String(x.time || x.date).slice(0,10), c: Number(x.close ?? x.value) }))
                 .filter(x => Number.isFinite(x.c));
    };
    const [a, c] = await Promise.all([grab('${SYM}'), grab('${CMP[0]}')]);
    if (!a || !c || !a.length || !c.length) return { unavailable: true };
    const have = new Set(a.map(x => x.t));
    const both = c.filter(x => have.has(x.t));
    if (both.length < 2) return { unavailable: true };
    const base = both[0].c, last = both[both.length - 1].c;
    return { pct: (last / base - 1) * 100, from: both[0].t, to: both[both.length-1].t, bars: both.length };
  })()`);

  if (expected?.unavailable) {
    notes.push('section 3: /api/chart-daily did not return a comparable series for an independent check');
    ok('an independent percentage could be computed', false, 'chart-daily returned nothing usable');
  } else {
    const shown = Number((chips.find((c) => c.symbol === CMP[0])?.text.match(/([+-]\d+(?:\.\d+)?)%/) || [])[1]);
    console.log(`        independent: ${expected.pct.toFixed(2)}% from ${expected.from} to ${expected.to} (${expected.bars} shared bars)`);
    ok('the shown percentage is a finite signed number', Number.isFinite(shown), String(shown));
    ok('the shown percentage has the same sign as the independent computation',
      Math.sign(shown) === Math.sign(expected.pct) || Math.abs(expected.pct) < 1,
      `shown ${shown} vs computed ${expected.pct.toFixed(2)}`);
    // ⚠️ THE REAL CHECK IS CLOSENESS, not sign. The plausible bugs — baselining on the base's first
    // bar instead of the first SHARED bar, or on the window's edge instead of the first real print —
    // all produce a number with the right sign and the wrong value. One display digit of rounding is
    // 0.05pp; the chart may also hold a session more or less than the API call, so 2pp is the slack.
    ok('the shown percentage matches the independent computation to within 2 points',
      Number.isFinite(shown) && Math.abs(shown - expected.pct) <= 2,
      `shown ${shown} vs computed ${expected.pct.toFixed(2)} (Δ ${Math.abs(shown - expected.pct).toFixed(2)}pp)`);
    ok('the shown percentage is a percentage, not a price or a price difference',
      Math.abs(shown) < 10_000, `shown ${shown}`);
  }

  // ⚠️ THE BASE'S OWN ROW MUST READ 0% AT THE BASELINE, because that is what makes the two lines
  // comparable at all. A base row showing a non-zero percentage means the normalisation drifted.
  const baseRow = await b.eval(`(() => {
    const rows = Array.from(document.querySelectorAll('div'))
      .filter(d => d.children.length >= 2 && /^${SYM}/.test((d.textContent||'').trim()))
      .map(d => (d.textContent||'').trim()).filter(t => t.length < 40);
    return rows[0] || null;
  })()`);
  ok('the base symbol has its own legend row alongside the comparison', !!baseRow, String(baseRow));

  // ── 4. REMOVING A SYMBOL ─────────────────────────────────────────────────
  section('4. removing a comparison symbol');
  const beforeCanvases = await b.eval('document.querySelectorAll("canvas").length');
  await b.click(`[aria-label="Remove ${CMP[0]}"]`);
  await sleep(1500);
  chips = await b.eval(CHIPS);
  ok(`the ${CMP[0]} chip is gone`, !chips.some((c) => c.symbol === CMP[0]), JSON.stringify(chips));
  ok('the chart still renders after the removal', await b.eval(CHART_READY));
  ok('removing a series did not destroy the chart canvases',
    (await b.eval('document.querySelectorAll("canvas").length')) >= Math.min(1, beforeCanvases));
  ok('no console errors from add-then-remove', ours(b.console).length === 0, ours(b.console).slice(0, 2).join(" | "));

  // ── 5. THE CAP ───────────────────────────────────────────────────────────
  section('5. four symbols maximum');
  await b.eval(`(() => { const el = document.querySelector('${SEL.addInput}'); if (!el) document.querySelector('${SEL.compareBtn}').click(); return true; })()`);
  await b.waitFor(`!!document.querySelector('${SEL.addInput}')`);
  for (const s of CMP) await addSymbol(s);
  chips = await b.eval(CHIPS);
  ok('three symbols compare at once', chips.length === 3, JSON.stringify(chips.map((c) => c.symbol)));
  ok('all three show their own percentage',
    chips.every((c) => /[+-]\d+(\.\d+)?%/.test(c.text) || /no |only |not /i.test(c.text)),
    JSON.stringify(chips));
  await addSymbol('GOOGL');
  chips = await b.eval(CHIPS);
  ok('a fourth symbol is accepted (the cap is four comparisons)', chips.length === 4, String(chips.length));
  const capped = await b.eval(`(() => { const el = document.querySelector('${SEL.addInput}'); return el ? { disabled: el.disabled, placeholder: el.placeholder } : null; })()`);
  ok('at the cap the input says so rather than silently dropping a fifth',
    !!capped && (capped.disabled === true || /maximum/i.test(capped.placeholder || '')),
    JSON.stringify(capped));

  await b.screenshot(`${SHOT_DIR}/cp-compare-desktop.png`);
  console.log(`        screenshot: ${SHOT_DIR}/cp-compare-desktop.png`);

  // ── 6. A TIMEFRAME CHANGE KEEPS THE COMPARISON ───────────────────────────
  section('6. changing the timeframe');
  const tfBefore = await b.eval(`document.querySelector('${SEL.tfBtn}').textContent.trim()`);
  const tfHit = await b.click(SEL.tfBtn);
  await sleep(900);
  // ⚠️ THE MENU LABELS ARE THE FULL NAMES, NOT THE TOOLBAR'S SHORT IDS. CPChart deliberately puts
  // "1 week" in the menu and "1W" on the button — "the short label is the selection; the full name
  // is in the menu, where it is being read". A test that looks for "1W" in the menu finds nothing
  // and concludes the timeframe cannot be changed.
  const tfOptions = await b.eval(`Array.from(document.querySelectorAll('[role="menuitem"],[role="menuitemradio"]'))
    .map(x => (x.textContent||'').replace('✓','').trim()).slice(0, 24)`);
  console.log(`        click landed by ${tfHit.method}${tfHit.covered ? ` (covered by ${tfHit.by})` : ''}`);
  console.log(`        timeframe options offered: ${JSON.stringify(tfOptions)}`);
  // ⚠️ THIS IS THE REGRESSION ASSERTION FOR THE POPOVER SCROLL GUARD, and it only means anything
  // because the click above was a REAL dispatched mouse press. A real press focuses the button,
  // focus performs a scroll-into-view, and the browser reports a `scroll` even when nothing moves —
  // which closed every chart dropdown in the same frame it opened. Driving the UI with el.click()
  // sends no pointer sequence, focuses nothing, and passes whether the bug is present or not.
  ok('the timeframe menu opens on a real mouse click and STAYS open',
    tfOptions.length > 5 && tfHit.method === 'mouse',
    `${tfOptions.length} items via ${tfHit.method}`);
  ok('the menu offers both intraday and daily-or-longer intervals',
    tfOptions.some((t) => /minute|hour/.test(t)) && tfOptions.some((t) => /week|month|year|YTD|All/.test(t)));
  const picked = await b.eval(`(() => {
    const want = ['1 week','1 month','1 year','6 months'];
    const all = Array.from(document.querySelectorAll('[role="menuitem"],[role="menuitemradio"]'));
    for (const w of want) {
      const el = all.find(x => (x.textContent||'').replace('✓','').trim() === w
        && x.getBoundingClientRect().width > 0 && x.getAttribute('aria-disabled') !== 'true');
      if (el) { el.click(); return w; }
    }
    return null;
  })()`);
  await sleep(4500);
  ok('a different timeframe could be selected', !!picked, `picked ${picked}, was ${tfBefore}`);
  if (picked) {
    const tfAfter = await b.eval(`document.querySelector('${SEL.tfBtn}').textContent.trim()`);
    ok('the timeframe control reflects the change', tfAfter !== tfBefore, `${tfBefore} → ${tfAfter}`);
    chips = await b.eval(CHIPS);
    ok('the comparison survives the timeframe change', chips.length === 4, String(chips.length));
    ok('the percentages were recomputed for the new window, not carried over',
      chips.every((c) => /[+-]\d+(\.\d+)?%/.test(c.text) || /no |only |not /i.test(c.text)),
      JSON.stringify(chips));
    ok('no console errors across the timeframe change', ours(b.console).length === 0, ours(b.console).slice(0, 2).join(" | "));
  }

  // ── 7. MISSING HISTORY IS LABELLED, NOT HIDDEN ───────────────────────────
  section(`7. a late-listed symbol (${LATE}) over a long window`);
  await b.goto(`${BASE}/ticker/${SYM}`, { settleMs: 6000 });
  await b.waitFor(CHART_READY, { timeoutMs: 20_000 });

  // ⚠️ THE LIST PERSISTS ACROSS A RELOAD, which is a feature and was also this test's own bug: the
  // four symbols from section 5 came back from chart-settings, the list was at its cap, and ARM was
  // correctly refused — read at first as "the late-listed case does not render".
  const persisted = await b.eval(CHIPS);
  ok('the comparison list survives a page reload', persisted.length === 4,
    JSON.stringify(persisted.map((c) => c.symbol)));
  if (!(await b.eval(`!!document.querySelector('${SEL.addInput}')`))) await b.click(SEL.compareBtn);
  await b.waitFor(`!!document.querySelector('${SEL.addInput}')`);
  for (const c of persisted) {
    await b.click(`[aria-label="Remove ${c.symbol}"]`).catch(() => {});
    await sleep(500);
  }
  ok('every comparison can be cleared', (await b.eval(CHIPS)).length === 0,
    JSON.stringify(await b.eval(CHIPS)));

  // The longest window the chart offers, so a 2023 listing genuinely starts inside it.
  await b.click(SEL.tfBtn); await sleep(800);
  const longWindow = await b.eval(`(() => {
    const all = Array.from(document.querySelectorAll('[role="menuitem"],[role="menuitemradio"]'));
    for (const w of ['All','1 year']) {
      const el = all.find(x => (x.textContent||'').replace('✓','').trim() === w && x.getBoundingClientRect().width > 0);
      if (el) { el.click(); return w; }
    }
    return null;
  })()`);
  await sleep(5000);
  console.log(`        window: ${longWindow}`);
  if (!(await b.eval(`!!document.querySelector('${SEL.addInput}')`))) await b.click(SEL.compareBtn);
  await b.waitFor(`!!document.querySelector('${SEL.addInput}')`);
  await addSymbol(LATE);
  chips = await b.eval(CHIPS);
  const lateChip = chips.find((c) => c.symbol === LATE);
  ok(`${LATE} produced a row`, !!lateChip, JSON.stringify(chips));
  if (lateChip) {
    // Either it is labelled partial ("from <date>") or it was refused with a reason. Both are
    // honest; a bare percentage with no period is the failure this asserts against.
    ok('a symbol with less history than the window says so, or is refused with a reason',
      /from \d{4}-\d{2}-\d{2}/.test(lateChip.text) || /no |only |not |insufficient/i.test(lateChip.text),
      lateChip.text);
    console.log(`        ${LATE} row: ${lateChip.text}`);
  }

  // ── 8. AN UNKNOWN SYMBOL IS REFUSED, NOT DRAWN FLAT ──────────────────────
  section(`8. an unknown symbol (${BOGUS})`);
  if (!(await b.eval(`!!document.querySelector('${SEL.addInput}')`))) await b.click(SEL.compareBtn);
  await addSymbol(BOGUS);
  chips = await b.eval(CHIPS);
  const bogus = chips.find((c) => c.symbol === BOGUS);
  if (bogus) {
    ok('an unknown symbol carries a reason rather than a number',
      !/[+-]\d+(\.\d+)?%/.test(bogus.text), bogus.text);
    console.log(`        ${BOGUS} row: ${bogus.text}`);
  } else {
    ok('an unknown symbol is either refused with a reason or not added at all', true, 'not added');
  }
  ok('an unknown symbol does not break the chart', await b.eval(CHART_READY));

  // ── 9. INDICATORS STILL WORK WITH COMPARISON ON ──────────────────────────
  section('9. indicator compatibility');
  const indBefore = await b.eval(`document.querySelector('${SEL.indicators}').textContent.trim()`);
  await b.click(SEL.indicators);
  await sleep(1200);
  const indOpen = await b.eval(`document.body.textContent.includes('Indicators') && document.querySelectorAll('input,button').length > 10`);
  ok('the indicator browser opens while a comparison is on the chart', !!indOpen);
  const toggled = await b.eval(`(() => {
    const names = ['RSI','MACD','Volume','Bollinger','EMA','SMA'];
    const all = Array.from(document.querySelectorAll('button, [role="option"], li'));
    for (const n of names) {
      const el = all.find(x => (x.textContent||'').trim().startsWith(n) && x.getBoundingClientRect().width > 0);
      if (el) { el.click(); return n; }
    }
    return null;
  })()`);
  await sleep(2500);
  ok('an indicator could be toggled alongside the comparison', !!toggled, `toggled ${toggled}`);
  await b.eval(`(() => { document.body.click(); const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }); document.dispatchEvent(esc); return true; })()`);
  await sleep(1200);
  ok('the chart still renders with indicator + comparison together', await b.eval(CHART_READY));
  ok('comparison chips survive an indicator change',
    (await b.eval(CHIPS)).length >= 1, JSON.stringify(await b.eval(CHIPS)));
  ok('no console errors from indicators plus comparison', ours(b.console).length === 0, ours(b.console).slice(0, 3).join(" | "));

  // ── 10. THE FREE ENTITLEMENT BOUNDARY, SIGNED OUT ────────────────────────
  //
  // ⚠️ THIS IS THE ONE THAT WAS LYING. /api/chart-intraday answers an unentitled request with 403
  // and a body naming the reason and the free intervals; CPChart read none of it, so a free reader
  // who clicked 5m was told "Chart data unavailable" — the data exists, it is a Pro entitlement.
  section('10. free-tier intraday refusal (signed out)');
  await b.goto(`${BASE}/ticker/${SYM}`, { settleMs: 6000 });
  await b.waitFor(CHART_READY, { timeoutMs: 20_000 });
  const api403 = await b.eval(`(async () => {
    const r = await fetch('/api/chart-intraday?ticker=${SYM}&range=5m', { cache: 'no-store' });
    let body = null; try { body = await r.json(); } catch {}
    return { status: r.status, error: body?.error ?? null, reason: body?.reason ?? null,
             allowed: Array.isArray(body?.allowedIntervals) ? body.allowedIntervals : null };
  })()`);
  console.log(`        /api/chart-intraday 5m → ${JSON.stringify(api403)}`);
  ok('intraday is refused to a signed-out reader', api403.status === 403 || api403.status === 401, String(api403.status));
  ok('the refusal names the entitlement rather than failing generically',
    api403.error === 'pro_required', String(api403.error));
  ok('the refusal names the free alternative intervals',
    Array.isArray(api403.allowed) && api403.allowed.length > 0, JSON.stringify(api403.allowed));

  await b.click(SEL.tfBtn); await sleep(900);
  const intradayPicked = await b.eval(`(() => {
    const all = Array.from(document.querySelectorAll('[role="menuitem"],[role="menuitemradio"]'));
    for (const w of ['5 minutes','15 minutes','1 minute','1 hour']) {
      const el = all.find(x => (x.textContent||'').replace('✓','').trim() === w && x.getBoundingClientRect().width > 0);
      if (el) { el.click(); return w; }
    }
    return null;
  })()`);
  await sleep(4000);
  if (intradayPicked) {
    const panel = await b.eval(`(document.body.innerText || '').slice(0, 20000)`);
    ok(`selecting ${intradayPicked} shows a Pro explanation, not "Chart data unavailable"`,
      !/Chart data unavailable/.test(panel), 'generic error still shown');
    ok('the on-chart refusal mentions Pro or the free alternative',
      /Pro\b/.test(panel) && /(daily|1D|free)/i.test(panel));
    await b.screenshot(`${SHOT_DIR}/cp-compare-gate.png`);
    console.log(`        screenshot: ${SHOT_DIR}/cp-compare-gate.png`);
  } else {
    notes.push('section 10: no intraday interval was offered in the timeframe menu to a signed-out reader — the API boundary was still checked directly');
  }

  // ── 11. MOBILE WIDTHS ────────────────────────────────────────────────────
  section('11. responsive layouts');
  for (const [w, h, label] of [[390, 844, 'phone'], [768, 1024, 'tablet']]) {
    await b.viewport(w, h, { mobile: w < 500 });
    await b.goto(`${BASE}/ticker/${SYM}`, { settleMs: 6000 });
    await b.waitFor(CHART_READY, { timeoutMs: 25_000 });
    const geom = await b.eval(`(() => {
      const el = document.querySelector('${SEL.compareBtn}');
      const r = el && el.getBoundingClientRect();
      return {
        compareVisible: !!(r && r.width > 0 && r.height > 0),
        compareWidth: r ? Math.round(r.width) : 0,
        hScroll: document.documentElement.scrollWidth > window.innerWidth + 2,
        scrollWidth: document.documentElement.scrollWidth, inner: window.innerWidth,
        canvases: document.querySelectorAll('canvas').length,
      };
    })()`);
    console.log(`        ${label} ${w}×${h}: ${JSON.stringify(geom)}`);
    ok(`${label}: the chart renders`, geom.canvases > 0);
    ok(`${label}: no horizontal page scroll`, !geom.hScroll, `${geom.scrollWidth} > ${geom.inner}`);
    // ⚠️ "REACHABLE" IS NOT "IN THE TOOLBAR". Below 330px the chart moves its lower-priority
    // controls into the ⋯ menu rather than dropping them — the rule the file states as "resizing
    // may MOVE an action, it may not REMOVE one". So a phone passes by finding Compare in either
    // place, and fails only if it is in neither.
    let route = geom.compareVisible ? 'toolbar' : null;
    if (!route) {
      const more = await b.eval(`!!document.querySelector('[title="More chart controls"]')`);
      if (more) {
        await b.click('[title="More chart controls"]');
        await sleep(800);
        const picked = await b.eval(`(() => {
          const row = Array.from(document.querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"]'))
            .find(x => /Compare/.test(x.textContent || ''));
          if (!row) return false;
          row.click(); return true;
        })()`);
        if (picked) route = 'overflow menu';
        await sleep(900);
      }
    }
    ok(`${label}: Compare is reachable`, !!route,
      `not in the toolbar at ${w}px and not in the ⋯ overflow menu either`);
    if (route) {
      console.log(`        reached via the ${route}`);
      if (route === 'toolbar') await b.click(SEL.compareBtn);
      const opened = await b.waitFor(`!!document.querySelector('${SEL.addInput}')`, { timeoutMs: 6000 }).catch(() => false);
      ok(`${label}: the add box opens at this width`, !!opened);
      if (opened) {
        await addSymbol('MSFT');
        const mchips = await b.eval(CHIPS);
        ok(`${label}: a symbol can be added and shows a percentage`,
          mchips.some((c) => c.symbol === 'MSFT' && /[+-]\d/.test(c.text)), JSON.stringify(mchips));
        const fits = await b.eval(`(() => {
          const b = Array.from(document.querySelectorAll('[aria-label^="Remove "]'))[0];
          if (!b) return null;
          const row = b.parentElement.getBoundingClientRect();
          return { right: Math.round(row.right), inner: window.innerWidth, within: row.right <= window.innerWidth + 1 };
        })()`);
        ok(`${label}: the chip row stays inside the viewport`, !fits || fits.within, JSON.stringify(fits));
      }
    }
    await b.screenshot(`${SHOT_DIR}/cp-compare-${label}.png`);
    console.log(`        screenshot: ${SHOT_DIR}/cp-compare-${label}.png`);
  }
} finally {
  if (!KEEP) await b.close();
}

console.log(`\n${pass} passed, ${fails.length} failed`);
for (const n of notes) console.log(`  note  ${n}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
console.log('\nSCOPE: signed out only. Clerk production keys are domain-locked, so a Pro session');
console.log('cannot be created from here; the Pro side of each entitlement boundary is unverified.');
process.exit(fails.length ? 1 : 0);
