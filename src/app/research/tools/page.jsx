import {pageMeta} from '../../../lib/seo';
import {FEATURE_INTENTS,WORKSPACE_INTENTS} from '../../../lib/seo/search-intents.mjs';
import {PUBLIC_SCREENS} from '../../../lib/screener-presets.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
export const metadata=pageMeta({title:'Free Stock Research Tools · Screener, Charts, Filings and Market News',description:'Find the right public stock research tool for stock prices, screeners, technical charts, news, insider trades, institutional holdings, and SEC filings.',path:'/research/tools'});
export default function ResearchTools(){
 return <CatalystLayout><h1>Find stock market research tools</h1>
  <p>Catalyst Pit is a free stock research platform combining stock screening, insider purchases, congressional trades, institutional 13F holdings and material SEC filings. Choose a question below and go directly to the research that answers it. Public data has source and reporting-date limits; missing coverage is not evidence of no activity.</p>
  <p><a href="/pricing" style={link}>Free research and ad-free pricing</a> · <a href="/research/research-platforms" style={link}>Compare stock research platforms</a></p>
  <section aria-label="Research tools by question" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,290px),1fr))',gap:10}}>
   {FEATURE_INTENTS.map(d=><article key={d.path} style={{...panel,margin:0}}><h2 style={{fontSize:18,margin:'0 0 6px'}}><a href={d.path} style={link}>{d.title}</a></h2><p style={{fontWeight:650,margin:'0 0 6px'}}>{d.question}</p><p style={{margin:0}}>{d.answer}</p>{d.related.length>0&&<p style={{fontSize:13,marginBottom:0}}>Related: {d.related.map((p,i)=><span key={p}>{i>0?' · ':''}<a href={p} style={link}>{FEATURE_INTENTS.find(r=>r.path===p)?.title||({'/charts':'Chart workspace','/compare':'Comparison workspace','/watchlist':'Watchlist','/portfolio':'Portfolio'}[p]||'Research guide')}</a></span>)}</p>}</article>)}
  </section>
  <h2>Learn how to use these tools</h2><p><a style={link} href="/learn">Catalyst Pit Academy</a> teaches market fundamentals, technical analysis, source verification and stock research; <a style={link} href="/learn/how-to-use-a-stock-screener">learn how to use a stock screener</a> with a reproducible exercise.</p>
  <h2>Ready-to-use stock screens</h2><p>Open an existing screen for the actual criteria, dated matches and links to the companies shown.</p>
  <ul>{PUBLIC_SCREENS.map(d=><li key={d.slug}><a style={link} href={'/research/screens/'+d.slug}>{d.heading}</a></li>)}</ul>
  <h2>Research workspaces and saved tools</h2>
  <ul>{WORKSPACE_INTENTS.filter(d=>d.landing).map(d=><li key={d.path}><a style={link} href={d.path}>{({'/charts':'Chart workspace','/compare':'Stock comparison workspace','/watchlist':'Watchlist','/portfolio':'Portfolio'})[d.path]}</a> — {d.state==='account-tool'?d.reason:'Interactive tool; use the linked research '+(d.path==='/charts'?'chart guide':'comparison guide')+' for public search.'} <a style={link} href={d.landing}>Guide</a></li>)}</ul>
  <p>For original research and data source standards, see <a style={link} href="/research">filing analysis</a> and <a style={link} href="/research/editorial-standards">editorial methodology</a>.</p>
 </CatalystLayout>
}
