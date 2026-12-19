import { BrandStyles, Footer, TopNav } from '../../../lib/cp-shared';
import { canonical, pageMeta } from '../../../lib/seo';
import Challenge from './Challenge';

const path = '/research/filing-challenge';
export const metadata = pageMeta({
  title: 'Can you read an insider trade? Three real SEC Form 4 questions',
  description: 'Test your reading of Sysco’s $5 billion sale, Berkshire’s Delta purchases and Hershey Trust’s conversion. Check each answer against the filing.',
  path,
});

export default function FilingChallenge() {
  return <>
    <BrandStyles />
    <TopNav />
    <main style={{ color: 'var(--cp-text)', background: 'var(--cp-bg)' }}>
      <article style={{ maxWidth: 720, margin: '0 auto', padding: '36px 18px', fontSize: 17, lineHeight: 1.55 }}>
        <a style={{ color: 'var(--cp-green)' }} href="/research">Form 4 guide</a> · December 2026
        <h1 style={{ fontSize: 'clamp(30px, 5vw, 46px)', lineHeight: 1.12 }}>Can you read an insider trade?</h1>
        <p>Three filings. Three questions. Check each answer against the SEC record.</p>
        <Challenge url={canonical(path)} />
      </article>
    </main>
    <Footer />
  </>;
}
