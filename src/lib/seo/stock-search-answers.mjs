// Search-intent additions from exactly the same public guest view the ticker renders.
// Never fetch a provider, compute a new financial metric, or infer an event or price cause.
import { equityProfileFromView } from './equity-profile.mjs';
import { classifyItems } from '../eightk-items.mjs';
import { secFilingIdentity } from './catalyst-evidence.mjs';
import { canonicalSymbol } from '../ticker-alias.mjs';
import { isIngestableSymbol } from '../ticker-symbol.mjs';
const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:4});
const compact=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2});
const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const day=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(v))return null;const d=v.slice(0,10),n=Date.parse(d);return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===d?d:null};
const price=v=>v>0&&v<.01?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumSignificantDigits:4}).format(v):money.format(v);
const pct=v=>number.format(v)+'%';
const mk=(id,question,answer,links=[])=>({id,question,answer,links});
const link=(url,label)=>({url,label});
const rawName=v=>typeof v==='string'?v.trim():null;
// Long-tail event intent is derived from actual dated, primary-source SEC rows. Source codes
// describe what was filed (not that any transaction closed). Unknown and future codes are withheld.
export function latestSearchCatalyst(view,now=Date.now()){
 const today=new Date(now).toISOString().slice(0,10);
 const rows=(view?.filings?.recent||[]).filter(r=>day(r.filedAt)&&day(r.filedAt)<=today&&secFilingIdentity(r.filingUrl))
   .sort((a,b)=>String(b.filedAt).localeCompare(String(a.filedAt)));
 for(const r of rows){
   const codes=(r.items||[]).filter(c=>/^\d\.\d{2}$/.test(c)&&c!=='9.01');
   const info=classifyItems(codes.join(','));
   if(!info.material)continue;
   const topics=info.labels.filter(l=>!l.startsWith('Item '));
   if(topics.length)return {date:day(r.filedAt),codes:info.codes,topics,url:r.filingUrl};
 }
 return null;
}
export function stockSearchAnswers(view,now=Date.now()){
 const symbol=view?.symbol;
 if(!isIngestableSymbol(symbol)||canonicalSymbol(symbol)!==symbol)return [];
 const today=new Date(now).toISOString().slice(0,10);
 const id=view.identity||{},profile=equityProfileFromView(view),out=[];
 const name=profile?.name||rawName(id.companyName),label=name?name+' ('+symbol+')':symbol;
 const type=profile?.type||({ETF:'exchange-traded fund (ETF)'}[String(id.assetType||'').toUpperCase()])||'security';
 // An identity must be verified by the public model; no invented company or classification.
 if(profile){const facts=[id.exchange?'exchange: '+id.exchange:null,id.sector?'sector: '+id.sector:null,id.industry?'industry: '+id.industry:null,id.country?'country: '+id.country:null].filter(Boolean);
   out.push(mk('ticker-identity','What company is '+symbol+(type==='Stock'?' stock?':' ADR?'),label+' is classified as '+type+'. '+(facts.length?'Available company classification: '+facts.join('; ')+'. ':'')+'Research coverage varies by filing and trading history.',[link('/research/stocks','Find other stocks by ticker')]));
 }
 const p=view.performance,r=p?.range;
 if(day(p?.asOf)&&day(p.asOf)<=today&&!p.unavailableReason&&r&&finite(r.high)&&finite(r.low)&&r.high>=r.low&&r.low>0&&day(r.highDate)&&day(r.lowDate)&&day(r.highDate)<=day(p.asOf)&&day(r.lowDate)<=day(p.asOf)&&Number.isInteger(r.sessions)&&r.sessions>0){
   const window=r.sessions+'-session window';
   // Use published endpoints and actual number of sessions; do not compute a new range.
   out.push(mk('price-history','What is the '+symbol+' stock price history and high-low range?',label+' recorded a high of '+price(r.high)+' on '+day(r.highDate)+' and a low of '+price(r.low)+' on '+day(r.lowDate)+' over the '+window+' ('+r.sessions+' completed sessions through '+day(p.asOf)+').',[link('/research/technical-analysis','Historical charts and technical analysis')]));
 }
 const fin=view.fundamentals;
 if(day(fin?.ttmAsOf)&&day(fin.ttmAsOf)<=today){
   const fields=[['Total assets',fin.assets],['Total liabilities',fin.liabilities],['Shareholders’ equity',fin.equity],['Cash',fin.cash],['Reported total debt',fin.totalDebt]].filter(([,v])=>finite(v));
   if(fields.length)out.push(mk('balance-sheet','What are '+symbol+' assets, debt and cash on the balance sheet?',label+' available SEC-derived financial snapshot, period ending '+day(fin.ttmAsOf)+': '+fields.map(([k,v])=>k+' '+compact.format(v)).join('; ')+'. These are historical filed-period figures, not a current balance.',[link('/research/compare','Compare stock financials')]));
 }
 const d=view.dividend;
 if(day(d?.asOf)&&day(d.asOf)<=today&&finite(d.perShareAnnual)&&d.perShareAnnual>0){
   const yieldText=finite(d.yieldPct)&&d.yieldPct>=0&&day(d.yieldBasisDate)&&day(d.yieldBasisDate)<=today?' Displayed yield '+pct(d.yieldPct)+' using the close dated '+day(d.yieldBasisDate)+'.':'';
   out.push(mk('dividend','Does '+symbol+' pay a dividend and what is its reported annual rate?',label+' has a reported annual dividend rate of '+price(d.perShareAnnual)+' per share in the available data dated '+day(d.asOf)+'.'+yieldText+' This is not a prediction or a confirmed next payment date.',[link('/dividends','Confirmed dividend calendar')]));
 }
 const event=latestSearchCatalyst(view,now);
 if(event)out.push(mk('catalyst-topic','What stock catalyst did '+symbol+' report in its latest material SEC filing?',label+' filed an SEC Form 8-K on '+event.date+'. Reported item categories: '+event.topics.join(', ')+'. Item codes: '+event.codes.join(', ')+'. Read the primary filing to determine exactly what was announced or completed; this does not establish the cause of a price move.',[link(event.url,'Original SEC filing'),link('/research/catalyst-topics','Explore related SEC filing topics')]));
 return out;
}
