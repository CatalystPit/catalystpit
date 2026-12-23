import { canonicalSymbol } from '../ticker-alias.mjs';
import { isIngestableSymbol } from '../ticker-symbol.mjs';
import { eventPath } from './catalyst-evidence.mjs';
export const tickerSeoTag = symbol => 'ticker-seo:' + canonicalSymbol(symbol);
export function freshnessPlan({tickers=[], accessions=[]}={}) {
  const symbols = [...new Set(tickers.map(canonicalSymbol).filter(isIngestableSymbol))];
  const events = [...new Set(accessions.map(eventPath).filter(Boolean))];
  return {tags:[...symbols.map(tickerSeoTag),...(events.length?['catalyst-events']:[])],
    paths:[...symbols.map(s=>'/ticker/'+s),...events,...(events.length?['/catalysts','/sitemap-events.xml','/filings/material-8k','/research/catalyst-monitor','/research/market-intelligence','/research/market-intelligence/report.csv','/research/data','/research/data/material-filings.csv','/research/data/material-filings.svg','/research/data/item-pairs.csv','/research/catalyst-topics']:[])]};
}
