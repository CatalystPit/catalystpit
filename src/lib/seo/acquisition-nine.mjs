import {canonicalSymbol} from '../ticker-alias.mjs';
import {isIngestableSymbol,tickerPath} from '../ticker-symbol.mjs';
import {secFilingIdentity,xmlEscape} from './catalyst-evidence.mjs';

export const weeklyReportPath='/research/market-intelligence/report.svg';
export function stockFeedPath(raw){
  if(typeof raw!=='string'||!isIngestableSymbol(raw))return null;
  const sym=canonicalSymbol(raw.trim().toUpperCase());
  return isIngestableSymbol(sym)?tickerPath(sym)+'/feed.xml':null;
}
const day = value => {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value))return null;
  const n=Date.parse(value);
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===value.slice(0,10)?value.slice(0,10):null;
};
// Only the existing guest-safe public view: no quotes, holdings, headlines, prices,
// unpublished member rows or upstream fetch. An accession is a filing, not a trade.
export function stockFeed(view,canonical){
  const sym=view?.symbol;
  const path=stockFeedPath(sym);
  if(!path||sym!==canonicalSymbol(sym))return null;
  const byAccession=new Map();
  const add=(r,form,date)=>{
    // SEC's rendered Form 4 links include an XSL directory. Normalize just that
    // official path to the underlying SEC XML before the shared identity check.
    let raw=r?.filingUrl;
    if(typeof raw==='string')raw=raw.replace(/^(https:\/\/(?:www\.)?sec\.gov\/Archives\/edgar\/data\/\d+\/\d{18}\/)xslF345X\d+\//i,'$1');
    const source=secFilingIdentity(raw),filed=day(date);
    if(!source||!filed||byAccession.has(source.accession))return;
    const codes=form==='8-K'?(r.items||[]).filter(x=>/^\d\.\d{2}$/.test(x)):[];
    const title=sym+' SEC Form '+form+' filed '+filed;
    byAccession.set(source.accession,{title,source:source.url,filed,accession:source.accession,
      description:form==='8-K'?'Issuer filing'+(codes.length?' (SEC items '+[...new Set(codes)].join(', ')+')':'')+'. Read the original document for details.':'Public ownership-change filing. Filing date is not necessarily transaction date. Read the original Form 4.'});
  };
  for(const r of view.filings?.recent||[])add(r,'8-K',r.filedAt);
  for(const r of view.insiders?.recent||[])add(r,'4',r.filedDate);
  const e=xmlEscape;
  const items=[...byAccession.values()].sort((a,b)=>b.filed.localeCompare(a.filed)||a.accession.localeCompare(b.accession)).map(r=>
    '<item><title>'+e(r.title)+'</title><link>'+e(r.source)+'</link><guid isPermaLink="false">'+e('sec:'+r.accession)+'</guid><dc:date>'+e(r.filed)+'</dc:date><description>'+e(r.description)+'</description></item>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>'+e(sym+' SEC disclosure updates | Catalyst Pit')+'</title><link>'+e(canonical(tickerPath(sym)))+'</link><atom:link rel="self" type="application/rss+xml" href="'+e(canonical(path))+'"/><description>Recent public Form 8-K and Form 4 records available on Catalyst Pit. Coverage may be incomplete or delayed; an empty feed does not establish absence of filings.</description><language>en-US</language>'+items.join('\n')+'</channel></rss>';
}
// Projection only: use the two completed seven-day windows from marketIntelligence.
export function weeklyReportSvg(report,canonical){
  if(!report?.latest||!report?.prior)return null;
  const {latest:a,prior:b}=report;
  if(![a,b].every(x=>day(x.from)&&day(x.to)&&Number.isSafeInteger(x.filings)&&x.filings>=0&&Number.isSafeInteger(x.symbols)&&x.symbols>=0))return null;
  const e=xmlEscape;
  const rows=[['Latest completed 7 days',a,167],['Prior 7 days',b,275]];
  const max=Math.max(a.filings,b.filings,1);
  const bars=rows.map(([name,r,y])=>'<g><text x="32" y="'+y+'" font-size="18" font-weight="700">'+e(name+' · '+r.from+' to '+r.to)+'</text><rect x="32" y="'+(y+12)+'" width="'+(480*r.filings/max).toFixed(2)+'" height="32" rx="3" fill="#28664b"/><text x="32" y="'+(y+67)+'" font-size="17">'+e(r.filings+' filings · '+r.symbols+' distinct stock symbols')+'</text></g>').join('');
  const desc=rows.map(([n,r])=>n+': '+r.from+' to '+r.to+' UTC, '+r.filings+' filings across '+r.symbols+' symbols').join('; ');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="440" viewBox="0 0 720 440" role="img" aria-labelledby="title desc"><title id="title">Weekly material SEC disclosure report</title><desc id="desc">'+e(desc)+'</desc><rect width="720" height="440" fill="#f2f5ef"/><rect width="720" height="110" fill="#173e2a"/><g font-family="system-ui,sans-serif" fill="#fff"><text x="32" y="35" font-size="18" font-weight="700">CATALYST PIT RESEARCH</text><text x="32" y="76" font-size="27" font-weight="700">Weekly SEC disclosure activity</text></g><g font-family="system-ui,sans-serif" fill="#162c21">'+bars+'<text x="32" y="378" font-size="14">UTC filing dates · observed material Form 8-K catalog, not a census of EDGAR</text><text x="32" y="407" font-size="14">'+e(canonical('/research/market-intelligence'))+'</text></g></svg>';
}
