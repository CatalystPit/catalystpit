import { gte, lte, eq, ilike, inArray, sql } from 'drizzle-orm';
import { screenerStocks } from './schema';
import { INDEX_MEMBERS } from './index-constituents';
import { THEMES, SUBTHEMES, THEME_MAP } from './themes';

// Declarative screener filter registry. Adding a filter later = add ONE entry here (+ populate the
// column in screener-data.js). `available:false` = data not ingested yet → the UI renders it as
// "coming soon" and the API ignores it. `col` is the screener_stocks JS property (camelCase).
//   type: 'range' {min,max} | 'bool' {eq} | 'enum' {eq} | 'sma' {eq:'above'|'below'} | 'near' {pct}
//   pit:true = Catalyst Pit proprietary signal (the differentiator).

export const CATEGORIES = ['Descriptive', 'Fundamental', 'Technical', 'Performance', 'Ownership', 'News', 'ETF'];
export const SECTORS = ['Basic Materials', 'Communication Services', 'Consumer Cyclical', 'Consumer Defensive', 'Energy', 'Financial Services', 'Healthcare', 'Industrials', 'Real Estate', 'Technology', 'Utilities'];
export const EXCHANGES = ['NASDAQ', 'NYSE', 'AMEX'];

// r = range, b = bool, e = enum, s = sma, n = near. `a` = available now.
const r = (label, category, col, extra = {}) => ({ label, category, type: 'range', col, ...extra });
const b = (label, category, col, extra = {}) => ({ label, category, type: 'bool', col, ...extra });
const e = (label, category, col, options, extra = {}) => ({ label, category, type: 'enum', col, options, ...extra });

// HIDDEN FROM V1, COLUMNS DELIBERATELY KEPT. A filter with no data behind it does not fail — it
// matches nothing, which a user cannot tell apart from "no stocks meet your criteria". Each of these
// was offered and null for all 17,643 rows:
//
//   forwardPe / peg  no forward-estimate source exists in V1; earnings-estimate.js predicts the next
//                    earnings DATE from filing cadence, not EPS. peg depends on forwardPe.
//   pCash            screener_fundamentals.cash is present in the schema and 0 non-null across all
//                    4,069 rows — the ingestion never populates it.
//   perf5y           Polygon returns 403 for dates 5 years back on this plan (grouped endpoint),
//                    and only 4 of 17,643 tickers have 5y of our own stored candles. 0 rows populated.
//   insiderOwnPct    derivable in shape from insider_trades.shares_owned_after, but not reliably:
//                    validated against known values it gives NVDA 0.30% (real ~4%), TSLA 0.07%
//                    (real ~13%) and META 0.00% (real ~13%), because Form 4 only shows owners who
//                    TRANSACTED in the window — founders and multi-class holders are invisible — and
//                    34 tickers came out above 100%. A wrong number is worse than an absent one.
//
// The database columns and schema bindings are untouched, so re-enabling any of these is a one-line
// revert here once a source exists. scripts/verify-screener-coverage.mjs tracks all four.
export const FILTERS = {
  // ══ DESCRIPTIVE ══
  exchange:     e('Exchange', 'Descriptive', 'exchange', EXCHANGES, { available: true }),
  index:        { label: 'Index', category: 'Descriptive', type: 'index', col: 'ticker', options: ['S&P 500', 'NASDAQ 100', 'DJIA'], available: true },
  sector:       e('Sector', 'Descriptive', 'sector', SECTORS, { available: true }),
  industry:     { label: 'Industry', category: 'Descriptive', type: 'text', col: 'industry', available: true },
  country:      e('Country', 'Descriptive', 'country', ['USA', 'China', 'Canada', 'UK', 'Israel', 'Other'], { available: true }),
  marketCap:    r('Market Cap', 'Descriptive', 'marketCap', { unit: '$', available: true }),
  price:        r('Price', 'Descriptive', 'price', { unit: '$', available: true }),
  ipoDate:      { label: 'IPO Date', category: 'Descriptive', type: 'ipodate', col: 'ipoDate', options: ['Today', 'This week', 'This month', 'This year', 'Prior year', '2+ years ago'], available: true },
  sharesOut:    r('Shares Out', 'Descriptive', 'sharesOut', { available: true, sparse: true }),
  floatShares:  r('Float', 'Descriptive', 'floatShares', { available: true, sparse: true }),
  shortFloat:   r('Short Float %', 'Descriptive', 'shortFloat', { unit: '%', available: true, sparse: true }),
  daysToCover:  r('Days to Cover', 'Descriptive', 'daysToCover', { available: true, sparse: true }),
  dividendYield:r('Div Yield %', 'Descriptive', 'dividendYield', { unit: '%' }),
  avgVol:       r('Avg Volume', 'Descriptive', 'avgVol', { available: true }),
  volume:       r('Volume', 'Descriptive', 'volume', { available: true }),
  relVol:       r('Rel Volume', 'Descriptive', 'relVol', { available: true }),
  volatility:   r('Volatility %', 'Descriptive', 'volatility', { unit: '%' }),
  beta:         r('Beta', 'Descriptive', 'beta'),
  analystRec:   e('Analyst Rec', 'Descriptive', 'analystRec', ['Strong Buy', 'Buy', 'Hold', 'Sell', 'Strong Sell']),
  earningsDate: e('Earnings Date', 'Descriptive', 'earningsDate', ['Today', 'Tomorrow', 'This week', 'Next week', 'This month']),
  // ⚠️ THE OPTIONS ARE THE TYPES THE CLASSIFIER ACTUALLY PRODUCES, not a two-item guess. Offering
  // only Stock and ETF left a user no way to say "and not the warrants, units and rights" — which is
  // most of what clutters a screen of small caps — and no way to find them deliberately either.
  // Counts at the time of writing, from the listing venues' own symbol directory: ETF 5,712 ·
  // Stock 5,464 · ADRC 1,047 · WARRANT 387 · UNIT 240 · NOTE 153 · PFD 135 · RIGHT 111 · CEF 93 ·
  // ETN 69. See src/lib/market/security-type.mjs.
  assetType:    e('Asset Type', 'Descriptive', 'assetType',
    ['Stock', 'ETF', 'ADRC', 'CEF', 'ETN', 'PFD', 'WARRANT', 'UNIT', 'RIGHT', 'NOTE'],
    { available: true }),
  theme:        { label: 'Theme', category: 'Descriptive', type: 'members', membersKey: 'themes', options: Object.keys(THEMES), available: true },
  subTheme:     { label: 'Sub-Theme', category: 'Descriptive', type: 'members', membersKey: 'subthemes', options: Object.keys(SUBTHEMES), available: true },
  tags:         { label: 'Tags', category: 'Descriptive', type: 'members', membersKey: 'tags', options: Object.keys(THEMES), available: true },

  // ══ FUNDAMENTAL — Valuation ══
  pe:           r('P/E', 'Fundamental', 'pe'),
  ps:           r('P/S', 'Fundamental', 'ps'),
  pb:           r('P/B', 'Fundamental', 'pb'),
  pFcf:         r('P/FCF', 'Fundamental', 'pFcf'),
  evEbitda:     r('EV/EBITDA', 'Fundamental', 'evEbitda'),
  evSales:      r('EV/Sales', 'Fundamental', 'evSales'),
  targetPrice:  r('Target Price %', 'Fundamental', 'targetPrice', { unit: '%' }),
  // Growth
  epsGrowthThisYr: r('EPS Gr This Yr', 'Fundamental', 'epsGrowthThisYr', { unit: '%' }),
  epsGrowthNextYr: r('EPS Gr Next Yr', 'Fundamental', 'epsGrowthNextYr', { unit: '%' }),
  epsGrowth3y:  r('EPS Gr 3Y', 'Fundamental', 'epsGrowth3y', { unit: '%' }),
  epsGrowth5y:  r('EPS Gr 5Y', 'Fundamental', 'epsGrowth5y', { unit: '%' }),
  epsGrowthNext5y: r('EPS Gr Nxt5Y', 'Fundamental', 'epsGrowthNext5y', { unit: '%' }),
  epsGrowthQoq: r('EPS Gr QoQ', 'Fundamental', 'epsGrowthQoq', { unit: '%' }),
  epsGrowthTtm: r('EPS Gr TTM', 'Fundamental', 'epsGrowthTtm', { unit: '%' }),
  salesGrowthQoq: r('Sales Gr QoQ', 'Fundamental', 'salesGrowthQoq', { unit: '%' }),
  salesGrowth3y: r('Sales Gr 3Y', 'Fundamental', 'salesGrowth3y', { unit: '%' }),
  salesGrowth5y: r('Sales Gr 5Y', 'Fundamental', 'salesGrowth5y', { unit: '%' }),
  revGrowthTtm: r('Sales Gr TTM', 'Fundamental', 'revGrowthTtm', { unit: '%' }),
  earningsSurprise: r('Earn Surprise', 'Fundamental', 'earningsSurprise', { unit: '%' }),
  revenueSurprise:  r('Rev Surprise', 'Fundamental', 'revenueSurprise', { unit: '%' }),
  // Quality
  roe:          r('ROE %', 'Fundamental', 'roe', { unit: '%' }),
  roa:          r('ROA %', 'Fundamental', 'roa', { unit: '%' }),
  roic:         r('ROIC %', 'Fundamental', 'roic', { unit: '%' }),
  grossMargin:  r('Gross Margin %', 'Fundamental', 'grossMargin', { unit: '%' }),
  operMargin:   r('Oper Margin %', 'Fundamental', 'operMargin', { unit: '%' }),
  netMargin:    r('Net Margin %', 'Fundamental', 'netMargin', { unit: '%' }),
  currentRatio: r('Current Ratio', 'Fundamental', 'currentRatio'),
  quickRatio:   r('Quick Ratio', 'Fundamental', 'quickRatio'),
  debtEquity:   r('Debt/Equity', 'Fundamental', 'debtEquity'),
  ltDebtEquity: r('LT Debt/Eq', 'Fundamental', 'ltDebtEquity'),
  payoutRatio:  r('Payout Ratio %', 'Fundamental', 'payoutRatio', { unit: '%' }),

  // ══ TECHNICAL ══
  rsi14:         r('RSI (14)', 'Technical', 'rsi14', { available: true }),
  relVolT:       r('Rel Volume', 'Technical', 'relVol', { available: true }),
  atr14:         r('ATR', 'Technical', 'atr14', { available: true }),
  priceVsSma20:  { label: '20-Day SMA', category: 'Technical', type: 'sma', col: 'sma20', available: true },
  priceVsSma50:  { label: '50-Day SMA', category: 'Technical', type: 'sma', col: 'sma50', available: true },
  priceVsSma200: { label: '200-Day SMA', category: 'Technical', type: 'sma', col: 'sma200', available: true },
  near52wHigh:   { label: 'Near 52W High', category: 'Technical', type: 'near', col: 'hi52', available: true },
  near52wLow:    { label: 'Near 52W Low', category: 'Technical', type: 'near', col: 'lo52', available: true },
  high20d:       r('20D Hi/Lo', 'Technical', 'high20d', { unit: '%' }),
  high50d:       r('50D Hi/Lo', 'Technical', 'high50d', { unit: '%' }),
  allTimeHigh:   r('All-Time Hi/Lo', 'Technical', 'allTimeHigh', { unit: '%' }),
  changeFromOpen:r('Chg from Open', 'Technical', 'changeFromOpen', { unit: '%' }),
  gap:           r('Gap %', 'Technical', 'gap', { unit: '%' }),
  pattern:       e('Pattern', 'Technical', 'pattern', ['Channel Up', 'Channel Down', 'Triangle', 'Double Top', 'Double Bottom'], { available: true }),
  candlestick:   e('Candlestick', 'Technical', 'candlestick', ['Hammer', 'Doji', 'Engulfing', 'Marubozu', 'Shooting Star'], { available: true }),

  // ══ PERFORMANCE ══
  changePct: r('Change %', 'Performance', 'changePct', { unit: '%', available: true }),
  perf1w:    r('Perf 1W', 'Performance', 'perf1w', { unit: '%', available: true }),
  perf1m:    r('Perf 1M', 'Performance', 'perf1m', { unit: '%', available: true }),
  perf3m:    r('Perf 3M', 'Performance', 'perf3m', { unit: '%', available: true }),
  perf6m:    r('Perf 6M', 'Performance', 'perf6m', { unit: '%', available: true }),
  perfYtd:   r('Perf YTD', 'Performance', 'perfYtd', { unit: '%' }),
  perf1y:    r('Perf 1Y', 'Performance', 'perf1y', { unit: '%', available: true }),
  perf3y:    r('Perf 3Y', 'Performance', 'perf3y', { unit: '%' }),

  // ══ OWNERSHIP / SMART MONEY (◆ Catalyst Pit proprietary) ══
  consensusScore:  r('Convergence ≥', 'Ownership', 'consensusScore', { pit: true, available: true }),
  insiderBuy90d:   b('Insider Buy 90d', 'Ownership', 'insiderBuy90d', { pit: true, available: true }),
  insiderSell90d:  b('Insider Sell 90d', 'Ownership', 'insiderSell90d', { pit: true, available: true }),
  insiderNet90d:   r('Insider Net$ 90d', 'Ownership', 'insiderNet90d', { unit: '$', pit: true, available: true }),
  insiderBuyers90d:r('Insider Buyers', 'Ownership', 'insiderBuyers90d', { pit: true, available: true }),
  congressBuy90d:  b('Congress Buy', 'Ownership', 'congressBuy90d', { pit: true, available: true }),
  congressNet90d:  r('Congress Net$', 'Ownership', 'congressNet90d', { unit: '$', pit: true, available: true }),
  fundNetQoq:      r('13F Net', 'Ownership', 'fundNetQoq', { pit: true, available: true }),
  // ⚠️ ENABLED. It was disabled with the rest of the 'soon' set, but unlike them it has a real
  // column that the nightly ingest already fills: inst_own_pct is populated for 4,063 of the
  // visible universe, it is not a  field, and buildConds compiles a range against it
  // generically. The only thing keeping it dark was the missing flag.
  instOwnPct:      r('Inst Own %', 'Ownership', 'instOwnPct', { unit: '%', available: true, sparse: true }),

  // ══ NEWS ══
  hasMaterial8k: b('Material 8-K', 'News', 'hasMaterial8k', { pit: true, available: true }),
  newsRecent:    b('Recent Catalyst', 'News', 'newsRecent', { pit: true, available: true }),
  newsCategory:  e('News Category', 'News', 'newsCategory', ['Earnings', 'Guidance', 'M&A', 'Offering', 'Debt', 'Impairment', 'Contract', 'Management Change', 'Bankruptcy', 'Delisting', 'Cybersecurity', 'Restatement', 'Auditor Change', 'Other'], { available: true }),
  breakingToday: b('Breaking Today', 'News', 'breakingToday', { available: true }),

  // ══ ETF ══
  etfType:      e('ETF Type', 'ETF', 'etfType', ['Equity', 'Bond', 'Commodity', 'Sector', 'Leveraged', 'Inverse']),
  aum:          r('AUM', 'ETF', 'aum', { unit: '$' }),
  expenseRatio: r('Expense Ratio', 'ETF', 'expenseRatio', { unit: '%' }),
};
// ── Per-metric predefined dropdown option sets (Finviz-style). cond = the stored filter value. ──
const BOOL = [{ label: 'Yes', cond: { eq: true } }, { label: 'No', cond: { eq: false } }];
const MCAP = [{ label: 'Mega ($200B+)', cond: { min: 200e9 } }, { label: 'Large ($10B–$200B)', cond: { min: 10e9, max: 200e9 } }, { label: 'Mid ($2B–$10B)', cond: { min: 2e9, max: 10e9 } }, { label: 'Small ($300M–$2B)', cond: { min: 300e6, max: 2e9 } }, { label: 'Micro ($50M–$300M)', cond: { min: 50e6, max: 300e6 } }, { label: 'Nano (<$50M)', cond: { max: 50e6 } }];
const PRICE = [{ label: 'Under $1', cond: { max: 1 } }, { label: 'Under $5', cond: { max: 5 } }, { label: 'Under $10', cond: { max: 10 } }, { label: 'Under $20', cond: { max: 20 } }, { label: 'Under $50', cond: { max: 50 } }, { label: 'Over $1', cond: { min: 1 } }, { label: 'Over $5', cond: { min: 5 } }, { label: 'Over $10', cond: { min: 10 } }, { label: 'Over $20', cond: { min: 20 } }, { label: 'Over $50', cond: { min: 50 } }, { label: '$1–$5', cond: { min: 1, max: 5 } }, { label: '$5–$10', cond: { min: 5, max: 10 } }, { label: '$10–$20', cond: { min: 10, max: 20 } }, { label: '$20–$50', cond: { min: 20, max: 50 } }];
const VOLP = [{ label: 'Over 100K', cond: { min: 1e5 } }, { label: 'Over 500K', cond: { min: 5e5 } }, { label: 'Over 1M', cond: { min: 1e6 } }, { label: 'Over 5M', cond: { min: 5e6 } }, { label: 'Over 10M', cond: { min: 1e7 } }, { label: 'Under 100K', cond: { max: 1e5 } }];
const RELVOL = [{ label: 'Over 0.5', cond: { min: 0.5 } }, { label: 'Over 1', cond: { min: 1 } }, { label: 'Over 1.5', cond: { min: 1.5 } }, { label: 'Over 2', cond: { min: 2 } }, { label: 'Over 3', cond: { min: 3 } }, { label: 'Over 5', cond: { min: 5 } }, { label: 'Over 10', cond: { min: 10 } }];
const FLOATO = [{ label: 'Under 10M', cond: { max: 1e7 } }, { label: 'Under 20M', cond: { max: 2e7 } }, { label: 'Under 50M', cond: { max: 5e7 } }, { label: 'Under 100M', cond: { max: 1e8 } }, { label: 'Over 100M', cond: { min: 1e8 } }];
const SHORTF = [{ label: 'Over 5%', cond: { min: 5 } }, { label: 'Over 10%', cond: { min: 10 } }, { label: 'Over 20%', cond: { min: 20 } }, { label: 'Over 30%', cond: { min: 30 } }, { label: 'Under 5%', cond: { max: 5 } }];
const DTC = [{ label: 'Over 1', cond: { min: 1 } }, { label: 'Over 3', cond: { min: 3 } }, { label: 'Over 5', cond: { min: 5 } }, { label: 'Over 10', cond: { min: 10 } }];
const RSIO = [{ label: 'Oversold (<30)', cond: { max: 30 } }, { label: 'Under 40', cond: { max: 40 } }, { label: 'Under 50', cond: { max: 50 } }, { label: 'Over 50', cond: { min: 50 } }, { label: 'Over 60', cond: { min: 60 } }, { label: 'Overbought (>70)', cond: { min: 70 } }];
const PERF = [{ label: 'Up', cond: { min: 0.0001 } }, { label: 'Up >5%', cond: { min: 5 } }, { label: 'Up >10%', cond: { min: 10 } }, { label: 'Up >20%', cond: { min: 20 } }, { label: 'Down', cond: { max: -0.0001 } }, { label: 'Down >5%', cond: { max: -5 } }, { label: 'Down >10%', cond: { max: -10 } }, { label: 'Down >20%', cond: { max: -20 } }];
const DIVY = [{ label: 'Over 0%', cond: { min: 0.0001 } }, { label: 'Over 1%', cond: { min: 1 } }, { label: 'Over 2%', cond: { min: 2 } }, { label: 'Over 3%', cond: { min: 3 } }, { label: 'Over 5%', cond: { min: 5 } }];
const BETAO = [{ label: 'Under 1', cond: { max: 1 } }, { label: 'Over 1', cond: { min: 1 } }, { label: 'Over 1.5', cond: { min: 1.5 } }, { label: 'Negative (<0)', cond: { max: 0 } }];
const RATIO_LOW = [{ label: 'Under 5', cond: { max: 5 } }, { label: 'Under 10', cond: { max: 10 } }, { label: 'Under 15', cond: { max: 15 } }, { label: 'Under 20', cond: { max: 20 } }, { label: 'Under 30', cond: { max: 30 } }, { label: 'Over 20', cond: { min: 20 } }, { label: 'Profitable (>0)', cond: { min: 0.0001 } }];
const PCT_POS = [{ label: 'Positive', cond: { min: 0.0001 } }, { label: 'Over 10%', cond: { min: 10 } }, { label: 'Over 20%', cond: { min: 20 } }, { label: 'Over 30%', cond: { min: 30 } }, { label: 'Negative', cond: { max: 0 } }];
const RATIO_DE = [{ label: 'Under 0.5', cond: { max: 0.5 } }, { label: 'Under 1', cond: { max: 1 } }, { label: 'Over 1', cond: { min: 1 } }, { label: 'Over 2', cond: { min: 2 } }];
const SMAO = [{ label: 'Price above', cond: { op: 'above' } }, { label: 'Price below', cond: { op: 'below' } }, { label: '0–5% above', cond: { op: 'band', side: 'above', lo: 0, hi: 5 } }, { label: '5–10% above', cond: { op: 'band', side: 'above', lo: 5, hi: 10 } }, { label: '0–5% below', cond: { op: 'band', side: 'below', lo: 0, hi: 5 } }, { label: '5–10% below', cond: { op: 'band', side: 'below', lo: 5, hi: 10 } }];
const NEARO = [{ label: 'Within 1%', cond: { pct: 1 } }, { label: 'Within 3%', cond: { pct: 3 } }, { label: 'Within 5%', cond: { pct: 5 } }, { label: 'Within 10%', cond: { pct: 10 } }];
const COUNT = [{ label: '1+', cond: { min: 1 } }, { label: '2+', cond: { min: 2 } }, { label: '3+', cond: { min: 3 } }, { label: '5+', cond: { min: 5 } }];
const NETMONEY = [{ label: 'Net buying (>0)', cond: { min: 1 } }, { label: 'Over $100K', cond: { min: 1e5 } }, { label: 'Over $1M', cond: { min: 1e6 } }, { label: 'Net selling (<0)', cond: { max: -1 } }];
const FUNDNET = [{ label: 'Accumulating (>0)', cond: { min: 1 } }, { label: '2+ funds', cond: { min: 2 } }, { label: '3+ funds', cond: { min: 3 } }, { label: 'Distributing (<0)', cond: { max: -1 } }];
const CONSENSUS = [{ label: '50+', cond: { min: 50 } }, { label: '60+', cond: { min: 60 } }, { label: '70+', cond: { min: 70 } }, { label: '80+', cond: { min: 80 } }];
// Industry = curated keyword dropdown matched (ILIKE) against the stored SIC description.
const INDUSTRY = [
  ['Software', 'SOFTWARE'], ['Semiconductors', 'SEMICONDUCTOR'], ['Computer Hardware', 'COMPUTER'],
  ['Communications', 'COMMUNICATION'], ['Pharmaceuticals', 'PHARMACEUTICAL'], ['Biotech', 'BIOLOGICAL'],
  ['Medical Devices', 'SURGICAL & MEDICAL'], ['Healthcare Services', 'HEALTH SERVICES'],
  ['Banks', 'BANK'], ['Insurance', 'INSURANCE'], ['Investment / Finance', 'FINANCE SERVICES'],
  ['Real Estate / REIT', 'REAL ESTATE'], ['Oil & Gas', 'PETROLEUM'], ['Mining', 'MINING'],
  ['Gold', 'GOLD MINING'], ['Chemicals', 'CHEMICAL'], ['Steel / Metals', 'STEEL'],
  ['Utilities (Electric)', 'ELECTRIC SERVICES'], ['Autos', 'MOTOR VEHICLE'], ['Aerospace / Defense', 'AIRCRAFT'],
  ['Retail', 'RETAIL'], ['Restaurants', 'EATING PLACES'], ['Apparel', 'APPAREL'], ['Food', 'FOOD'],
  ['Airlines', 'AIR TRANSPORT'], ['Homebuilding', 'GENERAL BLDG'], ['Telecom', 'TELEPHONE'],
].map(([label, kw]) => ({ label, cond: { contains: kw } }));
const IPO = ['Today', 'This week', 'This month', 'This year', 'Prior year', '2+ years ago'].map((l) => ({ label: l, cond: { eq: l } }));

const OPTS = {
  marketCap: MCAP, price: PRICE, volume: VOLP, avgVol: VOLP, relVol: RELVOL, relVolT: RELVOL,
  floatShares: FLOATO, sharesOut: FLOATO, shortFloat: SHORTF, daysToCover: DTC, dividendYield: DIVY, beta: BETAO,
  rsi14: RSIO, near52wHigh: NEARO, near52wLow: NEARO,
  changePct: PERF, perf1w: PERF, perf1m: PERF, perf3m: PERF, perf6m: PERF, perfYtd: PERF, perf1y: PERF, perf3y: PERF,
  pe: RATIO_LOW, ps: RATIO_LOW, pb: RATIO_LOW, pFcf: RATIO_LOW, evEbitda: RATIO_LOW, evSales: RATIO_LOW,
  epsGrowthTtm: PCT_POS, revGrowthTtm: PCT_POS, epsGrowthThisYr: PCT_POS, epsGrowthNextYr: PCT_POS, epsGrowth3y: PCT_POS, epsGrowth5y: PCT_POS, epsGrowthNext5y: PCT_POS, epsGrowthQoq: PCT_POS, salesGrowthQoq: PCT_POS, salesGrowth3y: PCT_POS, salesGrowth5y: PCT_POS,
  roe: PCT_POS, roa: PCT_POS, roic: PCT_POS, grossMargin: PCT_POS, operMargin: PCT_POS, netMargin: PCT_POS, payoutRatio: PCT_POS,
  debtEquity: RATIO_DE, ltDebtEquity: RATIO_DE, currentRatio: RATIO_DE, quickRatio: RATIO_DE,
  consensusScore: CONSENSUS, insiderBuyers90d: COUNT, insiderNet90d: NETMONEY, congressNet90d: NETMONEY, fundNetQoq: FUNDNET, instOwnPct: PCT_POS,
  industry: INDUSTRY, ipoDate: IPO,
};

// Attach opts + default availability to every filter.
for (const k of Object.keys(FILTERS)) {
  const f = FILTERS[k];
  if (f.available === undefined) f.available = false;
  if (OPTS[k]) f.opts = OPTS[k];
  else if (f.type === 'bool') f.opts = BOOL;
  else if (f.type === 'enum' || f.type === 'index' || f.type === 'members') f.opts = (f.options || []).map((o) => ({ label: o, cond: { eq: o } }));
  else if (f.type === 'sma') f.opts = SMAO;
  else if (f.type === 'near') f.opts = NEARO;
  else f.opts = f.unit === '%' ? PCT_POS : RATIO_LOW;   // range fallback (mostly SOON metrics)
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════
//  WHICH FUNDAMENTAL FILTERS ACTUALLY WORK, MEASURED RATHER THAN DECLARED
// ═══════════════════════════════════════════════════════════════════════════════════════════════
//
// These lists were written on 2026-09-09 for Polygon Financials. That provider was retired on
// licensing grounds, and the SEC XBRL pipeline that replaced it derives a DIFFERENT set — so the
// lists kept nine filters switched on whose columns are now null for all 18,056 rows. A filter with
// no data behind it does not error; it matches nothing, which a user cannot tell apart from "no
// stocks meet your criteria". That is the exact failure this file's own header warns about and the
// one scripts/verify-screener-coverage.mjs exists to catch.
//
// Counted on screener_stocks after the SEC ingest:
//
//   roa 5,022 · current/quick ratio 4,674 · roe 4,165 · sales growth QoQ 3,979 · pb 3,750
//   net margin 3,749 · revenue growth TTM 3,541 · ps/evSales 3,131 · oper margin 3,190
//   eps growth QoQ 2,445 · pe/gross margin 2,423 · eps growth TTM 2,220 · debt/equity 2,083
//   lt debt/equity 1,423 · payout ratio 1,469
//
const SEC_BACKED = [
  'pe', 'ps', 'pb', 'evSales', 'roe', 'roa', 'operMargin', 'grossMargin', 'netMargin',
  'currentRatio', 'quickRatio', 'debtEquity', 'ltDebtEquity',
  'epsGrowthTtm', 'revGrowthTtm', 'epsGrowthQoq', 'salesGrowthQoq', 'payoutRatio',
];
for (const k of SEC_BACKED) if (FILTERS[k]) FILTERS[k].available = true;

// Quote/technical extras, computed from our own licensed candles — unaffected by the provider change.
for (const k of ['dividendYield', 'beta', 'volatility', 'changeFromOpen', 'gap', 'high20d', 'high50d', 'allTimeHigh', 'perfYtd', 'perf3y']) {
  if (FILTERS[k]) FILTERS[k].available = true;
}

// ⚠️ EXPLICITLY OFF, AND THE REASON IS PER-FILTER RATHER THAN "no provider". Written as a positive
// statement so that re-enabling one requires deleting its line and its justification together.
//
//   evEbitda        EBITDA needs depreciation & amortisation, which is a cash-flow-statement concept
//                   this pipeline does not fetch. Operating income is not EBITDA.
//   roic            needs NOPAT and invested capital — an effective tax rate and a capital base we do
//                   not derive. A plausible approximation here would be a made-up quality score.
//   epsGrowth3y/5y  need annual figures three and five years back; the ingest fetches two annual
//   salesGrowth3y/5y  frames, which is one year of history. Not a provider gap but a window this
//                   pipeline does not cover; padding it with the TTM figure would invent a trend.
//   epsGrowthThisYr forward-looking: it compares against a FULL-YEAR expectation, and no
//                   forward-estimate source exists here. See forwardPe / peg, hidden for the same
//                   reason since V1.
//   floatShares     free float is not an SEC-published fact and is NOT shares outstanding. Null for
//   shortFloat      every row today; shortFloat divides by it, so it is null wherever float is. These
//                   two were offered as functional and empty BEFORE the provider change — a
//                   pre-existing dead filter this audit found rather than created.
//
// assetType was here, hidden at 297 of 18,056 rows — nearly-empty being more misleading than empty,
// because a "Stock" selection that hides almost every stock reads as an answer rather than as
// missing data. It is back at 13,417 (74%), read from the listing venues' own symbol directory.
const NO_SOURCE_YET = [
  'evEbitda', 'roic', 'epsGrowth3y', 'epsGrowth5y', 'salesGrowth3y', 'salesGrowth5y',
  'epsGrowthThisYr', 'floatShares', 'shortFloat',
];
for (const k of NO_SOURCE_YET) if (FILTERS[k]) FILTERS[k].available = false;

// Build Drizzle conditions from the active filter object { key: {min,max}|{eq}|{pct} }.
export function buildConds(active) {
  const conds = [];
  for (const [key, cond] of Object.entries(active || {})) {
    const f = FILTERS[key];
    if (!f || !f.available || !cond) continue;
    // A LIVE field is computed from market state and has no column to compile against. The meta
    // endpoint merges them into the same vocabulary for display; this guard is what keeps one from
    // reaching the SQL builder if a saved scan carries one.
    if (f.live) continue;
    const c = screenerStocks[f.col];
    if (f.type === 'range') {
      if (cond.min != null && cond.min !== '') conds.push(gte(c, Number(cond.min)));
      if (cond.max != null && cond.max !== '') conds.push(lte(c, Number(cond.max)));
    } else if (f.type === 'bool') {
      if (typeof cond.eq === 'boolean') conds.push(eq(c, cond.eq));
    } else if (f.type === 'enum') {
      if (cond.eq) conds.push(eq(c, String(cond.eq)));
    } else if (f.type === 'index') {
      const list = INDEX_MEMBERS[cond.eq];
      if (list && list.length) conds.push(inArray(screenerStocks.ticker, list));
    } else if (f.type === 'members') {
      const list = (THEME_MAP[f.membersKey] || {})[cond.eq];
      if (list && list.length) conds.push(inArray(screenerStocks.ticker, list));
    } else if (f.type === 'text') {
      if (cond.contains) conds.push(ilike(c, `%${cond.contains}%`));
    } else if (f.type === 'ipodate') {
      const col = screenerStocks.ipoDate; const b = cond.eq;
      if (b === 'Today') conds.push(sql`${col} = current_date`);
      else if (b === 'This week') conds.push(sql`${col} >= date_trunc('week', current_date)`);
      else if (b === 'This month') conds.push(sql`${col} >= date_trunc('month', current_date)`);
      else if (b === 'This year') conds.push(sql`${col} >= date_trunc('year', current_date)`);
      else if (b === 'Prior year') conds.push(sql`${col} >= date_trunc('year', current_date) - interval '1 year' and ${col} < date_trunc('year', current_date)`);
      else if (b === '2+ years ago') conds.push(sql`${col} < date_trunc('year', current_date) - interval '1 year'`);
    } else if (f.type === 'sma') {
      const p = screenerStocks.price;
      if (cond.op === 'above') conds.push(sql`${p} > ${c} and ${c} is not null`);
      else if (cond.op === 'below') conds.push(sql`${p} < ${c} and ${c} is not null`);
      else if (cond.op === 'band') {
        const lo = Number(cond.lo) / 100, hi = Number(cond.hi) / 100;
        if (cond.side === 'above') conds.push(sql`${p} >= ${c} * ${1 + lo} and ${p} <= ${c} * ${1 + hi} and ${c} is not null`);
        else conds.push(sql`${p} <= ${c} * ${1 - lo} and ${p} >= ${c} * ${1 - hi} and ${c} is not null`);
      }
    } else if (f.type === 'near') {
      // ⚠️ ?? NOT ||. A pct of 0 is the meaningful request "AT the extreme, not near it", and
      // `0 || 5` is 5 — so near52wHigh:{pct:0} silently asked for within-5%, the opposite of what it
      // says. PR #11 and this branch found it independently and fixed it the same way; the evidence
      // is kept because the symptom was subtle. Caught by verify-discovery-links: the New 52-Week
      // Highs link returned FEAM, BLNK, WWB and BOOM, none of which the panel held, because all four
      // were merely approaching their high. verify-near-zero-distance.mjs now pins pct: 0 exactly.
      const pct = Number(cond.pct ?? 5) / 100;
      if (f.col === 'hi52') conds.push(sql`${screenerStocks.price} >= ${screenerStocks.hi52} * ${1 - pct} and ${screenerStocks.hi52} is not null`);
      if (f.col === 'lo52') conds.push(sql`${screenerStocks.price} <= ${screenerStocks.lo52} * ${1 + pct} and ${screenerStocks.lo52} is not null`);
    }
  }
  return conds;
}

// Whitelisted sort columns → drizzle column.
export const SORT_MAP = {
  ticker: screenerStocks.ticker, price: screenerStocks.price, changePct: screenerStocks.changePct,
  volume: screenerStocks.volume, relVol: screenerStocks.relVol, marketCap: screenerStocks.marketCap,
  rsi14: screenerStocks.rsi14, consensusScore: screenerStocks.consensusScore, insiderNet90d: screenerStocks.insiderNet90d,
  // ⚠️ THE TWO RANKINGS THE DISCOVERY BOARD COULD NOT HAND OVER. Insider Clusters ranks by distinct
  // buyers and Institutional Accumulation by net accumulating funds, and neither was sortable here —
  // so their "All →" could reproduce the panel's ROWS but not its ORDER, and both had to be marked
  // orderExact:false. With these two present the destinations match the panels exactly.
  //
  // ⚠️ ACCESS IS UNCHANGED, AND NOT BY A NEW CHECK. Both keys are already in PRO_AGGREGATE_FIELDS,
  // so sanitizeSort() refuses them for a non-Pro caller and re-points the request at market cap with
  // refused:true, exactly as it already does for insiderNet90d. Adding a sort key cannot widen
  // access to a gated column; the gate is the list, not this map.
  insiderBuyers90d: screenerStocks.insiderBuyers90d, fundNetQoq: screenerStocks.fundNetQoq,
  perf1m: screenerStocks.perf1m, perf3m: screenerStocks.perf3m, shortFloat: screenerStocks.shortFloat,
  pe: screenerStocks.pe, sector: screenerStocks.sector,
};
