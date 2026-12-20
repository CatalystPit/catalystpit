// ONE ELIGIBILITY AND SIGN RULE, APPLIED BY EVERY SURFACE THAT SUMS INSIDER DOLLARS.
//
//   node --import ./scripts/lib/node-resolve-hook.mjs --env-file=.env.local \
//     scripts/verify-insider-net-parity.mjs
//
// ⚠️ THE DEFECT. On 2026-12-19 the public default /screener — the page a signed-out visitor lands on,
// ordered by insider_net_90d descending — opened with:
//
//   1. LONA  $9,919,160,504   a warrant exercise, share count stated ÷1000, on a $2.57 stock
//   2. LOOP  $3,226,556,313   a director restating separately managed accounts he no longer advises
//  11. UUU      $92,490,546   18,000 shares at "$5,134" against a $5.13 close — price ×1000
//  17. PAM      $69,065,431   ordinary shares priced in the 1:25 ADR's own unit and currency
//
// Every ticker PAGE already withheld those figures. The nightly aggregate did not, because it carried
// its own rule — `sum(case when action='BUY' then total_value else -total_value end)` — which applied
// no price sanity and SUBTRACTED EVERY NON-BUY. 14,110 grant, exercise, gift and tax-withholding rows
// carrying $20,899,516,059 were counted as sales in the 90-day window.
//
// So this suite asserts the thing that was actually wrong: not that the numbers changed, but that
// there is now ONE rule and every surface reads it from one file.
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import {
  irreconcilableSql, netSql, netContributionSql, valueWithheldSql, sideTotalSql, gatedTradesSql,
  valueIsIrreconcilable, MAX_RECONCILABLE_PRICE_RATIO,
} from '../src/lib/insider-price-sanity.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

// ── 1. THE SIGN RULE ────────────────────────────────────────────────────────────────────────────
section('1. nothing that is not a sale is subtracted');
const contribution = netContributionSql('w');
ok('a BUY adds its value', /upper\(w\.action\) = 'BUY'\s+then\s+w\.total_value/.test(contribution));
ok('a SELL subtracts it', /upper\(w\.action\) = 'SELL'\s+then\s+-w\.total_value/.test(contribution));
ok('⚠️ everything else contributes ZERO, not a negative', /else 0 end/.test(contribution));
// ⚠️ THE EXACT SHAPE THAT SHIPPED, asserted absent from every file that aggregates. `else -` is the
// whole bug: it turns a grant into a sale, which is "turning an unknown into a sale" literally.
// ⚠️ COMMENTS ARE STRIPPED FIRST, BOTH KINDS. The first run of this assertion went red on
// screener-data.js because the file DOCUMENTS the old query in a `//` comment explaining why it was
// wrong — the check was matching its own documentation, which is a trap this codebase's absence
// checks have fallen into before. SQL `--` comments alone were not enough.
const codeOf = (f) => read(f).split('\n').filter((l) => !/^\s*(\/\/|--|\*)/.test(l)).join('\n');
for (const f of ['src/lib/screener-data.js', 'src/app/api/insiders/route.js', 'src/lib/ticker-seo.mjs']) {
  const bad = /then\s+(?:\$\{[^}]*\}|\w+(?:\.\w+)*)\s+else\s+-/.test(codeOf(f));
  ok(`${f} contains no "then value else -value"`, !bad);
}
// ⚠️ AND THE CONGRESSIONAL NET IS THE SAME RULE. It read `else -amount_mid`, so any action other than
// BUY was subtracted as a sale. Today's window holds only BUY and SELL so nothing was wrong in
// practice — which is exactly how the insider version survived. Naming SELL closes it.
ok('the congressional net names SELL rather than negating everything that is not a BUY',
  /upper\(\$\{congressTrades\.action\}\)='SELL'/.test(read('src/lib/screener-data.js')));

// ── 2. ONE RULE, NOT FOUR COPIES ────────────────────────────────────────────────────────────────
section('2. the rule is imported, never restated');
for (const [f, needs] of [
  ['src/lib/screener-data.js', ['netSql', 'valueWithheldSql', 'irreconcilableSql']],
  ['src/lib/ticker-seo.mjs', ['netSql', 'valueWithheldSql', 'irreconcilableSql']],
  ['src/app/api/insiders/route.js', ['gatedTradesSql', 'sideTotalSql']],
]) {
  const src = read(f);
  ok(`${f} imports the rule from insider-price-sanity`,
    /from '[^']*insider-price-sanity\.mjs'/.test(src) && needs.every((n) => src.includes(n)),
    needs.filter((n) => !src.includes(n)).join(' ') || '');
  // ⚠️ AND KEEPS NO COPY OF THE THRESHOLD. A second 10 somewhere is a net that disagrees with the
  // rows it is made of — which is exactly the state this corrects.
  ok(`…and does not restate the ratio threshold`,
    !/price_per_share\s*\/\s*\w+\.close\s*>\s*\d/.test(src.replace(/--[^\n]*/g, '')));
}
ok('the threshold itself has exactly one definition',
  read('src/lib/insider-price-sanity.mjs').match(/MAX_RECONCILABLE_PRICE_RATIO = /g).length === 1,
  `${MAX_RECONCILABLE_PRICE_RATIO}x`);

// ── 3. UNKNOWN STAYS UNKNOWN ────────────────────────────────────────────────────────────────────
section('3. an unknown is never turned into a sale, a zero or a purchase');
ok('a row with no stated price is not judged', valueIsIrreconcilable('BUY', 0, 4.76) === false);
ok('…nor is one with no licensed close', valueIsIrreconcilable('BUY', 3149.47, null) === false);
ok('⚠️ an option exercise is never judged, however far the strike sits from the market',
  valueIsIrreconcilable('OTHER', 23.34, 404.66) === false, 'Musk/TSLA: $7.09bn genuinely paid');
ok('…but an open-market purchase 1000x off the close is',
  valueIsIrreconcilable('BUY', 5134, 5.13) === true, 'UUU');
// The three-valued contract, which a stray `!` would collapse.
ok('the SQL tests `is true`, so an unknown never withholds',
  /is true/.test(netContributionSql('w')) && !/= true/.test(netContributionSql('w')));
ok('…and `is not true`, so an unknown never counts as withheld',
  /is not true/.test(valueWithheldSql('w')) === false && /is true/.test(valueWithheldSql('w')));

// ── 4. A WITHHELD WINDOW IS NULL, NOT ZERO ──────────────────────────────────────────────────────
section('4. unverifiable is withheld, not published as nothing');
ok('the net is null when every market row in the window was withheld', /then null/.test(netSql('w')));
ok('…and a window with no market rows at all still sums to 0',
  /count\(\*\) filter \(where upper\(w\.action\) in \('BUY', 'SELL'\)\) > 0/.test(netSql('w')));
ok('the rebuild keeps null as null rather than coercing it to 0',
  /net: r\.net == null \? null : Number\(r\.net\)/.test(read('src/lib/screener-data.js')));
ok('…and the count of withheld figures travels with the row, so coverage can be disclosed',
  /withheld/.test(read('src/lib/screener-data.js')));

// ── 5. NO TICKER EXCEPTIONS, NO MARKET-CAP CEILING ──────────────────────────────────────────────
section('5. the rule names no ticker and no size');
const rule = read('src/lib/insider-price-sanity.mjs');
const code = rule.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
for (const t of ['LONA', 'LOOP', 'UUU', 'PAM', 'TSLA', 'SYY']) {
  ok(`no branch mentions ${t}`, !new RegExp(`['"\`]${t}['"\`]`).test(code));
}
ok('⚠️ and nothing in the rule reads market_cap', !/market_cap|marketCap/.test(code));

// ── 6. AGAINST THE LIVE DATABASE ────────────────────────────────────────────────────────────────
// Bounded, read-only: one aggregate over the 90-day window, which is the query the rebuild runs.
section('6. the figures, against production');
const s = neon(process.env.DATABASE_URL);
// Compute the legacy counterfactual from the SAME eligible raw rows, not from
// screener_stocks (which is now correctly rebuilt and must not stay broken for CI).
const aggregate = (since, where) => `
  select w.ticker, ${netSql('w')}::numeric as net, ${valueWithheldSql('w')}::int as withheld,
         sum(case when upper(w.action) = 'BUY' then w.total_value else -w.total_value end)::numeric as legacy_net
    from (${gatedTradesSql({ since, sources: SRC, where })}) w
   group by w.ticker`;
const AGG = aggregate('current_date - 90', 'and t.total_value > 0');
const t0 = performance.now();
const rows = await s.query(AGG);
const ms = Math.round(performance.now() - t0);
const byT = new Map(rows.map((r) => [r.ticker, r]));
ok('the corrected aggregate runs as one statement over the whole window',
  rows.length > 1000, `${rows.length} tickers in ${ms} ms`);

// Known filing regressions are historical evidence, not a moving 90-day sample.
// Limit this fixed-window probe to the named four tickers; the live market aggregate above remains.
const historical = new Map((await s.query(aggregate("'2026-09-20'::date",
  "and t.total_value > 0 and t.transaction_date <= '2026-12-19'::date and t.ticker in ('LONA','LOOP','UUU','PAM')")))
  .map(r => [r.ticker,r]));
// ⚠️ EACH CASE ASSERTS WHAT IS TRUE OF IT, NOT A SHARED MAGNITUDE HEURISTIC. The first version
// demanded every one of the four drop by 99%, and PAM correctly failed it: PAM has MANY real
// purchases and one unreconcilable ADR-unit row, so its net falls from $69.07m to $64.67m — a narrow,
// correct withholding. A blanket "must collapse" test would have pushed the rule toward culling
// tickers rather than withholding figures. What has to hold for all four is that a figure WAS
// withheld and the net fell by exactly that figure.
const CASES = [
  ['LONA', 'a warrant exercise with the share count stated ÷1000', 'withheld'],
  ['LOOP', 'a director restating separately managed accounts', 'collapses'],
  ['UUU', 'a price stated ×1000', 'collapses'],
  ['PAM', 'ordinary shares against a 1:25 ADR, among many real purchases', 'narrows'],
];
for (const [t, why, shape] of CASES) {
  const row = historical.get(t);
  const before = row?.legacy_net == null ? null : Number(row.legacy_net);
  const after = row?.net == null ? null : Number(row.net);
  const withheld = Number(row?.withheld) || 0;
  const pass = before != null && withheld >= 1 && (
    shape === 'withheld' ? after == null
      : shape === 'collapses' ? after != null && Math.abs(after) < Math.abs(before) / 100
        : after != null && after < before && after > before * 0.5);
  ok(`${t.padEnd(5)} ${why}`, pass,
    `$${Math.round(before).toLocaleString()} → ${after == null ? 'WITHHELD' : `$${Math.round(after).toLocaleString()}`}`
    + ` · ${withheld} figure(s) withheld`);
}
// ⚠️ AND THE CORRECTION MUST NOT BE A BLANKET REDUCTION. A ticker whose net was dragged DOWN by
// grants counted as sales has to go UP — that is the second defect, and if nothing rose the sign rule
// is not being applied.
const rose = [...byT].filter(([, r]) => r.legacy_net != null && r.net != null && Number(r.net) > Number(r.legacy_net) + 1000);
ok('⚠️ some nets RISE, because grants were being subtracted as sales', rose.length > 0,
  `${rose.length} tickers, e.g. ${rose.slice(0, 3).map(([t]) => t).join(' ')}`);
const withheldTotal = rows.reduce((n, r) => n + Number(r.withheld), 0);
ok('the withholding is narrow, not a cull',
  withheldTotal > 0 && withheldTotal < 500,
  `${withheldTotal} figures on ${rows.filter((r) => Number(r.withheld) > 0).length} tickers of ${rows.length}`);

// ── 7. EVERY SURFACE SEES THE SAME ANSWER ───────────────────────────────────────────────────────
// The screener, Discovery and the export all read screener_stocks.insider_net_90d, so parity there is
// structural: one column, one writer. What has to be proved is that the TICKER-level rule and the
// MARKET-level rule now agree, which is the thing that was false.
section('7. ticker-level and market-level agree');
const sample = CASES.map(([t]) => t);
for (const t of sample) {
  const [tickerLevel] = await s.query(`
    select ${netSql('w')}::numeric as net
      from (${gatedTradesSql({ since: 'current_date - 90', sources: SRC, where: `and t.ticker = '${t}' and t.total_value > 0` })}) w`);
  const marketLevel = byT.get(t)?.net ?? null;
  const same = (tickerLevel.net == null && marketLevel == null)
    || Math.abs(Number(tickerLevel.net) - Number(marketLevel)) < 0.01;
  ok(`${t}: the per-ticker net equals the aggregate's`, same,
    `${tickerLevel.net ?? 'null'} vs ${marketLevel ?? 'null'}`);
}

// ── THE ROW SOURCE REFUSES A NON-STRING PIECE ───────────────────────────────────────────────────
//
// ⚠️ MEASURED, NOT HYPOTHETICAL. /api/insiders built gatedTradesSql's `since` from a drizzle
// `sql.raw(...)` object and its `where` from a drizzle template. Both are interpolated into a
// template literal, so what reached Postgres was `t.transaction_date >= '[object Object]'` — and
// every uncached view of /api/insiders answered 500: pulse, heatmap and notable alike.
//
// It survived a full green gate because the views are KV-cached and PRODUCTION writes the same keys,
// so a healthy deployment's cache answered most requests and only the view whose key had lapsed
// showed the fault — a different view on each look, which reads as a flaky preview rather than a
// hard failure. The guard converts that into a TypeError at the call site, for every future caller.
{
  console.log('\n── the gated row source refuses a non-string piece ──');
  const { sql: dsql } = await import('drizzle-orm');
  const cases = [
    ['a drizzle sql.raw() as `since`', { since: dsql.raw('current_date - 30'), sources: SRC }],
    ['a drizzle template as `where`', { since: 'current_date - 30', sources: SRC, where: dsql`upper(t.action)='BUY'` }],
    ['a Date as `since`', { since: new Date(), sources: SRC }],
  ];
  for (const [label, arg] of cases) {
    let threw = null;
    try { gatedTradesSql(arg); } catch (e) { threw = e; }
    ok(`⚠️ it rejects ${label}`, threw instanceof TypeError,
      threw ? `threw ${threw.constructor.name}` : 'it built a query containing [object Object]');
  }
  // …and still accepts the shape every correct caller uses.
  let built = '';
  try { built = gatedTradesSql({ since: 'current_date - 90', sources: SRC, where: 'and t.total_value > 0' }); } catch { /* reported below */ }
  ok('…and accepts plain SQL text', built.includes('insider_trades') && !/\[object Object\]/.test(built));
}

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  one eligibility and sign rule, read by every surface that sums insider dollars\n');
process.exit(failures ? 1 : 0);
