'use client'
// THE PAGE SOMEBODY LANDS ON FROM A SHARED CHART.
//
// ⚠️ IT IS A LANDING PAGE, NOT A SECOND CHART. The interactive chart is on the ticker page, with
// the reader's own pan, zoom, drawings and live evidence; duplicating it here would be a second
// implementation whose job is to look like the first. So this states what was shared, says
// plainly that the preview picture is our own rendering rather than the sender's screen, and puts
// the route into the real chart above the fold.
//
// ⚠️ AND IT CARRIES NO PRICE THE CARD DOES NOT. Everything on it comes from the same
// chartShareFacts the Open Graph image is drawn from — last close only, which is the end-of-day
// research product, because an Open Graph image is fetched without a session and shown to everyone.
import { C, BrandStyles, Footer, TopNav, Dot } from '../../../../../lib/cp-shared';
import { NO_ADS } from '../../../../../lib/adsense.mjs';

const H2 = {
  fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: '0.5px',
  color: C.ink, margin: '0 0 10px',
};

export default function ChartShareLanding({
  symbol, company, asOf, priceText, changeText, up, tfLabel, chartTypeLabel,
  compare, indicatorLabels, evidenceOn, newsOn, researchHref, shareUrl,
  imageUrl, imageWidth, imageHeight,
}) {
  const tone = up == null ? C.muted : (up ? C.green : C.red);
  const row = (label, value) => (
    <li>
      <span style={{ color: C.dim }}>{label}: </span>
      <span style={{ color: C.text }}>{value}</span>
    </li>
  );

  return (
    <div style={{ background: C.bg, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav />

      <div style={{ background: C.white, borderBottom: `1px solid ${C.border}`, padding: '20px 24px' }}>
        <div style={{ maxWidth: 1000, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Dot />
            <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 10, color: C.muted, letterSpacing: '1px' }}>
              SHARED CHART
            </span>
          </div>
          <h1 style={{
            fontFamily: "'Cormorant Garamond',serif", fontSize: 32, fontWeight: 600, color: C.ink,
            margin: '0 0 4px', letterSpacing: '-0.5px',
          }}>
            {company ? `${symbol} · ${company}` : symbol}
          </h1>
          <p style={{ fontSize: 13.5, color: C.muted, margin: 0, fontWeight: 300 }}>
            {tfLabel} {chartTypeLabel.toLowerCase()} chart
            {priceText ? <> &middot; <span style={{ color: C.ink, fontWeight: 600 }}>{priceText}</span>{changeText ? <span style={{ color: tone, fontWeight: 600 }}> {changeText}</span> : null}{asOf ? <> at the close on {asOf}</> : null}</> : null}
          </p>
        </div>
      </div>

      <div {...NO_ADS} style={{ maxWidth: 1000, margin: '16px auto', padding: '0 24px 40px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* ⚠️ THE ROUTE INTO THE REAL CHART IS ABOVE EVERYTHING ELSE. Somebody arriving from a post
            has already seen the preview; what they cannot get there is the interactive chart. */}
        <a href={researchHref} style={{
          display: 'inline-flex', alignItems: 'center', gap: 8, alignSelf: 'flex-start',
          background: C.green, color: '#fff', border: `1px solid ${C.green}`, borderRadius: 7,
          padding: '11px 18px', fontFamily: "'DM Sans',sans-serif", fontSize: 13.5, fontWeight: 700,
          textDecoration: 'none',
        }}>
          Open the interactive chart with this setup →
        </a>

        {/* ⚠️ THE EXPORT ITSELF, NOT A RENDERING OF IT. This is the same file og:image and
            twitter:image point at, so what a reader sees here is byte-for-byte what Facebook and X
            show — there is no second picture to disagree with. */}
        {imageUrl ? (
          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt={`${symbol} chart shared from Catalyst Pit`}
              width={imageWidth || undefined} height={imageHeight || undefined}
              style={{ width: '100%', height: 'auto', display: 'block' }} />
          </div>
        ) : null}

        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '14px 16px' }}>
          <h2 style={H2}>THE CHART THAT WAS SHARED</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.85 }}>
            {row('Interval', tfLabel)}
            {row('Chart type', chartTypeLabel)}
            {compare?.length ? row('Compared with', compare.join(', ')) : null}
            {indicatorLabels?.length ? row('Indicators', indicatorLabels.join(', ')) : null}
            {row('Evidence markers', evidenceOn ? 'on' : 'off')}
            {row('News markers', newsOn ? 'on' : 'off')}
          </ul>
        </div>

        {/* ⚠️ SAID PLAINLY, BECAUSE THE PREVIEW LOOKS LIKE A CHART AND IS NOT THE SENDER'S SCREEN. */}
        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '14px 16px' }}>
          <h2 style={H2}>ABOUT THIS PICTURE</h2>
          <p style={{ margin: 0, fontSize: 12.5, color: C.muted, lineHeight: 1.75, fontWeight: 300 }}>
            This is the chart export the sender made, at the moment they shared it &mdash; the same
            candlesticks, volume, indicators, evidence markers and insider labels they were looking
            at. It is a still picture of that moment, so prices have moved since. Open the
            interactive chart for the live version.
          </p>
          <p style={{ margin: '8px 0 0', fontSize: 12.5, color: C.muted, lineHeight: 1.75, fontWeight: 300 }}>
            Prices here are end-of-day closes{asOf ? ` as of ${asOf}` : ''}. Nothing on this page is
            investment advice &mdash; see our <a href="/disclaimer" style={{ color: C.green }}>disclaimer</a>.
          </p>
        </div>

        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '14px 16px' }}>
          <h2 style={H2}>RELATED RESEARCH</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.8 }}>
            <li><a href={`/ticker/${encodeURIComponent(symbol)}`} style={{ color: C.green }}>{symbol} research</a> &mdash; filings, insiders, institutions and fundamentals.</li>
            <li><a href="/insiders" style={{ color: C.green }}>Insider trading tracker</a> &mdash; open-market buys and sells from SEC Form 4.</li>
            <li><a href="/filings/material-8k" style={{ color: C.green }}>Material 8-K filings</a> &mdash; what companies disclosed to the SEC.</li>
            <li><a href="/consensus" style={{ color: C.green }}>Pit Consensus</a> &mdash; where the evidence agrees and where it conflicts.</li>
          </ul>
          <div style={{ marginTop: 10, fontSize: 11, color: C.dim, wordBreak: 'break-all' }}>{shareUrl}</div>
        </div>

        <Footer />
      </div>
    </div>
  );
}
