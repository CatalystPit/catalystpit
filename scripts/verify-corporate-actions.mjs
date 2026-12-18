// A CORPORATE ACTION MUST NOT BE UNDONE BY THE NEXT REBUILD.
//
// This suite exists because of a specific, measured failure: for eight days after the Odyssey/AOM
// merger closed, /ticker/AOMC was headed "Odyssey Marine Exploration Inc." and reported "a market
// capitalisation of $16.5M and 2,347,568 shares outstanding" — a pre-merger name and a pre-merger
// share count, published as current facts. No ingest was broken. EDGAR still served the old conformed
// name and SEC's newest cover-page share count was still the pre-merger one, so every pipeline
// faithfully republished stale primary data every single night.
//
// So the thing worth testing is not "are the values right today" — a one-off UPDATE makes that true
// for one day. It is:
//
//   1. the verified list is well-formed and every claim in it cites a filing;
//   2. the page SAYS the right thing, including that the SIC code is a classification and not a
//      description of the business;
//   3. the rebuild actually calls the apply step (a correction nothing invokes is not a correction);
//   4. and — the regression that matters — stale pre-merger metadata written over the top is
//      CORRECTED AGAIN, rather than winning.
//
// Sections 1-3 are pure. Section 4 needs the database and is skipped without DATABASE_URL.
//
// Run: node --env-file=.env.local scripts/verify-corporate-actions.mjs

import fs from 'node:fs';
import {
  CORPORATE_ACTIONS, corporateActionFor, applyCorporateActions, applyCorporateActionsToSymbolList,
} from '../src/lib/corporate-actions.mjs';
import { researchSummary } from '../src/lib/ticker-research.mjs';
import { IDENTITY_SOURCES } from '../src/lib/security-identity.mjs';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };

console.log('\n=== 1. every claim cites a filing ===');
{
  ok('the list is not empty', CORPORATE_ACTIONS.length > 0);
  for (const a of CORPORATE_ACTIONS) {
    ok(`${a.ticker}: has an action`, a.action === 'renamed' || a.action === 'retired', a.action);
    ok(`${a.ticker}: has an effective date`, /^\d{4}-\d{2}-\d{2}$/.test(a.effectiveDate || ''));
    ok(`${a.ticker}: cites at least one source`, Array.isArray(a.evidence) && a.evidence.length > 0);
    ok(`${a.ticker}: every source is a URL`,
      (a.evidence || []).every((u) => u.startsWith('https://')));
    ok(`${a.ticker}: at least one source is a primary filing`,
      (a.evidence || []).some((u) => u.includes('sec.gov')));
    // ⚠️ A CUSIP CHANGE IS ESTABLISHED BY THE MARKETPLACE, NOT BY THE 8-K. This assertion exists
    // because the first version of this record got it wrong in the believable direction: the merger
    // 8-K says "The CUSIP number for the common stock is expected to remain the same", which is a
    // forward-looking expectation filed the day before closing, and Nasdaq ECA2026-922 then carried out
    // the change it says did not happen — "Current CUSIP: 676118300 / New CUSIP: 028710101". So a
    // record that claims a CUSIP changed must cite the corporate-actions notice, not only a filing.
    if (a.cusip) {
      ok(`${a.ticker}: the CUSIP is a 9-character identifier`, /^[0-9A-Z]{9}$/.test(a.cusip), a.cusip);
    }
    if (a.formerCusip || a.successorCusip) {
      const other = a.formerCusip || a.successorCusip;
      ok(`${a.ticker}: the other CUSIP is a 9-character identifier`, /^[0-9A-Z]{9}$/.test(other), other);
      ok(`${a.ticker}: a CUSIP change names two DIFFERENT numbers`, other !== a.cusip, `${a.cusip} vs ${other}`);
      ok(`${a.ticker}: a CUSIP change cites the corporate-actions notice`,
        (a.evidence || []).some((u) => u.includes('nasdaqtrader.com')),
        'an 8-K states an expectation; the notice states what the market did');
    }
  }
  const tickers = CORPORATE_ACTIONS.map((a) => a.ticker);
  ok('no ticker appears twice', new Set(tickers).size === tickers.length);
  ok('lookup is case-insensitive', corporateActionFor('aomc')?.ticker === 'AOMC');
  ok('an unaffected symbol has no record', corporateActionFor('AAPL') === null);
}

console.log('\n=== 2. a suppressed share count is not quietly republished elsewhere ===');
{
  // ⚠️ THE FAILURE MODE THIS CATCHES IS THE TEMPTING ONE. The whole judgement in corporate-actions.mjs
  // is that the 13D/A's 32,162,338 is a beneficial-ownership denominator and not a cover-page share
  // count, so it is recorded for audit and NOT published. The way that decision gets quietly reversed
  // is somebody promoting sharesCandidate to a publishable field, so the shape is asserted directly.
  for (const a of CORPORATE_ACTIONS.filter((x) => x.suppressShares)) {
    ok(`${a.ticker}: publishes no share count`, a.shares === undefined && a.sharesOutstanding === undefined);
    ok(`${a.ticker}: publishes no market cap`, a.marketCap === undefined);
    if (a.sharesCandidate !== undefined) {
      ok(`${a.ticker}: the unpublished candidate says where it came from and that it is unpublished`,
        typeof a.sharesCandidateNote === 'string'
          && /not published/i.test(a.sharesCandidateNote)
          && /13D/i.test(a.sharesCandidateNote));
    }
  }
}

console.log('\n=== 3. the page says it, and says what the SIC code is ===');
{
  // A view model shaped like the live one: the stale name is already corrected by the apply step, but
  // the classification is genuinely still 4400 and that is what has to be explained rather than hidden.
  const aomcView = {
    symbol: 'AOMC',
    identity: { companyName: 'American Ocean Minerals Corporation', exchange: 'NASDAQ',
      industry: 'Water Transportation', sector: 'Industrials', marketCap: null, sharesOutstanding: null },
  };
  const s = researchSummary(aomcView).sentences;
  const joined = s.join(' ');
  ok('the identity sentence names the issuer, not the predecessor',
    joined.includes('American Ocean Minerals Corporation trades as AOMC'));
  ok('no share count is printed', !/shares outstanding/.test(joined), joined);
  ok('no market capitalisation is printed', !/market capitalisation/.test(joined));
  ok('the merger is described in the issuer’s terms', /business consists of/.test(joined));
  ok('the SIC code is named as a regulatory code', /SIC code 4400/.test(joined));
  ok('...and explicitly not as the business', /not a description of the current business/.test(joined));
  // ⚠️ ORDER MATTERS AND IS ASSERTED. The caveat has to reach the reader before the price does, or the
  // page has already said "classified in Water Transportation" and moved on.
  const iCls = s.findIndex((x) => /SIC code 4400/.test(x));
  const iClose = s.findIndex((x) => /last completed session/i.test(x));
  ok('the caveat precedes the market data', iCls >= 0 && (iClose === -1 || iCls < iClose));

  // ⚠️ THE PREDECESSOR CAVEAT APPEARS ONLY WHERE THERE ARE FIGURES TO QUALIFY. AOMC's page carries
  // revenue and a net loss for the twelve months to 2026-09-30 — Odyssey's results, ten weeks before
  // the merger — attributed by the existing data note to "this company".
  ok('with no fundamentals, no predecessor caveat is written',
    !/predecessor/.test(researchSummary(aomcView).sentences.join(' ')));
  const withFigures = { ...aomcView, fundamentals: { ttmEndDate: '2026-09-30' } };
  const wf = researchSummary(withFigures).sentences.join(' ');
  ok('with fundamentals, the figures are named as the predecessor’s', /are those of the predecessor/.test(wf));
  ok('...and the predecessor is named', /Odyssey Marine Exploration/.test(wf));
  ok('...and it says they exclude the post-merger capital structure',
    /do not reflect the merged business or its post-merger capital structure/.test(wf));

  const omexView = { symbol: 'OMEX', identity: { companyName: 'Odyssey Marine Exploration, Inc.', exchange: 'NASDAQ' } };
  const o = researchSummary(omexView).sentences.join(' ');
  ok('a retired symbol says so', /no longer trades/.test(o));
  ok('...and names its successor', /replaced by AOMC/.test(o));
  ok('...and says the history below is historical', /historical record under the former symbol/.test(o));

  const appleView = { symbol: 'AAPL', identity: { companyName: 'Apple Inc.', exchange: 'NASDAQ', industry: 'Electronic Computers' } };
  const ap = researchSummary(appleView).sentences.join(' ');
  ok('an unaffected symbol gains no corporate-action prose',
    !/SIC code/.test(ap) && !/no longer trades/.test(ap));
}

console.log('\n=== 3b. company search is a SECOND stale path, and it is fixed too ===');
{
  // ⚠️ THE EXACT ROWS SEC's company_tickers.json SERVED ON 2026-12-17, eight days after the merger:
  // two live symbols, both titled with the predecessor's name. Correcting the security master fixed
  // every ticker page and changed nothing here, because /api/symbol-search never reads that table.
  const secList = [
    { ticker: 'AOMC', name: 'Odyssey Marine Exploration Inc' },
    { ticker: 'OMEX', name: 'Odyssey Marine Exploration Inc' },
    { ticker: 'AAPL', name: 'Apple Inc.' },
  ];
  const fixed = applyCorporateActionsToSymbolList(secList);
  const aomc = fixed.find((r) => r.ticker === 'AOMC');
  ok('search names AOMC correctly', aomc?.name === 'American Ocean Minerals Corporation', aomc?.name);
  ok('the retired symbol is not offered as a live result', !fixed.some((r) => r.ticker === 'OMEX'));
  ok('an unaffected symbol is untouched',
    fixed.find((r) => r.ticker === 'AAPL')?.name === 'Apple Inc.');
  ok('nothing else is dropped', fixed.length === 2);
  // A name search for what the company is ACTUALLY called has to find it; this returned [] in production.
  ok('"american ocean" now matches something',
    fixed.some((r) => r.name.toUpperCase().includes('AMERICAN OCEAN')));
  ok('the overlay is pure', secList[0].name === 'Odyssey Marine Exploration Inc');
  ok('an empty list survives', applyCorporateActionsToSymbolList([]).length === 0);

  const route = fs.readFileSync(new URL('../src/app/api/symbol-search/route.js', import.meta.url), 'utf8');
  ok('the search route applies the overlay', /applyCorporateActionsToSymbolList\(merged\)/.test(route));
  ok('...after merging both of its stale inputs, not before',
    route.indexOf('applyCorporateActionsToSymbolList(merged)') > route.indexOf('...ours.filter'));
}

console.log('\n=== 4. the rebuild invokes it, and invokes it LAST ===');
{
  // ⚠️ A CORRECTION NOTHING CALLS IS NOT A CORRECTION, and this is exactly the shape of defect the
  // repo has already shipped twice (a write gate with no read gate; a column declared in the database
  // and not in the schema). Asserted against the source, because there is no way to observe "the
  // nightly job will call this" from a unit test.
  const src = fs.readFileSync(new URL('../src/lib/screener-data.js', import.meta.url), 'utf8');
  ok('rebuildScreener imports the apply step', /import \{ applyCorporateActions \}/.test(src));
  ok('rebuildScreener calls it', /await applyCorporateActions\(db, sql\)/.test(src));
  const iApply = src.indexOf('await applyCorporateActions');
  const iPrune = src.indexOf('await db.delete(screenerStocks)');
  const iUpsert = src.lastIndexOf('excluded.market_cap');
  ok('it runs AFTER the prune', iApply > iPrune && iPrune > 0);
  ok('it runs AFTER the meta upsert that writes the stale values', iApply > iUpsert && iUpsert > 0);
  // ⚠️ THE ONE ORDERING THAT ACTUALLY CLOBBERS THE NAME. refreshSecurityIdentity rewrites
  // security_identity from EDGAR-derived candidates, and 'corporate_action' is not in IDENTITY_SOURCES
  // so it ranks +Infinity and loses to every one of them. If the apply step ever moves above this call,
  // the override is written and then immediately overwritten inside the same run, and the heartbeat
  // still reports success.
  const iRefresh = src.indexOf('await refreshSecurityIdentity()');
  ok('it runs AFTER the identity refresh that would otherwise overwrite it',
    iApply > iRefresh && iRefresh > 0);

  // The manual door: scripts/build-security-identity.mjs calls the same refresh with no rebuild around
  // it, so it must re-assert the list itself. This was a real hole, found by grepping the callers.
  const bsi = fs.readFileSync(new URL('./build-security-identity.mjs', import.meta.url), 'utf8');
  ok('the manual identity rebuild re-asserts corporate actions too',
    /applyCorporateActions/.test(bsi));
  ok('...and does so after the refresh, not before',
    bsi.indexOf('applyCorporateActions(db, sql)') > bsi.indexOf('refreshSecurityIdentity()'));
}

if (!process.env.DATABASE_URL) {
  console.log('\n=== 5. SKIPPED (no DATABASE_URL) ===');
} else {
  console.log('\n=== 5. stale pre-merger metadata is corrected again, not obeyed ===');
  const { neon } = await import('@neondatabase/serverless');
  const raw = neon(process.env.DATABASE_URL);
  // applyCorporateActions takes (db, sql) shaped like drizzle's. Adapt the neon tagged template to it
  // so the suite drives the SAME function the rebuild does, rather than a copy of its statements.
  const sqlTag = (strings, ...vals) => ({ strings, vals });
  const db = { execute: async ({ strings, vals }) => {
    let q = '', i = 0;
    for (const s of strings) { q += s; if (i < vals.length) q += `$${++i}`; }
    const rows = await raw.query(q, vals);
    return { rowCount: Array.isArray(rows) ? rows.length : 0, rows };
  } };
  // ⚠️ rowCount from a neon query() on an UPDATE without RETURNING is 0, so the adapter's count is not
  // meaningful here. It is not asserted on; the DATABASE STATE after the call is what is asserted.

  const before = await raw.query(
    `select (select count(*)::int from ticker_daily_candles where ticker = 'OMEX') candles,
            (select count(*)::int from insider_trades where ticker = 'OMEX') insiders`);

  // Write the exact stale values the pipeline produced on 2026-12-17, then let the apply step run.
  await raw.query(`update security_identity set name = 'ODYSSEY MARINE EXPLORATION INC', source = 'form4' where ticker = 'AOMC'`);
  await raw.query(`update screener_meta set name = 'ODYSSEY MARINE EXPLORATION INC', shares_out = 2347568, market_cap = 16479927.36 where ticker = 'AOMC'`);
  await raw.query(`update screener_stocks set company = 'ODYSSEY MARINE EXPLORATION INC', market_cap = 16479927.36, shares_out = 2347568 where ticker = 'AOMC'`);
  // ⚠️ THE RETIRED ROW IS PUT BACK FIRST, AND THAT IS NOT BOILERPLATE — IT IS THE BUG THIS SUITE
  // ALREADY HAD. Without this insert the OMEX assertions passed with `retire` flipped to false, because
  // an earlier run had already deleted the row: the test was reading a state it had caused rather than
  // one the code under test produced. Mutation-testing caught it. Every assertion in this section must
  // have its stale precondition written immediately before the call, or it proves nothing.
  //
  // The nightly universe discovery genuinely does re-add OMEX (it still has candles and filings), so
  // this also reproduces what actually happens every morning rather than an invented scenario.
  await raw.query(
    `insert into screener_stocks (ticker, company, price, market_cap, sector, industry, exchange, sic_code, updated_at)
          values ('OMEX', 'ODYSSEY MARINE EXPLORATION INC', 12.7, 29814113.6, 'Industrials', 'Water Transportation', 'NASDAQ', 4400, now())
     on conflict (ticker) do update set company = excluded.company, market_cap = excluded.market_cap,
          industry = excluded.industry, exchange = excluded.exchange, updated_at = now()`);
  const planted = await raw.query(`select market_cap from screener_stocks where ticker = 'OMEX'`);
  ok('precondition: the retired symbol is back in the universe, as it is every morning',
    planted.length === 1 && Number(planted[0].market_cap) > 0, JSON.stringify(planted));

  await applyCorporateActions(db, sqlTag);

  const [si] = await raw.query(`select name, source from security_identity where ticker = 'AOMC'`);
  ok('the master name is the issuer’s own', si?.name === 'American Ocean Minerals Corporation', si?.name);
  ok('...and records why it was overridden', si?.source === 'corporate_action', si?.source);

  const [sm] = await raw.query(`select name, shares_out, market_cap from screener_meta where ticker = 'AOMC'`);
  ok('screener_meta name corrected', sm?.name === 'American Ocean Minerals Corporation', sm?.name);
  ok('the pre-merger share count is gone', sm?.shares_out === null, String(sm?.shares_out));
  ok('the capitalisation built on it is gone', sm?.market_cap === null, String(sm?.market_cap));

  const ss = await raw.query(`select company, market_cap, shares_out, float_shares from screener_stocks where ticker = 'AOMC'`);
  if (ss.length) {
    ok('the screener copy of the name is corrected', ss[0].company === 'American Ocean Minerals Corporation', ss[0].company);
    ok('the screener copy of the capitalisation is gone', ss[0].market_cap === null, String(ss[0].market_cap));
    // ⚠️ THE FOURTH COPY. /api/screener reads this table directly, not screener_meta, so with this
    // column left populated the Screener went on answering "sharesOut":2347568 after the ticker page
    // was clean — measured in production, which is why there is an assertion here rather than a note.
    ok('the screener copy of the share count is gone', ss[0].shares_out === null, String(ss[0].shares_out));
    ok('and the float that would outlive it', ss[0].float_shares === null, String(ss[0].float_shares));
  } else { ok('AOMC has a screener row', false, 'no row'); }

  const omex = await raw.query(`select 1 from screener_stocks where ticker = 'OMEX'`);
  ok('the retired symbol is out of the active universe', omex.length === 0);
  const peered = await raw.query(
    `select 1 from screener_stocks where ticker = 'OMEX' and market_cap > 0`);
  ok('...so it cannot be returned as a peer', peered.length === 0);

  // ⚠️ THE OTHER HALF OF "RETIRE": NOTHING HISTORICAL MAY BE DESTROYED.
  const after = await raw.query(
    `select (select count(*)::int from ticker_daily_candles where ticker = 'OMEX') candles,
            (select count(*)::int from insider_trades where ticker = 'OMEX') insiders`);
  ok('OMEX price history is preserved', after[0].candles === before[0].candles && after[0].candles > 0,
    `${before[0].candles} -> ${after[0].candles}`);
  ok('OMEX insider filings are preserved', after[0].insiders === before[0].insiders && after[0].insiders > 0,
    `${before[0].insiders} -> ${after[0].insiders}`);

  // ⚠️ THE NIGHTLY REFRESH ITSELF, RUN AGAINST THE LIVE ROW. Everything above proves the apply step
  // REPAIRS the name; this proves the refresh can no longer BREAK it. The statement below is
  // refreshSecurityIdentity's own upsert — the same ON CONFLICT ... WHERE rank comparison, with the
  // same rank array derived from IDENTITY_SOURCES — carrying exactly what EDGAR serves today: the
  // pre-merger conformed name under source 'form4'. Before 'corporate_action' entered the precedence
  // this overwrote the verified name on every single run, and the rebuild's later re-assert hid it.
  const ranks = IDENTITY_SOURCES.map((s) => `'${s}'`).join(',');
  await raw.query(
    `insert into security_identity (ticker, name, source, updated_at)
          values ('AOMC', 'ODYSSEY MARINE EXPLORATION INC', 'form4', now())
     on conflict (ticker) do update set
          name = excluded.name, source = excluded.source, updated_at = excluded.updated_at
      where coalesce(array_position(ARRAY[${ranks}]::text[], excluded.source), 99)
         <= coalesce(array_position(ARRAY[${ranks}]::text[], security_identity.source), 99)`);
  const [guarded] = await raw.query(`select name, source from security_identity where ticker = 'AOMC'`);
  ok('the nightly identity upsert CANNOT overwrite a verified name',
    guarded?.name === 'American Ocean Minerals Corporation', guarded?.name);
  ok('...and the override keeps its provenance', guarded?.source === 'corporate_action', guarded?.source);

  // Idempotent: a second run is a no-op, which is what makes it safe to re-assert nightly.
  const second = await applyCorporateActions(db, sqlTag);
  ok('re-applying changes nothing', second.length === 0, JSON.stringify(second));
}

console.log(`\n${fail === 0 ? 'ALL PASS' : 'FAILED'} — ${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
