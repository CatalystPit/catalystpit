import {pageMeta,canonical,SITE_NAME} from '../../../lib/seo';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
const path='/research/stock-act-disclosures';
const title='How to read congressional stock trades under the STOCK Act';
const description='Learn congressional stock reporting deadlines, periodic transaction report fields, amount ranges and limitations using official House and Senate disclosure sources.';
export const metadata=pageMeta({title,description,path});
const sources=[['House Committee on Ethics financial disclosure','https://ethics.house.gov/financial-disclosure/'],['Senate Ethics financial disclosure guidance','https://www.ethics.senate.gov/ethicsrules/financialdisclosure/'],['House public disclosure search','https://disclosures-clerk.house.gov/FinancialDisclosure'],['Senate public financial disclosure search','https://efdsearch.senate.gov/search/']];
export default function Page(){return <CatalystLayout>
<script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify({'@context':'https://schema.org','@type':'Article',headline:title,description,datePublished:'2026-12-26',mainEntityOfPage:canonical(path),author:{'@type':'Organization',name:SITE_NAME,url:canonical('/')},citation:sources.map(s=>s[1])})}}/>
<h1>{title}</h1><p>Congressional stock disclosures are reports of covered securities transactions, not a live trade feed. The House Ethics Committee states that covered transactions exceeding $1,000 generally must be reported within 30 days of awareness and no later than 45 days after the transaction. The Senate guidance specifies written notification as the trigger for its 30-day deadline and the same 45-day outer limit. Reports often give a value band rather than an exact dollar amount. Read the original periodic transaction report (PTR) before interpreting a trade.</p>
<p><a href="/politicians" style={link}>Open the free congressional stock trade tracker</a> · <a href="/research/editorial-standards" style={link}>Source policy</a></p>
<section style={panel}><h2>How to read a PTR line by line</h2><ol>
<li><strong>Filer and owner:</strong> identify the reporting member and whether the transaction is attributed to the member, spouse or dependent, when specified.</li>
<li><strong>Asset:</strong> distinguish individual stocks from funds or other investments. Check the asset description and ticker against the original report rather than relying on a name match.</li>
<li><strong>Transaction type:</strong> purchase, sale or exchange as stated; a partial sale does not show the full position was closed.</li>
<li><strong>Transaction date and report date:</strong> record them separately. The disclosure may appear weeks after the trade.</li>
<li><strong>Value range:</strong> preserve the reported band. For example, a hypothetical $1,001–$15,000 range is not a $15,000 trade or a known midpoint.</li>
<li><strong>Amendments and notes:</strong> check for corrections, ownership details and asset descriptions. Do not double-count an amended entry.</li></ol></section>
<h2>What can congressional disclosures establish?</h2><p>They establish what the report states about the transaction. They do not establish exact proceeds, trade execution prices, current positions, motive or wrongdoing. Disclosure rules have exceptions and scope limitations; missing data is not evidence of inactivity.</p>
<h2>Frequently asked questions</h2><h3>Are congressional trades reported in real time?</h3><p>No. Distinguish the transaction date, filing date and when a data source last updated.</p><h3>Can I calculate profit from a disclosure?</h3><p>A reported amount band and transaction date do not establish exact shares, cost basis, proceeds or realized profit.</p><h3>Where can I verify a report?</h3><p>Use the original House or Senate disclosure portal and any amendment. Start with the <a href="/politicians" style={link}>Catalyst Pit tracker</a>, then verify the original record.</p>
<h2>Official sources</h2><ul>{sources.map(([name,url])=><li key={url}><a href={url} style={link}>{name}</a></li>)}</ul><p>See also <a href="/research" style={link}>SEC Form 4 guide</a> for corporate insider reports, a separate disclosure regime.</p>
</CatalystLayout>}
