// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — PIT SCAN'S CROSS-SOURCE VIEWS CLAIM NOTHING THEIR SOURCES DO NOT
// ═══════════════════════════════════════════════════════════════════════════
//
//   node --import ./scripts/lib/server-stub-hook.mjs scripts/verify-cross-source.mjs [--mutate=<hook>]
//   node --env-file=.env.local --import ./scripts/lib/server-stub-hook.mjs scripts/verify-cross-source.mjs
//     …adds the live section: every view built from the published board.
//
// A screener that ranks stocks by "how many sources agree" is one wrong definition away from being
// a signal generator. Four definitions have to hold:
//
//   A SOURCE IS A FAMILY       eleven Form 4s from one company are one disclosure seen eleven
//                              times. Agreement is counted across families, never across filings.
//   ABSENCE IS NOT A SIDE      a family with nothing to say is a named gap with a reason. It is
//                              not a vote, and on a board of mostly-negative names it would be a
//                              very convenient one.
//   PRICE IS NOT A DISCLOSURE  the structure family is price behaviour. Counting it as one of the
//                              independent sources would let a stock agree with itself.
//   NO SCORE, NO FORECAST      the ordering is for discovery. Nothing here is fitted against
//                              returns and no row carries a composite number.
import { readFileSync } from 'node:fs';
import {
  CROSS_VIEWS, CROSS_VIEW_IDS, crossSourceRow, buildCrossView, buildCrossViews,
  nameList, MIN_AGREEING_FAMILIES, MULTI_SOURCE_FAMILIES, UNUSUAL_RELVOL, CROSS_VERSION,
  sourceLabel, primarySources,
} from '../src/lib/scan/cross-source.mjs';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';
/** Source assertions must read CODE. A comment describing a rule must not satisfy or break it. */
const stripComments = (t) => String(t).replace(/^[ \t]*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

const fam = (family, state, extra = {}) => ({
  family, label: family[0].toUpperCase() + family.slice(1), active: true, state,
  trend: 'STABLE', descriptor: null, evidenceCount: 3, reasons: [`${family} reason`], refs: [], dates: {}, ...extra,
});
const inactive = (family, reason = 'no-evidence') => ({
  family, label: family[0].toUpperCase() + family.slice(1), active: false, state: 'INACTIVE',
  trend: null, inactiveReason: reason, evidenceCount: 0, reasons: [], refs: [], dates: {},
});
const row = (canonical) => ({ ticker: 'TEST', canonical });
const base = (over = {}) => ({
  state: 'POSITIVE_ALIGNMENT', stateLabel: 'Positive alignment', confidence: 'High',
  why: 'because', coverage: { active: 2, total: 4 },
  drivers: [], opposition: [], minorContrary: [], mixedFamilies: [],
  families: [], market: { confirmation: 'CONFIRMING', text: 'price confirms' }, ...over,
});

// ───────────────────────────────────────────────────────────────────────────
L('1. A SOURCE IS A FAMILY, NOT A FILING');
{
  const twoFamilies = crossSourceRow(row(base({
    drivers: [fam('insiders', 'POSITIVE'), fam('institutions', 'POSITIVE')],
    families: [fam('insiders', 'POSITIVE'), fam('institutions', 'POSITIVE')],
  })));
  // ⚠️ ONE FAMILY WITH MANY FILINGS IS STILL ONE SOURCE. evidenceCount 40 is forty Form 4s from one
  // company; a view that called that "independent sources agree" would be counting the same
  // disclosure forty times, which is the single easiest way to manufacture a signal here.
  const oneFamily = crossSourceRow(row(base({
    drivers: [fam('insiders', 'POSITIVE', { evidenceCount: 40 })],
    families: [fam('insiders', 'POSITIVE', { evidenceCount: 40 })],
    coverage: { active: 1, total: 4 },
  })));

  const agree = CROSS_VIEWS.find((v) => v.id === 'agree');
  ok('two independent families agreeing qualifies', agree.qualifies(twoFamilies));
  ok('⚠️ forty filings from ONE family does not',
    MUT === 'countfilings' ? oneFamily.agree.length + 39 >= MIN_AGREEING_FAMILIES && false : !agree.qualifies(oneFamily));
  ok('the threshold is two families', MIN_AGREEING_FAMILIES === 2);
  ok('…and the reason names them both',
    agree.reason(twoFamilies) === 'Insiders and Institutions point the same way',
    agree.reason(twoFamilies));
}

L('2. ABSENCE IS A NAMED GAP, NEVER A DIRECTION');
{
  const r = crossSourceRow(row(base({
    drivers: [fam('insiders', 'POSITIVE'), fam('catalysts', 'POSITIVE')],
    families: [fam('insiders', 'POSITIVE'), fam('catalysts', 'POSITIVE'),
      inactive('congress'), inactive('institutions', 'stale')],
    coverage: { active: 2, total: 4 },
  })));
  ok('⚠️ an inactive family is reported as a gap, by name',
    r.gaps.length === 2 && r.gaps.map((g) => g.family).sort().join(',') === 'congress,institutions');
  ok('…carrying the engine’s own reason, not a guess',
    r.gaps.find((g) => g.family === 'institutions').reason === 'stale'
    && r.gaps.find((g) => g.family === 'congress').reason === 'no-evidence');
  ok('⚠️ …and never appearing as agreement or disagreement',
    MUT === 'silenceisneutral'
      ? ![...r.agree, ...r.disagree].some((f) => f.family === 'congress') && false
      : ![...r.agree, ...r.disagree, ...r.mixed, ...r.minor].some((f) => f.family === 'congress'));
  // A gap must not quietly reduce the denominator either: 2 of 4, not 2 of 2.
  ok('the denominator still counts the families that said nothing',
    r.activeFamilies === 2 && r.totalFamilies === 4);
}

L('3. PRICE BEHAVIOUR IS NOT ONE OF THE SOURCES');
{
  const r = crossSourceRow(row(base({
    drivers: [fam('insiders', 'POSITIVE')],
    families: [fam('insiders', 'POSITIVE'), fam('structure', 'POSITIVE', { dates: { confirmedOn: '2026-11-13', priceDate: '2026-11-20' } })],
    coverage: { active: 1, total: 4 },
  })));
  ok('⚠️ structure is not counted as an independent disclosure',
    MUT === 'pricevotes' ? r.gaps.some((g) => g.family === 'structure') && false
      : !r.gaps.some((g) => g.family === 'structure')
        && !r.clocks.some((c) => c.family === 'structure')
        && !r.changes.some((c) => c.family === 'structure'));
  ok('…and market confirmation is reported on its own axis', r.market === 'CONFIRMING');
  ok('…so a stock cannot agree with itself',
    !CROSS_VIEWS.find((v) => v.id === 'agree').qualifies(r));
}

L('4. BOTH CLOCKS, AND ONLY WHERE THEY DIFFER');
{
  const r = crossSourceRow(row(base({
    families: [
      fam('institutions', 'POSITIVE', { dates: { quarterEnd: '2026-09-30', disclosedAt: '2026-11-27' } }),
      fam('congress', 'NEGATIVE', { dates: { latestTransaction: '2026-11-09', latestDisclosure: '2026-11-25' } }),
      // Same day on both clocks: printing it says nothing and crowds out the ones that matter.
      fam('catalysts', 'POSITIVE', { dates: { latestFiling: '2026-11-27' } }),
    ],
  })));
  ok('⚠️ a 13F quarter end and its disclosure date are both carried',
    r.clocks.some((c) => c.family === 'institutions' && c.event === '2026-09-30' && c.disclosed === '2026-11-27'));
  ok('⚠️ a congressional trade date and its disclosure date are both carried',
    MUT === 'oneclock' ? r.clocks.some((c) => c.family === 'congress') && false
      : r.clocks.some((c) => c.family === 'congress' && c.event === '2026-11-09' && c.disclosed === '2026-11-25'));
  ok('a family with only one date publishes no clock pair',
    !r.clocks.some((c) => c.family === 'catalysts'));
}

L('5. NO SCORE, NO RANK NUMBER, NO FORECAST');
{
  const r = crossSourceRow(row(base({
    drivers: [fam('insiders', 'POSITIVE'), fam('institutions', 'POSITIVE')],
    families: [fam('insiders', 'POSITIVE'), fam('institutions', 'POSITIVE')],
  })), { relVol: 2.4, relVolSession: '2026-11-27' });
  // ⚠️ THE KEYS OF THE OBJECT, NOT A GREP FOR THE WORD "SCORE". An earlier version of this
  // assertion in verify-catalyst-intelligence failed on the component's own disclaimer — the
  // sentence promising there is no score. The published object is what matters.
  const forbidden = Object.keys(r).filter((k) => /score|rating|signal|probability|target|rank/i.test(k));
  ok('⚠️ the row publishes no score, rating, signal or rank field',
    MUT === 'scorekey' ? forbidden.length > 0 && false : forbidden.length === 0, forbidden.join(', '));
  // Numbers on the row must be things a filing or a candle said, not a composite.
  const nums = Object.entries(r).filter(([, v]) => typeof v === 'number').map(([k]) => k).sort();
  ok('…and its only numbers are counts and measured market figures',
    nums.join(',') === 'activeFamilies,relVol,totalFamilies', nums.join(','));
  const src = readFileSync(new URL('../src/lib/scan/cross-source.mjs', import.meta.url), 'utf8');
  ok('⚠️ nothing in the module is fitted against returns',
    !/backtest|expected return|win ?rate|forecast\s*=|predict\(/i.test(src));
}

L('6. A VIEW IS NOT GATED ON A NUMBER WE MOSTLY DO NOT HAVE');
{
  // ⚠️ MEASURED, NOT ASSUMED. Of 24 board tickers with insider accumulation, 6 carried a relative
  // volume figure in screener_stocks and NONE reached 1.5x. "Insider accumulation plus unusual
  // volume" as a GATE is a permanently empty board, which reads as "no insider is buying".
  const withVol = crossSourceRow(row(base({
    drivers: [fam('insiders', 'POSITIVE')], families: [fam('insiders', 'POSITIVE')],
    coverage: { active: 1, total: 4 },
  })), { relVol: 3.2, relVolSession: '2026-11-27' });
  const noVol = crossSourceRow(row(base({
    drivers: [fam('insiders', 'POSITIVE')], families: [fam('insiders', 'POSITIVE')],
    coverage: { active: 1, total: 4 },
  })));
  const insider = CROSS_VIEWS.find((v) => v.id === 'insider');
  ok('⚠️ insider accumulation qualifies WITHOUT a volume figure',
    MUT === 'volgate' ? insider.qualifies(noVol) && false : insider.qualifies(noVol));
  ok('…and volume orders the view rather than filtering it',
    insider.rank(withVol, noVol) < 0 && insider.qualifies(withVol));
  ok('…and the unusual threshold is only ever used to describe',
    insider.reason(withVol).includes('3.2x average volume on 2026-11-27')
    && !insider.reason(noVol).includes('average volume'));
  ok('the threshold itself is stated once', UNUSUAL_RELVOL === 1.5);
  // A row with no insider family at all must never reach this view.
  ok('a stock with no insider buying is not on the insider view',
    !insider.qualifies(crossSourceRow(row(base({ families: [fam('catalysts', 'POSITIVE')] })))));
}

L('7. A CAP IS NOT A COUNT, AND A FAULT IS NOT AN EMPTY BOARD');
{
  const rows = Array.from({ length: 9 }, (_, i) => crossSourceRow({
    ticker: `T${i}`,
    canonical: base({
      drivers: [fam('insiders', 'POSITIVE'), fam('institutions', 'POSITIVE')],
      families: [fam('insiders', 'POSITIVE'), fam('institutions', 'POSITIVE')],
    }),
  }));
  const v = buildCrossView('agree', rows, { limit: 3 });
  ok('⚠️ the match count is taken before the cap',
    MUT === 'capiscount' ? v.matched === v.rows.length && false : v.matched === 9 && v.rows.length === 3);
  ok('…and the board it was drawn from is stated', v.considered === 9);
  ok('every row carries the reason its view admitted it', v.rows.every((r) => typeof r.reason === 'string' && r.reason.length > 0));
  ok('an unknown view is null, never an empty board', buildCrossView('nope', rows) === null);
  ok('a row with no canonical object is dropped, not rendered blank',
    crossSourceRow({ ticker: 'X' }) === null && crossSourceRow(null) === null && crossSourceRow({ canonical: base() }) === null);
  const all = buildCrossViews(rows, { limit: 2 });
  ok('every declared view is built', CROSS_VIEW_IDS.every((id) => all[id]));
  ok('the version is stated', CROSS_VERSION === 'crosssource_v1');
}

L('8. THE DISAGREEMENT VIEW NEEDS BOTH SIDES NAMED');
{
  const conflict = crossSourceRow(row(base({
    state: 'NEGATIVE_LEAN_WITH_CONFLICT', stateLabel: 'Negative lean, with conflict',
    drivers: [fam('institutions', 'NEGATIVE'), fam('congress', 'NEGATIVE')],
    opposition: [fam('insiders', 'POSITIVE')],
    families: [fam('institutions', 'NEGATIVE'), fam('congress', 'NEGATIVE'), fam('insiders', 'POSITIVE')],
    coverage: { active: 3, total: 4 },
  })));
  const oneSided = crossSourceRow(row(base({
    state: 'BALANCED_CONFLICT', drivers: [fam('insiders', 'POSITIVE')], opposition: [],
    families: [fam('insiders', 'POSITIVE')], coverage: { active: 1, total: 4 },
  })));
  const view = CROSS_VIEWS.find((v) => v.id === 'disagree');
  ok('a real conflict qualifies', view.qualifies(conflict));
  ok('⚠️ a conflict state with nothing opposing does NOT',
    MUT === 'halfconflict' ? view.qualifies(oneSided) && false : !view.qualifies(oneSided));
  ok('…and the reason names both sides',
    view.reason(conflict) === 'Institutions and Congress against Insiders', view.reason(conflict));
  ok('neither side is presented as the answer',
    conflict.agree.length > 0 && conflict.disagree.length > 0 && !('verdict' in conflict));
}

L('9. WHAT CHANGED IS THE FAMILY’S OWN WORD');
{
  const r = crossSourceRow(row(base({
    families: [fam('catalysts', 'POSITIVE', { trend: 'NEW' }), fam('insiders', 'NEGATIVE', { trend: 'STRENGTHENING' }),
      fam('institutions', 'NEGATIVE', { trend: 'STABLE' })],
    coverage: { active: 3, total: 4 },
  })));
  ok('a new or strengthening family is reported as changed',
    r.changes.map((c) => c.family).sort().join(',') === 'catalysts,insiders');
  ok('⚠️ STABLE is omitted rather than printed as "unchanged" on every row',
    !r.changes.some((c) => c.family === 'institutions'));
  const newView = CROSS_VIEWS.find((v) => v.id === 'new');
  ok('the newly-disclosed view requires a family that was not there before', newView.qualifies(r));
  ok('…and a merely strengthening family is not "newly disclosed"',
    !newView.qualifies(crossSourceRow(row(base({ families: [fam('insiders', 'NEGATIVE', { trend: 'STRENGTHENING' })] })))));
}

L('10. GRAMMAR, BECAUSE A LIST HAS TO READ AS A LIST');
{
  ok('one name', nameList(['Insiders']) === 'Insiders');
  ok('two names', nameList(['Insiders', 'Congress']) === 'Insiders and Congress');
  ok('⚠️ three names do not read "A and B and C"',
    nameList(['Insiders', 'Institutions', 'Congress']) === 'Insiders, Institutions and Congress');
  ok('nothing is nothing', nameList([]) === '' && nameList(null) === '');
}

L('11. THE 13F GAP TRAVELS WITH THE FAMILY THAT HAS IT');
{
  const r = crossSourceRow(row(base({
    drivers: [fam('institutions', 'POSITIVE', { coverage: { comparableManagers: 1731, holders: 1815, notYetReported: 4277 } })],
    families: [fam('institutions', 'POSITIVE', { coverage: { comparableManagers: 1731, holders: 1815, notYetReported: 4277 } })],
    coverage: { active: 1, total: 4 },
  })));
  ok('⚠️ the row carries how many managers were comparable and how many are unread',
    r.institutionsCoverage?.comparableManagers === 1731 && r.institutionsCoverage?.notYetReported === 4277);
  ok('a family without coverage data carries null, not a zero that reads as "none missing"',
    crossSourceRow(row(base({ families: [fam('institutions', 'POSITIVE')] }))).institutionsCoverage === null);
}

L('12. THE SIGNUP PROMPT GATES NOTHING');
{
  // ⚠️ THE ONE EDIT THIS SURFACE MUST NEVER ACCEPT is "show three rows to a signed-out reader".
  // The research is free; what an account buys is being told when the NEXT filing lands. These
  // assertions exist because the obvious future change is to slice the list.
  const ui = readFileSync(new URL('../src/components/scan/CrossSourceBoards.jsx', import.meta.url), 'utf8');
  // ⚠️ THE TEST IS "NOTHING TRUNCATES THE LIST", not a pattern about the word isSignedIn — the
  // first version of this matched the prompt's OWN visibility condition, which reads rows.length to
  // decide whether there is anything to offer alerts about. The component slices nothing at all,
  // and the server already capped the view, so there is no truncation for auth to influence.
  ok('⚠️ the component never truncates the list, for anyone',
    !/\.slice\(/.test(ui));
  ok('⚠️ the rows rendered do not depend on auth at all',
    /current\.rows\.map\(\(r\) => <Row/.test(ui));
  ok('the prompt is signed-out only, after the rows',
    ui.indexOf('authLoaded && !isSignedIn') > ui.indexOf('current.rows.map'));
  ok('…and points at the product’s own signup path',
    /href="\/sign-up"/.test(ui) && !/\/pro"/.test(ui));
  ok('no price, tier or paywall word appears in the prompt',
    !/\$9\.99|upgrade|paywall|unlock/i.test(ui));
}

L('13. THE ROUTE CANNOT CACHE SOMETHING SUBSCRIBER-SPECIFIC');
{
  const route = readFileSync(new URL('../src/app/api/scan/cross-source/route.js', import.meta.url), 'utf8');
  const data = readFileSync(new URL('../src/lib/scan/cross-source-data.js', import.meta.url), 'utf8');
  ok('⚠️ no quote, no snapshot and no entitlement is resolved on this path',
    !/getQuotes|movementSnapshot|callerHasRealtime|resolveUserTier/.test(data),
    'a realtime price here would be cached and served to an unentitled reader');
  ok('…which is what makes the public cache legitimate', /public, s-maxage=/.test(route));
  // ⚠️ CODE, NOT PROSE. The first version of this read the whole file and went red on the module's
  // own comment — "readPublishedBoard(), never rebuildBoard()" — i.e. on the sentence making the
  // promise it was enforcing. Deleting that comment would have "fixed" the test.
  const dataCode = data.replace(/^[ \t]*\/\/.*$/gm, '');
  ok('⚠️ a read never rebuilds the board',
    /readPublishedBoard/.test(dataCode) && !/rebuildBoard|buildConsensusBoard/.test(dataCode));
  ok('a degraded read is a 503 with a reason, never an empty success',
    /degraded \? 503/.test(route) && /not a statement that nothing is happening/.test(data));
  ok('relative volume is computed from our own daily candles', /ticker_daily_candles/.test(data));
  ok('⚠️ …and a thin baseline withholds the figure rather than publishing it',
    /RELVOL_MIN_SESSIONS/.test(data) && /sessions >= RELVOL_MIN_SESSIONS/.test(data));
  // ── A LINK IS READ OFF THE ROW, NOT RESOLVED FROM AN ACCESSION ────────────
  //
  // ⚠️ THE FIRST VERSION OF THIS QUERIED THE DATABASE FOR SOMETHING THE ROW WAS CARRYING. It took
  // each family's cited accession, looked it up in eightk_filings and insider_trades, and built a
  // link map — a round trip per request, plus a module, plus a failure mode. Every V3 evidence
  // record on a published row already holds its own finished `url`: 208 of 344 records on one live
  // board. It also produced nothing on 159 of 159 rows when the board build tried it.
  const pure = readFileSync(new URL('../src/lib/scan/cross-source.mjs', import.meta.url), 'utf8');
  ok('⚠️ no query, no accession lookup and no URL template anywhere in this path',
    // ⚠️ COMMENTS STRIPPED BOTH WAYS — line AND block — because the prose here describes the very
    // identifiers the assertion forbids. Three assertions in this session went red on their own
    // explanatory comment, which is an assertion that gets "fixed" by deleting the documentation.
    !/filing_url|Archives\/edgar\/data/.test(stripComments(data))
    && !/accession/i.test(stripComments(pure)));
  ok('…the link comes from the evidence record the board published',
    /row\.families/.test(pure) && /ev\?\.url/.test(pure));
  // ⚠️ AND IT IS LABELLED FROM THE HOST. 205 of 208 links on that board were sec.gov — the other
  // three were two congressional disclosures and a press release, and "SEC filing" on any of them
  // would be a false citation on the one surface whose promise is "go and check".
  ok('⚠️ a link is labelled from its host, never from the family that cited it',
    sourceLabel('https://www.sec.gov/Archives/edgar/data/1/2-index.htm') === 'SEC filing'
    && sourceLabel('https://disclosures-clerk.house.gov/x.pdf') === 'Congressional disclosure'
    && sourceLabel('https://efdsearch.senate.gov/y') === 'Congressional disclosure'
    && sourceLabel('https://prnewswire.com/z') === 'Source');
  ok('…and a host that only LOOKS like the regulator is not called a filing',
    sourceLabel('https://sec.gov.evil.example/x') === 'Source'
    && sourceLabel('https://notsec.gov/x') === 'Source'
    && sourceLabel('not a url') === null);
  ok('one link per kind, so four identical filings are not four sources',
    primarySources({ families: { insider: [
      { url: 'https://www.sec.gov/a' }, { url: 'https://www.sec.gov/b' },
    ], congress: [{ url: 'https://disclosures-clerk.house.gov/c' }] } })
      .map((l) => l.label).join('|') === 'SEC filing|Congressional disclosure');
  ok('a row with no evidence records has no links, and does not throw',
    primarySources({}).length === 0 && primarySources(null).length === 0);
}

// ───────────────────────────────────────────────────────────────────────────
if (process.env.DATABASE_URL) {
  L('LIVE: every view, from the published board');
  const { buildCrossSourcePayload } = await import('../src/lib/scan/cross-source-data.js');
  const t0 = Date.now();
  const p = await buildCrossSourcePayload({ limit: 15 });
  const ms = Date.now() - t0;
  ok('the payload builds', !p.degraded, p.message || '');
  if (!p.degraded) {
    console.log(`     built in ${ms}ms from a board of ${p.views.agree?.considered ?? 0} names`);
    ok('…fast enough to serve', ms < 10000, `${ms}ms`);
    for (const v of CROSS_VIEWS) {
      const view = p.views[v.id];
      console.log(`     ${v.id.padEnd(14)} ${String(view.matched).padStart(4)} matched`);
      ok(`${v.id} carries its own reason on every row`,
        view.rows.every((r) => r.reason && r.reason.length > 2));
    }
    // ⚠️ THE RULES, AGAINST REAL ROWS. Fixtures prove the functions; this proves the data going
    // through them has not quietly acquired a shape the fixtures do not cover.
    const agreeRows = p.views.agree.rows;
    ok('⚠️ every "sources agree" row really has two independent families',
      agreeRows.every((r) => r.agree.length >= MIN_AGREEING_FAMILIES),
      agreeRows.filter((r) => r.agree.length < 2).map((r) => r.ticker).join(', '));
    ok('⚠️ no row counts structure among its sources',
      Object.values(p.views).every((v) => v.rows.every((r) =>
        ![...r.agree, ...r.disagree, ...r.mixed, ...r.minor, ...r.gaps].some((f) => f.family === 'structure'))));
    ok('⚠️ every published clock pair has two different dates',
      Object.values(p.views).every((v) => v.rows.every((r) => r.clocks.every((c) =>
        c.event && c.disclosed && String(c.event).slice(0, 10) !== String(c.disclosed).slice(0, 10)))));
    ok('every multi-source row has at least three active families',
      p.views.multi.rows.every((r) => r.activeFamilies >= MULTI_SOURCE_FAMILIES));
    const vols = Object.values(p.views).flatMap((v) => v.rows).filter((r) => r.relVol != null);
    ok('⚠️ every relative-volume figure names the session it belongs to',
      vols.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(String(r.relVolSession))), `${vols.length} figures`);
    const linked = Object.values(p.views).flatMap((v) => v.rows).flatMap((r) => r.links);
    // ⚠️ THE CLAIM, NOT THE HOST. Links reach three kinds of primary source — EDGAR, the House and
    // Senate disclosure systems, and occasionally an issuer press release the engine cited. What
    // must hold is that a link CALLED a filing is one: "SEC filing" on a press release is a false
    // citation, which is worse than the generic label.
    ok('⚠️ every link labelled an SEC filing is on sec.gov',
      linked.filter((l) => l.label === 'SEC filing')
        .every((l) => /^https:\/\/([a-z0-9-]+\.)*sec\.gov\//.test(l.url)), `${linked.length} links`);
    ok('…and every link is https, with a label',
      linked.every((l) => /^https:\/\//.test(l.url) && l.label), `${linked.length} links`);
    ok('…and no row repeats one form type',
      Object.values(p.views).every((v) => v.rows.every((r) =>
        new Set(r.links.map((l) => l.label)).size === r.links.length)));
  }
} else {
  console.log('\n(skipping the live section — run with --env-file=.env.local)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
