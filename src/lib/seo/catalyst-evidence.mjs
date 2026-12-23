import { classifyItems } from '../eightk-items.mjs';
import { isIngestableSymbol, tickerPath } from '../ticker-symbol.mjs';
import { canonicalSymbol } from '../ticker-alias.mjs';
import { displayCompanyName } from '../company-name.mjs';

export const EVENT_DAYS = 30;
export const CONTEXT_DAYS = 30;
const DAY = 86400000;
const ACC = /^\d{10}-\d{2}-\d{6}$/;
export const eventPath = accession => ACC.test(String(accession ?? '')) ? '/catalysts/' + accession : null;
export const xmlEscape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');

export function secFilingIdentity(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || !['www.sec.gov','sec.gov'].includes(u.hostname) || u.port || u.username || u.password || u.search || u.hash) return null;
    const m = u.pathname.match(/^\/Archives\/edgar\/data\/(\d+)\/(\d{18})\/[A-Za-z0-9_.-]+$/i);
    if (!m) return null;
    const digits = m[2];
    return { cik: m[1].replace(/^0+(?=\d)/,''), accession: digits.slice(0,10)+'-'+digits.slice(10,12)+'-'+digits.slice(12), url: u.href };
  } catch { return null; }
}
const materialCodes = items => [...new Set(classifyItems(Array.isArray(items) ? items.join(',') : items).codes)]
  .filter(code => /^\d\.\d{2}$/.test(code) && classifyItems(code).material);
const date = raw => {
  const d = new Date(raw == null || raw === '' ? NaN : raw);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};
const reportDay = raw => {
  const s = raw instanceof Date ? raw.toISOString().slice(0,10) : String(raw??'');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && date(s)?.slice(0,10) === s ? s : null;
};
const label = code => code === '3.02' ? 'Unregistered sales of equity securities' :
  code === '3.01' ? 'Listing compliance or delisting notice' :
  code === '4.02' ? 'Non-reliance on financial statements or audit report' : classifyItems(code).primaryLabel;

export function verifiedFiling(row, now = Date.now()) {
  if (!row || row.material !== true || !eventPath(row.accession)) return null;
  const cik = String(row.cik??'').replace(/^0+(?=\d)/,'');
  const identity = [row.primary_doc_url,row.filing_url].map(secFilingIdentity).find(i=>i?.accession===row.accession && i.cik===cik);
  if (!identity) return null;
  const symbol = canonicalSymbol(String(row.ticker??'').trim()), company = displayCompanyName(String(row.company??'').trim());
  if (!isIngestableSymbol(symbol) || !company || company.toUpperCase() === symbol || !/[a-z]/i.test(company)) return null;
  const filedAt = date(row.filed_at), reportDate = reportDay(row.report_date);
  if (!filedAt || Date.parse(filedAt) > now || !reportDate || reportDate > filedAt.slice(0,10)) return null;
  const codes = materialCodes(row.items);
  if (!codes.length || classifyItems(row.items).codes.some(x=>!/^\d\.\d{2}$/.test(x))) return null;
  return { accession: row.accession, cik, symbol, company, filedAt, reportDate, codes,
    topics: codes.map(code => ({code, label: label(code)})), source: identity.url, path: eventPath(row.accession) };
}
export const eventTitle = event => event.company + ' (' + event.symbol + '): ' + event.topics.map(t=>t.label).join(' and ') + ' — SEC filing ' + event.filedAt.slice(0,10);
export const eventDescription = event => event.company+' ('+event.symbol+') reported '+event.topics.map(t=>'Item '+t.code+' ('+t.label+')').join(', ')+' in a filing dated '+event.filedAt.slice(0,10)+'. Read the original SEC document and related filing history.';
const sameIssuer = (a,b) => a.cik === b.cik && a.symbol === b.symbol;
function assemble(event, candidates) {
  const time = Date.parse(event.filedAt);
  const related = candidates.filter(e=>e.accession!==event.accession && sameIssuer(event,e) &&
    Date.parse(e.filedAt) < time && Date.parse(e.filedAt) >= time-CONTEXT_DAYS*DAY)
    .sort((a,b)=>b.filedAt.localeCompare(a.filedAt)||a.accession.localeCompare(b.accession));
  return { ...event, related: related.slice(0,8), priorCount: related.length, indexable: event.codes.length>=2 || related.length>0 };
}
export function buildDossier(row, previous, now = Date.now()) {
  const event = verifiedFiling(row,now);
  if (!event) return null;
  const unique = new Map(previous.map(r=>verifiedFiling(r,now)).filter(e=>e && sameIssuer(event,e)).map(e=>[e.accession,e]));
  return assemble(event,[...unique.values()]);
}
export function collectEventDossiers(rows, now = Date.now()) {
  const unique = new Map(rows.map(r=>verifiedFiling(r,now)).filter(Boolean).map(e=>[e.accession,e]));
  const groups = new Map();
  for (const e of unique.values()) {
    const key = e.cik+'|'+e.symbol;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(e);
  }
  return [...unique.values()].filter(e=>Date.parse(e.filedAt)>=now-EVENT_DAYS*DAY)
    .map(e=>assemble(e,groups.get(e.cik+'|'+e.symbol)))
    .sort((a,b)=>b.filedAt.localeCompare(a.filedAt)||a.accession.localeCompare(b.accession));
}
export function eventSitemapXml(events, canonical) {
  const entries = events.filter(e=>e.indexable);
  if (entries.length > 50000) throw Error('Event sitemap exceeds protocol capacity');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    entries.map(e=>'<url><loc>'+xmlEscape(canonical(e.path))+'</loc></url>').join('\n')+'</urlset>';
}
export function tickerEventLinks(view) {
  return (view?.filings?.recent??[]).flatMap(r=>{
    const source = secFilingIdentity(r.filingUrl);
    const codes = materialCodes(r.items);
    if (!r.eventPath || !codes.length || !r.reportDate || !r.filedAt) return [];
    if (source && r.eventPath !== eventPath(source.accession)) return [];
    return [{path:r.eventPath, title:codes.map(label).join(' / ')+' — '+r.filedAt.slice(0,10)}];
  }).filter((e,i,all)=>all.findIndex(x=>x.path===e.path)===i);
}
export const stockResearchPath = event => tickerPath(event.symbol);
export function eventCitation(event, canonical) {
  return {'@context':'https://schema.org','@type':'WebPage',name:eventTitle(event),description:eventDescription(event),
    url:canonical(event.path),about:{'@type':'Organization',name:event.company},citation:[event.source,...event.related.map(e=>e.source)]};
}

// Lightweight date navigation preserves every event, rather than selecting a stock shortlist.
export function eventDateGroups(events) {
  const counts = new Map();
  for (const e of events) { const day=e.filedAt.slice(0,10); counts.set(day,(counts.get(day)||0)+1); }
  return [...counts].sort(([a],[b])=>b.localeCompare(a)).map(([day,count])=>({day,count}));
}
export function eventsOnDate(events,day) {
  return events.filter(e=>e.filedAt.slice(0,10)===day);
}
