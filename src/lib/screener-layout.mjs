// Column definitions for completed-session screening. Keep only data-backed fields and
// explicit disclosures here; no forecast, placeholder ratio or unlicensed live ranking.
// The same whitelist is used by the SQL sort map and the browser's layout picker.
export const SCREEN_COLUMNS = Object.freeze({
  company: ['Company', 'text'], exchange: ['Exchange', 'text'], assetType: ['Asset type', 'text'],
  sector: ['Sector', 'text'], industry: ['Industry', 'text'], country: ['Country', 'text'],
  ipoDate: ['IPO date', 'text'], marketCap: ['Mkt cap', 'cap'],
  price: ['Close', 'price'], changePct: ['Chg %', 'signedPct'], volume: ['Volume', 'vol'],
  avgVol: ['Avg vol', 'vol'], relVol: ['Rel vol', 'ratio'],
  sharesOut: ['Shares out', 'vol'], daysToCover: ['Days to cover', 'number'],
  dividendYield: ['Dividend yield', 'pct'], beta: ['Beta', 'number'],
  // The legacy short-interest sort remains accepted for old URLs; the feed currently
  // lacks verified coverage, so neither short float nor float shares is offered here.
  pe: ['P/E', 'number'], ps: ['P/S', 'number'], pb: ['P/B', 'number'],
  pFcf: ['P/FCF (FY)', 'number'], fcfFiscalYearEnd: ['FCF fiscal year end', 'text'],
  pCash: ['P/Cash', 'number'], evEbitda: ['EV/EBITDA (FY)', 'number'], capitalFiscalYearEnd: ['Capital fiscal year end','text'], evSales: ['EV/Sales', 'number'], payoutRatio: ['Payout ratio', 'pct'],
  epsGrowthQoq: ['EPS growth YoY (quarter)', 'signedPct'],
  epsGrowthTtm: ['EPS growth YoY (TTM)', 'signedPct'],
  epsGrowth3y: ['EPS 3Y CAGR (FY)', 'signedPct'], epsGrowth5y: ['EPS 5Y CAGR (FY)', 'signedPct'], epsFiscalYearEnd: ['EPS fiscal year end','text'],
  salesGrowthQoq: ['Sales growth YoY (quarter)', 'signedPct'],
  revGrowthTtm: ['Sales growth YoY (TTM)', 'signedPct'],
  salesGrowth3y: ['Sales 3Y CAGR (FY)', 'signedPct'], salesGrowth5y: ['Sales 5Y CAGR (FY)', 'signedPct'],
  revenueFiscalYearEnd: ['Revenue fiscal year end', 'text'],
  roe: ['ROE', 'pct'], roa: ['ROA', 'pct'], roic: ['ROIC (FY)', 'pct'], grossMargin: ['Gross margin', 'pct'],
  operMargin: ['Operating margin', 'pct'], netMargin: ['Net margin', 'pct'],
  currentRatio: ['Current ratio', 'number'], quickRatio: ['Quick ratio', 'number'],
  debtEquity: ['Debt/equity', 'number'], ltDebtEquity: ['LT debt/equity', 'number'],
  rsi14: ['RSI (14)', 'number'], sma20: ['20 SMA', 'price'], sma50: ['50 SMA', 'price'],
  sma200: ['200 SMA', 'price'], hi52: ['52W high', 'price'], lo52: ['52W low', 'price'],
  atr14: ['ATR (14)', 'price'], volatility: ['Annualized volatility', 'pct'],
  high20d: ['From 20D high', 'signedPct'], high50d: ['From 50D high', 'signedPct'],
  allTimeHigh: ['From stored-history high', 'signedPct'],
  changeFromOpen: ['From open', 'signedPct'], gap: ['Opening gap', 'signedPct'],
  pattern: ['Chart pattern', 'text'], candlestick: ['Candlestick', 'text'],
  perf1w: ['1W', 'signedPct'], perf1m: ['1M', 'signedPct'], perf3m: ['3M', 'signedPct'],
  perf6m: ['6M', 'signedPct'], perfYtd: ['YTD', 'signedPct'], perf1y: ['1Y', 'signedPct'],
  perf3y: ['3Y', 'signedPct'], perf5y: ['5Y', 'signedPct'],
  instOwnPct: ['Institutional ownership', 'pct'],
  insiderBuy90d: ['Insider buy', 'bool', true], insiderSell90d: ['Insider sell', 'bool', true],
  insiderBuyers90d: ['Buyers', 'integer', true], insiderNet90d: ['Insider net $', 'money', true],
  insiderValueWithheld: ['Values withheld', 'integer', true],
  insiderEconDuplicates: ['Duplicate disclosures', 'integer', true],
  congressBuy90d: ['Congress buy', 'bool', true], congressNet90d: ['Congress net $', 'money', true],
  fundNetQoq: ['13F net funds', 'integer', true],
  // Retain existing composite score links, but do not present it as an investment recommendation.
  consensusScore: ['Convergence score', 'integer', true],
  hasMaterial8k: ['Material 8-K', 'bool', true], newsRecent: ['Recent catalyst', 'bool', true],
  newsCategory: ['Catalyst category', 'text'], breakingToday: ['Breaking today', 'bool'],
});
export const SCREEN_SORT_KEYS = Object.freeze(['ticker', ...Object.keys(SCREEN_COLUMNS), 'shortFloat']);
export const SCREEN_VIEWS = Object.freeze({
  Overview: ['company','sector','industry','country','marketCap','pe','price','changePct','volume'],
  Descriptive: ['company','exchange','assetType','sector','industry','country','ipoDate','marketCap','sharesOut','price'],
  Valuation: ['price','marketCap','pe','ps','pb','pCash','pFcf','fcfFiscalYearEnd','evEbitda','capitalFiscalYearEnd','evSales','dividendYield','payoutRatio'],
  Financial: ['roe','roa','roic','capitalFiscalYearEnd','grossMargin','operMargin','netMargin','currentRatio','quickRatio','debtEquity','ltDebtEquity'],
  Growth: ['epsGrowthQoq','epsGrowthTtm','epsGrowth3y','epsGrowth5y','epsFiscalYearEnd','salesGrowthQoq','revGrowthTtm','salesGrowth3y','salesGrowth5y','revenueFiscalYearEnd','netMargin','price'],
  Ownership: ['instOwnPct','insiderBuy90d','insiderSell90d','insiderBuyers90d','insiderNet90d','insiderValueWithheld','congressBuy90d','congressNet90d','fundNetQoq'],
  Performance: ['price','changePct','perf1w','perf1m','perf3m','perf6m','perfYtd','perf1y','perf3y','perf5y','beta','volatility'],
  Technical: ['price','rsi14','sma20','sma50','sma200','hi52','lo52','atr14','relVol','gap','changeFromOpen'],
  Volume: ['price','changePct','volume','avgVol','relVol','sharesOut','daysToCover'],
  News: ['hasMaterial8k','newsRecent','newsCategory','breakingToday','changePct'],
  Custom: [],
  Charts: [],
});
export const DEFAULT_CUSTOM_COLUMNS = Object.freeze(['company','marketCap','price','changePct','volume','relVol','pe','roe','rsi14','perfYtd']);
export const MAX_CUSTOM_COLUMNS = 30;
export function customColumns(input) {
  const a = Array.isArray(input) ? input : typeof input === 'string' ? input.split(',') : [];
  const valid = [...new Set(a.filter(k => typeof k === 'string' && Object.hasOwn(SCREEN_COLUMNS, k)))].slice(0, MAX_CUSTOM_COLUMNS);
  return valid.length ? valid : [...DEFAULT_CUSTOM_COLUMNS];
}
// Computed conditions need both the price and its comparison field, not an unrelated ranking.
export const FILTER_RESULT_COLUMNS = Object.freeze({
  priceVsSma20: ['price','sma20'], priceVsSma50: ['price','sma50'],
  priceVsSma200: ['price','sma200'], near52wHigh: ['price','hi52'],
  pFcf: ['pFcf','fcfFiscalYearEnd'], salesGrowth3y: ['salesGrowth3y','revenueFiscalYearEnd'],
  salesGrowth5y: ['salesGrowth5y','revenueFiscalYearEnd'],
  evEbitda: ['evEbitda','capitalFiscalYearEnd'], roic: ['roic','capitalFiscalYearEnd'],
  epsGrowth3y: ['epsGrowth3y','epsFiscalYearEnd'], epsGrowth5y: ['epsGrowth5y','epsFiscalYearEnd'],
  near52wLow: ['price','lo52'], relVolT: ['relVol'],
});
export function resultColumns(view, custom, rank, filters) {
  const cols = view === 'Custom' ? customColumns(custom) : [...(SCREEN_VIEWS[view] || SCREEN_VIEWS.Overview)];
  if (Object.hasOwn(SCREEN_COLUMNS, rank) && !cols.includes(rank)) cols.unshift(rank);
  for (const key of Object.keys(filters || {})) {
    for (const field of FILTER_RESULT_COLUMNS[key] || [key]) {
      if (Object.hasOwn(SCREEN_COLUMNS, field) && !cols.includes(field)) cols.push(field);
    }
  }
  return cols;
}
// Single ticker remains a prefix search for backwards compatibility; lists are exact.
// Never allow SQL LIKE wildcard input or turn an invalid list into the whole market.
export const MAX_TICKER_LIST = 100;
export function parseTickerSearch(input) {
  const raw = String(input ?? '').trim().toUpperCase();
  if (!raw) return null;
  const parts = raw.split(/[\s,]+/).filter(Boolean);
  if (!parts.length || parts.length > MAX_TICKER_LIST || parts.some(s => !/^[A-Z0-9][A-Z0-9.\-]{0,19}$/.test(s))) {
    throw new Error('Enter up to 100 valid tickers, separated by commas or spaces.');
  }
  return parts.length === 1 && !raw.includes(',') ? { prefix: parts[0] } : { symbols: [...new Set(parts)] };
}
