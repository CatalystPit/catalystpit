import { canonical,pageMeta } from '../../../lib/seo';
import { readFilingDataset } from '../../../lib/seo/growth-assets.server.mjs';
import { datasetSchema,materialDataPath as path } from '../../../lib/seo/growth-assets.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
export const revalidate=900;
const title='Downloadable SEC filing research datasets';
export async function generateMetadata(){
  const d=await readFilingDataset();
  return pageMeta({path,title,description:'Download verified material SEC Form 8-K filing records and cite the original SEC filing-count chart and historical disclosure study.',robots:{index:!!d,follow:true}});
}
export default async function Data(){
  const d=await readFilingDataset(),svg=canonical(path+'/material-filings.svg');
  const embed='<a href="'+canonical(path)+'"><img src="'+svg+'" alt="Material SEC Form 8-K filings by observed filing date"></a>';
  return <CatalystLayout><h1>{title}</h1><p>Original analysis from publicly filed SEC records. Research is freely accessible without an account.</p>
    {d?<><script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(datasetSchema(d,canonical)).replaceAll('<','\\u003c')}}/><section style={panel}><h2>Recent material SEC Form 8-K catalog</h2><p>{d.rows.length.toLocaleString('en-US')} distinct accessions, {d.issuers.toLocaleString('en-US')} issuers. Observed filing dates: {d.earliest.slice(0,10)} to {d.latest.slice(0,10)} UTC. The rolling {d.windowDays}-day catalog includes material filings validated against accession, issuer and SEC URL identity. It excludes unverifiable entries and is not a complete census of EDGAR.</p><p><a href={path+'/material-filings.csv'} style={link}>Download filing record CSV</a> · <a href="/research/catalyst-topics" style={link}>Browse by filing item</a></p><img src={path+'/material-filings.svg'} alt="Unique observed material Form 8-K accessions by UTC filing date" width="800" height="330" style={{display:'block',maxWidth:'100%',height:'auto'}}/><h3>Cite or embed the chart</h3><p>Source: Catalyst Pit, based on SEC EDGAR. The chart updates with the observed catalog; use the CSV and its filing dates for a fixed analysis.</p><p><a style={link} href={path+'/material-filings.svg'}>Open chart</a> · <a style={link} href="https://www.sec.gov/edgar/search/">SEC EDGAR</a></p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:13}}>{embed}</pre></section></>:<p>Recent filing data is temporarily unavailable.</p>}
    <section style={panel}><h2>Historical disclosure study</h2><p><a style={link} href="/research/historical-disclosures">Rolling 90-day historical SEC disclosure study</a> · <a style={link} href="/research/historical-disclosures/report.csv">Download aggregate CSV</a>. We distinguish report date and filing date; multiple reported items in one accession are not multiple filings. No licensed price data is redistributed in these datasets.</p></section>
    <p><a style={link} href="/research/editorial-standards">Methodology and corrections</a> · <a style={link} href="/research/feed.xml">Research RSS</a> · <a style={link} href="https://newsletter.catalystpit.com/">Market brief newsletter</a> · <a style={link} href="/watchlist">Free watchlist</a></p>
  </CatalystLayout>;
}
