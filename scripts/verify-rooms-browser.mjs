// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — /markets, /screener AND /fear-greed IN A REAL BROWSER
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-rooms-browser.mjs
//   node scripts/verify-rooms-browser.mjs --base http://127.0.0.1:3310
//
// ⚠️ A STATIC SOURCE ASSERTION CANNOT SEE A HYDRATION MISMATCH, AND THAT IS THE RISK THIS BATCH
// ACTUALLY CARRIES. Every section added to these three pages is server-rendered and then handed to
// React to adopt. If the client's first render disagrees with the HTML, React throws the server's
// markup away — and the copy a crawler read is then the copy nobody ever looked at. No amount of
// regex over the .jsx would notice.
//
// ⚠️ IT ALSO CANNOT SEE A TABLE PUSHING THE PAGE SIDEWAYS. Three of the new sections are wide
// tables, and the responsive rule hides columns with CSS rather than omitting them so that a
// phone-rendered crawl still receives the full research. That decision is only safe if the hidden
// cells really are still in the DOM and the page really does not scroll horizontally, which are
// two measurements rather than two intentions.
//
// Driven over CDP by scripts/lib/cdp.mjs, which also collects console errors and >=400 responses,
// and blocks the conversion endpoint so the harness never writes to production's funnel.
import { browser } from './lib/cdp.mjs';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const BASE = argOf('--base', 'https://www.catalystpit.com').replace(/\/$/, '');

let pass = 0;
const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); } else {
    fails.push(`${what}${detail ? `  — ${detail}` : ''}`);
    console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`);
  }
};
const L = (s) => console.log(`\n${s}`);

const b = await browser();
try {
  // ── /markets ─────────────────────────────────────────────────────────────
  L(`1. /markets  (${BASE}/markets)`);
  await b.goto(`${BASE}/markets`);
  await b.waitFor(() => !!document.querySelector('h1'), 15000);
  {
    const kit = await b.eval(`(() => {
      const t = (s) => (document.querySelector(s)?.innerText || '').trim();
      const headings = [...document.querySelectorAll('h2')].map((h) => h.innerText.trim());
      const perf = document.querySelector('#cp-mkt-perf');
      const moves = document.querySelector('#cp-mkt-moves');
      const tables = [...document.querySelectorAll('table')];
      return {
        h1: t('h1'),
        // ⚠️ COUNTED OUTSIDE THE CONSENT BANNER. The CMP injects its own <h1> ("Opt out of the
        // sale or sharing of personal information") into every page in a real browser, so a raw
        // count is 2 on correct markup and this assertion failed against a page with exactly one
        // heading of its own. The served HTML has one; measure the same thing the served HTML has.
        h1Count: [...document.querySelectorAll('h1')]
          .filter((h) => !/opt out of the sale/i.test(h.textContent || '')).length,
        h1All: [...document.querySelectorAll('h1')].map((h) => (h.textContent || '').trim().slice(0, 40)),
        headings,
        hasPerf: !!perf,
        hasMoves: !!moves,
        tableCount: tables.length,
        bodyRows: tables.map((x) => x.querySelectorAll('tbody tr').length),
        times: document.querySelectorAll('time[datetime]').length,
        timeMismatch: [...document.querySelectorAll('time[datetime]')]
          .filter((e) => !/^\\d{4}-\\d{2}-\\d{2}$/.test(e.getAttribute('datetime'))).length,
        tickerLinks: new Set([...document.querySelectorAll('a[href^="/ticker/"]')].map((a) => a.getAttribute('href'))).size,
        // A measured percentage must never render as a bare 0.00% where no measurement exists.
        notMeasured: (document.body.innerText.match(/no baseline|not in universe/g) || []).length,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    })()`);
    console.log(`        h1 "${kit.h1}"  ·  ${kit.tableCount} tables ${JSON.stringify(kit.bodyRows)} rows  ·  ${kit.times} <time>  ·  ${kit.tickerLinks} ticker links`);
    ok('exactly one h1 of the page\u2019s own', kit.h1Count === 1, kit.h1All.join(' | '));
    ok('both new sections survived hydration', kit.hasPerf && kit.hasMoves);
    ok('…under real headings', kit.headings.some((h) => /How the market closed/i.test(h))
      && kit.headings.some((h) => /Catalyst names and how they moved/i.test(h)), kit.headings.join(' | '));
    ok('…as two populated tables', kit.tableCount >= 2 && kit.bodyRows.every((n) => n > 0), JSON.stringify(kit.bodyRows));
    ok('every <time> carries a valid ISO day', kit.times > 0 && kit.timeMismatch === 0,
      `${kit.times} tags, ${kit.timeMismatch} malformed`);
    ok('the ticker links are real and distinct', kit.tickerLinks >= 15, String(kit.tickerLinks));
    // ⚠️ THE DEFECT FOUND IN THIS BATCH'S OWN PRERENDERED OUTPUT. A blank return cell has to say
    // WHICH kind of blank it is; the first version printed one label with the wrong explanation.
    ok('an absent return names its own reason rather than showing a zero', kit.notMeasured > 0, String(kit.notMeasured));
    ok('no sideways scroll at desktop width', kit.scrollWidth <= kit.innerWidth,
      `${kit.scrollWidth} vs ${kit.innerWidth}`);
  }

  // ── /screener ────────────────────────────────────────────────────────────
  L(`2. /screener  (${BASE}/screener)`);
  await b.goto(`${BASE}/screener`);
  await b.waitFor(() => !!document.querySelector('#cp-scr-screens'), 20000);
  {
    const kit = await b.eval(`(() => {
      const sections = [...document.querySelectorAll('section[aria-labelledby^="cp-scr-"]')];
      const screens = sections.filter((s) => s.querySelector('h3'));
      return {
        screenCount: screens.length,
        headings: screens.map((s) => s.querySelector('h3')?.innerText.trim()),
        rows: screens.map((s) => s.querySelectorAll('tbody tr').length),
        // Every screen must carry its criteria sentence beside its rows.
        criteria: screens.filter((s) => (s.innerText || '').length > 300).length,
        counts: (document.body.innerText.match(/OF [\\d,]+ MATCHING/g) || []).length,
        screenLinks: [...document.querySelectorAll('a[href^="/screener?f="]')].length,
        tickerLinks: new Set([...document.querySelectorAll('a[href^="/ticker/"]')].map((a) => a.getAttribute('href'))).size,
        // The interactive tool must still be here and still be the top of the page.
        hasPresetSelect: [...document.querySelectorAll('option')].some((o) => /Oversold/.test(o.textContent)),
        hasMainTable: document.querySelectorAll('tbody tr').length > 50,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    })()`);
    console.log(`        ${kit.screenCount} screens ${JSON.stringify(kit.rows)} rows  ·  ${kit.screenLinks} screen links  ·  ${kit.tickerLinks} ticker links`);
    ok('the published screens survived hydration', kit.screenCount >= 5, String(kit.screenCount));
    ok('…each with rows', kit.rows.filter((n) => n > 0).length >= 5, JSON.stringify(kit.rows));
    ok('…each with its criteria stated beside them', kit.criteria >= 5, String(kit.criteria));
    ok('…and its matching total printed', kit.counts >= 5, String(kit.counts));
    ok('each screen links into the screener carrying its own conditions',
      kit.screenLinks >= 5, String(kit.screenLinks));
    ok('the ticker links are real and distinct', kit.tickerLinks >= 60, String(kit.tickerLinks));
    // ⚠️ THE TOOL MUST STILL BE A TOOL. The research section is additive; a reader who came to
    // screen stocks still lands on the controls and the fifty-row table.
    ok('the interactive screener is untouched: presets present', kit.hasPresetSelect);
    ok('…and the main result table still carries its full page', kit.hasMainTable);
    ok('no sideways scroll at desktop width', kit.scrollWidth <= kit.innerWidth,
      `${kit.scrollWidth} vs ${kit.innerWidth}`);
  }

  // ⚠️ THE LINK IS THE WHOLE CONTRACT: the list shown and the list landed on must be the same
  // query. Clicked in a real browser, because the href is double-encoded by design and the
  // component decodes it twice — a convention a static assertion can only restate, not test.
  L('3. /screener — a published screen opens the screen it published');
  {
    const href = await b.eval(`document.querySelector('a[href^="/screener?f="]')?.getAttribute('href') || ''`);
    ok('a screen link exists to follow', !!href, href.slice(0, 60));
    await b.goto(BASE + href);
    await b.waitFor(() => document.querySelectorAll('tbody tr').length > 3, 20000);
    const after = await b.eval(`(() => {
      const chips = (document.body.innerText.match(/Active:\\s*(\\d+)/) || [])[1];
      return {
        active: Number(chips || 0),
        rows: document.querySelectorAll('tbody tr').length,
        url: location.search.slice(0, 80),
      };
    })()`);
    console.log(`        landed with ${after.active} active filters, ${after.rows} rows`);
    // The floor plus the preset is at least three conditions on every published technical screen.
    ok('the filters from the link are applied, not dropped', after.active >= 3, String(after.active));
    ok('…and the screen returns rows', after.rows > 3, String(after.rows));
  }

  // ── /fear-greed ──────────────────────────────────────────────────────────
  L(`4. /fear-greed  (${BASE}/fear-greed)`);
  await b.goto(`${BASE}/fear-greed`);
  await b.waitFor(() => !!document.querySelector('details'), 20000);
  {
    const kit = await b.eval(`(() => {
      const d = document.querySelector('details');
      const txt = document.body.innerText;
      return {
        summary: (txt.match(/reads \\d+ out of 100/) || [])[0] || '',
        direction: (txt.match(/(up|down|unchanged) from \\d+/) || [])[0] || '',
        // ⚠️ CLOSED BY DEFAULT AND STILL IN THE DOCUMENT. That is the entire reason for <details>.
        detailsOpen: !!d?.open,
        // ⚠️ textContent, NOT innerText, AND THAT IS THE WHOLE POINT OF THIS ASSERTION. innerText
        // returns RENDERED text, and the content of a closed <details> is not rendered — it reads
        // ONE word on a page carrying 915. Measuring it with innerText reported the methodology as
        // missing precisely BECAUSE it is correctly collapsed, which is the opposite of the property
        // being tested. Same trap as reading innerText through a text-transform.
        methodChars: (d?.textContent || '').length,
        // Structural counts rather than a word count: textContent inserts no whitespace between
        // adjacent elements, so splitting it on whitespace undercounts by roughly three times.
        methodCalcBlocks: ((d?.textContent || '').match(/Calculation\\./g) || []).length,
        methodSourceBlocks: ((d?.textContent || '').match(/Source\\./g) || []).length,
        methodHasFrequency: /Update frequency\\./.test(d?.textContent || ''),
        headings: [...document.querySelectorAll('h2')].map((h) => h.innerText.trim()),
        times: document.querySelectorAll('time[datetime]').length,
        recentRows: document.querySelectorAll('table tbody tr').length,
        // ⚠️ ZERO, AND IT MUST STAY ZERO. There is no security in a market-wide index.
        // ⚠️ COUNTED INSIDE <main>, AND EXCLUDING THE SITE-WIDE MESSAGE STRIP. A raw document count
        // picks up the Pit message widget, which carries $QQQ and $NVDA on every page of the site
        // and has nothing to do with this index. What must stay at zero is a ticker link in the
        // INDEX'S OWN RESEARCH — the fabricated "stocks to watch in a fearful market" association
        // that an SEO brief measured in links invites. Counting the chrome would have made this
        // assertion fail for a reason unrelated to the claim it protects.
        tickerLinks: [...(document.querySelector('main')?.querySelectorAll('a[href^="/ticker/"]') || [])]
          .filter((a) => !a.closest('.pit-msg')).length,
        tickerLinksDocument: document.querySelectorAll('a[href^="/ticker/"]').length,
        roomLinks: ['/heatmap', '/markets', '/scan', '/insiders']
          .filter((r) => document.querySelector('a[href="' + r + '"]')).length,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    })()`);
    console.log(`        "${kit.summary}" · "${kit.direction}" · ${kit.methodChars} methodology chars `
      + `(${kit.methodCalcBlocks} components) · ${kit.recentRows} dated rows `
      + `· ${kit.tickerLinks} research ticker links (${kit.tickerLinksDocument} in the document incl. chrome)`);
    ok('the reading is stated in a sentence', /reads \d+ out of 100/.test(kit.summary), kit.summary);
    ok('…with a direction against the previous close', !!kit.direction, kit.direction);
    ok('the methodology is in the document', kit.methodChars > 3000, `${kit.methodChars} chars`);
    ok('…including the calculation and source of every component',
      kit.methodCalcBlocks >= 8 && kit.methodSourceBlocks >= 8,
      `${kit.methodCalcBlocks} calculation, ${kit.methodSourceBlocks} source`);
    ok('…and the update frequency and normalisation', kit.methodHasFrequency);
    ok('…and it is COLLAPSED, not hidden or open', kit.detailsOpen === false);
    ok('every section is under a heading', kit.headings.length >= 4, kit.headings.join(' | '));
    ok('the dated rows rendered', kit.recentRows >= 5, String(kit.recentRows));
    ok('every date is machine-readable', kit.times >= 10, String(kit.times));
    ok('⚠️ no ticker link is manufactured from a market-wide index', kit.tickerLinks === 0, String(kit.tickerLinks));
    ok('…and the outbound research links are rooms', kit.roomLinks === 4, String(kit.roomLinks));
    ok('no sideways scroll at desktop width', kit.scrollWidth <= kit.innerWidth,
      `${kit.scrollWidth} vs ${kit.innerWidth}`);
  }

  // ── 5. A PHONE ───────────────────────────────────────────────────────────
  //
  // ⚠️ THE WIDE COLUMNS ARE HIDDEN BY CSS AND MUST STILL BE IN THE MARKUP. A conditional render
  // would mean a phone-rendered crawl receives less research than a desktop one, and Google crawls
  // mobile-first — so "hidden" and "absent" are not interchangeable here, they are opposites.
  L('5. at 390px — hidden is not absent');
  await b.viewport(390, 844, { mobile: true });
  for (const slug of ['markets', 'screener', 'fear-greed']) {
    await b.goto(`${BASE}/${slug}`);
    await b.waitFor(() => !!document.querySelector('h1'), 20000);
    const m = await b.eval(`(() => {
      const wide = [...document.querySelectorAll('.cp-mk-wide')];
      const hidden = wide.filter((e) => getComputedStyle(e).display === 'none').length;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        wideCells: wide.length,
        wideHidden: hidden,
        tickerLinks: new Set([...document.querySelectorAll('a[href^="/ticker/"]')].map((a) => a.getAttribute('href'))).size,
        times: document.querySelectorAll('time[datetime]').length,
      };
    })()`);
    console.log(`        /${slug}: scrollWidth ${m.scrollWidth} · ${m.wideCells} wide cells (${m.wideHidden} hidden) · ${m.tickerLinks} ticker links · ${m.times} <time>`);
    ok(`/${slug}: the page does not scroll sideways at 390px`,
      m.scrollWidth <= m.innerWidth, `${m.scrollWidth} vs ${m.innerWidth}`);
    if (slug === 'markets') {
      ok('…and the hidden columns are still in the DOM for a mobile-first crawl',
        m.wideCells > 0 && m.wideHidden === m.wideCells, `${m.wideHidden} of ${m.wideCells}`);
      ok('…with the research itself undiminished', m.tickerLinks >= 15 && m.times >= 20,
        `${m.tickerLinks} links, ${m.times} times`);
    }
  }

  // ── 6. NOTHING BROKE ─────────────────────────────────────────────────────
  L('6. the browser had no complaints');
  // The session collects these as it goes: console entries at error or warning level, and any
  // response at 400 or above. They are fields, not methods.
  const errs = b.console;
  const bad = b.failures;
  // React logs a hydration mismatch as an error, so this is the assertion that catches the one
  // failure mode a source-level suite is blind to.
  const hydration = errs.filter((e) => /hydrat|did not match|server HTML/i.test(e));
  ok('⚠️ no hydration mismatch on any of the three pages', hydration.length === 0, hydration.join(' | ').slice(0, 300));
  ok('no console errors at all', errs.length === 0, errs.join(' | ').slice(0, 300));
  ok('no response at 400 or above', bad.length === 0, bad.join(' | ').slice(0, 300));
} finally {
  await b.close();
}

console.log(`\n${pass} passed, ${fails.length} failed`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
