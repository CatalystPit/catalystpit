// Does a saved screen come back as the screen that was saved?
//
// ⚠️ THE SECONDARY SORT WENT MISSING AT FOUR SEPARATE POINTS, and each one looked fine on its own:
// the POST body did not send it, the API built its JSON blob only when a ticker was present, the
// response shape did not read it back, and loadSaved did not pass it on. A saved Insider Clusters
// screen therefore reloaded ranked by distinct buyers alone — the same rows in a different order,
// with nothing on screen to say the user's saved work had been reordered.
//
// ⚠️ IT TESTS THE WHOLE ROUND TRIP AS PURE DATA, no network and no database, because what broke was
// the SHAPE handed between the four stages rather than any one of them. The API's own `shape` and
// column-blob builder are reproduced from route.js and asserted against it, so a change there that
// drops the fields again fails here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { screenQuery, readScreen } from '../src/lib/screener-state.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};

const SORTS = ['ticker', 'insiderNet90d', 'insiderBuyers90d', 'fundNetQoq', 'marketCap', 'changePct'];
const VIEWS = ['Overview', 'Ownership', 'Technical'];

// ── The two halves of the API, mirrored from app/api/screener/saved/route.js ─────────────────────
const buildColumns = (b, scope) => {
  if (b?.columns) return JSON.stringify(b.columns);
  if (scope !== 'screener') return null;
  const blob = {};
  if (b?.ticker) blob.screenerTicker = String(b.ticker).slice(0, 64);
  if (b?.sort2) { blob.sort2 = String(b.sort2).slice(0, 40); blob.dir2 = b?.dir2 === 'asc' ? 'asc' : 'desc'; }
  return Object.keys(blob).length ? JSON.stringify(blob) : null;
};
const safe = (v) => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; } };
const shape = (r) => ({
  id: r.id, name: r.name, filters: safe(r.filters), sortBy: r.sortBy, sortDir: r.sortDir, view: r.view,
  columns: safe(r.columns), ticker: safe(r.columns)?.screenerTicker || '',
  sort2: safe(r.columns)?.sort2 || null, dir2: safe(r.columns)?.dir2 || null,
});

// ⚠️ AND THE MIRROR IS CHECKED AGAINST THE REAL FILE, or this test drifts into testing itself.
const route = fs.readFileSync(new URL('../src/app/api/screener/saved/route.js', import.meta.url), 'utf8');
ok('the API reads sort2 back out of columns', /sort2:\s*safe\(r\.columns\)\?\.sort2/.test(route));
ok('the API stores sort2 into the columns blob', /blob\.sort2\s*=/.test(route));
ok('…and no longer requires a ticker to build that blob',
  !/scope === 'screener' && b\?\.ticker && !b\.columns/.test(route));
const client = fs.readFileSync(new URL('../src/app/screener/ScreenerClient.jsx', import.meta.url), 'utf8');
ok('the client POSTs sort2 and dir2', /sortDir: dir, sort2, dir2/.test(client));
ok('loadSaved passes them to screenQuery', /sort2: s\.sort2 \|\| null/.test(client));

// ── 1. SAVE -> RELOAD, WITH A SECONDARY SORT ────────────────────────────────────────────────────
const clusters = {
  filters: { assetType: { eq: 'Stock' }, insiderBuy90d: { eq: true }, insiderBuyers90d: { min: 2 } },
  sort: 'insiderBuyers90d', dir: 'desc', sort2: 'insiderNet90d', dir2: 'desc',
  view: 'Ownership', ticker: '', page: 0,
};
const postBody = { name: 'Clusters', filters: clusters.filters, sortBy: clusters.sort, sortDir: clusters.dir,
  sort2: clusters.sort2, dir2: clusters.dir2, view: clusters.view, ticker: clusters.ticker };
const row = { id: 1, name: 'Clusters', filters: JSON.stringify(postBody.filters), sortBy: postBody.sortBy,
  sortDir: postBody.sortDir, view: postBody.view, columns: buildColumns(postBody, 'screener') };
const loaded = shape(row);
ok('a saved screen keeps its secondary sort', loaded.sort2 === 'insiderNet90d' && loaded.dir2 === 'desc',
  `sort2=${loaded.sort2} dir2=${loaded.dir2}`);
// ⚠️ THE BLOB MUST FORM WITHOUT A TICKER — the exact case the old condition dropped.
ok('…even though the screen has no ticker', row.columns !== null, String(row.columns));

const reloaded = readScreen(screenQuery({
  filters: loaded.filters, sort: loaded.sortBy, dir: loaded.sortDir,
  sort2: loaded.sort2, dir2: loaded.dir2, view: loaded.view, ticker: loaded.ticker, page: 0,
}), SORTS, VIEWS);
ok('…and reloading reproduces the exact ranking',
  reloaded.sort === 'insiderBuyers90d' && reloaded.sort2 === 'insiderNet90d' && reloaded.dir2 === 'desc');
ok('…and the filters survive the round trip', JSON.stringify(reloaded.filters) === JSON.stringify(clusters.filters));

// ── 2. BACKWARD COMPATIBILITY: A SCREEN SAVED BEFORE sort2 EXISTED ──────────────────────────────
// ⚠️ THE REAL SHAPE OF AN OLD ROW: columns is either null or holds only screenerTicker.
for (const [label, columns] of [['columns null', null], ['columns with only a ticker', JSON.stringify({ screenerTicker: 'VOO' })]]) {
  const old = shape({ id: 2, name: 'Legacy', filters: JSON.stringify({ price: { min: 5 } }),
    sortBy: 'marketCap', sortDir: 'desc', view: 'Overview', columns });
  ok(`a legacy screen (${label}) has no secondary sort`, old.sort2 === null && old.dir2 === null);
  const q = screenQuery({ filters: old.filters, sort: old.sortBy, dir: old.sortDir,
    sort2: old.sort2, dir2: old.dir2, view: old.view, ticker: old.ticker, page: 0 });
  ok(`…and its link is unchanged (${label})`, !q.includes('sort2') && !q.includes('dir2'), q.slice(0, 70));
  const back = readScreen(q, SORTS, VIEWS);
  ok(`…and it reloads exactly as before (${label})`,
    back.sort === 'marketCap' && back.sort2 === null && back.ticker === (columns ? 'VOO' : ''));
}

// ── 3. TERMINAL COLUMN LAYOUTS ARE NOT TRAMPLED ─────────────────────────────────────────────────
// ⚠️ route.js warns "Leave Terminal column arrays untouched". An explicit b.columns must still win,
// or restructuring the blob would overwrite somebody's saved column layout.
const termCols = ['ticker', 'price', 'rsi14'];
const term = buildColumns({ columns: termCols, ticker: 'X', sort2: 'fundNetQoq' }, 'terminal');
assert.deepEqual(JSON.parse(term), termCols);
ok('an explicit columns array still wins', JSON.stringify(JSON.parse(term)) === JSON.stringify(termCols));
ok('a non-screener scope stores no screener blob', buildColumns({ ticker: 'X', sort2: 'fundNetQoq' }, 'terminal') === null);

// ── 4. A HOSTILE OR MALFORMED STORED BLOB ───────────────────────────────────────────────────────
// ⚠️ sort2 FROM STORAGE IS STILL VALIDATED BY readScreen. The gate that matters is the sorts
// whitelist, so a stored key that is no longer a real column clamps instead of reaching SQL.
const bogus = shape({ id: 3, name: 'Bogus', filters: '{}', sortBy: 'marketCap', sortDir: 'desc',
  view: 'Overview', columns: JSON.stringify({ sort2: 'dropTable', dir2: 'sideways' }) });
const clamped = readScreen(screenQuery({ filters: {}, sort: bogus.sortBy, dir: bogus.sortDir,
  sort2: bogus.sort2, dir2: bogus.dir2, view: 'Overview', ticker: '', page: 0 }), SORTS, VIEWS);
ok('an unknown stored sort2 is refused, not executed', clamped.sort2 === null && clamped.settingsRefused === true);
ok('…and the primary sort and filters survive it', clamped.sort === 'marketCap');

console.log(failures ? `\n  ${failures} FAILURE(S)\n` : '\n  the saved screen lifecycle preserves its ranking\n');
process.exit(failures ? 1 : 0);
