// EVIDENCE + CONSENSUS — the invariants the final audit established, and the defect it found.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-evidence-consensus-audit.mjs
//
// ⚠️ SCOPE. The existing suites (verify-evidence 119, verify-consensus-v35 142, verify-consensus-
// authority 63, verify-high-significance 55, verify-evidence-markers 130, verify-consensus-synthesis
// 37) already cover the methodology. This file adds only what the final audit checked that they did
// not: the CLOCK of every source in one place, determinism across a rerun, and the failure contract
// — a resolver outage must not reach a caller as an empty evidence list or as an exception string.
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
// ⚠️ AN ABSENCE CHECK MUST NOT READ THE COMMENT THAT EXPLAINS THE ABSENCE. `/FREE_ROWS/.test(board)`
// matched the comment recording why FREE_ROWS was removed, so it reported a tier gate as present on a
// route that has none — passing for precisely the wrong reason.
const stripComments = (src) => src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');

L('⚠️ publicTime is when the market could know — for every source');
{
  const src = read('src/lib/evidence/resolve.js');
  // ⚠️ ONE ASSERTION PER SOURCE, because a single wrong clock on a single family is the whole defect
  // class: it would surface a filing before anyone could have read it.
  const CLOCKS = [
    ['insider buys', 'publicTime: newest.filing_date'],
    ['8-K', 'publicTime: f.filed_at'],
    ['wire / company events', 'publicTime: e.published_at'],
    ['13D', 'publicTime: f.filed_at'],
    ['Congress', 'publicTime: newest.disclosure_date'],
    ['13F breadth', 'publicTime: comparisonDay'],
  ];
  for (const [label, needle] of CLOCKS) ok(`${label} publishes on its filing/disclosure clock`, src.includes(needle), needle);
  // The event clocks that must NOT be publicTime.
  ok('⚠️ Congress keeps the transaction date as the event only', /eventTime: newest\.transaction_date \|\| null, \/\/ retained, never measured from/.test(src));
  ok('⚠️ 13F keeps the quarter END as the event, not the disclosure', /eventTime: latest\.quarter/.test(src));
  ok('…and refuses a breadth event without a valid observed comparison date or with a future reference', /if \(!comparisonDay \|\| Date\.parse\(comparisonDay\) > now\) return \[\];/.test(src));
  // A completed aggregate cannot be dated to the median filing while later holdings are included.
  const { comparableInstitutionDay } = await import('../src/lib/evidence/institution-clock.mjs');
  const prior = { quarter: '2025-12-31', filed: '2026-06-01', filers: 8000 };
  const current = { quarter: '2026-03-31', filed: '2026-05-15', filers: 8200 };
  ok('13F comparison uses the latest observed filed_date across both quarters, never the median or quarter end',
    /max\(filed_date\) as latest_filed/.test(src) && !/percentile_disc\(0\.5\) within group \(order by filed_date\)/.test(src)
    && /const comparisonDay = comparableInstitutionDay\(prev, latest\)/.test(src)
    && comparableInstitutionDay(prior, current) === '2026-06-01');
  ok('13F comparison refuses missing dates on either side',
    comparableInstitutionDay({...prior, filed:null}, current) === null
    && comparableInstitutionDay(prior, {...current, filed:null}) === null);

  // The engine's own invariant, independently enforced.
  const model = read('src/lib/evidence/model.mjs');
  ok('⚠️ the model refuses an event that postdates its own disclosure', /reason: 'pit'/.test(model));
  ok('…and refuses a publicTime in the future', /reason: 'future'/.test(model));
  ok('changedSince gates on publicTime, which is what makes a backfill safe',
    /const pub = toEpoch\(e\?\.publicTime\);/.test(model));
}

L('⚠️ no non-public clock is used as a freshness or ranking bound');
{
  // ⚠️ MATCHED AS A COMPARISON, not as a word: these files NAME transaction_date in comments to
  // explain why it is not used, so a bare search finds the explanation.
  for (const f of ['src/lib/evidence/resolve.js', 'src/lib/consensus/board.mjs', 'src/lib/consensus/build-context.mjs']) {
    const src = read(f);
    const bad = src.match(/\b(transaction_date|report_date|period_of_report|date_of_event)\s*(>=|<=|>|<)/g) || [];
    ok(`${f} bounds nothing on an event-time column`, bad.length === 0, bad.join(','));
  }
  // `quarter` IS compared — as a lookback for which quarters to compare and to order them. That is
  // legitimate precisely because the breadth event's publicTime comes from filed_date instead.
  ok('the quarter bound exists only alongside a filed-date publicTime',
    /quarter >= \(current_date - make_interval/.test(read('src/lib/evidence/resolve.js'))
    && /publicTime: comparisonDay/.test(read('src/lib/evidence/resolve.js')) && /comparableInstitutionDay\(prev, latest\)/.test(read('src/lib/evidence/resolve.js')));
}

L('⚠️ a retracted or superseded record cannot become evidence');
{
  const src = read('src/lib/evidence/resolve.js');
  ok('⚠️ superseded Form 4 rows are dropped before they are evidence', /filter\(\(x\) => !x\.superseded\)/.test(src));
  // The historical timeline now reads through the canonical gated SQL row source.
  // Verify both the actual generated predicate and its consumption (not comments).
  const timeline = stripComments(read('src/lib/evidence/timeline.js'));
  const { gatedTradesSql } = await import('../src/lib/insider-price-sanity.mjs');
  const gated = gatedTradesSql({ since: "'-infinity'::date", sources: "ARRAY['tiingo']" });
  ok('the shared SQL authority excludes superseded Form 4 rows before evidence',
    /where\s+t\.superseded_by\s+is\s+null\b/i.test(gated));
  ok('…and the timeline consumes that gated row source through its bound query',
    /import\s*\{\s*gatedTradesSql\s*\}\s*from\s*'\.\.\/insider-price-sanity\.mjs'/.test(timeline)
    && /const\s+gated\s*=\s*gatedTradesSql\(\{/.test(timeline)
    && /const\s+pieces\s*=\s*gated\.split\('__CP_TICKER_BIND__'\)/.test(timeline)
    && /from\s*\(\$\{sql\.raw\(pieces\[0\]\)\}\$\{ticker\}\$\{sql\.raw\(pieces\[1\]\)\}\)\s+g/.test(timeline));
  ok('an implausible breadth change is refused as a resolution artifact, not published',
    /implausibleBreadth\(prev\.breadth, latest\.breadth\)/.test(src));
}

L('⚠️ an engine failure is reported, never served as an absence');
{
  // ⚠️ THE WHOLE POINT: an empty evidence list is a CLAIM. A resolver outage must not be able to make
  // it, on any surface.
  const route = read('src/app/api/evidence/route.js');
  ok('the evidence route answers a resolver outage with 503, not 200', /status: 503/.test(route));
  ok('…and says so explicitly in its contract', /FAILS LOUDLY/.test(route));
  // ⚠️ AND WITHOUT THE EXCEPTION TEXT. Matched on the return, because the comment above the fix
  // quotes the old `detail:` line to explain it.
  const returns = (route.match(/return Response\.json\([^;]*;/g) || []).join(' ');
  ok('⚠️ …and never hands the caller the exception string', !/e\?\.message|e\.message/.test(returns),
    (returns.match(/[^;]*message[^;]*/) || [''])[0].slice(0, 90));
  ok('…and the failure is logged server-side instead', /console\.log\(`\[evidence\]/.test(route));
  ok('…and a failure is never cached', /'Cache-Control': 'private, no-store'/.test(route));

  const consensus = read('src/app/api/consensus/route.js');
  ok('the consensus route answers an outage with 503 and no-store',
    /consensus_unavailable/.test(consensus) && /status: 503, headers: NO_STORE/.test(consensus));
  // A per-family failure must degrade that family, not the board.
  ok('⚠️ a failed family marks the row degraded rather than shortening the evidence',
    /AN ENGINE FAILURE IS NOT AN ABSENCE OF EVIDENCE/.test(read('src/lib/consensus/setup-board.js')));
  // A board that does not validate is not published.
  const refresh = read('src/lib/consensus/refresh.js');
  ok('⚠️ an invalid board payload is not published', /const check = validateBoardPayload\(payload\);/.test(refresh)
    && /if \(!check\.ok\) return \{ published: false/.test(refresh));
  ok('…and a failed KV write is not reported as published', /if \(!wrote\) return \{ published: false/.test(refresh));
}

L('⚠️ the per-ticker board is tier-gated server-side; the per-ticker evidence is not tier-dependent');
{
  const board = read('src/app/api/consensus-board/route.js');
  // ⚠️ THE PRODUCT DECISION THESE TWO ENCODED WAS REVERSED ON PURPOSE, and PR #14 made it the whole
  // business model: research is free for everyone and the $9.99 subscription removes advertising only.
  // `FREE_ROWS` was deleted when first-party evidence became free to every visitor; lockedCount is 0.
  // Demanding `resolveUserTier()` back is demanding that the board start gating rows again.
  //
  // ⚠️ AND THE SECOND ASSERTION WAS PASSING VACUOUSLY. `/FREE_ROWS/.test(board)` matched the COMMENT
  // that explains why FREE_ROWS was removed — the same absence-check trap this codebase has hit before.
  // It reported the gate as present on a route that has none.
  //
  // What must hold now is the opposite and it is worth asserting: the board withholds NOTHING, says so
  // in a figure rather than silently, and still refuses to be shared-cached.
  ok('⚠️ the board withholds no rows — research is free to every visitor',
    /const lockedCount = 0;/.test(board) && !/\bconst FREE_ROWS\b/.test(stripComments(board)),
    'PR #14: the subscription removes advertising only');
  ok('…and it publishes that count rather than leaving it implied', /lockedCount,/.test(board));
  ok('…and is never shared-cacheable', /private, no-store/.test(board));
  // The per-ticker routes carry no tier, which is exactly what makes their public cache honest.
  for (const f of ['src/app/api/consensus/route.js', 'src/app/api/evidence/route.js']) {
    ok(`${f} resolves no tier, so its public cache cannot hold tier-specific data`,
      !/resolveUserTier|resolveUserAccess|isProTier/.test(read(f)));
  }
  // ⚠️ THE UNVALIDATED V1 AGGREGATE IS NOT WHAT THE UI READS. It ships for compatibility and says so.
  // ⚠️ MATCHED ON A FRAGMENT THAT SITS ON ONE LINE. The user-facing sentence is built by string
  // concatenation, so "no longer shown to users" spans a line break in the source and a naive
  // search for it fails against correct code — it did, on the first run.
  {
    const c = read('src/app/api/consensus/route.js');
    ok('the deprecated v1 aggregate is labelled as not built upon',
      /Retained only for consumer compatibility/.test(c) && /deprecated: \{/.test(c));
    ok('…and the route says so about itself too', /NOTHING USER-FACING READS THEM ANY MORE/.test(c));
  }
  ok('⚠️ …and the panel renders the canonical reading instead',
    /data\.canonical/.test(read('src/components/ConsensusPanel.jsx'))
    && !/evidenceCount/.test(read('src/components/ConsensusPanel.jsx')));
}

L('the engine is deterministic on real production tickers');
{
  const { tickerEvidence } = await import('../src/lib/evidence/resolve.js');
  // ⚠️ A RERUN MUST BE IDENTICAL. Ranking, dedupe and precedence all feed alerts and NEW badges, so a
  // set that reorders between reads would restamp events as new.
  const key = (e) => [e.family, e.type, e.publicTime, e.sourceId].join('|');
  for (const t of ['NVDA', 'MSTR', 'AAPL']) {
    const a = await tickerEvidence(t);
    const b = await tickerEvidence(t);
    const ka = (a.evidence || []).map(key).sort().join(';');
    const kb = (b.evidence || []).map(key).sort().join(';');
    ok(`${t}: two reads return the same evidence set`, ka === kb);
    const evs = a.evidence || [];
    ok(`${t}: no duplicate evidence key`, evs.length === new Set(evs.map(key)).size);
    // The point-in-time invariant, measured rather than trusted.
    const pit = evs.filter((e) => e.eventTime && e.publicTime
      && Date.parse(e.eventTime) > Date.parse(e.publicTime) + 3600e3);
    ok(`${t}: no event is dated after its own disclosure`, pit.length === 0,
      pit.map((e) => `${e.type} ${e.eventTime}>${e.publicTime}`).join(', '));
    const future = evs.filter((e) => Date.parse(e.publicTime) > Date.now() + 3600e3);
    ok(`${t}: nothing is published in the future`, future.length === 0, `${future.length}`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
