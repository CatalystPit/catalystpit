import ResearchShare from '../ResearchShare';
import { BrandStyles, TopNav, Footer } from '../../../lib/cp-shared';
import { canonical, pageMeta, SITE_NAME } from '../../../lib/seo';

const path = '/research/berkshire-delta-december-2026';
const source = 'https://www.sec.gov/Archives/edgar/data/27904/000119312526503585/xslF345X06/ownership.xml';
const title = 'Berkshire bought $308.4M of Delta stock. When did it buy?';
const description = 'Friday accounted for 63.7% of Berkshire Hathaway’s Delta Air Lines purchases in its December 18 Form 4. See the day-by-day totals and how to read the filing.';
const image = canonical('/research/cards/DAL');
const meta = pageMeta({ title, description, path, ogType: 'article' });
export const metadata = {
  ...meta,
  openGraph: { ...meta.openGraph, images: [{ url: image, width: 1200, height: 630, alt: 'Berkshire bought $308.4 million of Delta shares over three days.' }] },
  twitter: { ...meta.twitter, images: [image] },
};

// Table I, code P. Use the four-decimal weighted prices in the filing data.
// Keep this dated analysis independent of live quotes and member feeds.
const groups = [
  ['Wed, Dec 16', [[740290, 79.3953]]],
  ['Thu, Dec 17', [[288396, 79.3968], [377258, 79.9921]]],
  ['Fri, Dec 18', [[174381, 80.2218], [1961061, 81.6324], [274376, 81.9691]]],
];
const days = groups.map(([date, rows]) => ({
  date,
  shares: rows.reduce((sum, [n]) => sum + n, 0),
  value: rows.reduce((sum, [n, price]) => sum + n * price, 0),
}));
const total = days.reduce((sum, d) => sum + d.value, 0);
const shares = days.reduce((sum, d) => sum + d.shares, 0);
const millions = value => '$' + (value / 1e6).toFixed(2) + 'M';
const article = {
  '@context': 'https://schema.org', '@type': 'Article', headline: title,
  description, datePublished: '2026-12-19', image, mainEntityOfPage: canonical(path),
  author: { '@type': 'Organization', name: SITE_NAME, url: canonical('/') }, citation: source,
};
const link = { color: 'var(--cp-green)', textDecoration: 'underline', textUnderlineOffset: 3 };

export default function DeltaResearch() {
  return <>
    <BrandStyles />
    <TopNav />
    <main style={{ background: 'var(--cp-bg)', color: 'var(--cp-text)' }}>
      <article style={{ maxWidth: 720, margin: '0 auto', padding: '40px 18px', fontSize: 17, lineHeight: 1.65 }}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(article) }} />
        <div style={{ color: 'var(--cp-green)', fontSize: 13, fontWeight: 700, letterSpacing: 1 }}>
          CATALYST PIT RESEARCH · <time dateTime="2026-12-19">DEC 19, 2026</time>
        </div>
        <h1 style={{ color: 'var(--cp-ink)', fontSize: 'clamp(30px,5vw,48px)', lineHeight: 1.1, margin: '16px 0' }}>{title}</h1>
        <p>Berkshire Hathaway bought more Delta Air Lines stock on Friday than on Wednesday and Thursday combined. Friday’s purchases totaled about {millions(days[2].value)}, or <strong>{(100 * days[2].value / total).toFixed(1)}%</strong> of the three days’ spending.</p>
        <ResearchShare title={title} url={canonical(path)} />
        <figure style={{ background: 'var(--cp-white)', margin: '24px 0', padding: '20px 16px', borderRadius: 10, border: '1px solid var(--cp-border)' }}>
          <figcaption style={{ fontWeight: 700 }}>Delta Air Lines (DAL) purchases by trade date</figcaption>
          {days.map(d => <div key={d.date} style={{ marginTop: 16, fontVariantNumeric: 'tabular-nums' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', fontSize: 15 }}>
              <span>{d.date}</span><strong>{millions(d.value)}</strong>
            </div>
            <div aria-hidden="true" style={{ background: 'var(--cp-surface)', margin: '5px 0', borderRadius: 4 }}>
              <div style={{ width: (d.value / days[2].value * 100) + '%', height: 14, background: 'var(--cp-green)', borderRadius: 4 }} />
            </div>
            <div style={{ color: 'var(--cp-muted)', fontSize: 13 }}>{d.shares.toLocaleString('en-US')} shares</div>
          </div>)}
          <p style={{ marginBottom: 0, fontSize: 15 }}>Total <strong>{millions(total)}</strong> across {shares.toLocaleString('en-US')} shares, or about ${(total / shares).toFixed(2)} per share.</p>
        </figure>
        <h2 style={{ lineHeight: 1.25 }}>Why one $160 million entry tells only part of the story</h2>
        <p>The biggest line in <a style={link} href={source}>Berkshire’s December 18 SEC Form 4</a> covers 1,961,061 shares worth about $160.1 million. Two other lines add about $36.5 million on Friday alone. Each line groups trades at a weighted average price, so six rows do not imply six individual orders.</p>
        <p>The ownership column is a running balance. Adding those balances would count the same shares repeatedly. The final row shows 69,607,000 shares, up from 65,791,238 before the first purchase reported here.</p>
        <h2 style={{ lineHeight: 1.25 }}>Who owns the shares?</h2>
        <p>Footnote 2 identifies National Indemnity Company, a Berkshire subsidiary, as the holder. That explains why Berkshire reports indirect ownership. The filing gives no reason for the purchases and does not identify the person who decided to buy.</p>
        <p style={{ color: 'var(--cp-muted)', fontSize: 14 }}>We multiplied shares by each purchase row’s weighted average price, grouped by trade date and rounded after summing. Displayed amounts can differ by $0.01 million when added. This analysis covers one filing and is for information only.</p>
        <aside style={{ borderTop: '1px solid var(--cp-border)', paddingTop: 18 }}>
          <strong>Follow the next Delta filing</strong>
          <p>Open <a style={link} href="/watchlist">your free watchlist</a> and add DAL. You can also review <a style={link} href="/ticker/DAL">Delta’s stock history</a> or <a style={link} href="/insiders">compare recent insider trades</a>. Public filing tables can lag after-hours disclosures until the next market close.</p>
          <a style={link} href="/research/hershey-trust-share-conversion-december-2026">Why Hershey Trust’s common share balance grew while it sold stock →</a>
        </aside>
      </article>
    </main>
    <Footer />
  </>;
}
