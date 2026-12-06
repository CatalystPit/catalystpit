// THE TWO SHARE CARDS, DRAWN BY A REAL BROWSER, AGAINST PRODUCTION.
//
// ⚠️ NOTHING ELSE CAN VERIFY THESE. Both cards are produced by canvas 2D calls against webfonts
// that have to have loaded, inside a React modal, from a payload fetched over the network. A unit
// test can assert the layout arithmetic and the text — verify-insider-daily-share and
// verify-chart-share do, 369 assertions between them — and it cannot tell you whether a single
// pixel was ever painted. A canvas that was never drawn to is transparent, toBlob still succeeds,
// the download still saves a file, and the file is empty. That is the failure this script exists
// for, and it is the one a reader would discover by posting it.
//
// What it proves, for each card:
//   1. the modal opens from the control a reader would press;
//   2. the canvas is the exact platform size;
//   3. it is NOT BLANK — measured by sampling the pixels, not by eye;
//   4. the brand green is actually present, so the frame was drawn and not just the capture;
//   5. the caption carries the figures and the disclosures;
//   6. a PNG is written to disk, which is the artefact a person would post.
//
// ⚠️ IT RUNS AGAINST PRODUCTION, SIGNED OUT. That is the harder case for the insider card: an
// anonymous caller is bound by eodCutoffIso, so the day is partial and the card must say so. A
// signed-in Pro session would hide that.
//
// Run:  node scripts/verify-share-cards-browser.mjs [--base=https://…] [--out=DIR]

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { browser } from './lib/cdp.mjs';

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.slice(k.length + 3) : d;
};
const BASE = arg('base', 'https://www.catalystpit.com').replace(/\/$/, '');
const OUT = arg('out', join(process.cwd(), 'scripts', 'tmp', 'share-cards'));
mkdirSync(OUT, { recursive: true });

let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) { pass++; console.log(`  ok   ${n}`); } else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};

/**
 * Read a canvas back as a PNG and measure it.
 *
 * ⚠️ THE OPAQUE-PIXEL SHARE IS THE REAL TEST. A canvas that was created and never painted reports
 * its width and height correctly and encodes to a valid PNG of nothing. Sampling a grid of pixels
 * and counting the ones with alpha and with the brand's green is what separates "the element
 * exists" from "the card was drawn".
 */
const PROBE = (sel, i) => `(() => {
  const c = document.querySelectorAll(${JSON.stringify(sel)})[${i || 0}];
  if (!c) return null;
  const ctx = c.getContext('2d');
  const step = 7;
  let opaque = 0, total = 0, green = 0, white = 0;
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  for (let y = 0; y < c.height; y += step) {
    for (let x = 0; x < c.width; x += step) {
      const o = (y * c.width + x) * 4;
      total++;
      if (data[o + 3] > 10) opaque++;
      // #1E5C38 — the brand green of the header and footer bands.
      if (Math.abs(data[o] - 30) < 14 && Math.abs(data[o + 1] - 92) < 14 && Math.abs(data[o + 2] - 56) < 14) green++;
      if (data[o] > 240 && data[o + 1] > 240 && data[o + 2] > 240) white++;
    }
  }
  return { w: c.width, h: c.height, opaque, total, green, white, png: c.toDataURL('image/png') };
})()`;

const save = (name, dataUrl) => {
  const b64 = String(dataUrl || '').replace(/^data:image\/png;base64,/, '');
  if (!b64) return null;
  const p = join(OUT, name);
  writeFileSync(p, Buffer.from(b64, 'base64'));
  return p;
};

const s = await browser({ headless: true });
try {
  await s.viewport(1440, 1000);

  // ───────────────────────────────────────────────────────────────────────────
  console.log('\n=== /insiders — the daily insider card ===');
  await s.goto(`${BASE}/insiders?day=latest`, { settleMs: 4500 });

  const day = await s.eval(`(() => {
    const h = [...document.querySelectorAll('h2')].find(e => /INSIDER ACTIVITY/.test(e.textContent||''));
    return h ? h.textContent.trim().slice(0, 160) : null;
  })()`);
  ok('a shared ?day= link opens on the daily panel', !!day, String(day));
  ok('the panel names the filing day, not "today"', /FILED WITH THE SEC ON/.test(day || ''), String(day));

  const disclosure = await s.eval(`(() => {
    const el = document.querySelector('[data-cp-daily]');
    return el ? el.textContent.replace(/\\s+/g, ' ').slice(0, 1400) : null;
  })()`);
  ok('the day\u2019s totals are on the page', /open-market transaction line/.test(disclosure || ''));
  // ⚠️ SIGNED OUT, SO THE FREE CUTOFF APPLIES AND MUST BE DISCLOSED.
  ok('the withheld remainder is stated to an anonymous reader',
    /not included: free access ends at the previous session close/.test(disclosure || ''),
    (disclosure || '').slice(0, 240));
  ok('the price rule is stated', /price reconciles against the licensed session close/.test(disclosure || ''));
  ok('the traded range is separated from the filing day',
    /transactions themselves\s*took place between|transactions themselves took place between/.test(disclosure || ''));

  await s.eval(`(() => {
    const b = [...document.querySelectorAll('button')].find(e => /Share this day/.test(e.textContent||''));
    if (b) { b.click(); return true; } return false;
  })()`);
  await s.waitFor(`!!document.querySelector('[aria-label="Share insider activity"] canvas')`, { timeoutMs: 20000 });
  // The fonts and the first paint.
  await s.waitFor(`(() => { const c = document.querySelector('[aria-label="Share insider activity"] canvas');
    return c && c.width === 1080; })()`, { timeoutMs: 20000 });

  for (const kind of ['Insider Buy & Sell Activity', 'Insider Buys', 'Insider Sells']) {
    await s.eval(`(() => {
      const b = [...document.querySelectorAll('[aria-label="Share insider activity"] button')]
        .find(e => e.textContent.trim() === ${JSON.stringify(kind)});
      if (b) { b.click(); return true; } return false;
    })()`);
    await new Promise((r) => setTimeout(r, 1400));
    const m = await s.eval(PROBE('[aria-label="Share insider activity"] canvas'));
    const slug = kind.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
    ok(`${kind}: the canvas is Instagram portrait`, m && m.w === 1080 && m.h === 1350, m ? `${m.w}x${m.h}` : 'no canvas');
    // ⚠️ NOT BLANK. This is the assertion the unit suites cannot make.
    ok(`${kind}: every sampled pixel was painted`, m && m.opaque === m.total, m ? `${m.opaque}/${m.total}` : '');
    ok(`${kind}: the brand bands are present`, m && m.green > 200, m ? `green=${m.green}` : '');
    ok(`${kind}: the card body is light, so the frame is the brand and not a dark blob`,
      m && m.white > m.green, m ? `white=${m.white} green=${m.green}` : '');
    const p = save(`insider-${slug}.png`, m?.png);
    ok(`${kind}: a PNG was written`, !!p, p || '');
  }

  const cap = await s.eval(`(() => {
    const t = document.querySelector('[aria-label="Share insider activity"] textarea');
    return t ? t.value : null;
  })()`);
  ok('the caption names the filing day with its weekday', /\\w+day, \\d+ \\w+ \\d{4}/.test(cap || '') || /day, \d+ \w+ \d{4}/.test(cap || ''), (cap || '').split('\n')[0]);
  ok('the caption cites SEC Form 4', /SEC Form 4/.test(cap || ''));
  ok('the caption states the price rule', /could be corroborated/.test(cap || ''));
  ok('the caption disclaims advice', /Not investment advice/.test(cap || ''));
  ok('the caption discloses the withheld remainder to an anonymous reader',
    /available on CatalystPit Pro/.test(cap || ''));
  ok('the caption carries a dated link, not "latest"',
    /\/insiders\?day=\d{4}-\d{2}-\d{2}/.test(cap || ''), (cap || '').slice(-200));
  ok('the caption contains no $0', !/\$0\b/.test(cap || ''));
  console.log(`\n  --- caption ---\n${(cap || '').split('\n').map((l) => `  | ${l}`).join('\n')}\n`);

  // ───────────────────────────────────────────────────────────────────────────
  console.log('\n=== /ticker/AAPL — the chart card ===');
  // A link carrying a non-default interval, a comparison, an indicator and the news drawer, so the
  // configuration strip has something to be wrong about.
  await s.goto(`${BASE}/ticker/AAPL?cmp=MSFT&ind=ema&news=1`, { settleMs: 7000 });
  const seeded = await s.eval(`(() => {
    const txt = document.body.innerText;
    return { msft: /MSFT/.test(txt), news: /News/.test(txt) };
  })()`);
  ok('the shared comparison is on the page', !!seeded?.msft);

  const opened = await s.eval(`(() => {
    const b = [...document.querySelectorAll('button')].find(e => /Share/.test(e.textContent||'') && e.title === 'Share this chart');
    if (b) { b.click(); return 'toolbar'; }
    const m = [...document.querySelectorAll('button,[role=menuitem]')].find(e => /Share chart/.test(e.textContent||''));
    if (m) { m.click(); return 'menu'; }
    return null;
  })()`);
  ok('a Share control exists on the chart', !!opened, String(opened));
  if (opened) {
    await s.waitFor(`!!document.querySelector('[aria-label="Share this chart"] canvas')`, { timeoutMs: 20000 });
    for (const [label, w, h] of [['landscape', 1200, 675], ['portrait', 1080, 1350]]) {
      await s.eval(`(() => {
        const b = [...document.querySelectorAll('[aria-label="Share this chart"] button')]
          .find(e => /${w}/.test(e.textContent||''));
        if (b) { b.click(); return true; } return false;
      })()`);
      await new Promise((r) => setTimeout(r, 1600));
      const m = await s.eval(PROBE('[aria-label="Share this chart"] canvas'));
      ok(`${label}: the canvas is ${w}x${h}`, m && m.w === w && m.h === h, m ? `${m.w}x${m.h}` : 'no canvas');
      ok(`${label}: every sampled pixel was painted`, m && m.opaque === m.total, m ? `${m.opaque}/${m.total}` : '');
      ok(`${label}: the brand bands are present`, m && m.green > 150, m ? `green=${m.green}` : '');
      const p = save(`chart-aapl-${label}.png`, m?.png);
      ok(`${label}: a PNG was written`, !!p, p || '');
    }
    const ccap = await s.eval(`(() => {
      const t = document.querySelector('[aria-label="Share this chart"] textarea');
      return t ? t.value : null;
    })()`);
    ok('the chart caption names the ticker', /AAPL/.test(ccap || ''));
    ok('the chart caption names the company', /Apple/i.test(ccap || ''), (ccap || '').split('\n')[0]);
    // ⚠️ THE LIVE STATE, NOT A DEFAULT. The compare symbol and the indicator came from the URL and
    // must appear in what the card says about itself.
    ok('the chart caption reflects the shared comparison', /Compared with .*MSFT/.test(ccap || ''));
    ok('the chart caption reflects the enabled indicator', /EMA/i.test(ccap || ''), (ccap || ''));
    ok('the chart caption carries the price basis',
      /Real-time price|delayed|Last close/.test(ccap || ''), (ccap || '').split('\n')[1] || '');
    ok('the chart caption disclaims advice', /Not investment advice/.test(ccap || ''));
    ok('the chart caption carries a link back to the same configuration',
      /\/ticker\/AAPL\?/.test(ccap || ''), (ccap || '').slice(-200));
    console.log(`\n  --- caption ---\n${(ccap || '').split('\n').map((l) => `  | ${l}`).join('\n')}\n`);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // ⚠️ THE ARROWS MUST SAY WHAT THEY ARE, AND ONLY PIXELS CAN PROVE IT.
  //
  // A shared image has no hover, so an insider marker on it is unexplained decoration. The unit
  // suite proves the label TEXT and the placement arithmetic; it cannot prove anything was
  // painted. So this measures the exported canvas for the two things that must be there:
  //
  //   a CHIP — a horizontal run of 60+ pixels of exactly the insider buy green or sell red. A
  //            marker arrow is about 10px wide and a candle body a few, so a run that long inside
  //            the chart area is a filled label and nothing else.
  //   a KEY  — the same two colours appearing as short runs (the legend's dots).
  //
  // ⚠️ AND IT IS RUN ON A TICKER WITH BOTH SIDES, which the brief asks for explicitly. TEAM carries
  // 86 open-market purchases and 958 sales over the last 400 days.
  console.log('\n=== /ticker/TEAM — insider marker labels on the exported image ===');
  await s.goto(`${BASE}/ticker/TEAM`, { settleMs: 8000 });
  const openedT = await s.eval(`(() => {
    const b = [...document.querySelectorAll('button')].find(e => e.title === 'Share this chart');
    if (b) { b.click(); return 'toolbar'; }
    const m = [...document.querySelectorAll('button,[role=menuitem]')].find(e => /Share chart/.test(e.textContent||''));
    if (m) { m.click(); return 'menu'; }
    return null;
  })()`);
  ok('the chart share opens on a ticker with buys and sells', !!openedT, String(openedT));
  if (openedT) {
    await s.waitFor(`!!document.querySelector('[aria-label="Share this chart"] canvas')`, { timeoutMs: 20000 });
    await new Promise((r) => setTimeout(r, 2200));
    // Runs of each exact colour, measured between the header and the footer bands so the brand
    // green of those bands cannot be mistaken for a chip.
    const RUNS = `(() => {
      const c = document.querySelector('[aria-label="Share this chart"] canvas');
      if (!c) return null;
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const want = { buy: [30,92,56], sell: [168,48,48] };
      const out = { buy: { max: 0, runs: 0 }, sell: { max: 0, runs: 0 }, w: c.width, h: c.height };
      const top = Math.round(c.height * 0.14), bot = Math.round(c.height * 0.88);
      for (const k of ['buy','sell']) {
        const [R,G,Bb] = want[k];
        for (let y = top; y < bot; y++) {
          let run = 0;
          for (let x = 0; x < c.width; x++) {
            const o = (y * c.width + x) * 4;
            if (d[o] === R && d[o+1] === G && d[o+2] === Bb) { run++; }
            else {
              if (run >= 8) out[k].runs++;
              if (run > out[k].max) out[k].max = run;
              run = 0;
            }
          }
          if (run >= 8) out[k].runs++;
          if (run > out[k].max) out[k].max = run;
        }
      }
      return out;
    })()`;
    for (const [label, w, h] of [['landscape', 1200, 675], ['portrait', 1080, 1350]]) {
      await s.eval(`(() => {
        const b = [...document.querySelectorAll('[aria-label="Share this chart"] button')]
          .find(e => /${w}/.test(e.textContent||''));
        if (b) { b.click(); return true; } return false;
      })()`);
      await new Promise((r) => setTimeout(r, 2000));
      const m = await s.eval(PROBE('[aria-label="Share this chart"] canvas'));
      ok(`TEAM ${label}: the canvas is ${w}x${h}`, m && m.w === w && m.h === h, m ? `${m.w}x${m.h}` : 'none');
      const runs = await s.eval(RUNS);
      // ⚠️ A FILLED LABEL, NOT AN ARROW. 60 pixels is six times the width of a marker glyph.
      ok(`TEAM ${label}: a filled insider label is painted on the image`,
        runs && Math.max(runs.buy.max, runs.sell.max) >= 60,
        runs ? `buy max run ${runs.buy.max}px, sell max run ${runs.sell.max}px` : 'no canvas');
      ok(`TEAM ${label}: both the buy and the sell colour appear`,
        runs && runs.buy.runs > 0 && runs.sell.runs > 0,
        runs ? `buy runs ${runs.buy.runs}, sell runs ${runs.sell.runs}` : '');
      save(`chart-team-${label}.png`, m?.png);
    }
    const tcap = await s.eval(`(() => {
      const t = document.querySelector('[aria-label="Share this chart"] textarea');
      return t ? t.value : null;
    })()`);
    ok('the TEAM caption names the ticker and the company', /TEAM/.test(tcap || '') && /Atlassian/i.test(tcap || ''));
    ok('the TEAM caption still reports the evidence markers',
      /Evidence markers/.test(tcap || ''), (tcap || '').split('\n')[2] || '');
  }

  // ⚠️ CONSOLE ERRORS AND FAILED REQUESTS ARE PART OF THE VERDICT — a card that draws while the
  // page logs a hydration mismatch is not a working page.
  const noise = s.console.filter((l) => !/clerk|adsbygoogle|googletag|Download the React|third-party cookie/i.test(l));
  ok('no console errors beyond the known third-party noise', noise.length === 0, noise.slice(0, 3).join(' | '));
  const bad = s.failures.filter((f) => !/adsbygoogle|googlesyndication|doubleclick|clerk|fonts\.gstatic/i.test(f));
  ok('no failed first-party requests', bad.length === 0, bad.slice(0, 3).join(' | '));
} finally {
  console.log(`\n${pass} passed, ${fail} failed   (images in ${OUT})`);
  await s.close();
}
process.exitCode = fail === 0 ? 0 : 1;
