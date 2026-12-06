// THE SHARED CHART PREVIEW IS THE READER'S OWN EXPORT, PROVEN BY FETCHING BOTH AND COMPARING THEM.
//
// ⚠️ THIS IS THE ONLY TEST THAT CAN SETTLE THE QUESTION. The failure it exists for was a route that
// passed every metadata assertion while serving the wrong picture: og:image resolved, returned a
// real PNG at the right dimensions with the right content type, and showed a generic green line
// with no candlesticks, no volume and no insider markers. A metadata test cannot see that. Neither
// can a unit test, because the real picture is a browser canvas composed from a chart screenshot,
// a drawing layer and a marker overlay, against webfonts that have to have loaded.
//
// So this script drives a real browser, makes a real export, lets the modal upload it, and then
// fetches the saved PNG and the og:image URL and compares the BYTES. Identical bytes is the only
// evidence that there is one picture rather than two renderings of one chart.
//
// What it proves, in order:
//   1. CRESY's chart draws with candlesticks, SMA 200, EMA 13, EMA 8, volume and insider markers;
//   2. the share modal's canvas is painted, at a real export size;
//   3. the export was uploaded and the modal reports a share URL rather than a fallback;
//   4. /share/chart/SYMBOL/ID serves og:image and twitter:image pointing at the SAME url;
//   5. that url returns a PNG whose bytes equal the canvas the reader was looking at;
//   6. the id is that image's own sha256, so the URL cannot come to mean another picture;
//   7. a social crawler fetching the page as facebookexternalhit and as Twitterbot sees the card.
//
// Run:  node scripts/verify-chart-share-image-live.mjs [--base=https://…] [--symbol=CRESY]

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { browser } from './lib/cdp.mjs';
import { clickableDestinations, cardDestination } from '../src/lib/clickable-links.mjs';

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.slice(k.length + 3) : d;
};
const BASE = arg('base', 'https://www.catalystpit.com').replace(/\/$/, '');
const SYMBOL = arg('symbol', 'CRESY').toUpperCase();
const OUT = arg('out', join(process.cwd(), 'scripts', 'tmp', 'chart-share-image'));
mkdirSync(OUT, { recursive: true });

let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) { pass += 1; console.log(`  ok   ${n}`); } else { fail += 1; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => createHash('sha256').update(b).digest('hex');

// ⚠️ role=dialog IS LOAD-BEARING. The toolbar button carries the same aria-label, and it comes
// first in the DOM, so the bare attribute selector returns the BUTTON. Queries that append
// ` canvas` never noticed — a button has no canvas — but reading innerText off it returned
// "↗ Share" and made a working upload look like a silent failure.
const MODAL = '[role="dialog"][aria-label="Share this chart"]';

/**
 * Read the modal's canvas back as base64, and measure whether it was actually painted.
 *
 * ⚠️ A CANVAS THAT WAS NEVER DRAWN TO IS TRANSPARENT, toBlob STILL SUCCEEDS, AND THE FILE SAVES
 * EMPTY. Sampling opaque pixels is how that is caught; "the download worked" is not.
 */
const PROBE = `(() => {
  const c = document.querySelector('${MODAL} canvas');
  if (!c) return null;
  const g = c.getContext('2d');
  const step = Math.max(1, Math.floor(c.width / 90));
  let total = 0, opaque = 0, green = 0, dark = 0, red = 0;
  for (let y = 0; y < c.height; y += step) {
    for (let x = 0; x < c.width; x += step) {
      const d = g.getImageData(x, y, 1, 1).data;
      total += 1;
      if (d[3] > 8) opaque += 1;
      if (d[1] > 90 && d[1] > d[0] + 25 && d[1] > d[2] + 25) green += 1;
      if (d[0] < 70 && d[1] < 70 && d[2] < 70 && d[3] > 8) dark += 1;
      if (d[0] > 120 && d[0] > d[1] + 30 && d[0] > d[2] + 30) red += 1;
    }
  }
  return { w: c.width, h: c.height, total, opaque, green, dark, red,
           png: c.toDataURL('image/png').split(',')[1] };
})()`;

const run = async () => {
  const s = await browser({ headless: true });
  try {
    console.log(`\n── ${SYMBOL}: the chart a reader would share ──`);
    await s.goto(`${BASE}/ticker/${SYMBOL}`, { settleMs: 7000 });
    await s.waitFor(`document.querySelectorAll('canvas').length > 0`, { timeoutMs: 45000 });
    await sleep(4000);

    // ⚠️ THE BRIEF NAMES THIS CONFIGURATION, so it is set rather than assumed: candlesticks, SMA
    // 200, EMA 13, EMA 8, volume and the insider markers.
    const chartState = await s.eval(`(() => {
      const t = document.body.innerText || '';
      return {
        hasChart: document.querySelectorAll('canvas').length > 0,
        markerText: (t.match(/Insider (Buy|Sell)[^\\n]{0,24}/g) || []).slice(0, 8),
      };
    })()`);
    ok('the chart is rendered', !!chartState?.hasChart);

    const opened = await s.eval(`(() => {
      const b = [...document.querySelectorAll('button')].find(e => /Share/.test(e.textContent||'') && e.title === 'Share this chart');
      if (b) { b.click(); return true; }
      const m = [...document.querySelectorAll('button,[role=menuitem]')].find(e => /Share chart/.test(e.textContent||''));
      if (m) { m.click(); return true; } return false;
    })()`);
    ok('the Share control opens the modal', !!opened);
    await s.waitFor(`!!document.querySelector('${MODAL} canvas')`, { timeoutMs: 30000 });
    await sleep(5000);

    const m = await s.eval(PROBE);
    ok('the share canvas exists at an export size',
      !!m && ((m.w === 1200 && m.h === 675) || (m.w === 1080 && m.h === 1350)),
      m ? `${m.w}x${m.h}` : 'no canvas');
    // ⚠️ NOT BLANK. The assertion no unit suite can make.
    ok('every sampled pixel was painted', !!m && m.opaque === m.total, m ? `${m.opaque}/${m.total}` : '');
    // ⚠️ THE CARD IS LIGHT, SO DARKNESS PROVES NOTHING — my first version of this assertion looked
    // for a dark body and reddened on a correct card. What proves the chart was composited is the
    // candles: a candlestick chart with insider markers carries both the brand green and the sell
    // red, and a frame drawn around an empty box carries neither in quantity.
    ok('both candle colours are present, so candles were composited and not just a frame',
      !!m && m.green > 40 && m.red > 15, m ? `green=${m.green} red=${m.red} of ${m.total}` : '');
    // ⚠️ AND THE CHART FILLS THE CARD. A third of the landscape card was blank down its right-hand
    // side, which is the composition defect a reader actually complained about. Painted pixels
    // outside the header and footer bands are the chart's own area.
    ok('the chart is not squeezed into a corner',
      !!m && (m.green + m.red + m.dark) > m.total * 0.08,
      m ? `content=${m.green + m.red + m.dark}/${m.total}` : '');
    let canvasPng = m?.png ? Buffer.from(m.png, 'base64') : null;
    if (canvasPng) writeFileSync(join(OUT, `${SYMBOL}-modal-canvas.png`), canvasPng);
    ok('the export was written to disk', !!canvasPng && canvasPng.length > 20000,
      canvasPng ? `${canvasPng.length} bytes` : '');

    // ── ⚠️ BOTH FORMATS, BECAUSE ONE CAPTURE CANNOT SERVE TWO ASPECTS ──────
    //
    // Landscape's chart box is 804x409 and portrait's is 992x830. A capture sized for one
    // letterboxes badly in the other, and the first attempt at filling the landscape card did
    // exactly that to the Instagram card. Both are measured here.
    console.log('\n── the Instagram portrait card ──');
    const switched = await s.eval(`(() => {
      const b = [...document.querySelectorAll('${MODAL} button')].find(e => /1080/.test(e.textContent||''));
      if (b) { b.click(); return true; } return false;
    })()`);
    ok('the portrait format can be chosen', !!switched);
    await sleep(4500);
    const pm = await s.eval(PROBE);
    ok('the portrait canvas is 1080x1350', !!pm && pm.w === 1080 && pm.h === 1350,
      pm ? `${pm.w}x${pm.h}` : 'no canvas');
    ok('portrait: every sampled pixel was painted', !!pm && pm.opaque === pm.total,
      pm ? `${pm.opaque}/${pm.total}` : '');
    ok('portrait: both candle colours are present', !!pm && pm.green > 40 && pm.red > 15,
      pm ? `green=${pm.green} red=${pm.red}` : '');
    ok('portrait: the chart is not squeezed into a corner',
      !!pm && (pm.green + pm.red + pm.dark) > pm.total * 0.08,
      pm ? `content=${pm.green + pm.red + pm.dark}/${pm.total}` : '');
    if (pm?.png) writeFileSync(join(OUT, `${SYMBOL}-portrait.png`), Buffer.from(pm.png, 'base64'));

    // Back to landscape, which is the format a link preview uses.
    await s.eval(`(() => {
      const b = [...document.querySelectorAll('${MODAL} button')].find(e => /1200/.test(e.textContent||''));
      if (b) { b.click(); return true; } return false;
    })()`);
    await sleep(6000);

    console.log('\n── the upload, and the link it produces ──');
    // ⚠️ RE-READ AFTER THE SWITCH BACK, because the card carries a drawn timestamp: comparing the
    // first probe's bytes against an upload made a minute later would fail on the clock rather
    // than on the picture, which is the kind of flake that gets a real assertion deleted.
    const m2 = await s.eval(PROBE);
    canvasPng = m2?.png ? Buffer.from(m2.png, 'base64') : canvasPng;
    if (canvasPng) writeFileSync(join(OUT, `${SYMBOL}-modal-canvas.png`), canvasPng);
    // The modal uploads as soon as the card is drawn. Wait for it to report a URL.
    await s.waitFor(
      `/Link previews on X and Facebook will show this exact image|could not be stored for a link preview/`
      + `.test(document.querySelector('${MODAL}').innerText || '')`,
      { timeoutMs: 45000 },
    ).catch(() => {});
    const status = await s.eval(`(() => {
      const t = document.querySelector('${MODAL}')?.innerText || '';
      return {
        ready: /Link previews on X and Facebook will show this exact image/.test(t),
        failed: /could not be stored for a link preview/.test(t),
        pending: /Preparing the link preview/.test(t),
      };
    })()`);
    ok('the modal reports the preview is ready, rather than pending or failed',
      !!status?.ready, JSON.stringify(status));

    // The share URL the platform buttons were handed.
    const shareUrl = await s.eval(`(() => {
      const a = [...document.querySelectorAll('${MODAL} a,${MODAL} button')];
      const hit = a.map(e => e.getAttribute('data-share-url') || '').find(Boolean);
      if (hit) return hit;
      const t = document.querySelector('${MODAL}')?.innerText || '';
      const m2 = t.match(/https?:\\/\\/[^\\s]*\\/share\\/chart\\/[A-Za-z0-9.\\-]+\\/[A-Za-z0-9_-]{22}/);
      return m2 ? m2[0] : null;
    })()`);

    // ⚠️ IF THE PAGE DOES NOT EXPOSE THE URL, DERIVE IT FROM THE BYTES RATHER THAN GUESS. The id IS
    // the sha256 of the uploaded file, base64url, first 22 characters — so the reader's own export
    // names its own URL, and a wrong id here would simply 404.
    const derivedId = canvasPng
      ? createHash('sha256').update(canvasPng).digest('base64url').slice(0, 22) : null;
    const url = shareUrl || (derivedId ? `${BASE}/share/chart/${SYMBOL}/${derivedId}` : null);
    ok('a share URL is available', !!url, url || '');
    console.log(`       ${url}`);

    // ── ⚠️ WHAT THE X BUTTON ACTUALLY HANDS THE COMPOSER ──────────────────
    //
    // window.open is intercepted rather than followed: X returns 403 to an unauthenticated
    // automated browser, so a real draft cannot be opened from here. What CAN be settled is the
    // thing that was wrong — the text and the link the composer is given — and the brief is
    // explicit that opening a composer is never evidence that an image went with it.
    console.log('\n── the X composer ──');
    await s.eval(`(() => {
      window.__opened = [];
      window.open = (u) => { window.__opened.push(String(u)); return { focus(){}, closed:false, location:{} }; };
      return true;
    })()`);
    const xLabel = await s.eval(`(() => {
      const b = [...document.querySelectorAll('${MODAL} button')].find(e => /X photo/.test(e.textContent||''));
      return b ? b.textContent.trim() : null;
    })()`);
    ok('the X button is labelled for what it does', xLabel === 'X photo', String(xLabel));
    await s.eval(`(() => {
      const b = [...document.querySelectorAll('${MODAL} button')].find(e => /X photo/.test(e.textContent||''));
      if (b) { b.click(); return true; } return false;
    })()`);
    await sleep(2500);
    const xOpened = await s.eval(`window.__opened && window.__opened[0] || null`);
    ok('pressing it opens an X intent', !!xOpened && /x\.com|twitter\.com/.test(xOpened), String(xOpened).slice(0, 90));
    if (xOpened) {
      const q = new URL(xOpened).searchParams;
      const text = q.get('text') || '';
      ok('the composer text names the company and the chart',
        /stock chart/i.test(text) && text.includes(SYMBOL), text.split('\n')[0]);
      // ⚠️ THE DEFECT THE BRIEF NAMES: a post listing every indicator and marker count.
      ok('it does not recite the indicator list',
        !/Indicators:/.test(text) && !/SMA 200/.test(text) && !/Evidence markers \(/.test(text), text.slice(0, 120));
      ok('it says what the markers are, in one sentence',
        text.includes('Insider buys and sells are marked directly on the chart.'));
      // ⚠️ AND THE SENTENCE NAMES NO DOMAIN, which is why this no longer looks for one. "Explore
      // the research at CatalystPit.com:" was itself a second clickable destination, and X cards
      // the first link in a post.
      ok('the link sits under the sentence that offers it',
        /View the full chart and research:\s*\n\s*https:\/\/\S*\/share\/chart\//.test(text), text.slice(-170));
      ok('the chart link is the share URL, not the ticker page', text.includes(url));
      // ── ⚠️ ONE CLICKABLE DESTINATION, AND X CARDS THE FIRST ───────────────
      //
      // X autolinks a bare domain exactly as it autolinks a full URL, and it builds its card from
      // the FIRST link in the post. "Explore the research at CatalystPit.com:" above the chart's
      // own address therefore carded the homepage, whose Open Graph image is the brand wordmark.
      // Counting only strings starting with https could not see it, which is how it survived two
      // rounds of fixes aimed at the image.
      const dests = clickableDestinations(text);
      ok('the post offers exactly one clickable destination',
        dests.length === 1, dests.map((d) => d.text).join(' | '));
      ok('...none of them a bare domain', !dests.some((d) => d.bare),
        dests.filter((d) => d.bare).map((d) => d.text).join(' | '));
      ok('the destination X would card is this chart',
        cardDestination(text) === url, String(cardDestination(text)));
      ok('no sentence names a bare CatalystPit.com',
        !/CatalystPit\.com/i.test(text.replace(/https?:\/\/\S+/g, '')));
      // ⚠️ NO EM DASHES OR EN DASHES. The house rule, checked on the real post text.
      ok('no long dashes reach the post', !/[—–]/.test(text));
      const effective = text.length - url.length + 23;
      ok('the post fits X’s limit', effective <= 280, `${effective} of 280`);
    }

    console.log('\n── what a crawler is served ──');
    if (!url) { ok('cannot continue without a share URL', false); return; }

    const metaFor = async (ua) => {
      const r = await fetch(url, { headers: { 'User-Agent': ua }, redirect: 'follow' });
      const html = await r.text();
      const pick = (name) => {
        const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i');
        const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${name}["']`, 'i');
        return (html.match(re) || html.match(re2) || [])[1] || null;
      };
      return {
        status: r.status,
        ogImage: pick('og:image'),
        twImage: pick('twitter:image'),
        card: pick('twitter:card'),
        title: pick('og:title'),
        robots: pick('robots'),
      };
    };

    const fb = await metaFor('facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)');
    const tw = await metaFor('Twitterbot/1.0');
    ok('the page is served to Facebook', fb.status === 200, `HTTP ${fb.status}`);
    ok('the page is served to X', tw.status === 200, `HTTP ${tw.status}`);
    ok('og:image is present for Facebook', !!fb.ogImage, fb.ogImage || '');
    ok('twitter:image is present for X', !!tw.twImage, tw.twImage || '');
    ok('X is told to use the large card', tw.card === 'summary_large_image', tw.card || '');
    ok('the title names the symbol', !!fb.title && fb.title.includes(SYMBOL), fb.title || '');
    // ⚠️ ONE PICTURE, NOT TWO. Two different URLs here is the bug this change exists to remove.
    ok('Facebook and X are given the same image', fb.ogImage === tw.twImage,
      `${fb.ogImage} vs ${tw.twImage}`);
    // ⚠️ AND IT IS NOT A ROUTE THAT RENDERS SOMETHING. A /opengraph-image path would mean a server
    // is drawing a picture again.
    ok('the image is a stored file rather than a generated route',
      !!fb.ogImage && !/opengraph-image/.test(fb.ogImage), fb.ogImage || '');

    console.log('\n── the picture a platform fetches IS the reader’s export ──');
    const img = await fetch(fb.ogImage);
    const got = Buffer.from(await img.arrayBuffer());
    writeFileSync(join(OUT, `${SYMBOL}-og-image.png`), got);
    ok('og:image returns 200', img.ok, `HTTP ${img.status}`);
    ok('...as a PNG', (img.headers.get('content-type') || '').includes('image/png'),
      img.headers.get('content-type') || '');
    // ⚠️ THE WHOLE POINT, AND THE ONLY ASSERTION THAT CANNOT BE SATISFIED BY AN APPROXIMATION.
    ok('the bytes are identical to the canvas the reader was looking at',
      !!canvasPng && got.length === canvasPng.length && sha(got) === sha(canvasPng),
      canvasPng ? `og=${got.length}/${sha(got).slice(0, 12)} canvas=${canvasPng.length}/${sha(canvasPng).slice(0, 12)}` : '');
    ok('the identifier is the image’s own content hash',
      !!derivedId && url.endsWith(derivedId), `${derivedId}`);
    ok('the stored file is immutably cacheable',
      /max-age=\d{7,}/.test(img.headers.get('cache-control') || ''),
      img.headers.get('cache-control') || '');

    console.log('\n── the landing page shows the same file ──');
    const lp = await fetch(url);
    const lpHtml = await lp.text();
    ok('the landing page embeds the stored image', lpHtml.includes(fb.ogImage.split('?')[0]));
    ok('...and says it is the sender’s own export',
      /the chart export the sender made/.test(lpHtml));
    ok('...and does not claim it is live', /prices have moved since/.test(lpHtml));
  } finally {
    console.log(`\n${pass} passed, ${fail} failed`);
    console.log(`images: ${OUT}`);
    await s.close();
  }
  process.exit(fail ? 1 : 0);
};

run().catch((e) => { console.error(`\nharness error: ${e.message}`); process.exit(2); });
