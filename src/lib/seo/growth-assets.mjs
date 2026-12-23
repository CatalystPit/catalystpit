import { canonicalSymbol } from '../ticker-alias.mjs';
import { isIngestableSymbol, tickerPath } from '../ticker-symbol.mjs';
import { xmlEscape, EVENT_DAYS, secFilingIdentity, eventPath } from './catalyst-evidence.mjs';

// Union the canonical ticker sitemap authority with named screener equities, including
// not-indexed equities. No volume, market cap, exchange or popularity cutoff.
export function alphabeticalDirectory(directory, eligible) {
  const stocks=new Map();
  for(const raw of eligible){
    const symbol=canonicalSymbol(raw);
    if(isIngestableSymbol(symbol))stocks.set(symbol,{symbol,href:tickerPath(symbol),name:null,indexable:true});
  }
  for(const stock of [...directory.cohorts.flatMap(c=>c.stocks),...directory.unclassifiedStocks]){
    stocks.set(stock.symbol,{...stock,indexable:stocks.get(stock.symbol)?.indexable===true});
  }
  const groups=new Map();
  for(const stock of stocks.values()){
    const letter=stock.symbol[0].toLowerCase();
    if(!groups.has(letter))groups.set(letter,[]);
    groups.get(letter).push(stock);
  }
  return {total:stocks.size,indexable:[...stocks.values()].filter(s=>s.indexable).length,
    groups:[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([letter,stocks])=>({letter,stocks:stocks.sort((a,b)=>a.symbol.localeCompare(b.symbol)),indexable:stocks.filter(s=>s.indexable).length>=2}))};
}

// All verified entries from the existing rolling dossier catalog, irrespective of
// the dossier's own indexability. A category is not an assertion of price causation.
export function filingDataset(events) {
  const unique=new Map();
  for(const e of events){
    const identity=secFilingIdentity(e.source);
    if(!identity || identity.accession!==e.accession || eventPath(e.accession)!==e.path ||
       !isIngestableSymbol(e.symbol) || !e.company || !Number.isFinite(Date.parse(e.filedAt)) ||
       !/^\d{4}-\d{2}-\d{2}$/.test(e.reportDate) || !e.topics?.length) continue;
    unique.set(e.accession,e);
  }
  const rows=[...unique.values()].sort((a,b)=>b.filedAt.localeCompare(a.filedAt)||a.accession.localeCompare(b.accession));
  if(!rows.length)return null;
  const groups=new Map(), days=new Map();
  for(const row of rows){
    const day=row.filedAt.slice(0,10);days.set(day,(days.get(day)||0)+1);
    for(const topic of new Map(row.topics.map(t=>[t.code,t])).values()){
      if(!/^\d\.\d{2}$/.test(topic.code))continue;
      if(!groups.has(topic.code))groups.set(topic.code,{code:topic.code,label:topic.label,rows:[]});
      groups.get(topic.code).rows.push(row);
    }
  }
  const topics=[...groups.values()].map(g=>({...g,issuers:new Set(g.rows.map(r=>secFilingIdentity(r.source).cik)).size})).sort((a,b)=>a.code.localeCompare(b.code));
  return {rows,topics,issuers:new Set(rows.map(r=>secFilingIdentity(r.source).cik)).size,latest:rows[0].filedAt,earliest:rows.at(-1).filedAt,counts:[...days].sort(([a],[b])=>a.localeCompare(b)),windowDays:EVENT_DAYS};
}
const csvCell=v=>{
  let s=String(v??'');
  if(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
};
export function filingCsv(d){
  return ['accession,symbol,company,report_date,filed_at_utc,item_codes,sec_url',...d.rows.map(r=>[r.accession,r.symbol,r.company,r.reportDate,r.filedAt,r.topics.map(t=>t.code).join(';'),r.source].map(csvCell).join(','))].join('\r\n')+'\r\n';
}
export const materialDataPath='/research/data';
export function datasetSchema(d,canonical){
  return {'@context':'https://schema.org','@type':'Dataset',name:'Recent material SEC Form 8-K filing catalog',
    description:'Verified material filing records with original EDGAR links, item codes and distinct filing and report dates.',
    url:canonical(materialDataPath),creator:{'@type':'Organization',name:'Catalyst Pit'},
    temporalCoverage:d.earliest.slice(0,10)+'/'+d.latest.slice(0,10),
    distribution:[{'@type':'DataDownload',encodingFormat:'text/csv',contentUrl:canonical(materialDataPath+'/material-filings.csv')}],
    isBasedOn:'https://www.sec.gov/edgar/search/'};
}
// Chart counts filing accessions by observed UTC filing date; no market-price feed.
export function filingChart(d,canonical){
  const max=Math.max(...d.counts.map(([,n])=>n),1), width=800, height=330, step=680/d.counts.length;
  const bars=d.counts.map(([day,n],i)=>'<g><title>'+xmlEscape(day+': '+n+' filings')+'</title><rect x="'+(65+i*step).toFixed(2)+'" y="'+(248-n/max*157).toFixed(2)+'" width="'+Math.max(1,step-3).toFixed(2)+'" height="'+(n/max*157).toFixed(2)+'" fill="#28664b"/></g>').join('');
  const label=xmlEscape(d.earliest.slice(0,10)+' to '+d.latest.slice(0,10)+' (UTC; dates with observed filings)');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-labelledby="title desc"><title id="title">Material SEC 8-K filings by observed filing date</title><desc id="desc">'+xmlEscape(d.counts.map(([day,n])=>day+': '+n).join('; '))+'</desc><rect width="800" height="330" fill="#ffffff"/><g font-family="system-ui,sans-serif" fill="#152c23"><text x="24" y="35" font-size="23" font-weight="700">Material SEC Form 8-K filings</text><text x="24" y="58" font-size="15">'+label+'</text><text x="24" y="79" font-size="14">'+d.rows.length+' unique accessions · '+d.issuers+' SEC issuers</text><text x="18" y="96" font-size="13">'+max+'</text><text x="32" y="249" font-size="13">0</text><path d="M60 90V248H756" fill="none" stroke="#8a9d92"/>'+bars+'<text x="24" y="278" font-size="12">Source: SEC EDGAR · observed catalog, not all SEC filings</text><text x="24" y="299" font-size="12">'+xmlEscape(canonical(materialDataPath))+'</text></g></svg>';
}
