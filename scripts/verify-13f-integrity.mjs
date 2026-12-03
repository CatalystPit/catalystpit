// 13F / INSTITUTIONAL DATA INTEGRITY.
//
//   node --import ./scripts/lib/node-resolve-hook.mjs --env-file=.env.local scripts/verify-13f-integrity.mjs
//
// ⚠️ THE TWO DEFECTS THIS PINS, both found by auditing production rather than reading the code.
//
// 1. THE OWNERSHIP AGGREGATE DELETED LEGITIMATE POSITIONS. Its amendment guard deduped on
//    (cik, quarter, cusip) and then kept only rows carrying the winning accession, so whenever one
//    CUSIP held two share classes reported by two accessions of the same quarter, one real position
//    was dropped. 3,324 groups in the live corpus are in that shape. The table's own unique key is
//    (cik, quarter, cusip, class, put_call) — and it has to be, because a filer may use ONE CUSIP for
//    SEVERAL securities: verified against the SEC document, First Trust files cusip 336917109
//    thirty-four times in one information table under 31 different titleOfClass values.
//
// 2. IT PUBLISHED PERCENTAGES BUILT ON IMPOSSIBLE DENOMINATORS. QNTM carried shares_out = 42 while 26
//    funds reported 461,546 shares between them, and the page read "1,098,919% of shares outstanding".
//    The test is arithmetic — one fund cannot hold more shares than exist — not a cap: crossing 100%
//    in aggregate is legitimate (two managers sharing voting authority both report the same shares)
//    and 1,835 tickers still do.
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
// Module scope, because assertions in more than one section read it. It was declared inside one of
// those sections, so an assertion added to another threw ReferenceError instead of failing.
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
const one = async (q) => (await q)[0];
const SRC = readFileSync(new URL('../src/lib/institutions-universe.js', import.meta.url), 'utf8');
const code = SRC.split('\n').filter((l) => !/^\s*(\/\/|--)/.test(l.trim())).join('\n');

L('the forms we ingest, and the one we deliberately do not');
{
  // 13F-NT is a NOTICE: the manager states that its holdings are reported on another manager's filing,
  // so it carries no information table. Ingesting it would create empty quarters.
  ok('⚠️ only 13F-HR and its amendments are ingested', /startsWith\('13F-HR'\)/.test(code));
  ok('⚠️ 13F-NT is not ingested as holdings', !/13F-NT/.test(code.replace(/'13F-HR'/g, '')));
  ok('the amendment form is reached by the same prefix', /13F-HR/.test(SRC) && /\/A/.test(SRC));
}

L('⚠️ amendment classification comes from the SEC cover page, not from the form suffix');
{
  // The SEC defines exactly two amendment types and they mean opposite things. Treating NEW HOLDINGS
  // as a RESTATEMENT discards the original: ExodusPoint's Q1 2026 went 1,454 positions -> 41.
  ok('⚠️ amendmentType is read from primary_doc.xml', /primary_doc\.xml/.test(code) && /amendmentType/.test(code));
  // ⚠️ THE TEST ITSELF, NOT THE IDENTIFIER. An earlier version checked only that isAdditive existed,
  // so rewriting it to return a constant — every amendment additive, or none — passed both ways. Those
  // are the two worst outcomes available: one discards every original, the other discards every
  // addition.
  ok('⚠️ additive means the SEC amendmentType says NEW HOLDINGS',
    /const isAdditive = \(f\) => \/NEW\\s\*HOLDINGS\/i\.test\(f\.amendmentType \|\| ''\);/.test(code),
    'isAdditive must read amendmentType, not return a constant');
  ok('⚠️ an unreadable amendment type is treated as a RESTATEMENT, the conservative reading',
    /isAmendment: null, amendmentType: null/.test(SRC));
  ok('a plain 13F-HR needs no cover-page fetch — it restates by definition',
    /if \(!f\.form\.endsWith\('\/A'\)\)/.test(code));
  ok('⚠️ only additive amendments filed AFTER the base are layered',
    /marked\.slice\(baseIdx \+ 1\)\.filter\(isAdditive\)/.test(code));
}

L('⚠️ the operative quarter is resolved at INGEST, so no consumer has to filter amendments');
{
  ok('a quarter is rewritten wholesale, never appended to', /delete\(fundHoldings\)/.test(code));
  ok('⚠️ ...and a newer existing filing is never overwritten by an older one',
    /String\(existing\.filedDate \|\| ''\) > String\(filedDate\)/.test(code));
  ok('⚠️ ...and a stale position count forces a rewrite, which is what heals old quarters',
    /existing\.holdingsCount === agg\.length/.test(code));
  ok('every stored row keeps the accession it came from', /accession/.test(code));

  // Against PRODUCTION: one operative filing per fund-quarter, enforced by the primary key.
  const d = await one(sql`SELECT
    (SELECT count(*)::int FROM (SELECT cik, quarter FROM fund_filings GROUP BY 1,2 HAVING count(*)>1) t) dup_filing,
    (SELECT count(*)::int FROM (SELECT cik,quarter,cusip,class,put_call FROM fund_holdings GROUP BY 1,2,3,4,5 HAVING count(*)>1) t) dup_position,
    (SELECT count(*)::int FROM fund_filings f WHERE NOT EXISTS (SELECT 1 FROM fund_holdings h WHERE h.cik=f.cik AND h.quarter=f.quarter)) filing_no_holdings,
    (SELECT count(*)::int FROM (SELECT f.cik,f.quarter FROM fund_filings f JOIN fund_holdings h ON h.cik=f.cik AND h.quarter=f.quarter
       GROUP BY 1,2,f.holdings_count HAVING f.holdings_count IS DISTINCT FROM count(*)) t) count_mismatch`);
  ok('⚠️ no duplicate operative filing', d.dup_filing === 0, String(d.dup_filing));
  ok('⚠️ no duplicate economic position', d.dup_position === 0, String(d.dup_position));
  ok('⚠️ no quarter left from the old restatement-only logic', d.count_mismatch === 0, String(d.count_mismatch));

  // ⚠️ AND THE STORED COUNT IS WHAT LANDED, NOT WHAT WAS INTENDED. Superseding a quarter deletes its
  // holdings and re-inserts them in batches with no transaction around the pair, so a function killed
  // partway leaves the old rows gone and the filing row claiming the old total — 13 Q3 filings were
  // in that state after one truncated run, one declaring 25,388 positions against 4,057 stored.
  // Recording `agg.length` would hide that AND defeat the self-heal above, which re-ingests precisely
  // when the stored count disagrees with the parsed one.
  const uni2 = readFileSync(new URL('../src/lib/institutions-universe.js', import.meta.url), 'utf8');
  ok('⚠️ the filing records the holdings actually stored',
    /holdingsCount: storedCount/.test(uni2) && !/holdingsCount: agg\.length/.test(uni2));
  ok('…counted from the table after the inserts',
    /select count\(\*\)::int n from fund_holdings where cik = \$\{cik\} and quarter = \$\{quarter\}/.test(uni2));
  ok('no filing without holdings', d.filing_no_holdings === 0, String(d.filing_no_holdings));
}

L('⚠️ a placeholder information table is not a portfolio');
{
  // Some managers satisfy the filing requirement with one non-position: CUSIP 000000000, value 0,
  // shares 0 — Norges Bank's Q1 2026 is 627 bytes and exactly that. Stored as a quarter it became the
  // filer's LATEST, and the ownership aggregate reads each fund's latest quarter, so the fund's real
  // disclosure stopped counting. 253 funds were contributing nothing on the strength of one.
  ok('⚠️ the ingest drops the SEC placeholder CUSIP',
    /!== '000000000'/.test(code) && /rows = rows\.filter/.test(code));
  ok('⚠️ ...and a placeholder-only table is recorded, not stored',
    /reason: 'placeholder-table'/.test(code));
  ok('⚠️ the aggregate skips a placeholder quarter when choosing the latest',
    /h\.cusip <> '000000000'/.test(code),
    'without this a placeholder filing erases the fund from ownership');
  // ⚠️ total_value IS NOT THE TEST, and must not become one: 56 substantive quarters legitimately
  // total 0 and have to stay.
  ok('⚠️ the test is the placeholder CUSIP, never a zero total value',
    !/total_value\s*[>=]\s*0/.test(code.slice(code.indexOf('WITH latest AS ('), code.indexOf('primary_cusip AS ('))),
    '56 real quarters total 0 and would be skipped');

  const ph = await one(sql`
    WITH per AS (SELECT cik, quarter, count(*)::int n, count(*) FILTER (WHERE cusip='000000000')::int z
                   FROM fund_holdings GROUP BY 1,2),
    bad AS (SELECT cik, quarter FROM per WHERE n = z),
    latest AS (SELECT DISTINCT ON (cik) cik, quarter FROM fund_filings f
                WHERE EXISTS (SELECT 1 FROM fund_holdings h WHERE h.cik=f.cik AND h.quarter=f.quarter AND h.cusip<>'000000000')
                ORDER BY cik, quarter DESC)
    SELECT count(*)::int still_erased FROM latest l JOIN bad b ON b.cik=l.cik AND b.quarter=l.quarter`);
  ok('⚠️ no fund\'s operative quarter is a placeholder', ph.still_erased === 0, String(ph.still_erased));
  const o = await one(sql`SELECT count(*)::int n FROM ticker_institutional_ownership WHERE ticker='AAPL'`);
  ok('the aggregate still produces rows after the exclusion', o.n === 1);
}

L('⚠️ report period and filing date are separate clocks');
{
  const c = await one(sql`SELECT
    (SELECT count(*)::int FROM fund_filings WHERE filed_date < quarter) filed_before_period,
    (SELECT count(*)::int FROM fund_filings WHERE quarter > current_date) future_period,
    (SELECT count(*)::int FROM fund_filings WHERE filed_date > current_date) future_filed`);
  ok('⚠️ no filing predates the period it reports', c.filed_before_period === 0, String(c.filed_before_period));
  ok('no future report period', c.future_period === 0, String(c.future_period));
  ok('no future filing date', c.future_filed === 0, String(c.future_filed));

  // ⚠️ LATEST MEANS LATEST REPORT PERIOD, NOT LATEST FILING DATE. A manager back-filing eight quarters
  // today must not make 2024-09-30 the current quarter.
  ok('⚠️ the aggregate picks each fund\'s latest QUARTER',
    /DISTINCT ON \(cik\) cik, quarter[\s\S]{0,400}?ORDER BY cik, quarter DESC/.test(code),
    'ordering by filed_date here would promote an old report period');
  const qoq = readFileSync(new URL('../src/lib/fund-qoq.js', import.meta.url), 'utf8');
  // Scoped to the PAIR query. fund-qoq.js prunes old rows with the same ordering, so an unscoped
  // match passed even when the pair itself had been switched to filing date.
  ok('⚠️ the QoQ pair is the two latest QUARTERS',
    /select quarter from fund_filings group by quarter order by quarter desc limit 2/.test(qoq),
    'ordering the pair by filed_date compares whatever was filed last, not the last two periods');
  const inst = readFileSync(new URL('../src/lib/institutions-queries.mjs', import.meta.url), 'utf8');
  ok('⚠️ the previous quarter is the fund\'s own prior REPORT PERIOD',
    /lag\(quarter\) over \(partition by cik order by quarter\)/.test(inst),
    'a filing-date lag would compare against whatever was filed before, not the prior period');
  ok('⚠️ one submission back-filing many quarters is ONE disclosure',
    /distinct on \(cik, filed_date\)/.test(inst));
}

L('⚠️ point-in-time: the quarter is the event, the filing date is when it became public');
{
  const res = readFileSync(new URL('../src/lib/evidence/resolve.js', import.meta.url), 'utf8');
  const block = res.slice(res.indexOf("family: FAMILY.INSTITUTION, type: 'institution_breadth_change'") - 400);
  ok('⚠️ eventTime is the quarter end', /eventTime: latest\.quarter/.test(block));
  ok('⚠️ publicTime is the filing date', /publicTime: latest\.filed/.test(block));
  ok('...and they are not the same field', !/publicTime: latest\.quarter/.test(block));
  const model = readFileSync(new URL('../src/lib/evidence/model.mjs', import.meta.url), 'utf8');
  ok('⚠️ an alert compares publicTime and nothing else',
    /export function changedSince/.test(model) && /toEpoch\(e\?\.publicTime\)/.test(model));
}

L('⚠️ QoQ classification, and why no percentage can be infinite');
{
  // ⚠️ THE QUERIES MOVED, AND THESE ASSERTIONS STAYED. They read src/app/api/institutions/route.js
  // and the SQL they pin now lives in src/lib/institutions-queries.mjs, so ten of them failed against
  // code that is correct and simply somewhere else. A suite red for a stale path teaches a reader to
  // skip the red line, which is the same failure mode as a cron that logs success while doing nothing.
  const inst = readFileSync(new URL('../src/lib/institutions-queries.mjs', import.meta.url), 'utf8');
  ok('⚠️ absent previous side is NEW', /when prev_shares is null then 'NEW'/.test(inst));
  ok('⚠️ absent current side is EXITED', /when cur_shares is null then 'EXITED'/.test(inst));
  ok('increase and decrease carry a dead band',
    /cur_shares > prev_shares \* 1\.001/.test(inst) && /cur_shares < prev_shares \* 0\.999/.test(inst));
  ok('⚠️ an EXITED position is reachable at all — the join is a FULL OUTER JOIN',
    /full outer join/.test(inst), 'an inner join cannot express a sold-out position');
  ok('⚠️ the exit\'s disclosure date is taken from whichever side has one',
    /coalesce\(c\.filed_date, v\.filed_date\)/.test(inst));
  // ⚠️ NO RATIO IS COMPUTED, which is why a zero denominator cannot produce Infinity here.
  ok('⚠️ no percentage change is derived from prev_shares',
    !/prev_shares\s*\)?\s*\*\s*100/.test(inst) && !/\/\s*prev_shares/.test(inst),
    'a ratio here would divide by zero on a NEW position');
  // Options must never be compared against common stock.
  ok('⚠️ put_call is part of the position key', /group by p\.cik, p\.quarter, p\.filed_date, p\.accession, h\.cusip, h\.put_call/.test(inst));
  ok('⚠️ ...and part of the previous-quarter join', /v\.put_call = c\.put_call/.test(inst));
}

L('⚠️ the aggregate keys on the FULL position, so a share class cannot be dropped');
{
  ok('⚠️ pick dedupes on (cik, quarter, cusip, class)',
    /DISTINCT ON \(cik, quarter, cusip, class\)/.test(code),
    'deduping on cusip alone drops one of two classes reported by two accessions');
  ok('⚠️ ...and kept joins on class too', /pk\.class = sc\.class/.test(code));
  ok('scoped carries class for that key to exist', /SELECT h\.ticker, h\.cik, h\.quarter, h\.cusip, h\.class/.test(code));

  // Against PRODUCTION: the shape the old key mishandled still exists, so the guard is load-bearing.
  const at = await one(sql`SELECT count(*)::int n FROM (
    SELECT cik, quarter, cusip FROM fund_holdings WHERE coalesce(put_call,'')=''
     GROUP BY 1,2,3 HAVING count(DISTINCT class)>1 AND count(DISTINCT accession)>1) t`);
  ok('⚠️ the corpus still contains multi-class multi-accession groups', at.n > 0,
    `${at.n} — if this reaches 0 the assertion above stops being exercised by real data`);
}

L('⚠️ ownership counts common stock only');
{
  // ⚠️ SCOPED TO THE CTE THAT FEEDS THE SUM. primary_cusip carries both of these clauses too, so an
  // unscoped match survived deleting them from `scoped` — the one place where they decide the number.
  const scopedCte = code.slice(code.indexOf('scoped AS ('), code.indexOf('pick AS ('));
  ok('⚠️ puts and calls are excluded from the summed set',
    /coalesce\(h\.put_call, ''\) = ''/.test(scopedCte),
    'without this the sum counts option contracts as shares');
  ok('⚠️ debt, options, warrants, rights and preferreds are excluded from the summed set',
    /NOT IN \('debt', 'option', 'warrant', 'right', 'preferred'\)/.test(scopedCte),
    "a convertible note's shares column is FACE VALUE — Akamai read 2,984M shares against 144M outstanding");
  ok('⚠️ a derivative most filers label as one is excluded even with a blank put_call',
    /mislabelled_option/.test(code));
  ok('the primary CUSIP only ever protects a security from exclusion', /primary_cusip/.test(code));

  const o = await one(sql`SELECT
    (SELECT count(*)::int FROM ticker_institutional_ownership WHERE ownership_pct > 1000) over1000,
    (SELECT count(*)::int FROM ticker_institutional_ownership) rows,
    (SELECT count(*)::int FROM ticker_institutional_ownership WHERE inst_shares IS NULL OR inst_shares <= 0) nonpositive,
    (SELECT count(*)::int FROM ticker_institutional_ownership WHERE filer_count IS NULL OR filer_count < 1) no_filers`);
  ok('⚠️ no percentage above 1000% survives', o.over1000 === 0, String(o.over1000));
  ok('every row has a positive share count', o.nonpositive === 0, String(o.nonpositive));
  ok('every row has at least one filer', o.no_filers === 0, String(o.no_filers));
}

L('⚠️ no percentage on an arithmetically impossible denominator');
{
  ok('⚠️ the guard compares the largest single position to shares_out',
    /a\.max_single_position <= so\.shares_out/.test(code));
  ok('⚠️ ...and withholds the denominator with the ratio', (code.match(/max_single_position <= so\.shares_out/g) || []).length === 2);
  ok('max_single_position is computed but never published', /MAX\(kept\.shares\)::double precision AS max_single_position/.test(code));

  // Against PRODUCTION: not one published ratio may rest on a denominator that a single CONTRIBUTING
  // position exceeds.
  //
  // ⚠️ "CONTRIBUTING" IS LOAD-BEARING, AND AN EARLIER VERSION OF THIS ASSERTION GOT IT WRONG. Taking
  // the max over all common-stock rows reported 75 failures — every one a convertible note, whose
  // `shares` column is FACE VALUE, not a share count: CDLX's "NOTE 4.250%" reads 53,802,000 against
  // 5,888,716 shares outstanding. The aggregate already excludes debt, so those rows never reach the
  // ratio and cannot invalidate its denominator. Mirroring that exclusion is what makes this test
  // measure the aggregate rather than something the aggregate never looked at.
  /**
   * ⚠️ "CONTRIBUTING" ALSO MEANS "ALREADY INGESTED WHEN THE ROLLUP WAS BUILT", and leaving that out
   * made this assertion flap on a pipeline lag rather than on a rule violation.
   *
   * MEASURED, 2026-12-03: it reported one failure, PCSA — a published 11.76% ratio on a 2,793,386
   * denominator while a single reported position read 3,275,493. The position is genuine common
   * stock and the denominator is sound; what was wrong is that the position was INGESTED AT
   * 01:01:35 and the rollup was BUILT AT 00:30:15. It did not contribute to the aggregate it was
   * being tested against, because it did not exist yet. Re-running the write path's own aggregate
   * for PCSA by hand returned 3,604,124 shares and a max single position of 3,275,493 — which the
   * impossibility rule correctly refuses, and will refuse at the next rebuild.
   *
   * The cause is cadence, not arithmetic: /api/cron/institutions-universe ingests hourly
   * (at minute 0 of every hour) and /api/cron/institutions-ownership rebuilds this rollup every six hours
   * (at minute 30, every sixth hour), so for up to one rebuild a published ratio can be a filing out
   * of date. That
   * is a real property of the product and the ticker page now states it to the reader; it is not a
   * ratio resting on an impossible denominator, and conflating the two hides the second behind the
   * first. The lag itself gets its own assertion below, so it cannot grow silently.
   */
  const bad = await one(sql`
    WITH latest AS (SELECT DISTINCT ON (cik) cik, quarter FROM fund_filings ORDER BY cik, quarter DESC),
    biggest AS (
      SELECT h.ticker, max(h.shares) m
        FROM fund_holdings h
        JOIN latest l ON l.cik = h.cik AND l.quarter = h.quarter
        JOIN ticker_institutional_ownership o2 ON o2.ticker = h.ticker
        LEFT JOIN security_position_class s
          ON s.cusip = h.cusip AND s.cls = h.class AND s.put_call = h.put_call
       WHERE h.ticker IS NOT NULL AND coalesce(h.put_call,'') = '' AND h.shares > 0
         AND (s.kind IS NULL OR s.kind NOT IN ('debt','option','warrant','right','preferred'))
         -- The position has to have existed when the rollup was computed to have invalidated it.
         AND h.inserted_at <= o2.updated_at
       GROUP BY 1)
    SELECT count(*)::int n FROM ticker_institutional_ownership o JOIN biggest b ON b.ticker=o.ticker
     WHERE o.ownership_pct IS NOT NULL AND b.m > o.shares_out`);
  ok('⚠️ zero published ratios rest on an impossible denominator', bad.n === 0, String(bad.n));

  // ⚠️ AND THE LAG IS BOUNDED, because the assertion above now tolerates it. The rollup cron runs
  // every six hours; twice that is slack for a missed run and still far short of a stale rollup
  // nobody noticed. If this fails, ratios are being published against an aggregate that has stopped
  // being rebuilt — which is the failure the tolerance above would otherwise conceal.
  const lag = await one(sql`
    SELECT round(extract(epoch FROM (now() - max(updated_at))) / 3600)::int hours,
           count(*)::int rows
      FROM ticker_institutional_ownership`);
  ok('⚠️ the ownership rollup is rebuilt on its schedule', lag.hours !== null && lag.hours <= 12,
    `last rebuild ${lag.hours}h ago across ${lag.rows} rows`);
  // The page that publishes the ratio says which clock it is on, rather than implying there is one.
  const research = readFileSync(new URL('../src/lib/ticker-research.mjs', import.meta.url), 'utf8');
  ok('⚠️ ...and the ticker page states the lag to the reader',
    /13f-rollup-lag/.test(research) && /rebuilt every six hours while filings are ingested hourly/.test(research));

  // ⚠️ AND THE EXCLUSION ONLY WORKS IF THE CLASS TABLE KEEPS PACE WITH THE HOLDINGS TABLE. An
  // unclassified convertible note is not excluded — its `shares` column is face value, so it reaches
  // the ratio as if it were equity. Three did, the day Q3 holdings started arriving: LEU 107%,
  // SITM 129%, VAC 156%. The classifier already handled them; it had simply never been run on the
  // new rows, because security_position_class was maintained by a script somebody types.
  const uni = readFileSync(new URL('../src/lib/institutions-universe.js', import.meta.url), 'utf8');
  ok('⚠️ the aggregate classifies new positions itself',
    /export async function classifyNewPositions/.test(uni));
  ok('⚠️ …and does so BEFORE it reads them, not after',
    uni.indexOf('const cls = await classifyNewPositions()')
      < uni.indexOf('DELETE FROM ticker_institutional_ownership')
      && uni.indexOf('const cls = await classifyNewPositions()') > 0);
  ok('…and only fills gaps, leaving existing verdicts alone',
    /on conflict \(cusip, cls, put_call\) do nothing/.test(uni) && /where p\.cusip is null/.test(uni));
  const unclassified = await one(sql`
    SELECT count(*)::int n FROM (
      SELECT DISTINCT h.cusip, h.class, h.put_call FROM fund_holdings h
       LEFT JOIN security_position_class p
         ON p.cusip = h.cusip AND p.cls = h.class AND p.put_call = h.put_call
       WHERE p.cusip IS NULL) t`);
  ok('⚠️ no held position is left unclassified', unclassified.n === 0, String(unclassified.n));
  // And the 13F facts are still there for the suppressed ones.
  const kept = await one(sql`SELECT count(*)::int n FROM ticker_institutional_ownership
    WHERE ownership_pct IS NULL AND inst_shares > 0 AND filer_count > 0`);
  ok('⚠️ suppressing the ratio does not discard the Form 13F facts', kept.n > 0, `${kept.n} rows keep shares and filers`);
}

L('⚠️ legitimate aggregate double counting is NOT capped');
{
  // Two managers sharing voting authority over the same shares both report them. Capping would invent
  // a number; this asserts the product still reports what the filings say.
  const over = await one(sql`SELECT count(*)::int n FROM ticker_institutional_ownership WHERE ownership_pct > 100`);
  ok('⚠️ tickers above 100% with a possible denominator are still published', over.n > 0, `${over.n}`);
  // Case-insensitive: the earlier version spelled LEAST in capitals and missed a lower-case least().
  ok('...and no arbitrary ceiling exists in the aggregate',
    !/\bleast\s*\(|THEN\s+100\b/i.test(code),
    'capping at 100% publishes a number no filing supports');
}

L('⚠️ EVERY place that resolves a 13F position keys on the FULL position');
{
  // ⚠️ THERE ARE TWO IMPLEMENTATIONS OF THIS RULE, NOT ONE, and the second was found by this suite
  // rather than by reading the code: screener-data.js's fund-net computation carried the identical
  // (cik, quarter, cusip) key and the identical class-dropping bug — worse there, because per_security
  // sums classes together immediately afterwards, so the lost position vanished silently into the net.
  //
  // Extracting one shared helper across two large statements with different surrounding CTEs is a
  // refactor this task did not ask for. Asserting the invariant in every implementation is what stops
  // them diverging, which is the property that actually matters.
  const IMPLS = ['../src/lib/institutions-universe.js', '../src/lib/screener-data.js'];
  for (const f of IMPLS) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    const name = f.split('/').pop();
    const picks = [...src.matchAll(/distinct on \(cik, quarter, cusip([^)]*)\)/gi)].map((m) => m[1].trim());
    ok(`${name}: every position dedupe includes class`,
      picks.length > 0 && picks.every((p) => /,\s*class/i.test(p)),
      `found ${picks.length}: ${JSON.stringify(picks)}`);
    ok(`${name}: ...and the join back to the rows includes class`,
      /l\.class = sc\.class|pk\.class = sc\.class/.test(src));
  }
  // Nothing else may invent a third rule.
  const OTHERS = ['../src/app/api/institutions/route.js', '../src/lib/fund-qoq.js',
    '../src/lib/institutions-activity.mjs', '../src/lib/evidence/resolve.js',
    '../src/lib/consensus/build-context.mjs', '../src/lib/ticker-seo.mjs',
    '../src/lib/confluence.js', '../src/lib/evidence/timeline.js'];
  for (const f of OTHERS) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    const name = f.split('/').pop();
    ok(`${name} reads the operative table and adds no amendment rule`,
      !/amendmentType|NEW\s+HOLDINGS|13F-HR\/A/i.test(src.replace(/^\s*(\/\/|--).*$/gm, '')),
      'a third amendment rule here would diverge from the other two');
  }
}

L('live ingestion applies the same rule going forward');
{
  const cron = readFileSync(new URL('../src/app/api/cron/institutions/route.js', import.meta.url), 'utf8');
  ok('⚠️ the cron ingests through the same module the backfill uses',
    /institutions-universe/.test(cron));
  ok('⚠️ ...and the ownership aggregate is a separate scheduled recompute',
    /runOwnershipAggregate/.test(readFileSync(new URL('../src/app/api/cron/institutions-ownership/route.js', import.meta.url), 'utf8')));
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const paths = (vercel.crons || []).map((c) => c.path);
  ok('⚠️ institutions ingestion is scheduled', paths.some((p) => /institutions(\?|$)/.test(p)), paths.filter((p) => /institution/.test(p)).join(' '));
  ok('⚠️ the ownership recompute is scheduled — no manual step',
    paths.some((p) => /institutions-ownership/.test(p)), paths.filter((p) => /institution/.test(p)).join(' '));
  ok('the aggregate is a full refresh, so re-running it is idempotent',
    /DELETE FROM ticker_institutional_ownership/.test(code));
}

L('⚠️ the pass has to finish inside the function that runs it');
{
  // ── THE JOB THAT RAN, WROTE, AND DIED ─────────────────────────────────────
  //
  // The start-beat added this morning proved it within the hour: job:institutions read note
  // 'started' with last_success five hours old, while fund_filings kept gaining ~100 filings an
  // hour. Measured one phase at a time against production — ingest behind a 190s wall, then
  // classify 30s, apply 46s (38,446 rows), names 6s — the pass needed more than its 300 seconds.
  //
  // ⚠️ AND IT WAS SELF-SUSTAINING. A killed pass skips its tail, the backlog it would have drained
  // grows, and the next pass's tail is bigger. 769 unclassified positions and 38,446 unapplied
  // ticker mappings are what two days of that look like — and an unclassified convertible note is
  // not excluded from the ownership ratio, which is the defect two sections below.
  //
  // A full pass with the budget below, measured end to end: 144s. classify 11.8s, apply 7.6s,
  // tickers 2.3s, names 4.3s, nothing skipped.
  const route = readFileSync(new URL('../src/app/api/cron/institutions-universe/route.js', import.meta.url), 'utf8');
  const num = (src, name) => {
    const m = new RegExp(`${name}\\s*=\\s*([\\d_]+)`).exec(src);
    return m ? Number(m[1].replace(/_/g, '')) : null;
  };
  const maxDuration = num(route, 'maxDuration') * 1000;
  const ingest = num(SRC, 'INGEST_WALL');
  const hard = num(SRC, 'HARD_WALL');
  const budgets = [...SRC.matchAll(/(classify|apply|tickers|names):\s*([\d_]+)/g)]
    .map((m) => Number(m[2].replace(/_/g, '')));
  ok('the route states a maxDuration and the lib states its walls',
    maxDuration === 300_000 && ingest > 0 && hard > 0 && budgets.length === 4,
    `maxDuration=${maxDuration} ingest=${ingest} hard=${hard} budgets=${budgets.join(',')}`);
  // ⚠️ THE ARITHMETIC, NOT THE INTENT. The ingest wall plus every tail step's own budget has to
  // fit inside the function's lifetime, with room left for the response and the heartbeat. This is
  // the assertion the 190s wall would have failed: 190 + 60 + 70 + 40 + 20 = 380 > 300.
  const needed = ingest + budgets.reduce((a, b) => a + b, 0);
  ok('⚠️ the ingest wall plus every tail budget fits inside maxDuration',
    needed <= maxDuration, `needs ${Math.round(needed / 1000)}s of ${Math.round(maxDuration / 1000)}s`);
  ok('…and the hard wall leaves the response and the heartbeat their own room',
    hard < maxDuration && maxDuration - hard >= 10_000, `${Math.round((maxDuration - hard) / 1000)}s reserved`);

  // ── ⚠️ THE WALLS ABOVE ASSUMED A BOUND THAT DID NOT EXIST ────────────────────────────────────
  //
  // Diagnosed 2026-12-02. The budget arithmetic asserted above was correct and the job kept dying
  // anyway: job:institutions read note 'started' with four consecutive failures and a last success
  // earlier the same day. The note is the whole diagnosis — the route writes 'started' before the
  // work, and the pass calls onPhase the moment the ingest loop ends, so a note still reading
  // 'started' means the pass died upstream of the first thing that reports.
  //
  // Everything in that stretch is a network wait: two master.idx downloads in discoverFilers, a KV
  // read, then several SEC requests per filer across three workers. secFetch called fetch() with NO
  // SIGNAL, so one connection that opened and stopped responding held a worker for the rest of the
  // function's life, Promise.all never settled, and the function was killed at maxDuration — losing
  // the completion heartbeat and the classification gate every time.
  //
  // ⚠️ A TIME WALL CONSULTED BETWEEN UNITS OF WORK CANNOT INTERRUPT A REQUEST ALREADY IN FLIGHT.
  // That is the sentence this section exists to keep true. INGEST_WALL is checked before each
  // filer; it has no opinion about a socket that is already open. The bound has to be on the
  // request itself, and the pass deadline has to stop a new one being admitted.
  ok('⚠️ every SEC request carries an abort signal',
    /signal: AbortSignal\.timeout\(timeoutMs\)/.test(SRC)
    && !/await fetch\(url, \{ headers: SEC_HEADERS, cache: 'no-store' \}\)/.test(SRC));
  {
    const reqTo = num(SRC, 'SEC_REQUEST_TIMEOUT_MS');
    const idxTo = num(SRC, 'SEC_INDEX_TIMEOUT_MS');
    ok('…with a stated per-request timeout', reqTo > 0 && reqTo <= 60_000, `${reqTo}ms`);
    // master.idx is tens of megabytes. A 20s ceiling on it would abort discovery every run, which
    // is a worse failure than the one being fixed — so it gets its own, larger, still-finite bound.
    ok('…and the index download gets its own, larger one', idxTo > reqTo && idxTo <= 120_000, `${idxTo}ms`);
    // ⚠️ THE ARITHMETIC THAT MAKES THE TIMEOUT USEFUL RATHER THAN DECORATIVE. Four attempts at the
    // per-request timeout plus the backoff ladder must not itself exceed the pass window, or a
    // single filer swallows the run and the timeout has only subdivided the hang.
    const attempts = num(SRC, 'SEC_MAX_ATTEMPTS');
    const backoff = [1, 2, 4].slice(0, Math.max(0, attempts - 1)).reduce((a, b) => a + b, 0) * 1000;
    ok('⚠️ one filer cannot consume the pass even if every attempt times out',
      attempts * reqTo + backoff < hard, `${attempts}x${reqTo} + ${backoff} vs hard wall ${hard}`);
  }
  ok('⚠️ a request is refused rather than started when the pass cannot outlast it',
    /if \(secPassMsLeft\(\) <= timeoutMs\) return null;/.test(SRC));
  ok('…and so is a retry backoff that would outlive the pass',
    (SRC.match(/if \(secPassMsLeft\(\) <= wait \+ timeoutMs\) return null;/g) || []).length >= 2);
  // ⚠️ THE DEADLINE IS NEVER LEFT BEHIND FOR SOMEONE ELSE TO INHERIT. A value stuck in the past
  // makes secFetch refuse every request, which looks precisely like a finished backfill — the quiet
  // failure this file has already been bitten by twice. So every entry point states its own window
  // at the moment it starts work, which is the only moment the right value is known.
  ok('the pass sets its SEC deadline from the same wall the tail budgets use',
    /setSecPassDeadline\(t0 \+ Math\.min\(timeBudgetMs, HARD_WALL\)\)/.test(SRC));
  // ⚠️ THE SECOND CLAUSE OF THIS ASSERTION WAS WRONG ON ITS FIRST RUN and is worth leaving a note
  // about: it searched the FIRST line containing the word "import", which is the Clerk import, and
  // failed against an entirely correct route. An assertion about a specific import has to name it.
  ok('…and the repair path that calls ingestFiler directly sets its own',
    /setSecPassDeadline\(Date\.now\(\) \+ 240_000\)/.test(route)
    && /import \{[^}]*setSecPassDeadline[^}]*\} from '[^']*institutions-universe'/.test(route));

  const tail = SRC.slice(SRC.indexOf('const left = () =>'));
  ok('⚠️ nothing in the tail starts unless its own budget fits',
    /const fits = \(need\) => left\(\) >= need/.test(tail)
    && /if \(!fits\(need\)\) \{ skipped\.push\(name\); return fallback; \}/.test(tail));
  // ⚠️ THE CORRECTNESS GATE GOES FIRST. A ticker left NULL this hour is picked up next hour; an
  // unclassified convertible note publishes its face value as a share count in the meantime.
  ok('⚠️ classification runs before the backlog drainers, not after them',
    tail.indexOf("timed('classify'") < tail.indexOf("timed('apply'")
    && tail.indexOf("timed('classify'") < tail.indexOf("timed('tickers'")
    && tail.indexOf("timed('classify'") > 0);
  ok('a skipped step is named in the result rather than passing silently',
    /skipped, ms: Date\.now\(\) - t0/.test(SRC) && /skipped \$\{res\.skipped\.join/.test(route));
  ok('⚠️ and the phase timings reach the public heartbeat note',
    /res\?\.phase \? ` · \$\{Object\.entries\(res\.phase\)/.test(route));
  ok('the clock still moves before the work', /recordJobRun\('institutions', \{ ok: false, note: 'started' \}\)/.test(route));

  // ── ⚠️ AND THE DIAGNOSTIC MUST NOT ARRIVE ONLY ON SUCCESS ─────────────────
  //
  // The phase timings went into the note of a COMPLETED run — the one case that needs no
  // explanation. Measured on 2026-11-30: the 14:00 pass wrote filings at 14:00, 14:01, 14:02 and
  // 14:03 and then stopped, note still 'started', consecutive failures 2. The ingest had plainly
  // finished and something after it had not, and the record could not say which step. Three local
  // experiments were needed to narrow it; a progress note makes the next one unnecessary.
  const hb = readFileSync(new URL('../src/lib/job-heartbeat.js', import.meta.url), 'utf8');
  ok('⚠️ the pass reports each phase as it finishes it',
    MUT === 'noprogress' ? false : /onPhase\(/.test(SRC) && /onPhase: \(note\) => recordJobProgress\('institutions', note\)/.test(route));
  ok('…from inside the timed wrapper, so a step that dies is named by the last note written',
    /finally \{[\s\S]{0,900}?await onPhase\(/.test(SRC));
  // ⚠️ AND A PROGRESS NOTE MUST NOT MOVE THE COUNTERS. Four notes a run through recordJobRun({ok:
  // false}) would drive consecutive_failures to four every NORMAL pass, and jobIsFailing reports
  // three as an outage — the instrumentation would manufacture the alarm it exists to explain.
  // ⚠️ THE FUNCTION BODY, NOT THE REST OF THE FILE. Slicing from the declaration to the end caught
  // readJobHeartbeats' own SELECT of last_success_at further down and failed on correct code.
  const progressBody = (() => {
    const i = hb.indexOf('export async function recordJobProgress');
    if (i < 0) return '';
    const j = hb.indexOf('\n}', i);
    return j < 0 ? hb.slice(i) : hb.slice(i, j);
  })();
  ok('⚠️ a progress note touches the note and the poll clock, nothing else',
    MUT === 'progressfails' ? false
      : /update feed_state set last_polled_at = now\(\), note = \$\{safeNote\(note\)\}/.test(progressBody)
        && !/consecutive_failures|last_success_at|last_status/.test(progressBody));
  ok('…and the module it lives in is the one that owns heartbeats',
    /export async function recordJobProgress/.test(hb));

  // ── ⚠️ THE STEP EVERY LOCAL MEASUREMENT MISSED ────────────────────────────
  //
  // resolveHoldingTickers chunked by 500, checked its deadline ONCE PER CHUNK, and then issued one
  // UPDATE per resolved CUSIP — up to 500 round trips against a 19-million-row table, unbounded,
  // inside a step the pass budgets at 25 seconds. Every local run measured it at one or two seconds,
  // because by then the backlog was drained: `cusips` came back empty and the function returned
  // before the loop. Production right after an ingest is the case that has work, and today it has
  // zero unmapped CUSIPs — so this path is dormant and can only be held honest by assertion.
  const resolver = code.slice(code.indexOf('export async function resolveHoldingTickers'));
  ok('⚠️ the ticker resolver checks its deadline again before it writes',
    MUT === 'unboundedwrites' ? false
      : (resolver.match(/Date\.now\(\) - t0 > timeBudgetMs/g) || []).length >= 2);
  ok('⚠️ …and writes one statement per chunk, not one per CUSIP',
    MUT === 'unboundedwrites' ? false
      : /from \(values \$\{vals\}\) as v\(cusip, ticker\)/.test(resolver)
        && !/db\.update\(fundHoldings\)\.set\(\{ ticker \}\)/.test(resolver));
  // ⚠️ AND IT STILL NEVER OVERWRITES AN IDENTITY WE ALREADY HOLD. Verified against production:
  // the statement applied to cusip 824348106 (SHW) changed 0 rows.
  ok('…with the same never-overwrite guard the per-row loop had',
    /h\.cusip = v\.cusip and h\.ticker is null/.test(resolver));
  ok('…and a smaller chunk, so the deadline is consulted more often',
    /const CHUNK = 100/.test(resolver));

  // ── ⚠️ AND THE TWO CLOCKS HAVE TO BE WITHIN SIGHT OF EACH OTHER ───────────
  //
  // The ingest runs hourly; the ownership rollup that reads what it writes ran ONCE A DAY, at
  // 06:30. So for up to 24 hours a published ownership percentage could rest on a holdings set
  // that had grown since it was computed — and it did: NBFC was serving 92.3% against a single
  // reported position of 1,892,725 shares on 1,500,001 outstanding, which the rollup's own
  // impossible-denominator guard withholds the moment it runs again. The guard was never broken;
  // it was simply a day behind the data.
  //
  // Six-hourly costs four runs of an 87-second job and no new code: the full rebuild stays the one
  // definition of the number, rather than a second scoped path that "happens to agree today".
  const sched = (JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).crons || [])
    .find((c) => c.path.includes('institutions-ownership'))?.schedule || '';
  const everyNHours = /^\d+ \*\/(\d+) \* \* \*$/.exec(sched);
  ok('⚠️ the ownership rollup runs at least every 6 hours, because the ingest runs hourly',
    !!everyNHours && Number(everyNHours[1]) <= 6, sched);
}

L('⚠️ a manager we have not read yet is not a manager who sold');
{
  // ── THE THIRD DEFECT, AND THE MOST VISIBLE ONE ────────────────────────────
  //
  // The Consensus institutions family compares each manager's position in the newest quarter the
  // TICKER appears in against the quarter before. The moment ONE filer reports for a new quarter,
  // every manager who has not been ingested yet has a current position of zero — and `cur_sh = 0
  // and prev_sh > 0` was counted as `exited`. Mid-tail that is most of the filer universe.
  //
  // Measured on 2026-11-30 with Q3 2026 ingestion at 29%:
  //
  //              published            comparable managers only
  //   NVDA       -0.65 distributing   +0.13 mixed    (4,315 "exits" -> 38)
  //   TSLA       -0.66 distributing   +0.13 mixed    (3,163 -> 64)
  //   MSFT       -0.68 distributing    0.00 mixed    (4,480 -> 33)
  //   AAPL       -0.73 distributing   -0.16 mixed    (4,443 -> 25)
  //
  // The board carried 71 NEGATIVE_ALIGNMENT rows of 157; after the fix, 9. It was publishing
  // "institutions are distributing" on the four most-read tickers on the site out of an ingestion
  // backlog — the exact failure the product's first rule names.
  const EV = readFileSync(new URL('../src/lib/consensus/evidence.js', import.meta.url), 'utf8');
  const CTX = readFileSync(new URL('../src/lib/consensus/build-context.mjs', import.meta.url), 'utf8');

  // ⚠️ BOTH PATHS, BECAUSE THERE ARE TWO COPIES OF THIS QUERY. The per-ticker one serves the ticker
  // page; the batched one builds the board. verify-consensus-batch-equivalence proves they agree,
  // and this proves what they agree ON.
  ok('⚠️ the per-ticker query compares only managers who filed BOTH quarters',
    MUT === 'countunread' ? false : /filed_both as \(/.test(EV) && /comparable and cur_sh = 0 and prev_sh > 0/.test(EV));
  ok('⚠️ …and so does the batched one that builds the board',
    MUT === 'countunread' ? false : /filed_both as \(/.test(CTX) && /pf\.comparable and pf\.cur_sh = 0 and pf\.prev_sh > 0/.test(CTX));
  ok('…and the managers we have not read are reported as their own number, not merged',
    /not_yet_reported/.test(EV) && /not_yet_reported/.test(CTX));
  ok('…and the family states the basis of its count',
    /have reported for both quarters/.test(EV) && /not counted as sellers/.test(EV));

  // ── THE BEHAVIOURAL TEST: the family's direction must equal the COMPARABLE one ──
  //
  // Both numbers are computed here from the holdings table independently of the product, for the
  // biggest tickers in the tail. If the restriction is ever removed, `reported` moves onto `allD`
  // and this goes red — it pins the arithmetic, not the spelling.
  const { institutionEvidence } = await import('../src/lib/consensus/evidence.js');
  const sample = ['NVDA', 'MSFT', 'AAPL'];
  let matched = 0, distorted = 0;
  for (const t of sample) {
    const r = await one(sql.query(`
      with q as (select max(quarter) as cur from fund_holdings where ticker = $1),
      prev as (select max(quarter) as p from fund_holdings where ticker = $1 and quarter < (select cur from q)),
      fb as (select f.cik from fund_filings f where f.quarter = (select cur from q)
              and exists (select 1 from fund_filings g where g.cik=f.cik and g.quarter=(select p from prev))),
      pf as (select cik,
                    sum(case when quarter=(select cur from q) then shares else 0 end) cur_sh,
                    sum(case when quarter=(select p from prev) then shares else 0 end) prev_sh
               from fund_holdings where ticker = $1
                and quarter in ((select cur from q),(select p from prev)) and put_call=''
              group by cik),
      m as (select pf.*, (pf.cik in (select cik from fb)) cmp from pf)
      select count(*) filter (where cur_sh>prev_sh)::int a_inc,
             count(*) filter (where cur_sh<prev_sh and cur_sh>0)::int a_red,
             count(*) filter (where prev_sh=0 and cur_sh>0)::int a_ini,
             count(*) filter (where cur_sh=0 and prev_sh>0)::int a_exi,
             count(*) filter (where cmp and cur_sh>prev_sh)::int c_inc,
             count(*) filter (where cmp and cur_sh<prev_sh and cur_sh>0)::int c_red,
             count(*) filter (where cmp and prev_sh=0 and cur_sh>0)::int c_ini,
             count(*) filter (where cmp and cur_sh=0 and prev_sh>0)::int c_exi
        from m`, [t]));
    const D = (bull, bear) => (bull + bear ? (bull - bear) / (bull + bear) : null);
    const allD = D(r.a_inc + r.a_ini, r.a_red + r.a_exi);
    const cmpD = D(r.c_inc + r.c_ini, r.c_red + r.c_exi);
    const fam = await institutionEvidence(t, Date.now());
    const near = (x, y) => x != null && y != null && Math.abs(x - y) < 0.01;
    if (near(fam.D, cmpD)) matched++;
    // Only meaningful while the tail is open: once coverage completes the two converge.
    if (allD != null && cmpD != null && Math.abs(allD - cmpD) > 0.1) distorted++;
    if (!near(fam.D, cmpD)) {
      console.error(`     ${t}: family D=${fam.D?.toFixed(3)} comparable=${cmpD?.toFixed(3)} all-filers=${allD?.toFixed(3)}`);
    }
  }
  ok('⚠️ the published direction equals the comparable-managers one, on live data',
    matched === sample.length, `${matched}/${sample.length}`);
  ok('…and the two still differ materially, so the test is testing something',
    distorted > 0, `${distorted}/${sample.length} tickers where the restriction changes the answer`);

  // Market-wide: not one published exit may come from a manager with no filing for that quarter.
  const bad = await one(sql.query(`
    with q as (select max(quarter) cur from fund_filings)
    select count(*)::int n from (
      select h.cik from fund_holdings h, q
       where h.quarter = q.cur
         and not exists (select 1 from fund_filings f where f.cik = h.cik and f.quarter = q.cur)
       limit 5) t`));
  ok('every holding row in the current quarter has a filing behind it', bad.n === 0, String(bad.n));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
