// Original public research from the already verified and deduplicated 8-K catalogue.
// Do not infer causality, ownership, a completed transaction, or a price move.
import { secFilingIdentity } from './catalyst-evidence.mjs';

export function filingPatterns(dataset) {
  if(!dataset?.rows?.length)return null;
  const pairs=new Map(), issuers=new Map();
  let multiple=0;
  for(const row of dataset.rows){
    const identity=secFilingIdentity(row.source);
    if(!identity)continue; // caller uses filingDataset, the source-validation authority
    const codes=[...new Set(row.topics.map(t=>t.code).filter(c=>/^\d\.\d{2}$/.test(c)))].sort();
    if(codes.length>1)multiple++;
    // Same issuer can have multiple share classes; aggregate by CIK, not symbol.
    const issuer=issuers.get(identity.cik)||{cik:identity.cik,filings:0,symbols:new Set()};
    issuer.filings++;issuer.symbols.add(row.symbol);issuers.set(identity.cik,issuer);
    for(let i=0;i<codes.length;i++)for(let j=i+1;j<codes.length;j++){
      const key=codes[i]+'|'+codes[j];
      const pair=pairs.get(key)||{left:codes[i],right:codes[j],filings:0,issuers:new Set(),example:row};
      pair.filings++;pair.issuers.add(identity.cik);pairs.set(key,pair);
    }
  }
  const rows=[...pairs.values()].map(p=>({...p,issuers:p.issuers.size})).sort((a,b)=>b.filings-a.filings||a.left.localeCompare(b.left)||a.right.localeCompare(b.right));
  return {from:dataset.earliest.slice(0,10),to:dataset.latest.slice(0,10),filings:dataset.rows.length,issuers:issuers.size,multiple,repeatIssuers:[...issuers.values()].filter(i=>i.filings>1).length,pairs:rows};
}
export function itemPairsCsv(study){
  const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  const header=['observed_from_utc','observed_to_utc','catalog_filings','item_a','item_b','co_reported_accessions','distinct_issuers','example_accession','example_sec_url'];
  return [header,...study.pairs.map(p=>[study.from,study.to,study.filings,p.left,p.right,p.filings,p.issuers,p.example.accession,p.example.source])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
}

// Chronological discovery of distinct securities in the rolling verified
// catalogue. The row limit belongs to the presentation, never eligibility.
export function recentIssuerEvents(dataset,now=Date.now(),days=7) {
  if(!dataset)return null;
  const bySymbol=new Map(), after=now-days*86400000;
  for(const row of dataset.rows){
    const date=Date.parse(row.filedAt);
    if(date<after||date>now||!Number.isFinite(date))continue;
    const group=bySymbol.get(row.symbol)||{symbol:row.symbol,company:row.company,latest:row,filings:0,topics:new Map()};
    group.filings++;if(row.filedAt>group.latest.filedAt)group.latest=row;
    for(const topic of row.topics)group.topics.set(topic.code,topic);
    bySymbol.set(row.symbol,group);
  }
  return [...bySymbol.values()].sort((a,b)=>b.latest.filedAt.localeCompare(a.latest.filedAt)||a.symbol.localeCompare(b.symbol)).map(g=>({...g,topics:[...g.topics.values()].sort((a,b)=>a.code.localeCompare(b.code))}));
}
