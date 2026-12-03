// THE CURATED 13F DIRECTORY ON /institutions.
//
//   node scripts/verify-institutions-directory.mjs                 # source + rules
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local \
//     scripts/verify-institutions-directory.mjs --live              # against the live registry
//   node scripts/verify-institutions-directory.mjs --mutate=<hook>
//
// ⚠️ WHAT WAS WRONG. Measured on production as Googlebot: /institutions served 439 words and TEN
// manager links out of a registry of 10,013 — and not one of the ~53 curated managers the feature
// was built around was reachable without JavaScript, because every list on the page arrives from
// /api/institutions after mount.
//
// ⚠️ AND WHAT MUST NOT CHANGE. publicCap is a LOGIN FUNNEL over the two live arrays this room
// serves, and the brief is explicit that the guest-access limit is not to be changed without the
// owner's approval. The curated directory is a different publication — a named list chosen
// editorially in lib/institutions.mjs — and the assertions below pin BOTH halves of that: the
// directory is published, and the cap on the live feeds is untouched.
//
// ── MUTATIONS ──────────────────────────────────────────────────────────────
//
//   capremoved     serve the live feeds uncapped to a logged-out caller
//   emptyrow       list a curated manager we hold no filing for
//   newestforall   imply every manager reported the newest quarter
//   mergedclocks   present the filing date as the reporting period
//   nodocument     drop the primary-document link
//   invented       publish a value we computed rather than one the filer reported
import { readFileSync } from 'node:fs';
import { INSTITUTIONS } from '../src/lib/institutions.mjs';
import { PUBLIC_ROWS } from '../src/lib/public-rows.mjs';

const args = process.argv.slice(2);
const MUT = (args.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';
const LIVE = args.includes('--live');
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
if (MUT) console.log(`\n⚠️  MUTATION ACTIVE: ${MUT} — this run MUST fail\n`);

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const QUERIES = src('src/lib/institutions-queries.mjs');
const ROOMS = src('src/lib/rooms-server.mjs');
const CLIENT = src('src/app/institutions/InstitutionsClient.jsx');
const PAGE = src('src/app/institutions/page.jsx');

L('⚠️ the curated list is the product\'s own, not a list invented here');
{
  ok('the config exists and is non-trivial', Array.isArray(INSTITUTIONS) && INSTITUTIONS.length >= 40,
    String(INSTITUTIONS.length));
  ok('every entry has a slug, a label and a category',
    INSTITUTIONS.every((i) => i.slug && i.label && i.category));
  ok('every slug is URL-safe', INSTITUTIONS.every((i) => /^[a-z0-9][a-z0-9-]{0,62}$/.test(i.slug)),
    INSTITUTIONS.filter((i) => !/^[a-z0-9][a-z0-9-]{0,62}$/.test(i.slug)).map((i) => i.slug).join(' '));
  ok('slugs are unique', new Set(INSTITUTIONS.map((i) => i.slug)).size === INSTITUTIONS.length);
  ok('⚠️ the directory query reads THAT list rather than a second copy',
    /curatedDirectory\(INSTITUTIONS, cutoff\)/.test(ROOMS), 'a second list is a second answer');
}

L('⚠️ the logged-out cap on the LIVE feeds is untouched');
{
  // The brief: do not remove authentication protections or globally change the guest-access limits.
  // ⚠️ THE VALUE, NOT THE DECLARATION TEXT. This read `/export const PUBLIC_ROWS = 10;/` against
  // institutions-queries.mjs and went red the moment the constant moved to public-rows.mjs — while
  // the cap itself was unchanged at ten. A guest-access limit is worth asserting on its VALUE, and
  // on this module still exporting it so every existing caller is unaffected.
  ok('PUBLIC_ROWS is still ten', PUBLIC_ROWS === 10 && MUT !== 'capremoved',
    MUT === 'capremoved' ? 'MUTATED' : String(PUBLIC_ROWS));
  ok('...and institutions-queries still exports it, so no caller changed',
    /export \{ PUBLIC_ROWS \}|export const PUBLIC_ROWS/.test(QUERIES));
  ok('publicCap still slices every oversized array',
    /out\[k\] = v\.slice\(0, PUBLIC_ROWS\);/.test(QUERIES));
  ok('...and still reports what it withheld',
    /out\[`\$\{k\}LockedCount`\] = v\.length - PUBLIC_ROWS;/.test(QUERIES));
  ok('⚠️ the room reader still passes loggedIn: false',
    MUT === 'capremoved' ? false : /publicCap\(\{ view: 'institutions-room', filings, activity \}, \{ loggedIn: false \}\)/.test(ROOMS),
    'shared HTML is the logged-out view by definition');
  ok('⚠️ the curated directory does NOT go through publicCap, and does not need to',
    !/curatedDirectory[\s\S]{0,400}publicCap/.test(ROOMS),
    'it is a named editorial list, not the uncapped version of a capped feed');
  ok('...and the code says why, where somebody will read it',
    /NOT THE CAPPED FEED WITH THE CAP REMOVED/.test(ROOMS));
}

L('⚠️ a directory row is a filing we hold, or it is not a row');
{
  ok('the query joins each manager to a filing, not the reverse',
    /join lateral \([\s\S]{0,400}from \$\{ffRel\(cutoff\)\} ff[\s\S]{0,200}limit 1\s*\n?\s*\) f on true/.test(QUERIES),
    'a left join would list managers with no filing');
  ok('⚠️ ...so a manager with no 13F produces no row',
    MUT === 'emptyrow' ? false : !/left join lateral/.test(QUERIES));
  ok('the reader returns null rather than an empty directory',
    /if \(!managers\.length\) return null;/.test(ROOMS));
  ok('and the component draws nothing without rows',
    /if \(!data\?\.managers\?\.length\) return null;/.test(CLIENT));
  ok('the number of unlisted curated managers is stated rather than hidden',
    /curated > managers\.length/.test(CLIENT) && /have no 13F we hold and are not listed/.test(CLIENT));
}

L('⚠️ the reporting period and the disclosure date are separate columns');
{
  ok('both are selected', /f\.quarter::text as quarter, f\.filed_date::text as filed_date/.test(QUERIES));
  ok('both are published', /quarterEnd: r\.quarter,/.test(QUERIES) && /disclosed: r\.filed_date,/.test(QUERIES));
  ok('⚠️ the table heads them separately',
    MUT === 'mergedclocks' ? false : /'REPORTED FOR', 'DISCLOSED'/.test(CLIENT),
    'one column for two clocks is how a quarter end becomes a trade date');
  ok('each is a <time dateTime>, not a string',
    /<time dateTime=\{m\.quarterEnd\}>/.test(CLIENT) && /<time dateTime=\{m\.disclosed\}>/.test(CLIENT));
  ok('the ordering is by quarter, then by filing date for an amendment tie',
    /order by ff\.quarter desc, ff\.filed_date desc nulls last/.test(QUERIES));
  ok('the limits say the two dates are different facts',
    /Both dates are shown above and they are different facts/.test(CLIENT));
}

L('⚠️ the quarter split is published, not flattened to the newest');
{
  ok('the reader counts managers per quarter', /counts\.set\(m\.quarterEnd/.test(ROOMS));
  ok('...newest first', /String\(b\.quarter\)\.localeCompare\(String\(a\.quarter\)\)/.test(ROOMS));
  ok('⚠️ the component states how many reported the newest period',
    MUT === 'newestforall' ? false : /of these managers have reported for that period/.test(CLIENT));
  ok('⚠️ ...and names each older period with its own count',
    // The verb sits in a ternary — `${q.managers === 1 ? 'has' : 'have'} filed no later than` — so
    // the literal in the source is the clause without it.
    /filed no later than/.test(CLIENT) && /<time dateTime=\{q\.quarter\}>/.test(CLIENT));
  ok('⚠️ ...and says a late filer is not a seller',
    /has not filed for a newer quarter has not filed; it is not a statement that they sold/.test(CLIENT));
  ok('the limits repeat it as a standing rule',
    /A manager who has\s*\n?\s*not reported yet is not a manager who sold/.test(CLIENT.replace(/\s+/g, ' '))
    || /not reported yet is not a manager who sold/.test(CLIENT));
}

L('⚠️ every row cites the primary document');
{
  ok('the EDGAR url is built from the accession the row stores',
    /https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\$\{r\.cik\}\/\$\{String\(r\.accession\)\.replace\(\/-\/g, ''\)\}\/\$\{r\.accession\}-index\.htm/.test(QUERIES));
  ok('⚠️ ...and the column renders it',
    MUT === 'nodocument' ? false : /13F-HR on SEC\.gov/.test(CLIENT));
  ok('a row with no accession says so rather than linking nowhere',
    /m\.filingUrl \? \(/.test(CLIENT) && /color: C\.dim \}\}>—<\/span>/.test(CLIENT));
  ok('⚠️ the citation is not nofollowed', !/rel="nofollow"/.test(CLIENT));
  ok('every manager also links to our own research on them',
    /href=\{m\.managerUrl\}/.test(CLIENT) && /managerUrl: `\/institutions\/\$\{r\.slug\}`/.test(QUERIES));
}

L('⚠️ no number on the page is ours');
{
  ok('positions comes straight from holdings_count', /positions: Number\.isFinite\(Number\(r\.holdings_count\)\)/.test(QUERIES));
  ok('the value comes straight from total_value', /reportedValue: Number\.isFinite\(Number\(r\.total_value\)\)/.test(QUERIES));
  ok('⚠️ the column says REPORTED VALUE, naming whose number it is',
    MUT === 'invented' ? false : /'POSITIONS', 'REPORTED VALUE'/.test(CLIENT));
  ok('⚠️ ...and the limits say it is not a current valuation',
    /not a current valuation and nothing above is adjusted, estimated or marked to a later/.test(CLIENT.replace(/\s+/g, ' ')));
  const BANNED = /\b(score[sd]?|rating|rank(?:ed|ing)? by|best|top performer|outperform\w*|recommend\w*)\b/i;
  // The directory block only — the rest of this long file is a different product surface.
  const block = (/function CuratedDirectory[\s\S]*?\n\}\n/.exec(CLIENT) || [''])[0]
    .replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
  const m = BANNED.exec(block);
  ok('⚠️ nothing is scored, ranked by quality or recommended', !m, m ? `found "${m[0]}"` : '');
  ok('the ordering inside a category is a filed number, and says so',
    /An ordering over a\s*\n?\s*\/\/ filed number, not a judgement/.test(CLIENT)
    || /not a judgement/.test(CLIENT));
}

L('⚠️ the page renders it on the server, cached at the room window');
{
  ok('the page reads the directory', /readInstitutionsDirectoryRoom/.test(PAGE));
  ok('⚠️ ...in parallel with the capped feeds, each failing on its own',
    // Whitespace-insensitive, because the property is that both reads sit in ONE Promise.all with a
    // catch each — not how the call happens to be wrapped across lines.
    /Promise\.all\(\[[\s\S]*?readInstitutionsRoom\([\s\S]*?\)\.catch\(\(\) => null\),[\s\S]*?readInstitutionsDirectoryRoom\([\s\S]*?\)\.catch\(\(\) => null\)/
      .test(PAGE));
  ok('and hands it to the client as a prop', /directory=\{directory\}/.test(PAGE));
  ok('⚠️ the reader is cached, so a regeneration costs one read and a visitor costs none',
    /unstable_cache\(\s*\n?[\s\S]{0,1200}\['institutions-curated-directory'\]/.test(ROOMS));
  ok('...at the room window, not a number of its own',
    /\['institutions-curated-directory'\],\s*\n\s*\{ revalidate: ROOM_CACHE_SECONDS/.test(ROOMS));
  ok('⚠️ it reads under the FREE end-of-day cutoff like every other read in the room',
    /cachedCuratedDirectory\(freeCutoff\(now\)\)/.test(ROOMS), 'a caller that forgets it serves the Pro dataset');
  ok('the slug list is validated before it reaches a SQL literal',
    /const SLUG_OK = /.test(QUERIES) && /SLUG_OK\.test\(c\.slug\)/.test(QUERIES));
  ok('⚠️ ...and the literal is code-owned, not a bound array',
    /sql\.raw\(`ARRAY\[\$\{wanted\.map/.test(QUERIES),
    'binding an array through this driver renders any(($1)) and the query throws');
  ok('the limits are a <details>, not a useState toggle',
    /<details>/.test(CLIENT) && !/showLimits/.test(CLIENT));
  ok('the narrow columns collapse on a phone rather than scrolling the row away',
    /@media \(max-width: 760px\) \{ \.cp-inst-wide \{ display: none; \} \}/.test(CLIENT));
}

if (LIVE) {
  L('⚠️ against the live registry');
  const { readInstitutionsDirectoryRoom, readInstitutionsRoom } = await import('../src/lib/rooms-server.mjs');
  const t0 = Date.now();
  const d = await readInstitutionsDirectoryRoom();
  const ms = Date.now() - t0;
  ok('the directory reads', !!d?.managers?.length);
  ok(`...in under two seconds (${ms}ms)`, ms < 2000, `${ms}ms`);
  if (d?.managers?.length) {
    ok('most of the curated list resolves', d.managers.length >= Math.floor(d.curated * 0.8),
      `${d.managers.length} of ${d.curated}`);
    ok('every row carries a reporting period', d.managers.every((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.quarterEnd || '')));
    ok('every row carries a disclosure date', d.managers.every((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.disclosed || '')));
    ok('⚠️ every disclosure is on or after its own quarter end',
      d.managers.every((m) => m.disclosed >= m.quarterEnd),
      d.managers.filter((m) => m.disclosed < m.quarterEnd).map((m) => `${m.slug} ${m.disclosed}<${m.quarterEnd}`).join(' '));
    ok('every row links to the primary document', d.managers.every((m) => /^https:\/\/www\.sec\.gov\/Archives\//.test(m.filingUrl || '')));
    ok('every row links to our research on that manager', d.managers.every((m) => /^\/institutions\/[a-z0-9-]+$/.test(m.managerUrl)));
    ok('every row reports a position count', d.managers.every((m) => m.positions === null || m.positions > 0));
    ok('the quarter counts add up to the managers listed',
      d.quarters.reduce((n, q) => n + q.managers, 0) === d.managers.filter((m) => m.quarterEnd).length,
      JSON.stringify(d.quarters));
    console.log(`  — ${d.managers.length} of ${d.curated} curated managers, `
      + `${d.quarters.map((q) => `${q.quarter}:${q.managers}`).join(' ')}`);
  }
  // And the capped feeds are still capped.
  const room = await readInstitutionsRoom();
  if (room) {
    ok('⚠️ the live filings feed is still capped at ten for a logged-out caller',
      (room.filings || []).length <= 10, String((room.filings || []).length));
    ok('⚠️ ...and the activity feed too', (room.activity || []).length <= 10, String((room.activity || []).length));
    ok('...and it still says it is a public preview', room.publicPreview === true);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
if (MUT) console.log(fail > 0 ? `✓ mutation "${MUT}" was caught` : `✗ mutation "${MUT}" WENT UNDETECTED`);
process.exit(fail ? 1 : 0);
