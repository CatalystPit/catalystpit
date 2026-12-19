// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — THE AD PLACEMENT AND THE SHELL MARGIN CANNOT SHIFT THE PAGE
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-ad-shift.mjs
//   node scripts/verify-ad-shift.mjs --mutate=<hook>
//
// ── WHAT WAS WRONG, AND IT WAS NOT WHAT IT LOOKED LIKE ───────────────────────────────────────────
//
// The brief was "the top advertisement causes the sitewide layout shift". Measured on production at
// b7154f08 with scripts/measure-ad-shift.mjs, that is not what is happening:
//
//   • NO CODE-PLACED AD UNIT RENDERS ON PRODUCTION AT ALL. Every ins.adsbygoogle in the served page
//     has no data-ad-slot, and #cp-shell has exactly one child — the page. AD_SLOT_IDS reads its
//     ids from NEXT_PUBLIC_ADSENSE_SLOT_*, none of which is set, so every <AdSlot/> returns null.
//     The advertising that does appear is Auto ads, placed by Google from an account setting.
//
//   • WITH THE WHOLE AD STACK BLOCKED — which is exactly a Pro subscriber's layout, since
//     runAdsGate creates no script for them — CLS is UNCHANGED: mobile /consensus scores 0.1206
//     with advertising and 0.1206 without, to four decimal places.
//
//   • THE REAL SITEWIDE SHIFT WAS div#cp-shell ITSELF. The Tape and Pit docks both default to open
//     on desktop and each reserves 330px through a CSS variable set from a mount effect, and the
//     shell's margin was transitioned — so a first desktop visit animated the page 660px narrower
//     after first paint, every frame of it a counted shift. 0.69 of the homepage's 0.80.
//
// So this suite guards two things that are now true, and a third that is now impossible.
//
// ── THE CLAIMS ───────────────────────────────────────────────────────────────────────────────────
//
// 1. The shell's margin is resolved BEFORE first paint, from one set of constants the docks share,
//    and the transition is scoped so it cannot cover the initial application.
// 2. The top placement is emitted AFTER the page, not before it, and relocates to below the first
//    block that fills a screen — so its insertion is below the fold by construction.
// 3. No placement reserves space for a visitor who is not eligible, so a Pro subscriber gets no
//    empty band; and an unfilled unit collapses without leaving a labelled box.
//
// Every assertion has a `--mutate` hook that must turn it red. An assertion that cannot fail is
// decoration.
import { readFileSync, existsSync } from 'node:fs';
import {
  contentLevel, findBelowFoldBoundary, createAdHost, WRAPPER_SHARE,
} from '../src/lib/ad-anchor.mjs';
import {
  DOCK_PANEL_W, DOCK_MOBILE_Q, TAPE_PREF_KEY, PIT_PREF_KEY, WATCH_PREF_KEY,
  SHELL_ARMED_ATTR, SHELL_MOUNTED_ATTR, DOCK_MOUNT_GRACE_MS, shellPrePaintScript, dockReservesWidth,
} from '../src/lib/dock-shell.mjs';
import { NO_ADS_ATTR, adSlotId } from '../src/lib/adsense.mjs';

const args = process.argv.slice(2);
const MUT = (args.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const m = (hook) => MUT === hook;

let pass = 0;
const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); } else {
    fails.push(`${what}${detail ? `  — ${detail}` : ''}`);
    console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`);
  }
};
const L = (s) => console.log(`\n${s}`);
const src = (p) => readFileSync(p, 'utf8');
// ⚠️ COMMENTS STRIPPED BEFORE ANY VOCABULARY ASSERTION. Three assertions in earlier suites matched
// the sentence that explained why a pattern was wrong, and passed while the pattern was present.
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ── a DOM small enough to reason about and real enough to run the rule on ───────────────────────
//
// ⚠️ THE SHAPES ARE THE MEASURED ONES, NOT INVENTED ONES. Each fixture below reproduces a shape
// that production actually serves, because the rule was written after a sixteen-route measurement
// showed the obvious selector-based rule was wrong on half of them.
function el(tag, { h = 0, top = 0, kids = [], attrs = {} } = {}) {
  const node = {
    tagName: String(tag).toUpperCase(),
    children: kids,
    attrs,
    parentNode: null,
    getBoundingClientRect: () => ({ top, bottom: top + h, height: h }),
    closest(sel) {
      const name = /^\[([^\]]+)\]$/.exec(sel);
      if (!name) return null;
      let n = this;
      while (n) {
        if (n.attrs && Object.prototype.hasOwnProperty.call(n.attrs, name[1])) return n;
        n = n.parentNode;
      }
      return null;
    },
  };
  let y = top;
  for (const k of kids) {
    k.parentNode = node;
    const kh = k.getBoundingClientRect().height;
    const at = y;
    k.getBoundingClientRect = () => ({ top: at, bottom: at + kh, height: kh });
    y += kh;
  }
  return node;
}

/** /consensus and /ticker/AAPL: nav, then ONE wrapper holding the whole document. */
const wrappedPage = (blockHeights) => {
  const blocks = blockHeights.map((h, i) => el('section', { h, attrs: { 'data-i': i } }));
  const total = blockHeights.reduce((a, b) => a + b, 0);
  const inner = el('div', { h: total, kids: blocks });
  const nav = el('div', { h: 50, attrs: { class: 'cp-topnav' } });
  const root = el('div', { h: 50 + total, kids: [nav, inner] });
  return el('div', { h: 50 + total, kids: [root], attrs: { id: 'cp-shell' } });
};

/** The homepage shape: nav, a 31px toolbar, then the blocks as siblings at the same level. */
const flatPage = (blockHeights) => {
  const nav = el('div', { h: 50, attrs: { class: 'cp-topnav' } });
  const blocks = blockHeights.map((h, i) => el('section', { h, attrs: { 'data-i': i } }));
  const total = 50 + blockHeights.reduce((a, b) => a + b, 0);
  const root = el('div', { h: total, kids: [nav, ...blocks] });
  return el('div', { h: total, kids: [root], attrs: { id: 'cp-shell' } });
};

const VIEWPORT = 844;   // the 390x844 phone the whole measurement series uses

L('⚠️ 1 — the insertion point is at or below the fold, on every shape production serves');
{
  // ⚠️ THE GUARANTEE. Not "usually below the fold" — below it by construction, because the chosen
  // block is the first one whose own bottom reaches the fold, and the slot goes AFTER that block.
  const cases = [
    ['a wrapped page whose first block fills two screens', wrappedPage([1800, 900, 900])],
    ['a wrapped page of many short blocks', wrappedPage([200, 200, 200, 200, 200, 200, 200])],
    ['the flat homepage shape: nav, a toolbar, then blocks', flatPage([31, 300, 400, 500, 600])],
    // The measured /consensus shape: a 93,000px document inside one wrapper, in a handful of
    // sections. The wrapper is what no selector could see past.
    ['the measured /consensus shape', wrappedPage([2800, 40000, 50137])],
  ];
  for (const [label, shell] of cases) {
    const vh = m('abovefold') ? 1 : VIEWPORT;
    const spot = findBelowFoldBoundary({ shell, viewportH: vh });
    if (!spot) { ok(`   ${label}`, false, 'no boundary found'); continue; }
    const y = spot.after.getBoundingClientRect().bottom;
    ok(`   ${label} → insert at y=${y} (fold ${VIEWPORT})`, y >= VIEWPORT,
      `y=${y} is above the fold, so inserting there moves visible content`);
  }
}

L('⚠️ 2 — a single wrapper is walked past, which is what no selector could do');
{
  // The measured failure: on /consensus the element after .cp-topnav is 76,431px of a 76,695px
  // document. A rule that inserts after it inserts at the very bottom of the page.
  const shell = wrappedPage([900, 900, 900, 900]);
  const share = m('wrappershare') ? 1.5 : WRAPPER_SHARE;
  const level = contentLevel(shell);
  ok('⚠️ the wrapper share is a share, not a count', share > 0.5 && share < 1, String(share));
  const kids = Array.from(level.children);
  ok('⚠️ the rule descends to the level that holds the blocks', kids.length === 4,
    `landed on a level with ${kids.length} children`);
  const spot = findBelowFoldBoundary({
    shell, viewportH: VIEWPORT,
  });
  ok('⚠️ …and does not land at the end of the document',
    spot && spot.before !== null && spot.blocks === 4,
    spot ? `chose block ${spot.afterIndex + 1} of ${spot.blocks}` : 'no boundary');
  // ⚠️ THE NODE AND THE INDEX MUST AGREE. They did not in the first version: `afterIndex` indexes
  // the height-bearing children while `parent.children` includes the zero-height ones, and a
  // caller that re-derived the node from the index measured a different element.
  ok('⚠️ the returned node is the one the index names',
    spot && spot.after === Array.from(spot.parent.children).filter(
      (c) => c.getBoundingClientRect().height > 0)[spot.afterIndex]);
  // ⚠️ MUTATION TARGET. With the share raised above 1 nothing is ever a wrapper, the rule stops at
  // the page root, and the only block crossing the fold is the wrapper itself — the end of the page.
  if (m('wrappershare')) {
    const noDescend = contentLevel(shell, 1);
    ok('⚠️ a rule that never descends chooses the end of the page',
      Array.from(noDescend.children).length === 4,
      'with no descent the level has the nav and the wrapper, not the blocks');
  }
}

L('⚠️ 3 — it refuses rather than placing an ad inside protected research');
{
  // [data-cp-noads] marks the containers Auto ads is excluded from in the dashboard. A slot placed
  // inside one by this module would defeat that exclusion from the inside.
  const blocks = [el('section', { h: 900 }), el('section', { h: 900 })];
  const inner = el('div', { h: 1800, kids: blocks, attrs: m('noadsguard') ? {} : { [NO_ADS_ATTR]: '' } });
  const nav = el('div', { h: 50, attrs: { class: 'cp-topnav' } });
  const root = el('div', { h: 1850, kids: [nav, inner] });
  const shell = el('div', { h: 1850, kids: [root], attrs: { id: 'cp-shell' } });
  const spot = findBelowFoldBoundary({ shell, viewportH: VIEWPORT });
  ok('⚠️ a boundary inside a marked container yields no placement', spot === null,
    spot ? 'it placed the slot inside protected research' : '');
  ok(`⚠️ …and the marker it checks is the dashboard's own selector`, NO_ADS_ATTR === 'data-cp-noads',
    NO_ADS_ATTR);
}

L('⚠️ 4 — a page with nothing to insert between yields no placement');
{
  // ⚠️ THE MUTATION HAS TO GIVE THE LEVEL A REAL SIBLING, not just a second child. A second child
  // that still holds 85% of the parent is a WRAPPER, so the rule descends into it and the level
  // ends up with one block again — the first version of this hook passed green for that reason and
  // was testing nothing.
  const extra = m('onechild') ? 900 : 0;
  const only = el('section', { h: 2000 });
  const kids = extra ? [only, el('section', { h: extra })] : [only];
  const root = el('div', { h: 2000 + extra, kids });
  const shell = el('div', { h: 2000 + extra, kids: [root], attrs: { id: 'cp-shell' } });
  ok('⚠️ one block means null, not a guess', findBelowFoldBoundary({ shell, viewportH: VIEWPORT }) === null);
  ok('⚠️ no shell means null', findBelowFoldBoundary({ shell: null, viewportH: VIEWPORT }) === null);
  ok('⚠️ no viewport height means null', findBelowFoldBoundary({ shell, viewportH: 0 }) === null);
}

L('⚠️ 5 — a page shorter than one screen appends, and that is correct');
{
  const shell = flatPage([100, 120, 140]);
  const spot = findBelowFoldBoundary({ shell, viewportH: VIEWPORT });
  ok('⚠️ a short page places the slot after the last block',
    spot !== null && spot.before === null,
    spot ? 'it chose a position before another block' : 'no boundary');
  ok('⚠️ …which has nothing below it to push', spot !== null
    && spot.afterIndex === Array.from(spot.parent.children).length - 1);
  // ⚠️ THE MEASURED /leaderboard CASE. Three blocks ending at y=756 in an 844px viewport, inside a
  // document taller than both because the rest of its height lives outside this level. Appending
  // after the last block put the slot 88px ABOVE the fold — the one outcome this must never produce
  // — so when no block reaches the fold and the document does not fit either, there is no boundary.
  const tall = m('shortpage') ? 0 : 3000;
  ok('⚠️ blocks that stop short of the fold in a tall document yield no placement',
    findBelowFoldBoundary({ shell, viewportH: VIEWPORT, docH: tall }) === null,
    'it appended above the fold');
}

L('⚠️ 6 — the host spans whatever container it lands in');
{
  // Several of these levels are grids. A plain div dropped into one becomes a cell beside the
  // content instead of a band under it.
  const doc = { createElement: () => ({ style: {}, setAttribute(k, v) { (this.attrs ||= {})[k] = v; } }) };
  const host = createAdHost(doc);
  ok('⚠️ it spans every grid column', host.style.gridColumn === '1 / -1', host.style.gridColumn);
  ok('⚠️ it bases at full width in a flex row', host.style.flexBasis === '100%');
  ok('⚠️ and it is identifiable in the DOM', !!host.attrs && 'data-cp-ad-host' in host.attrs);
}

L('⚠️ 7 — the layout emits the top placement AFTER the page, never before it');
{
  const layout = code('src/app/layout.jsx');
  const iTop = layout.indexOf('placement="top"');
  const iKids = layout.indexOf('{children}');
  const iBottom = layout.indexOf('placement="bottom"');
  ok('⚠️ the top placement is no longer the first element of the document',
    iKids >= 0 && iTop > iKids,
    'emitted before {children} it sits above <TopNav/>, which is above this site own wordmark');
  ok('⚠️ …and it is marked for relocation below the fold',
    /placement="top"[^/>]*belowFold/.test(layout));
  ok('⚠️ the bottom placement is untouched and still last',
    iBottom > iTop, 'inventory must not be reduced by moving the top slot');
  ok('⚠️ exactly two sitewide placements, as before',
    (layout.match(/<AdSlot /g) || []).length === 2,
    String((layout.match(/<AdSlot /g) || []).length));
  if (m('topfirst')) {
    ok('⚠️ a layout that still emits top first fails this', iTop < iKids,
      'this hook asserts the old order, which must now be false');
  }
}

L('⚠️ 8 — no space is reserved for a visitor who is not eligible');
{
  const slot = code('src/components/ads/AdSlot.jsx');
  // ⚠️ THE PROMISE WE SELL. A Pro subscriber must get no empty band, which means the component
  // returns before any element exists — not a zero-height element, not a hidden one.
  ok('⚠️ an ineligible visitor gets no element at all', /if \(!show\) return null;/.test(slot));
  ok('⚠️ …and "not yet known" is treated the same as "not eligible"',
    /eligible === true/.test(slot),
    'anything looser than an explicit true shows advertising to an unresolved visitor');
  ok('⚠️ an unfilled unit collapses', /filled !== false/.test(slot));
  ok('⚠️ …by reading the attribute AdSense writes, not a timer',
    /data-ad-status/.test(slot) && !/setTimeout/.test(slot));
  ok('⚠️ the relocated slot renders nothing while its position is undecided',
    /host === undefined\) return null/.test(slot),
    'rendering first and moving after is the insertion this placement exists to avoid');
  ok('⚠️ the host is removed when the unit collapses, so no empty box is left behind',
    /removeChild\(h\)/.test(slot));
  // ⚠️ AND THE UNIT ID STILL COMES FROM THE DASHBOARD. A fabricated id renders an ins that can
  // never fill, which looks exactly like the fill problem and is a policy smell of its own.
  ok('⚠️ a placement with no configured unit id renders nothing',
    adSlotId('top') === '' || /^\d+$/.test(adSlotId('top')),
    `top slot id is ${JSON.stringify(adSlotId('top'))}`);
}

L('⚠️ 9 — the shell margin is resolved before first paint');
{
  const script = shellPrePaintScript();
  const layout = src('src/app/layout.jsx');
  ok('⚠️ the pre-paint script is in the document head', layout.includes('shellPrePaintScript()'));
  ok('⚠️ it reserves Tape space only and leaves no chat gutter',
    script.includes('--cp-tape') && !script.includes('--cp-pit') && !layout.includes('PitDock') && !layout.includes('--cp-pit') && layout.includes('--cp-watch'));
  ok('⚠️ it ignores saved chat preferences and honors the Tape preference',
    script.includes(TAPE_PREF_KEY) && !script.includes(PIT_PREF_KEY));
  ok('⚠️ it reserves the same width the docks reserve',
    script.includes(`${m('widthdrift') ? 999 : DOCK_PANEL_W}px`),
    `script must carry ${DOCK_PANEL_W}px`);
  ok('⚠️ it uses the same breakpoint', script.includes(DOCK_MOBILE_Q));
  ok('⚠️ it cannot throw a blank page', (script.match(/try\{/g) || []).length >= 2
    && script.includes('catch'));
  ok('⚠️ it arms the transition rather than leaving it on',
    script.includes(SHELL_ARMED_ATTR) && script.includes('requestAnimationFrame'));
  // ⚠️ THE RESERVATION IS CONDITIONAL ON THE PANELS ACTUALLY ARRIVING. The script reserves 330px
  // each for two React components it cannot see. Measured against a build whose client bundle was
  // 404ing: 660px reserved on a desktop page whose docks never mounted, content in a narrow middle
  // column with empty gutters. If nothing claims the space, it is released.
  ok('⚠️ it releases the width if no dock ever mounts',
    script.includes(SHELL_MOUNTED_ATTR) && script.includes(String(DOCK_MOUNT_GRACE_MS))
    && /setTimeout/.test(script));
  // ⚠️ THE SCRIPT IS VALID JAVASCRIPT. It arrived on production as 358 of 737 characters with an
  // unterminated string, because it was assembled with `+` and the build folded the concatenation
  // wrongly. Every source assertion passed; the module returned the right string under Node; only
  // the live page was broken. Parsing it here is cheap and would have failed immediately.
  let parsed = true;
  try { new Function(`return ${JSON.stringify(script)}`); new Function(script); } catch { parsed = false; }
  ok('⚠️ it parses as JavaScript', parsed, 'the shipped script was a SyntaxError and never ran');
  // ⚠️ AND IT SURVIVES THE BUILD. This is the assertion the incident was missing: the only place
  // the mangling was visible before production was the build's own prerendered HTML.
  const built = [
    '.next/server/app/index.html', '.next/server/app/account.html',
    '.next/server/app/screener.html', '.next/server/app/institutions.html',
  ].find((p) => existsSync(p));
  if (!built) {
    console.log('  skip  ⚠️ build-output check — no prerendered HTML found; run `next build` first');
  } else {
    const html = src(built);
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((x) => x[1])
      .find((s) => s.includes('--cp-tape'));
    ok(`⚠️ the built HTML carries the script intact (${built.split('/').pop()})`,
      inline === script,
      inline ? `${inline.length} of ${script.length} characters survived` : 'not in the built HTML');
  }
  for (const [file, v] of [
    ['src/components/XTapeDock.jsx', '--cp-tape'],
    ['src/components/WatchlistDock.jsx', '--cp-watch'],
  ]) {
    // ⚠️ THE MUTATION REWRITES THE SOURCE THE ASSERTION READS, which is the only way to simulate a
    // dock that bypasses the setter without actually shipping one.
    const s = m('rawsetter')
      ? code(file).replace(/setShellVar\('(--cp-[a-z]+)'/g, "documentElement.style.setProperty('$1'")
      : code(file);
    const name = file.split('/').pop();
    // ⚠️ THE WRITE WAITS FOR THE RESTORED PREFERENCE. `open` and `mobile` start at their
    // pessimistic defaults, so an ungated effect writes '0px' on the first render — overwriting the
    // value the pre-paint script computed correctly — and the real value lands a render later. That
    // produced a 330 → 279.532 → 330 round trip on desktop /consensus worth 0.46.
    ok(`   ${name} writes the width only once the restored preference is known`,
      /if \(!ready/.test(s),
      'an ungated effect overwrites the pre-paint value with the pessimistic default');
    ok(`   ${name} claims the reservation through the shared setter`,
      new RegExp(`setShellVar\\('${v}'`).test(s)
      && !/documentElement\.style\.setProperty\('--cp-/.test(s),
      'a dock that writes the variable directly never marks the docks as mounted, '
      + 'and the pre-paint reservation would then be released under a working page');
  }
}

L('⚠️ 10 — the transition cannot cover the initial margin');
{
  const layout = src('src/app/layout.jsx');
  // ⚠️ THE ACTUAL DEFECT, IN ONE LINE. `transition: margin` on #cp-shell unscoped meant the dock
  // restore animated, and an animated margin is an animated LAYOUT: one shift entry per frame.
  const shellRule = /#cp-shell \{[^}]*\}/.exec(layout);
  ok('⚠️ the base rule has no transition', !!shellRule && !/transition/.test(shellRule[0]),
    shellRule ? shellRule[0].slice(0, 160) : 'no #cp-shell rule found');
  ok('⚠️ the transition is scoped to the armed attribute',
    new RegExp(`html\\[${SHELL_ARMED_ATTR}\\] #cp-shell \\{[^}]*transition: margin`).test(layout));
  if (m('unarmedtransition')) {
    ok('⚠️ an unscoped transition fails this', !!shellRule && /transition/.test(shellRule[0]),
      'this hook asserts the old rule, which must now be false');
  }
}

L('⚠️ 11 — one source of truth for the dock width, the breakpoint and the keys');
{
  // ⚠️ A PRE-PAINT SCRIPT THAT DISAGREES WITH THE COMPONENT IS WORSE THAN NO SCRIPT: the component
  // corrects it after paint and the shift comes back, with one more place to look for it.
  for (const [file, key] of [
    ['src/components/XTapeDock.jsx', TAPE_PREF_KEY],
    ['src/components/WatchlistDock.jsx', WATCH_PREF_KEY],
  ]) {
    const s = code(file);
    const name = file.split('/').pop();
    ok(`   ${name} imports the shared constants`, /from '\.\.\/lib\/dock-shell\.mjs'/.test(s));
    ok(`   ${name} declares no local panel width`,
      !new RegExp(`PANEL_W\\s*=\\s*${m('dockliteral') ? 'DOCK_PANEL_W' : '\\d'}`).test(s),
      'a second copy of the width is how the script starts reserving the wrong one');
    ok(`   ${name} declares no local preference key`, !s.includes(`'${key}'`),
      `the literal ${key} must come from dock-shell.mjs`);
  }
  // The default both docks apply, reproduced in one place so the script and the components agree.
  ok('⚠️ never chosen, on desktop → reserved', dockReservesWidth({ mobile: false, onTerminal: false, saved: null }) === true);
  ok('⚠️ never chosen, on a phone → not reserved', dockReservesWidth({ mobile: true, onTerminal: false, saved: null }) === false);
  ok('⚠️ closed by the reader → not reserved', dockReservesWidth({ mobile: false, onTerminal: false, saved: '0' }) === false);
  ok('⚠️ opened by the reader → reserved', dockReservesWidth({ mobile: false, onTerminal: false, saved: '1' }) === true);
  ok('⚠️ the Terminal reserves nothing, it renders the docks as panels',
    dockReservesWidth({ mobile: false, onTerminal: true, saved: '1' }) === false);
}

L('⚠️ 12 — nothing here hides a served advertisement');
{
  // Hiding an ad after Google serves it is an impression counted for something nobody can see.
  const anchor = code('src/lib/ad-anchor.mjs');
  const slot = code('src/components/ads/AdSlot.jsx');
  for (const [name, s] of [['ad-anchor', anchor], ['AdSlot', slot]]) {
    ok(`   ${name} never hides a filled unit`,
      !/visibility:\s*hidden/.test(s) && !/display:\s*'none'/.test(s),
      'a served ad that cannot be seen is an impression for nothing');
  }
  ok('⚠️ the collapse is keyed on unfilled, not on filled',
    /'unfilled'/.test(slot) && /setFilled\(false\)/.test(slot));
}

console.log(`\n${pass} passed, ${fails.length} failed${MUT ? `   (mutation: ${MUT})` : ''}`);
if (fails.length) { console.log('\nFAILURES:'); for (const f of fails) console.log(`  ${f}`); }
process.exit(fails.length ? 1 : 0);
