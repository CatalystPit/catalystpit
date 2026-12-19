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
import { csvCell, toCsv } from '../src/lib/csv.mjs';
import { PRESETS, PRESET_VIEW, PUBLIC_SCREENS } from '../src/lib/screener-presets.mjs';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);

// Read from the real sources rather than restated here: a second copy of either list is the thing
// screener-presets.mjs warns about, and a stale copy would make this suite pass while production
// fell back to a default sort.
const CLIENT_SRC = readFileSync(new URL('../src/app/screener/ScreenerClient.jsx', import.meta.url), 'utf8');
const FILTERS_SRC = readFileSync(new URL('../src/lib/screener-filters.js', import.meta.url), 'utf8');
const sortBlk = FILTERS_SRC.slice(FILTERS_SRC.indexOf('SORT_MAP = {'), FILTERS_SRC.indexOf('};', FILTERS_SRC.indexOf('SORT_MAP = {')));
const SORTABLE = new Set([...sortBlk.matchAll(/([A-Za-z0-9_]+):\s*screenerStocks\./g)].map((m) => m[1]));
const viewBlk = CLIENT_SRC.slice(CLIENT_SRC.indexOf('const VIEWS = {'), CLIENT_SRC.indexOf('\n};', CLIENT_SRC.indexOf('const VIEWS = {')));
const VIEWS_FROM_CLIENT = Object.fromEntries(
  [...viewBlk.matchAll(/^\s{2}([A-Za-z]+):\s*\[([^\]]*)\]/gm)]
    .map((m) => [m[1], m[2].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean)]),
);
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';

// ⚠️ THE PRESETS ARE IMPORTED NOW, NOT REGEX-PARSED, AND THAT IS A STRICT IMPROVEMENT TO THIS SUITE.
// They used to live inside ScreenerClient.jsx, so this file read them out of the JSX source with a
// regex — and the comment that regex needed ("to end of line, not to the first `}`, or a nested
// condition object swallows the rest of the line") is itself the argument against the approach: the
// suite was parsing JavaScript with a pattern and could silently stop checking keys.
//
// They now live in lib/screener-presets.mjs, because the SERVER runs them too — see that file's
// header. A plain .mjs module can be imported, so the assertions below inspect the real objects.
// The source string is still read, for the few assertions that are genuinely about the source text.
const src = readFileSync(new URL('../src/lib/screener-presets.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const entries = Object.entries(PRESETS).map(([name, cond]) => ({
  name,
  // Kept as `keys` so the sections below read unchanged: a JSON serialisation of the real condition
  // object, which every one of those regexes matches more reliably than it matched the JSX.
  keys: JSON.stringify(cond).replace(/"/g, "'"),
  cond,
}));

L('1. THE PRESETS LOAD');
ok('the PRESETS map was imported', entries.length > 0);
console.log(`  presets: ${entries.length}`);
ok('there are presets to check', entries.length >= 10, String(entries.length));
// Every value is a condition object, which the regex form could never actually verify.
ok('…and every preset is an object of conditions',
  entries.every((e) => e.cond && typeof e.cond === 'object'
    && Object.values(e.cond).every((v) => v && typeof v === 'object')));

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
  // ⚠️ READ OFF THE OBJECT, NOT OUT OF THE SOURCE. The old version of this check matched the
  // literal text `...EQUITY` and a regex for `assetType: { eq: '…' }` in JSX. Both were accidents
  // of how the spread happened to be written: with real objects the spread is already expanded, so
  // the question is simply "what does assetType equal", which is the thing the assertion is about.
  // Every preset reported "no assetType" against entirely correct conditions when this suite first
  // ran on the imported module.
  //
  // Presets that deliberately look FOR a non-equity instrument are the exception, and they declare
  // it by pinning assetType to that type rather than by omitting it.
  const missing = [];
  for (const e of entries) {
    const pinned = e.cond?.assetType?.eq;
    if (!pinned) { missing.push(`${e.name}: no assetType`); continue; }
    if (!SECURITY_TYPES.includes(pinned)) missing.push(`${e.name}: pins unknown type ${pinned}`);
  }
  const check = MUT === 'noassettype' ? ['synthetic: no assetType'] : missing;
  ok('⚠️ every preset either pins Stock or names the instrument it is looking for',
    check.length === 0, check.join(' | '));

  ok('EQUITY pins Stock', /const EQUITY = \{ assetType: \{ eq: 'Stock' \} \};/.test(src));
  ok('…and Stock is a type the classifier produces', SECURITY_TYPES.includes('Stock'));
  // The equity presets outnumber the deliberate non-equity ones, so a typo in EQUITY would show up
  // as most of the map pinning something odd rather than as nothing pinning anything.
  ok('…and most presets pin it',
    entries.filter((e) => e.cond?.assetType?.eq === 'Stock').length >= entries.length - 3,
    `${entries.filter((e) => e.cond?.assetType?.eq === 'Stock').length} of ${entries.length}`);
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

// ───────────────────────────────────────────────────────────────────────────
L('5. THE CSV EXPORT IS BOTH SAFE AND USABLE');
{
  // ⚠️ THESE TWO REQUIREMENTS PULL AGAINST EACH OTHER, which is why both are pinned. A spreadsheet
  // executes a cell starting `=`, `+`, `@` or `-` as a formula, so those have to be neutralised —
  // but a negative NUMBER starts with `-` too. The first version guarded all four characters and
  // prefixed an apostrophe onto every negative value in the file: a day's change of -0.21 exported
  // as '-0.21, read by Excel as text, and the column could not be summed. Safe and useless.
  ok('⚠️ a negative number stays a number', csvCell('-0.208') === '-0.208' && csvCell(-4.5) === '-4.5');
  ok('…including one in exponent form', csvCell('1.2e-7') === '1.2e-7');
  const formula = MUT === 'noinjectionguard' ? '=SUM(A1:A9)' : csvCell('=SUM(A1:A9)');
  ok('⚠️ a formula is neutralised', formula.startsWith(`"'=`), formula);
  ok('…as is a leading @ or +', csvCell('@foo').startsWith(`"'@`) && csvCell('+foo').startsWith(`"'+`));
  ok('⚠️ a leading dash that is NOT a number is still guarded', csvCell('-- drop table').startsWith(`"'-`));

  ok('⚠️ a company name with a comma is quoted',
    csvCell('Agilent Technologies, Inc.') === '"Agilent Technologies, Inc."');
  ok('…and an embedded quote is doubled', csvCell('The "Big" Co') === '"The ""Big"" Co"');
  ok('a null is an empty field, not the word null', csvCell(null) === '' && csvCell(undefined) === '');

  const csv = toCsv([{ ticker: 'A', company: 'Agilent, Inc.', pct: -1.5 }], null, 'note line');
  ok('toCsv writes a header from the first row', csv.startsWith('ticker,company,pct\r\n'));
  ok('…CRLF line endings, which is what a downloaded file needs', /\r\n/.test(csv));
  ok('…and the trailing note is its own quoted line', /\r\n"note line"\r\n$/.test(csv));

  // The route must use the shared helper rather than growing its own copy of these rules.
  const route = readFileSync(new URL('../src/app/api/screener/route.js', import.meta.url), 'utf8');
  ok('the screener route serialises through the shared helper', /toCsv\(/.test(route));
  ok('⚠️ the export is bounded rather than a full-table extract', /CSV_MAX_ROWS = 1000/.test(route));
  ok('⚠️ …and runs the same filters and gate as the JSON path',
    !/format === 'csv'[\s\S]{0,400}db\.select\(/.test(route));
}


L('6. A PRESET SETS ITS ANSWER ORDER, NOT ONLY ITS FILTERS');
{
  // ⚠️ THE DEFECT THIS PINS. applyPreset() was setFilters + setPage, so every preset inherited the
  // component defaults: insiderNet90d / desc / Overview. "Unusual Volume" returned 268 correct rows
  // ranked by insider dollars in a table with no relative-volume column at all — the right stocks,
  // ordered by the wrong question, without the number the user asked for anywhere on screen.
  const views = new Set(Object.keys(VIEWS_FROM_CLIENT));
  const names = Object.keys(PRESETS);

  ok('every preset has a presentation', names.every((n) => PRESET_VIEW[n]),
    names.filter((n) => !PRESET_VIEW[n]).join(','));
  ok('…and no presentation names a preset that does not exist',
    Object.keys(PRESET_VIEW).every((n) => PRESETS[n]),
    Object.keys(PRESET_VIEW).filter((n) => !PRESETS[n]).join(','));

  // ⚠️ AN INVALID SORT KEY IS SILENTLY IGNORED AND THE REQUEST FALLS BACK, which would reproduce
  // this exact bug while every test about filters still passed. fundNetQoq, congressBuy90d,
  // insiderBuyers90d, roe and netMargin are NOT in SORT_MAP on either side.
  const badSort = Object.entries(PRESET_VIEW).filter(([, v]) => !SORTABLE.has(v.sort));
  ok('⚠️ every preset sort exists in the server SORT_MAP', badSort.length === 0,
    badSort.map(([n, v]) => `${n}:${v.sort}`).join(','));

  const badView = Object.entries(PRESET_VIEW).filter(([, v]) => !views.has(v.view));
  ok('every preset view is a real column set', badView.length === 0,
    badView.map(([n, v]) => `${n}:${v.view}`).join(','));

  // The three the brief named explicitly.
  ok('Unusual Volume ranks by relative volume, descending',
    PRESET_VIEW['Unusual Volume'].sort === 'relVol' && PRESET_VIEW['Unusual Volume'].dir === 'desc');
  ok('…and the view it selects actually contains relVol',
    (VIEWS_FROM_CLIENT[PRESET_VIEW['Unusual Volume'].view] || []).includes('relVol'));
  ok('Oversold ranks by RSI ascending',
    PRESET_VIEW['Oversold (RSI < 30)'].sort === 'rsi14' && PRESET_VIEW['Oversold (RSI < 30)'].dir === 'asc');
  ok('Overbought ranks by RSI descending',
    PRESET_VIEW['Overbought (RSI > 70)'].sort === 'rsi14' && PRESET_VIEW['Overbought (RSI > 70)'].dir === 'desc');
  ok('the ownership presets surface the ownership columns',
    ['Insider Buying', 'Congress Buying', 'Institutional Accumulation']
      .every((n) => PRESET_VIEW[n].view === 'Ownership'));
  ok('…and that view carries insider, congress and 13F columns',
    ['insiderNet90d', 'congressBuy90d', 'fundNetQoq'].every((c) => VIEWS_FROM_CLIENT.Ownership.includes(c)));

  // ⚠️ THE PUBLISHED SCREEN IS THE AUTHORITY ON ORDER. Its page states the ranking in prose —
  // "ranked by that multiple", "ranked from the lowest RSI upward" — so a dropdown applying a
  // different order would make the research page and the screener it links to disagree about the
  // same named screen. That is the second-copy problem screener-presets.mjs exists to prevent.
  const clash = PUBLIC_SCREENS.filter((sc) => PRESET_VIEW[sc.name]
    && (PRESET_VIEW[sc.name].sort !== sc.sort || PRESET_VIEW[sc.name].dir !== sc.dir));
  ok('⚠️ no preset contradicts the published screen of the same name', clash.length === 0,
    clash.map((sc) => `${sc.name}: preset ${PRESET_VIEW[sc.name].sort}/${PRESET_VIEW[sc.name].dir} vs screen ${sc.sort}/${sc.dir}`).join(' · '));

  // And the wiring, without which none of the above reaches a reader.
  ok('applyPreset applies sort, direction and view',
    /setSort\(v\.sort\)/.test(CLIENT_SRC) && /setDir\(v\.dir\)/.test(CLIENT_SRC) && /setView\(v\.view\)/.test(CLIENT_SRC));
  ok('…and the dropdown passes the preset NAME, not just its filter object',
    /applyPreset\(e\.target\.value\)/.test(CLIENT_SRC));
  ok('…and manual sorting still overrides it afterwards',
    /const toggleSort = /.test(CLIENT_SRC) && /onChange=\{\(e\) => setSort\(e\.target\.value\)\}/.test(CLIENT_SRC));
  ok('a refused (gated) sort is disclosed rather than silently mislabelled',
    /data\?\.sortRefused/.test(CLIENT_SRC));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
