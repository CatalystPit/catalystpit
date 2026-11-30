// CONSENSUS PAYLOAD: that the projection sends less without sending less MEANING.
//
// The defect this pins is not a slow page — it is the shape of the mistake that a field projection
// invites. Dropping a field a component reads does not throw; it arrives as `undefined`, the
// optional chain swallows it, and a card renders a fallback label or an empty source list while
// every suite stays green. So the read set is RE-DERIVED FROM THE COMPONENT SOURCES on every run
// rather than written down once beside the projection.
//
// Three promises:
//   1. Every top-level row field the consensus clients read is in the view they are served.
//   2. Each field the projection drops is read by nothing that renders.
//   3. A truncated response says so, and the fat default is still fat.
//
//   node scripts/verify-consensus-payload.mjs             (no DATABASE_URL needed)
//   node scripts/verify-consensus-payload.mjs --live      (also measures production)
//   node scripts/verify-consensus-payload.mjs --mutate=<hook>
import { readFile } from 'node:fs/promises';
import {
  ROW_FIELDS, VIEWS, FULL_VIEW, DEFAULT_VIEW, MAX_LIMIT,
  parseBoardQuery, projectRow, projectBoard,
} from '../src/lib/consensus/board-projection.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mutating = (hook) => MUT === hook;

/**
 * ⚠️ COMMENTS ARE STRIPPED BEFORE ANYTHING IS DERIVED FROM A SOURCE FILE, and this suite exists
 * partly because of what happens when they are not. ConsensusTeaser.jsx contains the line
 * "this one read `r.normalised`, a V2.1 field the V3.8 payload no longer carries" — prose
 * describing a field that was REMOVED. A read-set scan that sees it adds `normalised` to the
 * contract and the projection grows a field nothing wants, forever, with an assertion defending it.
 * Five assertions in this repo have matched their own documentation; this is the guard against the
 * sixth.
 */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/** Top-level row fields a component reads, as `r.x`, `r?.x`, `row.x`, `row?.x`. */
function readSet(src) {
  const body = stripComments(src);
  const found = new Set();
  for (const m of body.matchAll(/\b(?:r|row)\s*\??\.\s*([A-Za-z_$][\w$]*)/g)) found.add(m[1]);
  // Response-level and DOM-level members that are not row fields.
  for (const k of ['json', 'ok', 'status', 'rows', 'replace', 'map', 'filter', 'slice', 'length',
    'find', 'reason', 'headers', 'text', 'body', 'url', 'type']) found.delete(k);
  return found;
}

const SOURCES = {
  board: ['src/app/consensus/SetupCard.jsx', 'src/app/consensus/ConsensusClient.jsx'],
  teaser: ['src/components/ConsensusTeaser.jsx'],
};

console.log('— read set derived from the components —');
const derived = {};
for (const [view, files] of Object.entries(SOURCES)) {
  const sets = await Promise.all(files.map(async (f) => readSet(await readFile(f, 'utf8'))));
  derived[view] = new Set(sets.flatMap((s) => [...s]));
  console.log(`  ${view.padEnd(7)} ${[...derived[view]].sort().join(' ')}`);
}

// The published board's actual field inventory, as measured on production 2026-11-30. Kept here so
// a field that a component reads but the ROW NEVER CARRIES is reported as the gap it is, instead of
// being quietly added to the projection as though it were a dependency.
const ROW_INVENTORY = new Set(['_consensusFamilies', '_significant', 'activeFamilies',
  'alignmentMeaningful', 'calculatedAt', 'canonical', 'consensusV1', 'degraded', 'driver',
  'evidenceCount', 'evidence_layer', 'failedFamilies', 'families', 'highSignificance',
  'inactiveFamilies', 'join_layer', 'leanDown', 'leanMixed', 'leanUp', 'market', 'priority',
  'reaction_layer', 'reading', 'setup', 'ticker', 'version', 'why']);

console.log('— 1. every field a client reads is served to it —');
for (const [view, want] of Object.entries(derived)) {
  const served = new Set(mutating('dropfield') ? ROW_FIELDS[view].filter((f) => f !== 'families') : ROW_FIELDS[view]);
  for (const f of want) {
    if (!ROW_INVENTORY.has(f)) continue;   // absent from the row itself — see `state` in the module
    ok(`${view} serves ${f}`, served.has(f), `${f} is read by ${view} and not in its field set`);
  }
}
// `state` is the one field both components reference and no row carries. The projection must NOT
// list it: a field set is a claim about the payload, and listing an absent key would make the suite
// agree with a contract the data never honoured.
ok('state is not claimed by either view',
  !ROW_FIELDS.board.includes('state') && !ROW_FIELDS.teaser.includes('state'));
ok('state really is absent from the row inventory', !ROW_INVENTORY.has('state'));
ok('normalised is not claimed by either view',
  !ROW_FIELDS.board.includes('normalised') && !ROW_FIELDS.teaser.includes('normalised'),
  'normalised appears only in a comment recording its removal');

console.log('— 2. what is dropped is read by nothing that renders —');
const allRead = new Set([...derived.board, ...derived.teaser]);
const dropped = [...ROW_INVENTORY].filter((f) => !ROW_FIELDS.board.includes(f) && !ROW_FIELDS.teaser.includes(f));
ok('something is actually dropped', dropped.length >= 6, `dropped ${dropped.length}`);
for (const f of dropped) ok(`${f} is read by no client`, !allRead.has(f));
for (const f of ['_consensusFamilies', 'evidence_layer', 'reaction_layer', 'join_layer', 'consensusV1', 'priority']) {
  ok(`${f} is dropped from the board view`, !ROW_FIELDS.board.includes(f));
}
// The two fields that are NOT interchangeable between the views, which is the whole reason there
// are two views rather than one slimmer payload.
ok('_significant is served to the teaser only',
  ROW_FIELDS.teaser.includes('_significant') && !ROW_FIELDS.board.includes('_significant'));
ok('canonical and market are served to the board only',
  ROW_FIELDS.board.includes('canonical') && ROW_FIELDS.board.includes('market')
  && !ROW_FIELDS.teaser.includes('canonical') && !ROW_FIELDS.teaser.includes('market'));

console.log('— 3. the projection mechanics —');
const row = { ticker: 'AAPL', canonical: { a: 1 }, _consensusFamilies: [1, 2, 3], driver: { headline: 'x' }, setup: {}, families: {}, market: {}, reading: {}, highSignificance: {}, why: 'w', _significant: [1] };
const pb = projectRow(row, 'board');
ok('board projection keeps canonical', !!pb.canonical);
ok('board projection removes _consensusFamilies', !('_consensusFamilies' in pb));
ok('board projection removes _significant', !('_significant' in pb));
const pt = projectRow(row, 'teaser');
ok('teaser projection keeps _significant', !!pt._significant);
ok('teaser projection removes canonical', !('canonical' in pt));
ok('absent fields stay absent rather than becoming null',
  !('degraded' in projectRow({ ticker: 'A' }, 'board')));
ok('an unknown view returns the row untouched',
  projectRow(row, 'nope')._consensusFamilies?.length === 3);

const q = (s) => parseBoardQuery(new URLSearchParams(s));
ok('no query is the full view', q('').view === (mutating('thindefault') ? 'board' : FULL_VIEW));
ok('DEFAULT_VIEW is full', DEFAULT_VIEW === FULL_VIEW, 'a narrow default silently breaks unenumerated callers');
ok('a known view is honoured', q('view=teaser').view === 'teaser');
ok('a typo costs bytes, not fields', q('view=teaserr').view === FULL_VIEW);
ok('limit parses', q('limit=3').limit === 3);
ok('limit is capped', q(`limit=${MAX_LIMIT + 9000}`).limit === MAX_LIMIT);
ok('a junk limit is no limit', q('limit=-4').limit === null && q('limit=abc').limit === null);
ok('both views are declared', VIEWS.includes('board') && VIEWS.includes('teaser') && !VIEWS.includes(FULL_VIEW));

const many = Array.from({ length: 10 }, (_, i) => ({ ...row, ticker: `T${i}` }));
const three = projectBoard(many, { view: 'teaser', limit: 3 });
ok('a slice is a slice', three.rows.length === 3);
ok('a slice reports the whole board', three.total === 10);
ok('a slice says it is truncated', three.truncated === (mutating('hidetruncation') ? false : true));
const whole = projectBoard(many, { view: 'board' });
ok('an unlimited response is not truncated', whole.truncated === false && whole.rows.length === 10);
ok('the view travels with the rows', three.view === 'teaser');

console.log('— 4. the clients ask for the view they can prove they need —');
const client = stripComments(await readFile('src/app/consensus/ConsensusClient.jsx', 'utf8'));
const teaser = stripComments(await readFile('src/components/ConsensusTeaser.jsx', 'utf8'));
ok('ConsensusClient requests view=board', /consensus-board\?view=board/.test(client));
ok('the teaser requests three rows rather than slicing 178',
  /consensus-board\?view=teaser&limit=3/.test(mutating('fatteaser') ? "fetch('/api/consensus-board'" : teaser));
const route = stripComments(await readFile('src/app/api/consensus-board/route.js', 'utf8'));
ok('the route projects', /projectBoard\(/.test(route) && /parseBoardQuery\(/.test(route));
ok('the route publishes total and truncated', /\btotal,/.test(route) && /\btruncated,/.test(route));
ok('the route still reads the published board, never rebuilds on a request',
  /readPublishedBoard\(\)/.test(route) && !/\brebuildBoard\s*\(/.test(route));

console.log('— 5. nothing server-side lost its inputs —');
const setupBoard = await readFile('src/lib/consensus/setup-board.js', 'utf8');
ok('whyThisIsHere still receives _significant and _consensusFamilies',
  /significantFamilies:\s*s\._significant/.test(setupBoard) && /consensusFamilies:\s*s\._consensusFamilies/.test(setupBoard),
  'the projection must not be mistaken for a build-time removal');
const cross = await readFile('src/lib/scan/cross-source.mjs', 'utf8');
ok('the cross-source views still read the stored families sheet', /families/.test(cross));
const home = await readFile('src/lib/home-server.mjs', 'utf8');
ok('the homepage server-renders from the published KV board, never through the API',
  /boardKey\(\)/.test(home) && /LAST_GOOD_KEY/.test(home) && !/fetch\(.\/api\/consensus-board/.test(home));
// ⚠️ THE TWO COPIES OF THE TEASER MUST AGREE ABOUT WHICH FIELDS EXIST. The server renders
// initialRows into the HTML and the client then refetches; if one copy carried `driver` and the
// other did not, the module would change its own sentence on hydration — the same class of defect
// that once gave the crawler a different lead story than the reader. One projection, one shape.
ok('the server-rendered teaser rows use the same projection as the route',
  /projectRow\(r,\s*.teaser.\)/.test(stripComments(home)),
  'home-server must project to the teaser view, not ship full rows into the HTML');
const rooms = stripComments(await readFile('src/lib/rooms-server.mjs', 'utf8'));
ok('the prerendered /consensus board is projected too',
  /projectRow\(r,\s*.board.\)/.test(mutating('fatssrboard') ? 'const rows = board.rows.map(displayFacts);' : rooms),
  'initialBoard is serialised into the page HTML — unprojected it is 2.62 MB inside the document');
ok('the prerendered board still carries every row, only fewer fields',
  /board\.rows\.map\(displayFacts\)/.test(rooms) && !/\.slice\(0,\s*\d+\)\.map\(displayFacts\)/.test(rooms),
  'truncating the SSR board would hide rows from crawlers that the client then shows');

if (process.argv.includes('--live')) {
  console.log('— 6. production —');
  const base = 'https://catalystpit.com/api/consensus-board';
  const get = async (u) => {
    const t = Date.now();
    const r = await fetch(u, { headers: { 'accept-encoding': 'gzip' } });
    const text = await r.text();
    return { bytes: Buffer.byteLength(text), ms: Date.now() - t, json: JSON.parse(text), status: r.status };
  };
  try {
    const [full, board, tease] = await Promise.all([get(base), get(`${base}?view=board`), get(`${base}?view=teaser&limit=3`)]);
    console.log(`  full   ${(full.bytes / 1048576).toFixed(2)} MB  ${full.ms}ms  ${full.json.rows.length} rows`);
    console.log(`  board  ${(board.bytes / 1048576).toFixed(2)} MB  ${board.ms}ms  ${board.json.rows.length} rows`);
    console.log(`  teaser ${(tease.bytes / 1024).toFixed(1)} KB  ${tease.ms}ms  ${tease.json.rows.length} rows of ${tease.json.total}`);
    ok('the board view is materially smaller than the full one', board.bytes < full.bytes * 0.7);
    ok('the teaser view is a fraction of the board', tease.bytes < board.bytes * 0.05);
    ok('the teaser still carries the whole board count', tease.json.total >= tease.json.rows.length);
    ok('every board row still has what the card needs',
      board.json.rows.every((r) => r.ticker && r.canonical && r.families));
    ok('no board row still carries a build-only field',
      board.json.rows.every((r) => !('_consensusFamilies' in r) && !('evidence_layer' in r)));
  } catch (e) { console.error(`  live checks skipped: ${e.message}`); }
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
process.exit(fail ? 1 : 0);
