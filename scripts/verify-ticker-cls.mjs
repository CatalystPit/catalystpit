// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — THE TICKER TEMPLATE'S FIRST PAINT IS ITS FINAL LAYOUT
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-ticker-cls.mjs
//   node scripts/verify-ticker-cls.mjs --mutate=<hook>
//
// WHAT WAS WRONG, MEASURED ON PRODUCTION AT 7ec265ad (/ticker/AAPL, real Chrome):
//
//   desktop 1440x900   CLS 0.1660   of which ConsensusPanel 0.1485, NextEarningsLine ~0.001
//   mobile  390x844    CLS 0.6042   of which ConsensusPanel 0.5574, NextEarningsLine 0.0425
//
// Both are the same defect. The identity card is the first block on the page, and two pieces of it
// arrived after it had already been painted — so the card grew (+557px desktop, +798px mobile) and
// pushed every visible block down. ConsensusPanel fetched its own data, which meant the request
// could not start until the panel mounted, which could not happen until /api/ticker had resolved:
// the request was serialised behind the page's slowest fetch for no reason.
//
// ⚠️ THE TREE SWAP WAS NOT THE CAUSE, and that matters because it is the obvious suspect.
// TickerBody renders TickerSeoShell while loading and ValidView after, which replaces the whole
// subtree — but a NEW node has no previousRect, so a replacement is not a layout-shift source.
// Measured: the swap at 741ms (desktop) / 1424ms (mobile) scored ~0. The chart block likewise held
// 598px from the swap to the end of the load. Fixing either would have measured as no change.
//
// ⚠️ NO HEIGHT IS RESERVED AND NO SKELETON IS GUESSED, on purpose. The panel's height is
// data-dependent (557px desktop, 798px mobile, and it does not render at all for a symbol with no
// evidence), so a reserved band would leave a gap on most symbols and an empty labelled box on the
// rest — the same trap as the ad placement at 0b187dfb. Order of arrival is what is fixed here, not
// size.
//
// Every assertion below has a `--mutate` hook that must turn it red. An assertion that cannot fail
// is decoration, and this repository has shipped four of those.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const MUT = (args.find((a) => a.startsWith('--mutate=')) || '').slice(9);

let pass = 0;
const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); } else {
    fails.push(`${what}${detail ? `  — ${detail}` : ''}`);
    console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`);
  }
};
const L = (s) => console.log(`\n${s}`);

const TICKER = 'src/app/ticker/[symbol]/TickerPage.jsx';
const PANEL = 'src/components/ConsensusPanel.jsx';

// ⚠️ THE MUTATION REWRITES THE SOURCE THE ASSERTION READS. A hook that flips a flag the assertion
// does not consult tests nothing — `rawsetter` in verify-ad-shift shipped that way and had to be
// rewritten. Each of these puts the defect back into the text.
const MUTATIONS = {
  panelprop: [PANEL, 'function ConsensusPanel({ symbol, consensus })', 'function ConsensusPanel({ symbol })'],
  providedtruthy: [PANEL, 'const provided = consensus !== undefined;', 'const provided = !!consensus;'],
  alwaysfetch: [PANEL, 'if (provided || !symbol) return undefined;', 'if (!symbol) return undefined;'],
  nofallback: [PANEL, 'const data = provided ? consensus : fetched;', 'const data = consensus;'],
  emptybox: [PANEL, 'if (failed || !data || data.error) return null;', 'if (failed || data?.error) return null;'],
  reserve: [PANEL, "borderRadius: 10, overflow: 'hidden' }}", "borderRadius: 10, overflow: 'hidden', minHeight: 560 }}"],
  panelfetchonly: [TICKER, 'const r = await fetch(`/api/consensus?ticker=${encodeURIComponent(symbol)}`, { signal: gate.signal });', 'const r = await fetch(`/api/nothing`);'],
  gatetickeronly: [TICKER, 'if (loading || earnings == null || consensus === undefined) return <TickerSeoShell', 'if (loading) return <TickerSeoShell'],
  gatenull: [TICKER, 'consensus === undefined) return <TickerSeoShell', '!consensus) return <TickerSeoShell'],
  // ⚠️ A REORDER AND A MOVE CANNOT BE WRITTEN AS from/to TEXT, so these two are functions. A hook
  // that cannot reproduce the original defect is not guarding anything.
  errorafter: (t) => {
    const lines = t.split('\n');
    const e = lines.findIndex((l) => l.includes('Failed to load {symbol}: {error}'));
    const g = lines.findIndex((l) => l.includes('consensus === undefined) return <TickerSeoShell'));
    if (e < 0 || g < 0) return t;
    const [errLine] = lines.splice(e, 1);          // pull the failure check out…
    lines.splice(g, 0, errLine);                   // …and put it back behind the gate
    return lines.join('\n');
  },
  lateeffect: (t) => {
    const start = t.indexOf('    (async () => {\n      try {\n        const r = await fetch(`/api/consensus');
    if (start < 0) return t;
    const end = t.indexOf('\n    })();', start);
    if (end < 0) return t;
    const block = t.slice(start, end + '\n    })();'.length);
    const without = t.slice(0, start) + t.slice(end + '\n    })();'.length);
    // Put it in an effect of its own that waits on `data`, which is exactly the serialisation the
    // fix removed: the request cannot start until /api/ticker has resolved.
    const anchor = '  }, [symbol]);';
    const at = without.indexOf(anchor, start - 4000 > 0 ? start - 4000 : 0);
    if (at < 0) return t;
    const after = at + anchor.length;
    return `${without.slice(0, after)}\n\n  useEffect(() => {\n    if (!data) return;\n    let alive = true;\n${block}\n    return () => { alive = false; };\n  }, [symbol, data]);${without.slice(after)}`;
  },
  unbounded: [TICKER, 'const FIRST_PAINT_GATE_MS = 3000;', 'const FIRST_PAINT_GATE_MS = 90000;'],
  nosignal: [TICKER, 'setEarnings, { earnings: [] }, gate.signal);', 'setEarnings, { earnings: [] });'],
  abortall: [TICKER, 'grab(`/api/insiders?ticker=${encodeURIComponent(symbol)}`, setInsider);', 'grab(`/api/insiders?ticker=${encodeURIComponent(symbol)}`, setInsider, { trades: [] }, gate.signal);'],
  noclean: [TICKER, 'return () => { alive = false; clearTimeout(deadline); gate.abort(); };', 'return () => { alive = false; };'],
  nothread: [TICKER, '<Hero data={data} earnings={earnings} consensus={consensus} />', '<Hero data={data} earnings={earnings} />'],
  validviewdrop: [TICKER, 'short={short} consensus={consensus} />', 'short={short} />'],
  noreset: [TICKER, 'setShort(null); setConsensus(undefined);', 'setShort(null);'],
  blankshell: [TICKER, 'consensus === undefined) return <TickerSeoShell symbol={symbol} ssr={ssr} />;', 'consensus === undefined) return <div />;'],
};
// The function hooks above act on TickerPage; the array hooks name their own file.
const MUT_FILE = (hook) => (typeof MUTATIONS[hook] === 'function' ? TICKER : (MUTATIONS[hook] || [])[0]);

const raw = new Map();
// ⚠️ NORMALISED TO LF BEFORE ANYTHING READS IT. These sources are CRLF on disk (2,094 of them in
// TickerPage alone), so a hook written with \n silently matches nothing and the suite reports a
// stale hook rather than the defect it was meant to inject — which is how `lateeffect` first came
// back green. Nothing here compares bytes against a build artefact, so normalising costs nothing.
const load = (p) => {
  if (!raw.has(p)) raw.set(p, readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  let t = raw.get(p);
  const mu = MUTATIONS[MUT];
  if (mu && MUT_FILE(MUT) === p) {
    const before = t;
    if (typeof mu === 'function') {
      t = mu(t);
    } else {
      if (!t.includes(mu[1])) {
        console.log(`\n⚠️  mutation "${MUT}" did not apply — its target text is not in ${p}.`);
        console.log('    The hook is stale, which means the assertion it guards is unguarded.');
        process.exit(2);
      }
      t = t.replace(mu[1], mu[2]);
    }
    if (t === before) {
      console.log(`\n⚠️  mutation "${MUT}" did not apply — it left ${p} byte-identical.`);
      console.log('    The hook is stale, which means the assertion it guards is unguarded.');
      process.exit(2);
    }
  }
  return t;
};
// ⚠️ COMMENTS STRIPPED BEFORE ANY VOCABULARY ASSERTION. Three assertions in earlier suites matched
// the sentence explaining why a pattern was banned and passed while the pattern was present.
const code = (p) => load(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

if (MUT) console.log(`\n⚠️  MUTATION ACTIVE: ${MUT} — the assertion it guards MUST go red.`);

const panel = code(PANEL);
const ticker = code(TICKER);

// ── 1. the reading is handed in, so the panel cannot arrive late ────────────────────────────────
L('=== 1. the consensus reading is handed in, not fetched by the panel ===');

ok('the panel accepts a `consensus` prop',
  /function ConsensusPanel\(\{[^}]*\bconsensus\b[^}]*\}\)/.test(panel),
  'signature does not take it');

// ⚠️ EVALUATED, NOT PATTERN-MATCHED. The claim is "null counts as an answer"; a regex for the text
// `!== undefined` would pass for any spelling that happens to contain it and fail for an equivalent
// one. Pulling the expression out and running it over the truth table tests the claim.
const providedExpr = (/const provided = ([^;]+);/.exec(panel) || [])[1];
let providedFn = null;
try { providedFn = new Function('consensus', `return (${providedExpr});`); } catch { providedFn = null; }
ok('⚠️ a `null` reading counts as ANSWERED, not as still-loading',
  !!providedFn && providedFn(undefined) === false && providedFn(null) === true
    && providedFn({ agreement: 'x' }) === true,
  providedExpr ? `\`${providedExpr}\` → undefined:${providedFn && providedFn(undefined)} null:${providedFn && providedFn(null)}` : 'no `const provided =` found');

ok('a handed-in reading makes NO request of its own',
  /if \(provided \|\| !symbol\) return/.test(panel),
  'the effect fetches even when the caller already resolved it');

ok('the panel still fetches for itself when nobody hands it one',
  /const data = provided \? consensus : fetched;/.test(panel)
    && /api\/consensus\?ticker=/.test(panel),
  'the standalone path was removed');

// The no-empty-box rule, evaluated the same way.
const bailExpr = (/if \(((?:failed|!data|data\?\.error|data\.error| \|\| )+)\) return null;/.exec(panel) || [])[1];
let bailFn = null;
try { bailFn = new Function('failed', 'data', `return (${bailExpr});`); } catch { bailFn = null; }
// ⚠️ TRUTHINESS, NOT ===true. The condition is a `||` chain that yields whatever `data.error` holds,
// so a strict comparison would fail an expression that behaves exactly right. What is being tested
// is the branch React takes, and React takes it on truthiness.
const bails = (f, d) => !!(bailFn && bailFn(f, d));
ok('⚠️ nothing at all is rendered when there is no reading (no empty labelled box)',
  !!bailFn && bails(false, null) && bails(false, undefined)
    && bails(true, { a: 1 }) && bails(false, { error: 'x' })
    && !bails(false, { agreement: 'mixed' }),
  bailExpr ? `\`${bailExpr}\`` : 'no early-return condition found');

// ── 2. nothing is reserved, because the height is not knowable ──────────────────────────────────
L('=== 2. no reserved band and no guessed skeleton ===');

// ⚠️ THE WHOLE COMPONENT, NOT THE FIRST STYLE OBJECT. The first version of this assertion pulled
// the container's style with /<div style={{([^}]*)}}/ and scanned that — but the style contains
// `${C.border}`, so the capture stopped at that brace, several properties short of the end. It
// passed with `minHeight: 560` sitting in the very object it claimed to be reading. The claim is
// that NOTHING here reserves height, so the subject is the file.
ok('⚠️ the panel reserves no minimum height anywhere',
  !/minHeight|min-height/.test(panel),
  `it sets one: ${(/.*(minHeight|min-height).*/.exec(panel) || [''])[0].trim().slice(0, 100)}`);

const consensusSlot = (/<div><ConsensusPanel[^>]*\/><\/div>/.exec(ticker) || [''])[0];
ok('the slot that holds it reserves no height either',
  !!consensusSlot && !/minHeight|height|Skel/.test(consensusSlot),
  consensusSlot || 'the slot was not found at all');

// ── 3. the request starts with the others, at t=0 ───────────────────────────────────────────────
L('=== 3. the request starts at t=0, alongside the rest ===');

ok('the ticker template is what fetches /api/consensus now',
  /api\/consensus\?ticker=/.test(ticker),
  'nothing in TickerPage requests it, so the panel is back to fetching late');

// The claim is "same effect as the other four", which is what makes it start at t=0 rather than
// after a dependency resolves. Measured by position: it has to sit between the sibling grabs and
// that effect's cleanup.
const effect = (/setInsider\(null\); setGov\(null\);[\s\S]*?\}, \[symbol\]\);/.exec(ticker) || [''])[0];
ok('⚠️ it is fired from the SAME effect as the other four fetches',
  effect.includes('/api/consensus?ticker=') && effect.includes('/api/insiders?ticker='),
  'it lives in a later effect, so it starts only once something else has resolved');

ok('it is not fetched twice (once here and once in the panel)',
  (ticker.match(/api\/consensus\?ticker=/g) || []).length === 1
    && (panel.match(/api\/consensus\?ticker=/g) || []).length === 1,
  'more than one live call site');

// ── 4. the gate: the identity card is complete before it is painted ────────────────────────────
L('=== 4. the first paint waits for everything the identity card shows ===');

const gate = (/if \((loading[^)]*)\) return <TickerSeoShell/.exec(ticker) || [])[1];
let gateFn = null;
try { gateFn = new Function('loading', 'earnings', 'consensus', `return (${gate});`); } catch { gateFn = null; }

ok('⚠️ the gate holds for the ticker data, the earnings line AND the consensus reading',
  !!gateFn
    && gateFn(true, null, undefined) === true
    && gateFn(false, null, { a: 1 }) === true          // earnings still in flight
    && gateFn(false, { earnings: [] }, undefined) === true  // consensus still in flight
    && gateFn(false, { earnings: [] }, null) === false      // settled with nothing → paint
    && gateFn(false, { earnings: [] }, { a: 1 }) === false,  // settled with a panel → paint
  gate ? `\`${gate}\`` : 'no gate found');

ok('⚠️ a settled-with-nothing reading does NOT hold the page',
  !!gateFn && gateFn(false, { earnings: [] }, null) === false,
  'null is treated as still-loading, so a symbol with no evidence never renders');

const errAt = ticker.indexOf('Failed to load {symbol}: {error}');
const gateAt = ticker.indexOf('consensus === undefined) return <TickerSeoShell');
ok('⚠️ a failed load is reported ahead of the gate, not after it',
  errAt > 0 && gateAt > 0 && errAt < gateAt,
  'behind the gate, a page whose data already failed waits out the deadline before admitting it');

ok('⚠️ the wait shows the server-rendered research, not a blank or a skeleton',
  /consensus === undefined\) return <TickerSeoShell symbol=\{symbol\} ssr=\{ssr\} \/>/.test(ticker),
  'the loading state is no longer the indexable shell');

// ── 5. the gate is bounded, so a hung endpoint cannot hold the page ────────────────────────────
L('=== 5. bounded: no endpoint can hold the first paint open ===');

const ms = Number((/const FIRST_PAINT_GATE_MS = (\d+);/.exec(ticker) || [])[1]);
ok('⚠️ the gate has a deadline, and it is a few seconds not a minute',
  Number.isFinite(ms) && ms >= 500 && ms <= 5000,
  `FIRST_PAINT_GATE_MS = ${ms}`);

ok('the deadline is actually wired to an abort',
  /const gate = new AbortController\(\);/.test(ticker)
    && /setTimeout\(\(\) => gate\.abort\(\), FIRST_PAINT_GATE_MS\)/.test(ticker),
  'the constant is declared but nothing aborts on it');

ok('both gating fetches carry the signal',
  /setEarnings, \{ earnings: \[\] \}, gate\.signal\)/.test(ticker)
    && /api\/consensus[^;]*\{ signal: gate\.signal \}/.test(ticker),
  'a gating fetch is unbounded, so it can hold the first paint for its full server timeout');

// ⚠️ AND THE OTHER THREE MUST NOT CARRY IT. They feed panels far below the fold and cost no layout
// shift; aborting them at the deadline would drop real research to fix a problem they do not cause.
const nonGating = ['insiders', 'politicians', 'short-interest'];
const abortedTooMuch = nonGating.filter((n) => {
  const call = new RegExp(`grab\\(\`/api/${n}\\?[^;]*;`).exec(ticker);
  return call && call[0].includes('gate.signal');
});
ok('⚠️ the three below-the-fold fetches are NOT aborted by it',
  abortedTooMuch.length === 0,
  `${abortedTooMuch.join(', ')} would lose research at the deadline`);

ok('the effect cleans up its timer and its controller',
  /clearTimeout\(deadline\); gate\.abort\(\);/.test(ticker),
  'a stale deadline fires into an unmounted tree');

// ── 6. the reading reaches the panel ───────────────────────────────────────────────────────────
L('=== 6. the reading is threaded through to the panel ===');

ok('ValidView takes it and hands it to Hero',
  /function ValidView\(\{[^}]*\bconsensus\b[^}]*\}\)/.test(ticker)
    && /<Hero [^>]*consensus=\{consensus\}/.test(ticker),
  'it stops at ValidView');

ok('Hero takes it and hands it to the panel',
  /function Hero\(\{[^}]*\bconsensus\b[^}]*\}\)/.test(ticker)
    && /<ConsensusPanel [^>]*consensus=\{consensus\}/.test(ticker),
  'it stops at Hero');

ok('TickerBody hands it to ValidView',
  /<ValidView [^>]*consensus=\{consensus\}/.test(ticker),
  'ValidView is rendered without it, so the panel falls back to fetching late');

ok('⚠️ it is reset to in-flight when the symbol changes',
  /setConsensus\(undefined\)/.test(ticker),
  'a client navigation to another ticker would paint the previous company\'s reading');

// ── 7. nothing was removed to achieve any of this ──────────────────────────────────────────────
L('=== 7. no research, chart or entitlement was removed ===');

ok('the panel still renders its per-family evidence',
  /families/.test(panel) && /reasons/.test(panel),
  'the evidence rows went missing');

ok('the chart is still rendered',
  /TickerPriceChart/.test(ticker),
  'the chart component is gone');

ok('the licensed-data notice on the chart is untouched',
  /Tiingo/.test(load(TICKER)),
  'the provenance comment on the chart block was removed');

ok('the SEO shell is still the loading state and still renders the ssr bundle',
  /<TickerSeoShell symbol=\{symbol\} ssr=\{ssr\} \/>/.test(ticker),
  'the indexable loading state was replaced');

ok('the research block still renders outside the Suspense boundary',
  /<TickerResearch symbol=\{String\(symbol\)\.toUpperCase\(\)\} ssr=\{ssr\} \/>/.test(ticker),
  'the always-present research block moved or went away');

ok('the Pro entitlement path is untouched',
  /usePro/.test(ticker),
  'the entitlement hook is gone from the template');

// ── report ─────────────────────────────────────────────────────────────────────────────────────
console.log(`\n${'='.repeat(84)}`);
console.log(`${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log('\nfailures:');
  for (const f of fails) console.log(`  - ${f}`);
}
if (MUT && !fails.length) {
  console.log(`\n⚠️  MUTATION "${MUT}" CHANGED NOTHING. The assertion it is supposed to guard`);
  console.log('    cannot fail, so it is not testing what it claims to test.');
  process.exit(3);
}
process.exit(fails.length && !MUT ? 1 : 0);
