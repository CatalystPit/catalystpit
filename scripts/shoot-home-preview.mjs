// Desktop and mobile screenshots of the discovery board, from a real browser.
//
// Shoots the PREVIEW deployment rather than localhost: the Clerk middleware needs runtime secrets
// that .env.build.local does not carry, so `next start` answers 500 on every route locally. A
// Preview deployment has the real environment and is also the artifact the owner reviews.
import { browser } from './lib/cdp.mjs';

const BASE = (process.argv.find((a) => a.startsWith('--base=')) || '').slice(7);
const OUT = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6) || '.';
const PATHS = ((process.argv.find((a) => a.startsWith('--paths=')) || '').slice(8) || '/home-preview')
  .split(',');
if (!BASE) throw new Error('--base=<url> required');

const b = await browser({ headless: true });
try {
  for (const p of PATHS) {
    const slug = p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'root';
    for (const [label, w, h, mobile] of [['desktop', 1440, 900, false], ['mobile', 390, 844, true]]) {
      await b.viewport(w, h, { mobile });
      await b.goto(BASE + p, { settleMs: 3500 });
      // A table with rows is the signal the server data arrived; without it a screenshot of an empty
      // shell would look like a design choice.
      await b.waitFor('document.querySelectorAll("tbody tr").length > 0', { timeoutMs: 25_000 })
        .catch(() => console.warn(`  (no tbody rows at ${p} ${label})`));
      const stat = JSON.parse(await b.eval(`JSON.stringify({
        panels: document.querySelectorAll('section').length,
        rows: document.querySelectorAll('tbody tr').length,
        tickers: new Set([...document.querySelectorAll('a[href^="/ticker/"]')].map(a => a.getAttribute('href'))).size,
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      })`));
      const file = `${OUT}/${slug}-${label}.png`;
      await b.screenshot(file);
      const overflow = stat.scrollW > stat.clientW + 1;
      console.log(`  ${slug} ${label.padEnd(7)} ${w}x${h}  panels=${String(stat.panels).padStart(2)}`
        + `  rows=${String(stat.rows).padStart(3)}  tickers=${String(stat.tickers).padStart(3)}`
        + `  h-scroll=${overflow ? 'YES (' + stat.scrollW + '>' + stat.clientW + ')' : 'none'}`
        + `  -> ${file}`);
    }
  }
} finally {
  await b.close();
}
