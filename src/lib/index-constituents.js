import { indexMembership } from './index-membership.mjs';
// Shared with the heatmap. Getters resolve effective-date changes per request, not at cold start.
export const INDEX_MEMBERS = {
  get 'S&P 500'() { return indexMembership('sp500').tickers; },
  get 'NASDAQ 100'() { return indexMembership('nasdaq100').tickers; },
  get 'DJIA'() { return indexMembership('dow').tickers; },
};
export const DJIA = INDEX_MEMBERS.DJIA;
export const NDX100 = INDEX_MEMBERS['NASDAQ 100'];
export const SP500 = INDEX_MEMBERS['S&P 500'];
