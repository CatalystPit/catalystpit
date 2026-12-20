// Screenshots at the five widths the owner reviews at, from real Chrome.
//
// ⚠️ FULL PAGE AND FIRST VIEWPORT ARE DIFFERENT QUESTIONS AND BOTH GET ASKED. A full-page capture
// shows density and rhythm; only a clipped one shows what a visitor actually sees before scrolling,
// which is where "is this immediately useful" is decided. Earlier rounds of this work were reviewed
// from full-page shots alone and the first-viewport problem — tables above the navigation — was not
// visible in them.
//
// ⚠️ PASS --paths WITH MSYS_NO_PATHCONV=1 FROM GIT BASH. Without it the shell rewrites
// /market-discovery to C:/Program Files/Git/market-discovery and this screenshots a 404 while
// reporting success: panels=0, rows=0, exit 0.
import { browser } from './lib/cdp.mjs';

const BASE = (process.argv.find((a) => a.startsWith('--base=')) || '').slice(7);
const OUT = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6) || '.';
const PATHS = ((process.argv.find((a) => a.startsWith('--paths=')) || '').slice(8) || '/').split(',');
if (!BASE) throw new Error('--base=<url> required');

// The owner's five: two desktop, one laptop, one tablet, one phone.
const VIEWPORTS = [
  ['1920', 1920, 1080, false],
  ['1440', 1440, 900, false],
  ['1366', 1366, 768, false],
  ['768', 768, 1024, true],
  ['390', 390, 844, true],
];

const b = await browser({ headless: true });
try {
  for (const p of PATHS) {
    const slug = p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'root';
    for (const [label, w, h, mobile] of VIEWPORTS) {
      await b.viewport(w, h, { mobile });
      await b.goto(BASE + p, { settleMs: 3500 });
      await b.waitFor('document.querySelectorAll("tbody tr").length > 0', { timeoutMs: 25_000 })
        .catch(() => console.warn(`  (no tbody rows at ${p} @${label})`));

      const m = JSON.parse(await b.eval(`JSON.stringify({
        panels:  document.querySelectorAll('section').length,
        rows:    document.querySelectorAll('tbody tr').length,
        tickers: new Set([...document.querySelectorAll('a[href^="/ticker/"]')].map(a => a.getAttribute('href'))).size,
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
        pageH:   document.documentElement.scrollHeight,
        navTop:  (() => { const n = document.querySelector('header, nav'); return n ? Math.round(n.getBoundingClientRect().top) : null; })(),
        railW:   (() => { const h1 = document.querySelector('h1'); if (!h1) return null;
                          const r = h1.parentElement?.parentElement?.getBoundingClientRect();
                          return r ? Math.round(r.width) : null; })(),
      })`));

      await b.screenshot(`${OUT}/${slug}-${label}-full.png`);
      // The clip is what a visitor sees before scrolling. captureBeyondViewport:false keeps it to
      // exactly the viewport box rather than the document.
      await b.eval('window.scrollTo(0, 0)');
      await b.screenshot(`${OUT}/${slug}-${label}-viewport.png`);

      const overflow = m.scrollW > m.clientW + 1;
      console.log(`  ${label.padStart(4)}  ${String(w).padStart(4)}x${String(h).padEnd(4)}`
        + ` panels=${String(m.panels).padStart(2)} rows=${String(m.rows).padStart(3)}`
        + ` tickers=${String(m.tickers).padStart(3)} rail=${String(m.railW).padStart(4)}px`
        + ` pageH=${String(m.pageH).padStart(5)} navTop=${String(m.navTop).padStart(4)}`
        + `  h-scroll=${overflow ? `YES ${m.scrollW}>${m.clientW}` : 'none'}`);
    }
  }
} finally {
  await b.close();
}
