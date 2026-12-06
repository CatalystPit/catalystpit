'use client'
// THE PAGE A FACEBOOK VISITOR LANDS ON.
//
// ⚠️ IT IS A LANDING PAGE, NOT A SECOND INSIDERS ROOM. Someone arrives here from a post: they want
// to see that the figures on the card are real, and then to get to the research. So it states the
// day, repeats the figures the card carried, lists the transactions with their SEC filings, and
// puts the route into the live room above the fold. It carries no filters, no pagination and no
// second opinion about the day — /insiders owns all of that.
//
// ⚠️ AND IT SHOWS THE FREE-TIER VIEW, because that is what the card was built from. The page says
// so rather than quietly showing a reader less than the number they arrived expecting.
import { C, BrandStyles, Footer, TopNav, Dot } from '../../../../../lib/cp-shared';
import { NO_ADS } from '../../../../../lib/adsense.mjs';
// ⚠️ IMPORTED HERE, NOT PASSED IN AS PROPS. The first version took a `fmt` object of formatter
// FUNCTIONS from the server component, and a function cannot cross that boundary — Next answered
// the route with a 500 ("Functions cannot be passed directly to Client Components") while every
// query behind it was correct. These modules are pure, so the client can simply import them.
import { fmtUsd, fmtShares, plural } from '../../../../../lib/insider-daily.mjs';

const H2 = {
  fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: '0.5px',
  color: C.ink, margin: '0 0 10px',
};

export default function DailyReportView({
  data, day, type, label, dateText, rows, researchHref, shareUrl,
}) {
  const b = data?.buys || {};
  const s = data?.sells || {};
  const lines = (b.lines || 0) + (s.lines || 0);
  const showBuys = type !== 'sells';
  const showSells = type !== 'buys';

  const tile = (title, side, tone) => (
    <div style={{
      background: C.white, border: `1px solid ${C.border}`, borderLeft: `4px solid ${tone}`,
      borderRadius: 8, padding: '12px 14px', flex: '1 1 210px', minWidth: 200,
    }}>
      <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 10, fontWeight: 700, letterSpacing: '0.6px', color: C.dim }}>
        {title}
      </div>
      <div className="cp-num" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 26, fontWeight: 700, color: tone, marginTop: 4 }}>
        {fmtUsd(side.reconciledValue)}
      </div>
      <div style={{ fontSize: 11.5, color: C.muted, marginTop: 3 }}>
        {plural(side.lines || 0, 'transaction line')}
        {(side.lines || 0) !== (side.reconciledLines || 0) && <> &middot; {side.reconciledLines || 0} priced</>}
        {' '}&middot; {plural(side.companies || 0, 'company', 'companies')}
      </div>
    </div>
  );

  return (
    <div style={{ background: C.bg, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active="Insiders" />

      <div style={{ background: C.white, borderBottom: `1px solid ${C.border}`, padding: '20px 24px' }}>
        <div style={{ maxWidth: 1000, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Dot />
            <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 10, color: C.muted, letterSpacing: '1px' }}>
              FORM 4 · SEC EDGAR
            </span>
          </div>
          <h1 style={{
            fontFamily: "'Cormorant Garamond',serif", fontSize: 32, fontWeight: 600, color: C.ink,
            margin: '0 0 4px', letterSpacing: '-0.5px',
          }}>
            {label}
          </h1>
          <p style={{ fontSize: 13.5, color: C.muted, margin: 0, fontWeight: 300 }}>
            Filed with the SEC on {dateText}.
          </p>
        </div>
      </div>

      <div {...NO_ADS} style={{ maxWidth: 1000, margin: '16px auto', padding: '0 24px 40px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* ⚠️ THE ROUTE INTO THE RESEARCH IS ABOVE EVERYTHING ELSE. A visitor arriving from a post
            has already seen the figures on the card; what they cannot get there is the rest. */}
        <a href={researchHref} style={{
          display: 'inline-flex', alignItems: 'center', gap: 8, alignSelf: 'flex-start',
          background: C.green, color: '#fff', border: `1px solid ${C.green}`, borderRadius: 7,
          padding: '11px 18px', fontFamily: "'DM Sans',sans-serif", fontSize: 13.5, fontWeight: 700,
          textDecoration: 'none',
        }}>
          Open the full research for this day →
        </a>

        {lines === 0 ? (
          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '16px 18px', fontSize: 13, color: C.text, lineHeight: 1.7 }}>
            <strong>No open-market insider transactions were filed with the SEC on {dateText}.</strong>{' '}
            SEC filing days are business days: a Saturday, a Sunday or a market holiday carries no
            Form 4 filings at all. The{' '}
            <a href="/insiders" style={{ color: C.green }}>insider trading tracker</a> shows the most
            recent day with activity.
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {showBuys && tile('PURCHASES', b, C.green)}
              {showSells && tile('SALES', s, C.red)}
            </div>

            <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '14px 16px' }}>
              <h2 style={H2}>LARGEST REPORTED TRANSACTIONS</h2>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: "'DM Sans',sans-serif", fontSize: 12.5 }}>
                  <caption style={{ captionSide: 'top', textAlign: 'left', fontSize: 11.5, color: C.muted, paddingBottom: 8 }}>
                    Ranked by the value we can corroborate against the licensed session close.
                  </caption>
                  <thead>
                    <tr style={{ textAlign: 'left', color: C.dim, fontSize: 10, letterSpacing: '0.5px' }}>
                      <th style={{ padding: '6px 8px' }}>SIDE</th>
                      <th style={{ padding: '6px 8px' }}>TICKER</th>
                      <th style={{ padding: '6px 8px' }}>INSIDER</th>
                      <th style={{ padding: '6px 8px', textAlign: 'right' }}>SHARES</th>
                      <th style={{ padding: '6px 8px', textAlign: 'right' }}>VALUE</th>
                      <th style={{ padding: '6px 8px' }}>TRADED</th>
                      <th style={{ padding: '6px 8px' }}>FILED</th>
                      <th style={{ padding: '6px 8px' }}>FORM 4</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={`${r.side}-${r.ticker}-${r.value}`} style={{ borderTop: `1px solid ${C.border}` }}>
                        <td style={{ padding: '9px 8px' }}>
                          <span style={{
                            background: r.side === 'sell' ? C.red : C.green, color: '#fff',
                            borderRadius: 4, padding: '2px 7px', fontSize: 10, fontWeight: 700,
                          }}>{r.side === 'sell' ? 'SELL' : 'BUY'}</span>
                        </td>
                        <td style={{ padding: '9px 8px', fontWeight: 700 }}>
                          <a href={`/ticker/${encodeURIComponent(r.ticker)}`} style={{ color: C.ink, textDecoration: 'none' }}>
                            {r.ticker}
                          </a>
                        </td>
                        <td style={{ padding: '9px 8px', color: C.text }}>
                          {r.executive}{r.role ? <span style={{ color: C.dim }}> · {r.role}</span> : null}
                        </td>
                        <td className="cp-num" style={{ padding: '9px 8px', textAlign: 'right', color: C.muted }}>{fmtShares(r.shares)}</td>
                        <td className="cp-num" style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 700, color: r.side === 'sell' ? C.red : C.green }}>
                          {fmtUsd(r.value)}
                        </td>
                        {/* ⚠️ TRADED AND FILED STAY TWO COLUMNS. They are two to three days apart
                            for most of this data and conflating them is the error this product
                            refuses to make. */}
                        <td style={{ padding: '9px 8px', color: C.dim, whiteSpace: 'nowrap' }}>
                          {r.tradedFirst ? <time dateTime={r.tradedFirst}>{r.tradedFirst}</time> : '—'}
                        </td>
                        <td style={{ padding: '9px 8px', color: C.dim, whiteSpace: 'nowrap' }}>
                          {r.filed ? <time dateTime={r.filed}>{r.filed}</time> : '—'}
                        </td>
                        <td style={{ padding: '9px 8px' }}>
                          {r.filingUrl
                            ? <a href={r.filingUrl} target="_blank" rel="noopener noreferrer" style={{ color: C.green }}>SEC ↗</a>
                            : <span style={{ color: C.dim }}>—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '14px 16px' }}>
              <h2 style={H2}>HOW THESE FIGURES ARE COMPUTED</h2>
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: 12.5, color: C.muted, lineHeight: 1.75 }}>
                <li>Open-market purchases and sales only. Grants, tax withholding, option exercises, gifts and conversions are not transactions and are excluded, as are derivative lines and amendments.</li>
                <li>Dollar totals cover only the lines whose price reconciles against the licensed session close. {data?.collapsedLines > 0 && <>{plural(data.collapsedLines, 'duplicate line')} counted once. </>}An unstatable total is shown as a dash, never as zero.</li>
                <li>Filing dates and transaction dates are separate columns: a Form 4 is due two business days after the trade.</li>
                {data?.withheld > 0 && (
                  <li>
                    {plural(data.withheld, 'further transaction line')} filed that day
                    {data.withheld === 1 ? ' is' : ' are'} not included here. This page shows the
                    free end-of-day view, which is what the shared graphic was built from;
                    CatalystPit Pro carries the rest.
                  </li>
                )}
                <li>Source: SEC Form 4 filings. Nothing on this page is investment advice — see our <a href="/disclaimer" style={{ color: C.green }}>disclaimer</a>.</li>
              </ul>
            </div>
          </>
        )}

        <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '14px 16px' }}>
          <h2 style={H2}>RELATED RESEARCH</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.8 }}>
            <li><a href="/insiders" style={{ color: C.green }}>Insider trading tracker</a> — every open-market buy and sell from Form 4, filing by filing.</li>
            <li><a href="/insiders/ceo-cfo-buying" style={{ color: C.green }}>CEO and CFO purchases</a> — open-market buys by the sitting chief executive or chief financial officer.</li>
            <li><a href="/insiders/cluster-buys" style={{ color: C.green }}>Insider cluster buys</a> — companies where three or more insiders bought inside thirty days.</li>
            <li><a href="/filings/material-8k" style={{ color: C.green }}>Material 8-K filings</a> — what companies disclosed to the SEC, by category.</li>
          </ul>
          <div style={{ marginTop: 10, fontSize: 11, color: C.dim, wordBreak: 'break-all' }}>{shareUrl}</div>
        </div>

        <Footer />
      </div>
      <span style={{ display: 'none' }}>{day}</span>
    </div>
  );
}
