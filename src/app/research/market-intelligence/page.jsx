import { pageMeta,canonical,SITE_NAME } from '../../../lib/seo';
import { readMarketIntelligence,readPublicInsiderActivity,readCongressPurchaseRanks } from '../../../lib/seo/market-intelligence.server.mjs';
import {reconciliationCoverage} from '../../../lib/seo/market-intelligence.mjs';
import ResearchShare from '../ResearchShare';
import { PURCHASE_WIDGET,purchaseWidgetEmbed,weeklyPurchaseWidget } from '../../../lib/seo/weekly-purchase-widget.mjs';
import { weeklyReportPath } from '../../../lib/seo/acquisition-nine.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
export const revalidate=900;
const title='Insider buying today and this week, congressional purchases and SEC filing statistics';
const description='Original Catalyst Pit analysis of verified material SEC filings across covered securities, with two completed seven-day disclosure windows, filing counts by item code, the latest public Form 4 purchase and sale statistics, seven-day insider buying rankings and congressional purchases.';
export const metadata=pageMeta({title,description,path:'/research/market-intelligence'});
const number=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('en-US'):'Unavailable';
const money=n=>typeof n==='number'&&Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2}).format(n):'Unavailable';
const pct=v=>v==null?'Unavailable':new Intl.NumberFormat('en-US',{style:'percent',maximumFractionDigits:1}).format(v);
const range=s=>s.from+' to '+s.to+' (UTC)';
const cell={padding:'7px 10px',borderBottom:'1px solid var(--cp-border)',textAlign:'left'};
const table={width:'100%',borderCollapse:'collapse',fontSize:14};
function Activity({activity}){
  if(!activity)return <p>Public Form 4 activity report is currently unavailable; this does not mean no insider trades were filed.</p>;
  return <section id="insider-buying-today" style={panel}>
    <h2>Insider buying and selling: {activity.day}</h2>
    <p>Latest available public filing day, not the transaction day. The market-wide totals use the existing Form 4 economic-record and price reconciliation rules.</p>
    <div style={{overflowX:'auto'}}>
      <table style={table}><thead><tr><th style={cell}>Metric</th><th style={cell}>Purchases</th><th style={cell}>Sales</th></tr></thead>
        <tbody>{[['Transaction records','lines',number],['Distinct stocks','companies',number],['Reconciled value','value',money],['Reconciled records','reconciledLines',number],['Unpriced records','unpriced',number],['Price mismatch records','irreconcilable',number]].map(([label,key,fmt])=><tr key={key}><th style={cell} scope="row">{label}</th><td style={cell}>{fmt(activity.buys[key])}</td><td style={cell}>{fmt(activity.sells[key])}</td></tr>)}</tbody>
      </table>
    </div>
    {[[activity.topBuys,'Largest reconciled purchases'],[activity.topSells,'Largest reconciled sales']].map(([rows,heading])=><div key={heading}>
      <h3>{heading}</h3>{rows.length?<ol>{rows.map((r,i)=><li key={r.ticker+'-'+i}><a style={link} href={'/ticker/'+encodeURIComponent(r.ticker)}>{r.ticker}</a> — {r.executive||'Reporting owner'}{r.role?' ('+r.role+')':''}: {money(r.value)} across {number(r.lines)} records, latest filing {r.filed||'date unavailable'}{r.filingUrl&&<> · <a style={link} href={r.filingUrl}>SEC filing</a></>}</li>)}</ol>:<p>No reconciled ranking is available for this side.</p>}
    </div>)}
    <h3>Price reconciliation coverage</h3><p>On {activity.day}, <strong>{pct(reconciliationCoverage(activity.buys))} of visible purchase records</strong> and <strong>{pct(reconciliationCoverage(activity.sells))} of visible sale records</strong> had reconciled prices ({number(activity.buys.reconciledLines)} of {number(activity.buys.lines)} purchases; {number(activity.sells.reconciledLines)} of {number(activity.sells.lines)} sales). This is record-count coverage, not dollar coverage or a trading signal. Missing prices are excluded, not assumed zero. A zero-record side has no coverage percentage.</p><h3>Recent public filing-day activity</h3>
    <div style={{overflowX:'auto'}}><table style={table}><thead><tr><th style={cell}>Filing date</th><th style={cell}>Purchase records</th><th style={cell}>Sale records</th></tr></thead><tbody>{activity.days.map(d=><tr key={d.day}><td style={cell}>{d.day}</td><td style={cell}>{number(d.buys)}</td><td style={cell}>{number(d.sells)}</td></tr>)}</tbody></table></div>
    <p><a style={link} href="/insiders">Full insider tracker</a> · <a style={link} href="/insiders/ceo-cfo-buying">CEO and CFO buying</a> · <a style={link} href="/insiders/cluster-buys">Cluster buying</a></p>
  </section>;
}
function WeeklyBuying({weekly}){
  return <section id="insider-buying-week" style={panel}>
    <h2>Stocks with the largest insider purchases this week</h2>
    {weekly?<><p>Seven calendar filing dates ending on the latest available public filing day: {weekly.from} through {weekly.to}, inclusive. {number(weekly.symbols)} symbols had qualifying purchase records; {number(weekly.rankedSymbols)} had positive reconciled purchase values. All recorded symbols were considered before ranking.</p>
    <p>Ranked by the sum of publicly visible, price-reconciled Form 4 purchase records only. Excludes derivative transactions, duplicate economic records and superseded filings. Values may be partial; unmatched prices are excluded rather than treated as zero. Filed dates are not trade dates.</p>
    {weekly.rows.length?<div style={{overflowX:'auto'}}><table style={table}><thead><tr><th style={cell}>Security</th><th style={cell}>Reconciled purchases</th><th style={cell}>Reconciled / recorded lines</th><th style={cell}>Source example</th></tr></thead><tbody>{weekly.rows.map(r=><tr key={r.ticker}><th scope="row" style={cell}><a style={link} href={'/ticker/'+encodeURIComponent(r.ticker)}>{r.ticker}</a></th><td style={cell}>{money(r.value)}</td><td style={cell}>{number(r.reconciled)} / {number(r.lines)}</td><td style={cell}>{r.filingUrl?<a style={link} href={r.filingUrl}>SEC Form 4</a>:'Unavailable'}</td></tr>)}</tbody></table></div>:<p>No positive reconciled purchase values are available for this window.</p>}</>:<p>The public weekly ranking is unavailable. No zero values are inferred.</p>}
    {weeklyPurchaseWidget(weekly,canonical)&&<><h3>Share or embed this ranking</h3><p>Publishers may cite this dated Catalyst Pit graphic, based on the same public Form 4 ranking above. The image is rolling; retain the period and original SEC links for historical citations.</p><img src={PURCHASE_WIDGET} width="720" height="440" alt="Seven-day public Form 4 purchase ranking" style={{display:'block',maxWidth:'100%',height:'auto'}} loading="lazy"/><p><a data-google-vignette="false" download="CatalystPit-weekly-purchases.svg" href={PURCHASE_WIDGET} style={link}>Save graphic</a></p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:13}}>{purchaseWidgetEmbed(canonical)}</pre></>}
    <p><a style={link} href="/insiders">Research the full Form 4 tracker</a></p>
  </section>;
}
function CongressionalBuying({rows}){
  return <section id="congressional-purchases" style={panel}>
    <h2>Most reported congressional purchases by security</h2>
    <p>Recorded purchases with transaction dates in the existing rolling 30-day Congress window. This is a count of reported purchase records, not dollars, number of lawmakers, or a live trading signal. Reporting delays mean the latest transactions may be missing. All reported instruments, including options where present, are included.</p>
    {rows===null?<p>Congressional rankings are temporarily unavailable.</p>:rows.length?<ol>{rows.map(r=><li key={r.ticker}><a style={link} href={'/ticker/'+encodeURIComponent(r.ticker)}>{r.ticker}</a> — {number(r.buys)} reported purchase records</li>)}</ol>:<p>No reported purchase records in the available window.</p>}
    <p><a style={link} href="/politicians">Explore the original congressional disclosure tracker</a></p>
  </section>;
}
export default async function MarketIntelligence(){
  const [report,activity,congress]=await Promise.all([readMarketIntelligence(),readPublicInsiderActivity(),readCongressPurchaseRanks()]);
  const schema=report?{'@context':'https://schema.org','@type':'Dataset',name:title,description,url:canonical('/research/market-intelligence'),creator:{'@type':'Organization',name:SITE_NAME,url:canonical('/')},temporalCoverage:report.prior.from+'/'+report.latest.to,isBasedOn:canonical('/catalysts'),distribution:{'@type':'DataDownload',encodingFormat:'text/csv',contentUrl:canonical('/research/market-intelligence/report.csv')}}:null;
  return <CatalystLayout>
    {schema&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(schema)}}/>}
    <h1>Market intelligence: SEC filing statistics and insider buying</h1>
    <p><a style={link} href="#insider-buying-today">Latest public insider buying</a> · <a style={link} href="#insider-buying-week">Seven-day insider purchases</a> · <a style={link} href="#congressional-purchases">Congressional purchases</a> · <a style={link} href="/research/catalyst-monitor">Institutional accumulation evidence</a> · <a style={link} href="/research/data#issuer-activity">Free widgets and data</a></p>
    <p>Original market-wide disclosure research from Catalyst Pit. Explore where corporate filing activity is concentrated, from the largest companies to smaller issuers, using the same verified evidence available on individual stock research pages.</p>
    {report?<section style={panel}>
      <h2>Material Form 8-K activity</h2>
      <p><strong>{number(report.latest.filings)} qualifying SEC filings across {number(report.latest.symbols)} distinct stock symbols</strong> in {range(report.latest)}. Prior seven days: {number(report.prior.filings)} filings across {number(report.prior.symbols)} symbols ({range(report.prior)}).</p>
      <p><a data-google-vignette="false" download href="/research/market-intelligence/report.csv" style={link}>Download disclosure statistics (CSV)</a> · <a href="/catalysts" style={link}>Inspect original filings by date</a></p>
      <img src={weeklyReportPath} alt="Latest and prior completed seven-day material SEC Form 8-K disclosure activity" width="720" height="440" style={{display:'block',maxWidth:'100%',height:'auto'}}/>
      <p><a data-google-vignette="false" download="CatalystPit-weekly-SEC-report.svg" href={weeklyReportPath} style={link}>Save the weekly report graphic</a> · <a data-google-vignette="false" href="https://newsletter.catalystpit.com/?utm_source=catalystpit&utm_medium=website&utm_campaign=weekly_report" style={link}>Get the free market brief</a></p>
      <ResearchShare title={'Weekly SEC disclosure activity through '+report.latest.to} url={canonical('/research/market-intelligence')}/>
      <h3>Filings by SEC item code</h3>
      <div style={{overflowX:'auto'}}><table style={table}><thead><tr><th style={cell}>SEC item</th><th style={cell}>Latest 7 days</th><th style={cell}>Prior 7 days</th></tr></thead><tbody>{[...new Map([...report.prior.topics,...report.latest.topics].map(t=>[t.code,t])).values()].sort((a,b)=>(report.latest.topics.find(t=>t.code===b.code)?.count||0)-(report.latest.topics.find(t=>t.code===a.code)?.count||0)||a.code.localeCompare(b.code)).map(t=><tr key={t.code}><th scope="row" style={cell}>{t.code} — {t.label}</th><td style={cell}>{number(report.latest.topics.find(x=>x.code===t.code)?.count||0)}</td><td style={cell}>{number(report.prior.topics.find(x=>x.code===t.code)?.count||0)}</td></tr>)}</tbody></table></div>
      <h3>Most frequently disclosed symbols</h3>
      {report.latest.issuers.length?<ol>{report.latest.issuers.slice(0,15).map(r=><li key={r.symbol}><a style={link} href={'/ticker/'+encodeURIComponent(r.symbol)}>{r.symbol}</a> — {number(r.count)} qualifying filings</li>)}</ol>:<p>No qualifying filings in this window.</p>}
      <h3>Daily source archives</h3>
      <ul>{report.latest.days.map(r=><li key={r.day}><a style={link} href={'/catalysts/day/'+r.day}>{r.day}</a> — {number(r.count)} filings</li>)}</ul>
      <h3>Methodology and limitations</h3>
      <p>We count unique verified SEC Form 8-K accession numbers with qualifying material items, accepted within each complete UTC date window. Every covered symbol is eligible; no market-cap or popularity whitelist is applied. A single filing can contain multiple items and count once in each applicable item category, so item counts do not sum to total filings. Amendments are distinct accession numbers. Counts describe the Catalyst Pit ingested catalogue, not every EDGAR submission; late ingestion or corrections can revise the report. No price causation or investment signal is inferred.</p>
    </section>:<p>The verified SEC filing report is currently unavailable. We do not publish zero as a substitute for missing data.</p>}
    <Activity activity={activity}/>
    <WeeklyBuying weekly={activity?.weekly}/>
    <CongressionalBuying rows={congress}/>
    <section style={panel}><h2>Institutional accumulation and net additions</h2><p>Explore the existing evidence board for securities with comparable reporting managers making net additions alongside material SEC filings. The comparison is between reported quarters, not current ownership or a complete 13F ranking.</p><a style={link} href="/research/catalyst-monitor">View institutional-position evidence</a></section>
    <h2>More market-wide research</h2>
    <p><a style={link} href="/research/catalyst-monitor">Cross-source catalyst monitor</a> · <a style={link} href="/market-discovery">Price and volume rankings</a> · <a style={link} href="/politicians">Congressional trades</a> · <a style={link} href="/institutions">Institutional positions</a> · <a style={link} href="/earnings-calendar">Earnings calendar</a></p>
    <h2>Cite the report</h2>
    <p>Use Catalyst Pit, “Market intelligence: SEC filing statistics and insider buying”, the explicit window or filing date above, and this canonical URL. Link through to the original SEC source when discussing a particular issuer. <a style={link} href="/research/editorial-standards">Editorial standards and corrections</a>.</p>
  </CatalystLayout>;
}
