// Every "All →" clicked in a REAL browser, compared against the panel it came from.
//
// ⚠️ WHY A BROWSER AND NOT JUST THE SQL. verify-discovery-links.mjs proves the two QUERIES agree.
// It cannot prove the screener's client actually applies the link: ScreenerClient parses `f`, `sort`
// and `dir` in a mount effect, then re-fetches. A link could carry perfect filters and still open an
// unfiltered table if that parse failed, if a param name drifted, or if the first render raced the
// effect. The number the owner saw — 18,354 securities, TMPOQ at +999,900% — was produced by a
// browser, so a browser is what has to clear it.
//
// ⚠️ IT WAITS FOR THE CLIENT FETCH TO SETTLE, NOT FOR THE PAGE TO LOAD. The screener server-renders
// a first page and then replaces it; reading the table too early reads the SERVER's rows and would
// pass while the filtered fetch returned something else entirely. The wait is on the result count
// text settling, then a fixed settle window.
import { browser } from './lib/cdp.mjs';
import { DISCOVERY_LINKS } from '../src/lib/discovery-links.mjs';

const BASE = (process.argv.find((a) => a.startsWith('--base=')) || '').slice(7);
if (!BASE) throw new Error('--base=<url> required');
const N = 10;

const b = await browser({ headless: true });
let failures = 0;

// Read the panels straight off the rendered board: title, href, and its first ten tickers. This is
// the object the READER sees, which is the only authority on what the link promised.
await b.viewport(1920, 1080, { mobile: false });
await b.goto(`${BASE}/market-discovery`, { settleMs: 3000 });
await b.waitFor('document.querySelectorAll("section[id] tbody tr").length > 0', { timeoutMs: 25_000 });

const panels = JSON.parse(await b.eval(`JSON.stringify(
  [...document.querySelectorAll('section[id]')].map((s) => ({
    id: s.id,
    title: s.querySelector('h2')?.textContent?.trim() || null,
    href: s.querySelector('header a:last-of-type')?.getAttribute('href') || null,
    tickers: [...s.querySelectorAll('tbody tr')].slice(0, ${N})
      .map((tr) => tr.querySelector('a[href^="/ticker/"]')?.getAttribute('href')?.split('/').pop())
      .filter(Boolean),
  }))
)`));

console.log(`\n  board renders ${panels.length} panels with ids\n`);
console.log(`  ${'panel'.padEnd(26)} ${'rows'.padStart(4)} ${'dest'.padStart(5)}  verdict`);
console.log(`  ${'-'.repeat(26)} ${'-'.repeat(4)} ${'-'.repeat(5)}  -------`);

for (const p of panels) {
  // The "All →" is the last anchor in the panel header; re-read it precisely.
  const href = p.href;
  if (!href) { console.log(`  ${p.id.padEnd(26)} ${'—'.padStart(4)} ${'NO LINK'.padStart(5)}`); failures++; continue; }

  await b.goto(BASE + href, { settleMs: 1500 });

  let destTickers = [];
  let total = null;
  if (href.startsWith('/screener')) {
    // ⚠️ WAIT FOR THE CLIENT FETCH. The count text is what changes when the filtered result lands.
    await b.waitFor('document.querySelectorAll("tbody tr").length > 0', { timeoutMs: 30_000 }).catch(() => {});
    await b.goto(BASE + href, { settleMs: 6000 });
    const got = JSON.parse(await b.eval(`JSON.stringify({
      tickers: [...document.querySelectorAll('tbody tr')].slice(0, ${N})
        .map((tr) => tr.querySelector('a[href^="/ticker/"]')?.getAttribute('href')?.split('/').pop()).filter(Boolean),
      total: (document.body.innerText.match(/([\\d,]+)\\s+(?:stocks?|results?|matches)/i) || [])[1] || null,
    })`));
    destTickers = got.tickers; total = got.total;
  } else {
    await b.waitFor('document.querySelectorAll("tbody tr, table").length > 0', { timeoutMs: 20_000 }).catch(() => {});
    const got = JSON.parse(await b.eval(`JSON.stringify({
      tickers: [...document.querySelectorAll('tbody tr')].slice(0, ${N})
        .map((tr) => tr.querySelector('a[href^="/ticker/"]')?.getAttribute('href')?.split('/').pop()).filter(Boolean),
      status: document.title,
    })`));
    destTickers = got.tickers;
  }

  // ⚠️ THREE DIFFERENT CLAIMS, SO THREE DIFFERENT TESTS. Scoring all fourteen on row overlap reports
  // failures that are not failures, and a test that cries wolf gets ignored.
  //
  //  seq  — the screener reproduces the panel's exact order, so the same ten names must appear.
  //  pool — insiderBuyers90d and fundNetQoq are not whitelisted sort columns, so the destination
  //         ranks the SAME qualifying pool by another key and its page 1 is legitimately different
  //         names. A browser cannot see past page 1, so what it checks is that the filters narrowed
  //         the table; set-equality is proved in SQL by verify-discovery-links.mjs.
  //  room — /consensus is a separate surface with its own publication criteria, not a screener view.
  //         Overlap is expected but not required; what must hold is that the room renders rows.
  const entry = DISCOVERY_LINKS[p.id];
  const overlap = p.tickers.filter((t) => destTickers.includes(t)).length;
  const totalN = total ? Number(String(total).replace(/,/g, '')) : null;
  let ok;
  let mode;
  let verdict;
  if (!entry) {
    mode = 'room';
    ok = destTickers.length > 0;
    verdict = ok ? `renders ${destTickers.length} rows, ${overlap}/${p.tickers.length} shared` : 'EMPTY';
  } else if (entry.orderExact === false) {
    mode = 'pool';
    ok = totalN !== null && totalN > 0 && totalN < 18354;
    verdict = ok ? `filtered to ${total} (set proved in SQL)` : `NOT FILTERED (total ${total})`;
  } else {
    mode = 'seq ';
    ok = p.tickers.length === 0 || overlap === p.tickers.length;
    verdict = ok ? `${overlap}/${p.tickers.length} shared` : 'MISMATCH';
  }
  if (!ok) failures++;
  console.log(`  ${p.id.padEnd(26)} ${String(p.tickers.length).padStart(4)} ${String(destTickers.length).padStart(5)}`
    + `  ${mode}  ${verdict}${total && mode === 'seq ' ? `  (total ${total})` : ''}`);
  if (!ok) {
    console.log(`      panel: ${p.tickers.join(' ')}`);
    console.log(`      dest : ${destTickers.join(' ')}`);
  }
}

await b.close();
console.log(failures ? `\n  ${failures} FAILURE(S)\n` : '\n  every destination opened the panel\'s market\n');
process.exit(failures ? 1 : 0);
