import { cache } from 'react';
import { notFound } from 'next/navigation';
import { canonical, pageMeta } from '../../../lib/seo';
import { readEventDossier } from '../../../lib/seo/catalyst-event.server.mjs';
import { eventTitle, eventDescription, eventCitation, stockResearchPath } from '../../../lib/seo/catalyst-evidence.mjs';
import CatalystLayout, {link,panel} from '../CatalystLayout';

export const revalidate = 900;
export function generateStaticParams() { return []; }
const read = cache(readEventDossier);
export async function generateMetadata({params}) {
  const e = await read((await params).accession);
  if (!e) notFound();
  return {...pageMeta({title:eventTitle(e),description:eventDescription(e),path:e.path}),
    ...(e.indexable?{}:{robots:{index:false,follow:true}})};
}
const questions = {
  '1.01':'Check the counterparties, consideration, termination provisions and whether the agreement is definitive.',
  '1.02':'Check which agreement was terminated, whether termination fees apply and the effective date.',
  '1.03':'Check the type of proceeding, affected entities and any proposed treatment of existing securities.',
  '1.05':'Check the disclosed nature, scope, timing and stated impact rather than assuming a financial loss.',
  '2.01':'Check closing date, parties, purchase consideration, acquired interest and financing terms.',
  '2.02':'Check the earnings exhibit, fiscal period, reported revenue and earnings, and management guidance separately.',
  '2.03':'Check principal, maturity, rate, covenants and whether debt replaces existing borrowing.',
  '2.04':'Check the triggering condition and the obligations actually affected.',
  '2.05':'Check estimated costs, cash versus non-cash charges and timing.',
  '2.06':'Check the impaired assets and distinguish non-cash accounting charges from cash costs.',
  '3.01':'Check the exchange notice, compliance deadline and any response or appeal.',
  '3.02':'Check shares or convertible securities issued, proceeds, exemptions and conversion terms; do not assume dilution.',
  '3.03':'Check the affected class, changed rights and effective date.',
  '4.01':'Check the auditor transition, dates and any reported disagreements.',
  '4.02':'Check the affected fiscal periods and whether revised statements have actually been filed.',
  '5.01':'Check who acquired control, the consideration and the effective date.',
  '5.02':'Check the role, effective date, appointment or departure, and any disclosed compensation terms.',
  '5.06':'Check the nature and date of the reported change in shell-company status.',
};
export default async function CatalystDetail({params}) {
  const e = await read((await params).accession);
  if (!e) notFound();
  return <CatalystLayout>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(eventCitation(e,canonical)).replaceAll('<','\\u003c')}}/>
    <nav aria-label="Breadcrumb"><a style={link} href="/catalysts">Stock catalysts</a> / <a style={link} href={stockResearchPath(e)}>{e.symbol}</a></nav>
    <h1>{eventTitle(e)}</h1>
    <p>{eventDescription(e)}</p>
    <section style={panel}><h2>Filing evidence</h2>
      <dl><dt>Issuer</dt><dd>{e.company} ({e.symbol})</dd><dt>Report date</dt><dd><time dateTime={e.reportDate}>{e.reportDate}</time></dd>
      <dt>Filed date (UTC)</dt><dd><time dateTime={e.filedAt}>{e.filedAt.slice(0,10)}</time></dd>
      <dt>SEC accession</dt><dd>{e.accession}</dd></dl>
      <a style={link} href={e.source} target="_blank" rel="noopener">Read original SEC filing</a>
    </section>
    <h2>What to research in this filing</h2>
    <ul>{e.topics.map(t=><li key={t.code}><strong>Item {t.code}: {t.label}.</strong> {questions[t.code] || 'Review the source filing and exhibits for the actual terms and effective date.'}</li>)}</ul>
    <h2>Previous material disclosures from this issuer</h2>
    <p>{e.priorCount} earlier verified material filings were found for this issuer and security in the preceding 30 days. These are separate events, not proof of a causal relationship.</p>
    {e.related.length>0 && <ul>{e.related.map(r=><li key={r.accession}><a style={link} href={r.path}>{r.filedAt.slice(0,10)} — {r.topics.map(t=>t.label).join(', ')}</a> · <a style={link} href={r.source}>SEC source</a></li>)}</ul>}
    <h2>What this does and does not establish</h2>
    <p>This automated research dossier identifies the filing's reported categories and dates using SEC filing metadata. It does not infer dollar amounts, earnings surprises, investment merits or the cause of a price change. The linked filing and exhibits are authoritative for its detailed terms.</p>
    <p><a style={link} href={stockResearchPath(e)}>Research {e.symbol}: charts, financial statements and insider activity</a> · <a style={link} href="/catalysts">Other stock catalysts</a> · <a style={link} href="/research/editorial-standards">Editorial standards and corrections</a></p>
  </CatalystLayout>;
}
