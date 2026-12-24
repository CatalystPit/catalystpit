import { recentIssuerEvents } from './filing-patterns.mjs';
import { xmlEscape } from './catalyst-evidence.mjs';
import { isValidSymbol,isIngestableSymbol } from '../ticker-symbol.mjs';
import { canonicalSymbol } from '../ticker-alias.mjs';

// Share only existing public disclosure answers, never the licensed close, price
// change, raw market feed, earnings estimate, private view state or account data.
// A security without a qualifying disclosure can still share a neutral research link.
const DISCLOSURE_ANSWERS={
  'insider-trading':'Insider disclosure','congress':'Congressional disclosure',
  'institutional':'Institutional holdings','earnings':'Filed earnings',
  'latest-catalyst':'Material SEC disclosure',
};
export function disclosureCards(symbol,answers){
  if(!isValidSymbol(symbol)||!isIngestableSymbol(symbol)||canonicalSymbol(symbol)!==symbol)return [];
  const cards=(answers||[]).filter(a=>Object.hasOwn(DISCLOSURE_ANSWERS,a.id)&&typeof a.answer==='string'&&a.answer.trim())
    .map(a=>({id:a.id,label:DISCLOSURE_ANSWERS[a.id],body:a.answer}));
  // No company names, dates or market numbers inferred from the symbol.
  return [{id:'research',label:'Free stock research',body:'Explore the available public filings, disclosure history, earnings and market research for this security. Coverage varies by dataset.'},...cards,{id:'market-moves',label:'Research market movements',body:'Explore market-movement research for this security. This card does not report a price, volume or movement ranking.'},{id:'earnings-calendar',label:'Research earnings schedule',body:'Check the linked security research and earnings calendar for available dates and disclosures. Earnings dates may change; no upcoming date is asserted here.'}];
}

// The existing filing catalog authority supplies deduplication, validated SEC
// identity and dates. This distinct export groups by security (not CIK), retaining
// every qualifying symbol; no capitalization, liquidity or popularity floor.
export function issuerActivity(dataset){
  if(!dataset?.latest||!Number.isFinite(Date.parse(dataset.latest)))return null;
  const end=Date.parse(dataset.latest), rows=recentIssuerEvents(dataset,end,7);
  if(!rows?.length)return null;
  return {from:new Date(end-7*86400000).toISOString(),to:new Date(end).toISOString(),rows};
}
const csvCell=v=>{
  let s=String(v??'');
  if(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
};
export function issuerActivityCsv(report){
  if(!report)return null;
  const head=['window_start_utc','window_end_utc','symbol','company','unique_accessions','material_item_codes','latest_filed_at_utc','latest_sec_url'];
  return [head,...report.rows.map(r=>[report.from,report.to,r.symbol,r.company,r.filings,r.topics.map(t=>t.code).join(';'),r.latest.filedAt,r.latest.source])]
    .map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
export const ISSUER_ACTIVITY_CSV='/research/data/issuer-activity.csv';
export const ISSUER_ACTIVITY_WIDGET='/research/data/issuer-activity.svg';
export const ISSUER_ACTIVITY_PAGE='/research/data#issuer-activity';
export function widgetEmbed(canonical){
  return '<a href="'+canonical(ISSUER_ACTIVITY_PAGE)+'"><img src="'+canonical(ISSUER_ACTIVITY_WIDGET)+'" alt="Latest observed material SEC filing activity by security" width="720" height="440" style="max-width:100%;height:auto"></a>';
}
export function issuerActivityWidget(report,canonical){
  if(!report)return null;
  const ranked=[...report.rows].sort((a,b)=>b.filings-a.filings||a.symbol.localeCompare(b.symbol)).slice(0,5);
  const max=Math.max(...ranked.map(r=>r.filings),1);
  const rows=ranked.map((r,i)=>{
    const y=130+i*49;
    return '<g><title>'+xmlEscape(r.symbol+': '+r.filings+' verified accessions')+'</title><text x="30" y="'+(y+17)+'" font-size="19" font-weight="700">'+xmlEscape(r.symbol)+'</text><rect x="163" y="'+y+'" width="'+(Math.max(4,450*r.filings/max)).toFixed(1)+'" height="21" rx="4" fill="#28744B"/><text x="686" y="'+(y+17)+'" text-anchor="end" font-size="19" font-weight="700">'+r.filings+'</text></g>';
  }).join('');
  const period=report.from.slice(0,10)+' – '+report.to.slice(0,10)+' UTC · seven days ending at latest observed filing';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 440" role="img" aria-labelledby="title desc"><title id="title">SEC material filings by count in the observed catalog</title><desc id="desc">'+xmlEscape(ranked.map(r=>r.symbol+': '+r.filings).join('; '))+'</desc><rect width="720" height="440" rx="12" fill="#F7F9F5"/><g font-family="system-ui,sans-serif" fill="#152C23"><text x="30" y="32" font-size="19" font-weight="700" fill="#1E5C38">CATALYST PIT</text><text x="30" y="66" font-size="25" font-weight="700">SEC material filings by count</text><text x="30" y="92" font-size="14">'+xmlEscape(period)+'</text><text x="30" y="113" font-size="13">'+report.rows.length+' observed securities · top '+ranked.length+' by distinct accessions</text>'+rows+'<path d="M30 380H690" stroke="#C9D9CE"/><text x="30" y="402" font-size="13">SEC EDGAR · observed catalog, not all filings · not a trading signal</text><text x="30" y="423" font-size="13" fill="#1E5C38">'+xmlEscape(canonical(ISSUER_ACTIVITY_PAGE))+'</text></g></svg>';
}

export function issuerActivitySchema(report,canonical){
  if(!report)return null;
  return {'@context':'https://schema.org','@type':'Dataset',name:'Observed material SEC filings by security',
    description:'Security-level counts of distinct verified material Form 8-K accessions in the seven days ending at the latest observed filing, with SEC source links. Not a complete EDGAR census.',
    url:canonical(ISSUER_ACTIVITY_PAGE),temporalCoverage:report.from+'/'+report.to,
    creator:{'@type':'Organization',name:'Catalyst Pit',url:canonical('/')},
    isBasedOn:'https://www.sec.gov/edgar/search/',distribution:{'@type':'DataDownload',encodingFormat:'text/csv',contentUrl:canonical(ISSUER_ACTIVITY_CSV)}};
}
