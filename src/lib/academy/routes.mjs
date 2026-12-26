import { FINAL_MEDIA } from './final-media.mjs';
import { YOUTUBE_VIDEOS } from './youtube-videos.mjs';
// Lightweight, browser-safe Academy route identities. Never import lesson prose into shared client navigation.
export const ACADEMY_TITLE = 'Catalyst Pit Academy';
export const ACADEMY_TITLES = Object.freeze({
  "what-is-the-stock-market": "What Is the Stock Market?",
  "how-the-stock-market-works": "How the Stock Market Works",
  "how-to-start-investing": "How to Start Investing",
  "what-is-day-trading": "What Is Day Trading?",
  "day-trading-vs-swing-trading": "Day Trading vs. Swing Trading",
  "what-is-an-etf": "What Is an ETF?",
  "what-are-dividends": "What Are Dividends?",
  "what-is-market-capitalization": "What Is Market Capitalization?",
  "how-to-research-a-stock": "How to Research a Stock",
  "how-to-use-a-stock-screener": "How to Use a Stock Screener",
  "how-to-read-financial-statements": "How to Read Financial Statements",
  "stock-valuation-and-fundamental-analysis": "Stock Valuation and Fundamental Analysis",
  "earnings-reports-and-stock-catalysts": "Earnings Reports and Stock Catalysts",
  "insider-trading-and-insider-buying-analysis": "Insider Trading and Insider Buying Analysis",
  "congressional-stock-trading-analysis": "Congressional Stock Trading Analysis",
  "institutional-ownership-analysis": "Institutional Ownership Analysis",
  "technical-analysis-masterclass": "Technical Analysis Masterclass",
  "economics-and-financial-markets": "Economics and Financial Markets",
  "portfolio-construction-and-risk-management": "Portfolio Construction and Risk Management",
  "options-short-selling-and-leverage": "Options, Short Selling and Leverage"
});
// The owner changed existing uploads to unlisted. Only confirmed owner-channel records can be embedded.
// Public watch pages and VideoObject metadata remain separately gated by public visibility.
export const ASSESSMENT_ROUTES = Object.freeze({
  "/learn/final-exam": {title:"Final examination",description:"Free 100-point comprehensive financial education assessment: 20 knowledge questions, six applied cases and an analyst memo."},
  "/learn/research-project": {title:"Applied equity research project",description:"Free investment-committee-style equity research capstone, model, source register, scenario analysis and 100-point scorecard."}
});
export const PUBLIC_VIDEOS = Object.freeze(Object.fromEntries(Object.entries(YOUTUBE_VIDEOS).filter(([,v])=>v.visibility==='public')));
export function normalizePublicVideo(v) {
 if(!v || v.verifiedChannelMetadata!==true || v.verifiedAnonymousPlayer!==true || !['public','unlisted'].includes(v.visibility) || !/^[\w-]{11}$/.test(v.youtubeId||'') || !/^\d{4}-\d{2}-\d{2}$/.test(v.uploadDate||'') || !Number.isFinite(Date.parse(v.uploadDate)) || !/^[a-f0-9]{64}$/.test(v.expectedSourceSha256||'') || !Number.isInteger(v.durationSeconds) || v.durationSeconds<1 || v.thumbnailUrl!=='https://i.ytimg.com/vi/'+v.youtubeId+'/maxresdefault.jpg')return null;
 const transcript=v.verifiedTranscript===true && typeof v.transcript==='string' && v.transcript.trim()?v.transcript:null;
 return {...v,verifiedTranscript:!!transcript,transcript,embedUrl:'https://www.youtube-nocookie.com/embed/'+v.youtubeId,watchUrl:'https://www.youtube.com/watch?v='+v.youtubeId};
}
export const academyVideoForSlug = slug => {
 const v=normalizePublicVideo(YOUTUBE_VIDEOS[slug]),media=FINAL_MEDIA[slug];
 return v&&media&&v.expectedSourceSha256===media.sha256&&Math.abs(v.durationSeconds-media.durationSeconds)<=2?v:null;
};
export const academyPublicVideoForSlug = slug => {const v=academyVideoForSlug(slug);return v?.visibility==='public'?v:null;};
export const LEGACY_REDIRECTS=Object.freeze({
 'what-is-insider-buying':'insider-trading-and-insider-buying-analysis',
 'how-to-track-congressional-stock-trades':'congressional-stock-trading-analysis',
 'what-is-institutional-ownership':'institutional-ownership-analysis',
 'what-is-a-stock-catalyst':'earnings-reports-and-stock-catalysts',
 'how-to-read-candlestick-charts':'technical-analysis-masterclass',
 'what-is-rsi':'technical-analysis-masterclass','what-are-moving-averages':'technical-analysis-masterclass',
 'what-is-the-pe-ratio':'stock-valuation-and-fundamental-analysis','what-is-an-earnings-report':'earnings-reports-and-stock-catalysts'
});
export const formatRuntime=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
export const academyLessonPath = slug => '/learn/' + slug;
export const academyWatchPath = slug => academyLessonPath(slug) + '/video';
export const ACADEMY_ROUTES = [
 {path:'/learn',priority:0.8,changeFrequency:'monthly'},
 ...Object.keys(ASSESSMENT_ROUTES).map(path=>({path,priority:0.6,changeFrequency:'monthly'})),
 ...Object.keys(ACADEMY_TITLES).map(slug=>({path:academyLessonPath(slug),priority:0.65,changeFrequency:'monthly'})),
 ...Object.keys(ACADEMY_TITLES).filter(academyPublicVideoForSlug).map(slug=>({path:academyWatchPath(slug),priority:0.6,changeFrequency:'monthly'})),
];
export function academyReaderContext(path) {
 if(path==='/learn')return {kind:'education',title:ACADEMY_TITLE,campaign:'public_research',path};
 if(typeof path!=='string')return null;
 if(Object.hasOwn(ASSESSMENT_ROUTES,path))return {kind:'education',title:ASSESSMENT_ROUTES[path].title,campaign:'public_research',path};
 const m=path.match(/^\/learn\/([a-z0-9-]+)(\/video)?$/);
 if(!m || !Object.hasOwn(ACADEMY_TITLES,m[1]) || (m[2]&&!academyPublicVideoForSlug(m[1])))return null;
 return {kind:'education',title:ACADEMY_TITLES[m[1]]+(m[2]?' — narrated lesson':''),campaign:'public_research',path};
}
