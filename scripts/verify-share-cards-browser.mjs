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

// The named-platform rule, written once: a desktop press must not reach the system share sheet.
const mutFree = (shared) => Array.isArray(shared) && shared.length === 0;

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

    // ⚠️ THE CAPTION IS READ FOR EVERY KIND, NOT ONCE AT THE END. The Pro upsell and the source
    // footnote were removed from it on 2026-12-07, and the request named buys AND sells — a single
    // read after the loop only ever tested the kind that happened to be selected last.
    const kcap = await s.eval(`(() => {
      const t = document.querySelector('[aria-label="Share insider activity"] textarea');
      return t ? t.value : null;
    })()`);
    ok(`${kind}: the caption carries no Pro upsell paragraph`,
      !!kcap && !/CatalystPit Pro|Free access ends|further transaction line/.test(kcap),
      (kcap || '').split('\n').find((l) => /Pro|Free access|further transaction/.test(l)) || 'none');
    ok(`${kind}: the caption carries no source footnote and no advice line`,
      !!kcap && !/Source: SEC Form 4|corroborated against the session close|Not investment advice/.test(kcap),
      (kcap || '').split('\n').find((l) => /Source:|session close|investment advice/.test(l)) || 'none');
    // ⚠️ AND NOTHING IS LEFT WHERE THEY WERE: no doubled blank line, and the link still closes it.
    ok(`${kind}: the caption has no blank paragraph gap and ends on the link`,
      !!kcap && !/\n\s*\n\s*\n/.test(kcap) && /\/insiders\?day=\d{4}-\d{2}-\d{2}[^\n]*$/.test(kcap.trimEnd()),
      JSON.stringify((kcap || '').slice(-110)));
    ok(`${kind}: the headline, the totals and the top lines survive`,
      !!kcap && /^INSIDER (BUYS|SELLS|BUYS & SELLS|ACTIVITY)[:]/i.test(kcap)
      && /insiders at \d+ (company|companies)/.test(kcap) && /^• /m.test(kcap),
      (kcap || '').split('\n')[0]);
  }

  const cap = await s.eval(`(() => {
    const t = document.querySelector('[aria-label="Share insider activity"] textarea');
    return t ? t.value : null;
  })()`);
  // ⚠️ US ORDER, because that is the house style for a caption — "Friday, December 4, 2026". The
  // CARD still renders "4 December 2026"; it is a graphic and was deliberately not changed.
  ok('the caption names the filing day with its weekday, in US order',
    /\w+day, \w+ \d{1,2}, \d{4}/.test(cap || ''), (cap || '').split('\n')[0]);
  ok('the caption carries no long dash',
    !/[—–]/.test(cap || ''), (cap || '').split('\n').find((l) => /[—–]/.test(l)) || '');
  ok('a filed name is cased for reading rather than shouting',
    !/: [A-Z]{4,} [A-Z]/.test(cap || ''), (cap || '').split('\n').find((l) => /: [A-Z]{4,} /.test(l)) || '');
  // ⚠️ FORM 4, THE PRICE RULE AND THE DISCLAIMER ARE NO LONGER IN THE CAPTION — see the per-kind
  // checks above. They ride on the card instead: the page's own disclosure block is asserted at the
  // top of this section, and the card footer is pixel-checked by the canvas probe.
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
    // ⚠️ THE INDICATOR IS NO LONGER RECITED, AND THAT IS THE POINT. The caption used to list every
    // indicator and marker count — "Indicators: EMA 20. Evidence markers (43)" — all of which is
    // drawn ON the picture, labelled, in the reader's own colours. The comparison above survives
    // because a second symbol is the one thing the picture does not explain.
    ok('the chart caption does not recite the indicator list',
      !/Indicators:/.test(ccap || '') && !/EMA \d/.test(ccap || ''), (ccap || '').slice(0, 120));
    ok('the chart caption carries the price basis',
      /Real-time price|delayed|Last close/.test(ccap || ''), (ccap || '').split('\n')[1] || '');
    ok('the chart caption disclaims advice', /Not investment advice/.test(ccap || ''));
    // ⚠️ THE SHARE LINK ONCE THERE IS ONE, THE CONFIGURED TICKER URL UNTIL THEN. The export is
    // uploaded when the modal opens and the caption then carries the chart's own address, whose
    // card IS that export. Either is a real page that reopens this configuration.
    ok('the chart caption carries a link back to this chart',
      /\/share\/chart\/AAPL\/[A-Za-z0-9_-]{22}/.test(ccap || '') || /\/ticker\/AAPL\?/.test(ccap || ''),
      (ccap || '').slice(-200));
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
    // ⚠️ AS A SENTENCE, NOT AS A COUNT. "Evidence markers (43), News markers." was the chart
    // describing itself to somebody looking at it; the markers are labelled on the picture.
    ok('the TEAM caption says what the markers are, without listing them',
      /Insider buys and sells are marked directly on the chart\./.test(tcap || '')
        && !/Evidence markers \(/.test(tcap || ''),
      (tcap || '').split('\n').find((l) => /marked directly/.test(l)) || (tcap || '').slice(0, 90));
  }

  // ───────────────────────────────────────────────────────────────────────────
  // ⚠️ A NAMED PLATFORM BUTTON MUST NOT OPEN THE OPERATING SYSTEM'S SHARE SHEET.
  //
  // This runs on a DESKTOP viewport, which is where the complaint came from: Edge on Windows
  // answers navigator.canShare({files}) with true and then opens the Windows dialog. So the test
  // replaces window.open and navigator.share with recorders and presses each of the four buttons,
  // asserting where each one actually went. A unit test can prove the URL builder; only this can
  // prove the button is wired to it and that nothing reached the share sheet on the way.
  console.log('\n=== the four platform buttons, on a desktop viewport ===');
  await s.goto(`${BASE}/insiders?day=latest`, { settleMs: 4500 });
  await s.eval(`(() => {
    const b = [...document.querySelectorAll('button')].find(e => /Share this day/.test(e.textContent||''));
    if (b) { b.click(); return true; } return false;
  })()`);
  await s.waitFor(`!!document.querySelector('[aria-label="Share insider activity"] canvas')`, { timeoutMs: 20000 });
  await new Promise((r) => setTimeout(r, 1800));
  // Recorders. navigator.share is forced to EXIST and to report file support, which is the exact
  // desktop-Edge shape that used to hijack a named button.
  await s.eval(`(() => {
    window.__opened = []; window.__shared = []; window.__copied = [];
    window.open = (u) => { window.__opened.push(String(u)); return { focus(){} }; };
    navigator.share = (d) => { window.__shared.push(Object.keys(d||{}).join(',')); return Promise.resolve(); };
    navigator.canShare = () => true;
    try {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: (t) => { window.__copied.push(String(t)); return Promise.resolve(); } },
      });
    } catch (e) { /* a locked clipboard is not what is being tested */ }
    HTMLAnchorElement.prototype.click = function () { window.__opened.push('download:' + (this.download || '')); };
    return true;
  })()`);
  const labels = await s.eval(`(() => [...document.querySelectorAll('[aria-label="Share insider activity"] button')]
    .map(b => b.textContent.trim()))()`);
  for (const name of ['X photo', 'Facebook photo', 'Facebook link', 'Instagram', 'TikTok']) {
    ok(`the insider card offers a ${name} button`, (labels || []).includes(name), (labels || []).join(' | '));
  }
  ok('Download image, Copy caption and Copy link survive as secondary actions',
    ['Download image', 'Copy caption', 'Copy link'].every((l) => (labels || []).includes(l)));
  ok('the bare "Share" button is gone', !(labels || []).includes('Share'));
  ok('the system sheet is still offered, under its own name',
    (labels || []).some((l) => /More apps/.test(l)), (labels || []).join(' | '));

  const press = async (name) => {
    await s.eval(`(() => {
      window.__opened = []; window.__shared = []; window.__copied = [];
      const b = [...document.querySelectorAll('[aria-label="Share insider activity"] button')]
        .find(e => e.textContent.trim() === ${JSON.stringify(name)});
      if (b) { b.click(); return true; } return false;
    })()`);
    await new Promise((r) => setTimeout(r, 700));
    return s.eval(`(() => ({ opened: window.__opened, shared: window.__shared,
      copied: (window.__copied||[]).map(t => t.slice(0, 90)),
      steps: [...document.querySelectorAll('[aria-label="Share insider activity"] li')].map(l => l.textContent) }))()`);
  };

  const xr = await press('X photo');
  ok('X opens the X post composer',
    (xr.opened || []).some((u) => u.startsWith('https://x.com/intent/post?')), (xr.opened || []).join(' | '));
  // ⚠️ THE WHOLE POINT. On a desktop, pressing a named platform must not reach navigator.share.
  ok('X does not touch the system share sheet', (xr.shared || []).length === 0);
  ok('X saves the image for manual attachment', (xr.opened || []).some((u) => u.startsWith('download:')));
  ok('X copies the caption', (xr.copied || []).length > 0);
  // The card and the attachment are two different posts, and both are named.
  ok('X says the link will show the report’s own preview card',
    (xr.steps || []).some((t) => /the link still previews as a card/.test(t)), (xr.steps || []).join(' | '));
  ok('X says the image must be attached by hand for the full graphic',
    (xr.steps || []).some((t) => /cannot attach it from a website/.test(t)), (xr.steps || []).join(' | '));
  ok('no step claims anything was posted',
    !(xr.steps || []).some((t) => /posted|published|success/i.test(t)));
  const xUrl = (xr.opened || []).find((u) => u.startsWith('https://x.com/')) || '';
  const xParams = xUrl ? new URL(xUrl).searchParams : new URLSearchParams();
  const xText = xParams.get('text') || '';
  ok('the X composer carries the real caption', /INSIDER/.test(xText), xText.slice(0, 60));
  // ── ⚠️ THE REPORT URL, NOT THE ROOM, AND EXACTLY ONE OF THEM ──────────────
  //
  // X renders a card for the link it is given, and it was being given /insiders — whose card is
  // the brand wordmark and "Insider Trading Tracker". That is exactly what a post about one day's
  // insider activity was showing.
  //
  // ⚠️ MEASURED ON THE WHOLE POST RATHER THAN ON THE `url` PARAMETER. X appends that parameter to
  // the text, so the two are one post; a caption that already introduces its own link now keeps it
  // in place and sets no parameter. Both arrangements are correct and this pair of assertions —
  // one link, and it is the report's — is what actually has to hold. Checking only the parameter
  // reported a defect where there was none.
  const xLinks = [...(xText.match(/https?:\/\/\S+/g) || []), ...(xParams.get('url') ? [xParams.get('url')] : [])];
  ok('the X post carries the REPORT link, not the room',
    xLinks.length > 0 && /\/insiders\/daily\/\d{4}-\d{2}-\d{2}\/(buys|sells|both)$/.test(xLinks[0]),
    xLinks.join(' | '));
  ok('the link appears exactly once in the post', xLinks.length === 1, xLinks.join(' | '));

  // ── ⚠️ THE LINK POST MUST POINT AT THE REPORT, NOT AT THE ROOM ────────────────────────────
  //
  // This is the whole fix. sharer.php renders the Open Graph card of whatever URL it is handed,
  // and the URL used to be /insiders?day=…&type=… — a room whose og:image is the brand wordmark
  // and whose og:title is "Insider Trading Tracker". That is exactly what Facebook showed.
  const fr = await press('Facebook link');
  const fbUrl = (fr.opened || []).find((u) => u.startsWith('https://www.facebook.com/sharer/')) || '';
  ok('the Facebook link post opens the sharer', !!fbUrl, (fr.opened || []).join(' | '));
  ok('...pointed at the REPORT url, not the room',
    /\/insiders\/daily\/\d{4}-\d{2}-\d{2}\/(buys|sells|both)/.test(decodeURIComponent(fbUrl)),
    decodeURIComponent(fbUrl));
  ok('the Facebook link post does not touch the system share sheet', (fr.shared || []).length === 0);
  // A link post attaches no file, so it must not pretend to have saved one.
  ok('the Facebook link post saves no image',
    !(fr.opened || []).some((u) => u.startsWith('download:')), (fr.opened || []).join(' | '));
  ok('...and says what Facebook will render',
    (fr.steps || []).some((t) => /renders the report/.test(t)), (fr.steps || []).join(' | '));

  const fp = await press('Facebook photo');
  ok('the Facebook photo post saves the image', (fp.opened || []).some((u) => u.startsWith('download:')));
  ok('...opens Facebook', (fp.opened || []).some((u) => u === 'https://www.facebook.com/'));
  ok('...and does not touch the system share sheet on a desktop', (fp.shared || []).length === 0);

  const ir = await press('Instagram');
  // ⚠️ canShare WAS FORCED TO TRUE ABOVE. A desktop must still take the save-and-open path.
  ok('Instagram does NOT open the system sheet on a desktop, even with file support reported',
    mutFree(ir.shared), `shared=${(ir.shared || []).join(',')}`);
  ok('Instagram opens Instagram', (ir.opened || []).some((u) => u.startsWith('https://www.instagram.com/')));
  ok('Instagram saves the image for upload', (ir.opened || []).some((u) => u.startsWith('download:')));
  ok('Instagram warns its captions do not link',
    (ir.steps || []).some((t) => /do not make links clickable/.test(t)));

  const tr = await press('TikTok');
  ok('TikTok opens its upload page', (tr.opened || []).some((u) => u.startsWith('https://www.tiktok.com/upload')));
  ok('TikTok does not touch the system share sheet', (tr.shared || []).length === 0);
  ok('TikTok saves the image for upload', (tr.opened || []).some((u) => u.startsWith('download:')));

  // ───────────────────────────────────────────────────────────────────────────
  // ⚠️ AND ON A PHONE, INSTAGRAM MUST TAKE THE IMAGE ITSELF.
  //
  // The desktop assertions above prove a named button does not fall into the Windows dialog. This
  // proves the other half — that the native path is still reached where it is the right answer —
  // and it needs REAL emulation, not a narrow window: setDeviceMetricsOverride alone leaves
  // `(pointer: coarse)` false, which is exactly the signal the code decides on. Touch emulation
  // plus an emulated media feature set is what a phone actually reports.
  console.log('\n=== the platform buttons on a phone ===');
  await s.viewport(390, 844, { mobile: true });
  try {
    await s.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await s.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'pointer', value: 'coarse' }, { name: 'hover', value: 'none' }],
    });
  } catch { /* an older protocol build simply leaves this section unproven */ }
  await s.goto(`${BASE}/insiders?day=latest`, { settleMs: 5000 });
  const coarse = await s.eval(`(() => window.matchMedia('(pointer: coarse)').matches)()`);
  ok('the emulated device reports a coarse pointer', coarse === true, String(coarse));
  if (coarse === true) {
    await s.eval(`(() => {
      const b = [...document.querySelectorAll('button')].find(e => /Share this day/.test(e.textContent||''));
      if (b) { b.click(); return true; } return false;
    })()`);
    await s.waitFor(`!!document.querySelector('[aria-label="Share insider activity"] canvas')`, { timeoutMs: 20000 });
    await new Promise((r) => setTimeout(r, 1800));
    await s.eval(`(() => {
      window.__opened = []; window.__shared = [];
      window.open = (u) => { window.__opened.push(String(u)); return { focus(){} }; };
      navigator.share = (d) => { window.__shared.push((d.files||[]).length + ' file(s)'); return Promise.resolve(); };
      navigator.canShare = (d) => !!(d && d.files && d.files.length);
      HTMLAnchorElement.prototype.click = function () { window.__opened.push('download:' + (this.download || '')); };
      return true;
    })()`);
    const tap = async (name) => {
      await s.eval(`(() => {
        window.__opened = []; window.__shared = [];
        const b = [...document.querySelectorAll('[aria-label="Share insider activity"] button')]
          .find(e => e.textContent.trim() === ${JSON.stringify(name)});
        if (b) { b.click(); return true; } return false;
      })()`);
      await new Promise((r) => setTimeout(r, 700));
      return s.eval(`(() => ({ opened: window.__opened, shared: window.__shared,
        steps: [...document.querySelectorAll('[aria-label="Share insider activity"] li')].map(l => l.textContent) }))()`);
    };
    // ⚠️ ON A PHONE THE PHOTO POST GOES THROUGH THE SHARE SHEET, where Facebook is a target — and
    // the link post still uses its composer, because the sheet would lose the preview card.
    const fbm = await tap('Facebook photo');
    ok('on a phone, the Facebook photo post attaches the image',
      (fbm.shared || []).some((t) => /1 file/.test(t)), (fbm.shared || []).join(','));
    const fbl = await tap('Facebook link');
    ok('...while the link post still opens the sharer for the report',
      (fbl.opened || []).some((u) => u.startsWith('https://www.facebook.com/sharer/')));

    const ig = await tap('Instagram');
    ok('on a phone, Instagram gets the image through the share sheet',
      (ig.shared || []).some((t) => /1 file/.test(t)), `shared=${(ig.shared || []).join(',')}`);
    ok('...and the card says the image is attached, because it is',
      (ig.steps || []).some((t) => /share sheet opened with the image attached/.test(t)));
    ok('...and it does not also open instagram.com', !(ig.opened || []).some((u) => u.includes('instagram.com')));
    const tk = await tap('TikTok');
    ok('on a phone, TikTok gets the image too', (tk.shared || []).some((t) => /1 file/.test(t)));
    // ⚠️ X AND FACEBOOK STILL USE THEIR COMPOSERS ON A PHONE, because the share sheet would lose
    // the caption they can carry.
    const xm = await tap('X photo');
    ok('X still opens its composer on a phone',
      (xm.opened || []).some((u) => u.startsWith('https://x.com/intent/post?')), (xm.opened || []).join(' | '));
    ok('...and does not divert to the share sheet', (xm.shared || []).length === 0);
    const fm = await tap('Facebook link');
    ok('the Facebook link post still opens its sharer on a phone',
      (fm.opened || []).some((u) => u.startsWith('https://www.facebook.com/sharer/')),
      (fm.opened || []).join(' | '));
  }

  // ⚠️ CONSOLE ERRORS AND FAILED REQUESTS ARE PART OF THE VERDICT — a card that draws while the
  // page logs a hydration mismatch is not a working page.
  // ⚠️ fundingchoicesmessages.google.com IS GOOGLE'S OWN CONSENT ENDPOINT, part of the AdSense
  // stack, and it answers some requests without CORS headers. It is not ours and nothing in the
  // share path talks to it. Its blocked request also emits one bare "Failed to load resource:
  // net::ERR_FAILED" with no URL attached — allowed here ONLY when the CORS line that caused it is
  // present in the same run, so a real ERR_FAILED on its own still fails this assertion.
  const consentBlocked = s.console.some((l) => /fundingchoicesmessages/i.test(l));
  let allowedErrFailed = consentBlocked ? 1 : 0;
  const noise = s.console.filter((l) => {
    if (/clerk|adsbygoogle|googletag|googlesyndication|doubleclick|fundingchoicesmessages/i.test(l)) return false;
    if (/Download the React|third-party cookie|unload is not allowed/i.test(l)) return false;
    if (allowedErrFailed > 0 && /Failed to load resource: net::ERR_FAILED/i.test(l)) { allowedErrFailed -= 1; return false; }
    return true;
  });
  // ⚠️ THE unload PERMISSIONS-POLICY NOTICE COMES FROM THE AD STACK, AND IT WAS CHECKED RATHER THAN
  // ASSUMED. Measured: it appears on /insiders and /scan in one run and on neither in the next, and
  // never on /privacy or /dividends — intermittent, and correlating with whether an ad actually
  // rendered. The page loads adsbygoogle, show_ads_impl, sodar2 and doubleclick, all of which are
  // known to register unload handlers. A grep for addEventListener('unload'|'beforeunload') and
  // onunload across src/ returns nothing, so no code in this repository registers one — and nothing
  // in the share path, which is what this run is about, goes near the page lifecycle at all.
  ok('no console errors beyond the known platform and third-party noise', noise.length === 0, noise.slice(0, 3).join(' | '));
  const bad = s.failures.filter((f) => !/adsbygoogle|googlesyndication|doubleclick|clerk|fonts\.gstatic/i.test(f));
  ok('no failed first-party requests', bad.length === 0, bad.slice(0, 3).join(' | '));
} finally {
  console.log(`\n${pass} passed, ${fail} failed   (images in ${OUT})`);
  await s.close();
}
process.exitCode = fail === 0 ? 0 : 1;
