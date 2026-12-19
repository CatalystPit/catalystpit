import ResearchShare from '../ResearchShare';
import { BrandStyles, TopNav, Footer } from '../../../lib/cp-shared';
import { canonical, pageMeta, SITE_NAME } from '../../../lib/seo';

const path = '/research/hershey-trust-share-conversion-december-2026';
const conversion = 'https://www.sec.gov/Archives/edgar/data/47111/000095014226003293/0000950142-26-003293-index.html';
const sales = 'https://www.sec.gov/Archives/edgar/data/47111/000095014226003303/0000950142-26-003303-index.html';
const title = 'Why Hershey Trust added 2 million common shares while selling HSY';
const description = 'Two Form 4 filings explain how a Class B conversion and three days of sales changed the Milton Hershey School Trust’s direct common stock balance.';
const image = canonical('/research/cards/HSY');
const meta = pageMeta({ title, description, path, ogType: 'article' });
export const metadata = {
  ...meta,
  openGraph: { ...meta.openGraph, images: [{ url: image, width: 1200, height: 630, alt: 'Hershey Trust converted 2 million Class B shares and sold 30,000 common shares.' }] },
  twitter: { ...meta.twitter, images: [image] },
};
const ld = {
  '@context': 'https://schema.org', '@type': 'Article', headline: title, description,
  image, mainEntityOfPage: canonical(path), datePublished: '2026-12-19', citation: [conversion, sales],
  author: { '@type': 'Organization', name: SITE_NAME, url: canonical('/') },
};

const balances = [
  ['Before conversion', '176,119'],
  ['Dec 14 · after conversion', '2,176,119'],
  ['Dec 14 · after sales', '2,166,119'],
  ['Dec 15 · after sales', '2,156,119'],
  ['Dec 16 · after sales', '2,146,119'],
];
const link = { color: 'var(--cp-green)', textDecoration: 'underline', textUnderlineOffset: 3 };

export default function HersheyResearch() {
  return <>
    <BrandStyles />
    <TopNav />
    <main style={{ background: 'var(--cp-bg)', color: 'var(--cp-text)' }}>
      <article style={{ maxWidth: 720, margin: '0 auto', padding: '40px 18px', fontSize: 17, lineHeight: 1.65 }}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
        <div style={{ color: 'var(--cp-green)', fontSize: 13, fontWeight: 700, letterSpacing: 1 }}>
          CATALYST PIT RESEARCH · <time dateTime="2026-12-19">DEC 19, 2026</time>
        </div>
        <h1 style={{ color: 'var(--cp-ink)', fontSize: 'clamp(30px,5vw,46px)', lineHeight: 1.12, margin: '16px 0' }}>{title}</h1>
        <p>Hershey Trust Co., acting as trustee for the Milton Hershey School Trust, sold 30,000 Hershey shares from December 14 through 16. Yet its direct common stock balance <strong>rose by 1,970,000 shares</strong> over those three days.</p>
        <p>The explanation is in a separate <a href={conversion} style={link}>December 15 Form 4</a>. On December 14 the trust exchanged two million Class B shares it already owned for the same number of common shares. The conversion itself left the combined share count unchanged.</p>
        <ResearchShare title={title} url={canonical(path)} />
        <figure style={{ margin: '26px 0', background: 'var(--cp-white)', padding: 16, borderRadius: 10, border: '1px solid var(--cp-border)' }}>
          <figcaption style={{ fontWeight: 700, marginBottom: 12 }}>Direct common shares held by the trust</figcaption>
          {balances.map(([stage, count]) => <div key={stage} style={{ borderTop: '1px solid var(--cp-border)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6, padding: '9px 0', fontSize: 15 }}>
            <span>{stage}</span><strong style={{ fontVariantNumeric: 'tabular-nums' }}>{count}</strong>
          </div>)}
          <div style={{ color: 'var(--cp-muted)', fontSize: 13 }}>Excludes Class B and separately reported indirect holdings. We calculated the opening balance by subtracting the converted shares from the first reported balance.</div>
        </figure>
        <h2 style={{ lineHeight: 1.2 }}>Twenty sale entries, three equal daily totals</h2>
        <p>The <a style={link} href={sales}>December 16 Form 4</a> lists six sale rows for Monday, nine for Tuesday and five for Wednesday. Group them by trade date and the trust sold exactly 10,000 shares each day. The filing marks transactions under a Rule 10b5-1 trading plan.</p>
        <p>The average sale price fell from about $178.48 on Monday to $168.55 on Wednesday. For the same number of shares, that meant about $99,300 less in proceeds on Wednesday. Across all three days, the sales totaled approximately $5.22 million before fees.</p>
        <p style={{ fontSize: 14, color: 'var(--cp-muted)' }}>We multiplied the shares on each sale row by its reported price and divided daily proceeds by daily shares sold. The filings do not establish how many shares the trust will sell next.</p>
        <aside style={{ borderTop: '1px solid var(--cp-border)', paddingTop: 18 }}>
          <strong>Check the next filing</strong>
          <p>Review <a href="/ticker/HSY/insiders" style={link}>Hershey’s insider transactions</a> or add HSY to <a href="/watchlist" style={link}>your free watchlist</a>.</p>
          <a style={link} href="/research/berkshire-delta-december-2026">How Berkshire’s $308.4 million in Delta purchases unfolded over three days →</a>
        </aside>
      </article>
    </main>
    <Footer />
  </>;
}
