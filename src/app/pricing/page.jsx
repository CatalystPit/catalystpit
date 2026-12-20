import { BrandStyles, Footer, TopNav } from '../../lib/cp-shared';
import { pageMeta } from '../../lib/seo';
import { FREE_ALWAYS, PRO_PRICE_USD, proBenefits } from '../../lib/pro-benefits.mjs';

const monthly = '$' + PRO_PRICE_USD.toFixed(2);
export const metadata = pageMeta({
  path: '/pricing', title: 'Catalyst Pit pricing and features | Free and Pro',
  description: 'Compare free stock research with Catalyst Pit Pro at ' + monthly + ' USD per month. See what is included before you sign up.',
});

const panel = { display: 'flex', flexDirection: 'column', background: 'var(--cp-white)', border: '1px solid var(--cp-border)', padding: 'clamp(18px, 3vw, 32px)', borderRadius: 14, minWidth: 0 };
const button = { display: 'block', padding: '12px 14px', textAlign: 'center', textDecoration: 'none', fontSize: 16, fontWeight: 700, borderRadius: 8, background: '#1E5C38', color: '#fff' };
const heading = { margin: 0, fontSize: 24, lineHeight: 1.2 };
const amount = { fontSize: 34, fontWeight: 700, margin: '12px 0 4px', fontVariantNumeric: 'tabular-nums' };
const list = { paddingLeft: 20, margin: '12px 0 26px', flexGrow: 1 };
const link = { color: 'var(--cp-green)', textDecoration: 'underline', textUnderlineOffset: 3 };

export default function Pricing() {
  return <>
    <BrandStyles />
    <TopNav />
    <main style={{ background: 'var(--cp-bg)', color: 'var(--cp-text)', lineHeight: 1.55 }}>
      <div style={{ maxWidth: 940, margin: '0 auto', padding: '42px 18px', fontSize: 16 }}>
        <h1 style={{ fontSize: 'clamp(30px, 5vw, 44px)', lineHeight: 1.1, margin: '0 0 14px' }}>Catalyst Pit pricing</h1>
        <p style={{ maxWidth: 670, marginBottom: 24 }}>Read filings and screen stocks for free. A free account includes the same research and tools as Pro. Choose Pro to remove ads.</p>
        <div id="features" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 18, scrollMarginTop: 96 }}>
          <section style={panel}>
            <h2 style={heading}>Free</h2>
            <div style={amount}>$0</div>
            <p>Explore the public data now. Create a free account to save your research.</p>
            <ul style={list}>{FREE_ALWAYS.map(label => <li style={{ marginBottom: 8 }} key={label}>{label}</li>)}</ul>
            <a href="/watchlist" style={{ ...button, background: 'var(--cp-greenLight)', color: 'var(--cp-green)' }}>Start a free watchlist</a>
          </section>
          <section style={{ ...panel, border: '2px solid var(--cp-green)' }}>
            <h2 style={heading}>Catalyst Pit Pro</h2>
            <div style={amount}>{monthly} <span style={{ fontSize: 15, fontWeight: 500 }}>USD per month</span></div>
            <p>Everything in Free, plus</p>
            <ul style={list}>{proBenefits().map(b => <li key={b.id} style={{ marginBottom: 8 }}>{b.label}</li>)}</ul>
            <p style={{ fontSize: 14 }}>Renews monthly until you cancel. Manage your subscription in your account.</p>
            <a href="/account" style={button}>Review Pro in your account</a>
          </section>
        </div>
        <section style={{ marginTop: 30 }}>
          <h2 style={heading}>Try the research first</h2>
          <p><a href="/research" style={link}>See how to read SEC filings</a> or explore the <a style={link} href="/insiders">insider trading tracker</a> without signing in.</p>
          <p style={{ color: 'var(--cp-muted)', fontSize: 14 }}>If you are signed out, the account and watchlist links take you to sign in. Opening your account does not start a subscription.</p>
        </section>
      </div>
    </main>
    <Footer />
  </>;
}
