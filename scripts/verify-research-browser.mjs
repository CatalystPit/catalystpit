// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — THE TICKER RESEARCH BLOCK, /consensus, /scan AND /institutions
//           IN A REAL BROWSER
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-research-browser.mjs
//   node scripts/verify-research-browser.mjs --base http://127.0.0.1:3310
//
// ⚠️ THE RISK THIS BATCH CARRIES IS SPECIFIC AND NO SOURCE ASSERTION CAN SEE IT.
//
// The ticker page's loading shell is REPLACED on hydration — that is what a loading state is for —
// and Googlebot runs JavaScript, so the DOM that gets indexed is the hydrated one. The research
// block was deliberately rendered OUTSIDE the Suspense boundary so it survives; whether it actually
// does is a measurement, not an intention. The h1 on this page had to be fixed in both renderers for
// exactly this reason.
//
// ⚠️ AND A HYDRATION MISMATCH THROWS THE SERVER'S MARKUP AWAY. Every section added across these four
// pages is server-rendered and then adopted by React. If the client's first render disagrees, the
// copy a crawler read is the copy nobody looks at, and no regex over the .jsx would notice.
//
// Driven over CDP by scripts/lib/cdp.mjs, which collects console errors and >=400 responses and
// blocks the conversion endpoint so this harness never writes to production's funnel.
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
  // ── 1. the ticker research block survives hydration ──────────────────────
  L(`1. /ticker/AAPL — the research block after hydration  (${BASE}/ticker/AAPL)`);
  await b.goto(`${BASE}/ticker/AAPL`);
  // The hydrated page replaces the shell with the interactive view, so waiting for the TAB BAR is
  // waiting for hydration to have actually happened. Waiting for the h1 alone would pass on the
  // server's own markup and prove nothing.
  await b.waitFor(() => {
    const t = document.body.innerText || '';
    return t.includes('Overview') && t.includes('WHAT WE HOLD ON');
  }, 25000);
  {
    const kit = await b.eval(`(() => {
      const main = document.body;
      const txt = main.innerText || '';
      const h2s = [...document.querySelectorAll('h2')].map((h) => (h.textContent || '').trim());
      const tickerLinks = [...document.querySelectorAll('a[href^="/ticker/"]')]
        .map((a) => a.getAttribute('href'));
      const memberLinks = [...document.querySelectorAll('a[href^="/politicians/"]')]
        .map((a) => a.getAttribute('href')).filter((h) => h !== '/politicians');
      // ⚠️ textContent, NOT innerText, FOR A CLOSED <details>. Collapsed content is not RENDERED, so
      // innerText reads one word of nine hundred — the measurement trap that made an earlier suite
      // report a missing methodology that was in fact fully served.
      const det = document.querySelector('details');
      return {
        hydrated: txt.includes('Overview'),
        hasResearch: txt.includes('WHAT WE HOLD ON AAPL'),
        h1s: document.querySelectorAll('h1').length,
        h2s,
        perfRows: document.querySelectorAll('table tbody tr').length,
        times: document.querySelectorAll('time[datetime]').length,
        tickerLinks: [...new Set(tickerLinks)],
        memberLinks: [...new Set(memberLinks)],
        detailsWords: det ? (det.textContent || '').trim().split(/\\s+/).length : 0,
        detailsOpen: det ? det.open : null,
        bodyWords: txt.trim().split(/\\s+/).length,
      };
    })()`);
    ok('the page hydrated into the interactive view', kit.hydrated);
    ok('⚠️ the research block is STILL in the DOM after hydration', kit.hasResearch,
      'it would be gone if it were inside the Suspense boundary');
    // ⚠️ TWO h1s IS CORRECT AND IS NOT A DEFECT: the consent-management platform injects its own
    // into every page. The page's own markup carries exactly one.
    ok('the page has one h1 of its own (plus the CMP\'s)', kit.h1s <= 2, `${kit.h1s}`);
    ok('the research sections are headings in the hydrated DOM', kit.h2s.length >= 3, kit.h2s.join(' | '));
    ok('⚠️ ...including the dated answer and the related research',
      kit.h2s.some((h) => /WHAT WE HOLD ON AAPL/.test(h))
      && kit.h2s.some((h) => /RELATED CATALYST PIT RESEARCH/.test(h)), kit.h2s.join(' | '));
    ok('the performance table has rows', kit.perfRows >= 3, `${kit.perfRows} rows`);
    /**
     * ⚠️ FEWER THAN THE SERVED HTML CARRIES, AND THAT IS EXPECTED RATHER THAN A DEFECT.
     *
     * Measured: the server sends 27 <time> elements on this page and the hydrated DOM holds 9. The
     * difference is the loading shell's dated rows, which the interactive panels replace — those
     * panels format their dates as text, which is a separate and much larger change. What matters
     * here is that the PERSISTENT block — the one that is in both renderings — keeps its machine
     * readable dates, and that is what this counts.
     */
    ok('⚠️ dates are machine-readable <time datetime> in the hydrated DOM', kit.times >= 6, `${kit.times}`);
    ok('⚠️ the page links to other companies, which it never did', kit.tickerLinks.length >= 1,
      kit.tickerLinks.join(' '));
    ok('...and every one of them is a real symbol path',
      kit.tickerLinks.every((h) => /^\/ticker\/[A-Z][A-Z0-9.-]{0,9}$/.test(h)), kit.tickerLinks.join(' '));
    ok('⚠️ ...and never to itself', !kit.tickerLinks.includes('/ticker/AAPL'), kit.tickerLinks.join(' '));
    ok('each disclosing member has their own page link', kit.memberLinks.length >= 1, kit.memberLinks.join(' '));
    ok('⚠️ the limits are SERVED while collapsed, not rendered on demand',
      kit.detailsOpen === false && kit.detailsWords > 60, `open=${kit.detailsOpen} words=${kit.detailsWords}`);
    ok('the page carries real research, not a skeleton', kit.bodyWords > 500, `${kit.bodyWords} words`);
  }

  // ── 2. a peer link actually resolves to research ──────────────────────────
  L('2. following a classification link reaches a real company page');
  {
    const href = await b.eval(`(() => {
      const a = [...document.querySelectorAll('a[href^="/ticker/"]')][0];
      return a ? a.getAttribute('href') : null;
    })()`);
    ok('there is a classification link to follow', !!href, String(href));
    if (href) {
      await b.goto(`${BASE}${href}`);
      await b.waitFor(() => (document.body.innerText || '').includes('WHAT WE HOLD ON'), 25000);
      const kit = await b.eval(`(() => ({
        sym: (document.querySelector('h1')?.innerText || '').trim().split(/\\s+/)[0],
        words: (document.body.innerText || '').trim().split(/\\s+/).length,
        times: document.querySelectorAll('time[datetime]').length,
      }))()`);
      ok(`${href} is a real research page`, kit.words > 300, `${kit.words} words`);
      ok('...headed by the symbol it was linked as', href.endsWith(kit.sym), `${kit.sym} vs ${href}`);
      ok('...and dated', kit.times >= 3, `${kit.times}`);
    }
  }

  // ── 3. a thin symbol gains nothing it cannot support ─────────────────────
  L('3. /ticker/ZZZZZZ — a symbol that is not a security');
  await b.goto(`${BASE}/ticker/ZZZZZZ`);
  await b.waitFor(() => !!document.querySelector('h1, [role="main"], body'), 15000);
  {
    const kit = await b.eval(`(() => {
      const t = document.body.innerText || '';
      return {
        research: t.includes('WHAT WE HOLD ON'),
        perf: t.includes('COMPLETED-SESSION PERFORMANCE'),
        noindex: !!document.querySelector('meta[name="robots"][content*="noindex"]'),
        words: t.trim().split(/\\s+/).length,
      };
    })()`);
    ok('⚠️ no research block is drawn for a non-security', !kit.research);
    ok('⚠️ ...and no performance section either', !kit.perf);
    ok('it stays noindex', kit.noindex);
    ok('and it is still a usable page, not an error', kit.words > 20, `${kit.words} words`);
  }

  // ── 4. /consensus — the accounting in the hydrated DOM ───────────────────
  L(`4. /consensus  (${BASE}/consensus)`);
  await b.goto(`${BASE}/consensus`);
  await b.waitFor(() => (document.body.innerText || '').includes('WHAT THE EVIDENCE SHOWS TODAY'), 30000);
  {
    const kit = await b.eval(`(() => {
      const t = document.body.innerText || '';
      const h2s = [...document.querySelectorAll('h2')].map((h) => (h.textContent || '').trim());
      const scope = (t.match(/[0-9,]+ current setups[^\\n]*/) || [''])[0];
      const m = /([0-9,]+) current setups from ([0-9,]+) eligible/.exec(scope);
      return {
        h2s,
        scope,
        setups: m ? Number(m[1].replace(/,/g, '')) : null,
        universe: m ? Number(m[2].replace(/,/g, '')) : null,
        times: document.querySelectorAll('time[datetime]').length,
        tickerLinks: new Set([...document.querySelectorAll('a[href^="/ticker/"]')]
          .map((a) => a.getAttribute('href'))).size,
        counted: /carries [0-9,]+ compan/.test(t),
        silence: /counted against nothing/.test(t),
        quarters: /does not describe one quarter|is as of the quarter ended/.test(t),
        detailsWords: (() => { const d = [...document.querySelectorAll('details')]
          .find((x) => /DOES AND DOES NOT SAY/.test(x.textContent || ''));
          return d ? (d.textContent || '').trim().split(/\\s+/).length : 0; })(),
      };
    })()`);
    ok('the accounting survives hydration', kit.h2s.some((h) => /WHAT THE EVIDENCE SHOWS TODAY/.test(h)),
      kit.h2s.join(' | '));
    ok('the named disagreements are there', kit.h2s.some((h) => /WHERE INDEPENDENT SOURCES DISAGREE/.test(h)));
    ok('the company count is stated', kit.counted);
    ok('⚠️ silence is stated as counting against nothing', kit.silence);
    ok('⚠️ the 13F quarter position is stated', kit.quarters);
    ok('⚠️ dates are machine-readable', kit.times >= 10, `${kit.times}`);
    ok('the page links to the companies it names', kit.tickerLinks >= 10, `${kit.tickerLinks}`);
    ok('the limits are served while collapsed', kit.detailsWords > 100, `${kit.detailsWords} words`);
    // ⚠️ THE DEFECT THIS WHOLE LINE EXISTS TO PREVENT: more setups than the universe they are drawn
    // from. Either both numbers are present and consistent, or the denominator is absent.
    ok('⚠️ the scope line cannot claim more setups than its universe',
      kit.universe === null || (kit.setups !== null && kit.universe >= kit.setups),
      kit.scope);
  }

  // ── 5. /scan ─────────────────────────────────────────────────────────────
  L(`5. /scan  (${BASE}/scan)`);
  await b.goto(`${BASE}/scan`);
  await b.waitFor(() => (document.body.innerText || '').includes('WHAT THIS SESSION SHOWS'), 30000);
  {
    const kit = await b.eval(`(() => {
      const t = document.body.innerText || '';
      return {
        h2s: [...document.querySelectorAll('h2')].map((h) => (h.textContent || '').trim()),
        times: document.querySelectorAll('time[datetime]').length,
        viewRows: document.querySelectorAll('table tbody tr').length,
        matchedPairs: (t.match(/matched \\d+ of \\d+ considered/g) || []).length,
        // ⚠️ \\b AFTER THE DIGITS. Without it "matched 27" backtracks to "matched 2", whose lookahead
        // sees "7 of 183" and fails — six real pairs reported as six orphans.
        orphanMatched: (t.match(/matched \\d+\\b(?! of \\d+ considered)/g) || []).length,
        // ⚠️ CONDITIONAL, BECAUSE AN EMPTY BOARD IS NOT GUARANTEED. Divergence is empty on most
        // sessions and populated on some; requiring the sentence unconditionally made this assertion
        // depend on the market. What must always hold is that WHERE a board is empty, the page says
        // it is an empty result rather than leaving a blank.
        emptyClaims: (t.match(/no qualifying companies in this session/g) || []).length,
        emptyExplained: (t.match(/an empty result, not a missing one/g) || []).length,
        basis: /completed-session closes/.test(t),
      };
    })()`);
    ok('the session briefing survives hydration', kit.h2s.some((h) => /WHAT THIS SESSION SHOWS/.test(h)),
      kit.h2s.join(' | '));
    ok('the board labels are headings', kit.h2s.length >= 4, kit.h2s.join(' | '));
    ok('the cross-source table has rows', kit.viewRows >= 3, `${kit.viewRows}`);
    ok('⚠️ every matched count carries its denominator', kit.matchedPairs >= 1 && kit.orphanMatched === 0,
      `${kit.matchedPairs} paired, ${kit.orphanMatched} orphaned`);
    ok('⚠️ an empty board, where there is one, is stated as an empty RESULT',
      kit.emptyClaims === kit.emptyExplained,
      `${kit.emptyClaims} empty board(s), ${kit.emptyExplained} explained`);
    ok('the closing basis is stated', kit.basis);
    ok('the session date is machine-readable', kit.times >= 1, `${kit.times}`);
  }

  // ── 6. /institutions ─────────────────────────────────────────────────────
  L(`6. /institutions  (${BASE}/institutions)`);
  await b.goto(`${BASE}/institutions`);
  await b.waitFor(() => (document.body.innerText || '').includes('13F RESEARCH BY MANAGER'), 30000);
  {
    const kit = await b.eval(`(() => {
      const t = document.body.innerText || '';
      return {
        managers: new Set([...document.querySelectorAll('a[href^="/institutions/"]')]
          .map((a) => a.getAttribute('href'))).size,
        edgar: new Set([...document.querySelectorAll('a[href*="sec.gov/Archives"]')]
          .map((a) => a.getAttribute('href'))).size,
        times: document.querySelectorAll('time[datetime]').length,
        rows: document.querySelectorAll('table tbody tr').length,
        split: /have reported for that period/.test(t),
        notSold: /it is not a statement that they sold/.test(t),
        unlisted: /have no 13F we hold and are not listed/.test(t),
      };
    })()`);
    ok('the curated directory survives hydration', kit.managers >= 30, `${kit.managers} manager links`);
    ok('⚠️ every row cites the primary document', kit.edgar >= 30, `${kit.edgar} EDGAR links`);
    ok('the directory is a table of rows', kit.rows >= 30, `${kit.rows}`);
    ok('⚠️ dates are machine-readable', kit.times >= 50, `${kit.times}`);
    ok('⚠️ the quarter split is stated', kit.split);
    ok('⚠️ ...and a late filer is not called a seller', kit.notSold);
    ok('unlisted curated managers are accounted for', kit.unlisted);
  }

  // ── 7. a phone ───────────────────────────────────────────────────────────
  L('7. 390px — the research still reads, and nothing scrolls sideways');
  await b.viewport(390, 844, { mobile: true });
  for (const path of ['/ticker/AAPL', '/institutions', '/scan']) {
    await b.goto(`${BASE}${path}`);
    await b.waitFor(() => (document.body.innerText || '').length > 400, 25000);
    const kit = await b.eval(`(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      words: (document.body.innerText || '').trim().split(/\\s+/).length,
      // The hidden columns must still be IN THE DOM — the responsive rule hides them with CSS so a
      // phone-rendered crawl still receives the full research.
      hiddenCells: document.querySelectorAll('.cp-inst-wide').length,
    }))()`);
    ok(`${path} does not scroll horizontally on a phone`, kit.overflow <= 2, `${kit.overflow}px`);
    ok(`${path} still carries its research at 390px`, kit.words > 200, `${kit.words} words`);
    if (path === '/institutions') {
      ok('⚠️ the collapsed columns are still in the DOM, hidden by CSS', kit.hiddenCells > 10,
        `${kit.hiddenCells}`);
    }
  }
  await b.viewport(1440, 900, { mobile: false });

  // ── 8. the browser had no complaints ────────────────────────────────────
  L('8. the browser had no complaints');
  {
    // Hydration mismatches are the specific failure this suite exists to catch, so they are named
    // rather than lumped in with every console line.
    const hydration = (b.console || []).filter((e) => /hydrat|did not match|server rendered/i.test(
      [e.text, ...(e.args || [])].join(' ')));
    ok('⚠️ no hydration mismatch anywhere', hydration.length === 0,
      hydration.map((e) => e.text).slice(0, 3).join(' | '));
    const errors = (b.console || []).filter((e) => e.level === 'error');
    ok('no console errors', errors.length === 0, errors.map((e) => e.text).slice(0, 3).join(' | '));
    const failures = (b.failures || []).filter((f) => !/favicon|logo\.dev|googlesyndication|doubleclick/.test(f.url || ''));
    ok('no failing requests', failures.length === 0,
      failures.map((f) => `${f.status} ${f.url}`).slice(0, 3).join(' | '));
  }
} finally {
  await b.close();
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  · ${f}`); process.exit(1); }
