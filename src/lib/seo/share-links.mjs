import { isValidSymbol, isIngestableSymbol } from '../ticker-symbol.mjs';
import { canonicalSymbol } from '../ticker-alias.mjs';
import { publicFeatureTitle } from './public-growth.mjs';
// Public campaign labels only. Never put a user ID, portfolio, login or quote in a URL.
export const SOCIAL_CHANNELS = ['youtube','instagram','facebook','x','linkedin'];
export function campaignLink(raw, source, campaign = 'research_distribution') {
  if (!SOCIAL_CHANNELS.includes(source) || !/^[a-z0-9_]{1,64}$/.test(campaign)) throw Error('Invalid public campaign label');
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.hostname !== 'www.catalystpit.com' || url.port || url.username || url.password ||
      url.search || url.hash || (!publicFeatureTitle(url.pathname)&&!/^\/(?:ticker\/[^/]+|research(?:\/[a-z0-9.-]+)*)$/.test(url.pathname)))
    throw Error('Expected a canonical public ticker or research URL');
  if (url.pathname.startsWith('/ticker/')) {
    const symbol=url.pathname.slice(8);
    if (!isValidSymbol(symbol) || !isIngestableSymbol(symbol) || canonicalSymbol(symbol)!==symbol) throw Error('Noncanonical ticker');
  }
  // Keep the canonical URL separate; the tagged destination is for distribution only.
  url.searchParams.set('utm_source',source);
  url.searchParams.set('utm_medium','social');
  url.searchParams.set('utm_campaign',campaign);
  return url.href;
}
export function researchShareTargets(raw, title) {
  const url=new URL(raw);
  // Preserve legacy article sharing on localhost/preview and canonical URLs that are not taggable.
  const tagged=source=>{try{return campaignLink(url.href,source);}catch{return url.href;}};
  return {
    copy:url.href,
    x:'https://twitter.com/intent/tweet?text='+encodeURIComponent(title)+'&url='+encodeURIComponent(tagged('x')),
    facebook:'https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(tagged('facebook')),
  };
}
