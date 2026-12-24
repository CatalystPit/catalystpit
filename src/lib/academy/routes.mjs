// Lightweight, browser-safe Academy route identities. Never import lesson prose into shared client navigation.
export const ACADEMY_TITLE = 'Catalyst Pit Academy';
export const ACADEMY_TITLES = Object.freeze({
  "what-is-the-stock-market": "What is the stock market?",
  "how-the-stock-market-works": "How does the stock market work?",
  "how-to-start-investing": "How to start investing in stocks",
  "what-is-day-trading": "What is day trading?",
  "day-trading-vs-swing-trading": "Day trading vs. swing trading",
  "what-is-an-etf": "What is an ETF?",
  "what-are-dividends": "What are dividends?",
  "what-is-market-capitalization": "What is market capitalization?",
  "how-to-research-a-stock": "How to research a stock",
  "how-to-use-a-stock-screener": "How to use a stock screener",
  "what-is-insider-buying": "What is insider buying?",
  "how-to-track-congressional-stock-trades": "How to track congressional stock trades",
  "what-is-institutional-ownership": "What is institutional ownership?",
  "what-is-a-stock-catalyst": "What is a stock catalyst?",
  "how-to-read-candlestick-charts": "How to read candlestick charts",
  "what-is-rsi": "What is RSI?",
  "what-are-moving-averages": "What are moving averages?",
  "what-is-the-pe-ratio": "What is the P/E ratio?",
  "how-to-read-financial-statements": "How to read financial statements",
  "what-is-an-earnings-report": "What is an earnings report?"
});
// No guessed upload IDs and no provider API calls. Publication is a separate, approved operation.
// A local review MP4 is not a public video. Only independently verified public videos belong here.
// Set a record after the owner approves publishing on Catalyst Pit's own channel, and verify the
// public watch URL, embed, date, duration, thumbnail and closed-caption transcript.
export const PUBLIC_VIDEOS = Object.freeze({});
export function normalizePublicVideo(v) {
  if (!v || v.verifiedPublic !== true || v.verifiedTranscript !== true || !/^[\w-]{11}$/.test(v.youtubeId||'')
      || !/^\d{4}-\d{2}-\d{2}$/.test(v.uploadDate||'') || !Number.isFinite(Date.parse(v.uploadDate))
      || !Number.isInteger(v.durationSeconds) || v.durationSeconds<1
      || typeof v.thumbnailUrl!=='string' || !/^https:\/\/(?:i\.ytimg\.com|img\.youtube\.com)\//.test(v.thumbnailUrl)) return null;
  return {...v,embedUrl:'https://www.youtube-nocookie.com/embed/'+v.youtubeId,watchUrl:'https://www.youtube.com/watch?v='+v.youtubeId};
}
export const academyVideoForSlug = slug => normalizePublicVideo(PUBLIC_VIDEOS[slug]);
export const academyLessonPath = slug => '/learn/' + slug;
export const academyWatchPath = slug => academyLessonPath(slug) + '/video';
export const ACADEMY_ROUTES = [
 {path:'/learn',priority:0.8,changeFrequency:'monthly'},
 ...Object.keys(ACADEMY_TITLES).map(slug=>({path:academyLessonPath(slug),priority:0.65,changeFrequency:'monthly'})),
 ...Object.keys(ACADEMY_TITLES).filter(academyVideoForSlug).map(slug=>({path:academyWatchPath(slug),priority:0.6,changeFrequency:'monthly'})),
];
export function academyReaderContext(path) {
 if(path==='/learn')return {kind:'education',title:ACADEMY_TITLE,campaign:'public_research',path};
 if(typeof path!=='string')return null;
 const m=path.match(/^\/learn\/([a-z0-9-]+)(\/video)?$/);
 if(!m || !Object.hasOwn(ACADEMY_TITLES,m[1]) || (m[2]&&!academyVideoForSlug(m[1])))return null;
 return {kind:'education',title:ACADEMY_TITLES[m[1]]+(m[2]?' — narrated lesson':''),campaign:'public_research',path};
}
