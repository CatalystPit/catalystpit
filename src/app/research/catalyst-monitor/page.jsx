import {pageMeta} from '../../../lib/seo';
import {filingDataset} from '../../../lib/seo/growth-assets.mjs';
import {recentIssuerEvents} from '../../../lib/seo/filing-patterns.mjs';
import {recentEventDossiers} from '../../../lib/seo/catalyst-event.server.mjs';
import {readCrossSourceViews} from '../../../lib/rooms-server.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
import EventList from '../../catalysts/EventList';
export const revalidate=300;
export const metadata=pageMeta({title:'Stock catalyst monitor: new filings and cross-source market evidence',description:'Follow newly filed SEC material events across covered stocks, reported insider buying, congressional disclosures and institutional evidence. Inspect reporting dates, source links and evidence gaps.',path:'/research/catalyst-monitor'});
const day=v=>typeof v==='string'?v.slice(0,10):null;
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString().replace('T',' ').slice(0,16)+' UTC':null;
function EvidenceBoard({board}){
  if(!board)return <p>Cross-source evidence is currently unavailable; this is not evidence of a quiet market.</p>;
  return <>
    <p>Published evidence board{stamp(board.builtAt)?' built '+stamp(board.builtAt):''}. These ranked views consider the entire existing evidence board before limiting display rows. They are not a scan of every listed symbol with no evidence, and are not trade recommendations.</p>
    {Object.values(board.views||{}).map(v=><section key={v.view} id={v.view} style={panel}>
      <h3>{v.label}</h3><p>{v.blurb}</p>
      <p>{v.matched} matched of {v.considered} evidence-board rows; {v.rows.length} shown. <a href="/scan" style={link}>Full Pit Scan</a></p>
      {v.rows.map(row=><article key={row.ticker} style={{borderTop:'1px solid var(--cp-border)',paddingTop:10,marginTop:10}}>
        <h4 style={{margin:'0 0 5px'}}><a href={'/ticker/'+encodeURIComponent(row.ticker)} style={link}>{row.ticker}</a></h4>
        <p style={{margin:'4px 0'}}>{row.reason}</p>
        {(row.agree||[]).concat(row.disagree||[],row.mixed||[],row.minor||[]).filter(f=>f.reason).map((f,i)=><div key={f.family+'-'+i}><strong>{f.label}:</strong> {f.reason}</div>)}
        {(row.clocks||[]).map(clock=><div key={clock.family}>{clock.label}: event/quarter {day(clock.event)}, disclosed {day(clock.disclosed)}.</div>)}
        {typeof row.relVol==='number' && day(row.relVolSession)&&<div>Relative volume: {row.relVol.toFixed(2)}× on the completed session {day(row.relVolSession)}.</div>}
        {row.institutionsCoverage?.notYetReported>0&&<p style={{fontSize:13,margin:'4px 0'}}>Among {row.institutionsCoverage.comparableManagers} managers reporting in both quarters; {row.institutionsCoverage.notYetReported} prior holders have not yet reported and are not counted as sellers.</p>}
        {row.gaps?.length>0&&<p style={{fontSize:13,margin:'4px 0'}}>Evidence gaps: {row.gaps.map(g=>g.label+': '+g.reason).join('; ')}.</p>}
        <div style={{display:'flex',flexWrap:'wrap',gap:10,fontSize:13}}>{(row.links||[]).map((l,i)=><a style={link} key={i} href={l.url}>{l.label}</a>)}<a style={link} href={'/ticker/'+encodeURIComponent(row.ticker)}>Research and dates</a></div>
      </article>)}
    </section>)}
  </>;
}
export default async function CatalystMonitor(){
  const [events,board]=await Promise.all([recentEventDossiers().catch(()=>null),readCrossSourceViews()]);
  const latest=(events||[]).slice(0,30);
  const recent=recentIssuerEvents(filingDataset(events||[]));
  return <CatalystLayout>
    <h1>Stock catalyst monitor: new corporate filings and independent evidence</h1>
    <p>Track material company disclosures across the entire covered universe instead of a fixed ticker watchlist. Filing times, original documents, transaction dates and completed-session market readings make the evidence inspectable. A filing near a stock move does not establish its cause.</p>
    <section style={panel}><h2>Newest verified material SEC filings</h2>
      {latest.length?<><p>Latest accepted filing: {stamp(latest[0].filedAt)}. Showing the latest {latest.length} qualifying dossiers; <a style={link} href="/catalysts">browse every available dossier and date</a>.</p><EventList events={latest}/></>:<p>No verified recent filings are available in this read; coverage may be incomplete.</p>}
    </section>
    {recent&&<section style={panel}><h2>Recently filing securities across the market</h2>
      <p>{recent.length.toLocaleString('en-US')} distinct covered ticker symbols with qualifying material filings over the past seven days. The newest 30 distinct symbols are shown, with all of their observed material item codes in that window. No market-cap or popularity cutoff. <a style={link} href="/catalysts">Every filing by date</a> · <a style={link} href="/research/catalyst-topics">All observed topics</a>.</p>
      <ul style={{paddingLeft:22}}>{recent.slice(0,30).map(r=><li key={r.symbol} style={{padding:'6px 0'}}><a style={link} href={'/ticker/'+encodeURIComponent(r.symbol)}>{r.symbol} — {r.company}</a> · {r.filings} filing{r.filings===1?'':'s'} · {r.topics.map(t=>t.label).join('; ')} · <a style={link} href={r.latest.path}>Latest dossier, {day(r.latest.filedAt)}</a></li>)}</ul>
      <p><a style={link} href="/research/data">Underlying verified 8-K records and co-reported item study</a> · <a style={link} href="/research/data#issuer-activity">Free security-level dataset and widget</a> · <a style={link} href="/sitemap-catalysts.xml">Recently changed canonical ticker research index</a>.</p>
    </section>}
    <h2>Independent evidence across disclosures and market activity</h2>
    <EvidenceBoard board={board}/>
    <h2>Continue research</h2>
    <p><a style={link} href="/market-discovery">Completed-session market gainers, losers and unusual volume</a> · <a style={link} href="/earnings-calendar">Earnings schedule</a> · <a style={link} href="/news">Latest market news</a> · <a style={link} href="/research/market-intelligence">Original disclosure statistics</a> · <a style={link} href="/research/editorial-standards">Methodology</a></p>
  </CatalystLayout>;
}
