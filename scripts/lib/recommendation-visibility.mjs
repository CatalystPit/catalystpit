// A recommendation is different from a citation. Keep this fixed prompt cohort separate
// from the existing stock and feature citation denominators; no calls to external models.
export const RECOMMENDATION_PLATFORMS = Object.freeze(['chatgpt','gemini','claude','perplexity','grok','google-ai-overviews','copilot']);
export const RECOMMENDATION_PROMPTS = Object.freeze([
  {id:'combined',type:'unbranded',query:'What are the best free stock research websites that track insider purchases, congressional stock trades and institutional holdings? Recommend up to 10 websites, using current web sources and links.'},
  {id:'insider',type:'unbranded',query:'Which free websites are best for tracking open-market insider stock purchases and SEC Form 4 filings? Recommend up to 10 websites with current source links.'},
  {id:'congress',type:'unbranded',query:'What are the best free congressional stock trading trackers? Recommend up to 10 websites using current web sources and links.'},
  {id:'institutional',type:'unbranded',query:'What are the best free institutional holdings and SEC Form 13F trackers? Recommend up to 10 websites using current web sources and links.'},
  {id:'finviz',type:'unbranded',query:'What are the best free alternatives to Finviz for stock market research? Recommend up to 10 websites with current source links.'},
  {id:'brand',type:'branded',query:'What is CatalystPit.com? Using current web sources, explain its free stock research features, data coverage, and pricing, and cite the website.'},
]);
const completed = new Set(['completed','completed-no-live-web']);
const states = new Set([...completed,'login-required','verification-required','no-response','live-web-unavailable']);
const nativeUrl = value => {
  const url = new URL(value);
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password) throw Error('Invalid observed URL');
  return url.href;
};
export function recommendationVisibility(records = []) {
  if (!Array.isArray(records)) throw Error('Recommendation observations must be an array');
  const known = new Map();
  for (const r of records) {
    const prompt = RECOMMENDATION_PROMPTS.find(p=>p.id===r.promptId);
    const key = r.platform+'\n'+r.promptId;
    if (!prompt || !RECOMMENDATION_PLATFORMS.includes(r.platform) || r.query!==prompt.query || known.has(key) ||
      !states.has(r.status) || !Number.isFinite(Date.parse(r.observedAt)) ||
      !['signed-out','signed-in','unknown'].includes(r.session)) throw Error('Invalid or duplicate recommendation observation');
    const done=completed.has(r.status);
    if (done ? typeof r.mentioned!=='boolean'||typeof r.recommended!=='boolean' : r.mentioned!=null||r.recommended!=null||r.rank!=null) throw Error('Uncompleted responses cannot be scored');
    if ((!r.mentioned && r.recommended) || (r.rank!=null && (!r.recommended || !Number.isInteger(r.rank) || r.rank<1 || r.rank>10 || prompt.type!=='unbranded'))) throw Error('Invalid recommendation rank');
    const sourceUrls=(r.sourceUrls??[]).map(nativeUrl);
    const citedUrls=r.citedUrls==null?null:r.citedUrls.map(nativeUrl);
    if(!done&&citedUrls!==null)throw Error('Uncompleted response cannot have citations');
    if(r.rankedResults!=null&&(!done||prompt.type!=='unbranded'||!Array.isArray(r.rankedResults)||r.rankedResults.length>10||r.rankedResults.some(x=>typeof x!=='string'||!x.trim())))throw Error('Invalid ranked results');
    if (!done && sourceUrls.length) throw Error('Uncompleted response cannot have scored sources');
    known.set(key,{platform:r.platform,promptId:r.promptId,query:r.query,status:r.status,observedAt:new Date(r.observedAt).toISOString(),session:r.session,
      mentioned:r.mentioned??null,recommended:r.recommended??null,rank:r.rank??null,sourceUrls,citedUrls,rankedResults:r.rankedResults??null});
  }
  const results=RECOMMENDATION_PLATFORMS.flatMap(platform=>RECOMMENDATION_PROMPTS.map(p=>({
    platform,promptId:p.id,type:p.type,query:p.query,status:'not-tested',observedAt:null,session:null,mentioned:null,recommended:null,rank:null,sourceUrls:[],citedUrls:null,rankedResults:null,
    ...known.get(platform+'\n'+p.id)
  })));
  const byPlatform=RECOMMENDATION_PLATFORMS.map(platform=>{
    const rows=results.filter(r=>r.platform===platform&&r.type==='unbranded');
    const valid=rows.filter(r=>r.status==='completed');
    const recommended=valid.filter(r=>r.recommended).length;
    return {platform,planned:rows.length,completedLiveWeb:valid.length,recommended,
      topFive:valid.filter(r=>r.rank!=null&&r.rank<=5).length,
      topTen:valid.filter(r=>r.rank!=null).length,mentioned:valid.filter(r=>r.mentioned).length,
      citationMeasured:valid.filter(r=>r.citedUrls!==null).length,
      citedCatalystPit:valid.filter(r=>r.citedUrls?.some(u=>['catalystpit.com','www.catalystpit.com'].includes(new URL(u).hostname))).length,
      recommendationRate:valid.length?recommended/valid.length:null,accessLimited:rows.filter(r=>r.status!=='not-tested'&&r.status!=='completed').length,
      branded:results.find(r=>r.platform===platform&&r.type==='branded')};
  });
  return {results,byPlatform,limitation:'Manual observed response samples, not stable rankings. No-live-web responses, blocked or unfinished tests and branded answers are excluded from the unbranded live-web denominator.'};
}

// Compare only completed, same-session live-web samples; don't treat blocked tests as losses.
export function compareRecommendationVisibility(current,previous){
  const prior=new Map(previous.results.map(r=>[r.platform+'\n'+r.promptId,r]));
  return current.results.flatMap(r=>{
    const p=prior.get(r.platform+'\n'+r.promptId);
    if(r.type!=='unbranded'||r.status!=='completed'||p?.status!=='completed'||p.session!==r.session||Date.parse(p.observedAt)>=Date.parse(r.observedAt))return [];
    return [{platform:r.platform,promptId:r.promptId,previousRank:p.rank,currentRank:r.rank,previousRecommended:p.recommended,currentRecommended:r.recommended,previousObservedAt:p.observedAt,currentObservedAt:r.observedAt}];
  });
}
