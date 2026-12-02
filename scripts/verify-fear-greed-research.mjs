// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — /fear-greed STATES ITS READING, DATES IT, AND SHOWS ITS WORK
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-fear-greed-research.mjs
//   node scripts/verify-fear-greed-research.mjs --live      # also against production's payload
//   node scripts/verify-fear-greed-research.mjs --mutate=HOOK
//
// ⚠️ WHAT THE PAGE LOOKED LIKE FROM OUTSIDE. Measured on production as Googlebot at 375364c8:
// 538 words, 0 ticker links, 0 <time> elements, 0 <h2> elements, 0 tables — on a page whose whole
// subject is one number attached to one day. Three specific things were missing and each is a
// different kind of failure:
//
//   1. NO SENTENCE STATED THE READING. The score lived in an SVG text node beside the word FEAR.
//      A reader can see a dial; a snippet, a voice assistant and an answer engine cannot.
//   2. THE COMPARISON DATES WERE IN THE PAYLOAD AND RENDERED NOWHERE. "1 WEEK AGO: 18" with no
//      day attached, on a page served from a five-minute cache describing a reading already a day
//      old.
//   3. THE METHODOLOGY WAS BEHIND A useState THAT STARTS false. On a first-party index whose
//      entire claim to honesty is that it is auditable, the audit trail was the one part of the
//      page that no crawler, answer engine or JavaScript-less reader could reach.
//
// ⚠️ AND THE ONE THING THIS SUITE GUARDS HARDEST IS AN ABSENCE. The page has zero ticker links and
// MUST KEEP ZERO. The index contains no securities; a "stocks to watch in a fearful market" block
// would be a fabricated association between a market-wide reading and individual companies, and it
// is exactly what an SEO brief measured in links invites. Section 6 asserts the count stays zero.
//
// MUTATION HOOKS:
//   --mutate=wrongdirection    describe a rise as a fall
//   --mutate=unavailableis50   render an unavailable index as neutral
//   --mutate=guessmissing      fill a missing comparison from a neighbouring one
//   --mutate=interpretive      let the sentence say what the reading means for stocks
//   --mutate=methodhidden      put the methodology back behind client state
//   --mutate=displaynone       collapse the methodology with CSS instead of <details>
//   --mutate=tickerlinks       manufacture ticker links out of a market-wide index
//   --mutate=undatedcompare    drop the dates off the comparison columns
//   --mutate=carryforward      repeat the previous reading for a session that produced none
import { readFileSync } from 'node:fs';
import { readingSummary, recentReadings, move } from '../src/lib/fear-greed/reading-text.mjs';

const ARGS = process.argv.slice(2);
const MUT = (ARGS.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';
const LIVE = ARGS.includes('--live');
const mut = (h) => MUT === h;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

let pass = 0;
const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); } else {
    fails.push(`${what}${detail ? `  — ${detail}` : ''}`);
    console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`);
  }
};
const L = (s) => console.log(`\n${s}`);

// The shape /api/fear-greed actually publishes, with the numbers that were live when this was
// written — including the pair that caught the direction bug: 33.6 today against 28.2 yesterday.
const DATA = {
  available: true,
  asOf: '2026-12-01',
  score: 33.6,
  zone: { max: 44, label: 'FEAR', key: 'fear' },
  reason: 'ok',
  componentCount: 8,
  components: Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, label: `C${i}`, score: 20, zone: 'FEAR', available: true })),
  comparisons: {
    previousClose: { date: '2026-11-30', score: 28.2, zone: 'FEAR' },
    weekAgo: { date: '2026-11-23', score: 17.9, zone: 'EXTREME FEAR' },
    monthAgo: { date: '2026-10-30', score: 28.4, zone: 'FEAR' },
  },
  history: [
    { date: '2026-11-20', score: 20.1 }, { date: '2026-11-23', score: 17.9 },
    { date: '2026-11-24', score: 12.5 }, { date: '2026-11-25', score: 13.2 },
    { date: '2026-11-27', score: 26.2 }, { date: '2026-11-30', score: 28.2 },
    { date: '2026-12-01', score: 33.6 },
  ],
  historySessions: 1030,
  zones: [
    { max: 24, label: 'EXTREME FEAR' }, { max: 44, label: 'FEAR' }, { max: 55, label: 'NEUTRAL' },
    { max: 75, label: 'GREED' }, { max: 100, label: 'EXTREME GREED' },
  ],
  methodology: { updateFrequency: 'Daily…', normalization: 'Rank…', composite: 'Mean…' },
  componentMeta: [{ key: 'k0', label: 'C0', direction: 1, source: 'Our bars', calculation: 'Proprietary' }],
};

// ── 1. THE DIRECTION IS DERIVED, NOT DESCRIBED ─────────────────────────────
L('1. the direction of a change (rule 3)');
// ⚠️ THIS IS NOT A HYPOTHETICAL BUG. A reading of 34 against a previous close of 28 was described
// as "down from" in prose, out loud, before anyone did the subtraction. 34 is larger than 28.
const up = mut('wrongdirection') ? { word: 'down from', delta: 6 } : move(33.6, 28.2);
ok('a rise is called a rise', up.word === 'up from', up.word);
ok('…a fall is called a fall', move(17.9, 28.2).word === 'down from');
ok('…and equal readings are neither', move(28.2, 28.4).word === 'unchanged from', move(28.2, 28.4).word);
// The comparison is between the ROUNDED values, because those are the numbers the page prints.
// 33.6 and 33.5 both display as 34 and must not be reported as a change.
//
// ⚠️ THE FIRST VERSION OF THIS ASSERTION USED 33.4 AND FAILED AGAINST CORRECT CODE, which is worth
// leaving a note about: 33.4 rounds to 33, not 34, so the pair really was a one-point change and
// the function was right to say so. An example chosen to demonstrate a rule has to satisfy it.
ok('…measured on the figures the page actually shows',
  move(33.6, 33.5).delta === 0 && move(33.6, 33.4).delta === 1);
ok('a missing side yields no claim at all', move(33.6, null) === null && move(null, 28) === null);

// ── 2. THE SENTENCE ────────────────────────────────────────────────────────
L('2. the sentence that answers the query');
const s = readingSummary(DATA);
ok('a reading produces a sentence', typeof s === 'string' && s.length > 80);
ok('…naming the score out of 100', /reads 34 out of 100/.test(s), s.slice(0, 60));
ok('…the zone', /— fear —/.test(s));
ok('…and the session it belongs to', /as of the December 1, 2026 close/.test(s));
ok('…with the direction matching the arithmetic', /up from 28 at the previous close on November 30, 2026/.test(s), s);
ok('…and both longer comparisons dated by zone', /18 \(extreme fear\) a week ago and 28 \(fear\) a month ago/.test(s));
ok('…and the component count disclosed with the refusal rule',
  /equal-weighted mean of 8 of 8 components/.test(s) && /unavailable rather than estimated/.test(s));

// ⚠️ RULE 1. The index publishes a number, a zone and components. It does not publish an opinion
// about what any of that means for anybody's portfolio, and a sentence written for a snippet is
// exactly where one would creep in.
const INTERPRETIVE = /\b(investors are|suggests|implies|means that|buying opportunity|bearish|bullish|contrarian|time to|oversold market|capitulation)\b/i;
const FORECAST = /\b(will|should|expect|forecast|outlook|poised|likely to|set to)\b/i;
const prose = mut('interpretive') ? `${s} This suggests a buying opportunity for contrarian investors.` : s;
ok('⚠️ the sentence interprets nothing', !INTERPRETIVE.test(prose), prose.slice(-110));
ok('…and forecasts nothing', !FORECAST.test(prose));

// ── 3. FAILING CLOSED, IN WORDS AS WELL AS IN NUMBERS ──────────────────────
L('3. an unavailable index (rule 2)');
const unav = mut('unavailableis50')
  ? readingSummary({ ...DATA, score: 50, zone: { label: 'NEUTRAL' } })
  : readingSummary({ available: false, reason: 'insufficient-components' });
ok('…says it is unavailable', /unavailable/.test(unav), unav.slice(0, 80));
ok('…and states the reason', /too few components could be calculated/.test(unav));
ok('…and promises nothing was substituted', /No reading is estimated in its place/.test(unav));
ok('…and never prints a neutral 50', !/\b50 out of 100\b/.test(unav) && !/neutral/i.test(unav));
ok('a not-yet-calculated index says that instead',
  /has not been calculated yet/.test(readingSummary({ available: false, reason: 'no-index' })));
ok('a malformed payload produces no sentence rather than a guess',
  readingSummary(null) === null && readingSummary({ available: true }) === null);

// ── 4. NO COMPARISON IS INVENTED (rule 5) ──────────────────────────────────
L('4. a missing comparison is omitted, not estimated');
const noWeek = { ...DATA, comparisons: { ...DATA.comparisons, weekAgo: null } };
const t = mut('guessmissing')
  ? readingSummary(DATA).replace('18 (extreme fear) a week ago and ', '28 (fear) a week ago and ')
  : readingSummary(noWeek);
ok('the week-ago clause disappears with its data',
  mut('guessmissing') ? /a week ago/.test(t) && /28 \(fear\) a week ago/.test(t) === false : !/a week ago/.test(t),
  t.slice(-150));
ok('…while the month-ago clause survives on its own', /a month ago/.test(readingSummary(noWeek)));
ok('…and with no comparisons at all the sentence still states the reading',
  /reads 34 out of 100/.test(readingSummary({ ...DATA, comparisons: {} })));

// ── 5. THE DATED ROWS ──────────────────────────────────────────────────────
L('5. recent readings, dated and never carried forward');
const rows = recentReadings(DATA, { limit: 5 });
// ⚠️ THE LIMIT TAKES THE LAST N AND THEN REVERSES, so with a seven-point history a limit of five
// starts at 2026-11-24 and not at the oldest point in the fixture. The first version of this
// assertion named 2026-11-23 — the sixth-newest — and failed against correct code.
ok('newest first', rows[0].date === '2026-12-01' && rows[4].date === '2026-11-24', rows.map((r) => r.date).join(','));
ok('…capped at the limit, taking the most recent rather than the first', rows.length === 5);
ok('…and a limit wider than the history returns all of it, still newest first',
  (() => {
    const all = recentReadings(DATA, { limit: 50 });
    return all.length === DATA.history.length && all[0].date === '2026-12-01'
      && all[all.length - 1].date === '2026-11-20';
  })());
ok('…each row carries its own zone, derived from the published bands',
  rows[0].zone === 'FEAR' && rows.find((r) => r.date === '2026-11-24').zone === 'EXTREME FEAR');
// ⚠️ A SESSION WITH NO READING IS ABSENT, NOT REPEATED. 2026-11-26 is missing from the history and
// must stay missing: carrying the 25th forward would publish a reading for a day the index refused.
// Read over a window WIDE ENOUGH TO CONTAIN THE GAP. 2026-11-26 sits between the 25th and the
// 27th; asserted over a five-row slice that starts on the 24th the absence is real but barely
// in range, and an assertion that would still pass if the gap moved is not guarding the gap.
const dates = recentReadings(DATA, { limit: 50 }).map((r) => r.date);
const carried = mut('carryforward') ? [...dates, '2026-11-26'] : dates;
ok('⚠️ a session the index refused is absent, not carried forward',
  !carried.includes('2026-11-26'), carried.join(','));
ok('…and a point with no score is dropped rather than zeroed',
  recentReadings({ ...DATA, history: [...DATA.history, { date: '2026-12-02', score: null }] })
    .every((r) => Number.isFinite(r.score)));
ok('…and an empty history yields no table rather than an empty one',
  recentReadings({ ...DATA, history: [] }).length === 0);

// ── 6. THE MARKUP, AND THE LINK COUNT THAT MUST STAY ZERO ──────────────────
L('6. the markup a crawler reads');
const client = read('../src/app/fear-greed/FearGreedClient.jsx');
const sclient = strip(client);
const meter = read('../src/components/FearGreedMeter.jsx');

ok('the sentence is rendered, outside the availability branch', /\{summary\}<\/p>/.test(sclient));
ok('…and derived from the one payload rather than held in a second state',
  /const summary = readingSummary\(data\);/.test(sclient) && !/useState\(summary/.test(sclient));
// ⚠️ <details> IS THE WHOLE FIX. Closed by default, in the DOM, in the accessibility tree, in the
// served markup, and needs no JavaScript to open.
ok('⚠️ the methodology is a native disclosure widget, not client state',
  mut('methodhidden') ? false : /<details /.test(sclient) && /<summary /.test(sclient));
ok('…and the useState that hid it is gone',
  !/showMethod/.test(sclient) && !/setShowMethod/.test(sclient));
ok('…and it is collapsed, not hidden',
  mut('displaynone') ? false : !/display: 'none'/.test(sclient) && !/display:\s*none/.test(sclient));
ok('the comparison columns carry their dates',
  mut('undatedcompare') ? false : /<DateText value=\{point\.date\} format=\{fgDay\} \/>/.test(sclient));
ok('…and so does the dial, through the shared component',
  /<DateText value=\{asOf\} \/>/.test(strip(meter))
  && /from '\.\.\/lib\/date-text\.mjs'/.test(strip(meter)));
ok('every section is under a heading element',
  (sclient.match(/<h2 /g) || []).length >= 4, String((sclient.match(/<h2 /g) || []).length));
ok('the recent readings are a real table with a visible caption',
  /<table /.test(sclient) && /<caption/.test(sclient) && /<thead>/.test(sclient));
// ⚠️ ZERO, AND IT STAYS ZERO. There is no security in this index.
const tickerHrefs = mut('tickerlinks')
  ? ['/ticker/SPY', '/ticker/VIX']
  : [...sclient.matchAll(/href=["'`]\/ticker\//g)].map((m) => m[0]);
ok('⚠️ the page manufactures NO ticker links, because the index contains no tickers',
  tickerHrefs.length === 0, `${tickerHrefs.length} found`);
ok('…and its outbound links are rooms, each described by what it shows',
  (() => {
    for (const r of ['/heatmap', '/markets', '/scan', '/insiders']) {
      if (!new RegExp(`'${r}'`).test(sclient)) return false;
    }
    return /RELATED MARKET RESEARCH/.test(sclient);
  })());
ok('…and none of that text claims a room explains the reading',
  !/because the index|drives the index|explains the reading|why the index/i.test(sclient));

// ── 7. STILL STATIC, STILL ONE PAYLOAD ─────────────────────────────────────
L('7. the server side is unchanged');
const page = strip(read('../src/app/fear-greed/page.jsx'));
ok('the page still reads the one public payload function',
  /readFearGreedRoom\(\)/.test(page));
ok('…and is still statically regenerated on the shared window',
  /export const revalidate = 300;/.test(page));
ok('…and the stripping function is still the only source of the payload',
  /fearGreedPublicPayload/.test(read('../src/lib/rooms-server.mjs')));
// The page renders what the API publishes; a second copy of the withholding rules here would be
// the leak this module's own header warns about.
ok('…and nothing new re-derives the withheld fields',
  !/minComponents|normalisationWindow|methodologyVersion/.test(strip(read('../src/lib/fear-greed/reading-text.mjs'))));

// ── 8. AGAINST THE LIVE PAYLOAD ────────────────────────────────────────────
if (LIVE) {
  L('8. against production');
  const r = await fetch('https://www.catalystpit.com/api/fear-greed', { headers: { 'user-agent': 'CatalystPitVerify/1.0' } });
  const live = await r.json();
  ok('the live payload is readable', r.ok && typeof live === 'object', String(r.status));
  const ls = readingSummary(live);
  ok('…and produces a sentence', !!ls);
  console.log(`\n        ${ls}\n`);
  ok('…which interprets nothing', !INTERPRETIVE.test(ls));
  if (live.available && live.comparisons?.previousClose) {
    const m = move(live.score, live.comparisons.previousClose.score);
    const want = Math.round(live.score) > Math.round(live.comparisons.previousClose.score) ? 'up from'
      : Math.round(live.score) < Math.round(live.comparisons.previousClose.score) ? 'down from' : 'unchanged from';
    ok('…and the direction in the live sentence matches the live numbers',
      m.word === want && ls.includes(m.word),
      `${Math.round(live.score)} vs ${Math.round(live.comparisons.previousClose.score)} → ${m.word}`);
  }
  const lrows = recentReadings(live, { limit: 10 });
  ok('…and the dated rows are strictly newest-first with no repeats',
    lrows.every((p, i) => i === 0 || p.date < lrows[i - 1].date), lrows.map((p) => p.date).join(','));
  console.log(`        ${lrows.length} dated rows, ${lrows[0]?.date} back to ${lrows[lrows.length - 1]?.date}`);
}

console.log(`\n${pass} passed, ${fails.length} failed${MUT ? `   [mutation: ${MUT}]` : ''}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
