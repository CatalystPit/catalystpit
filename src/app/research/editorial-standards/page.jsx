import { pageMeta } from '../../../lib/seo';
import CatalystLayout, {link} from '../../catalysts/CatalystLayout';
export const metadata = pageMeta({title:'Catalyst Pit research methodology and editorial standards',description:'How Catalyst Pit identifies material disclosures, distinguishes original research from automated filing dossiers, dates evidence and handles corrections.',path:'/research/editorial-standards'});
export default function Standards() {
  return <CatalystLayout><h1>Research methodology and editorial standards</h1>
    <p>Catalyst Pit publishes stock research and market-disclosure tools. Original research is published under the Catalyst Pit Research organizational byline.</p>
    <h2>Evidence and dates</h2><p>Original articles link source filings and distinguish reported numbers from derived calculations. Filing dates, transaction dates, effective dates and market-session dates are different. We label them accordingly and identify limits in coverage.</p>
    <h2>Automated filing dossiers</h2><p>Market-wide material SEC filing pages identify reported item categories, report dates and related disclosures from the same issuer and security. These are automated research aids, not individually reviewed news articles. Single-category filings without additional historical context are accessible but not submitted for indexing. Original news is listed separately.</p>
    <h2>Who publishes this research?</h2><p>Catalyst Pit is the publisher. The organizational byline Catalyst Pit Research identifies the publisher, not a named analyst, registered adviser, or independent audit. Original studies explain the calculation and link to primary evidence. Automated tables and charts are research tools rather than individually edited news articles.</p>
    <h2>Primary sources and research boundaries</h2><ul>
      <li><a style={link} href="https://www.sec.gov/edgar/search/">SEC EDGAR</a>: Form 4, Form 8-K, Form 13F and company financial statements. We distinguish trades from grants and other transfers, and historical positions from current ownership.</li>
      <li><a style={link} href="https://disclosures-clerk.house.gov/">U.S. House financial disclosures</a> and <a style={link} href="https://www.ethics.senate.gov/public/index.cfm/financialdisclosure">U.S. Senate financial disclosure information</a>: reported congressional transactions and ranges, not exact transaction amounts unless disclosed.</li>
      <li>Public prices use the authorized completed-session market data available on Catalyst Pit. Price dates and financial reporting periods are displayed separately. Missing or unverified figures are omitted rather than estimated.</li>
      <li><a style={link} href="/research/industries">Sector and industry research</a> uses named stock classifications from the security master and screener. <a style={link} href="/research/compare">Comparisons</a> reuse the same public stock research figures, not derived rankings. Multiple share classes can appear separately.</li>
      <li><a style={link} href="/research/historical-disclosures">Historical disclosure study</a> defines its dates, accession-level sample, time calculation, limitations and downloadable aggregate data. It does not claim that disclosure timing predicts investment returns.</li>
    </ul>
    <section id="cite-research" style={{scrollMarginTop:90}}>
      <h2>Cite, verify and share Catalyst Pit research</h2>
      <p>For a stock-specific fact, link the canonical ticker research page or the direct link beside the answer. Include the displayed source date, reporting period and the original filing when available. Live research pages can change; record the date you accessed the page. For a dated research article, cite the headline, Catalyst Pit Research, publication date and its canonical article URL.</p>
      <ul>
        <li><a style={link} href="/research/stocks">Find any covered stock or ADR</a> — identity, available dated data and direct answer links.</li>
        <li><a style={link} href="/research">Original filing analysis</a> — dated articles with calculations and links to primary documents.</li>
        <li><a style={link} href="/research/data">Research datasets and visualizations</a> — download the available public SEC-derived reports and retain the associated methodology and reporting window.</li>
        <li><a style={link} href="/research/tools">Market-wide research tools</a> — find the relevant stock screener, disclosures, earnings, charts and other public research.</li>
        <li><a style={link} href="/research/feed.xml">Original research RSS</a> — follow new articles without creating an account.</li>
      </ul>
      <p>For journalists, researchers or educators: editorial inquiries, interview requests, data questions and correction evidence can be sent to <a style={link} href="mailto:contact@catalystpit.com">contact@catalystpit.com</a>. Please identify the specific research or reporting period. Linking is welcome; this is not authorization to redistribute licensed market quotes or underlying vendor datasets. We do not sell links or promise editorial coverage.</p>
    </section>
    <h2>Corrections</h2><p>Report errors with the page URL, specific figure or statement, and primary evidence to <a href="mailto:contact@catalystpit.com" style={link}>contact@catalystpit.com</a>. Refer to the original source if a discrepancy is found.</p>
    <p><a style={link} href="/research">Original research</a> · <a style={link} href="/catalysts">SEC filing research</a> · <a style={link} href="/disclaimer">Disclaimer</a></p>
  </CatalystLayout>;
}
