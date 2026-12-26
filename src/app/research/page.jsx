import { BrandStyles, Footer, TopNav } from '../../lib/cp-shared';
import { canonical, pageMeta, SITE_NAME } from '../../lib/seo';
import { FilingStoryList } from './FilingStory';

const title = 'How to read SEC Form 4 with real insider trading examples';
const description = 'Read original SEC filing analysis on Catalyst Pit, then learn what P, S and C mean on Form 4 using real Berkshire, Delta and Hershey transactions.';
export const metadata = pageMeta({ title, description, path: '/research', ogType: 'article' });
const source = 'https://www.sec.gov/files/form4.pdf';
const schema = {
  '@context': 'https://schema.org', '@type': 'Article', headline: title, description,
  author: { '@type': 'Organization', name: SITE_NAME, url: canonical('/') },
  datePublished: '2026-12-19', mainEntityOfPage: canonical('/research'), citation: source,
};
const link = { color: 'var(--cp-green)', textUnderlineOffset: 3, textDecoration: 'underline' };
const heading = { fontSize: 24, lineHeight: 1.25, marginTop: 30 };
const codes = [
  ['P', 'Purchase', 'The insider bought securities on the market or in a private deal. Check the price and the footnotes.'],
  ['S', 'Sale', 'The insider sold securities on the market or privately. Group sales by transaction date to compare days.'],
  ['C', 'Conversion', 'One security converted into another. Check both tables before counting an increase in common shares as a purchase.'],
  ['A', 'Award or grant', 'Company equity compensation under Rule 16b-3; not evidence of a cash purchase.'],
  ['M', 'Exercise or conversion', 'A derivative exercise or conversion exempt under Rule 16b-3; inspect both tables.'],
  ['F', 'Tax or exercise settlement', 'Shares delivered or withheld to settle tax or exercise obligations; do not count as an ordinary sale.'],
];
export default function FormGuide() {
  return <>
    <BrandStyles />
    <TopNav />
    <main style={{ color: 'var(--cp-text)', background: 'var(--cp-bg)' }}>
      <article style={{ maxWidth: 760, margin: '0 auto', padding: '38px 18px', fontSize: 17, lineHeight: 1.65 }}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--cp-green)', letterSpacing: 1 }}>CATALYST PIT RESEARCH · DEC 19, 2026</div>
        <h1 style={{ margin: '14px 0', fontSize: 'clamp(30px, 5vw, 46px)', lineHeight: 1.12 }}>How to read SEC Form 4</h1>
        <p>SEC Form 4 reports changes in beneficial ownership by covered company insiders, generally within two business days of a reportable transaction. Read the transaction date, code, share count, price, post-transaction balance and ownership type together. A grant, conversion or option exercise can increase shares without a cash purchase; a sale can be planned. Verify the original filing and footnotes before interpreting the transaction.</p>
        <p><a style={link} href="/research/stock-act-disclosures">How to read congressional STOCK Act disclosures</a> · <a style={link} href="/research/research-platforms">Compare stock research platforms</a></p>
        <p><a style={link} href="/learn">Catalyst Pit Academy — 20 free, in-depth stock market lessons</a> with worked examples, original sources, exercises and knowledge checks.</p>
        <section aria-labelledby="latest-filing-research">
          <h2 id="latest-filing-research" style={heading}>Latest filing research</h2>
          <p><a style={link} href="/research/market-intelligence">Market-wide insider buying today and this week, congressional purchases and SEC statistics</a> · <a style={link} href="/research/catalyst-monitor">Cross-source catalyst monitor</a></p>
          <p><a style={link} href="/research/stocks">All stocks A–Z</a> · <a style={link} href="/research/catalyst-topics">SEC filings by topic</a> · <a style={link} href="/research/data">Downloadable research datasets</a> · <a style={link} href="/research/data#issuer-activity">Free embeddable SEC activity chart</a></p>
          <p><a style={link} href="/research/tools">Find research tools by question</a> · <a style={link} href="/research/technical-analysis">Stock charts and technical analysis</a> · <a style={link} href="/research/industries">Sector and industry research</a> · <a style={link} href="/research/compare">Compare stocks</a> · <a style={link} href="/research/historical-disclosures">Historical SEC disclosure study</a></p>
          <p><a style={link} href="/catalysts">Market-wide SEC filing dossiers</a> · <a style={link} href="/research/editorial-standards">Research standards and corrections</a></p>
          <FilingStoryList />
          <p style={{ fontSize: 14 }}><a href="/research/feed.xml" style={link}>Subscribe to Catalyst Pit research via RSS</a></p>
        </section>
        <section aria-labelledby="research-by-source">
          <h2 id="research-by-source" style={heading}>Find evidence by source</h2>
          <p>Use the original disclosure and its reporting period when citing a finding. Transaction dates, filing dates and quarter-end holdings describe different events. Our research notes identify the source, units, relevant dates and limitations; they do not substitute an estimate for a missing figure.</p>
          <ul style={{ paddingLeft: 24 }}>
            <li><a href="/insiders" style={link}>SEC Form 4 insider transactions</a> — compare trade date, code, shares and ownership.</li>
            <li><a href="/institutions" style={link}>Form 13F institutional holdings</a> — compare reported quarter-end positions.</li>
            <li><a href="/politicians" style={link}>Congressional disclosures</a> — check transaction dates, report dates and amount ranges.</li>
            <li><a href="/filings/material-8k" style={link}>Material SEC Form 8-K filings</a> — read actual corporate events and distinguish proposals from completed transactions.</li>
            <li><a href="/short-interest" style={link}>Short interest</a> — distinguish reported positions from daily short-sale volume.</li>
            <li><a href="/etfs" style={link}>ETF research</a> — verify coverage and reporting dates.</li>
            <li><a href="/earnings-calendar" style={link}>Earnings calendar</a> — distinguish scheduled events from reported results.</li>
            <li><a href="/scan" style={link}>Pit Scan: stock market movers and catalysts</a> — examine completed-session moves alongside filed evidence and market news.</li>
            <li><a href="/screener" style={link}>Free stock screener</a> — compare available technical indicators and filed financial metrics across securities.</li>
            <li><a href="/fear-greed" style={link}>Fear &amp; Greed Index</a> — review the market-wide reading and its scored components.</li>
          </ul>
          <p style={{ fontSize: 14 }}>For citations, use the canonical article URL, Catalyst Pit as the publisher, the publication date, and the original filing or authority linked in the article. <a href="/sitemap-research.xml" style={link}>Research sitemap</a> · <a href="/llms.txt" style={link}>Machine-readable site directory</a></p>
        </section>
        <p>Can an insider sell 30,000 shares and still end up with nearly two million more common shares? Hershey Trust did. The answer is in the transaction codes and the ownership balances.</p>
        <h2 style={heading}>What do P, S and C mean?</h2>
        <p>Start in Table I for common stock. Column 3 identifies the transaction. The A or D in column 4 tells you whether shares came in or went out. Those letters alone cannot tell you whether anyone paid cash.</p>
        <dl style={{ margin: '18px 0', padding: '4px 20px', background: 'var(--cp-white)', borderRadius: 10, border: '1px solid var(--cp-border)' }}>
          {codes.map(([code, name, meaning]) => <div key={code} style={{ margin: '16px 0' }}>
            <dt style={{ fontWeight: 700, color: 'var(--cp-green)' }}>{code} · {name}</dt>
            <dd style={{ margin: '3px 0' }}>{meaning}</dd>
          </div>)}
        </dl>
        <h2 style={heading}>Hershey Trust sold shares. Why did its balance rise?</h2>
        <p>On December 14 the trust exchanged two million Class B shares for two million common shares. Table II shows the Class B side. Table I shows the common stock it received. Counting both as new purchases would count the same exchange twice.</p>
        <p>Start with 176,119 direct common shares. Add the two million converted shares, then subtract the 30,000 sold over three days. That leaves <strong>2,146,119 direct common shares</strong>.</p>
        <a style={link} href="/research/hershey-trust-share-conversion-december-2026">Check the balances against both Hershey filings →</a>
        <h2 style={heading}>How much did Berkshire spend on Delta?</h2>
        <p>For each purchase row, multiply the number of shares in column 4 by the price in column 5. Add those amounts. Column 6 shows the balance after each transaction. Adding those balances would repeatedly count shares Berkshire already held.</p>
        <p>On December 18 the largest row was about $160.1 million. Two more rows brought Friday’s total to <strong>$196.57 million</strong>. Divide that by $308.42 million across all three days and Friday accounts for 63.7% of the spending.</p>
        <a style={link} href="/research/berkshire-delta-december-2026">See all three days of Delta purchases →</a>
        <h2 style={heading}>Form 4 questions</h2>
        <h3>Is a Rule 10b5-1 trade discretionary?</h3>
        <p>Review the form checkbox, plan adoption date when reported, and transaction footnotes. The checkbox indicates a plan intended to meet the rule’s affirmative-defense conditions; an unchecked box alone does not establish discretion, motive or legality.</p>
        <h3>Does an insider purchase mean the stock will rise?</h3>
        <p>No. Consider the reported price, size relative to prior holdings, ownership type and other evidence. See <a style={link} href="/insiders/cluster-buys">cluster purchases</a> and <a style={link} href="/insiders/ceo-cfo-buying">CEO and CFO purchases</a> for the defined windows.</p>
        <h2 style={heading}>Try it on another filing</h2>
        <p>Open the <a style={link} href="/insiders/ceo-cfo-buying">CEO and CFO purchase tracker</a>. Pick a company, open the linked Form 4 and compare the trade date with the filing date. Check the footnotes for weighted prices and indirect ownership.</p>
        <p>Use a <a style={link} href="/watchlist">free watchlist</a> to follow the company. You can also <a style={link} href="/pricing">compare Free and Pro</a>.</p>
        <p style={{ borderTop: '1px solid var(--cp-border)', paddingTop: 16, fontSize: 14 }}><a style={link} href={source}>SEC Form 4 instructions</a> · <a style={link} href="/research/feed.xml">Subscribe via RSS</a></p>
      </article>
    </main>
    <Footer />
  </>;
}
