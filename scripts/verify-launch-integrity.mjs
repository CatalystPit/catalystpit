// LAUNCH INTEGRITY — the five things that must be true before anyone pays.
//
// These are not feature tests. Each one covers a specific way the product told a visitor something
// untrue: a price we do not charge, a scanner endpoint that answered "nothing" while the boards
// were full, an alert the feed can never fire, and a homepage card dated ten months in the future.
//
// Run: node scripts/verify-launch-integrity.mjs [--mutate=<mode>]

import fs from 'node:fs';
import { CUSTOM_ALERT_TYPES } from '../src/lib/alerts/custom-alert-rules.mjs';

const L = (s = '') => console.log(s);
const MUT = (process.argv.find((a) => a.startsWith('--mutate')) || '').split('=')[1]
  || (process.argv.includes('--mutate') ? 'all' : '');
const mut = (m) => MUT === m || MUT === 'all';
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; L(`  ok   ${n}`); } else { fail++; L(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

// lib/alerts.js cannot be imported here — it pulls in the Clerk/Next server runtime through ./db.
// The ALERT_TYPES literal is plain data, so it is read out of the source and evaluated on its own.
// That keeps the assertions against the real table rather than a copy that can drift.
function alertTypes() {
  const src = read('../src/lib/alerts.js');
  const start = src.indexOf('export const ALERT_TYPES = [');
  if (start < 0) throw new Error('ALERT_TYPES not found');
  const open = src.indexOf('[', start);
  let depth = 0, end = -1;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '[') depth++;
    else if (src[i] === ']' && --depth === 0) { end = i + 1; break; }
  }
  // eslint-disable-next-line no-new-func
  // The literal now spreads the shared, pure custom alert metadata. Pass that real module
  // into the isolated evaluator; do not reconstruct or omit custom rules to make the test run.
  return new Function('CUSTOM_ALERT_TYPES', `return ${src.slice(open, end)}`)(CUSTOM_ALERT_TYPES);
}
const ALERT_TYPES = alertTypes();
const CREATABLE_ALERT_TYPES = ALERT_TYPES.filter((t) => t.creatable !== false);

// These files document their own rules in prose, so "the code must not say X" has to be asked of
// the CODE. A comment explaining why we no longer render "AWAITING FEED" is not a render of it.
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const SRC_FILES = [
  '../src/app/consensus/ConsensusClient.jsx',
  '../src/app/insiders/InsidersClient.jsx',
  '../src/app/politicians/CongressTransactions.jsx',
  '../src/app/politicians/PoliticiansList.jsx',
  '../src/app/terminal/TerminalClient.jsx',
  '../src/app/ticker/[symbol]/TickerPage.jsx',
  '../src/components/AccountBilling.jsx',
  '../src/components/CatalystPit.jsx',
  '../src/app/feed/FeedClient.jsx',
];

// ── 1. PRICING ──────────────────────────────────────────────────────────────
//
// Every paywall quoted $12/mo, a price that is not what we charge. Nine occurrences across eight
// files, in two casings.
L('=== PRICING SAYS WHAT WE CHARGE ===');
{
  const all = SRC_FILES.map(read).join('\n');
  // ⚠️ AN ABSENCE CHECK MUST NOT READ THE COMMENTS THAT EXPLAIN THE ABSENCE. Three files document the
  // incident in which "$200/year" was shown while $20/month was charged, and a raw scan matched that
  // prose and reported the stale price as still live. The same trap has now been found in four suites:
  // the comment recording a fix is not the fix being absent.
  const code = all.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join('\n');
  const stale = all.match(/\$12\s*\/\s*mo/gi) || [];
  ok('no surface still quotes the old monthly price',
    mut('oldprice') ? false : stale.length === 0, stale.join(', '));
  ok('…in either casing', !/\$12\/MO/i.test(all));
  // ⚠️ THE PRICE AND THE PLAN SHAPE BOTH CHANGED, AND THESE ASSERTIONS PREDATE BOTH. PR #14 settled the
  // model: $9.99 a month, removing advertising only, with no annual plan shipped — the annual Stripe
  // price id was never verified. Five assertions here required a $20/month quote, a $200/year quote, an
  // annual CTA, a derived annual saving and an environment-resolved annual price. They were describing
  // an intention, not a regression, and four of them demanded a half-shipped plan back.
  //
  // What must hold is that every surface quotes the price we actually charge, and that no surface
  // advertises a plan that cannot be bought. Both are asserted; PRO_PRICE_USD is the single authority.
  const { PRO_PRICE_USD } = await import('../src/lib/pro-benefits.mjs');
  ok('the monthly price is quoted, and it is the one authority says',
    PRO_PRICE_USD === 9.99 && new RegExp(`\\$${PRO_PRICE_USD}`.replace('.', '\\.')).test(all),
    `$${PRO_PRICE_USD}/month`);
  ok('…and no surface still quotes a superseded price',
    mut('oldprice') ? false : !/\$20\s*\/\s*mo/i.test(code) && !/\$200\s*\/\s*year/i.test(code));
  // ⚠️ AND NOTHING OFFERS A PLAN THAT CANNOT BE BOUGHT. An annual CTA with no verified price id is
  // worse than no annual plan: it takes a click and fails.
  const annualOffered = /annual|yearly|\/year/i.test(read('../src/components/PlanChoice.jsx'));
  const annualBuyable = /startCheckout\('annual'\)|price_annual|ANNUAL_PRICE_ID/.test(all);
  ok('⚠️ an annual plan is either buyable or not advertised at all',
    mut('noannual') ? false : annualOffered === annualBuyable,
    annualOffered ? 'advertised' : 'not advertised, and not buyable — consistent');

  // The annual CTA and the annual price must appear together — an "or save yearly" button with no
  // amount, or an amount with no way to buy it, is a half-shipped plan.
  const home = read('../src/components/CatalystPit.jsx');
  const choice = read('../src/components/PlanChoice.jsx');
  const annualCta = /startCheckout\('annual'\)/.test(home)
    || (/<PlanChoice/.test(home) && /key: 'annual'/.test(choice));
  // ⚠️ THE CONDITIONAL IS THE POINT, AND IT REPLACES THREE UNCONDITIONAL DEMANDS. The original three
  // required an annual CTA, an `ANNUAL_PRICE = 200` constant and a derived saving — of a plan that was
  // never shipped because its Stripe price id is unverified. The rule that survives is the one the
  // comment above already states: the CTA and its price appear TOGETHER, or neither does. A half-shipped
  // plan is the defect; no plan is a decision.
  ok('⚠️ the annual CTA and a verified annual price ship together, or neither ships',
    annualCta === /ANNUAL_PRICE\s*=/.test(choice),
    annualCta ? 'both present' : 'neither present — the annual plan is deliberately unshipped');
  // ⚠️ AND IF IT EVER SHIPS, THE SAVING MUST STILL BE DERIVED. A hard-coded "Save $40" survives a price
  // change and starts lying, so the assertion is kept — conditional on the plan existing at all.
  ok('…and any annual saving is derived from the two prices, never typed',
    !annualCta || /ANNUAL_SAVING = MONTHLY_PRICE \* 12 - ANNUAL_PRICE/.test(choice));

  // ⚠️ NO INVENTED PRICES. Stripe price IDs are env-only and are not touched by this ticket; the
  // displayed amount is copy, and the charge is whatever the ID says. Asserted so a future edit
  // does not start hard-coding amounts into the checkout call.
  const checkout = read('../src/app/api/stripe/checkout/route.js');
  // ⚠️ PR #14 MADE THIS STRICTLY STRONGER AND THE ASSERTION WENT RED FOR IT. Reading
  // `process.env.STRIPE_PRICE_ID` was the old bar; checkout now also VERIFIES the id against Stripe
  // before opening a session (`priceIsCorrect`), after an incident in which an unset annual id quietly
  // sold the monthly plan to anyone who asked for annual. Requiring the old spelling would be requiring
  // less. Both properties are asserted: the id comes from the environment, and it is checked.
  // ⚠️ THE VARIABLE WAS RENAMED BY PR #14 — STRIPE_ADFREE_MONTHLY_PRICE_ID, because the plan it buys is
  // ad-free-only. The property is that the id comes from the environment and no amount is typed.
  ok('checkout resolves its price from the environment',
    /process\.env\.STRIPE_[A-Z_]*PRICE_ID/.test(checkout));
  ok('…and refuses to open a session against a price it could not verify',
    /priceIsCorrect\(/.test(checkout) && /price_unavailable/.test(checkout));
  ok('…and hard-codes no amount',
    // ⚠️ CENTS AMOUNTS FOR EVERY PRICE WE HAVE EVER SHOWN, so a future edit cannot hard-code the
    // CURRENT one either: 1200/2000 monthly, 19900 the old annual, 20000 the annual we sell now.
    mut('hardcodedprice') ? false : !/\b(unit_amount|1200|2000|19900|20000)\b/.test(checkout));
}

// ── 2. ONE SCAN API ─────────────────────────────────────────────────────────
//
// /api/pitscan returned `rows: []` — a literal empty list — while /api/scan-board read the real
// board. The Terminal panel called the empty one. An empty table reads as a quiet market.
L('\n=== THE SCAN ENDPOINT THE TERMINAL USES IS NOT AN EMPTY LIST ===');
{
  const pitscan = read('../src/app/api/pitscan/route.js');
  const scanBoard = read('../src/app/api/scan-board/route.js');
  const payload = read('../src/lib/scan/board-payload.js');

  ok('pitscan no longer returns a hard-coded empty rows list',
    mut('emptyrows') ? false : !/rows:\s*\[\s*\]\s*,[\s\S]{0,40}events:\s*\[\s*\]\s*,\s*\n\s*asOf/.test(pitscan));
  ok('…it builds rows from the shared board builder',
    mut('emptyrows') ? false : /buildScanBoardPayload/.test(pitscan), 'pitscan must call the builder');
  ok('…and serves those rows, not scanState\'s',
    /rows:\s*boardPayload\.rows/.test(pitscan));

  ok('scan-board uses the same builder', /buildScanBoardPayload/.test(scanBoard));
  ok('there is exactly ONE place a board is built',
    mut('twobuilders') ? false
      : /buildBoard\(/.test(payload) && !/buildBoard\(/.test(pitscan) && !/buildBoard\(/.test(scanBoard));

  // Both endpoints must agree about freshness, or the Terminal and the page disagree on screen.
  for (const [name, src] of [['pitscan', pitscan], ['scan-board', scanBoard]]) {
    ok(`${name} is never shared-cacheable`, /private, no-store/.test(src) && !/s-maxage/.test(src));
  }
  ok('pitscan carries the freshness of what it served', /freshnessLabel/.test(pitscan));

  // ⚠️ A READ NEVER COMPUTES. A Scan visitor must not be able to trigger a Consensus rebuild.
  ok('the builder reads the published board and never rebuilds it',
    mut('readcomputes') ? false
      : /readPublishedBoard\(\)/.test(payload) && !/rebuildBoard\(/.test(code(payload)));
}

// ── 3. THE TERMINAL PANEL NEVER CLAIMS LIVE ─────────────────────────────────
L('\n=== THE PANEL STATES THE FRESHNESS IT HAS ===');
{
  const panel = code(read('../src/components/scan/PitScanPanel.jsx'));
  ok('the panel never renders a LIVE badge',
    mut('claimslive') ? false : !/'LIVE'|>LIVE</.test(panel));
  ok('…nor still says it is awaiting a feed it now has',
    mut('awaitingfeed') ? false : !/AWAITING FEED/.test(panel));
  // ⚠️ AND IT GETS THAT FRESHNESS FROM THE BOARD, NOT FROM A REQUEST OF ITS OWN. The panel used to
  // fetch an entire board just to read one label off it — in series with the fetch that got the
  // board it actually renders — and when that request failed the label fell back to LAST CLOSE over
  // a body that had loaded nothing at all. The component that HAS the data reports it upward.
  ok('…it prints the freshness the rows carry',
    /feedLabel/.test(panel) && /onFeed=\{setFeedLabel\}/.test(panel));
  ok('…and no longer buys a board to find it out', /describe: '1'/.test(panel));
  // ⚠️ NEVER PERMANENT LOADING. A failed response used to set state back to null, and null is the
  // loading state — so a 503 or a killed function left "Loading Pit Scan…" on screen forever.
  ok('⚠️ a failed request does not reset the panel into loading',
    !/const j = r\.ok \? await r\.json\(\) : null;\s*\n\s*if \(alive\) setState\(j\);/.test(panel)
    && /setFailed\(true\)/.test(panel));
  ok('…and the loading state is only shown while a first request is genuinely in flight',
    /\{!state && !failed \?/.test(panel));
}

// ── 4. ALERTS WE CANNOT FIRE ────────────────────────────────────────────────
//
// rvol_above and volume_above need consolidated live volume, which this entitlement does not
// carry. Offering them creates rules that sit forever without triggering — worse than not
// offering them, because the trader believes they are covered.
L('\n=== NO ALERT IS OFFERED THAT CANNOT FIRE ===');
{
  const unfireable = ['rvol_above', 'volume_above'];
  const creatableKeys = CREATABLE_ALERT_TYPES.map((t) => t.key);

  for (const k of unfireable) {
    ok(`${k} is not offered`, mut('offersunfireable') ? false : !creatableKeys.includes(k));
    const meta = ALERT_TYPES.find((t) => t.key === k);
    ok(`…${k} is still a known type, so stored rules survive`, !!meta);
    ok(`…and says why it is unavailable`, !!meta?.unavailable, meta?.unavailable);
  }

  // The ones that CAN fire must still be offered — this must not quietly empty the picker.
  for (const k of ['price_above', 'price_below', 'change_above', 'change_below', 'news', 'halt']) {
    ok(`${k} is still offered`, mut('overfilters') ? false : creatableKeys.includes(k));
  }
  ok('the picker is not empty', creatableKeys.length >= 6);
  ok('all shipped custom alert types are offered exactly once',
    CUSTOM_ALERT_TYPES.every(t => creatableKeys.filter(k => k === t.key).length === 1)
    && new Set(ALERT_TYPES.map(t=>t.key)).size === ALERT_TYPES.length);

  // The API serves the creatable set, so a stale client cannot repopulate the picker.
  const route = read('../src/app/api/alerts/route.js');
  ok('the API serves only creatable types',
    mut('servesall') ? false : /types: CREATABLE_ALERT_TYPES/.test(route) && !/types: ALERT_TYPES/.test(route));

  // ⚠️ AND ENFORCED SERVER-SIDE. A direct POST must not be able to store an unfireable rule.
  const lib = read('../src/lib/alerts.js');
  ok('creation is refused server-side, not only hidden in the UI',
    mut('uionly') ? false : /CREATABLE_KEYS\.has\(type\)/.test(lib));

  // ⚠️ NO FAKE RVOL. The fix is to remove the offer, never to synthesise the number.
  ok('no relative-volume figure is fabricated to make them work',
    !/rvol\s*=\s*[\d.]/i.test(lib) && !/estimatedRvol|approxRvol|fakeRvol/i.test(lib));
}

// ── 5. THE HOMEPAGE CONGRESS CARD ───────────────────────────────────────────
//
// It ordered and displayed transaction_date, which is both a point-in-time violation and the
// reason the homepage led with SONY / Hon. Steve Cohen: transaction 2026-12-26 against a
// disclosure of 2026-02-09, a trade dated ten months after it was disclosed.
L('\n=== NO FUTURE-DATED CONGRESS ROW REACHES THE HOMEPAGE ===');
{
  const cron = read('../src/app/api/cron/pit-snapshot/route.js');
  const api = read('../src/app/api/politicians/route.js');
  const home = read('../src/components/CatalystPit.jsx');

  // Both paths — the snapshot cron and the live fallback the homepage uses when it is cold.
  for (const [name, src] of [['the snapshot cron', cron], ['the feed API', api]]) {
    ok(`${name} orders by disclosure, not transaction`,
      mut('sortbytransaction') ? false
        : /disclosureDate\} desc nulls last/.test(src) && !/transactionDate\} desc nulls last/.test(src));
    ok(`…${name} refuses a disclosure in the future`,
      mut('allowfuture') ? false : /disclosureDate\} <= current_date/.test(src));
    ok(`…${name} refuses a trade dated after its own disclosure`,
      mut('allowimpossible') ? false
        : /transactionDate\} <= \$\{congressTrades\.disclosureDate\}/.test(src));
  }

  // ⚠️ THE MAPPING MOVED TO THE SERVER AND THESE KEPT LOOKING IN THE CLIENT. The homepage is ISR and
  // server-renders its research, so the card is built in lib/home-model.mjs now — correct code,
  // relocated. What they are about is that the card is dated by DISCLOSURE and is skipped when there is
  // none, not where that happens, so they read the model as well as the component.
  const model = read('../src/lib/home-model.mjs');
  ok('the hero card is dated by disclosure',
    mut('carddatestransaction') ? false : /date: cong\.disclosureDate/.test(cron));
  ok('…and so is the client fallback card', /date: pol\.disclosed/.test(home + model));
  ok('…which is skipped entirely when there is no disclosure date',
    mut('cardwithoutdate') ? false
      : /p\?\.sym && p\?\.disclosed/.test(home + model) || /pol\?\.sym && pol\?\.disclosed/.test(home + model));

  // ⚠️ THE COLUMN MUST NAME THE DATE IT SHOWS. Rendering a disclosure date under "TRADED" would
  // swap one false claim for another.
  ok('the table column is labelled Disclosed',
    mut('mislabelled') ? false : /"Amount","Disclosed"/.test(home));
  ok('…and renders the disclosure date', /\{p\.disclosed\}/.test(home));
  ok('both dates are carried, each under its own name',
    /traded: p\.transactionDate/.test(home + model) && /disclosed: p\.disclosureDate/.test(home + model));
}

// Read-only research must work before Clerk resolves. Account state only drives the ad-free offer.
L('\n=== PUBLIC TRADE RESEARCH AND ACCOUNT STATE ===');
{
  // ⚠️ RESOLVED IN FAVOUR OF PR #15, DELIBERATELY AND ALMOST ENTIRELY. My side of this conflict still
  // asserted HomeTeaserGate, a blurred overlay and a signed-out upsell on research — the obsolete Pro
  // research restrictions. PR #15 removed those from the product, so asserting them would have
  // reinstated a policy the owner has retired: all public research is accessible without an account,
  // and the subscription removes advertising only.
  //
  // PR #15 also already carries the two corrections I had made here — `if (!resolved || pro) return
  // null` and the tier check against FreeOnly — and goes further, asserting that homepage research
  // does not depend on membership at all and that the ticker tabs pass their COMPLETE feed to the
  // table with no slice and no LockedRows. Keeping my versions would have been keeping less.
  //
  // One assertion of mine survives below because PR #15 has no equivalent and it does not touch
  // research access: that "not Pro" and "not signed in" stay two separate answers in the hook.
  const code = read('../src/components/CatalystPit.jsx').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const ticker = read('../src/app/ticker/[symbol]/TickerPage.jsx');
  ok('plan checks use Clerk', !mut('noauth') && /\{[^{}]*isLoaded[^{}]*isSignedIn[^{}]*\}\s*=\s*useAuth\(\)/.test(code));
  ok('plan is fetched per user', !mut('noplan') && /fetch\(['"]\/api\/me\/plan['"],\s*\{\s*cache:\s*['"]no-store['"]/.test(code));
  ok('the ad-free offer waits for account and tier resolution', !mut('flashgate') &&
    /resolved: isLoaded && \(!isSignedIn \|\| tier !== null\)/.test(code) && /if \(!resolved \|\| pro\) return null/.test(code));
  ok('subscribers are excluded from the ad-free offer', !mut('progated') &&
    /tier === 'pro' \|\| tier === 'elite'/.test(code) && /<FreeOnly>[\s\S]*GO AD-FREE[\s\S]*<\/FreeOnly>/.test(code));
  ok('homepage research does not depend on membership', !mut('anonfallback') &&
    !/moreForMembers|HomeTeaserGate|authSignedIn/.test(code));
  ok('no fake trade rows', !mut('rawoverlay') && !/blur\(4px\)|Sign In to See More|████/.test(code));
  for (const href of ['/insiders', '/politicians']) {
    ok('public history link ' + href, code.includes(`<TradeHistoryLink href="${href}">`));
  }
  for (const [tab, table, source] of [['InsiderTab', 'InsiderTable', 'insider'], ['GovernmentTab', 'GovTable', 'gov']]) {
    const block = ticker.split('function ' + tab + '(')[1]?.split('\n}')[0] || '';
    ok(tab + ' passes the complete feed to its table', block.includes(`const all = ${source}?.trades || [];`) &&
      block.includes(`<${table} rows={all}`) && !/slice\(|useAuth|isSignedIn|LockedRows/.test(block));
  }

  // ⚠️ THE ORIGINAL BUG WAS ANSWERING "NOT PRO" WITH "NOT SIGNED IN", and the hook returns the two as
  // separate values so that it cannot happen again. Still worth asserting under the new policy: the
  // ad-free offer is the only thing either value may gate, and conflating them would put a sign-in
  // prompt in front of a paying subscriber.
  ok('…and "not Pro" and "not signed in" remain two separate answers',
    /isSignedIn: !!isSignedIn,/.test(code) && !/const anon = !pro/.test(code));
}
L(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
