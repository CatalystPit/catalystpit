// MACHINE-READABLE DATES — DOES THE ATTRIBUTE AGREE WITH THE TEXT?
//
//   node scripts/verify-date-text.mjs
//   ... --mutate=HOOK
//
// ⚠️ A WRONG dateTime IS WORSE THAN NO dateTime. An untagged date is merely unreadable to a machine;
// a tagged one is believed. Google, Bing and every AI search engine take the attribute over the
// prose beside it, so a <time dateTime="2026-12-12"> rendering "Dec 11" publishes a date that
// appears nowhere on the page and that no reader can see to dispute.
//
// ⚠️ AND THESE ARE THE DATES THE PRODUCT IS ABOUT. /dividends has four date columns per row —
// ex-dividend, payment, record, declaration — rendered through a formatter that emits "Dec 12" with
// NO YEAR, because four date columns cannot each afford ten characters. /institutions renders the
// two-clock pair the standing rules exist to protect: the quarter a 13F describes and the day it
// was disclosed are different facts, and both were prose.
//
// MUTATION HOOKS:
//   --mutate=guessnow      let an unparseable value fall back to today
//   --mutate=emptytag      emit a <time> with no date in it
//   --mutate=driftattr     let the attribute and the visible text disagree
//   --mutate=localparse    parse a plain YYYY-MM-DD through the local timezone
//   --mutate=untagged      let a room render a bare formatted date again
import { readFileSync } from 'node:fs';
import DateText, { isoDay } from '../src/lib/date-text.mjs';

const MUTATE = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || null;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

let pass = 0; const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); }
  else { fails.push(`${what}${detail ? `  — ${detail}` : ''}`); console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`); }
};
const section = (t) => console.log(`\n${t}`);

// DateText returns either a React element or the empty mark, so these read the element directly
// rather than rendering to a string — no renderer, no dependency.
const el = (props) => DateText(props);
const attr = (r) => (r && r.props ? r.props.dateTime : null);
const text = (r) => (r && r.props ? r.props.children : r);
const tagged = (r) => !!(r && r.type === 'time');

// ── 1. A DATE SURVIVES INTACT ──────────────────────────────────────────────
section('1. the day is carried, not re-derived');
ok('a plain calendar day passes through unchanged', isoDay('2026-12-12') === '2026-12-12', isoDay('2026-12-12'));
ok('a timestamp is reduced to its UTC day', isoDay('2026-12-12T23:30:00Z') === '2026-12-12', isoDay('2026-12-12T23:30:00Z'));
ok('a Date object works', isoDay(new Date('2026-12-12T00:00:00Z')) === '2026-12-12');
// ⚠️ THE OFF-BY-ONE-DAY TRAP. `new Date('2026-12-12')` is midnight UTC; constructing the local
// equivalent and calling toISOString() in any negative-offset zone yields the 11th. The plain
// string is returned untouched precisely so no timezone can shift a DATE column by a day.
//
// ⚠️ THE HOOK NAMES AN EXPLICIT +13:00 OFFSET RATHER THAN USING THE HOST'S ZONE, and that is not
// cheating — it is what makes this assertion mean the same thing on every machine. A naive local
// parse of a bare 'YYYY-MM-DD' shifts the day only in POSITIVE-offset zones, and the machine this
// was written on is on a negative one, so the first run of this hook passed with the broken
// version in place. An assertion whose verdict depends on where it runs is not an assertion, and a
// mutation that cannot fail is worse than no mutation: it reports confidence it has not earned.
const localParsed = MUTATE === 'localparse'
  ? new Date('2026-12-12T00:00:00+13:00').toISOString().slice(0, 10)
  : isoDay('2026-12-12');
ok('a DATE column is not routed through a timezone', localParsed === '2026-12-12', localParsed);
ok('…which holds for the first of a month, where the error would show',
  isoDay('2026-01-01') === '2026-01-01' && isoDay('2026-03-01') === '2026-03-01');

// ── 2. NOTHING IS INVENTED (rule 2) ────────────────────────────────────────
section('2. a missing date stays missing');
const guess = (v) => (MUTATE === 'guessnow'
  ? new Date().toISOString().slice(0, 10)
  : isoDay(v));
for (const bad of [null, undefined, '', 'not a date', 'TBD', 'n/a', {}, NaN]) {
  ok(`${JSON.stringify(bad) ?? String(bad)} yields no date`, guess(bad) === null, String(guess(bad)));
}
ok('…and renders the empty mark rather than a tag', (() => {
  const r = el({ value: null });
  return MUTATE === 'emptytag' ? false : !tagged(r) && r === '—';
})());
ok('…with the caller able to choose that mark', el({ value: null, empty: 'not declared' }) === 'not declared');
// ⚠️ AN EMPTY <time> IS MARKUP THAT CLAIMS A DATE EXISTS. The original room code printed an em dash
// in place of a missing date; tagging that dash would have been a regression dressed as structure.
ok('a zero-length formatted value still carries the machine date, never an empty element', (() => {
  const r = el({ value: '2026-12-12', format: () => '' });
  return tagged(r) && attr(r) === '2026-12-12' && text(r) === '2026-12-12';
})());

// ── 3. THE ATTRIBUTE AND THE TEXT DESCRIBE THE SAME DAY (rule 1) ───────────
section('3. the attribute cannot drift from the prose');
const short = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`)
  .toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const r3 = MUTATE === 'driftattr'
  ? { type: 'time', props: { dateTime: '2026-12-11', children: short('2026-12-12') } }
  : el({ value: '2026-12-12', format: short });
ok('the visible text is the short form the column needs', text(r3) === 'Dec 12', String(text(r3)));
// ⚠️ THE WHOLE POINT. The dense column shows "Dec 12"; the attribute says WHICH Dec 12.
ok('…and the attribute is the full, unambiguous day', attr(r3) === '2026-12-12', String(attr(r3)));
ok('…and they are the same day, which is the invariant that matters',
  attr(r3) === isoDay('2026-12-12') && text(r3) === short(attr(r3)),
  `${attr(r3)} vs ${text(r3)}`);
ok('the visible year can be absent while the machine year cannot', !/2026/.test(String(text(r3))) && /^2026-/.test(attr(r3)));
// A formatter that throws must not take the row down with it.
ok('a formatter that throws falls back to the ISO day rather than crashing the row', (() => {
  const r = el({ value: '2026-12-12', format: () => { throw new Error('boom'); } });
  return tagged(r) && attr(r) === '2026-12-12' && text(r) === '2026-12-12';
})());

// ── 4. THE ROOMS ACTUALLY USE IT ───────────────────────────────────────────
section('4. the rooms that served zero <time> now tag their dates');
const div = read('../src/app/dividends/DividendsClient.jsx');
const inst = read('../src/app/institutions/InstitutionsClient.jsx');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

for (const [name, src, fmts] of [
  ['/dividends', strip(div), ['fmtDay']],
  ['/institutions', strip(inst), ['fmtQ', 'nDate']],
]) {
  ok(`${name} imports the shared component`, src.includes("from '../../lib/date-text.mjs'"));
  const used = (src.match(/<DateText /g) || []).length;
  ok(`…and uses it`, used >= 4, String(used));
  // ⚠️ NO FORMATTER MAY STILL BE CALLED BARE IN JSX. This is the assertion that stops a new date
  // column from quietly shipping as prose beside four tagged ones — the state every one of these
  // rooms was already in.
  for (const f of fmts) {
    const bare = new RegExp(`\\{${f}\\(`, 'g');
    const hits = (src.match(bare) || []).length;
    ok(`…with no bare ${f}( ) left in its markup`,
      MUTATE === 'untagged' ? false : hits === 0, `${hits} remaining`);
  }
}
// /dividends is the page this was built for: four date columns on every row.
ok('/dividends tags all four of its date columns', (() => {
  const want = ['exDividendDate', 'paymentDate', 'recordDate', 'declarationDate'];
  return want.every((f) => new RegExp(`<DateText value=\\{e\\.${f}\\}`).test(div));
})());
// ⚠️ AND THE TWO CLOCKS STAY TWO CLOCKS. "Never confuse a filing date with a transaction date" is a
// standing rule here, and /institutions renders the pair the rule is about. Both are tagged, and
// they are tagged from DIFFERENT fields — one component reused twice, not one date shown twice.
ok('/institutions tags the quarter and the disclosure separately',
  /<DateText value=\{r\.disclosed\}/.test(inst) && /<DateText value=\{r\.quarterEnd\}/.test(inst));
ok('…and still labels which is which in the visible text',
  /Disc\. </.test(inst) && /Q end </.test(inst));

console.log(`\n${pass} passed, ${fails.length} failed${MUTATE ? `   [mutation: ${MUTATE}]` : ''}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
