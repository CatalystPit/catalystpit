'use client';
import { C, Dot, TopNav, Footer, BrandStyles } from '../../lib/cp-shared';
import PortfolioClient from '../../components/PortfolioClient';

// PORTFOLIO TRACKING — free for every signed-in reader, one portfolio; Pro keeps up to ten.
//
// ⚠️ A CLIENT PAGE ON PURPOSE, AND IT IS NOT A PERFORMANCE OVERSIGHT. Everything on it is one
// person's holdings, their cost basis and their gains. Server-rendering any of it would put
// private financial data into HTML that a cache in the path could hold, which is the one thing
// this page must never do — so the shell is public and static, and the figures arrive over a
// `private, no-store` fetch after sign-in. The same reason /watchlist is a client page.
//
// There is deliberately no metadata export here beyond the shell: a portfolio page has nothing to
// index, and asking a crawler to index one would be asking it to index an empty state.
export default function PortfolioPage() {
  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active="Portfolio" />

      <div style={{ background: C.white, borderBottom: `1px solid ${C.border}`, padding: '20px 24px' }}>
        <div style={{ maxWidth: 1000, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Dot />
            <span style={{ fontSize: 10, color: C.muted, letterSpacing: '1px' }}>YOUR PORTFOLIO</span>
          </div>
          <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 32, fontWeight: 600, color: C.ink, margin: '0 0 4px', letterSpacing: '-0.5px' }}>
            Portfolio
          </h1>
          <p style={{ fontSize: 13, color: C.muted, margin: 0, fontWeight: 300 }}>
            What you hold, what it is worth, and the evidence on each position. Visible only to you.
          </p>
        </div>
      </div>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '20px 24px 48px' }}>
        <PortfolioClient />
      </div>

      <Footer />
    </div>
  );
}
