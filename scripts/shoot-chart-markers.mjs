// Screenshots of the three marker cases, from the real chart.
//
// ⚠️ THE CASES ARE CHOSEN FROM THE DATABASE, NOT PICKED BY HAND. Each ticker below was found by
// querying insider_trades for the shape it demonstrates, so the screenshots show what the live
// chart does with real filings rather than a staged example.
//
//   TSM   2026-07-09  32 purchase rows from 31 DIFFERENT people on one filing date
//   FCNCA 2026-06-08  50 rows from ONE buyer across two transaction dates
//   MAIR  2026-08-27  a single purchase, which must KEEP its named label
import { browser } from './lib/cdp.mjs';

const BASE = (process.argv.find((a) => a.startsWith('--base=')) || '').slice(7);
const OUT = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6) || '.';
if (!BASE) throw new Error('--base=<url> required');

const CASES = [
  ['multi-insider', 'TSM', 'TSM: 32 purchases from 31 different people on one date'],
  ['one-buyer-many-txns', 'FCNCA', 'FCNCA: 50 purchases from ONE buyer'],
  ['single-purchase', 'MAIR', 'MAIR: a single purchase, which keeps its named label'],
];

const b = await browser({ headless: true });
try {
  await b.viewport(1440, 900, { mobile: false });
  for (const [slug, ticker, note] of CASES) {
    await b.goto(`${BASE}/ticker/${ticker}`, { settleMs: 5000 });
    // The chart mounts lazily and the evidence overlay arrives after it, so wait for a marker rather
    // than for load — a screenshot taken too early shows an empty chart and proves nothing.
    await b.waitFor('document.querySelectorAll("canvas, table").length > 0', { timeoutMs: 30_000 }).catch(() => {});
    await new Promise((r) => { setTimeout(r, 4000); });

    // ⚠️ READ THE LABELS BACK AS TEXT, so the screenshot is accompanied by what the page actually
    // says. A picture alone cannot show that a label says "INSIDER BUYS ×32" rather than "CEO BUY".
    const seen = JSON.parse(await b.eval(`JSON.stringify({
      labels: [...document.querySelectorAll('div,span')]
        .map((n) => (n.childElementCount === 0 ? (n.textContent || '').trim() : ''))
        .filter((t) => /INSIDER BUYS? |CEO BUY|CFO BUY|DIRECTOR BUY|PRESIDENT BUY|OFFICER BUY/i.test(t))
        .slice(0, 8),
      dates: [...document.querySelectorAll('div,span')]
        .map((n) => (n.childElementCount === 0 ? (n.textContent || '').trim() : ''))
        .filter((t) => /^(Transacted|Filed|Disclosed) /.test(t)).slice(0, 5),
    })`));

    await b.screenshot(`${OUT}/chart-${slug}.png`);
    console.log(`  ${ticker.padEnd(7)} ${note}`);
    console.log(`          labels: ${seen.labels.length ? seen.labels.join(' | ') : '(none in DOM — markers are canvas-drawn)'}`);
    if (seen.dates.length) console.log(`          dates : ${seen.dates.join(' | ')}`);
  }
} finally {
  await b.close();
}
