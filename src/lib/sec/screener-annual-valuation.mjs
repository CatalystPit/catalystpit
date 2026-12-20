// Use the authorized issuer equity cap, never price divided by issuer-wide cash
// flow or per-class shares. Only common stock and positive full-year cash flow.
export function currentFiscalYearEnd(fiscalYearEnd, asOf) {
  const validDate = d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
  if (!validDate(fiscalYearEnd) || !validDate(asOf)) return null;
  const age=(Date.parse(asOf)-Date.parse(fiscalYearEnd))/86400000;
  return age>=0 && age<=550 ? fiscalYearEnd : null;
}
export function priceToFiscalFreeCashFlow({marketCap, freeCashFlow, fiscalYearEnd, asOf, assetType, source, price}) {
  const positive = n=>typeof n==='number' && Number.isFinite(n) && n>0;
  if (source!=='sec' || assetType!=='Stock' || !positive(marketCap) || !positive(price) ||
      !positive(freeCashFlow) || !currentFiscalYearEnd(fiscalYearEnd,asOf)) return null;
  const v=marketCap/freeCashFlow;
  return positive(v)?v:null;
}
