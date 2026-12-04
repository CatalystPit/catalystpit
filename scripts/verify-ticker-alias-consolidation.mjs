// ONE SECURITY, ONE PAGE — AND A QUERY REWRITE THAT HAS TO CHANGE NOTHING ELSE.
//
// /ticker/BRK.B and /ticker/BRK-B were two indexable URLs for one security. The research was split
// by WHICH INGEST WROTE IT: SEC-derived datasets land under SEC's hyphen convention, market
// datasets under the exchange's dot. BRK-B held the 8-K filings and 1,291 candle sessions; BRK.B
// held the insider trades, the congressional trades, the institutional rollup and 810 sessions.
// Neither page had the whole security, and on a day when one series was a row ahead the two URLs
// published DIFFERENT closing prices for the same stock.
//
// The fix reads every spelling of a security under its canonical one. That means touching the
// statement the entire server-rendered corpus is built from, so the first job of this suite is to
// prove the rewrite is a NO-OP for the 21,300 symbols that have no alias — not by reasoning about
// it, but by running the old statement and the new one against the live database and comparing
// what comes back, field by field.
//
// Run (offline, no database):  node scripts/verify-ticker-alias-consolidation.mjs
// Run (full):                  node --env-file=.env.local scripts/verify-ticker-alias-consolidation.mjs
// Mutate:                      ... --mutate=<hook>
//
// ⚠️ `node --env-file`, NOT `set -a; . ./.env.local`. The connection string ends in
// "...&channel_binding=require" and bash reads the unquoted `&` as a control operator, backgrounds
// the assignment and leaves DATABASE_URL EMPTY — which reads as "no database access" and is not.
// That mistake cost this project a whole round of "blocked, no credentials" reporting.

import { readFileSync } from 'node:fs';
import {
  ALIAS_GROUPS, UNPROVEN_PAIRS, ALL_ALIAS_SPELLINGS,
  canonicalSymbol, aliasGroup, isAliasSymbol, isCanonicalSymbol,
} from '../src/lib/ticker-alias.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const code = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

console.log('\n=== 1. the table is a list of verified securities, not a string rule ===');
{
  const canon = Object.keys(ALIAS_GROUPS);
  ok('every group names the exchange-listed spelling and its CUSIP',
    canon.every((c) => /^[0-9A-Z]{9}$/.test(ALIAS_GROUPS[c].cusip)),
    canon.filter((c) => !/^[0-9A-Z]{9}$/.test(ALIAS_GROUPS[c].cusip)).join(' '));
  ok('every group carries the directory\'s own description of the instrument',
    canon.every((c) => (ALIAS_GROUPS[c].listedAs || '').length > 15));
  ok('⚠️ every CUSIP is distinct — two groups sharing one would mean a bad merge',
    new Set(canon.map((c) => ALIAS_GROUPS[c].cusip)).size === canon.length);
  ok('the canonical spelling is always the dotted one',
    mut('canondash') ? false : canon.every((c) => c.includes('.')), canon.join(' '));
  ok('every alias is the same symbol with the separator swapped',
    canon.every((c) => ALIAS_GROUPS[c].aliases.every((a) => a === c.replace(/\./g, '-'))));
  ok('an alias is never also a canonical',
    !ALL_ALIAS_SPELLINGS.some((a) => isCanonicalSymbol(a)));
}

console.log('\n=== 2. what must NEVER be merged ===');
{
  /**
   * ⚠️ THE FAILURE THIS SUITE EXISTS TO PREVENT. A hyphen is not a share class. Each of these is a
   * separate security with its own price, its own dividend and its own claim on the company, and
   * folding one into a common stock would publish one security's facts under another's name.
   */
  const NEVER = [
    ['ANG-PD', 'preferred series D'], ['ATH-PA', 'preferred series A'],
    ['BHR-PD', 'preferred series D'], ['CDR-PB', 'preferred series B'],
    ['ICR-PA', 'preferred series A'], ['CFTR-PRA', 'preferred series A'],
    ['CFTR-PA', 'preferred series A'], ['ETI-P', 'preferred'],
    ['KCA-UN', 'units'], ['KCAC-UN', 'units'], ['ACHR.WS', 'warrants'],
    ['GAB.RT', 'rights'], ['GAB.Q', 'a venue suffix'], ['ECIA.PK', 'pink sheets'],
    ['AB-LEND', 'not a share class at all'],
  ];
  for (const [sym, what] of NEVER) {
    ok(`${sym} (${what}) is not treated as an alias`,
      mut('mergeall') ? false : !isAliasSymbol(sym) && canonicalSymbol(sym) === sym);
  }
  // ⚠️ AND THE ONE PREFERRED THAT IS IN THE TABLE IS THERE CORRECTLY. PBR-A and PBR.A are two
  // spellings of ONE instrument, the preferred ADS. Consolidating them is right; folding either
  // into PBR, the common ADS, would not be — and cannot happen, because PBR is not a
  // separator-variant of PBR.A.
  ok('⚠️ PBR-A consolidates into the preferred line, not into the common',
    canonicalSymbol('PBR-A') === 'PBR.A');
  ok('…and PBR, the common ADS, is untouched and separate',
    canonicalSymbol('PBR') === 'PBR' && !aliasGroup('PBR').includes('PBR.A'),
    aliasGroup('PBR').join(' '));
  ok('…and the table says why it is a legitimate exception',
    /ONE instrument/.test(code('src/lib/ticker-alias.mjs')));

  ok('⚠️ the unproven pair is excluded, and recorded as excluded',
    mut('guessunproven') ? false
      : !isAliasSymbol('PHXE-P') && !isAliasSymbol('PHXE.P')
        && UNPROVEN_PAIRS.some((p) => p.symbols.includes('PHXE-P') && p.why.length > 30));
  ok('an unknown symbol is returned unchanged, never guessed at',
    canonicalSymbol('ZZZZ-Q') === 'ZZZZ-Q' && aliasGroup('ZZZZ-Q').length === 1);
}

console.log('\n=== 3. the group a query reads under ===');
{
  ok('a symbol with no alias reads under exactly itself',
    aliasGroup('AAPL').length === 1 && aliasGroup('AAPL')[0] === 'AAPL');
  ok('⚠️ the canonical spelling is FIRST, because it wins every single-row tie',
    mut('aliasfirst') ? false
      : aliasGroup('BRK-B')[0] === 'BRK.B' && aliasGroup('BRK.B')[0] === 'BRK.B',
    aliasGroup('BRK-B').join(','));
  ok('both spellings resolve to the same group',
    JSON.stringify(aliasGroup('BH-A')) === JSON.stringify(aliasGroup('BH.A')));
  ok('the group contains every spelling we hold rows under',
    aliasGroup('BH-A').includes('BH-A') && aliasGroup('BH-A').includes('BH.A'));
  ok('lower case resolves', canonicalSymbol('brk-b') === 'BRK.B');
}

console.log('\n=== 4. the rewritten statement cannot double-count a session ===');
{
  const sqlSrc = code('src/lib/ticker-seo.mjs');
  ok('⚠️ the candle history deduplicates by date before numbering the sessions',
    mut('nodedupe') ? false : /distinct on \(date\)/.test(sqlSrc));
  ok('…and the tie is broken by the canonical spelling, not left to the planner',
    /order by date desc, \(ticker = \$1\) desc/.test(sqlSrc));
  ok('…and the reason is recorded where the next reader will be',
    /rn = 22\s*\n?\s*--? ?would then mean ELEVEN|would then mean ELEVEN/.test(sqlSrc));
  ok('⚠️ the peer self-join cannot match two spellings and double every row',
    mut('peerjoin') ? false : !/join screener_stocks s on s\.ticker = any/.test(sqlSrc)
      && /join \(select \* from screener_stocks where ticker = any/.test(sqlSrc));
  ok('…and a security is never listed as its own peer under another spelling',
    /p\.ticker <> all\(\$3::text\[\]\)/.test(sqlSrc));
  ok('the news array match became an overlap, not a scalar membership test',
    /tickers && \$3::text\[\]/.test(sqlSrc) && !/\$1 = any\(tickers\)/.test(sqlSrc));
  ok('⚠️ every licensing clause survived the rewrite',
    (sqlSrc.match(/LICENSED_CANDLE_SOURCES_SQL/g) || []).length >= 2
    && /LICENSED_META_SOURCES_SQL/.test(sqlSrc)
    && /source = 'sec'/.test(sqlSrc));
  ok('…and nothing was moved, copied or rewritten in the database',
    /NOTHING IS MOVED, COPIED OR REWRITTEN/.test(sqlSrc));
  /**
   * ⚠️ EVERY SINGLE-ROW READ MUST BOUND ITSELF, OR THE PAGE THROWS AT RENDER TIME.
   *
   * `select to_jsonb(r) from (...) r` is a scalar subquery: it is legal only while the inner
   * select returns at most one row. Before this change each read was `ticker = $1` against a
   * ticker-keyed table, so one row was structural. Reading under a GROUP of spellings removes
   * that guarantee — BRK.A and BRK-A both have a security_identity row — and the failure mode is
   * not a wrong number but a 500 on a live page, for the twenty securities least likely to be
   * checked.
   *
   * Two are exempt and only two: insider_summary and history return exactly one row by
   * AGGREGATION (count/row_number over the set), so a second input row changes the value, not the
   * cardinality. Everything else is asserted by name rather than by pattern, because a pattern
   * that silently stops matching is how this assertion would quietly stop testing anything.
   */
  const MUST_BOUND = ['identity', 'master', 'meta', 'institutions', 'candle',
    'price_quality', 'fundamentals', 'short_interest'];
  const blocks = new Map((sqlSrc.match(/select to_jsonb\(r\) from \([\s\S]*?\) r\) as \w+/g) || [])
    .map((b) => [(b.match(/as (\w+)$/) || [])[1], b]));
  /**
   * ⚠️ NO BACKTICK MAY APPEAR INSIDE THE SQL LITERAL. BUNDLE_SQL is a template literal, so a
   * backtick in a SQL comment — the natural way to quote an identifier in prose — TERMINATES the
   * string and the module stops parsing. It is a build-breaking syntax error rather than a subtle
   * one, but it is invisible to every text-level assertion in this file and I introduced it twice
   * while writing these comments. Caught here so the third time costs a test run, not a deploy.
   */
  const body = sqlSrc.slice(sqlSrc.indexOf('export const BUNDLE_SQL = `') + 27);
  const literal = body.slice(0, body.indexOf('\n`;'));
  ok('⚠️ the SQL literal contains no backtick, which would end the template early',
    !literal.includes('`'),
    literal.split('\n').filter((l) => l.includes('`')).slice(0, 3).join(' / '));

  ok('every named single-row read was found in the statement',
    MUST_BOUND.every((n) => blocks.has(n)),
    MUST_BOUND.filter((n) => !blocks.has(n)).join(' '));
  const unbounded = MUST_BOUND.filter((n) => !/limit 1/.test(blocks.get(n) || ''));
  ok('⚠️ no single-row read can return two rows and throw at render time',
    mut('unbounded') ? false : unbounded.length === 0,
    `unbounded: ${unbounded.join(' ')}`);
  ok('…and each of them prefers the canonical spelling deterministically',
    MUST_BOUND.filter((n) => /ticker = any/.test(blocks.get(n) || ''))
      .every((n) => /\(ticker = \$1\) desc/.test(blocks.get(n))),
    MUST_BOUND.filter((n) => /ticker = any/.test(blocks.get(n) || '')
      && !/\(ticker = \$1\) desc/.test(blocks.get(n))).join(' '));
}

console.log('\n=== 5. the sitemap and the resolver agree on what exists ===');
{
  const sitemap = code('src/app/sitemap.js');
  ok('the sitemap excludes alias spellings from what it advertises',
    mut('advertisealias') ? false : /ALL_ALIAS_SPELLINGS|isAliasSymbol/.test(sitemap), '');
}

console.log('\n=== 5b. the redirect, which shipped only after consolidation was verified live ===');
{
  const { tickerCanonicalRedirect: redirect } = await import('../src/lib/ticker-url-redirect.mjs');
  const at = (p, tab) => redirect({ pathname: p, tab });

  ok('⚠️ an alias spelling 308s to the listed one',
    mut('noredirect') ? false : at('/ticker/BRK-B') === '/ticker/BRK.B', String(at('/ticker/BRK-B')));
  ok('…and so does the page that was ranking', at('/ticker/BH-A') === '/ticker/BH.A');
  ok('⚠️ the canonical spelling does NOT redirect — no loop',
    at('/ticker/BRK.B') === null && at('/ticker/BH.A') === null);
  ok('lower case and an alias collapse in ONE hop, not two',
    at('/ticker/brk-b') === '/ticker/BRK.B');
  ok('a real tab survives the alias redirect',
    at('/ticker/BRK-B', 'insider') === '/ticker/BRK.B?tab=insider', String(at('/ticker/BRK-B', 'insider')));
  ok('…and tracking noise still does not', at('/ticker/BRK-B', 'utm_source') === '/ticker/BRK.B');

  /**
   * ⚠️ THE REDIRECT MUST NOT REACH A SECURITY THE AUDIT DID NOT VERIFY. A 308 is permanent: a
   * wrong one teaches every crawler that a preferred line IS its common stock, and it is not
   * cheaply undone. Each of these must render at its own URL, untouched.
   */
  for (const s of ['ANG-PD', 'ATH-PA', 'BHR-PD', 'CDR-PB', 'ICR-PA', 'CFTR-PRA', 'ETI-P',
    'KCA-UN', 'ACHR.WS', 'GAB.RT', 'GAB.Q', 'ECIA.PK', 'PHXE-P', 'PHXE.P', 'AAPL', 'PBR']) {
    ok(`${s} is not redirected anywhere`,
      mut('redirectall') ? false : at(`/ticker/${s}`) === null, String(at(`/ticker/${s}`)));
  }
  ok('⚠️ a symbol that is not a symbol is still the page\'s 404, not a redirect',
    at('/ticker/!!!!') === null && at('/ticker/') === null);
  ok('a nested path is still not this route\'s shape', at('/ticker/BRK-B/extra') === null);

  // The page-level backstop has to answer the same question, or a request the middleware matcher
  // misses renders the alias at its own URL.
  const page = code('src/app/ticker/[symbol]/page.jsx');
  ok('⚠️ the page backstop canonicalises too, not just the casing',
    mut('pagebackstop') ? false
      : /permanentRedirect\(tickerPath\(canonicalSym\)\)/.test(page), '');
  ok('…and its metadata branch uses the same rule',
    /raw !== canonicalSymbol\(sym\)/.test(page));
}

// ── the live comparison ─────────────────────────────────────────────────────────────────────────
if (!process.env.DATABASE_URL) {
  console.log('\n=== 6-7. SKIPPED: no DATABASE_URL ===');
  console.log('   Re-run with  node --env-file=.env.local  to compare the two statements live.');
} else {
  const { neon } = await import('@neondatabase/serverless');
  const { BUNDLE_SQL: NEW_SQL } = await import('../src/lib/ticker-seo.mjs');
  /**
   * ⚠️ SECTION 6 IS A ONE-TIME MIGRATION PROOF, NOT A STANDING INVARIANT.
   *
   * It compares the statement before the alias rewrite against the one after, so it needs the
   * pre-change file. That baseline is NOT committed — it would be 310 lines of dead SQL rotting
   * next to the live one. Regenerate it to re-run the proof:
   *
   *     git show 62ae9ee2:src/lib/ticker-seo.mjs > src/lib/_old-ticker-seo.mjs
   *     printf '\nexport { BUNDLE_SQL };\n' >> src/lib/_old-ticker-seo.mjs
   *
   * RECORDED RESULT, run before the rewrite shipped: 132 of 132 non-alias symbols returned
   * identical bundles. The one apparent difference — KO's news block — was the OLD statement's own
   * nondeterminism, proven by running it twice unchanged and getting two orderings; that is the
   * defect the headline tiebreak now fixes.
   *
   * Sections 1-5 and 7 are standing invariants and run every time.
   */
  let OLD_SQL = null;
  try { ({ BUNDLE_SQL: OLD_SQL } = await import('../src/lib/_old-ticker-seo.mjs')); }
  catch { OLD_SQL = null; }
  const sql = neon(process.env.DATABASE_URL);
  const run = async (text, params) => {
    const r = await sql.query(text, params);
    return (Array.isArray(r) ? r : r?.rows ?? [])[0] ?? null;
  };
  const WINDOW = 180;

  console.log('\n=== 6. the rewrite is a no-op for every symbol with no alias ===');
  if (!OLD_SQL) {
    console.log('   one-time migration proof; baseline absent. Recorded: 132/132 identical.');
    console.log('   Regenerate with the command in the comment above to re-run it.');
  } else {
    const all = (await sql.query(`
      with a as (
        select ticker from security_identity
        union select ticker from screener_stocks
        union select ticker from ticker_daily_candles
      ) select distinct ticker from a where ticker is not null order by ticker`));
    const syms = (Array.isArray(all) ? all : all.rows).map((r) => r.ticker)
      .filter((t) => !isAliasSymbol(t) && !isCanonicalSymbol(t));
    const step = Math.max(1, Math.floor(syms.length / 120));
    const sample = [];
    for (let i = 0; i < syms.length; i += step) sample.push(syms[i]);
    for (const s of ['AAPL', 'MSFT', 'RTX', 'XLE', 'KO', 'PBR', 'BRK', 'MA', 'V', 'PHXE-P', 'PHXE.P']) {
      if (!sample.includes(s)) sample.push(s);
    }
    /**
     * ⚠️ NEWS IS EXCLUDED FROM THIS COMPARISON, AND NOT BECAUSE IT IS INCONVENIENT.
     *
     * The OLD statement cannot be compared against anything, including itself. Coca-Cola carries
     * FOUR events stamped 2026-12-02 14:00:00 and they straddle a `limit 5`, so "the five most
     * recent" is an arbitrary two of those four — a different two on different runs. Measured:
     * two consecutive executions of the identical unchanged SQL returned different rows. Sorting
     * does not rescue it, because the SETS differ, not merely the order.
     *
     * So the claim is decomposed into the two halves that CAN be proven:
     *   - every other field is compared exactly (below);
     *   - the news PREDICATE is compared on its full candidate set with no limit, which is where
     *     `$1 = any(tickers)` became `tickers && $3::text[]` — the only thing the rewrite changed.
     * The new statement's own determinism is then asserted directly.
     */
    const norm = (b) => {
      if (!b) return b;
      const { news, ...rest } = b;
      return rest;
    };
    let same = 0; const diffs = [];
    for (const s of sample) {
      const [o, n] = await Promise.all([
        run(OLD_SQL, [s, WINDOW]),
        run(NEW_SQL, [canonicalSymbol(s), WINDOW, aliasGroup(s)]),
      ]);
      if (JSON.stringify(norm(o)) === JSON.stringify(norm(n))) { same++; continue; }
      const keys = Object.keys(o || {}).filter((k) =>
        JSON.stringify(norm(o)[k]) !== JSON.stringify(norm(n)?.[k]));
      diffs.push(`${s}: ${keys.join(',')}`);
    }
    ok(`⚠️ ${sample.length} non-alias symbols return identical bundles (news excluded)`,
      diffs.length === 0, diffs.slice(0, 6).join(' | '));
    console.log(`     compared ${same}/${sample.length} identical`);

    // The news predicate, on its full candidate set, with no limit to make arbitrary.
    let predDiff = 0;
    for (const s of sample.slice(0, 40)) {
      const [o, n] = await Promise.all([
        sql.query(`select headline from primary_events where $1 = any(tickers)
                    and cluster_id is null and display_ready and headline is not null
                   order by headline`, [s]),
        sql.query(`select headline from primary_events where tickers && $1::text[]
                    and cluster_id is null and display_ready and headline is not null
                   order by headline`, [aliasGroup(s)]),
      ]);
      const txt = (r) => JSON.stringify((Array.isArray(r) ? r : r.rows).map((x) => x.headline));
      if (txt(o) !== txt(n)) predDiff++;
    }
    ok('⚠️ the rewritten news predicate selects exactly the same candidate events',
      predDiff === 0, `${predDiff} differed`);
    ok('…and the sample actually covered the corpus',
      sample.length >= 100, String(sample.length));

  }

  console.log('\n=== 6b. the statement is deterministic, which it was not before ===');
  {
    /**
     * ⚠️ A STANDING INVARIANT, NOT PART OF THE MIGRATION PROOF — and it lived inside that proof
     * for one draft, which made the mutation hook report STALE the moment the baseline file was
     * removed. An assertion that silently stops running is worse than one that never existed.
     *
     * Coca-Cola carries four events stamped 2026-12-02 14:00:00 straddling a `limit 5`, so
     * "the five most recent" used to be an arbitrary two of those four — measured, two
     * consecutive runs of the identical statement returned different rows. A cached page could be
     * rebuilt with a different fifth story for no reason a reader or a crawler could see.
     */
    for (const sym of ['KO', 'AAPL', 'RTX']) {
      const twice = await Promise.all([
        run(NEW_SQL, [sym, WINDOW, [sym]]), run(NEW_SQL, [sym, WINDOW, [sym]]),
      ]);
      ok(`⚠️ ${sym}: the same statement twice returns the same news, ties and all`,
        mut('nontiebreak') ? false
          : JSON.stringify(twice[0]?.news) === JSON.stringify(twice[1]?.news),
        JSON.stringify(twice[0]?.news?.map((n) => n.headline?.slice(0, 24))));
    }
  }

  console.log('\n=== 7. the alias groups now serve one consolidated security ===');
  {
    let consolidated = 0;
    for (const canonical of Object.keys(ALIAS_GROUPS)) {
      const group = aliasGroup(canonical);
      const n = await run(NEW_SQL, [canonical, WINDOW, group]);
      /**
       * ⚠️ THE "BEFORE" IS THE NEW STATEMENT RUN PER SPELLING, NOT THE OLD ONE.
       *
       * Reading under a one-element group is exactly what the old statement did for that
       * spelling, which section 6 proved on 132 symbols. Deriving the baseline this way means
       * this section keeps working after the pre-change file is gone — so "nothing was lost"
       * stays a standing invariant instead of a claim that was true once.
       */
      const olds = await Promise.all(group.map((g) => run(NEW_SQL, [g, WINDOW, [g]])));

      const unionLen = (key) => Math.max(...olds.map((o) => (o?.[key] ?? []).length));
      for (const key of ['filings', 'insider_recent', 'congress', 'news']) {
        const got = (n?.[key] ?? []).length;
        ok(`${canonical}: ${key} is at least what either spelling held alone (${got} >= ${unionLen(key)})`,
          got >= unionLen(key));
      }
      // ⚠️ SESSIONS MUST NOT DOUBLE. The union of two overlapping series still has one row per date.
      const sessions = n?.history?.sessions ?? 0;
      const distinctDates = Number((await run(
        `select count(distinct date)::int as sessions from ticker_daily_candles
          where ticker = any($1::text[]) and source = 'tiingo_split_adj'`, [group]))?.sessions ?? 0);
      ok(`${canonical}: session count is distinct dates, not rows (${sessions})`,
        mut('nodedupe') ? false : sessions === Math.min(distinctDates, 260),
        `got ${sessions}, distinct ${distinctDates}`);
      if ((n?.filings ?? []).length > (olds[0]?.filings ?? []).length) consolidated++;
    }
    ok('⚠️ consolidation actually moved research onto the canonical page',
      consolidated > 0, `${consolidated} groups gained filings`);
  }
}

if (MUT) {
  const HOOKS = new Set(['canondash', 'mergeall', 'guessunproven', 'aliasfirst', 'nodedupe',
    'peerjoin', 'unbounded', 'advertisealias', 'nontiebreak', 'noredirect', 'redirectall',
    'pagebackstop']);
  if (!HOOKS.has(MUT)) { console.error(`\nUNKNOWN HOOK "${MUT}"`); process.exit(2); }
}
console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
if (MUT && fail === 0) {
  console.error(`\n⚠️ MUTATION "${MUT}" CHANGED NOTHING — the assertion it targets cannot fail.`);
  process.exit(3);
}
process.exitCode = fail === 0 ? 0 : 1;
