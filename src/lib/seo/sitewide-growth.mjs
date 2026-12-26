// Derive summaries exclusively from the existing guest-safe view and already-rendered answers.
export function researchSummary(view, answers = []) {
  const name = view?.identity?.companyName ? view.identity.companyName+' ('+view.symbol+')' : view?.symbol;
  if (!name) return '';
  const date = typeof view.market?.asOf === 'string' ? view.market.asOf.slice(0,10) : '';
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
  const labels = {'insider-trading':'Form 4 transactions',congress:'congressional disclosures',institutional:'13F holdings',earnings:'earnings disclosures',financials:'filed financials','short-interest':'reported short interest','price-move':'completed-session price and return','last-close':'completed-session price'};
  const available = [...new Set(answers.map(a=>labels[a.id]).filter(Boolean))];
  return name+' public research'+(available.length?' includes '+available.join(', '):' has limited dated evidence in this view')+'.'+(valid&&answers.some(a=>['price-move','last-close'].includes(a.id))?' Latest price session shown: '+date+'.':'')+' See the dated answers and source links below. Unavailable information is not evidence of no activity.';
}
const guides = [['Form 4 guide','/research'],['STOCK Act reporting guide','/research/stock-act-disclosures'],['Stock research platform comparison','/research/research-platforms']];
const hubs = [['Insider trading tracker','/insiders'],['Congress trades tracker','/politicians'],['Material SEC filings','/filings/material-8k']];
export function relatedResearch(path) {
  if(typeof path!=='string')return [];
  let links=[];
  if (/^\/ticker\/[A-Za-z0-9.\-]+(?:\/insiders)?$/.test(path)) links=[...hubs,...guides];
  else if (path==='/insiders'||path.startsWith('/insiders/')||path==='/politicians'||path.startsWith('/politicians/')) links=[...guides,...hubs];
  else if(path==='/research'||path.startsWith('/research/')||path==='/catalysts'||path.startsWith('/catalysts/')||path.startsWith('/filings/')) links=[...hubs,...guides];
  else if(['/screener','/scan','/markets','/market-discovery','/heatmap','/heatmap/research','/news','/institutions','/consensus','/etfs','/earnings-calendar','/short-interest','/dividends','/fear-greed'].includes(path)) links=[['Research tools','/research/tools'],['Stock directory','/research/stocks'],...guides];
  return links.filter(([,href])=>href!==path);
}
