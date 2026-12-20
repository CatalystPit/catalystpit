// Dated, independently maintained factual membership references, not licensed live index weights.
// Ticker-only lists derived from pinned public Wikipedia revisions (CC BY-SA 4.0).
// Attribution and official change notices are retained in each snapshot. Refresh via a reviewed
// change to this file; never substitute a market-cap ranking for index membership.
export const INDEX_REVIEWED = '2026-12-20';
export const INDEX_STALE_DAYS = 31;
const reference = Object.freeze({
  sp500: Object.freeze({source: "https://en.wikipedia.org/w/index.php?title=List_of_S%26P_500_companies&oldid=1392475295", tickers: Object.freeze(["A", "AAPL", "ABBV", "ABNB", "ABT", "ACGL", "ACN", "ADBE", "ADI", "ADM", "ADP", "ADSK", "AEE", "AEP", "AFL", "AIG", "AIZ", "AJG", "AKAM", "ALB", "ALGN", "ALL", "ALLE", "AMAT", "AMCR", "AMD", "AME", "AMGN", "AMP", "AMT", "AMZN", "ANET", "AON", "AOS", "APA", "APD", "APH", "APO", "APP", "APTV", "ARE", "ARES", "ATO", "AVGO", "AVY", "AWK", "AXON", "AXP", "AZO", "BA", "BAC", "BALL", "BAX", "BBY", "BDX", "BE", "BEN", "BF.B", "BG", "BIIB", "BKNG", "BKR", "BLK", "BMY", "BNY", "BR", "BRK.B", "BRO", "BSX", "BX", "BXP", "C", "CAH", "CARR", "CASY", "CAT", "CB", "CBOE", "CBRE", "CCI", "CCL", "CDNS", "CDW", "CEG", "CF", "CFG", "CHD", "CHRW", "CHTR", "CI", "CIEN", "CINF", "CL", "CLX", "CMCSA", "CME", "CMG", "CMI", "CMS", "CNC", "CNP", "COF", "COHR", "COIN", "COO", "COP", "COR", "COST", "CPAY", "CPRT", "CPT", "CRH", "CRL", "CRM", "CRWD", "CSCO", "CSGP", "CSX", "CTAS", "CTSH", "CVNA", "CVS", "CVX", "D", "DAL", "DASH", "DD", "DDOG", "DE", "DECK", "DELL", "DG", "DGX", "DHI", "DHR", "DIS", "DLR", "DLTR", "DOC", "DOV", "DOW", "DPZ", "DRI", "DTE", "DUK", "DVA", "DVN", "DXCM", "EBAY", "ECHO", "ECL", "ED", "EFX", "EG", "EIX", "EL", "ELV", "EME", "EMR", "EOG", "EQIX", "EQT", "ERIE", "ES", "ESS", "ETN", "ETR", "EVRG", "EW", "EXC", "EXE", "EXPD", "EXPE", "EXR", "F", "FANG", "FAST", "FCX", "FDS", "FDX", "FDXF", "FE", "FERG", "FFIV", "FICO", "FIS", "FISV", "FITB", "FIX", "FLEX", "FOX", "FOXA", "FRT", "FSLR", "FTNT", "FTV", "GD", "GDDY", "GE", "GEHC", "GEN", "GEV", "GILD", "GIS", "GL", "GLW", "GM", "GNRC", "GOOG", "GOOGL", "GPC", "GPN", "GRMN", "GS", "GWW", "HAL", "HAS", "HBAN", "HCA", "HD", "HIG", "HII", "HLT", "HON", "HONA", "HOOD", "HPE", "HPQ", "HRL", "HSIC", "HST", "HSY", "HUBB", "HUM", "HWM", "IBKR", "IBM", "ICE", "IDXX", "IEX", "IFF", "ILMN", "INCY", "INTC", "INTU", "INVH", "IP", "IQV", "IR", "IRM", "ISRG", "IT", "ITW", "IVZ", "J", "JBHT", "JBL", "JCI", "JKHY", "JNJ", "JPM", "KDP", "KEY", "KEYS", "KHC", "KIM", "KKR", "KLAC", "KMB", "KMI", "KO", "KR", "L", "LDOS", "LEN", "LH", "LHX", "LII", "LIN", "LITE", "LLY", "LMT", "LNT", "LOW", "LRCX", "LULU", "LUV", "LVS", "LYB", "LYV", "MA", "MAA", "MAR", "MAS", "MCD", "MCHP", "MCK", "MCO", "MDLZ", "MDT", "MET", "META", "MGM", "MKC", "MLM", "MMM", "MNST", "MO", "MOS", "MPC", "MPWR", "MRK", "MRNA", "MRSH", "MRVL", "MS", "MSCI", "MSFT", "MSI", "MTB", "MTD", "MU", "NCLH", "NDAQ", "NDSN", "NEE", "NEM", "NFLX", "NI", "NKE", "NOC", "NOW", "NRG", "NSC", "NTAP", "NTRS", "NUE", "NVDA", "NVR", "NWS", "NWSA", "NXPI", "O", "ODFL", "OKE", "OKTA", "OMC", "ON", "ORCL", "ORLY", "OTIS", "OXY", "P", "PANW", "PAYX", "PCAR", "PCG", "PEG", "PEP", "PFE", "PFG", "PG", "PGR", "PH", "PHM", "PKG", "PLD", "PLTR", "PM", "PNC", "PNR", "PNW", "PODD", "PPG", "PPL", "PRU", "PSA", "PSX", "PTC", "PWR", "PYPL", "Q", "QCOM", "RCL", "RDDT", "REG", "REGN", "RF", "RJF", "RKT", "RL", "RMD", "ROK", "ROL", "ROP", "ROST", "RSG", "RTX", "RVTY", "SBAC", "SBUX", "SCHW", "SHW", "SJM", "SKYD", "SLB", "SMCI", "SN", "SNA", "SNDK", "SNPS", "SO", "SOLV", "SPG", "SPGI", "SRE", "STE", "STLD", "STT", "STX", "STZ", "SW", "SWK", "SWKS", "SYF", "SYK", "SYY", "T", "TDG", "TDY", "TEL", "TER", "TFC", "TGT", "TJX", "TKO", "TMO", "TMUS", "TPL", "TPR", "TRGP", "TRMB", "TROW", "TRV", "TSCO", "TSLA", "TSN", "TT", "TTWO", "TWLO", "TXN", "TXT", "TYL", "UAL", "UBER", "UDR", "UHS", "ULTA", "UNH", "UNP", "UPS", "URI", "USB", "V", "VEEV", "VICI", "VLO", "VLTO", "VMC", "VMRK", "VRSK", "VRSN", "VRT", "VRTX", "VST", "VTR", "VTRS", "VYLR", "VZ", "WAB", "WAT", "WDAY", "WDC", "WEC", "WELL", "WFC", "WM", "WMB", "WMT", "WRB", "WSM", "WST", "WTW", "WY", "WYNN", "XEL", "XOM", "XYL", "XYZ", "YUM", "ZBH", "ZBRA", "ZTS"])}),
  nasdaq100: Object.freeze({source: "https://en.wikipedia.org/w/index.php?title=List_of_NASDAQ-100_companies&oldid=1391196585", tickers: Object.freeze(["AAPL", "ABNB", "ADBE", "ADI", "ADP", "ADSK", "AEP", "ALAB", "ALNY", "AMAT", "AMD", "AMGN", "AMZN", "APP", "ARM", "ASML", "AVGO", "AXON", "BKNG", "BKR", "CCEP", "CDNS", "CEG", "CMCSA", "COST", "CPRT", "CRWD", "CRWV", "CSCO", "CSX", "CTAS", "DASH", "DDOG", "DXCM", "EXC", "FANG", "FAST", "FER", "FTNT", "GEHC", "GILD", "GOOG", "GOOGL", "HON", "HONA", "IDXX", "INTC", "INTU", "ISRG", "KDP", "KLAC", "LIN", "LITE", "LRCX", "MAR", "MCHP", "MDLZ", "MELI", "META", "MNST", "MPWR", "MRNA", "MRVL", "MSFT", "MSTR", "MU", "NBIS", "NFLX", "NVDA", "NXPI", "ODFL", "ORLY", "PANW", "PAYX", "PCAR", "PDD", "PEP", "PLTR", "PYPL", "QCOM", "REGN", "RKLB", "ROP", "ROST", "SBUX", "SHOP", "SNDK", "SNPS", "SPCX", "STX", "TER", "TMUS", "TRI", "TSLA", "TTWO", "TXN", "VRTX", "WDAY", "WDC", "WMT", "XEL"])}),
  dow: Object.freeze({source: "https://en.wikipedia.org/w/index.php?title=List_of_Dow_Jones_Industrial_Average_companies&oldid=1386542605", tickers: Object.freeze(["AAPL", "AMGN", "AMZN", "AXP", "BA", "CAT", "CRM", "CSCO", "CVX", "DIS", "GOOGL", "GS", "HD", "HON", "IBM", "JNJ", "JPM", "KO", "MCD", "MMM", "MRK", "MSFT", "NKE", "NVDA", "PG", "SHW", "TRV", "UNH", "V", "WMT"])}),
});
const notices = Object.freeze({
  sp500: { date:'2026-12-21', add:['LNG','ROIV'], remove:['ARE','MOS'],
    source:'https://press.spglobal.com/2026-12-04-Cheniere-Energy-and-Roivant-Sciences-Set-to-Join-S-P-500-Others-to-Join-S-P-MidCap-400-and-S-P-SmallCap-600' },
  nasdaq100: { date:'2026-12-21', add:['ANT','GM','HLT','KMB','MDLN'], remove:['ALNY','CRWV','DXCM','MCHP','ODFL'],
    source:'https://www.nasdaq.com/press-release/nasdaq-announces-annual-reconstitution-nasdaq-100-indexr-2026-12-12' },
});
const classes = Object.freeze([['GOOG','GOOGL'],['FOX','FOXA'],['NWS','NWSA']]);
export const INDEX_IDS = Object.freeze(Object.keys(reference));
export const isIndexUniverse = id => INDEX_IDS.includes(id);
export function easternDay(now = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));
  const get = type => parts.find(p => p.type === type).value;
  return get('year')+'-'+get('month')+'-'+get('day');
}
export function indexCompanyKey(ticker) {
  return classes.find(g => g.includes(ticker))?.join('/') || ticker;
}
export function indexMembership(id, now=Date.now()) {
  if (!isIndexUniverse(id)) return null;
  const ref=reference[id], date=easternDay(now), notice=notices[id];
  // Announced pre-open changes apply on their ET effective date, never on the previous session.
  const applied=notice && date>=notice.date;
  const tickers=(applied ? [...ref.tickers.filter(t=>!notice.remove.includes(t)),...notice.add] : [...ref.tickers]).sort();
  const age=(Date.parse(date)-Date.parse(INDEX_REVIEWED))/86400000;
  return {id, tickers, expectedSecurities:tickers.length, expectedCompanies:new Set(tickers.map(indexCompanyKey)).size,
    reviewedAt:INDEX_REVIEWED, effectiveAt:applied?notice.date:null, source:ref.source,
    changeSource:applied?notice.source:null, stale:age>INDEX_STALE_DAYS};
}
// Market cap is company-level. Draw each company once rather than drawing its total cap for two
// listed classes. Only independently known sibling classes may collapse; never fuzzy-match names.
export function selectIndexCompanies(rows, membership) {
  const allowed=new Set(membership.tickers);
  const best=new Map();
  for (const r of rows) {
    if (!allowed.has(r.ticker)) continue;
    const key=indexCompanyKey(r.ticker), prev=best.get(key);
    // Prefer a class with a known cap, then select by liquidity.
    const cap = Number.isFinite(r.marketCap) && r.marketCap > 0;
    const prevCap = Number.isFinite(prev?.marketCap) && prev.marketCap > 0;
    if (!prev || (cap && !prevCap) || (cap === prevCap && (r.avgVol>prev.avgVol || (r.avgVol===prev.avgVol && r.marketCap>prev.marketCap)))) best.set(key,r);
  }
  return [...best.values()].sort((a,b)=>b.marketCap-a.marketCap || a.ticker.localeCompare(b.ticker));
}
export function membershipCoverage(index, rows) {
  if(!index) return null;
  const {tickers,...meta}=index;
  const represented=new Set(rows.map(r=>indexCompanyKey(r.ticker)));
  return {...meta, representedCompanies:represented.size,
    missingMarketCapCompanies:rows.filter(r=>!(Number.isFinite(r.marketCap)&&r.marketCap>0)).map(r=>indexCompanyKey(r.ticker)),
    missingCompanies:[...new Set(tickers.map(indexCompanyKey))].filter(t=>!represented.has(t))};
}
export const indexSnapshotKey = index => 'index-'+index.id+'-'+(index.effectiveAt||index.reviewedAt);
