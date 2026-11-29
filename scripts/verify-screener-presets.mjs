// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — A PRESET RETURNS STOCKS, AND EVERY FILTER IT NAMES IS REAL
// ═══════════════════════════════════════════════════════════════════════════
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-screener-presets.mjs
//
// ⚠️ TWO FAILURES THIS GUARDS, BOTH OF WHICH LOOK LIKE AN EMPTY RESULT RATHER THAN A BUG.
//
//   A DEAD KEY EMPTIES THE WHOLE PRESET. The API ignores a filter that is not `available`, but a
//   preset is a conjunction: name one key whose column is null for every row and the preset matches
//   nothing. The user reads "no stocks meet your criteria". Nine filters went dead in a single
//   afternoon when the fundamentals moved from the retired provider to SEC XBRL, so this is not
//   hypothetical.
//
//   A PRESET WITHOUT assetType IS NOT A STOCK SCREEN. 369 warrants, 236 units and 106 rights are in
//   the universe, and they are exactly the instruments that top a relative-volume sort. Before the
//   classification was restored there was no way to exclude them; now there is, and an equity preset
//   that does not use it is answering a different question from the one its name asks.
import { readFileSync } from 'node:fs';
import { FILTERS } from '../src/lib/screener-filters.js';
import { SECURITY_TYPES } from '../src/lib/market/security-type.mjs';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';

// The presets live in the client component; read them out of its source rather than importing JSX.
const src = readFileSync(new URL('../src/app/screener/ScreenerClient.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const block = /const PRESETS = \{([\s\S]*?)\n\};/.exec(src);

L('1. THE PRESET BLOCK PARSES');
ok('the PRESETS map was found', !!block);
const body = block ? block[1] : '';
// ⚠️ TO END OF LINE, NOT TO THE FIRST `}`. A preset's value contains nested condition objects —
// `{ ...EQUITY, roe: { min: 20 } }` — so a lazy `[^}]*` stops inside the first one and every key
// after it goes unchecked, which is the opposite of what this suite is for.
const entries = [...body.matchAll(/^\s*'([^']+)':\s*(\{.*\}),?\s*$/gm)].map((m) => ({ name: m[1], keys: m[2] }));
console.log(`  presets: ${entries.length}`);
ok('there are presets to check', entries.length >= 10, String(entries.length));

L('2. EVERY FILTER A PRESET NAMES IS OFFERED AND BACKED');
{
  const dead = [];
  const unknown = [];
  for (const e of entries) {
    // `...EQUITY` expands to assetType; count it explicitly.
    // ⚠️ ONLY KEYS WHOSE VALUE IS AN OBJECT. A condition is `{ eq: true }`, so matching every
    // `name:` collects `eq`, `min`, `max`, `op` and `pct` and reports them as unknown filters.
    const keys = [...e.keys.matchAll(/([a-zA-Z][a-zA-Z0-9]*)\s*:\s*\{/g)].map((m) => m[1]);
    if (/\.\.\.EQUITY/.test(e.keys)) keys.push('assetType');
    for (const k of keys) {
      if (!FILTERS[k]) { unknown.push(`${e.name}:${k}`); continue; }
      if (!FILTERS[k].available) dead.push(`${e.name}:${k}`);
    }
  }
  ok('⚠️ no preset names a filter that does not exist', unknown.length === 0, unknown.join(' '));
  // ⚠️ THE MUTATION THAT MATTERS: a preset naming a filter whose data went away. One such key makes
  // the whole preset return nothing, and nothing about the result says why.
  const deadCheck = MUT === 'deadkey' ? ['synthetic:roic'] : dead;
  ok('⚠️ no preset names a filter that is switched off', deadCheck.length === 0, deadCheck.join(' '));
}

L('3. AN EQUITY PRESET EXCLUDES THE INSTRUMENTS THAT ARE NOT EQUITY');
{
  // Presets that deliberately look FOR a non-equity instrument are the exception, and they say so by
  // pinning assetType to that type rather than by omitting it.
  const pinsOwnType = (e) => /assetType:\s*\{\s*eq:\s*'([A-Za-z]+)'/.exec(e.keys);
  const missing = [];
  for (const e of entries) {
    const own = pinsOwnType(e);
    if (own) {
      if (!SECURITY_TYPES.includes(own[1])) missing.push(`${e.name}: pins unknown type ${own[1]}`);
      continue;
    }
    if (!/\.\.\.EQUITY/.test(e.keys)) missing.push(`${e.name}: no assetType`);
  }
  const check = MUT === 'noassettype' ? ['synthetic: no assetType'] : missing;
  ok('⚠️ every preset either pins Stock or names the instrument it is looking for',
    check.length === 0, check.join(' | '));

  ok('EQUITY pins Stock', /const EQUITY = \{ assetType: \{ eq: 'Stock' \} \};/.test(src));
  ok('…and Stock is a type the classifier produces', SECURITY_TYPES.includes('Stock'));
}

L('4. THE PRESETS COVER THE STRATEGIES THE PRODUCT CLAIMS');
{
  const names = entries.map((e) => e.name.toLowerCase()).join(' | ');
  for (const [label, re] of [
    ['unusual volume', /unusual volume|relative volume/],
    ['momentum', /momentum/],
    ['breakout', /breakout|52w high/],
    ['oversold', /oversold/],
    ['overbought', /overbought/],
    ['insider accumulation', /insider/],
    ['institutional accumulation', /institutional/],
    ['congressional', /congress/],
    ['SEC filing event', /8-k|filing/],
    ['multiple confirming catalysts', /multiple catalysts|confirming/],
  ]) ok(`a preset covers ${label}`, re.test(names), names.slice(0, 120));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
