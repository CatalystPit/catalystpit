// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — /markets PUBLISHES MARKET RESEARCH, AND EVERY BLANK HAS THE RIGHT REASON
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-markets-research.mjs
//   node scripts/verify-markets-research.mjs --mutate=HOOK
//
// ⚠️ WHAT THIS EXISTS TO STOP, AND BOTH FAILURES WERE REAL, FOUND IN THE PRERENDERED OUTPUT OF
// THE VERY CHANGE THIS SUITE GUARDS:
//
//   1. A BLANK WITH THE WRONG REASON PRINTED BESIDE IT. The first draft counted one bucket called
//      "unmeasured". BRK.B and LRCX then rendered with a company name and a sector read straight
//      off the board — proof they are IN the measured universe — next to a cell whose tooltip said
//      "outside the measured top-500 universe". Two statements in one row, one of them false. A
//      missing value is honest; a fabricated explanation for it is not.
//
//   2. A SENTENCE WHOSE SUBJECT AND PREDICATE COUNTED DIFFERENT SETS. "Of the 12 companies on the
//      catalyst board, 4 are in the top-500 universe" was published while six were in it — the
//      other two merely had no eligible baseline close. The sentence charged a gap of ours to a
//      universe boundary, which is the standing "never describe an ingestion gap as an external
//      gap" rule arriving through a side door.
//
// ⚠️ AND THE CLAIM NO AMOUNT OF TRAFFIC WOULD JUSTIFY. This page now prints a disclosure beside a
// return. That adjacency is the whole value and also the whole danger: it is one adverb away from
// implying the filing moved the stock. Section 5 asserts the prose contains no causal verb and no
// forecast, because that is a property of the words rather than of the data, and nothing else in
// the build would notice it changing.
//
// MUTATION HOOKS:
//   --mutate=missingiszero      read an absent return as a flat 0%
//   --mutate=onebucket         collapse "not in universe" and "no baseline" into one count
//   --mutate=countsmixed       count the universe over the board but the total over the shown rows
//   --mutate=sellisbuy         describe a congressional sale without its direction
//   --mutate=scored            derive a 0-100 conviction score from the evidence
//   --mutate=causal            let the narrative claim the catalyst caused the move
//   --mutate=transactiondate   date a congressional row by the trade instead of the disclosure
//   --mutate=rowsleak          pass the 500-entry returns map through to the client
import { readFileSync } from 'node:fs';
import {
  catalystEvidence, catalystMoves, movesNarrative,
} from '../src/lib/markets/catalyst-moves.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';
const mut = (h) => MUT === h;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// Comments say what the code should do; only the code decides what it does. Every source assertion
// below reads the stripped copy, or a promise in a comment would satisfy it.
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

// ── A BOARD WITH EVERY CASE THAT MATTERS IN IT ─────────────────────────────
//
// Shaped from the real snapshot and the real prerendered output, so the fixtures are the cases that
// actually occurred rather than the cases that were easy to imagine.
const SNAP = {
  catalysts: [
    { kind: 'BUY', label: 'LARGEST OPEN-MARKET BUY', sym: 'CADL', line: 'Manning Paul B bought', value: '$300K', date: '2026-12-02' },
    { kind: 'SELL', label: 'LATEST CONGRESS TRADE', sym: 'PG', line: 'Hon. David J. Taylor sold', value: '$1,001 - $15,000', date: '2026-11-29' },
    // An unlisted issuer's Form 4 types NONE into the symbol field. It must never become an href.
    { kind: 'BUY', label: 'LARGEST OPEN-MARKET BUY', sym: 'NONE', line: 'Liberty Mutual bought', value: '$9.8M', date: '2026-12-01' },
  ],
  insiders: [
    { ticker: 'CADL', executive: 'Manning Paul B', title: 'Director', action: 'BUY', totalValue: 300000, filingDate: '2026-12-02' },
    { ticker: 'AAPL', executive: 'A Person', title: 'CFO', action: 'SELL', totalValue: 9000000, filingDate: '2026-12-02' },
  ],
  congress: [
    // PG is deliberately in BOTH this feed and the catalysts above, because that is how the real
    // snapshot works: buildCatalysts picks its "LATEST CONGRESS TRADE" card out of this very list.
    // A fixture where no name is reached twice cannot exercise the source COUNT at all — the first
    // draft of this suite had one, asserted sources === 2, and failed against correct code.
    { ticker: 'PG', representative: 'Hon. David J. Taylor', party: 'Republican', state: 'OH', action: 'SELL', amountRange: '$1,001 - $15,000', transactionDate: '2026-10-20', disclosureDate: '2026-11-29' },
    { ticker: 'HD', representative: 'Hon. David J. Taylor', party: 'Republican', state: 'OH', action: 'SELL', amountRange: '$1,001 - $15,000', transactionDate: '2026-10-15', disclosureDate: '2026-11-29' },
    { ticker: 'NVDA', representative: 'Rand Paul', party: 'Republican', state: 'KY', action: 'BUY', amountRange: '$1,001 - $15,000', transactionDate: '2026-11-02', disclosureDate: '2026-11-25' },
  ],
  stories: [
    { title: 'Something happened', source: 'WSJ', ticker: 'BRK.B', published: '2026-12-02T14:00:00Z' },
    { title: 'Elsewhere', source: 'WSJ', ticker: 'BMO', published: '2026-12-02T14:00:00Z' },
    // AAPL reaches the board through a HEADLINE, not through the Form 4 above it — which is a SELL
    // and must stay excluded. It is here so the genuine 0.00% close has a row to be rendered in.
    { title: 'Apple in the news', source: 'WSJ', ticker: 'AAPL', published: '2026-12-02T14:00:00Z' },
    { title: 'No symbol at all', source: 'WSJ', ticker: null, published: '2026-12-02T14:00:00Z' },
  ],
};

// PG/HD/NVDA measurable. BRK.B is ON the board with a null return — the exact case that produced
// the wrong tooltip. CADL and BMO are outside the universe entirely.
const RETURNS = {
  PG: { pct: 1.34, company: 'PROCTER & GAMBLE Co', sector: 'Consumer Defensive', marketCap: 3.4e11 },
  HD: { pct: 0.3, company: 'HOME DEPOT, INC.', sector: 'Consumer Cyclical', marketCap: 3.2e11 },
  NVDA: { pct: -3.16, company: 'NVIDIA CORP', sector: 'Technology', marketCap: 4.1e12 },
  AAPL: { pct: 0, company: 'Apple Inc.', sector: 'Technology', marketCap: 3.8e12 },
  'BRK.B': { pct: null, company: 'BERKSHIRE HATHAWAY INC', sector: 'Financial Services', marketCap: 1.1e12 },
};

// ── 1. THE EVIDENCE IS NAMED, DATED AND NOT INVENTED ───────────────────────
L('1. the evidence behind a row');
const ev = catalystEvidence(SNAP);
ok('a symbol appears once however many sources named it', ev.size === new Set([...ev.keys()]).size);
ok('…and an unlisted issuer never becomes a ticker link', !ev.has('NONE') && !ev.has(''), [...ev.keys()].join(','));
ok('…and a headline with no symbol contributes no row', ![...ev.values()].some((r) => !r.ticker));
const pg = ev.get('PG');
ok('a featured catalyst keeps its own label rather than a class name', pg?.what === 'LATEST CONGRESS TRADE', String(pg?.what));
// ⚠️ Rule 2. A count of distinct disclosure classes is a fact; a number derived from them is not.
ok('two sources on one name is reported as a COUNT of sources', pg?.sources === 2, String(pg?.sources));
ok('…and nothing in the module produces a score, rating or conviction number',
  mut('scored') ? false
    : !/score|rating|conviction|signal|weight\s*[:=]/i.test(strip(read('../src/lib/markets/catalyst-moves.mjs'))));
const cadl = ev.get('CADL');
ok('an insider row carries the role, not just the name', /Director/.test(cadl?.who || '') || /Manning/.test(cadl?.who || ''), String(cadl?.who));
ok('…and a SELL never enters the insider-buy class', !/A Person/.test(JSON.stringify([...ev.values()])));

// ⚠️ RULE 5 — THE TWO CLOCKS. A member's trade is not public until it is disclosed. Dating the row
// by the transaction would publish rows "from" dates on which nothing was knowable.
L('2. a congressional row is dated by disclosure, not by the trade');
const hd = ev.get('HD');
const hdDate = mut('transactiondate') ? '2026-10-15' : hd?.date;
ok('the disclosure date is the row date', hdDate === '2026-11-29', String(hdDate));
ok('…and it is NOT the transaction date', hdDate !== '2026-10-15');
ok('…while the direction stays in the words',
  mut('sellisbuy') ? false : hd?.what === 'Congressional sale', String(hd?.what));
ok('…and a purchase says purchase', ev.get('NVDA')?.what === 'Congressional purchase');
ok('…and the party and state travel with the member', /Republican-OH/.test(hd?.who || ''), String(hd?.who));
ok('…and the amount range is kept', hd?.detail === '$1,001 - $15,000', String(hd?.detail));

// ── 3. TWO KINDS OF MISSING, AND THEY STAY TWO ─────────────────────────────
L('3. an absent return keeps its own reason (defect 1)');
const join = catalystMoves(SNAP, RETURNS, { limit: 14 });
const byT = Object.fromEntries(join.rows.map((r) => [r.ticker, r]));
ok('a measured return is carried through', byT.PG?.pct === 1.34, String(byT.PG?.pct));
// ⚠️ A ZERO IS A MEASUREMENT SOMEBODY TOOK. AAPL closed unchanged; that is not the same as absent,
// and it must not be rendered with the same words.
ok('a genuine 0.00% stays a number, not a blank', byT.AAPL?.pct === 0 && byT.AAPL.onBoard);
const brkPct = mut('missingiszero') ? 0 : byT['BRK.B']?.pct;
ok('a null return is never read as flat', brkPct === null, String(brkPct));
ok('…and the row still knows it is ON the board', byT['BRK.B']?.onBoard === true);
ok('…so its company and sector are real, not blanks', byT['BRK.B']?.sector === 'Financial Services');
ok('a company outside the universe is marked as such', byT.BMO?.onBoard === false && byT.BMO?.pct === null);
// THE ASSERTION THAT WOULD HAVE CAUGHT THE SHIPPED DEFECT.
const buckets = mut('onebucket')
  ? { unmeasuredOnBoard: join.unmeasuredOnBoard + join.offBoard, offBoard: 0 }
  : join;
ok('⚠️ "no baseline" and "not in universe" are counted separately',
  buckets.unmeasuredOnBoard === 1 && buckets.offBoard === 2,
  `onBoard-unmeasured ${buckets.unmeasuredOnBoard}, offBoard ${buckets.offBoard}`);
ok('…and the client renders a different cell for each',
  (() => {
    const src = strip(read('../src/app/markets/MarketsClient.jsx'));
    return /no baseline/.test(src) && /not in universe/.test(src) && /r\.onBoard/.test(src);
  })());

// ── 4. THE COUNTS DESCRIBE THE ROWS THAT ARE SHOWN (defect 2) ──────────────
L('4. every count is over the same set');
ok('inUniverse + offBoard equals the rows shown',
  join.inUniverse + join.offBoard === join.rows.length,
  `${join.inUniverse} + ${join.offBoard} vs ${join.rows.length}`);
ok('measured + no-baseline equals inUniverse',
  join.measured + join.unmeasuredOnBoard === join.inUniverse,
  `${join.measured} + ${join.unmeasuredOnBoard} vs ${join.inUniverse}`);
ok('advancing + declining never exceeds measured', join.advancing + join.declining <= join.measured);
const small = catalystMoves(SNAP, RETURNS, { limit: 3 });
const total = mut('countsmixed') ? small.boardTotal : small.total;
ok('⚠️ a truncated table reports the SHOWN count as its total, not the board count',
  total === 3 && small.boardTotal > 3, `total ${total}, board ${small.boardTotal}`);
ok('…and the sentence says how many were held back',
  /shown from today's catalyst board of/.test(movesNarrative(small, { asOf: '2026-12-02' }) || ''),
  String(movesNarrative(small, { asOf: '2026-12-02' })));

// ── 5. THE PROSE CLAIMS NOTHING THE DATA DOES NOT ──────────────────────────
L('5. adjacency is not causation');
const narr = movesNarrative(join, { asOf: '2026-12-02' });
ok('a narrative is produced', !!narr);
ok('…and its arithmetic matches the join',
  narr.includes(`${join.inUniverse} are in the`) && narr.includes(`${join.measured} of those`),
  String(narr));
// ⚠️ THE WORDS ARE THE PRODUCT HERE. Nothing in a build or a type checker notices a verb.
const CAUSAL = /\b(drove|caused|because of|led to|triggered|on the back of|thanks to|reacted to|in response to)\b/i;
const FORECAST = /\b(will|should|expect|forecast|outlook|target price|poised|set to|likely to)\b/i;
const prose = mut('causal') ? `${narr} The catalysts drove the move.` : narr;
ok('no causal verb links the disclosure to the return', !CAUSAL.test(prose), String(prose).slice(0, 120));
ok('…and no forecast is offered', !FORECAST.test(prose));
ok('…and the sentence says so in as many words',
  /draws no causal link/.test(narr));
ok('…and a sample too small to count anything produces no sentence at all',
  movesNarrative(catalystMoves(SNAP, { PG: RETURNS.PG }, { limit: 14 }), {}) === null);

// ── 6. THE SERVER SIDE: ONE AGGREGATE, NO ROW LEAK, STILL STATIC ───────────
L('6. the reader and the page');
const rooms = strip(read('../src/lib/rooms-server.mjs'));
const page = strip(read('../src/app/markets/page.jsx'));
ok('the performance reader exists', /export async function readMarketPerformanceRoom/.test(rooms));
// ⚠️ THE READ MUST BE CACHED OR THE ROUTE GOES DYNAMIC. Measured twice in this repo already: an
// uncached read inside a server component opts the whole page out of static generation, which hands
// every anonymous reader a cold query — a performance regression bought with an SEO change.
ok('…wrapped in unstable_cache on the room window',
  /cachedMarketPerformance = unstable_cache\(/.test(rooms)
  && /\['markets-session-performance'\][\s\S]{0,120}revalidate: ROOM_CACHE_SECONDS/.test(rooms));
ok('…and it reuses the heatmap board rather than a second query shape',
  /heatmapBoard\(/.test(rooms) && /sectorSummary\(/.test(rooms));
ok('…and the page settles it independently of the snapshot',
  /Promise\.all\(\[/.test(page) && /readMarketsRoom\(\)/.test(page) && /readMarketPerformanceRoom\(\)/.test(page));
// ⚠️ DEFECT 3. The returns map is 500 entries. A client-component prop is serialized into the HTML,
// so passing it through would put five hundred symbols into a document that lists fourteen — a page
// weight regression, and indistinguishable from keyword padding however it got there.
const leaks = mut('rowsleak')
  ? 'initialPerf={perf}'
  : (page.match(/initialPerf=\{[^}]*\}/) || [''])[0];
ok('⚠️ the 500-entry returns map is stripped before the client prop',
  /const \{ returns, \.\.\.initialPerf \} = perf \|\| \{\};/.test(page) && !/initialPerf=\{perf\}/.test(leaks),
  leaks);
ok('…and the page stays statically regenerated on the shared window',
  /export const revalidate = 300;/.test(page));
ok('…and the stale "no market-data decision to make here" premise is corrected in place',
  !/There is no market-data decision to make here/.test(read('../src/app/markets/page.jsx')));

// ── 7. THE MARKUP A CRAWLER READS ──────────────────────────────────────────
L('7. the markup');
const client = read('../src/app/markets/MarketsClient.jsx');
const sclient = strip(client);
ok('both research sections are rendered from the server props',
  /<SessionPerformance perf=\{initialPerf\} \/>/.test(sclient)
  && /<CatalystMoves moves=\{initialMoves\} perf=\{initialPerf\} \/>/.test(sclient));
ok('…as real tables with a head, a body and a visible caption',
  (sclient.match(/<thead>/g) || []).length >= 2
  && (sclient.match(/<tbody>/g) || []).length >= 2
  && (sclient.match(/<caption/g) || []).length >= 2);
ok('…under headings rather than styled spans',
  (sclient.match(/<h2 /g) || []).length >= 3, String((sclient.match(/<h2 /g) || []).length));
ok('…with every date machine-readable through the shared component',
  /from '\.\.\/\.\.\/lib\/date-text\.mjs'/.test(sclient)
  && (sclient.match(/<DateText /g) || []).length >= 8,
  String((sclient.match(/<DateText /g) || []).length));
// A formatter called bare in JSX is a date a machine cannot read — the state /dividends was in.
ok('…and no date is rendered by a bare formatter call',
  !/\{fmtDay\(/.test(sclient) && !/\{fmtLong\(/.test(sclient));
// ⚠️ HIDDEN BY CSS, NOT OMITTED. A conditional render would hand a phone-rendered crawl less
// research than a desktop one.
// ⚠️ COUNT THE `wide` ATTRIBUTES, NOT THE CLASS NAME. The class name appears exactly three times —
// once in TH, once in TD, once in the media query — because the components take a boolean and
// decide the className themselves. The first version of this assertion counted the string and
// demanded more than six, which failed against entirely correct markup: it was testing how the
// component was factored rather than what it renders.
ok('wide columns stay available on mobile through local table scrolling',
  /cp-market-scroll table\{min-width:820px\}/.test(client) && /overflowX: 'auto'/.test(client)
  && !/\.cp-mk-wide\s*\{\s*display:\s*none/.test(client)
  && /className=\{wide \? 'cp-mk-wide' : undefined\}/.test(client)
  && (client.match(/ wide(=\{true\})?[\s/>]/g) || []).length >= 10,
  String((client.match(/ wide(=\{true\})?[\s/>]/g) || []).length) + ' wide cells');
ok('"Largest by market cap" is never called a gainer',
  /Largest by market cap/.test(client) && !/top gainer|biggest gainer/i.test(client));
// Collapse JSX whitespace before matching prose: the sentence wraps across source lines, and a
// regex with one literal space in it was asserting the line width of the file.
const flat = client.replace(/\s+/g, ' ');
ok('…and the sourcing line no longer claims the page carries no returns',
  /no last-sale prices, no quotes and no intraday data/.test(flat)
  && !/No last-sale prices\. Not financial advice\./.test(flat));

console.log(`\n${pass} passed, ${fails.length} failed${MUT ? `   [mutation: ${MUT}]` : ''}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
