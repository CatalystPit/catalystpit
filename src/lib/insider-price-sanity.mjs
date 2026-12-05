// WHETHER A FORM 4'S STATED PRICE CAN BE RECONCILED WITH THE PRICE SERIES WE PUBLISH BESIDE IT.
//
// ⚠️ THIS IS NOT A CLAIM THAT THE FILING IS WRONG, AND THE WORDING MATTERS EVERYWHERE IT SURFACES.
// The test is symmetric: it compares the price per share written on the Form 4 against our own
// licensed closing price for the same ticker on or before the transaction date, and reports only
// that the two cannot describe the same thing. Which side is at fault varies, and we usually cannot
// tell from the two numbers alone. Four distinct causes were found in the live table, and a fifth
// would be missed by any rule that assumed a single one:
//
//   1. A SCALE ERROR IN THE FILING. UUU reports 18,000 shares at $5,134 against a $5.13 close — the
//      price is the real one times 1,000. LONA reports 3,149,470 shares at $3,149.47, which is the
//      share count divided by 1,000, on a filing whose own footnotes describe a WARRANT EXERCISE
//      rather than a purchase. Stated value: $9,919,161,281 on a stock trading at $4.76.
//   2. A UNIT MISMATCH BETWEEN THE FILING AND THE LISTING. Toyota's insider bought ordinary shares
//      at $18.41; TM is an ADS worth ten of them and closed at $185.89. Pampa Energia is 1:25,
//      Mesoblast and Uxin similar after reverse splits. Nothing is wrong with either number — they
//      are prices of different instruments, and shares × price is therefore not the dollar value of
//      a purchase of the security this page is about.
//   3. A CURRENCY MISMATCH. Taiwan Semiconductor's officers file Common Shares (2330.TW) at TWD 70.5
//      alongside ADS purchases in dollars; Bradesco files BBDC4 in reais. insider_trades has no
//      currency column, so summing total_value adds TWD and BRL to USD as though they were dollars.
//   4. A NON-PURCHASE CODED AS ONE. Loop Industries' director filing restates the positions of
//      separately managed accounts that stopped being advised by his firm — 15,893,835 shares at
//      $203 against a $0.153 close, stated as $3,226,448,505.
//   5. OUR OWN PRICE BEING THE SUSPECT ONE. RPGL's filing says $7.1988 and our candle says
//      $4,108.80. The filing looks far more plausible than the close. A rule that withheld "the
//      filing's bad figure" would be making a claim about the wrong row.
//
// ⚠️ SO THE OUTCOME IS WITHHOLDING, NOT CORRECTION. We do not divide by ten, guess an ADS ratio, or
// convert a currency we were never told. Nothing here infers what the true figure was. The shares,
// the person, the role, the dates and the link to the filing itself all survive — every one of them
// is still exactly what the Form 4 says — and only the dollar figure, whose two inputs disagree,
// goes unpublished along with the per-share price that produced it.
//
// ── ⚠️ WHY TEN, AND WHAT TEN DELIBERATELY LEAVES ALONE ──────────────────────
//
// Unlike the share-count contradiction in ticker-seo-view.mjs, THERE IS NO EMPTY GAP TO PUT A
// THRESHOLD IN. Measured over 365 days of open-market purchases joined to our own licensed closes
// (18,088 priced rows, non-derivative, amendments and superseded filings excluded), the ratio of
// filed price to our close is a continuum:
//
//     <0.1        247 rows    74 tickers        $83,820,020
//     0.10-0.25   421 rows    46 tickers       $126,486,014
//     0.25-0.50    92 rows    30 tickers       $102,747,621
//     0.50-0.80   285 rows    89 tickers     $2,508,878,573
//     0.80-1.25 16,561 rows 2,098 tickers    $15,865,470,846   ← the real population
//     1.25-2.00   129 rows    67 tickers       $307,783,325
//     2.00-3.00    62 rows    14 tickers        $78,550,338
//     3-10         90 rows     9 tickers       $277,524,022
//     10-100        1 row      1 ticker            $185,000
//     >100          6 rows     5 tickers    $13,269,463,053   ← SIX ROWS
//
// Six rows carry $13.27bn, against $15.87bn for all 16,561 plausible rows in a year. That is the
// whole reason this file exists: any ranking or sum over stated insider dollars is decided by a
// handful of unreconcilable rows rather than by the market.
//
// ⚠️ AND STALENESS IS NOT THE EXPLANATION, which was the first thing worth ruling out. Of the 919
// rows outside 0.5–2.0, 877 matched a licensed close within ONE day of the transaction date and 41
// more within five. The comparison is not measuring a gap in our candles.
//
// Ten is chosen on mechanism, because the data offers no gap to choose on. No intraday move,
// rounding convention or multi-day candle lag makes an insider pay ten times the last close for a
// listed security, or a tenth of it. Cases nearer the mass are genuinely ambiguous — a volatile
// microcap really can move 200% in a session — so they are LEFT PUBLISHED on purpose:
//
//     threshold   rows withheld   tickers   stated dollars withheld
//     10x               256          80        $13,353,302,796
//      5x               697         110        $13,657,584,862   (+441 rows, +$304m)
//      3x               791         130        $13,772,896,488   (+535 rows, +$420m)
//
// Ten takes 97.6% of the distortion while touching the fewest rows, and every row it touches is one
// no market move can account for. Tightening to 3x would withhold 535 more figures to recover 3%
// more — the wrong trade for a page whose job is to show the filings.
//
// ⚠️ A ZERO OR ABSENT PRICE IS NOT THIS CONDITION. 798 code-P rows carry price_per_share = 0 and
// total_value = 0. They state no price, so there is nothing to reconcile and nothing to withhold —
// a ratio test would read 0 and flag every one of them. They are passed through untouched, and the
// fact that they contribute nothing to a net is a separate limitation of the source, not a false
// figure. Treat UNKNOWN as its own answer: `priceReconciles` returns null, never false.

// ── ⚠️ AND IT APPLIES ONLY TO MARKET TRANSACTIONS. A STRIKE IS NOT A PRICE ──
//
// This was the first version's worst mistake, and it was caught by running the rule against real
// pages rather than against the rows that motivated it. A Form 4's price column does not always
// hold a market price:
//
//   · Tesla's largest row is Elon Musk exercising 303,960,630 options at a $23.34 strike while the
//     stock closed at $404.66 — a 0.06x ratio, and $7,094,441,104 of cash that was genuinely paid.
//     The first draft of this gate withheld it as impossible.
//   · Rocket Lab's CFO exercises at $1.09 against a $58.19 close; Progyny's chairman at $1.50 and
//     $0.91 against $35.52. Old option grants are MEANT to be struck far below the market — that
//     gap is the entire point of the instrument.
//
// An option exercise, an award, a gift, a tax withholding and a conversion are all priced by their
// own terms, and the distance between those terms and today's close carries no information about
// whether the figure is right. Only an OPEN-MARKET PURCHASE OR SALE is transacted at a market
// price, and only there does disagreement with the market price mean something cannot be true.
//
// So the gate is scoped to BUY and SELL — transaction codes P and S — and every other row is
// published exactly as filed. That also keeps the aggregate consistent, because grants, exercises
// and gifts never enter the net in the first place.

/** The only actions whose stated price is a market price, and so the only ones this rule judges. */
const MARKET_PRICED_ACTIONS = Object.freeze(['BUY', 'SELL']);

/**
 * Was this row transacted at a market price? Case-insensitive, because the stored vocabulary is
 * upper case BUY / SELL / OTHER and a mismatch here would silently disable the whole rule.
 *
 * @param {unknown} action the row's action.
 * @returns {boolean} true only for an open-market purchase or sale.
 */
export function isMarketPriced(action) {
  return MARKET_PRICED_ACTIONS.includes(String(action ?? '').trim().toUpperCase());
}

/**
 * The largest multiple by which a filed price may differ from our own close, in either direction,
 * before the pair stops describing one security.
 *
 * ⚠️ READ FROM SQL AS WELL AS FROM JS. ticker-seo.mjs interpolates this number into BUNDLE_SQL so
 * the net sum excludes exactly the rows the per-row view withholds. There must not be a second copy
 * of it: a threshold that disagrees between the aggregate and the rows it is made of publishes a
 * net that no listed filing adds up to.
 */
export const MAX_RECONCILABLE_PRICE_RATIO = 10;

/** Its reciprocal, derived rather than typed, so the band cannot become asymmetric by a typo. */
export const MIN_RECONCILABLE_PRICE_RATIO = 1 / MAX_RECONCILABLE_PRICE_RATIO;

/**
 * Does the price written on the filing reconcile with the close we publish for that ticker?
 *
 * @param {unknown} pricePerShare price per share as stated on the Form 4.
 * @param {unknown} referenceClose our licensed close on or before the transaction date.
 * @returns {boolean|null} true when the two agree within the band, false when they cannot be
 *   reconciled, and **null when the question cannot be asked** — no price stated, no licensed close
 *   for that date, or either side non-finite or non-positive. Null is not a failure: a row with no
 *   stated price has no dollar figure to withhold, and a security we hold no licensed close for has
 *   nothing to compare against. Callers must not coerce null to false.
 */
export function priceReconciles(pricePerShare, referenceClose) {
  const price = Number(pricePerShare);
  const close = Number(referenceClose);
  if (!Number.isFinite(price) || price <= 0) return null;
  if (!Number.isFinite(close) || close <= 0) return null;
  const ratio = price / close;
  return ratio <= MAX_RECONCILABLE_PRICE_RATIO && ratio >= MIN_RECONCILABLE_PRICE_RATIO;
}

/**
 * The inverse, for the call sites that act on the bad case. Separate from `priceReconciles` so that
 * an unknown answer cannot be turned into a withholding by a stray `!`.
 *
 * ⚠️ PRICE ONLY — THIS DOES NOT CHECK THE ACTION. A caller judging a Form 4 row wants
 * `valueIsIrreconcilable`, which applies the market-priced rule as well; using this one on a row of
 * any action withholds option exercises and awards, which is the false positive documented above.
 *
 * @returns {boolean} true ONLY when a comparison was possible and failed.
 */
export function priceIsIrreconcilable(pricePerShare, referenceClose) {
  return priceReconciles(pricePerShare, referenceClose) === false;
}

/**
 * THE RULE EVERY FORM 4 SURFACE SHOULD USE: may this row's stated dollar value be published?
 *
 * Both conditions have to hold before anything is withheld — the row must be transacted at a market
 * price, and the price must be irreconcilable with ours. A grant or an exercise is never judged.
 *
 * @param {unknown} action BUY, SELL or OTHER as stored.
 * @param {unknown} pricePerShare price per share as stated on the filing.
 * @param {unknown} referenceClose our licensed close on or before the transaction date.
 * @returns {boolean} true only when the figure must not be published.
 */
export function valueIsIrreconcilable(action, pricePerShare, referenceClose) {
  if (!isMarketPriced(action)) return false;
  return priceIsIrreconcilable(pricePerShare, referenceClose);
}

/**
 * The one sentence every surface uses to explain a withheld figure. Kept here beside the threshold
 * so the explanation cannot drift from the rule, and worded to blame neither side — see cause 5.
 */
export const PRICE_IRRECONCILABLE_NOTE =
  'The price per share on this filing differs from this security’s closing price by more than '
  + `${MAX_RECONCILABLE_PRICE_RATIO}x, so the two cannot describe the same instrument, currency or `
  + 'unit. The filing’s share count, date and link are shown as filed; the dollar value is not '
  + 'shown, because we cannot say which of the two figures is the one to trust.';
