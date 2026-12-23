/**
 * Render search-intent answers from the existing GUEST-SAFE ticker view only.
 * No new quote, provider, raw SEC, membership or database reads. No extrapolation
 * from missing fields, and no claim that a disclosure caused a price move.
 */
const finite = n => typeof n === 'number' && Number.isFinite(n);
const numberFormat = new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const usd = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
const compactUsd = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2});
const num = n => numberFormat.format(n);
const dollars = n => (Math.abs(n)>=1e6?compactUsd:usd).format(n);
const quote = n => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:n<1?4:2,...(n<0.01?{maximumSignificantDigits:4}:{})}).format(n);
const day = d => {
  if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(d))return null;
  const date=d.slice(0,10), parsed=Date.parse(date);
  return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===date?date:null;
};
const sec = url => typeof url==='string' && /^https:\/\/(www\.)?sec\.gov\//i.test(url) ? url : null;
const eventLink = x => typeof x?.eventPath==='string' && /^\/catalysts\/\d{10}-\d{2}-\d{6}$/.test(x.eventPath) ? x.eventPath : sec(x?.filingUrl);
const tickerLabel = (symbol, identity) => identity?.companyName ? identity.companyName + ' (' + symbol + ')' : symbol;
const latest = (rows, key) => [...(rows||[])].filter(r=>day(r?.[key])).sort((a,b)=>String(b[key]).localeCompare(String(a[key])));
const pct = n => num(n)+'%';
const facts = (rows) => rows.filter(Boolean).join('; ');
const link = (url, label) => url ? {url,label} : null;
export function stockAnswers(view) {
  if (!view?.symbol || typeof view.symbol!=='string') return [];
  const symbol = view.symbol, name=tickerLabel(symbol,view.identity);
  const asset=String(view.identity?.assetType||'').toUpperCase();
  const securityNoun=asset&&asset!=='STOCK'?'security':'stock';
  const out = [];
  const add=(id,question,answer,links=[])=>out.push({id,question,answer,links:links.filter(Boolean)});
  const filings=latest(view.filings?.recent,'filedAt');
  const tradeRows=latest(view.insiders?.recent,'filedDate');
  const congressRows=latest(view.congress?.recent,'disclosedDate');
  const change=view.performance?.changes?.find(row=>row.key==='d1'&&finite(row.pct)&&day(row.fromDate));
  const session=day(view.performance?.asOf);
  if (change && session && session===day(view.market?.asOf) && finite(view.market?.lastClose) && view.market.lastClose>0) {
    const direction=change.pct>0?'up':change.pct<0?'down':'unchanged';
    const sameDay=filings.filter(x=>day(x.filedAt)===session);
    const sameInsider=tradeRows.filter(x=>day(x.filedDate)===session);
    const sameCongress=congressRows.filter(x=>day(x.disclosedDate)===session);
    const evidence=facts([sameDay.length?num(sameDay.length)+' SEC Form 8-K filing(s) in the displayed filing history':null,sameInsider.length?num(sameInsider.length)+' displayed Form 4 transaction row(s) filed':null,sameCongress.length?num(sameCongress.length)+' displayed congressional disclosure row(s)':null]);
    add('price-move',direction==='unchanged'?'How did '+symbol+' trade in the latest completed session?':'Why was '+symbol+' '+securityNoun+' '+direction+' in the latest completed session?',
      name+' closed at '+quote(view.market.lastClose)+' on '+session+', '+(direction==='unchanged'?'unchanged':direction+' '+pct(Math.abs(change.pct)))+' from '+day(change.fromDate)+'. '+(evidence?'Same-calendar-date evidence in the public research includes '+evidence+'. Filing timing may differ from the trading session. ':'No same-date disclosure is shown in the available recent evidence. ')+'These observations do not establish why the price moved.',
      [link(eventLink(sameDay[0]),'Same-date SEC filing'),link('/scan','Compare market moves and evidence')]);
  }
  if(!out.some(a=>a.id==='price-move')&&day(view.market?.asOf)&&finite(view.market?.lastClose)&&view.market.lastClose>0) {
    add('last-close','What was the latest available '+symbol+' closing price?',
      name+' closed at '+quote(view.market.lastClose)+' on '+day(view.market.asOf)+'. This is a completed-session close, not an intraday quote. A comparable prior-session return is not available in this view.');
  }
  const w=view.insiders?.window;
  if(w && finite(w.trades)&&finite(w.buys)&&finite(w.sells)&&finite(w.windowDays)&&day(w.latestFilingDate)) {
    const recent=tradeRows.find(r=>r.action==='BUY'||r.action==='SELL');
    const trade=recent&&recent.person&&day(recent.transactionDate) ? ' Latest displayed purchase or sale filing: '+recent.person+' reported '+(recent.action==='BUY'?'a purchase':'a sale')+(finite(recent.shares)?' of '+num(recent.shares)+' shares':'')+' traded '+day(recent.transactionDate)+', filed '+day(recent.filedDate)+(recent.planned10b5_1===true?' under a reported 10b5-1 plan':'')+'.' : '';
    add('insider-trading','Are '+symbol+' insiders buying or selling?',
      'The available '+num(w.windowDays)+'-day Form 4 window for '+name+' contains '+num(w.buys)+' purchase and '+num(w.sells)+' sale transaction records'+(finite(w.other)?', plus '+num(w.other)+' other transaction records':'')+'. Latest included filing date: '+day(w.latestFilingDate)+'.'+trade+' Counts are transactions, not unique people or a prediction.',
      [link(sec(recent?.filingUrl),'Original Form 4'),link('/insiders','Insider trading tracker')]);
  }
  const ct=congressRows[0];
  if(ct?.member && ct.action && day(ct.transactionDate)) {
    add('congress','What congressional stock trades have been disclosed for '+symbol+'?',
      'The latest available disclosure in this public research is from '+ct.member+': '+ct.action.toLowerCase()+' on '+day(ct.transactionDate)+', disclosed '+day(ct.disclosedDate)+(ct.amountRange?' in the reported range '+ct.amountRange:'')+'. Disclosure is delayed; the reported range is not an exact transaction value.',
      [link('/politicians','Congressional disclosure tracker')]);
  }
  const inst=view.institutions;
  if(inst && day(inst.asOfQuarter) && finite(inst.holders) && inst.holders>0) {
    add('institutional','What is the reported institutional ownership of '+symbol+'?',
      num(inst.holders)+' reporting managers held positions in '+name+' in the available 13F rollup for the quarter ending '+day(inst.asOfQuarter)+(finite(inst.shares)?', reporting '+num(inst.shares)+' shares':'')+'. Quarterly positions are not current holdings, and the count does not establish whether managers bought or sold today.',
      [link('/institutions','Institutional filings and ownership')]);
  }
  const earnings=filings.find(r=>r.items?.includes('2.02'));
  if(earnings) add('earnings','What is the latest available '+symbol+' earnings disclosure?',
    name+' has a Form 8-K Item 2.02 (results of operations and financial condition) filing dated '+day(earnings.filedAt)+(day(earnings.reportDate)?', reporting an event dated '+day(earnings.reportDate):'')+'. Read the issuer filing for the actual results. This filing is not a forecast of the next earnings date.',
    [link(eventLink(earnings),'Read results filing'),link('/earnings-calendar','Earnings calendar')]);
  const fin=view.fundamentals;
  if(fin&&day(fin.ttmAsOf)){
    const parts=facts([finite(fin.revenueTtm)?'revenue '+dollars(fin.revenueTtm):null,finite(fin.revGrowthTtm)?'reported revenue growth '+pct(fin.revGrowthTtm):null,finite(fin.netIncomeTtm)?'net income '+dollars(fin.netIncomeTtm):null,finite(fin.freeCashFlow)?'free cash flow '+dollars(fin.freeCashFlow):null,finite(fin.netMargin)?'net margin '+pct(fin.netMargin):null,finite(fin.grossMargin)?'gross margin '+pct(fin.grossMargin):null,finite(fin.epsDilutedTtm)?'diluted EPS '+dollars(fin.epsDilutedTtm):null]);
    if(parts) add('financials','How are '+symbol+' revenue, earnings and cash flow performing?', 'For the trailing twelve months ending '+day(fin.ttmAsOf)+', '+name+' reported: '+parts+'. These are filed-period facts, not analyst estimates or current-quarter projections.');
  }
  const si=view.shortInterest;
  if(si&&day(si.settlementDate)&&finite(si.shares)&&si.shares>=0) {
    add('short-interest','What is the reported '+symbol+' short interest?',
      'For settlement '+day(si.settlementDate)+', available FINRA data reports '+num(si.shares)+' shares short for '+name+(finite(si.daysToCover)&&si.daysToCover>=0?', with '+num(si.daysToCover)+' reported days to cover':'')+'. This is settlement-date short interest, not daily short-sale volume or a real-time measure.',
      [link('/short-interest','Short-interest research'),link('/research/short-interest-vs-short-sale-volume','Short interest methodology')]);
  }
  if(filings.length){
    const e=filings[0], codes=(e.items||[]).filter(x=>/^\d\.\d{2}$/.test(x));
    if(codes.length) add('latest-catalyst','What are the latest SEC Form 8-K filings for '+symbol+'?',
      'The latest available Form 8-K filing for '+name+' was filed '+day(e.filedAt)+(day(e.reportDate)?' (reported event '+day(e.reportDate)+')':'')+'. Form 8-K item codes: '+codes.join(', ')+'. Review the reported items and official document; the event may not explain a price move.',
      [link(eventLink(e),'Read SEC filing research'),link('/catalysts','All-market filing monitor')]);
  }
  const latestNews=latest(view.news?.recent,'publishedAt')[0];
  if(latestNews?.headline) add('news','What is the latest available news for '+symbol+'?',
    'The most recent headline in the public ticker news view is dated '+day(latestNews.publishedAt)+': '+latestNews.headline+'. Reporting coverage and the underlying corporate disclosure are different sources; a headline alone does not establish price causation.',[link('/news','Latest market news'),link(eventLink(filings[0]),'Latest available issuer filing')]);
  return out;
}
