// FORM 4 IDENTIFIERS — the two columns the live parser was silently dropping.
//
// ⚠️ WHAT HAPPENED, BECAUSE IT SHAPES THE ASSERTIONS.
//
// There are two Form 4 parsers. lib/form4.mjs extracts issuerCik and rptOwnerCik and always has —
// but only the backfill scripts use it. The parser local to /api/refresh, the one the per-minute
// cron actually runs, never extracted either, so every row the live path wrote carried NULL for
// both. It stayed invisible for months because the manual backfills were still sweeping history
// behind it and filling the gaps in. When those stopped, CIK coverage on new filings went to 0%
// and took the conviction context pipeline with it — build-insider-context partitions on
// owner_cik, so a null owner means no context, which means every context factor falls to its
// neutral default and no recent purchase can reach HIGH.
//
// Two parsers, one of them quietly less complete than the other, is the shape of this bug. The
// assertions below are mostly about keeping them in step.
//
// Run: node scripts/verify-form4-ciks.mjs

// ── ⚠️ UPDATED 2026-12-18: THE TWO PARSERS BECAME ONE ───────────────────────
//
// The premise above — "two parsers, one of them quietly less complete" — was resolved by deleting
// the inline parser in /api/refresh and routing it through lib/form4.mjs. Ten assertions here were
// regexes against that deleted code and went red on correct behaviour, which is the failure mode
// of an assertion that pins an implementation instead of a property.
//
// They are not merely re-pointed at the new file. Where the property can be CHECKED, it is now
// checked by parsing XML and reading the result, which no amount of moving code around can fake.
import { readFileSync } from 'node:fs';
import { parseForm4 } from '../src/lib/form4.mjs';

// A minimal but real-shaped ownership document. `owners` is a list of [cik, name].
const form4Xml = ({ owners, symbol = 'TEST', issuerCik = '0000123456', type = '4', extra = '' }) => `<?xml version="1.0"?>
<ownershipDocument>
  <documentType>${type}</documentType>
  <periodOfReport>2026-12-15</periodOfReport>
  <issuer><issuerCik>${issuerCik}</issuerCik><issuerName>Test Co</issuerName>
    <issuerTradingSymbol>${symbol}</issuerTradingSymbol></issuer>
  ${owners.map(([cik, name]) => `<reportingOwner><reportingOwnerId><rptOwnerCik>${cik}</rptOwnerCik>
    <rptOwnerName>${name}</rptOwnerName></reportingOwnerId>
    <reportingOwnerRelationship><isOfficer>1</isOfficer><officerTitle>CFO</officerTitle>
    </reportingOwnerRelationship></reportingOwner>`).join('\n  ')}
  <nonDerivativeTable><nonDerivativeTransaction>
    <securityTitle><value>Common Stock</value></securityTitle>
    <transactionDate><value>2026-12-15</value></transactionDate>
    <transactionCoding><transactionCode>P</transactionCode></transactionCoding>
    <transactionAmounts><transactionShares><value>100</value></transactionShares>
      <transactionPricePerShare><value>10</value></transactionPricePerShare>
      <transactionAcquiredDisposedCode><value>A</value></transactionAcquiredDisposedCode></transactionAmounts>
    <postTransactionAmounts><sharesOwnedFollowingTransaction><value>1000</value>
      </sharesOwnedFollowingTransaction></postTransactionAmounts>
    <ownershipNature><directOrIndirectOwnership><value>D</value></directOrIndirectOwnership></ownershipNature>
  </nonDerivativeTransaction></nonDerivativeTable>${extra}
</ownershipDocument>`;
const FILING = { accession: '0000123456-26-000001', filingDate: '2026-12-16', indexUrl: 'http://x/i', docUrl: 'http://x/d' };

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*')).join('\n');

const refresh = read('../src/app/api/refresh/route.js');
const form4 = read('../src/lib/form4.mjs');
const repair = read('../scripts/repair-form4-ciks.mjs');
const backfill = read('../scripts/backfill-insiders.mjs');
const schema = read('../src/lib/schema.js');

L('⚠️ THERE IS ONE PARSER, AND IT CARRIES BOTH IDENTIFIERS');
{
  // ⚠️ THE ROOT CAUSE WAS TWO PARSERS. The strongest form of this assertion is that the second one
  // no longer exists: a drift bug cannot recur between a module and itself.
  ok('⚠️ /api/refresh no longer defines a Form 4 parser of its own',
    !/^function parseForm4\(/m.test(refresh) && !/const extractFormText\s*=/.test(refresh));
  ok('⚠️ …it imports the shared one instead',
    /import \{[^}]*parseForm4[^}]*\} from '\.\.\/\.\.\/\.\.\/lib\/form4\.mjs'/.test(refresh));

  // ⚠️ AND THE SHARED PARSER REALLY RETURNS THEM — parsed, not grepped.
  const single = parseForm4(form4Xml({ owners: [['0000999001', 'Solo Filer']] }), FILING);
  ok('⚠️ the shared parser extracts issuerCik', single.rows[0]?.issuerCik === '123456',
    String(single.rows[0]?.issuerCik));
  ok('⚠️ …and the reporting owner CIK', single.rows[0]?.ownerCik === '999001',
    String(single.rows[0]?.ownerCik));
  // ⚠️ THE SAME SHAPE EVERYWHERE, or the same company gets two different CIK spellings.
  ok('⚠️ leading zeros are stripped from both', !/^0/.test(single.rows[0]?.issuerCik ?? '0')
    && !/^0/.test(single.rows[0]?.ownerCik ?? '0'));
  ok('…absent in the XML means null, not a fallback',
    parseForm4(form4Xml({ owners: [['', 'No Cik']] }), FILING).rows[0]?.ownerCik === null);

  // ⚠️ FROM THE FILING, NEVER INFERRED.
  ok('⚠️ no CIK is derived from a ticker, a name or a lookup table',
    !/cikFor|cikFromTicker|tickerToCik|lookupCik/i.test(code(refresh))
    && !/cikFor|cikFromTicker|tickerToCik|lookupCik/i.test(code(form4)));

  // ── ⚠️ A JOINT FILING MUST NOT STAPLE ONE PERSON'S ID TO ANOTHER'S TRADES ──
  //
  // This is the defect that ran the OTHER way. /api/refresh refused the ambiguous case; the shared
  // parser took the FIRST <rptOwnerCik> and gave every row of the filing that one owner's identity.
  // Unifying on the shared parser without fixing this would have traded the derivative gap for
  // misattributed identities on every joint filing — and it is undetectable after the fact, because
  // all rows then agree on one wrong CIK.
  const joint = parseForm4(form4Xml({ owners: [['0000999001', 'Owner A'], ['0000999002', 'Owner B']] }), FILING);
  ok('⚠️ a filing reporting several owners yields NO owner_cik', joint.rows[0]?.ownerCik === null,
    String(joint.rows[0]?.ownerCik));
  ok('⚠️ …and it is not merely the first one', joint.rows[0]?.ownerCik !== '999001');
  ok('⚠️ …while every reporting owner is still carried, for the lineage resolver',
    joint.meta.ownerCiks.length === 2 && joint.meta.ownerCiks.join() === '999001,999002',
    joint.meta.ownerCiks.join());
  ok('⚠️ …and a repeated owner block is one owner, not two',
    parseForm4(form4Xml({ owners: [['0000999001', 'A'], ['999001', 'A']] }), FILING).rows[0]?.ownerCik === '999001');

  // ⚠️ AND NOTHING ELSE ABOUT THE PARSE MOVED.
  ok('transaction parsing is untouched: P is a BUY and the code is verbatim',
    single.rows[0]?.action === 'BUY' && single.rows[0]?.transactionCode === 'P');
  ok('…and total value is still derived from its own parts', single.rows[0]?.totalValue === 1000);
  // ⚠️ THE GATE MOVED TO THE WRITE, DELIBERATELY. form4.mjs reports the verdict but does not
  // enforce it, because form4-reconcile.mjs has to see an unreadable symbol to resolve the filing
  // by its issuer CIK instead. The live path's refusal is therefore at its last door.
  ok('the ticker gate is still enforced on the live path',
    /isIngestableTicker\(r\.ticker\)/.test(code(refresh)) && /insertInsiderTrades/.test(code(refresh)));
  ok('⚠️ …and the shared parser reports the verdict so no caller has to re-derive it',
    parseForm4(form4Xml({ owners: [['1', 'A']], symbol: 'Z AND ZG' }), FILING).meta.tickerIngestable === false
    && single.meta.tickerIngestable === true);
}

L('⚠️ NO WRITE PATH CAN ERASE A VALID IDENTIFIER');
{
  // ── ⚠️ THE RULE IS "NEVER ERASE", AND BANNING DO UPDATE WAS ONLY A PROXY FOR IT ──
  //
  // This used to assert that every live insert used onConflictDoNothing. That was a stand-in for
  // the real invariant — a later, less complete path must not null a CIK an earlier, complete path
  // wrote — and it went red when /api/refresh adopted form4-write.mjs, whose conflict clause DOES
  // update. It updates to COALESCE(existing, excluded), which can only FILL a null and can never
  // erase a value, so the invariant held the whole time the assertion was failing.
  //
  // So the property is asserted directly now, which is strictly stronger: a bare `= EXCLUDED.x` on
  // an identifier would pass the old test if it were spelled as a DO NOTHING insert elsewhere, and
  // fails this one wherever it is written.
  const write = read('../src/lib/form4-write.mjs');
  const setClauses = (code(write).match(/^\s*(issuer_cik|owner_cik)\s*=\s*.*$/gm) || []);
  ok('⚠️ the shared write path assigns both identifiers only through COALESCE',
    setClauses.length === 2 && setClauses.every((c) => /COALESCE\(insider_trades\.\w+,\s*EXCLUDED\.\w+\)/.test(c)),
    setClauses.join(' | ').trim());
  ok('⚠️ …so no identifier can be overwritten by a bare EXCLUDED value',
    !/(issuer_cik|owner_cik)\s*=\s*EXCLUDED\./.test(code(write)));
  ok('⚠️ …and the trade economics are not in the conflict SET list at all',
    !/^\s*(shares|price_per_share|total_value|transaction_date|transaction_code|security_title)\s*=/m.test(code(write)));
  ok('…and the backfill script still refuses to update on conflict',
    /onConflictDoNothing/.test(code(backfill)) && !/onConflictDoUpdate/.test(code(backfill)));
  // ⚠️ THE SET LIST, NOT THE WHOLE STATEMENT. The old form of this read 200 characters past
  // "UPDATE insider_trades" and would have failed applyAmendments, which names both identifiers in
  // a WHERE clause to find the filing being superseded and sets only superseded_by. Reading an
  // identifier to locate a row is the opposite of overwriting one, so the test reads the SET list.
  const setLists = [refresh, backfill, write]
    .flatMap((src) => code(src).match(/UPDATE insider_trades\s+SET[\s\S]*?(?=WHERE|RETURNING|`|$)/gi) || []);
  ok('⚠️ no ingest path UPDATEs insider_trades identifiers at all',
    setLists.length > 0 && !setLists.some((s) => /(owner_cik|issuer_cik)\s*=/i.test(s)),
    `${setLists.length} UPDATE statement(s) inspected`);
  // ⚠️ THE DEDUPE KEY, which is what actually stops a filing counting twice when the per-minute
  // pass and the 5-minute pass both see it. It must stay the seven columns of uq_insider_txn.
  ok('the duplicate/accession conflict target is unchanged',
    /ON CONFLICT \(accession, transaction_date, transaction_code, security_title, shares, price_per_share, shares_owned_after\)/
      .test(code(write)));
  ok('⚠️ …and the in-memory key mirrors it exactly, so one statement cannot touch a row twice',
    /r\.accession, r\.transactionDate, r\.transactionCode, r\.securityTitle,\s*\n?\s*r\.shares, r\.pricePerShare, r\.sharesOwnedAfter/
      .test(code(write)));
  ok('the schema still declares both columns', /ownerCik:\s+text\('owner_cik'\)/.test(schema) && /issuerCik:\s+text\('issuer_cik'\)/.test(schema));
}

L('⚠️ THE REPAIR FILLS NULLS AND NOTHING ELSE');
{
  // ⚠️ EVERY UPDATE IS NULL-GUARDED. Without this the repair could rewrite an identifier that a
  // complete parse had already established, which is the opposite of a repair.
  const updates = code(repair).match(/UPDATE insider_trades SET [\s\S]*?WHERE[^`]*/g) || [];
  ok('⚠️ every repair UPDATE is guarded on the column being NULL',
    updates.length >= 3 && updates.every((u) => /IS NULL/.test(u)), `${updates.length} updates`);
  ok('⚠️ the repair touches only the two identifier columns',
    updates.every((u) => /SET (owner_cik|issuer_cik) =/.test(u)));
  ok('⚠️ …so economics, dates, accession, ticker and insider name are never rewritten',
    !/SET (total_value|shares|price_per_share|transaction_date|filing_date|accession|ticker|executive)/i.test(code(repair)));

  // ⚠️ IT REFUSES TO GUESS AN OWNER ON A JOINT FILING.
  ok('⚠️ a single-owner filing is applied to the whole filing',
    /distinct\.length === 1/.test(code(repair)));
  ok('⚠️ a multi-owner filing matches each row by name',
    /owners\.filter\(\(o\) => o\.name && norm\(o\.name\) === norm\(row\.executive\)\)/.test(code(repair)));
  ok('⚠️ …and leaves the row null when that match is not unique',
    /uniq\.length === 1/.test(code(repair)) && /stat\.ownerAmbiguous\+\+/.test(code(repair)));

  // ⚠️ THE SOURCE IS THE FILING ITSELF, reachable by a deterministic transform of a URL we stored.
  ok('⚠️ the recovery source is the original SEC submission',
    /Archives\\\/edgar\\\/data/.test(repair) && /-index\\\.html\?\$/.test(repair));
  ok('…declared to SEC with a User-Agent and rate-limited',
    /'User-Agent': UA/.test(repair) && /CONCURRENCY/.test(repair) && /GAP_MS/.test(repair));
  // ⚠️ IDEMPOTENT: the work queue is the NULL predicate, so a re-run finds only what is still null.
  ok('⚠️ re-running repairs only what is still missing',
    /\(owner_cik IS NULL OR issuer_cik IS NULL\)/.test(repair));
  ok('it is bounded and dry-runnable', /--dry/.test(repair) && /LIMIT \$\{LIMIT\}/.test(repair));
}

L('⚠️ THE DOWNSTREAM PIPELINE IS UNCHANGED');
{
  // ⚠️ THIS WAS AN UPSTREAM INPUT REPAIR. Nothing about how a score is computed may have moved.
  const engine = read('../src/lib/conviction.server.js');
  const pipeline = read('../src/lib/insider/conviction-pipeline.mjs');
  ok('⚠️ conviction weights untouched',
    /seniority: 0\.15/.test(engine) && /sizeVsSelf: 0\.20/.test(engine) && /rarity: 0\.19/.test(engine));
  ok('⚠️ the de-minimis floor untouched', /const DE_MINIMIS = 50000;/.test(engine));
  ok('⚠️ context still partitions on owner_cik — which is why the nulls mattered',
    /owner_cik IS NOT NULL/.test(pipeline) && /PARTITION BY owner_cik, issuer_cik/.test(pipeline));
  ok('notable-insider bands untouched',
    /NOTABLE_BANDS = Object\.freeze\(\['HIGH', 'VERY HIGH', 'EXTREME'\]\)/.test(read('../src/lib/terminal/watchlist-changes.mjs')));
}

console.log('\n=== ⚠️ a well-formed symbol can still belong to another company ===');
{
  // ⚠️ THE DEFECT THIS PINS. issuerTradingSymbol is free text on a Form 4. resolveFilerSymbol already
  // refuses the unparseable ones ("Z AND ZG", "MOGA/MOGB") — it returns null rather than inventing a
  // symbol. What it cannot catch is a symbol that IS a valid ticker, for somebody else. Measured on the
  // live corpus, 8 tickers carried filings from a company the ticker does not name: 8 DoorDash rows on
  // Fabrinet's FN page, Bank of America rows on an Invesco muni fund, PEDEVCO on Crexendo, Zomedica on
  // TSS, Riverview Bancorp on Timberland.
  const A = await import('../src/lib/insider-ticker-authority.mjs');
  const counts = [
    { ticker: 'FN', issuerCik: 'FABRINET', n: 50 },      // Fabrinet holds FN
    { ticker: 'FN', issuerCik: 'DOORDASH', n: 8 },        // DoorDash filed under it by mistake
    { ticker: 'DASH', issuerCik: 'DOORDASH', n: 695 },    // and has a page of its own
  ];
  const auth = A.buildTickerAuthority(counts);
  ok('⚠️ a row on another company\'s ticker is moved to its own',
    A.authoritativeTicker({ ticker: 'FN', issuerCik: 'DOORDASH' }, auth) === 'DASH');
  ok('⚠️ the ticker\'s real holder is left alone',
    A.authoritativeTicker({ ticker: 'FN', issuerCik: 'FABRINET' }, auth) === null);

  // ⚠️ AND THE RULE MUST BE SILENT ON A SYMBOL CHANGE, which is the opposite failure: after a rename
  // the old symbol has thousands of rows and the new one has few, and "prefer the issuer's usual
  // ticker" would file every new filing under the dead symbol. A renamed company's new symbol is not
  // established by anyone else, so both conditions fail and nothing moves.
  const renamed = A.buildTickerAuthority([
    { ticker: 'OLD', issuerCik: 'ACME', n: 900 },
    { ticker: 'NEW', issuerCik: 'ACME', n: 2 },
  ]);
  ok('⚠️ a symbol change is not rewritten to the old symbol',
    A.authoritativeTicker({ ticker: 'NEW', issuerCik: 'ACME' }, renamed) === null,
    'this is the regression that would misfile every filing after a rename');

  // A company with no established ticker of its own must be left as filed, not guessed at.
  const noOwn = A.buildTickerAuthority([
    { ticker: 'BOX', issuerCik: 'BOX_INC', n: 89 },
    { ticker: 'BOX', issuerCik: 'BOXABL', n: 1 },
  ]);
  ok('⚠️ a company with no page of its own is left unchanged, not guessed',
    A.authoritativeTicker({ ticker: 'BOX', issuerCik: 'BOXABL' }, noOwn) === null,
    'preferring unresolved over wrong');

  // A free-text symbol is nobody's authority and is not this rule's job.
  ok('a malformed symbol is left to resolveFilerSymbol',
    A.authoritativeTicker({ ticker: 'Z AND ZG', issuerCik: 'ZILLOW' },
      A.buildTickerAuthority([{ ticker: 'Z AND ZG', issuerCik: 'OTHER', n: 9 }, { ticker: 'Z', issuerCik: 'ZILLOW', n: 9 }])) === null);
  ok('...and cannot become an authority itself',
    !A.buildTickerAuthority([{ ticker: 'NYSE: VTEX', issuerCik: 'VTEX', n: 88 }]).dominantCikOf.has('NYSE: VTEX'));
  // ⚠️ A TIE MUST NOT BE DECIDED BY ROW ORDER, or the same corpus gives different answers on different
  // runs. Both directions are asserted, because checking one leaves the outcome the same either way.
  // B is listed FIRST on purpose: without the sort, insertion order would hand T1 to B, so the
  // assertion only has teeth when the fixture's order disagrees with the deterministic answer.
  const tie = A.buildTickerAuthority([
    { ticker: 'T1', issuerCik: 'B', n: 5 }, { ticker: 'T1', issuerCik: 'A', n: 5 },
    { ticker: 'T3', issuerCik: 'A', n: 9 }, { ticker: 'T2', issuerCik: 'B', n: 9 },
  ]);
  ok('ties are broken deterministically — the lower cik holds the ticker',
    tie.dominantCikOf.get('T1') === 'A');
  ok('...so the tie loser is relocated', A.authoritativeTicker({ ticker: 'T1', issuerCik: 'B' }, tie) === 'T2');
  ok('...and the tie winner is left alone', A.authoritativeTicker({ ticker: 'T1', issuerCik: 'A' }, tie) === null);

  // Against the live parser: the guard runs before the insert, or it protects nothing.
  const route = read('../src/app/api/refresh/route.js');
  ok('⚠️ the live parser applies the rule before storing', /await relocateMisfiledTickers\(rows\);/.test(route));
  ok('⚠️ ...and before the placeable filter that writes the rows',
    route.indexOf('relocateMisfiledTickers(rows)') < route.indexOf('const placeable = rows.filter'));
  ok('⚠️ ...using the shared decision, not a second copy of it',
    /authoritativeTicker\(p, buildTickerAuthority\(counts\)\)/.test(route));
  ok('a lookup failure leaves the filed symbol rather than dropping the filing',
    /ticker authority check failed/.test(route));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
