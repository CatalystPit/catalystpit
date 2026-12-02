// /HEATMAP IN A REAL BROWSER — DOES THE CRAWLABLE TABLE SURVIVE HYDRATION?
//
//   node scripts/verify-heatmap-browser.mjs
//   ... --url=https://www.catalystpit.com   (default)
//
// ⚠️ A SERVER-RENDERED TABLE THAT REACT THEN THROWS AWAY IS WORSE THAN NO TABLE. The numbers in the
// served HTML come from a payload embedded in the page; if the client's first render disagreed with
// it, React would log a hydration mismatch and replace the markup — and the crawler's copy would be
// a document no reader ever saw. A diff of the HTML cannot see that. Only a browser can.
//
// ⚠️ AND IT MUST NOT PUSH A PHONE SIDEWAYS. The leadership grid already had to fix exactly that
// defect with minmax(0, 1fr); a 10-column table is the obvious next way to cause it, which is why
// the table scrolls inside its own container rather than widening the page.
import { browser } from './lib/cdp.mjs';

const BASE = (process.argv.find((a) => a.startsWith('--url=')) || '').split('=')[1] || 'https://www.catalystpit.com';

let pass = 0; const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); }
  else { fails.push(`${what}${detail ? `  — ${detail}` : ''}`); console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`); }
};
const section = (t) => console.log(`\n${t}`);

const s = await browser();
try {
  // ── 1. THE TABLE IS THERE AFTER REACT HAS RUN ────────────────────────────
  section('1. the table survives hydration');
  await s.goto(`${BASE}/heatmap`, { settleMs: 4000 });

  const shape = await s.eval(`(() => {
    const sec = document.querySelector('section[aria-labelledby="cp-sector-perf"]');
    if (!sec) return { found: false };
    const t = sec.querySelector('table');
    const rows = [...t.querySelectorAll('tbody tr')];
    const cell = (tr, i) => (tr.children[i]?.innerText || '').trim();
    return {
      found: true,
      h2: sec.querySelector('h2')?.innerText?.trim() || null,
      visible: sec.getBoundingClientRect().height > 40,
      tables: sec.querySelectorAll('table').length,
      bodyRows: rows.length,
      headers: [...t.querySelectorAll('thead th')].map((th) => th.innerText.trim()),
      hasCaption: !!t.querySelector('caption'),
      tfootRows: t.querySelectorAll('tfoot tr').length,
      links: sec.querySelectorAll('a[href^="/ticker/"]').length,
      firstRow: rows[0] ? { sector: cell(rows[0], 0), count: cell(rows[0], 1), cap: cell(rows[0], 2), wtd: cell(rows[0], 4) } : null,
      narrative: sec.querySelector('p')?.innerText?.trim() || null,
      zeroOfZero: document.body.innerText.includes('0 of 0 securities'),
      timeEls: document.querySelectorAll('time[datetime]').length,
    };
  })()`);

  ok('the sector section is in the live DOM', shape.found === true);
  ok('…and it is actually visible, not a zero-height node', shape.visible === true);
  ok('it is a real <table>', shape.tables === 1, String(shape.tables));
  ok('with a heading that names the window', /^Sector performance/.test(shape.h2 || ''), shape.h2);
  ok('with one row per sector', shape.bodyRows >= 8, String(shape.bodyRows));
  ok('and a market total row in <tfoot>', shape.tfootRows === 1, String(shape.tfootRows));
  ok('the methodology is in a <caption>, visible to a reader', shape.hasCaption === true);
  // ⚠️ RULE 2, ASSERTED ON THE RENDERED HEADERS. The two columns must be separately labelled in the
  // DOM a reader and a crawler actually get, not only in the module that computes them.
  //
  // ⚠️ CASE-INSENSITIVE, BECAUSE innerText RETURNS WHAT IS PAINTED. The headers carry
  // textTransform: uppercase, so innerText is "LARGEST BY MARKET CAP" while the source says
  // "Largest by market cap" — the first version of these three assertions compared against the
  // source spelling and went red on correct markup. A rendered-text assertion must read rendered
  // text, or it is testing the stylesheet.
  const header = (want) => shape.headers.some((h) => h.toLowerCase() === want.toLowerCase());
  ok('"Largest by market cap" is its own column', header('Largest by market cap'),
    JSON.stringify(shape.headers));
  ok('…and "Best performer" is a DIFFERENT column', header('Best performer'));
  ok('ticker links survive hydration', shape.links >= 40, String(shape.links));
  ok('the narrative sentence is rendered', /capitalization-weighted/.test(shape.narrative || ''), shape.narrative);
  ok('the first sector row carries a real cap and return',
    /^\$[\d.]+[TBM]$/.test(shape.firstRow?.cap || '') && /%$/.test(shape.firstRow?.wtd || ''),
    JSON.stringify(shape.firstRow));
  // The false statement that used to reach every crawl.
  ok('"0 of 0 securities" is nowhere on the page', shape.zeroOfZero === false);
  ok('session dates are machine-readable', shape.timeEls >= 2, String(shape.timeEls));

  // ── 2. HYDRATION IS CLEAN ────────────────────────────────────────────────
  section('2. no hydration mismatch and no failed request');
  const hydration = s.console.filter((c) => /hydrat|did not match|server.*client|Minified React error #(418|423|425)/i.test(c));
  if (s.console.length) console.log(`        console: ${s.console.slice(0, 6).join(' | ').slice(0, 500)}`);
  if (s.failures.length) console.log(`        failures: ${s.failures.slice(0, 6).join(' | ')}`);
  ok('React logged no hydration mismatch', hydration.length === 0, hydration.join(' | '));
  ok('no request failed with 4xx or 5xx', s.failures.length === 0, s.failures.join(' | '));

  // ── 3. THE CANVAS AND THE CONTROLS STILL WORK ────────────────────────────
  //
  // ⚠️ THE BRIEF'S CONSTRAINT, NOT AN AFTERTHOUGHT: the table is an ADDITION. If it had cost the
  // treemap, the sector filter or the timeframe chips, it would be a regression dressed as an SEO
  // improvement.
  section('3. nothing the table was added beside was broken');
  const kit = await s.eval(`(() => {
    const b = document.querySelector('.cp-hm-board');
    const inner = b && b.firstElementChild;
    return {
      // ⚠️ NOT A CANVAS, AND THIS SUITE PROVED IT. The first version looked for a <canvas>, on the
      // strength of the component's name and of comments throughout the page; there is none. The
      // board is a DOM treemap of absolutely-positioned <button> tiles.
      canvasElements: document.querySelectorAll('canvas').length,
      boardHeight: b ? Math.round(b.getBoundingClientRect().height) : 0,
      tiles: b ? b.querySelectorAll('button').length : 0,
      tilesWithTicker: b ? b.querySelectorAll('button .cp-tkr').length : 0,
      sectorHeaders: inner ? [...inner.children].filter((e) => e.tagName === 'DIV' && /^[A-Z ]+$/.test(e.innerText.trim())).length : 0,
      boardLinks: b ? b.querySelectorAll('a[href]').length : 0,
      timeframeChips: [...document.querySelectorAll('button[aria-pressed]')].map((b2) => b2.innerText.trim()),
      selects: document.querySelectorAll('select').length,
      sectorOptions: document.querySelectorAll('select[aria-label="Sector"] option').length,
      coverage: (document.body.innerText.match(/([\\d,]+) securities[^.]*on this board|Showing ([\\d,]+) of ([\\d,]+)/) || [])[0] || null,
    };
  })()`);
  console.log(`        board ${kit.boardHeight}px · ${kit.tiles} tiles · ${kit.sectorHeaders} sector headers · ${kit.canvasElements} canvas elements · ${kit.boardLinks} links`);
  ok('the treemap still renders at full height', kit.boardHeight > 300, `${kit.boardHeight}px`);
  ok('…with its tiles laid out', kit.tiles > 100, String(kit.tiles));
  ok('…and the tiles carry their symbols', kit.tilesWithTicker > 50, String(kit.tilesWithTicker));
  ok('…under their sector headers', kit.sectorHeaders >= 8, String(kit.sectorHeaders));
  // ⚠️ A RECORD OF WHAT THE BOARD IS, so the next person does not repeat the canvas assumption.
  ok('the board is DOM, not a canvas', kit.canvasElements === 0, String(kit.canvasElements));
  // ⚠️ AND IT IS DELIBERATELY NOT A LINK FARM. The brief forbids duplicating hundreds of ticker
  // links for search engines; the tiles stay interactive controls and the crawlable links come from
  // the sector table, which links the names that earn it. If this ever goes non-zero, that decision
  // is being reversed and should be reversed on purpose.
  ok('the board itself adds no ticker links, by design', kit.boardLinks === 0, String(kit.boardLinks));
  ok('the timeframe chips are all present', kit.timeframeChips.join(',') === '1D,1W,1M,1Y', kit.timeframeChips.join(','));
  ok('the universe and sector selects are present', kit.selects >= 2, String(kit.selects));
  ok('the sector filter is populated from the board', kit.sectorOptions >= 9, String(kit.sectorOptions));
  // Once the canvas has measured itself the drawn/total line replaces the payload count — proof the
  // fallback is a fallback and not a permanent substitute.
  ok('the coverage line now states what the treemap actually drew', /Showing/.test(kit.coverage || ''), kit.coverage);

  // A timeframe change must move the TABLE too, since it is labelled with the window.
  const before = await s.eval(`document.querySelector('#cp-sector-perf').innerText.trim()`);
  await s.click('button[aria-pressed]', { index: 3 });          // 1Y
  await s.waitFor(`document.querySelector('#cp-sector-perf') && !document.querySelector('#cp-sector-perf').innerText.includes('1D')`, { timeoutMs: 20_000 }).catch(() => null);
  const after = await s.eval(`(() => {
    const sec = document.querySelector('section[aria-labelledby="cp-sector-perf"]');
    return { h2: sec.querySelector('h2').innerText.trim(), wtd: [...sec.querySelectorAll('thead th')].map((t) => t.innerText.trim()).find((t) => /weighted/i.test(t)) };
  })()`);
  ok('switching to 1Y re-labels the table with the window that loaded',
    /1Y/.test(after.h2) && /1Y/.test(after.wtd || ''), `${before.slice(0, 24)} -> ${after.h2} / ${after.wtd}`);

  // ── 4. A PHONE ───────────────────────────────────────────────────────────
  section('4. 390px');
  await s.viewport(390, 844, { mobile: true });
  await s.goto(`${BASE}/heatmap`, { settleMs: 4000 });
  const phone = await s.eval(`(() => {
    const sec = document.querySelector('section[aria-labelledby="cp-sector-perf"]');
    const t = sec && sec.querySelector('table');
    const wrap = t && t.parentElement;
    const wideShown = [...sec.querySelectorAll('.cp-hm-wide')].filter((e) => getComputedStyle(e).display !== 'none').length;
    return {
      pageScrollsSideways: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollWidth: document.documentElement.scrollWidth, inner: window.innerWidth,
      tableScrolls: !!wrap && wrap.scrollWidth > wrap.clientWidth,
      sectionVisible: !!sec && sec.getBoundingClientRect().height > 40,
      wideShown,
      wideInDom: sec.querySelectorAll('.cp-hm-wide').length,
      linksInDom: sec.querySelectorAll('a[href^="/ticker/"]').length,
      visibleCols: [...t.querySelectorAll('thead th')].filter((e) => getComputedStyle(e).display !== 'none').length,
    };
  })()`);
  console.log(`        scrollWidth ${phone.scrollWidth} vs ${phone.inner}; visible cols ${phone.visibleCols}; wide in DOM ${phone.wideInDom}`);
  ok('the page does not scroll sideways on a phone', phone.pageScrollsSideways === false,
    `${phone.scrollWidth} > ${phone.inner}`);
  ok('the table is still visible at 390px', phone.sectionVisible === true);
  ok('the wide columns are hidden on a phone', phone.wideShown === 0, String(phone.wideShown));
  // ⚠️ HIDDEN, NOT REMOVED. display:none keeps the markup — and its ticker links — in the document a
  // crawler reads, which is the whole point of hiding rather than conditionally rendering.
  ok('…but they are still in the DOM, so the markup a crawler reads is unchanged',
    phone.wideInDom >= 30 && phone.linksInDom >= 40, `${phone.wideInDom} cells / ${phone.linksInDom} links`);
  ok('the remaining columns fit, with the table scrolling if needed', phone.visibleCols >= 6, String(phone.visibleCols));

  const mobileErrors = s.console.filter((c) => /hydrat|did not match|Minified React error/i.test(c));
  ok('no hydration error on a phone either', mobileErrors.length === 0, mobileErrors.join(' | '));
} finally {
  await s.close().catch(() => {});
}

console.log(`\n${pass} passed, ${fails.length} failed`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
