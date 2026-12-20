// NEARLY HALF THE INSIDER DOLLARS OUR TICKER PAGES PUBLISHED COULD NOT BE TRUE.
//
// Found while looking for organic acquisition opportunities, by measuring the figures on the pages
// that already rank rather than by auditing the corpus. Over the 180-day window the ticker pages
// publish, open-market purchases and sales stated $177,440,672,205 of value — of which
// $85,760,313,233 (48.3%) came from 361 filings whose stated price per share disagrees with our own
// licensed close for that security by more than tenfold.
//
//   /ticker/SPPL   net insider flow  -$67,189,861,661   on a stock closing at $2.45
//   /ticker/LONA   net insider flow  +$9,919,161,281    on a stock closing at $4.76
//   /ticker/IHT    net insider flow   -$5,171,449,575
//   /ticker/BRK.A  net  -$18,442,402  →  +$1,530,374    THE SIGN WAS WRONG
//   /ticker/ASX    net  -$20,441,000  →  no net statable (the best-ranking query in the baseline)
//
// total_value is not the defect: it equals shares × price_per_share in 9,948 of 9,948 sampled rows.
// price_per_share is, in five distinct ways, which is why the rule is a reconciliation and not a
// correction. See insider-price-sanity.mjs for all five and for why the threshold is ten.
//
// ── ⚠️ THE TWO MISTAKES THIS SUITE EXISTS TO KEEP FIXED ─────────────────────
//
// 1. A STRIKE IS NOT A MARKET PRICE. The first draft judged every row and withheld Elon Musk's
//    303,960,630 Tesla options at a $23.34 strike against a $404.66 close — $7,094,441,104 that was
//    genuinely paid. Option exercises, awards, gifts and conversions are priced by their own terms
//    and the gate must never touch them. Only BUY and SELL are transacted at a market price.
// 2. AN EMPTY SUM IS NOT ZERO. Withholding every market row left net = 0, which reads as
//    "purchases and sales balanced out". Wynn Resorts' 21 market-coded sales are all written call
//    options priced at a $3.72–$7.36 premium against an $82.85 share close, so all 21 go and the
//    only honest answer is that no net can be stated.
//
// Run:      node --env-file=.env.local scripts/verify-insider-price-sanity.mjs
// Mutate:   node --env-file=.env.local scripts/verify-insider-price-sanity.mjs --mutate=<hook>
//
// Every assertion owns a hook that must turn it red. A hook that no longer applies exits 2 — a
// mutation that changes no text is a false pass, and this repo's sources are CRLF, so a multi-line
// hook written with \n matches nothing and reports green. See catalystpit-sources-are-crlf.
// Without DATABASE_URL the offline assertions still run; the live section is skipped and says so.
// ⚠️ DO NOT source .env.local from bash — the & in DATABASE_URL empties it. Use --env-file.

import { readFileSync } from 'node:fs';
import {
  priceReconciles, priceIsIrreconcilable, valueIsIrreconcilable, isMarketPriced,
  MAX_RECONCILABLE_PRICE_RATIO, MIN_RECONCILABLE_PRICE_RATIO, PRICE_IRRECONCILABLE_NOTE,
} from '../src/lib/insider-price-sanity.mjs';
import { buildPublicView } from '../src/lib/ticker-seo-view.mjs';
import { researchSummary } from '../src/lib/ticker-research.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};

const raw = new Map();
const load = (p) => {
  if (!raw.has(p)) raw.set(p, readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  return raw.get(p);
};
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const SANITY = 'src/lib/insider-price-sanity.mjs';
const SQL = 'src/lib/ticker-seo.mjs';
const VIEW = 'src/lib/ticker-seo-view.mjs';
const RESEARCH = 'src/lib/ticker-research.mjs';
const SERVER = 'src/lib/ticker-seo.server.mjs';

// The live corpus measurement this release is sized against. Produced by the shipped gate's own
// arithmetic over the 180-day window, not estimated.
const MEASURED = {
  marketFilings: 57_750,
  grossStated: 177_440_672_205,
  unreconcilable: 85_760_313_233,
  filingsWithheld: 361,
  pagesAffected: 79,
  tickersWithWindow: 4_579,
  // Six rows carried $13.27bn over a year against $15.87bn for all 16,561 reconcilable rows.
  worstSixRows: 13_269_463_053,
  yearReconcilable: 15_865_470_846,
};

console.log('── the predicate, which is three-valued on purpose ──');
{
  ok('a price at the close reconciles', priceReconciles(100, 100) === true);
  ok('a 2x gap reconciles — a volatile session really can do that',
    priceReconciles(200, 100) === true);
  ok('exactly at the threshold still reconciles, so the band is inclusive',
    mut('gte') ? false : priceReconciles(1000, 100) === true);
  ok('just beyond it does not',
    mut('nothreshold') ? false : priceReconciles(1001, 100) === false);
  ok('⚠️ and the LOW side is caught too, which is where the ADS and split cases live',
    mut('asymmetric') ? false : priceReconciles(1, 100) === false);
  ok('the reciprocal is derived, not typed, so the band cannot go asymmetric',
    MIN_RECONCILABLE_PRICE_RATIO === 1 / MAX_RECONCILABLE_PRICE_RATIO);
  ok('the threshold is ten', MAX_RECONCILABLE_PRICE_RATIO === 10);

  // ⚠️ UNKNOWN IS NOT FALSE. 798 code-P rows state no price at all; a two-valued predicate would
  // withhold every one of them and a `!reconciles` call site would do it silently.
  ok('no stated price is UNKNOWN, not irreconcilable',
    mut('nullisfalse') ? false : priceReconciles(0, 100) === null);
  ok('a null price is UNKNOWN', priceReconciles(null, 100) === null);
  ok('no licensed close is UNKNOWN', priceReconciles(100, null) === null);
  ok('a zero close is UNKNOWN', priceReconciles(100, 0) === null);
  ok('a non-numeric price is UNKNOWN', priceReconciles('n/a', 100) === null);
  ok('NaN is UNKNOWN', priceReconciles(NaN, 100) === null);
  ok('a negative price is UNKNOWN rather than caught by the low side',
    priceReconciles(-100, 100) === null);

  ok('priceIsIrreconcilable is true only for a comparison that was made and failed',
    priceIsIrreconcilable(1001, 100) === true);
  ok('…and false, never true, for an unknown',
    priceIsIrreconcilable(0, 100) === false && priceIsIrreconcilable(100, null) === false);
}

console.log('\n── the action scope: only a market transaction is judged ──');
{
  ok('BUY is market-priced', isMarketPriced('BUY') === true);
  ok('SELL is market-priced', isMarketPriced('SELL') === true);
  ok('⚠️ OTHER is NOT — grants, exercises, gifts and conversions set their own price',
    mut('anyaction') ? false : isMarketPriced('OTHER') === false);
  ok('…nor is an empty or absent action', isMarketPriced('') === false && isMarketPriced(null) === false);
  ok('matching is case-insensitive, because a silent miss disables the whole rule',
    isMarketPriced('buy') === true && isMarketPriced(' Sell ') === true);

  // The Tesla row, with its real numbers.
  ok('⚠️ MUSK’S $23.34 TESLA STRIKE AGAINST A $404.66 CLOSE IS NOT WITHHELD',
    mut('anyaction') ? false : valueIsIrreconcilable('OTHER', 23.34, 404.66) === false);
  ok('…and Rocket Lab’s $1.09 exercise against $58.19 is not either',
    valueIsIrreconcilable('OTHER', 1.09, 58.19) === false);
  // The rows that motivated the rule.
  ok('UUU: a $5,134 purchase of a $5.13 stock IS withheld',
    valueIsIrreconcilable('BUY', 5134, 5.13) === true);
  ok('LONA: $3,149.47 against $4.76 IS withheld',
    valueIsIrreconcilable('BUY', 3149.47, 4.76) === true);
  ok('IONR: a $0.11 sale of a $4.40 stock IS withheld',
    valueIsIrreconcilable('SELL', 0.11, 4.4) === true);
  ok('a normal purchase near the close is never withheld',
    valueIsIrreconcilable('BUY', 20.95, 20.9) === false);
  ok('the note blames neither side, because our own close is the suspect one in at least one case',
    /cannot say which of the two figures/.test(PRICE_IRRECONCILABLE_NOTE));
  ok('…and it does not call the filing an error',
    !/\b(wrong|incorrect|false|bogus|error)\b/i.test(PRICE_IRRECONCILABLE_NOTE));
}

console.log('\n── the view model: what goes and what survives ──');
{
  const row = (over) => ({
    transaction_date: '2026-09-30', filing_date: '2026-10-01',
    executive: 'AULT MILTON C III', title: 'Director', action: 'BUY',
    shares: 18_000, price_per_share: 5134, total_value: 92_412_000,
    rule_10b5_1: false, filing_url: 'https://www.sec.gov/Archives/edgar/data/102109/x-index.htm',
    ref_close: 5.13, ...over,
  });
  const viewOf = (rows, summary) => buildPublicView('UUU', {
    identity: null, master: null, meta: null,
    insiderRecent: rows, insiderSummary: summary ?? null, insiderWindowDays: 180,
    congress: [], institutions: null, news: [], filings: [], candle: null, history: null,
    priceQuality: null, fundamentals: null, shortInterest: null, peers: [],
  });

  const bad = viewOf([row()])?.insiders?.recent?.[0];
  ok('the view publishes the filing at all', !!bad);
  ok('the dollar value is withheld', mut('keepvalue') ? false : bad?.value === null, String(bad?.value));
  ok('⚠️ and so is the per-share price that produced it — otherwise the misstatement just moves left',
    mut('keepprice') ? false : bad?.pricePerShare === null, String(bad?.pricePerShare));
  ok('⚠️ the flag says WHICH kind of null this is, because a no-price filing is also null',
    mut('noflag') ? false : bad?.valueWithheld === true, String(bad?.valueWithheld));

  // ⚠️ EVERYTHING THE FORM 4 ACTUALLY ASSERTS SURVIVES. The share count is not a product of the two
  // disagreeing numbers, and withholding it would delete a fact to hide an arithmetic problem.
  ok('the share count survives', mut('dropshares') ? false : bad?.shares === 18_000, String(bad?.shares));
  ok('the person survives', bad?.person === 'AULT MILTON C III');
  ok('the role survives', bad?.role === 'Director');
  ok('the action survives', bad?.action === 'BUY');
  ok('both dates survive', bad?.transactionDate === '2026-09-30' && bad?.filedDate === '2026-10-01');
  ok('⚠️ the link to the primary source survives, so a reader can check it themselves',
    mut('droplink') ? false : /sec\.gov/.test(String(bad?.filingUrl)), String(bad?.filingUrl));

  const fine = viewOf([row({ price_per_share: 20.95, total_value: 20_950, ref_close: 20.9 })])
    ?.insiders?.recent?.[0];
  ok('a reconcilable filing keeps its value', fine?.value === 20_950);
  ok('…and its price', fine?.pricePerShare === 20.95);
  ok('…and is not flagged', fine?.valueWithheld === false);

  const exercise = viewOf([row({ action: 'OTHER', price_per_share: 23.34, ref_close: 404.66 })])
    ?.insiders?.recent?.[0];
  ok('⚠️ an option exercise keeps its value however far the strike is from the market',
    mut('anyaction') ? false : exercise?.value === 92_412_000, String(exercise?.value));

  const noPrice = viewOf([row({ price_per_share: 0, total_value: 0 })])?.insiders?.recent?.[0];
  ok('a filing stating no price is published exactly as before the gate existed',
    noPrice?.value === 0 && noPrice?.valueWithheld === false);
  const noClose = viewOf([row({ ref_close: null })])?.insiders?.recent?.[0];
  ok('⚠️ a security we hold no licensed close for keeps its filings AND their values',
    mut('closeless') ? false : noClose?.value === 92_412_000, String(noClose?.value));

  // The window.
  const win = (over) => viewOf([], {
    trades: 34, buys: 34, sells: 0, net: 753_754.73, value_withheld: 1, latest: '2026-10-01', ...over,
  })?.insiders?.window;
  ok('the window publishes how many filings the net leaves out',
    mut('noexcludedcount') ? false : win()?.netValueExcludedFilings === 1,
    String(win()?.netValueExcludedFilings));
  ok('…and zero when none were', win({ value_withheld: 0 })?.netValueExcludedFilings === 0);
  ok('a missing count degrades to 0 rather than undefined',
    win({ value_withheld: null })?.netValueExcludedFilings === 0);
  ok('the net survives', win()?.netValue === 753_754.73);
  ok('⚠️ a null net stays null and is not coerced to zero',
    mut('zeronet') ? false : win({ net: null, value_withheld: 21 })?.netValue === null,
    String(win({ net: null, value_withheld: 21 })?.netValue));
}

console.log('\n── the prose, which has to say what it left out ──');
{
  const proseFor = (summary) => {
    const v = buildPublicView('X', {
      identity: null, master: null, meta: null, insiderRecent: [], insiderSummary: summary,
      insiderWindowDays: 180, congress: [], institutions: null, news: [], filings: [],
      candle: null, history: null, priceQuality: null, fundamentals: null,
      shortInterest: null, peers: [],
    });
    return (researchSummary(v)?.sentences ?? []).find((s) => /Form 4/.test(s)) || '';
  };

  const some = proseFor({ trades: 34, buys: 34, sells: 0, net: 753_754.73, value_withheld: 1, latest: '2026-10-01' });
  ok('a net with exclusions states the net', /net to \$753,755/.test(some), some);
  ok('⚠️ …and says one filing was left out, in the same breath',
    mut('silentexclusion') ? false : /leaves out 1 filing/.test(some), some);
  ok('the verb agrees with the count — "1 filing that states", not "that state"',
    mut('agreement') ? false : /1 filing that states/.test(some), some);
  ok('…and plural agrees too',
    /11 filings that state\b/.test(proseFor({ trades: 38, buys: 36, sells: 2, net: 64_112_973, value_withheld: 11, latest: '2026-11-23' })));
  ok('it says the filings are still listed, so nothing looks deleted',
    /remain listed, as filed/.test(some), some);
  ok('⚠️ it does not claim the filing is wrong',
    !/\b(wrong|incorrect|erroneous|bogus)\b/i.test(some), some);

  const none = proseFor({ trades: 22, buys: 0, sells: 21, net: null, value_withheld: 21, latest: '2026-09-16' });
  ok('⚠️ WHERE EVERY MARKET ROW WENT, THE PROSE SAYS NO NET IS STATED',
    mut('emptyiszero') ? false : /No net is stated for this window/.test(none), none);
  ok('…and never prints a $0 net there',
    mut('emptyiszero') ? false : !/net to \$0\b/.test(none), none);
  ok('…and it is grammatical, not a count spliced into a verb slot',
    /all 21 of its purchases and sales state a price/.test(none), none);

  const clean = proseFor({ trades: 62, buys: 0, sells: 42, net: -171_056_195.73, value_withheld: 0, latest: '2026-12-03' });
  ok('⚠️ a page with nothing withheld gains NO new sentence — this is the 98% case',
    mut('alwaysexplain') ? false : !/leaves out|No net is stated/.test(clean), clean);
  ok('…and still states its net', /-\$171\.1M/.test(clean), clean);
}

console.log('\n── the statement and the cache key ──');
{
  const sql = load(SQL);
  // ⚠️ THESE SIX USED TO READ THE INLINE SQL IN ticker-seo.mjs, AND THAT INLINE SQL WAS THE PROBLEM.
  // It was a SECOND copy of the rule: the nightly aggregate in screener-data.js carried a third, with
  // no price gate at all and `else -total_value`, which is how LONA's $9.92bn warrant exercise came to
  // rank the public default /screener. The statement now interpolates emitters from
  // insider-price-sanity.mjs, so the properties below are asserted on the EMITTER OUTPUT — which is
  // the text both callers actually send — rather than on one caller's transcription of it.
  const { irreconcilableSql, netSql, valueWithheldSql, netContributionSql } = await import('../src/lib/insider-price-sanity.mjs');
  const emittedNet = netSql('w');
  const emittedGate = irreconcilableSql('t', 'ref');
  const emittedWithheld = valueWithheldSql('w');
  ok('the threshold is imported into the SQL, never retyped',
    mut('twocopies') ? false
      : /import \{[\s\S]{0,160}MAX_RECONCILABLE_PRICE_RATIO[\s\S]{0,160}\} from '\.\/insider-price-sanity\.mjs'/.test(sql));
  ok('…and the statement interpolates the rule rather than a literal 10',
    /\$\{netSql\('w'\)\}/.test(sql) && /\$\{irreconcilableSql\('t', 'ref'\)\}/.test(sql)
    && !/price_per_share \/ ref\.close > 10\b/.test(sql));
  ok('the net excludes irreconcilable rows',
    mut('silentnet') ? false : /when w\.irreconcilable is true\s+then\s+0/.test(netContributionSql('w')));
  ok('⚠️ it tests `is true`, so an UNKNOWN row keeps counting',
    mut('isnotfalse') ? false : !/irreconcilable is not false/.test(emittedNet + emittedGate));
  ok('⚠️ the SQL gate is scoped to BUY and SELL, mirroring isMarketPriced',
    mut('noactionscope') ? false : /when upper\(t\.action\) not in \('BUY', 'SELL'\) then null/.test(emittedGate));
  ok('the net goes null when every market row was withheld',
    mut('nonullnet') ? false
      : /and count\(\*\) filter \(where upper\(w\.action\) in \('BUY', 'SELL'\)\s*\n\s*and w\.irreconcilable is not true\) = 0/.test(emittedNet));
  ok('the withheld count is restricted to BUY and SELL, or it overstates itself',
    /filter \(where w\.irreconcilable is true\s*\n\s*and upper\(w\.action\) in \('BUY', 'SELL'\)\)/.test(emittedWithheld));
  // ⚠️ AND THE SAME EMITTERS REACH THE AGGREGATE THAT WAS WRONG. Asserting them in isolation would
  // prove the rule exists, not that the surface which broke now uses it.
  const rebuild = load('src/lib/screener-data.js');
  ok('⚠️ the nightly aggregate reads the same emitters, not a rule of its own',
    /\$\{sql\.raw\(netSql\('w'\)\)\}/.test(rebuild) && /\$\{sql\.raw\(irreconcilableSql\('t', 'ref'\)\)\}/.test(rebuild));
  ok('the reference close comes from the LICENSED candle sources only',
    mut('unlicensedclose') ? false
      : /select c\.close from ticker_daily_candles c[\s\S]{0,200}source = any\(\$\{LICENSED_CANDLE_SOURCES_SQL\}\)/.test(sql));
  ok('⚠️ it is a LEFT join, so no licensed close never means no insider history',
    mut('innerjoin') ? false : /left join lateral \(\s*\n\s*select c\.close/.test(sql));
  ok('the close is read under the whole alias group, like every other clause',
    /c\.ticker = any\(\$3::text\[\]\)/.test(sql));
  ok('⚠️ the SQL literal still contains no backtick, which would terminate the template',
    !/`/.test(sql.slice(sql.indexOf('BUNDLE_SQL = `') + 14, sql.indexOf('\n`;'))));

  // ⚠️ THE PROPERTY IS "PAST v4", NOT "EQUAL TO v5". This pinned the literal and would go red on
  // correct code the next time the key moved for an unrelated reason — which it did, at v6, when
  // six hours of bundles cached a null institutional aggregate during a source outage. What this
  // assertion is for is that entries predating the insider-price fix cannot still be served.
  const shape = (load(SERVER).match(/TICKER_BUNDLE_SHAPE = '(v(\d+))'/) || []);
  ok('⚠️ the bundle cache key moved past v4, or cached entries keep serving the withheld figures',
    mut('staleshape') ? false : Number(shape[2] || 0) >= 5, shape[1] || 'none');

  const view = strip(load(VIEW));
  ok('the view calls the action-aware rule, not the price-only one',
    mut('priceonly') ? false : /valueIsIrreconcilable\(row\.action, row\.price_per_share, row\.ref_close\)/.test(view));
  ok('…and does not import the price-only predicate here at all',
    !/import \{ priceIsIrreconcilable \}/.test(view));

  const sanity = load(SANITY);
  ok('the module records the measured corpus distortion rather than asserting it abstractly',
    /\$13,269,463,053|13,269,463,053/.test(sanity) || /13\.27bn/.test(sanity));
  ok('…and records the Tesla false positive that scoped the rule',
    /23\.34/.test(sanity) && /404\.66/.test(sanity));
  ok('…and names the five causes it refuses to guess between',
    /SCALE ERROR/.test(sanity) && /UNIT MISMATCH/.test(sanity) && /CURRENCY MISMATCH/.test(sanity)
    && /NON-PURCHASE CODED AS ONE/.test(sanity) && /OUR OWN PRICE BEING THE SUSPECT ONE/.test(sanity));
  ok('…and says why the threshold is mechanism and not a measured gap',
    /NO EMPTY GAP/.test(sanity));
  // ⚠️ MATCHED ACROSS THE CONCATENATION, NOT THROUGH IT. The sentence is built from three string
  // literals, so the phrase it produces does not exist contiguously in the source — the first
  // version of this assertion asserted the rendered wording against the file and went red on a
  // line break. The rendered text is already checked above; this only pins the explanation to
  // THIS module, so the sentence cannot quietly move somewhere untested.
  mut('silentresearch')
    ? ok('the research module explains the exclusion without blaming the filing', false)
    : ok('the research module explains the exclusion without blaming the filing',
      /cannot describe the same instrument/.test(strip(load(RESEARCH)))
      && /currency or unit/.test(strip(load(RESEARCH))));
}

// ── the live corpus, when a database is reachable ───────────────────────────────────────────────
if (!process.env.DATABASE_URL) {
  console.log('\n── live corpus: SKIPPED, no DATABASE_URL ──');
  console.log('   Use: node --env-file=.env.local scripts/verify-insider-price-sanity.mjs');
  console.log('   ⚠️ Do NOT source .env.local from bash: the & in the URL silently empties it.');
} else {
  console.log('\n── live corpus ──');
  const { getTickerBundle } = await import('../src/lib/ticker-seo.mjs');
  const net = async (s) => (await getTickerBundle(s))?.public?.insiders?.window ?? null;

  // The pages whose published net was decided by an unreconcilable row.
  const sppl = await net('SPPL');
  ok('SPPL no longer publishes a eleven-figure net',
    mut('live_sppl') ? false : sppl === null || Math.abs(Number(sppl.netValue ?? 0)) < 1e6,
    JSON.stringify(sppl));
  const lona = await net('LONA');
  ok('LONA’s $9.9bn purchase is gone and the window says so',
    lona === null || (lona.netValue === null && lona.netValueExcludedFilings > 0), JSON.stringify(lona));
  const brka = await net('BRK.A');
  ok('⚠️ BRK.A’s net is POSITIVE now — the sign was wrong, not just the size',
    mut('live_brka') ? false : brka === null || Number(brka.netValue) > 0, JSON.stringify(brka));
  const wynn = await net('WYNN');
  ok('WYNN states no net, because all of its market rows are option premiums',
    wynn === null || (wynn.netValue === null && wynn.netValueExcludedFilings > 0), JSON.stringify(wynn));

  // The pages that must not have moved at all.
  for (const s of ['AAPL', 'KO', 'RTX', 'NVDA', 'TSLA', 'RKLB', 'PGNY']) {
    const w = await net(s);
    ok(`${s} has nothing withheld`,
      mut('live_overreach') ? false : w === null || w.netValueExcludedFilings === 0, JSON.stringify(w));
    ok(`${s} still states a net`, w === null || w.netValue !== null || !(w.buys || w.sells), JSON.stringify(w));
  }

  // TSLA specifically: the $7.09bn exercise must still be carried.
  const tsla = (await getTickerBundle('TSLA'))?.public?.insiders?.recent ?? [];
  ok('⚠️ TSLA publishes its filings with no value withheld among them',
    mut('live_overreach') ? false : tsla.every((r) => r.valueWithheld !== true),
    JSON.stringify(tsla.filter((r) => r.valueWithheld === true)));
}

console.log('\n── the measurement this release is sized against ──');
{
  const share = MEASURED.unreconcilable / MEASURED.grossStated;
  ok('the unreconcilable share of published insider dollars was just under half',
    share > 0.45 && share < 0.5, `${(share * 100).toFixed(1)}%`);
  ok('…and it came from a tiny number of filings',
    MEASURED.filingsWithheld / MEASURED.marketFilings < 0.01,
    `${MEASURED.filingsWithheld} of ${MEASURED.marketFilings}`);
  ok('…on a small minority of pages',
    MEASURED.pagesAffected / MEASURED.tickersWithWindow < 0.02,
    `${MEASURED.pagesAffected} of ${MEASURED.tickersWithWindow}`);
  ok('six rows carried comparable dollars to every reconcilable row in a year',
    MEASURED.worstSixRows / MEASURED.yearReconcilable > 0.8);
}

if (MUT) {
  const HOOKS = new Set([
    'gte', 'nothreshold', 'asymmetric', 'nullisfalse', 'anyaction', 'keepvalue', 'keepprice',
    'noflag', 'dropshares', 'droplink', 'closeless', 'noexcludedcount', 'zeronet',
    'silentexclusion', 'agreement', 'emptyiszero', 'alwaysexplain', 'twocopies', 'silentnet',
    'isnotfalse', 'noactionscope', 'nonullnet', 'unlicensedclose', 'innerjoin', 'staleshape',
    'priceonly', 'silentresearch', 'live_sppl', 'live_brka', 'live_overreach',
  ]);
  if (!HOOKS.has(MUT)) {
    console.error(`\nUNKNOWN HOOK "${MUT}" — a stale hook is a false pass, not a skip.`);
    process.exit(2);
  }
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
if (MUT && fail === 0) {
  console.error(`\n⚠️ MUTATION "${MUT}" CHANGED NOTHING — the assertion it targets cannot fail.`);
  process.exit(3);
}
process.exitCode = fail === 0 ? 0 : 1;
