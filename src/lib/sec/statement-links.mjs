export function secFilingIndex(cik,accn) {
  if (!/^\d{1,10}$/.test(String(cik)) || !/^\d{10}-\d{2}-\d{6}$/.test(accn||'')) return null;
  return 'https://www.sec.gov/Archives/edgar/data/'+Number(cik)+'/'+accn.replaceAll('-','')+'/'+accn+'-index.htm';
}
