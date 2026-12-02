'use client';
import { C, Dot, TopNav, Footer, BrandStyles } from '../../../lib/cp-shared';
import RevenueDashboard from '../../../components/RevenueDashboard';

// THE OWNER'S REVENUE PAGE.
//
// ⚠️ NO metadata EXPORT AND NO SERVER RENDER. There is nothing here to index and nothing here a
// cache may hold: every figure is subscriber counts and MRR, which /api/internal/revenue serves
// `private, no-store` behind an owner check. The shell is public and empty; a non-owner who finds
// the URL gets a 401 from the fetch and a sentence saying so.
//
// It is reachable only by typing the URL — deliberately not in the nav, which is a reader's
// navigation and not an operator's.
export default function AdminRevenuePage() {
  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav />

      <div style={{ background: C.white, borderBottom: `1px solid ${C.border}`, padding: '20px 24px' }}>
        <div style={{ maxWidth: 1000, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Dot />
            <span style={{ fontSize: 10, color: C.muted, letterSpacing: '1px' }}>OWNER ONLY</span>
          </div>
          <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 32, fontWeight: 600, color: C.ink, margin: '0 0 4px', letterSpacing: '-0.5px' }}>
            Revenue
          </h1>
          <p style={{ fontSize: 13, color: C.muted, margin: 0, fontWeight: 300 }}>
            Recurring revenue against the data bill, the upgrade funnel, and whether Stripe and our
            own webhook agree.
          </p>
        </div>
      </div>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '22px 24px 48px', color: C.ink }}>
        <RevenueDashboard />
      </div>

      <Footer />
    </div>
  );
}
