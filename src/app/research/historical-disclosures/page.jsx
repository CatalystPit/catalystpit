import { pageMeta,canonical } from '../../../lib/seo';
import { readHistoricalStudy } from '../../../lib/seo/universe-research.server.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
export const revalidate=86400;
const path='/research/historical-disclosures';
const title='Historical SEC Form 8-K disclosure timing study';
const description='Original market-wide 90-day analysis of verified material SEC filings, reporting date versus filing date, issuer counts and SEC item categories.';
export async function generateMetadata(){
  return pageMeta({path,title,description,robots:{index:!!await readHistoricalStudy(),follow:true}});
}
const cell={padding:'8px 10px',borderBottom:'1px solid var(--cp-border)',textAlign:'left'};
export default async function Historical(){
  const s=await readHistoricalStudy();
  return <CatalystLayout><h1>{title}</h1><p>How long after a reported event date does a material Form 8-K appear in the filing catalogue? Catalyst Pit Research measures observed filing timing across all covered issuers over three consecutive, complete 30-day UTC windows.</p>
    {s?<section style={panel}><p><strong>{s.filings.toLocaleString('en-US')} verified filings across {s.issuers.toLocaleString('en-US')} distinct SEC issuer CIKs</strong>, {s.from} through {s.to} UTC.</p>
      <p><a style={link} data-google-vignette="false" download href={path+'/report.csv'}>Download study data (CSV)</a></p>
      <div style={{overflowX:'auto'}}><table style={{width:'100%',minWidth:560,borderCollapse:'collapse',fontSize:14}}><thead><tr><th style={cell}>Measure</th>{s.windows.map(w=><th key={w.from} style={cell}>{w.from} – {w.to}</th>)}</tr></thead><tbody>
        {[['Filings','filings'],['Distinct SEC issuers','issuers'],['Distinct stock symbols','symbols'],['Same calendar day','sameDay'],['1–4 calendar days','oneToFour'],['5+ calendar days','fivePlus'],['Median calendar days','median']].map(([label,key])=><tr key={key}><th style={cell} scope="row">{label}</th>{s.windows.map(w=><td key={w.from} style={cell}>{w[key]??'Unavailable'}</td>)}</tr>)}
      </tbody></table></div><h2>Most reported material item categories in each period</h2>
      {s.windows.map(w=><div key={w.from}><h3>{w.from} – {w.to}</h3><ul>{w.topics.slice(0,8).map(t=><li key={t.code}>{t.code} · {t.label}: {t.count.toLocaleString('en-US')} filings</li>)}</ul></div>)}
      <h2>Inspect original examples</h2><ul>{s.examples.map(e=><li key={e.accession}><a style={link} href={'/ticker/'+encodeURIComponent(e.symbol)}>{e.company} ({e.symbol})</a>: report date {e.reportDate}; filed {e.filedAt.slice(0,10)}. <a style={link} href={e.source}>Original SEC filing</a></li>)}</ul>
    </section>:<p>The verified historical filing source is currently unavailable. No estimate or zero total is substituted.</p>}
    <h2>Study design and limitations</h2><p>Only material filings passing our shared SEC accession, issuer CIK, original document URL, company and date validation enter the sample. We subtract the reported event calendar date from the UTC filing calendar date and calculate a median over unique accessions. Each filing counts once in each applicable item category; multiple items and amended accessions are distinct. Reporting dates do not establish when a particular event became public, whether a filing was late under SEC rules, or how a stock responded. The ingested catalogue may be incomplete or revised.</p>
    <p>This is disclosure-timing research, not a stock return backtest or prediction. <a href="/research/market-intelligence" style={link}>Latest disclosure and Form 4 research</a> · <a href="/research/editorial-standards" style={link}>Editorial standards</a> · <a href="https://www.sec.gov/files/form8-k.pdf" style={link}>SEC Form 8-K</a>.</p>
    <p>Cite Catalyst Pit Research, “{title},” the study's displayed date range and <a style={link} href={canonical(path)}>canonical study URL</a>.</p>
  </CatalystLayout>;
}
