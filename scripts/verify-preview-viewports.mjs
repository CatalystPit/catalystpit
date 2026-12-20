// THE PREVIEW, IN A REAL BROWSER, AT THE FIVE WIDTHS THE BRIEF NAMES.
//
//   node --env-file=.env.local scripts/verify-preview-viewports.mjs <preview-url>
//
// ⚠️ MEASURED, NOT INFERRED. Horizontal overflow and a broken link are both invisible to a fetch of the
// HTML: the first needs layout, and the second needs the link followed. Console errors and 4xx/5xx
// subresources are part of the verdict too — a page that paints while its data fetch 500s is not a
// working page, and a screenshot of it looks fine.
import { browser } from './lib/cdp.mjs';

const BASE = process.argv[2] || process.env.PREVIEW_URL;
if (!BASE) { console.error('usage: verify-preview-viewports.mjs <preview-url>'); process.exit(2); }

const WIDTHS = [1920, 1440, 1366, 768, 390];
const PAGES = ['/', '/market-discovery', '/screener', '/ticker/AAPL', '/insiders', '/politicians', '/charts', '/news', '/heatmap'];

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};

const s = await browser({ headless: true });

for (const width of WIDTHS) {
  console.log(`\n── ${width}px ──`);
  await s.send('Emulation.setDeviceMetricsOverride', {
    width, height: width <= 430 ? 844 : 900, deviceScaleFactor: 1, mobile: width <= 430,
  });
  for (const path of PAGES) {
    s.console.length = 0; s.failures.length = 0; s.imageFailures.clear();
    try {
      await s.send('Page.navigate', { url: `${BASE}${path}` });
      await new Promise((r) => setTimeout(r, 2600));
      const { result } = await s.send('Runtime.evaluate', {
        expression: `(() => {
          const d = document.documentElement;
          // ⚠️ THE SCROLL WIDTH OF THE DOCUMENT, PLUS THE WIDEST OFFENDER. "There is overflow" is not
          // actionable; which element causes it is.
          let worst = null, worstW = 0;
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            if (r.width > worstW && r.right > d.clientWidth + 2) {
              worstW = r.width; worst = (el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '')).slice(0, 60);
            }
          }
          const txt = document.body.innerText || '';
          return JSON.stringify({
            scrollW: d.scrollWidth, clientW: d.clientWidth, worst, worstW: Math.round(worstW),
            // ⚠️ THE PAGE'S OWN OUTLINE, NOT EVERY h1 IN THE DOM. Google Funding Choices renders the
            // consent dialog with its own <h1> ("Opt out of the sale or sharing of personal
            // information", under div.fc-dialog-header), so on PRODUCTION every page has two and on a
            // preview — where no CMP runs — every page has one. A bare count therefore passed on the
            // preview and failed on all seven production pages at once, reporting a third party's
            // markup as our regression. The server HTML, which is what a crawler reads, carries
            // exactly one either way; \`serverH1\` below checks that directly.
            h1: [...document.querySelectorAll('h1')].filter((h) => !h.closest(
              '[role="dialog"],[aria-modal="true"],.fc-dialog,.fc-consent-root,[class*="consent" i],[id*="consent" i],[class*="cookie" i],[id*="cookie" i]')).length,
            h1InConsent: [...document.querySelectorAll('h1')].filter((h) => h.closest(
              '[role="dialog"],[aria-modal="true"],.fc-dialog,.fc-consent-root,[class*="consent" i],[id*="consent" i],[class*="cookie" i],[id*="cookie" i]')).length,
            // Visible text only — "financial" contains "nan", so this is case-sensitive and bounded.
            placeholder: /\\bNaN\\b|\\bundefined\\b|\\bInfinity\\b/.test(txt),
            gate: /Sign in to (see|explore|view)|Unlock Pro|blurred/.test(txt),
            chars: txt.length,
          });
        })()`,
        returnByValue: true,
      });
      const m = JSON.parse(result.value);
      // ⚠️ A 2px TOLERANCE, BECAUSE A SCROLLBAR IS NOT A DEFECT. Anything wider is content escaping.
      ok(`${path} fits ${width}px`, m.scrollW <= m.clientW + 2,
        m.scrollW > m.clientW + 2 ? `scrollWidth ${m.scrollW} > ${m.clientW}, widest offender ${m.worst} (${m.worstW}px)` : `${m.scrollW}px`);
      if (width === 1440) {
        ok(`${path} renders content and one h1`, m.chars > 400 && m.h1 === 1,
          `${m.chars} chars, ${m.h1} h1${m.h1InConsent ? ` (+${m.h1InConsent} in the consent dialog, not ours)` : ''}`);
        // ⚠️ AND THE BYTES A CRAWLER READS, WHICH THE RENDERED DOM CANNOT ANSWER. The CMP is injected
        // client-side, so the served HTML is the only place "one h1" is a statement about our own
        // markup. This is new coverage, added where the old count used to be.
        const served = await fetch(`${BASE}${path}`, { headers: { 'user-agent': 'catalystpit-verify' } })
          .then((r) => r.text()).catch(() => '');
        const serverH1 = (served.match(/<h1[\s>]/g) || []).length;
        ok(`${path} serves exactly one h1 in its HTML`, serverH1 === 1, `${serverH1} in the served bytes`);
        ok(`${path} shows no placeholder figure`, !m.placeholder);
        if (path === '/news') {
          const { result: check } = await s.send('Runtime.evaluate', { expression: `(() => {
            const cards = [...document.querySelectorAll('.cp-news-story')];
            return cards.length > 0 && cards.every(c => {
              const headline = c.querySelector('.cp-news-headline');
              return headline && headline.innerText.trim().length > 0
                && !/&#(?:x[0-9a-f]+|[0-9]+);/i.test(headline.innerText)
                && (!c.classList.contains('cp-news-filing') || !c.querySelector('.cp-news-photo'));
            });
          })()`, returnByValue: true });
          ok('/news displays readable headlines and text-only SEC filing rows', check.value === true);
        }
        // ⚠️ RESEARCH IS FREE FOR EVERYONE. A signup gate on any of these pages is the obsolete policy.
        ok(`${path} gates no research behind signup`, !m.gate);
        // ⚠️ TWO KINDS OF FAILURE HERE, AND ONLY ONE IS OURS.
        //
        // /api/x-tape/posts answers 503 on every preview with {"upstream":"syndication 429"} — X's
        // syndication endpoint rate-limits the shared preview IP — and 200 on production, verified.
        // It degrades to an empty array rather than breaking the page, so it is excluded by name with
        // the other third-party origins rather than left to fail every run and train the eye to ignore
        // a red line.
        //
        // ⚠️ A 5xx FROM OUR OWN API IS RETRIED ONCE BEFORE IT COUNTS. A fresh deployment's first hit
        // pays a cold lambda and a cold connection, and that produced a 500 from a DIFFERENT view of
        // /api/insiders on each of two runs — pulse and notable, then heatmap. Six concurrent requests
        // to each view return 200 on both production and preview. A cold start is not a defect; one
        // that survives a retry is, so the retry is what separates them.
        const thirdParty = /favicon|analytics|doubleclick|googletag|clerk|x-tape/i;
        let bad = s.failures.filter((f) => {
          if (thirdParty.test(f)) return false;
          // Publisher photos on /news are optional and can reject hotlinking. First-party
          // failures remain release failures; the separate layout assertion checks fallback.
          if (path === '/news' && s.imageFailures.has(f)) {
            try { if (new URL(f.slice(f.indexOf('http'))).origin !== new URL(BASE).origin) return false; } catch {}
          }
          return true;
        });
        // ⚠️ AND THE RETRY HAS TO OUTLAST THE COLD WINDOW, which the first version did not. Retrying
        // instantly re-entered the same cold lambda and reported a repeatable failure that was nothing
        // of the kind: called directly a second later, every one of these views answers 200 on the
        // preview AND on production. Three attempts, two seconds apart.
        if (bad.length) {
          const stillBad = [];
          for (const f of bad) {
            const url = f.slice(f.indexOf('http'));
            let last = null;
            for (let attempt = 0; attempt < 3; attempt += 1) {
              await new Promise((r) => setTimeout(r, 2000));
              try {
                const again = await fetch(url, { headers: { 'User-Agent': 'catalystpit-verify' } });
                last = again.status;
                if (again.status < 400) break;
              } catch { last = 'unreachable'; }
            }
            if (last === 'unreachable' || Number(last) >= 400) {
              stillBad.push(`${last} ${url.slice(0, 120)} (3 attempts over 6s)`);
            }
          }
          bad = stillBad;
        }
        ok(`${path} loads its own subresources`, bad.length === 0, bad.slice(0, 2).join(' · ') || 'none failed twice');
      }
    } catch (e) {
      ok(`${path} at ${width}px loads at all`, false, String(e.message).slice(0, 90));
    }
  }
}

await s.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
try { s.child?.kill(); } catch { /* the browser is disposable */ }

console.log(failures ? `\n  ${failures} FAILURE(S)\n` : '\n  every page fits every width, renders its content and gates no research\n');
process.exit(failures ? 1 : 0);

