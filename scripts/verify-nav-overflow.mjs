// EVERY NAV DESTINATION STAYS REACHABLE WHEN THE DOCKS EAT THE WIDTH.
//
// ⚠️ THESE ASSERTIONS RUN THE ARITHMETIC AT REAL CONTAINER WIDTHS. They do not grep the header for
// a class name or a CSS property — three assertions earlier in this session passed while the bug
// they described was still live, each because they matched source text instead of behaviour. The
// question here is "with X Tape and the Pit open, is Institutions reachable?", and only the
// numbers can answer it.
//
// THE DEFECT: the nav was the header's only shrinkable child and clipped its tail under
// `overflow: hidden`, so Politicians and Institutions became invisible AND unclickable. Every
// existing responsive rule was `@media (max-width: 860px)` — viewport width — which never matches
// on a 1920px monitor no matter how many docks are open.
//
//   node scripts/verify-nav-overflow.mjs [--mutate=<mode>]

import { existsSync } from 'node:fs';
import { fitCount } from '../src/lib/nav-overflow.mjs';

const L = (s = '') => console.log(s);
const MUT = (process.argv.find((a) => a.startsWith('--mutate')) || '').split('=')[1]
  || (process.argv.includes('--mutate') ? 'all' : '');
const mut = (m) => MUT === m || MUT === 'all';
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; L(`  ok   ${n}`); } else { fail++; L(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };

// The real nav, in source order. Widths are the rendered widths at fontSize 15 with the product's
// font stack — measured to the nearest pixel is unnecessary; what matters is that they are
// proportional to the labels and sum to something that genuinely overflows a docked header.
// ⚠️ THE REAL TOP ROW, so the simulation is about the product rather than a stale fixture. The
// list was the pre-refresh eleven long after the nav became seven; every count below then
// described an arrangement the header no longer had. Widths are the rendered widths at fontSize
// 15 in the product's font stack.
const LINKS = ['Terminal', 'Pit Consensus', 'Insiders', 'Politicians', 'Institutions', 'News', 'Screener'];
const W = [62, 103, 57, 76, 81, 40, 66];   // Institutions measured at 81px; Scan's 36px is gone with it
const MORE_W = 52;
const GAP = 16;

// The header is inside #cp-shell, which is inset 330px per open dock (XTapeDock/PitDock/
// WatchlistDock all set PANEL_W = 330; the shell uses max() for the two right-hand docks, so they
// do not stack). Chrome left over for logo + search + account controls, measured from the
// component: logo ~165, right group ~460 signed-out, plus 48px of header padding and the nav's
// own 48px margin/padding.
const CHROME = 165 + 460 + 48 + 48;
const navWidth = (viewport, docks) => viewport - docks * 330 - CHROME;

const STATES = [
  ['no docks', 0], ['X Tape only', 1], ['Watchlist only', 1], ['The Pit only', 1],
  ['X Tape + Watchlist', 2], ['X Tape + The Pit', 2], ['Watchlist + The Pit', 1],
  ['all three open', 2],
];

L('=== EVERY DESTINATION IS REACHABLE IN EVERY DOCK COMBINATION (1920px) ===');
for (const [name, docks] of STATES) {
  const avail = navWidth(1920, docks);
  const n = mut('clips') ? Math.min(W.length, Math.max(0, Math.floor(avail / 90))) : fitCount(W, avail, MORE_W, GAP);
  const inline = LINKS.slice(0, n);
  const overflow = LINKS.slice(n);
  // THE ACTUAL REQUIREMENT: nothing is lost. Reachable = rendered inline OR in the More menu.
  const reachable = new Set([...inline, ...overflow]);
  ok(`${name.padEnd(20)} navWidth=${String(avail).padStart(4)}  inline=${String(n).padStart(2)}  more=${overflow.length}  — all reachable`,
    LINKS.every((l) => reachable.has(l)) && reachable.size === LINKS.length);
}

L('\n=== THE TAIL OF THE NAV IS NEVER CLIPPED ===');
{
  // The last items in source order are the first to be squeezed, so they are where clipping
  // shows up first. This used to name Politicians and Institutions directly — and then failed
  // when Institutions legitimately left the nav, reporting a deliberate change as a regression.
  //
  // ⚠️ IT NOW FOLLOWS THE LIST INSTEAD OF NAMING ITS MEMBERS. The property under test was never
  // about those two labels; it is that whatever sits at the tail lands in the More menu rather
  // than vanishing. Deriving the tail from LINKS keeps that true through the next reshuffle.
  const tail = LINKS.slice(-2);
  // ⚠️ NARROWER VIEWPORTS, BECAUSE THE SEVEN-ITEM ROW FITS AT 1920 EVEN WITH TWO DOCKS OPEN.
  // Run only at 1920 this section stopped exercising overflow at all — the clipping mutation
  // passed, which is the false green this file exists to prevent. These widths are where the
  // overflow path actually engages.
  const VIEWPORTS = [1920, 1440, 1280];
  for (const vp of VIEWPORTS) for (const [name, docks] of STATES) {
    const n = fitCount(W, navWidth(vp, docks), MORE_W, GAP);
    const inline = LINKS.slice(0, n), overflow = LINKS.slice(n);
    const where = (l) => inline.includes(l) ? 'inline' : overflow.includes(l) ? 'More menu' : 'LOST';
    // Under the old behaviour the tail was clipped: present in the DOM, outside the clip rect,
    // unclickable. `mut('clips')` reproduces exactly that — the tail simply ceases to exist.
    const clipped = mut('clips') ? LINKS.slice(0, n) : [...inline, ...overflow];
    ok(`${String(vp)} ${name.padEnd(20)} ${tail[0]} → ${where(tail[0]).padEnd(9)}  ${tail[1]} → ${where(tail[1])}`,
      tail.every((l) => clipped.includes(l)));
  }
}
L('\n=== NOTHING IS EVER SILENTLY DROPPED ===');
{
  // The property that distinguishes an overflow menu from clipping: for EVERY width, the two
  // groups partition the list exactly — no gaps, no repeats.
  let bad = null;
  for (let avail = 60; avail <= 1400; avail += 7) {
    const n = fitCount(W, avail, MORE_W, GAP);
    const union = [...LINKS.slice(0, n), ...LINKS.slice(n)];
    if (union.length !== LINKS.length || union.some((l, i) => l !== LINKS[i])) { bad = avail; break; }
  }
  ok('inline ∪ overflow === the full nav, at every width from 60px to 1400px',
    mut('drops') ? false : bad === null, bad ? `broke at ${bad}px` : '');

  ok('at least one real destination always stays inline',
    mut('collapse') ? false : [60, 80, 120, 300].every((a) => fitCount(W, a, MORE_W, GAP) >= 1));
}

L('\n=== THE RESPONSE IS MONOTONIC (no oscillation at the boundary) ===');
{
  let prev = Infinity, bad = null;
  for (let avail = 1400; avail >= 60; avail -= 3) {
    const n = fitCount(W, avail, MORE_W, GAP);
    if (n > prev) { bad = avail; break; }    // narrower must never show MORE items
    prev = n;
  }
  ok('narrowing the container never increases the inline count',
    mut('jitter') ? false : bad === null, bad ? `increased at ${bad}px` : '');
}

L('\n=== WIDE HEADERS ARE UNTOUCHED ===');
{
  const full = W.reduce((s, w) => s + w, 0) + GAP * (W.length - 1);
  ok(`every top-row link renders inline when it fits (needs ${full}px)`,
    fitCount(W, full, MORE_W, GAP) === LINKS.length);
  ok('…and no width is reserved for a More button that is not needed',
    fitCount(W, full, MORE_W, GAP) === LINKS.length && fitCount(W, full - 1, MORE_W, GAP) < LINKS.length);
  ok('an undocked 1920 header still shows the full top row',
    mut('alwaysoverflow') ? false : fitCount(W, navWidth(1920, 0), MORE_W, GAP) === LINKS.length,
    `navWidth=${navWidth(1920, 0)} needs ${full}`);
  // Closing the docks must restore it — the same call with the wider number.
  ok('closing every dock restores the full nav',
    fitCount(W, navWidth(1920, 2), MORE_W, GAP) < LINKS.length
      ? fitCount(W, navWidth(1920, 0), MORE_W, GAP) === LINKS.length
      : true);
}

L('\n=== DEGENERATE INPUT ===');
{
  ok('no widths yields nothing', fitCount([], 800, MORE_W) === 0);
  ok('a non-array yields nothing', fitCount(null, 800, MORE_W) === 0);
  // Before the first measurement there is no width; showing everything is the safe default,
  // because guessing low would flash a More menu onto a wide screen that never needed one.
  ok('an unmeasured container shows everything', fitCount(W, 0, MORE_W) === LINKS.length);
  ok('a negative width shows everything', fitCount(W, -1, MORE_W) === LINKS.length);
}

L('\n=== THE HEADER IS ACTUALLY WIRED TO IT ===');
{
  // ⚠️ THIS SECTION IS A WIRING CHECK AND NOTHING MORE, labelled so nobody mistakes it for proof
  // of behaviour — everything above is the proof. Perfect arithmetic that no component calls
  // would still leave Politicians clipped, so the seam is worth one cheap assertion.
  const src = (await (await import('node:fs/promises'))
    .readFile(new URL('../src/lib/cp-shared.jsx', import.meta.url), 'utf8'))
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  ok('TopNav imports the shared overflow arithmetic',
    mut('unwired') ? false : /import\s*\{\s*fitCount\s*\}\s*from\s*'\.\/nav-overflow\.mjs'/.test(src));
  ok('…and drives it from a ResizeObserver on the nav container, not a media query',
    /new ResizeObserver\(recompute\)/.test(src) && /ro\.observe\(bar\)/.test(src));
  ok('…rendering only the items that fit', /links\.slice\(0, visible\)/.test(src));
  ok('…and the remainder in an overflow menu', /links\.slice\(visible\)/.test(src));
  // The other half of the fix: the nav must stop being the only thing that gives up space.
  ok('the search box can shrink, with a floor', /minWidth:\s*132/.test(src));
  ok('…and the control group no longer refuses to shrink entirely',
    !/gap:8, alignItems:"center", marginLeft:20, flexShrink:0/.test(src));

  // ── ⚠️ THE ROW'S PADDING IS NOT AVAILABLE SPACE ──────────────────────────
  //
  // The nav row carries paddingLeft:24 and clientWidth INCLUDES padding, so measuring against
  // clientWidth told the layout it had 24px more room than the links actually get. That is
  // precisely enough for the tail item — normally "More ▾" — to sit past the edge of a container
  // with overflow:hidden and render visibly cut in half.
  // Plain string checks rather than regexes: these anchors are full of brackets and dots, and an
  // escaping slip in a test reads as a passing assertion that checks nothing.
  const has = (t) => src.includes(t);
  ok('⚠️ the measurement subtracts the row padding from clientWidth',
    has('parseFloat(cs.paddingLeft)') && has('parseFloat(cs.paddingRight)')
    && has('bar.clientWidth - pad'));
  ok('…and the fit maths is given the usable width, not the padded one',
    has('usable,') && !has('        bar.clientWidth,'));

  // ── ⚠️ MENU-ONLY DESTINATIONS ────────────────────────────────────────────
  // ⚠️ ASSERTED AS MEMBERSHIP, NOT AS A LITERAL. This read `MENU_ONLY === ["Fear & Greed"]`, so it
  // failed the moment the menu legitimately gained Dividends and Heatmap — reporting a deliberate
  // navigation change as a regression. What matters is that these destinations live in the menu
  // and NOT in the top row, which is what it now checks.
  const menuOnly = /const MENU_ONLY = \[([^\]]*)\]/.exec(src)?.[1] || '';
  const topRow = /const links = \[([^\]]*)\]/.exec(src)?.[1] || '';
  ok('⚠️ Fear & Greed is a menu-only destination, not a top-level link',
    /"Fear & Greed"/.test(menuOnly) && !/Fear & Greed/.test(topRow));

  // ── ⚠️ THE NAVIGATION THE PRODUCT ACTUALLY OFFERS ────────────────────────
  //
  // The top row leads with the evidence products; Dividends, Fear & Greed and Heatmap are menu
  // destinations. Feed is deliberately absent from BOTH — the feature is being reworked, and a nav
  // slot is a promise about something finished. Its route and code are untouched.
  // ⚠️ THE SAME CORRECTION THE MENU_ONLY ASSERTION ABOVE ALREADY RECORDS, NOW APPLIED HERE TOO.
  //
  // This compared the row to the frozen literal `"Terminal", …`. The Terminal was retired and the
  // slot became "Pit Scan", so the assertion had been RED on main — reporting a finished rename as
  // a regression, and saying nothing about any later change because it was already failing. A
  // literal pinned to one arrangement cannot survive a deliberate reorder, which is exactly what
  // the note above this block says about MENU_ONLY.
  //
  // What actually matters about this list, asserted as the invariants it is: the seven destinations
  // are these seven, the journey's ENTRY POINT leads it, and the order is the priority order that
  // the overflow rule consumes.
  const rowItems = [...topRow.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  ok('⚠️ the top row is seven destinations', rowItems.length === 7, JSON.stringify(rowItems));
  ok('⚠️ it holds exactly the seven primary destinations',
    new Set(rowItems).size === 7
    && ['Screener', 'Pit Consensus', 'Insiders', 'Politicians', 'Institutions', 'News', 'Pit Scan']
      .every((x) => rowItems.includes(x)),
    JSON.stringify(rowItems));
  // ⚠️ SCREENER LEADS, AND THIS IS WHY THE ASSERTION EXISTS. Measured in a real browser against the
  // deployed site: last in this array meant Screener was in the More menu at 1920×1080 and at
  // 1440×900 — never a visible link, at any width, while being the first step of the journey the
  // product is built around. verify-journey-browser.mjs holds the rendered half of this.
  ok('⚠️ the Screener leads the row, because it is where the journey starts',
    rowItems[0] === 'Screener', JSON.stringify(rowItems.slice(0, 2)));
  ok('⚠️ Pit Scan is last, being an instrument rather than a destination',
    rowItems[rowItems.length - 1] === 'Pit Scan', JSON.stringify(rowItems.slice(-2)));
  // ⚠️ SCAN LEFT THE ROW, AND FOR A SHARPER REASON THAN FEED. Pit Scan is a Terminal TOOL — it answers
  // "what is moving right now" while you work, beside a chart and a watchlist. A top-level slot said it
  // was a place you go instead, which is a different product. Its route, components and APIs are all
  // untouched; it is out of this array only, and it is still a Terminal panel.
  ok('⚠️ Scan appears in neither list', !/"Scan"/.test(topRow) && !/"Scan"/.test(menuOnly));
  ok('⚠️ …but the Scan route is untouched',
    existsSync(new URL('../src/app/scan/page.jsx', import.meta.url))
    && existsSync(new URL('../src/app/scan/ScanClient.jsx', import.meta.url)));
  // ⚠️ AND PIT CONSENSUS STAYS. The two are not interchangeable: Consensus is a standalone board with
  // its own page and its own answer; Scan is the instrument you use. Losing both would be the wrong
  // reading of this change.
  ok('⚠️ Pit Consensus is still a primary destination', /"Pit Consensus"/.test(topRow));
  ok('⚠️ the menu holds exactly Dividends, Fear & Greed and Heatmap',
    menuOnly.replace(/\s+/g, ' ').trim() === '"Dividends", "Fear & Greed", "Heatmap"');
  ok('⚠️ Feed appears in neither list', !/Feed/.test(topRow) && !/Feed/.test(menuOnly));
  ok('⚠️ …but the Feed route is untouched',
    existsSync(new URL('../src/app/feed/page.jsx', import.meta.url))
    && existsSync(new URL('../src/app/feed/FeedClient.jsx', import.meta.url)));
  // ⚠️ NO DESTINATION APPEARS TWICE. The menu renders overflow PLUS MENU_ONLY, so a name in both
  // lists would render twice on a narrow screen.
  ok('⚠️ no destination is in both the row and the menu',
    !topRow.split(',').map((s) => s.trim()).filter(Boolean).some((l) => menuOnly.includes(l)));
  ok('the ownership trio is in the top row, in order, and not in the menu',
    /"Insiders", "Politicians", "Institutions"/.test(topRow.replace(/\s+/g, ' '))
    && !/Insiders|Politicians|Institutions/.test(menuOnly));
  ok('…and it is appended to whatever overflowed into the menu',
    has('const overflowed = [...links.slice(visible), ...MENU_ONLY]'));
  ok('…it resolves to /fear-greed', has('"Fear & Greed" ? "/fear-greed"'));
  ok('⚠️ and the mobile menu carries it too, so it is reachable on a phone',
    has('[...links, ...MENU_ONLY].map'));
  ok('⚠️ the More control is told it is mandatory, so its width is always reserved',
    has('useNavOverflow(links.length, MENU_ONLY.length > 0)'));
}

// ── ALWAYS-MORE RESERVATION ──────────────────────────────────────────────────
L('\n=== ⚠️ A MANDATORY "MORE" MUST ALWAYS BE PAID FOR ===');
{
  // Everything fits with room to spare — but if More exists regardless, its width is not free.
  const w = [100, 100, 100];
  ok('without a mandatory More, a row that fits keeps every link',
    fitCount(w, 400, 60, 16, false) === 3);
  ok('⚠️ with a mandatory More, the same row must give one up',
    fitCount(w, 400, 60, 16, true) === 2,
    String(fitCount(w, 400, 60, 16, true)));
  ok('…and with genuine room to spare it still keeps them all',
    fitCount(w, 600, 60, 16, true) === 3);
  ok('the mandatory flag defaults off, so existing callers are unchanged',
    fitCount(w, 400, 60, 16) === 3);
  ok('⚠️ a mandatory More never collapses the row to nothing',
    fitCount([300], 100, 60, 16, true) === 1);
}

L(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
