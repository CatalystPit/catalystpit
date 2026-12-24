import {pageMeta} from '../../../lib/seo';
import {featureIntent} from '../../../lib/seo/search-intents.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
export const metadata=pageMeta({path:'/research/technical-analysis',title:'Stock Charts & Technical Analysis · RSI, Volume and Price History',description:'Research covered stocks with historical price charts, technical indicators, RSI and volume screens, and source-linked insider and other disclosure annotations.'});
export default function TechnicalAnalysisGuide(){
 const guide=featureIntent('/research/technical-analysis');
 return <CatalystLayout><h1>Stock charts and technical analysis</h1>
  <p>{guide.answer}</p>
  <p><a style={link} href="/charts">Open the stock chart workspace</a> · <a style={link} href="/screener">Open the free stock screener</a> · <a style={link} href="/research/stocks">Find a stock by ticker</a></p>
  <section style={panel}><h2>How do I research historical stock price and volume?</h2><p>Find a symbol in the stock directory. The public stock research page shows the latest available completed-session close and dated historical comparisons where the series supports them. Open the chart workspace for interactive exploration. A missing historical window or interrupted series is not a zero return.</p>
  <h2>How can I screen on RSI and relative volume?</h2><p>The screener offers technical criteria, including 14-day RSI and relative volume. Select the available filter, then check the snapshot date and compare the underlying securities. Indicators describe past prices or trading activity; they do not guarantee the next move.</p>
  <h2>What do insider and congressional chart annotations mean?</h2><p>Where disclosure data is available, chart annotations provide context around dated trades or reports. Insider Form 4 transaction dates and congressional disclosure dates can differ from the date a report became public. An annotation is not a signal that an event caused the subsequent price move.</p>
  <h2>Can I compare stocks?</h2><p>The <a style={link} href="/research/compare">stock comparison research tool</a> lets you enter two symbols and review dated public data. The interactive <a style={link} href="/compare">comparison workspace</a> includes additional chart and comparison controls. Compare matched dates and reported periods; missing figures are not estimates.</p></section>
  <p>Price availability depends on the current account entitlement and source coverage. Public research is free; see <a style={link} href="/pricing">account and ad-free details</a>. For material disclosures rather than price patterns, use the <a style={link} href="/research/catalyst-monitor">stock catalyst monitor</a>.</p>
 </CatalystLayout>
}
