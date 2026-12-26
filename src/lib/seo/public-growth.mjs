// One public reader-routing authority. No user identity, saved filters, URL query, vendor call,
// account tracking or new data fetch. Unknown paths and private workspaces fail closed.
import { academyReaderContext } from '../academy/routes.mjs';
import { FEATURE_INTENTS, WORKSPACE_INTENTS } from './search-intents.mjs';
import { PUBLIC_SCREENS } from '../screener-presets.mjs';
import { isIngestableSymbol } from '../ticker-symbol.mjs';
import { canonicalSymbol } from '../ticker-alias.mjs';
const fixed=new Map([
 ...FEATURE_INTENTS.map(r=>[r.path,r.title]),
 ...PUBLIC_SCREENS.map(r=>['/research/screens/'+r.slug,r.heading]),
 ['/research/tools','Free stock market research tools'],
]);
export const publicFeatureDistributionPaths=()=>[...fixed.keys()];
export const publicFeatureTitle=path=>fixed.get(path)||null;
const actualTicker=path=>{
 const m=typeof path==='string'&&path.match(/^\/ticker\/([^/]+)$/);
 return m&&isIngestableSymbol(m[1])&&canonicalSymbol(m[1])===m[1]?m[1]:null;
};
export function publicReaderContext(path){
 if(typeof path!=='string'||path.includes('?')||path.includes('#')||path.includes('%')||path.includes('\\'))return null;
 const academy=academyReaderContext(path);
 if(academy)return academy;
 if(fixed.has(path))return {kind:'feature',title:fixed.get(path),campaign:'feature_research',path};
 if(actualTicker(path))return {kind:'ticker',title:actualTicker(path)+' stock research',campaign:'stock_research',path};
 // These paths may be rendered only by the actual public route. Do not claim they are indexable
 // or automatically share a dynamic URL: separate canonical metadata/eligibility is authoritative.
 if(/^\/ticker\/[^/]+\/insiders$/.test(path)&&actualTicker(path.slice(0,-9)))return {kind:'public-detail',campaign:'public_research'};
 if(/^\/(?:politicians\/[A-Za-z0-9-]+|institutions\/[a-z0-9-]+|catalysts\/(?:\d{10}-\d{2}-\d{6}|day\/\d{4}-\d{2}-\d{2})|research\/(?:stocks\/[A-Za-z0-9-]+|industries\/[a-z0-9-]+|catalyst-topics\/[a-z0-9.-]+|[a-z0-9-]+))$/.test(path))
   return {kind:'public-detail',campaign:'public_research'};
 const w=WORKSPACE_INTENTS.find(r=>r.path===path&&r.state==='workspace-noindex');
 if(w)return {kind:'workspace',landing:w.landing,campaign:'research_workspace'};
 return null;
}
export const newsletterLink=context=>{
 if(!context||!['feature_research','stock_research','public_research','research_workspace'].includes(context.campaign))return null;
 return 'https://newsletter.catalystpit.com/?utm_source=catalystpit&utm_medium=website&utm_campaign='+context.campaign;
};
export function answerAnchor(id){
 if(typeof id!=='string'||!(/^[a-z][a-z0-9-]{0,63}$/).test(id))throw Error('Invalid answer id');
 return 'answer-'+id;
}
export function citationText(url,title){
 const u=new URL(url);
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||typeof title!=='string'||!title.trim())throw Error('Expected a bare public page citation');
 return 'Catalyst Pit Research — '+title.trim()+'. '+u.href+' (See page for source and reporting dates.)';
}
