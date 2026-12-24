import ResearchShare from '../../research/ResearchShare';
import DisclosureCard from '../../research/DisclosureCard';
import { stockFeedPath } from '../../../lib/seo/acquisition-nine.mjs';
import { disclosureCards } from '../../../lib/seo/distribution-assets.mjs';
import { canonical } from '../../../lib/seo';
import { cohortPath,isResearchEquity } from '../../../lib/seo/universe-research.mjs';
import { stockAnswers } from '../../../lib/seo/stock-answers.mjs';
export default function StockAnswers({view}) {
  const answers=stockAnswers(view);
  if(!view?.symbol) return null;
  const classified=isResearchEquity(view.identity?.assetType)&&!!view.identity?.companyName;
  const industry=classified?view.identity?.industry:null;
  const sector=classified?view.identity?.sector:null;
  const industryUrl=cohortPath('industry',industry),sectorUrl=cohortPath('sector',sector);
  return <section aria-label={view.symbol+' research answers'} style={{padding:'16px',marginTop:14,border:'1px solid var(--cp-border)',borderRadius:8,background:'var(--cp-white)',overflowWrap:'anywhere'}}>
    <h2 style={{fontSize:19,margin:'0 0 12px'}}>{view.symbol} research{answers.length?': available price, disclosure and financial answers':' directory and related resources'}</h2>
    {answers.length>0&&<dl style={{margin:0,display:'grid',gap:12,gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,300px),1fr))'}}>
      {answers.map(a=><div key={a.id} style={{border:'1px solid var(--cp-border)',padding:12,borderRadius:6}}>
        <dt style={{fontWeight:700,fontSize:15}}>{a.question}</dt><dd style={{margin:'6px 0 0',lineHeight:1.55,fontSize:14}}>{a.answer}
          {a.links.length>0&&<div style={{marginTop:6,display:'flex',gap:10,flexWrap:'wrap'}}>{a.links.map(l=><a key={l.url} href={l.url} style={{color:'var(--cp-green)',textDecoration:'underline'}}>{l.label}</a>)}</div>}
        </dd>
      </div>)}
    </dl>}
    <ResearchShare title={view.symbol+' research on Catalyst Pit'} url={canonical('/ticker/'+view.symbol)} />
    <DisclosureCard symbol={view.symbol} cards={disclosureCards(view.symbol,answers)} url={canonical('/ticker/'+view.symbol)} />
    <section aria-label="Follow this security" style={{padding:12,margin:'14px 0',border:'1px solid var(--cp-border)',borderRadius:8}}>
      <h3 style={{fontSize:16,margin:'0 0 6px'}}>Follow {view.symbol} disclosures for free</h3>
      <p style={{fontSize:14,margin:'0 0 8px'}}>Use the Alerts control on this stock to choose in-app public evidence updates with a free account. Alerts may be delayed or incomplete; delivery is not guaranteed. RSS needs no account.</p>
      <div style={{display:'flex',flexWrap:'wrap',gap:12,fontSize:14,alignItems:'center'}}>
        {stockFeedPath(view.symbol)&&<a data-google-vignette="false" href={stockFeedPath(view.symbol)} style={{color:'var(--cp-green)',fontWeight:700}}>Subscribe to {view.symbol} SEC RSS</a>}
        <a data-google-vignette="false" href="/watchlist" style={{color:'var(--cp-green)'}}>Manage your free watchlist</a>
        <a data-google-vignette="false" href="https://newsletter.catalystpit.com/?utm_source=catalystpit&utm_medium=website&utm_campaign=stock_research" style={{color:'var(--cp-green)',fontWeight:600}}>Get the free market brief</a>
        <a data-google-vignette="false" href="/research/feed.xml" style={{color:'var(--cp-green)'}}>All original research RSS</a>
      </div>
    </section>
    <p style={{fontSize:13,marginBottom:0}}>{industryUrl&&<><a href={industryUrl} style={{color:'var(--cp-green)'}}>{industry} stocks</a> · </>}{sectorUrl&&<><a href={sectorUrl} style={{color:'var(--cp-green)'}}>{sector} sector</a> · </>}<a href="/research/stocks" style={{color:'var(--cp-green)'}}>All stocks A–Z</a> · <a href="/research/industries" style={{color:'var(--cp-green)'}}>All stock classifications</a> · <a href="/research/compare" style={{color:'var(--cp-green)'}}>Compare stocks</a> · <a href="/research/historical-disclosures" style={{color:'var(--cp-green)'}}>Historical SEC research</a> · <a href="/research/market-intelligence" style={{color:'var(--cp-green)'}}>Market-wide disclosure statistics</a> · <a href="/research/catalyst-monitor" style={{color:'var(--cp-green)'}}>Cross-source catalyst monitor</a> · <a href="/research/editorial-standards" style={{color:'var(--cp-green)'}}>Research methodology</a></p>
  </section>;
}
