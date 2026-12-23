import { FILING_STORIES, storyPath } from '../research/filing-stories.mjs';
import { canonicalSymbol } from '../ticker-alias.mjs';
export function tickerEditorialLinks(symbol) {
  const canonical = canonicalSymbol(symbol);
  const matches = FILING_STORIES.filter(story=>story.links.some(([,href])=>href.startsWith('/ticker/') && canonicalSymbol(href.slice(8))===canonical));
  return matches.map(story=>({path:storyPath(story),title:story.title}));
}
