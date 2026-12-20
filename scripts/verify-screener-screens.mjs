// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — /screener PUBLISHES ANSWERS, AND NONE OF THEM IS GATED
// ═══════════════════════════════════════════════════════════════════════════
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-screener-screens.mjs
//   ... --live                       also runs every screen against the real table
//   ... --mutate=HOOK
//
// ⚠️ 905 WORDS AND FIFTY TICKER LINKS, ALL OF THEM ANSWERING NOTHING. That was /screener measured on
// production as Googlebot at 375364c8: the default unfiltered opening table — LONA, LOOP, KYMR, RSG
// and forty-six others in whatever order the default ranking produced — on the URL that owns one of
// the highest-intent commercial phrases in the category. Real rows, real numbers, no question.
//
// The intent was already in the product, inside a `<select>`. This suite guards the three ways
// publishing it could go wrong, and two of the three ALREADY DID in the first run of this work:
//
//   1. A SCREEN COULD PUBLISH A GATED QUERY. /api/screener refuses a Pro-aggregate filter or sort to
//      a non-Pro caller, and a crawler is always one — so a server-rendered "Insider Buying" screen
//      would show a result the API declines to the same visitor a second later. FOUR of the seven
//      screens in the first draft were illegal for exactly this reason. Section 2.
//
//   2. A SCREEN COULD BE ARITHMETICALLY RIGHT AND USELESS. The first run against the real table
//      published Cayson Acquisition Corp, Eureka Acquisition Corp and GalaxyEdge Acquisition Corp
//      as "the most oversold stocks" — all at RSI exactly 0, all with a 0.00% change — and Aeon
//      Acquisition I Corp at RSI exactly 100 as the most overbought. Those are SPAC trusts that
//      barely trade, not momentum extremes. Section 3.
//
//   3. THE PROSE COULD DESCRIBE A DIFFERENT SCREEN FROM THE ONE THAT RAN. The criteria sentence, the
//      query and the link all have to come from one object, or the page states a filter it did not
//      apply and sends the reader somewhere else again. Section 4.
//
// MUTATION HOOKS:
//   --mutate=gatedscreen     publish a screen that filters by a Pro aggregate field
//   --mutate=gatedsort       publish a screen that ranks by a Pro aggregate field
//   --mutate=nofloor         drop the tradability floor from the RSI screens
//   --mutate=prosediverges   let the criteria sentence describe a bound the query does not apply
//   --mutate=hrefbare        link to the preset without the screen's own floor
//   --mutate=emptyisfailure  render a failed query as an empty screen
//   --mutate=nullsfirst      let unknown values outrank known ones
//   --mutate=totalisrows     report the row count as the matching total
import { readFileSync } from 'node:fs';
import { FILTERS, SORT_MAP } from '../src/lib/screener-filters.js';
import { isProAggregateField, PRO_AGGREGATE_FIELDS } from '../src/lib/screener-entitlement.mjs';
import {
  PRESETS, PUBLIC_SCREENS, screenConditions, screenHref,
} from '../src/lib/screener-presets.mjs';
import { ineligibleReason, runPublicScreens } from '../src/lib/screener-screens.mjs';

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

// ── 1. THE SCREENS ARE WELL FORMED ─────────────────────────────────────────
L('1. every published screen is a real screen');
ok('there are screens to publish', PUBLIC_SCREENS.length >= 5, String(PUBLIC_SCREENS.length));
ok('…each with a unique slug', new Set(PUBLIC_SCREENS.map((s) => s.slug)).size === PUBLIC_SCREENS.length);
ok('…each naming a preset that exists', PUBLIC_SCREENS.every((s) => !!PRESETS[s.name]),
  PUBLIC_SCREENS.filter((s) => !PRESETS[s.name]).map((s) => s.name).join(','));
ok('…each with a question a person would actually ask', PUBLIC_SCREENS.every((s) => /\?$/.test(s.question || '')));
ok('…each with a criteria sentence long enough to state the filter',
  PUBLIC_SCREENS.every((s) => (s.criteria || '').length > 80));
ok('…each with a heading that is not just the preset name',
  PUBLIC_SCREENS.every((s) => s.heading && s.heading !== s.name));
ok('…and every justifying column is a field the query selects',
  (() => {
    const FIELDS = /const FIELDS = \{([\s\S]*?)\n\};/.exec(read('../src/lib/screener-screens.mjs'));
    const names = [...(FIELDS?.[1] || '').matchAll(/^\s*([a-zA-Z][a-zA-Z0-9]*):/gm)].map((m) => m[1]);
    const missing = PUBLIC_SCREENS.flatMap((s) => (s.columns || []).filter((c) => !names.includes(c)));
    return missing.length === 0;
  })());

// ── 2. NOTHING GATED IS PUBLISHED (the defect that removed four screens) ───
L('2. no published screen is one the API would refuse (defect 1)');
ok('the gate list is non-empty and includes the flow aggregates',
  PRO_AGGREGATE_FIELDS.includes('insiderNet90d') && PRO_AGGREGATE_FIELDS.includes('congressBuy90d'));
for (const s of PUBLIC_SCREENS) {
  const why = ineligibleReason(s);
  ok(`${s.slug} is eligible`, why === null, String(why));
}
// ⚠️ THE GUARD ITSELF, EXERCISED ON THE SCREENS THAT WERE ACTUALLY REMOVED. Asserting the current
// list is clean proves nothing about whether the guard works; these four are the ones it caught.
const gated = mut('gatedscreen')
  ? { slug: 'x', name: 'Unusual Volume', sort: 'relVol', dir: 'desc', columns: [] }
  : { slug: 'x', name: 'Insider Buying', sort: 'marketCap', dir: 'desc', columns: [] };
ok('⚠️ a screen filtering by the Pro aggregate is refused',
  /insiderBuy90d/.test(String(ineligibleReason(gated))), String(ineligibleReason(gated)));
for (const name of ['Insider Accumulation', 'Congress Buying', 'Institutional Accumulation']) {
  const why = ineligibleReason({ slug: 'x', name, sort: 'marketCap', dir: 'desc', columns: [] });
  ok(`…as is "${name}"`, why !== null, String(why));
}
const sortGate = ineligibleReason(mut('gatedsort')
  ? { slug: 'x', name: 'Unusual Volume', sort: 'relVol', dir: 'desc', columns: [] }
  : { slug: 'x', name: 'Unusual Volume', sort: 'insiderNet90d', dir: 'desc', columns: [] });
ok('⚠️ a screen RANKING by the Pro aggregate is refused',
  /sorts by the Pro aggregate/.test(String(sortGate)), String(sortGate));
ok('…and one displaying it is refused too',
  /displays the Pro aggregate/.test(String(ineligibleReason({ slug: 'x', name: 'Unusual Volume', sort: 'relVol', dir: 'desc', columns: ['consensusScore'] }))));
ok('…and a sort outside the whitelist is refused',
  /not a whitelisted column/.test(String(ineligibleReason({ slug: 'x', name: 'Unusual Volume', sort: 'madeUp', dir: 'desc', columns: [] }))));
// Belt on braces: the runner's guard and the registry must agree about every live screen.
ok('every live screen passes the registry too',
  PUBLIC_SCREENS.every((s) => {
    const c = screenConditions(s);
    return Object.keys(c).every((k) => FILTERS[k]?.available && !FILTERS[k].live && !isProAggregateField(k))
      && !!SORT_MAP[s.sort];
  }));

// ── 3. THE TRADABILITY FLOOR (defect 2) ────────────────────────────────────
L('3. a screen answers its own question (defect 2)');
const byslug = Object.fromEntries(PUBLIC_SCREENS.map((s) => [s.slug, s]));
const floorOf = (slug) => (mut('nofloor') ? PRESETS[byslug[slug].name] : screenConditions(byslug[slug]));
for (const slug of ['oversold', 'overbought', 'unusual-volume', 'near-52-week-high']) {
  const c = floorOf(slug);
  ok(`${slug} requires the security to actually trade`,
    c?.avgVol?.min >= 100000 && c?.price?.min >= 1,
    `avgVol ${c?.avgVol?.min}, price ${c?.price?.min}`);
}
// ⚠️ AN RSI OF EXACTLY 0 OR 100 IS DEGENERATE, NOT EXTREME. 0 requires fourteen sessions with no
// up-close; 100 requires fourteen with no down-close. Neither describes a stock that moved.
const os = floorOf('oversold');
const ob = floorOf('overbought');
ok('⚠️ the oversold screen excludes an RSI of exactly 0', (os?.rsi14?.min ?? 0) > 0, String(os?.rsi14?.min));
ok('…and still asks for 30 or below', os?.rsi14?.max === 30, String(os?.rsi14?.max));
ok('⚠️ the overbought screen excludes an RSI of exactly 100', (ob?.rsi14?.max ?? 100) < 100, String(ob?.rsi14?.max));
ok('…and still asks for 70 or above', ob?.rsi14?.min === 70, String(ob?.rsi14?.min));
// ⚠️ RULE 2 — THE RANKING ANSWERS THE SCREEN'S QUESTION. A list of oversold names ordered by net
// insider dollars is not a list of the most oversold names.
ok('the oversold screen ranks by RSI, ascending', byslug.oversold.sort === 'rsi14' && byslug.oversold.dir === 'asc');
ok('…and the overbought screen by RSI, descending', byslug.overbought.sort === 'rsi14' && byslug.overbought.dir === 'desc');
ok('…and the unusual-volume screen by the volume multiple', byslug['unusual-volume'].sort === 'relVol');
// The dropdown is deliberately NOT floored: a person driving the tool can see and widen it.
ok('the dropdown preset keeps the unfloored question',
  PRESETS['Oversold (RSI < 30)'].avgVol === undefined && PRESETS['Oversold (RSI < 30)'].rsi14.max === 30);

// ── 4. ONE OBJECT BEHIND THE PROSE, THE QUERY AND THE LINK (rule 1) ────────
L('4. the sentence, the query and the link cannot diverge (defect 3)');
// Every bound stated in words has to be a bound the conditions carry. Read the other way round this
// would be too strict — a sentence need not recite assetType — so it is checked in this direction.
const NUMS = {
  oversold: ['30', '100,000', '1'],
  overbought: ['70', '100,000', '1'],
  'unusual-volume': ['2x', '100,000', '1'],
  'near-52-week-high': ['5%', '1.5x', '100,000'],
  'high-return-on-equity': ['20%'],
  'profitable-and-growing': ['5%', '10%'],
};
for (const [slug, nums] of Object.entries(NUMS)) {
  const s = byslug[slug];
  if (!s) continue;
  const text = mut('prosediverges') && slug === 'oversold'
    ? s.criteria.replace('at or below 30', 'at or below 25')
    : s.criteria;
  ok(`${slug}: every number in the sentence is in the sentence's own screen`,
    nums.every((n) => text.includes(n)), `${nums.filter((n) => !text.includes(n)).join(',')} missing`);
  // And the headline bound is really in the conditions, not merely mentioned.
  const c = screenConditions(s);
  const flat = JSON.stringify(c);
  const claimed = slug === 'oversold' ? /30/ : slug === 'overbought' ? /70/ : null;
  if (claimed) {
    ok(`…and the bound it names is the bound it applies`,
      claimed.test(flat) && (slug === 'oversold' ? text.includes('30') : text.includes('70'))
      && (!mut('prosediverges') || slug !== 'oversold'),
      flat);
  }
}
// ── ⚠️ THE LINK IS BUILT FROM THE PAYLOAD, SO IT IS TESTED ON THE PAYLOAD ────────────────────
//
// THIS SECTION SHIPPED A BUG BECAUSE IT TESTED THE WRONG OBJECT, and that is the lesson worth more
// than the assertion. It called screenHref on the PUBLIC_SCREENS entries — which carry `extra`, so
// the merge worked and every assertion passed — while the COMPONENT calls it on the server payload,
// whose field-by-field projection had quietly omitted `extra`. Production served a criteria
// sentence promising "averaging at least 100,000 shares a day" and "excluding readings of exactly
// 0" beside a link that applied neither.
//
// A test that exercises a different value from the one production uses is not a weak test; it is a
// test of something else that happens to share a name. So the fixtures below are shaped exactly
// like runPublicScreens' output, and section 7 repeats the whole check against the real output.
const payloadLike = (s) => ({
  slug: s.slug, name: s.name, heading: s.heading, question: s.question, criteria: s.criteria,
  columns: s.columns, sort: s.sort, dir: s.dir, filters: screenConditions(s), total: 1, rows: [],
});
const checkHref = (screen, want, label) => {
  const href = mut('hrefbare')
    ? `/screener?f=${encodeURIComponent(encodeURIComponent(JSON.stringify(PRESETS[screen.name])))}&sort=${screen.sort}&dir=${screen.dir}`
    : screenHref(screen);
  const u = new URL(`https://x.test${href}`);
  // The client reads `f` with URLSearchParams and then calls decodeURIComponent again, so the
  // double encoding is the contract rather than a bug.
  const parsed = JSON.parse(decodeURIComponent(u.searchParams.get('f')));
  ok(`${label}: the link round-trips to the conditions the server queried`,
    JSON.stringify(parsed) === JSON.stringify(want), JSON.stringify(parsed));
  ok(`…carrying the screen's own ranking`,
    u.searchParams.get('sort') === screen.sort && u.searchParams.get('dir') === screen.dir);
};
for (const s of PUBLIC_SCREENS) {
  const want = screenConditions(s);
  // The object the component is actually handed.
  checkHref(payloadLike(s), want, `${s.slug} (payload)`);
  // And the raw definition, so the re-derivation fallback stays correct too.
  checkHref(s, want, `${s.slug} (definition)`);
}
// ⚠️ THE PROJECTION ITSELF, ASSERTED ON THE SOURCE. The bug was a missing field in a literal, and
// the only thing that would have caught it before deploy is the requirement that the field be there.
ok('⚠️ the server payload carries the conditions it queried',
  /filters: screenConditions\(s\),/.test(strip(read('../src/lib/screener-screens.mjs'))));
ok('…and screenHref prefers them over re-deriving',
  /const f = screen\?\.filters \|\| screenConditions\(screen\);/.test(strip(read('../src/lib/screener-presets.mjs'))));

// ── 5. EMPTY AND BROKEN ARE DIFFERENT ANSWERS (rule 3) ─────────────────────
L('5. an empty screen and a failed one do not render the same');
const screens = strip(read('../src/lib/screener-screens.mjs'));
const client = strip(read('../src/app/screener/ScreenerClient.jsx'));
ok('a failed query returns null from the runner',
  /catch \{\s*return null;\s*\}/.test(screens));
ok('…and a screen that matched nothing returns rows: [] with total 0',
  mut('emptyisfailure') ? false : /return \{ rows: \[\], total: 0 \};/.test(screens));
ok('…and the runner omits the null rather than publishing it as empty',
  /if \(!r\) continue;/.test(screens));
ok('…so the component can state emptiness as a fact about the market',
  /not a loading state/.test(read('../src/app/screener/ScreenerClient.jsx')));
// ⚠️ NULLS LAST IN BOTH DIRECTIONS. Six blank rows published as the answer to "which stocks are
// oversold" is the worst version of this bug, and DESC is where Postgres defaults the wrong way.
ok('⚠️ unknown values never outrank known ones',
  mut('nullsfirst') ? false : /nulls last/.test(screens) && !/\bnulls first\b/.test(screens));
ok('…and a tie is broken by ticker so the sample is stable between rebuilds',
  /asc\(screenerStocks\.ticker\)/.test(screens));
// ⚠️ THE COUNT IS THE MATCHING TOTAL, NOT THE ROWS SHOWN. "6" alone implies the answer is six
// companies; "6 of 513" says this is a sample and how selective the screen is.
ok('the matching total comes from a window count over the full result set',
  mut('totalisrows') ? false : /count\(\*\) over\(\)/.test(screens));
ok('…and the section prints it beside the row count',
  /OF \{screen\.total\.toLocaleString\(\)\} MATCHING/.test(client));

// ── 6. THE MARKUP, AND THE PAGE IT SITS ON ─────────────────────────────────
L('6. the markup a crawler reads');
const page = strip(read('../src/app/screener/page.jsx'));
const rooms = strip(read('../src/lib/rooms-server.mjs'));
ok('the page reads the screens on the server, beside the opening table',
  /readScreenerScreensRoom\(\)/.test(page) && /Promise\.all\(\[/.test(page));
ok('…and passes them in', /initialScreens=\{initialScreens\}/.test(page));
// ⚠️ CACHED, OR THE ROUTE GOES DYNAMIC AND EVERY ANONYMOUS READER PAYS SEVEN QUERIES.
ok('…through a cached reader on the shared room window',
  /cachedScreenerScreens = unstable_cache\(/.test(rooms)
  && /\['screener-public-screens'\][\s\S]{0,120}revalidate: ROOM_CACHE_SECONDS/.test(rooms));
ok('…and the page is still statically regenerated', /export const revalidate = 300;/.test(page));
// ⚠️ NO searchParams ON THE SERVER. useSearchParams() makes Next bail the nearest Suspense boundary
// out of static rendering, and with fallback={null} that boundary emitted NOTHING — the whole
// explanation for the four words this page once served. Fifteen per-preset routes would need it.
ok('⚠️ the server still reads no searchParams',
  !/useSearchParams/.test(client) && !/searchParams/.test(page));
ok('the presets are imported rather than duplicated',
  /from '\.\.\/\.\.\/lib\/screener-presets\.mjs'/.test(client)
  && !/const PRESETS = \{/.test(client));
// ⚠️ ASSERT THE BEHAVIOUR, NOT THE CALL SHAPE. This pinned the exact expression
// `applyPreset(PRESETS[e.target.value])`, so when applyPreset was changed to take a preset NAME —
// which is what let it set the preset's sort and columns, not just its filters — the suite went red
// on correct code and stayed red on main. What must hold is that the dropdown's change handler
// applies the selected preset and that applyPreset resolves it against the imported PRESETS; how
// the value is threaded is an implementation detail the test has no business fixing.
ok('…and the dropdown still applies them',
  /onChange=\{\(e\) =>[^}]*applyPreset\(/.test(client)
  && /const applyPreset = \(/.test(client)
  && /PRESETS\[/.test(client));
ok('each screen is a real table under a heading',
  (client.match(/<h3 /g) || []).length >= 2 && /<thead>/.test(client) && /<tbody>/.test(client));
ok('…and each row links to the company with a real anchor',
  /href=\{`\/ticker\/\$\{encodeURIComponent\(r\.ticker\)\}`\}/.test(client));
ok('…and each screen links into the screener with a real anchor, not a button',
  /href=\{screenHref\(screen\)\}/.test(client));
ok('disclosure presets are described as public and research rooms remain linked',
  /More disclosure research/.test(client) && /without an account/.test(client)
  && !/Screens that need an account|flow is part of CatalystPit Pro/.test(client)
  && ['/insiders', '/politicians', '/institutions'].every((r) => client.includes(`href="${r}"`)));
// ⚠️ "REBUILT", NOT "AS OF". screener_stocks carries updated_at — when the row was written — and no
// column saying which session its price came from. Calling one the other confuses two clocks.
ok('the one date on the page is labelled as a rebuild, not a market session',
  /last rebuilt/.test(client) && !/as of <DateText/.test(client));
ok('…and it is machine-readable', /<DateText value=\{data\.updatedAt\}/.test(client));

// ── 6b. THE TITLE AND DESCRIPTION FIT WHAT A SERP RENDERS ──────────────────
//
// ⚠️ "Stock Screener · CatalystPit" WAS 28 CHARACTERS on the page with the highest commercial
// intent on the site — less than half of what a result will actually show, and saying nothing
// about what this screener can do. Measured at the same time, ten of the twelve indexable rooms
// were OVER sixty and would be truncated; this one was under thirty. Both are the same mistake.
//
// The bounds are deliberately loose — 50 to 70, and 110 to 160 — because the exact pixel at which
// Google truncates is not a published number and changes. What is being guarded is that the field
// is neither wasted nor cut off, not a particular character count.
L('6b. the title and description are sized for a result page');
{
  const meta = read('../src/app/screener/page.jsx');
  const title = (meta.match(/title: \{ absolute: "([^"]+)" \}/) || [])[1] || '';
  const desc = (meta.match(/description: "([^"]+)"/) || [])[1] || '';
  ok('the title says what the screener filters on',
    title.length >= 50 && title.length <= 70, `${title.length} chars: ${title}`);
  ok('…and names the filters the published screens actually use',
    /RSI/.test(title) && /Volume/i.test(title) && /Fundamentals/i.test(title), title);
  ok('the description fits what a result renders',
    desc.length >= 110 && desc.length <= 160, `${desc.length} chars`);
  // ⚠️ AND IT CLAIMS ONLY WHAT THE PAGE ANSWERS. A description naming insider or congressional
  // screening would be advertising the four screens this page may not publish.
  ok('…and claims nothing the published screens cannot deliver',
    !/insider|congress|institutional/i.test(desc), desc);
}

// ── 7. AGAINST THE REAL TABLE ──────────────────────────────────────────────
if (LIVE) {
  L('7. against the real table');
  const t0 = Date.now();
  const out = await runPublicScreens({ limit: 6 });
  const ms = Date.now() - t0;
  ok('the screens run', !!out?.screens?.length, String(out?.screens?.length));
  // One query per screen, so a figure far above this would mean the window count was not doing the
  // work it was added for.
  ok(`…in one round of queries (${ms}ms)`, ms < 5000, `${ms}ms`);
  ok('…and report the universe they screened', (out.universe || 0) > 10000, String(out.universe));
  console.log(`        ${out.screens.length} screens, universe ${out.universe}, rebuilt ${out.updatedAt}, ${ms}ms`);
  for (const s of out.screens) {
    const c = screenConditions(byslug[s.slug]);
    console.log(`        ${s.slug.padEnd(22)} ${String(s.total).padStart(6)} matching   ${s.rows.map((r) => r.ticker).join(' ')}`);
    ok(`${s.slug}: rows are within the limit`, s.rows.length <= 6);
    ok(`…and every row carries the numbers that justify it`,
      s.rows.every((r) => (byslug[s.slug].columns || []).some((col) => r[col] != null)));
    // ⚠️ THE ROWS REALLY SATISFY THE STATED BOUNDS. Checked against the conditions rather than
    // trusting the query — this is the assertion that would have caught an RSI of 0 being published
    // under a sentence promising a reading above zero.
    for (const r of s.rows) {
      if (c.rsi14?.min != null && r.rsi14 != null) {
        ok(`…${r.ticker} RSI ${r.rsi14.toFixed(1)} is at or above ${c.rsi14.min}`, r.rsi14 >= c.rsi14.min);
      }
      if (c.rsi14?.max != null && r.rsi14 != null) {
        ok(`…${r.ticker} RSI ${r.rsi14.toFixed(1)} is at or below ${c.rsi14.max}`, r.rsi14 <= c.rsi14.max);
      }
    }
  }
  // ⚠️ THE LINK, RE-CHECKED ON THE REAL PAYLOAD. Section 4 now shapes its fixtures like this
  // output, but a projection can only really be trusted against itself: this is the assertion that
  // would have stopped a criteria sentence shipping beside a link that ignored it.
  for (const s of out.screens) {
    const def = byslug[s.slug];
    const want = screenConditions(def);
    ok(`${s.slug}: the published payload carries its conditions`,
      JSON.stringify(s.filters) === JSON.stringify(want), JSON.stringify(s.filters));
    const u = new URL(`https://x.test${screenHref(s)}`);
    const parsed = JSON.parse(decodeURIComponent(u.searchParams.get('f')));
    ok(`…and its link opens exactly them`,
      JSON.stringify(parsed) === JSON.stringify(want), JSON.stringify(parsed));
    // ⚠️ AND THE SENTENCE AGREES WITH THE LINK. The three had to be checked together, because two
    // of them agreeing is how the shipped bug looked from every angle but the right one.
    if (/100,000 shares a day/.test(s.criteria)) {
      ok(`…and the floor the sentence promises is in the link`, parsed.avgVol?.min === 100000,
        JSON.stringify(parsed.avgVol));
    }
    if (/readings of exactly 0\b/.test(s.criteria)) {
      ok(`…and the exclusion the sentence promises is in the link`, (parsed.rsi14?.min ?? 0) > 0,
        JSON.stringify(parsed.rsi14));
    }
    if (/readings of exactly 100\b/.test(s.criteria)) {
      ok(`…and the exclusion the sentence promises is in the link`, (parsed.rsi14?.max ?? 100) < 100,
        JSON.stringify(parsed.rsi14));
    }
  }

  // The floor, proved on the data rather than on the condition object.
  const osLive = out.screens.find((s) => s.slug === 'oversold');
  if (osLive?.rows?.length) {
    ok('⚠️ no SPAC-shell RSI of exactly 0 reaches the published oversold screen',
      osLive.rows.every((r) => r.rsi14 > 0), osLive.rows.map((r) => `${r.ticker}:${r.rsi14}`).join(' '));
    ok('…and the rows show a real recent decline rather than a flat line',
      osLive.rows.some((r) => r.perf1m != null && r.perf1m < -5),
      osLive.rows.map((r) => `${r.ticker}:${r.perf1m}`).join(' '));
  }
  const obLive = out.screens.find((s) => s.slug === 'overbought');
  if (obLive?.rows?.length) {
    ok('⚠️ no RSI of exactly 100 reaches the published overbought screen',
      obLive.rows.every((r) => r.rsi14 < 100), obLive.rows.map((r) => `${r.ticker}:${r.rsi14}`).join(' '));
  }
  // ⚠️ NOT ONE GATED KEY IN THE PUBLISHED PAYLOAD. The last line of defence, on the bytes that
  // would actually have reached the HTML.
  const flat = JSON.stringify(out);
  const leaked = PRO_AGGREGATE_FIELDS.filter((f) => flat.includes(`"${f}"`));
  ok('⚠️ the published payload contains no Pro aggregate field at all', leaked.length === 0, leaked.join(','));
}

console.log(`\n${pass} passed, ${fails.length} failed${MUT ? `   [mutation: ${MUT}]` : ''}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
