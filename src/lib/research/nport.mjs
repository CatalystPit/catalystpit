// SEC fund identities are separate from company CIK identities and sponsor 13F disclosures.
const symbolRe=/^[A-Z][A-Z0-9.\-]{0,9}$/;
export const tickerInput=x=>typeof x==='string'&&symbolRe.test(x.trim().toUpperCase())?x.trim().toUpperCase():null;
export const accessionInput=x=>typeof x==='string'&&/^\d{10}-\d{2}-\d{6}$/.test(x)?x:null;
const id=x=>/^S\d{9}$/.test(String(x))?String(x):null;
const cik=x=>/^\d{1,10}$/.test(String(x))&&Number(x)>0?String(Number(x)):null;
export function fundIdentity(doc,ticker){
  const fields=doc?.fields,rows=doc?.data;
  if(!Array.isArray(fields)||!Array.isArray(rows))return null;
  const indices=['cik','seriesId','classId','symbol'].map(k=>fields.indexOf(k));
  if(indices.some(i=>i<0))return null;
  const matched=rows.filter(r=>Array.isArray(r)&&r[indices[3]]===ticker)
    .map(r=>({cik:cik(r[indices[0]]),seriesId:id(r[indices[1]]),classId:String(r[indices[2]])}))
    .filter(r=>r.cik&&r.seriesId&&/^C\d{9}$/.test(r.classId));
  const keys=new Set(matched.map(r=>r.cik+'|'+r.seriesId+'|'+r.classId));
  return keys.size===1?{...matched[0],ticker}:null;
}
const xmlBlock=(xml,tag)=>new RegExp('<(?:[\\w-]+:)?'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?'+tag+'\\s*>','i').exec(xml)?.[1]??null;
function xmlText(xml,tag){
  const v=xmlBlock(xml,tag)?.trim();if(!v||v.includes('<'))return null;
  return v.replace(/&(?:amp|lt|gt|quot|apos);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[m]));
}
const num=(xml,tag)=>{const v=xmlText(xml,tag);return v!==null&&/^-?\d+(?:\.\d+)?$/.test(v)&&Number.isFinite(Number(v))?Number(v):null;};
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
export const filingURL=(cik,accession)=>'https://www.sec.gov/Archives/edgar/data/'+cik+'/'+accession.replaceAll('-','')+'/'+accession+'-index.htm';
export function nportReport(xml,identity,accession,filed=null){
  if(typeof xml!=='string'||xml.length>8_000_000||/<!DOCTYPE|<!ENTITY/i.test(xml)||!accessionInput(accession))return null;
  const header=xmlBlock(xml,'headerData'),gen=xmlBlock(xml,'genInfo'),info=xmlBlock(xml,'fundInfo');
  if(!header||!gen||!info||!/^NPORT-P(?:\/A)?$/.test(xmlText(header,'submissionType')||'')||
    xmlText(header,'isConfidential')!=='false'||cik(xmlText(gen,'regCik'))!==identity.cik||
    xmlText(gen,'seriesId')!==identity.seriesId)return null;
  const seriesClass=xmlBlock(header,'seriesClassInfo');
  if(seriesClass&&xmlText(seriesClass,'seriesId')!==identity.seriesId)return null;
  const asOf=xmlText(gen,'repPdDate');
  if(!validDate(asOf)||asOf>new Date().toISOString().slice(0,10)||(filed&&(!validDate(filed)||asOf>filed)))return null;
  const holdings=[];
  // N-PORT rows may be derivatives, debt or shorts; their filed signed weights are not normalized
  // or merged into a guessed stock ticker. Retain filed names, identifiers and categories.
  const iterable=xml.matchAll(/<(?:[\w-]+:)?invstOrSec(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?invstOrSec\s*>/gi);
  for(const match of iterable){
    const h=match[1],name=xmlText(h,'name'),title=xmlText(h,'title');
    if(!name&&!title)continue;
    holdings.push({name,title,cusip:xmlText(h,'cusip'),assetCategory:xmlText(h,'assetCat'),issuerCategory:xmlText(h,'issuerCat'),country:xmlText(h,'invCountry'),currency:xmlText(h,'curCd'),payoff:xmlText(h,'payoffProfile'),valueUSD:num(h,'valUSD'),weightPct:num(h,'pctVal')});
  }
  // Bound payload, but calculate allocations over the full report. A signed/derivative exposure
  // may be negative or above 100%; never force it into a pie chart or call it a long-only holding.
  const alloc=new Map();
  for(const h of holdings){
    if(h.weightPct===null)continue;
    const key=h.assetCategory||'Unclassified';alloc.set(key,(alloc.get(key)||0)+h.weightPct);
  }
  holdings.sort((a,b)=>(b.weightPct===null?-Infinity:Math.abs(b.weightPct))-(a.weightPct===null?-Infinity:Math.abs(a.weightPct)));
  return {ticker:identity.ticker,cik:identity.cik,seriesId:identity.seriesId,seriesName:xmlText(gen,'seriesName'),asOf,filed,accession,
    url:filingURL(identity.cik,accession),netAssets:num(info,'netAssets'),totalAssets:num(info,'totAssets'),liabilities:num(info,'totLiabs'),
    holdingsCount:holdings.length,weightedCount:holdings.filter(h=>h.weightPct!==null).length,
    holdings:holdings.slice(0,200),allocations:[...alloc].map(([category,weightPct])=>({category,weightPct})).sort((a,b)=>Math.abs(b.weightPct)-Math.abs(a.weightPct))};
}
export function nportCandidates(submissions,limit=8){
  const f=submissions?.filings?.recent;
  if(!Array.isArray(f?.form))return [];
  return f.form.flatMap((form,i)=>{
    const accession=accessionInput(f.accessionNumber?.[i]),filed=f.filingDate?.[i],doc=f.primaryDocument?.[i]?.split('/').at(-1);
    return /^NPORT-P(?:\/A)?$/.test(form)&&accession&&validDate(filed)&&/^[\w.-]+\.xml$/.test(doc||'')?[{accession,filed,doc}]:[];
  }).sort((a,b)=>b.filed.localeCompare(a.filed)).slice(0,limit);
}
