// PHASE 1.1 IN A REAL BROWSER — because applyPreset is client state and no HTML fetch can see it.
//
// The defect was invisible to every server-side check: /screener's HTML is the same whichever preset
// you later choose. The sort, the direction and the visible columns only change after React handles
// the dropdown's onChange, so this drives actual Chrome, picks "Unusual Volume", and reads back what
// the controls and the table header actually say.
//
// Run: node --env-file=.env.local scripts/verify-screener-preset-browser.mjs [--base=https://…]
import { browser } from './lib/cdp.mjs';

const BASE = (process.argv.find((a) => a.startsWith('--base=')) || '').slice(7)
  || 'https://www.catalystpit.com';
const SHOTS = process.argv.includes('--shots');
const OUT = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6) || '.';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => {
  if (c) { pass++; console.log('  ok   ' + n); }
  else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); }
};
const L = (s) => console.log(`\n=== ${s} ===`);

// React tracks the previous value on the DOM node, so assigning `.value` and firing `change` is
// ignored. The native setter + bubbling change is the documented way to drive a controlled <select>.
const PICK_PRESET = (name) => `(() => {
  const sel = [...document.querySelectorAll('select')]
    .find((s) => [...s.options].some((o) => o.value === ${JSON.stringify(name)}));
  if (!sel) return 'no-preset-select';
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  setter.call(sel, ${JSON.stringify(name)});
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  return 'picked';
})()`;

// What the user can actually see: the ORDER select's chosen label, the direction arrow, which view
// tab is active (the green one), and the table's column headers.
const READ_STATE = `(() => {
  const sels = [...document.querySelectorAll('select')];
  const order = sels.find((s) => [...s.options].some((o) => /Rel Vol|Mkt Cap/.test(o.textContent)));
  const dirBtn = [...document.querySelectorAll('button')].find((b) => /^[↑↓]$/.test(b.textContent.trim()));
  const tabs = [...document.querySelectorAll('button')]
    .filter((b) => ['Overview','Ownership','Technical','Performance','Valuation','Financial','News'].includes(b.textContent.trim()));
  const active = tabs.find((b) => /rgb\\(30, 92, 56\\)|#1E5C38/i.test(b.style.background || ''));
  return JSON.stringify({
    orderLabel: order ? (order.selectedOptions[0] || {}).textContent : null,
    dir: dirBtn ? dirBtn.textContent.trim() : null,
    activeTab: active ? active.textContent.trim() : null,
    headers: [...document.querySelectorAll('thead th')].map((th) => th.textContent.replace(/[↑↓]/g,'').trim()),
    rows: document.querySelectorAll('tbody tr').length,
  });
})()`;

const b = await browser({ headless: true });
try {
  for (const [label, w, h, mobile] of [['desktop', 1440, 900, false], ['mobile', 390, 844, true]]) {
    L(`${label} — ${w}x${h}`);
    await b.viewport(w, h, { mobile });
    await b.goto(`${BASE}/screener`, { settleMs: 4000 });
    await b.waitFor('document.querySelectorAll("tbody tr").length > 0', { timeoutMs: 25_000 });

    const before = JSON.parse(await b.eval(READ_STATE));
    console.log(`  default state: order=${before.orderLabel} ${before.dir} · tab=${before.activeTab} · ${before.rows} rows`);
    if (SHOTS) await b.screenshot(`${OUT}/screener-${label}-before.png`);

    const picked = await b.eval(PICK_PRESET('Unusual Volume'));
    ok('the Unusual Volume preset is selectable', picked === 'picked', picked);
    await b.waitFor('document.querySelectorAll("tbody tr").length > 0', { timeoutMs: 25_000 });
    // let the refetch settle so the header and rows belong to the same request
    await new Promise((r) => setTimeout(r, 3500));

    const after = JSON.parse(await b.eval(READ_STATE));
    console.log(`  after preset : order=${after.orderLabel} ${after.dir} · tab=${after.activeTab} · ${after.rows} rows`);
    if (SHOTS) await b.screenshot(`${OUT}/screener-${label}-after.png`);

    // ⚠️ THE THREE THINGS THAT WERE WRONG, each read from what the page displays.
    ok('⚠️ it ranks by relative volume', /Rel Vol/i.test(after.orderLabel || ''), String(after.orderLabel));
    ok('⚠️ …descending', after.dir === '↓', String(after.dir));
    ok('⚠️ …and shows a Rel Vol column, which Overview never had',
      after.headers.some((x) => /REL VOL/i.test(x)), after.headers.join('|'));
    ok('the Technical view is the active tab', after.activeTab === 'Technical', String(after.activeTab));
    ok('the table still has rows', after.rows > 0, String(after.rows));
    ok('…and the preset actually changed something', JSON.stringify(before) !== JSON.stringify(after));
  }
} finally {
  await b.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
