import { pageMeta } from '../../../lib/seo';
import CatalystLayout, {link} from '../../catalysts/CatalystLayout';
export const metadata = pageMeta({title:'Catalyst Pit research methodology and editorial standards',description:'How Catalyst Pit identifies material disclosures, distinguishes original research from automated filing dossiers, dates evidence and handles corrections.',path:'/research/editorial-standards'});
export default function Standards() {
  return <CatalystLayout><h1>Research methodology and editorial standards</h1>
    <p>Catalyst Pit publishes stock research and market-disclosure tools. Original research is published under the Catalyst Pit Research organizational byline.</p>
    <h2>Evidence and dates</h2><p>Original articles link source filings and distinguish reported numbers from derived calculations. Filing dates, transaction dates, effective dates and market-session dates are different. We label them accordingly and identify limits in coverage.</p>
    <h2>Automated filing dossiers</h2><p>Market-wide material SEC filing pages identify reported item categories, report dates and related disclosures from the same issuer and security. These are automated research aids, not individually reviewed news articles. Single-category filings without additional historical context are accessible but not submitted for indexing. Original news is listed separately.</p>
    <h2>Corrections</h2><p>Report errors with the page URL, specific figure or statement, and primary evidence to <a href="mailto:contact@catalystpit.com" style={link}>contact@catalystpit.com</a>. Refer to the original source if a discrepancy is found.</p>
    <p><a style={link} href="/research">Original research</a> · <a style={link} href="/catalysts">SEC filing research</a> · <a style={link} href="/disclaimer">Disclaimer</a></p>
  </CatalystLayout>;
}
