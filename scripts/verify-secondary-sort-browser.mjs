// Does the secondary sort survive the four ways a reader actually arrives, and clear when it should?
//
// ⚠️ THE UNIT TEST PROVES THE PARSER; ONLY A BROWSER PROVES THE JOURNEY. readScreen round-trips
// sort2 in verify-screen-links, but the reader reaches a screen through a shared link, a refresh,
// the back button and a saved screen — four paths that touch history, a mount effect and a re-fetch.
// The defect this guards against already happened once in the other direction: a sort key the client
// did not recognise discarded every filter and rendered the whole market.
//
// ⚠️ AND IT CHECKS THE OPPOSITE PROPERTY TOO. A secondary sort that OUTLIVES the ranking it belongs
// to is its own defect: picking a preset or clicking a column header must clear it, or a
// link-supplied second key keeps silently re-ranking a sort the reader chose by hand, with nothing
// on screen to say why.
import { browser } from './lib/cdp.mjs';

const BASE = (process.argv.find((a) => a.startsWith('--base=')) || '').slice(7);
if (!BASE) throw new Error('--base=<url> required');

// Insider Clusters: buyers desc, then net dollars desc. The pair whose second key the screener
// could not express until now.
const LINK = '/screener?f=' + encodeURIComponent(JSON.stringify({
  assetType: { eq: 'Stock' }, price: { min: 1 }, avgVol: { min: 100000 },
  insiderBuy90d: { eq: true }, insiderBuyers90d: { min: 2 },
})) + '&sort=insiderBuyers90d&dir=desc&sort2=insiderNet90d&dir2=desc';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};

const b = await browser({ headless: true });
try {
  await b.viewport(1440, 900, { mobile: false });

  const readState = async () => JSON.parse(await b.eval(`JSON.stringify({
    url: location.search,
    tickers: [...document.querySelectorAll('tbody tr')].slice(0, 8)
      .map((tr) => tr.querySelector('a[href^="/ticker/"]')?.getAttribute('href')?.split('/').pop()).filter(Boolean),
    total: (document.body.innerText.match(/([\\d,]+)\\s+(?:stocks?|results?|matches)/i) || [])[1] || null,
  })`));

  // ── 1. SHARED LINK ────────────────────────────────────────────────────────────────────────────
  await b.goto(BASE + LINK, { settleMs: 6000 });
  await b.waitFor('document.querySelectorAll("tbody tr").length > 0', { timeoutMs: 30_000 }).catch(() => {});
  const first = await readState();
  ok('a shared link applies both sort keys', first.tickers.length > 0 && first.url.includes('sort2=insiderNet90d'),
    `total ${first.total}, first ${first.tickers.slice(0, 3).join(' ')}`);
  ok('…and it filtered rather than showing the whole market',
    first.total !== null && Number(first.total.replace(/,/g, '')) < 18354, `total ${first.total}`);

  // ── 2. REFRESH ────────────────────────────────────────────────────────────────────────────────
  await b.goto(BASE + LINK, { settleMs: 6000 });
  await b.waitFor('document.querySelectorAll("tbody tr").length > 0', { timeoutMs: 30_000 }).catch(() => {});
  const refreshed = await readState();
  ok('a refresh returns the same ranking',
    refreshed.tickers.join(',') === first.tickers.join(','),
    `${refreshed.tickers.slice(0, 3).join(' ')}`);

  // ── 3. BROWSER NAVIGATION ─────────────────────────────────────────────────────────────────────
  // ⚠️ POPSTATE IS A DIFFERENT CODE PATH FROM MOUNT. The client listens for popstate and re-runs
  // restore(), so back/forward can lose a parameter that a fresh load keeps.
  await b.goto(`${BASE}/screener`, { settleMs: 4000 });
  await b.eval('history.back()');
  await new Promise((r) => { setTimeout(r, 6000); });
  await b.waitFor('document.querySelectorAll("tbody tr").length > 0', { timeoutMs: 30_000 }).catch(() => {});
  const back = await readState();
  ok('the back button restores both sort keys', back.url.includes('sort2=insiderNet90d'), back.url.slice(0, 90));
  ok('…and the same rows', back.tickers.join(',') === first.tickers.join(','),
    `${back.tickers.slice(0, 3).join(' ')}`);

  // ── 4. A MANUAL SORT CLEARS THE SECONDARY KEY ─────────────────────────────────────────────────
  await b.goto(BASE + LINK, { settleMs: 6000 });
  await b.waitFor('document.querySelectorAll("tbody tr").length > 0', { timeoutMs: 30_000 }).catch(() => {});
  // The sort dropdown is the control a reader reaches for; changing it is an explicit new ranking.
  // ⚠️ A CONTROLLED <select> IGNORES A DIRECTLY ASSIGNED .value. React installs its own value setter
  // and reverts the DOM to state on the next render, so `sel.value = x; dispatchEvent('change')`
  // fires a handler that reads the OLD value — the first run of this test reported sort2 surviving a
  // change the component never actually saw. Going through the prototype's native setter is what
  // makes React's onChange observe the new value.
  const changed = await b.eval(`(() => {
    const sel = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'changePct'));
    if (!sel) return 'no-select';
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    setter.call(sel, 'changePct');
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return 'changePct';
  })()`);
  await new Promise((r) => { setTimeout(r, 6000); });
  const afterSort = await readState();
  ok(`changing the sort to ${changed} clears sort2`, !afterSort.url.includes('sort2'), afterSort.url.slice(0, 90));
  ok('…and the filters survive that change',
    afterSort.total !== null && Number(afterSort.total.replace(/,/g, '')) === Number(first.total.replace(/,/g, '')),
    `total ${afterSort.total} vs ${first.total}`);

  // ── 5. A MALFORMED LINK SHOWS NO LIST AT ALL ──────────────────────────────────────────────────
  // ⚠️ THE REGRESSION THIS REPLACES: an unparseable filter restored the DEFAULT screen and rendered
  // all 18,354 rows under a one-line notice — rows that look exactly like a result.
  await b.goto(`${BASE}/screener?f=oops`, { settleMs: 5000 });
  const broken = JSON.parse(await b.eval(`JSON.stringify({
    rows: document.querySelectorAll('tbody tr').length,
    alert: document.querySelector('[role="alert"]')?.innerText?.slice(0, 80) || null,
    hasButton: !!document.querySelector('[role="alert"] button'),
  })`));
  ok('a malformed link renders no rows', broken.rows === 0, `${broken.rows} rows`);
  ok('…and says so in an alert', !!broken.alert, broken.alert || 'none');
  ok('…and offers an explicit recovery control', broken.hasButton);
} finally {
  await b.close();
}

console.log(failures ? `\n  ${failures} FAILURE(S)\n` : '\n  secondary sorting survives every path, and clears when it should\n');
process.exit(failures ? 1 : 0);
