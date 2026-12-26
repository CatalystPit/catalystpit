'use client';
import { C, BrandStyles, Logo, Footer } from '../../../lib/cp-shared';

// ── ⚠️ WHAT THIS PAGE MAY AND MAY NOT SAY ──────────────────────────────────
//
// It reports a FACT — three or more people filed open-market purchases of one issuer inside thirty
// days — and it links to the filings. It does not say that is bullish, predictive, or a signal.
//
// That restraint is not squeamishness; it is the standing rule of this product, and the research on
// this exact pattern is a good illustration of why. The widely repeated claim that cluster buys
// outperform by 4.8% traces, in the search results that motivated this page, to a PROMOTIONAL
// LISTING for a scraper citing Lakonishok & Lee (2001). We have not read that paper, cannot vouch
// for the figure, and will not repeat it. No score, no rating, no "conviction" language.
//
// ⚠️ AND THE DOLLAR COLUMN IS NOT THE HEADLINE, because it cannot carry one. See the long note on
// insiderClusterBuys: ordering by dollars puts Windward Bio Group first on $54.9m of purchases at a
// uniform $17.00 for a security we hold no price history for at all. The page ranks by people,
// shows what dollars it can stand behind, and says plainly what is missing from them.

const fmtUsd = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return null;
  const v = Number(n);
  if (v === 0) return '$0';
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (Math.abs(v) >= 1e3) return `$${Math.round(v / 1e3)}K`;
  return `$${Math.round(v).toLocaleString('en-US')}`;
};
const dayLong = (ymd) => {
  if (!ymd) return null;
  const [y, m, d] = String(ymd).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US',
    { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};
const plural = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;

const H2 = {
  fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 700, color: C.ink,
  letterSpacing: '0.6px', margin: '0 0 12px',
};
const card = {
  background: C.white, border: `1px solid ${C.border}`, borderRadius: 8,
  padding: '20px 22px', margin: '0 0 22px',
};
const th = {
  padding: '9px 12px', textAlign: 'left', fontFamily: "'DM Sans',sans-serif", fontSize: 10,
  fontWeight: 700, color: C.muted, letterSpacing: '0.6px', borderBottom: `1px solid ${C.border2}`,
  whiteSpace: 'nowrap',
};
const td = { padding: '10px 12px', fontSize: 13, color: C.text, borderBottom: `1px solid ${C.border}` };
const tdNum = { ...td, textAlign: 'right', fontFamily: "'DM Sans',sans-serif", whiteSpace: 'nowrap' };

export default function ClusterBuysView({ data }) {
  const available = Array.isArray(data?.clusters);
  const clusters = available ? data.clusters : [];
  const windowDays = data?.windowDays ?? 30;
  const minInsiders = data?.minInsiders ?? 3;
  const qualifying = data?.qualifying ?? 0;
  const capped = qualifying > clusters.length;

  // The newest purchase anywhere in the set, which is the honest "as of" for the whole page — it is
  // a transaction date from a filing, not a timestamp of when this page was generated.
  const latest = clusters.reduce((a, c) => (c.lastBuy && c.lastBuy > a ? c.lastBuy : a), '');
  const totalWithheld = clusters.reduce((n, c) => n + (c.valueWithheld || 0), 0);
  const totalUnpriced = clusters.reduce((n, c) => n + (c.unpricedFilings || 0), 0);

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, minHeight: '100vh', color: C.text }}>
      <BrandStyles />
      <div style={{
        background: C.navBg, height: 50, display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '0 24px', position: 'sticky', top: 0, zIndex: 100,
        borderBottom: '1px solid rgba(255,255,255,0.15)',
      }}>
        <a href="/" style={{ textDecoration: 'none' }}><Logo dark /></a>
        <a href="/insiders" style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', textDecoration: 'none', fontWeight: 300 }}>
          ← Insider trading tracker
        </a>
      </div>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '36px 20px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>
          <a href="/insiders" style={{ color: C.green, textDecoration: 'none' }}>Insider trading</a>
          <span style={{ color: C.hint }}> / </span>
          <span>Cluster buys</span>
        </nav>

        <h1 style={{
          fontFamily: "'DM Sans',sans-serif", fontSize: 32, fontWeight: 700, color: C.ink,
          margin: '0 0 10px', letterSpacing: '-0.5px', lineHeight: 1.15,
        }}>
          Insider cluster buys
        </h1>

        {/* ── THE ANSWER, FIRST, IN ONE SENTENCE ──────────────────────────────
            A searcher arriving from "cluster buys" or "multiple insiders buying the same stock"
            gets the count, the criteria and the date before anything else — not a chart, not a
            filter bar, and not a definition they did not ask for. */}
        {!available ? <p role="status" style={{fontSize:16,color:C.muted}}>The cluster-purchase snapshot is temporarily unavailable. No absence of activity can be inferred. <a href="/insiders" style={{color:C.green}}>Open the insider tracker</a>.</p> : clusters.length ? (
          <p style={{ fontSize: 16, color: C.text, lineHeight: 1.55, margin: '0 0 6px', fontWeight: 400 }}>
            <strong>{plural(qualifying, 'US-listed company has', 'US-listed companies have')}</strong> had
            {' '}{minInsiders} or more insiders buy stock on the open market in the last {windowDays} days,
            across {plural(clusters.reduce((n, c) => n + (c.trades || 0), 0), 'Form 4 transaction', 'Form 4 transactions')}
            {latest ? <> through {dayLong(latest)}</> : null}.
          </p>
        ) : (
          <p style={{ fontSize: 16, color: C.text, lineHeight: 1.55, margin: '0 0 6px' }}>
            No US-listed company currently has {minInsiders} or more insiders buying stock on the open
            market inside a {windowDays}-day window. That is the answer, not a gap: clusters are
            genuinely uncommon, and this page is rebuilt from SEC Form 4 filings every few minutes.
          </p>
        )}
        <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, margin: '0 0 26px', fontWeight: 300 }}>
          A &ldquo;cluster&rdquo; counts <strong>distinct people</strong>, identified by their SEC
          filer CIK rather than by the spelling of their name, and counts only open-market purchases
          &mdash; transaction code P. Grants, option exercises, gifts, tax withholdings and
          derivative positions are excluded, because none of them is a decision to buy at the market
          price. Every row links to the filings it is built from.
        </p>

        {capped ? (
          <p style={{ fontSize: 12, color: C.muted, margin: '-14px 0 22px', fontWeight: 300 }}>
            Showing the {clusters.length} with the most distinct buyers, of {qualifying} that qualify.
          </p>
        ) : null}

        {clusters.length ? (
          <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <caption style={{
                  captionSide: 'top', textAlign: 'left', padding: '16px 14px 10px',
                  fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700,
                  color: C.muted, letterSpacing: '0.6px',
                }}>
                  OPEN-MARKET PURCHASES BY {minInsiders}+ DISTINCT INSIDERS · LAST {windowDays} DAYS
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={th}>Ticker</th>
                    <th scope="col" style={th}>Company</th>
                    <th scope="col" style={{ ...th, textAlign: 'right' }}>Insiders</th>
                    {/* ⚠️ THIS COLUMN WAS HEADED "Filings" AND IT IS NOT FILINGS. A row of
                        insider_trades is one TRANSACTION LINE, and a single Form 4 commonly
                        carries several — the same distinction measured over the CEO/CFO window is
                        776 lines inside 485 Form 4s. The prose above this table always said "Form
                        4 transactions"; the column header contradicted it. */}
                    <th scope="col" style={{ ...th, textAlign: 'right' }}>Purchases</th>
                    <th scope="col" style={{ ...th, textAlign: 'right' }}>Value</th>
                    <th scope="col" style={th}>First buy</th>
                    <th scope="col" style={th}>Latest buy</th>
                  </tr>
                </thead>
                <tbody>
                  {clusters.map((c) => {
                    const incomplete = (c.valueWithheld || 0) + (c.unpricedFilings || 0);
                    const money = fmtUsd(c.reconciledValue);
                    return (
                      <tr key={c.ticker}>
                        <td style={{ ...td, whiteSpace: 'nowrap' }}>
                          <a href={`/ticker/${encodeURIComponent(c.ticker)}`}
                            style={{
                              color: C.green, textDecoration: 'none', fontWeight: 700,
                              fontFamily: "'DM Sans',sans-serif", fontSize: 13,
                            }}>
                            {c.ticker}
                          </a>
                        </td>
                        <td style={{ ...td, maxWidth: 260 }}>{c.company || '—'}</td>
                        <td style={{ ...tdNum, fontWeight: 700, color: C.ink }}>{c.buyers}</td>
                        <td style={{ ...tdNum, color: C.muted }}>{c.trades}</td>
                        <td style={tdNum}>
                          {money && c.reconciledValue > 0 ? money : <span style={{ color: C.dim }}>—</span>}
                          {/* ⚠️ THE ROW SAYS WHAT ITS OWN TOTAL LEAVES OUT. A dash with no
                              explanation reads as missing data; this says which kind it is. */}
                          {incomplete ? (
                            <div style={{ fontSize: 10, color: C.muted, fontWeight: 300, marginTop: 2 }}>
                              {c.unpricedFilings ? `${c.unpricedFilings} unpriced` : null}
                              {c.unpricedFilings && c.valueWithheld ? ' · ' : null}
                              {c.valueWithheld ? `${c.valueWithheld} unreconciled` : null}
                            </div>
                          ) : null}
                        </td>
                        <td style={{ ...td, fontSize: 12, color: C.muted, whiteSpace: 'nowrap' }}>
                          <time dateTime={c.firstBuy}>{c.firstBuy || '—'}</time>
                        </td>
                        <td style={{ ...td, fontSize: 12, color: C.muted, whiteSpace: 'nowrap' }}>
                          <time dateTime={c.lastBuy}>{c.lastBuy || '—'}</time>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div style={card}>
          <h2 style={H2}>HOW THIS IS COMPUTED</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: C.text, lineHeight: 1.65 }}>
            <li>
              <strong>Source:</strong> SEC Form 4 filings. Each row links to the company&rsquo;s
              research page, where the individual filings carry their own links to the filing on
              SEC.gov.
            </li>
            <li>
              <strong>Open-market purchases only</strong> &mdash; transaction code P, non-derivative.
              A written call option is priced at a premium, not at the share price, so it is not a
              purchase of stock and is excluded.
            </li>
            <li>
              <strong>Distinct people, by CIK.</strong> Amended and superseded filings are excluded,
              so a corrected Form 4 does not count its filer twice.
            </li>
            <li>
              <strong>{windowDays}-day window, by transaction date</strong> &mdash; the date the
              trade happened, not the date it was filed. The two are different facts and a Form 4 is
              filed up to two business days after the trade.
            </li>
            <li>
              <strong>Purchases are transaction lines, not filings.</strong> A Form 4 reports each
              purchase separately, so one filing often carries several lines &mdash; a single
              day&rsquo;s buying split across price tranches. This column counts the purchases.
            </li>
            <li>
              <strong>The Value column is the dollars we can check.</strong> It sums only
              purchases whose stated price per share agrees with our own licensed closing price for
              that security. Where a filing&rsquo;s price cannot be reconciled with it, or where we
              hold no price history for the security at all, the purchase is still counted in
              Insiders and Purchases but contributes no dollars, and the row says so.
              {totalWithheld || totalUnpriced ? (
                <> Right now that is {totalUnpriced ? plural(totalUnpriced, 'unpriced filing', 'unpriced filings') : null}
                  {totalUnpriced && totalWithheld ? ' and ' : null}
                  {totalWithheld ? plural(totalWithheld, 'unreconciled filing', 'unreconciled filings') : null}.
                </>
              ) : null}
            </li>
            {/* ⚠️ THE ONE KNOWN OVERSTATEMENT IN THE DOLLAR COLUMN, STATED RATHER THAN LEFT TO BE
                FOUND. A foreign issuer's officers often file the LOCAL listing — Taiwan
                Semiconductor's file "Common Shares (2330.TW)" in Taiwan dollars beside their
                dollar-denominated ADS purchases — and Form 4 data carries no currency field at
                all, so there is nothing to convert from. Those filings sit well inside the
                reconciliation band, so they are included at the amount stated. We will not guess a
                rate, and we will not pretend the figure is cleaner than it is. */}
            <li>
              <strong>Currency is not recorded on a Form 4</strong>, and some officers of
              foreign-domiciled issuers file their home-market listing rather than the US-listed
              line. Where that happens the amount is counted as stated, so a dollar figure for such
              an issuer can be overstated. The insider and filing counts are unaffected, which is
              the other reason this page ranks by people rather than by money.
            </li>
          </ul>
        </div>

        {/* ⚠️ WHAT A CLUSTER IS NOT. Stated as plainly as what it is, because the whole commercial
            temptation of this page is to imply a prediction. */}
        <div style={{ ...card, background: C.surface }}>
          <h2 style={H2}>WHAT THIS DOES AND DOES NOT ESTABLISH</h2>
          <p style={{ fontSize: 13, color: C.text, lineHeight: 1.65, margin: '0 0 10px' }}>
            A cluster establishes that several people with a legal duty to disclose chose to buy
            their own company&rsquo;s stock at the market price, within a short period, and said so
            on the record. That is a fact about disclosure, and it is checkable above.
          </p>
          <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.65, margin: 0, fontWeight: 300 }}>
            It does <strong>not</strong> establish that the stock will rise, that the buyers know
            something, or that their purchases were coordinated. Insiders buy for reasons the filing
            never states, including ownership requirements and personal portfolio decisions, and a
            uniform price across several buyers on one day often indicates a financing rather than
            independent decisions. CatalystPit publishes no score, rating or signal for any of this.
            Nothing here is investment advice &mdash; see our{' '}
            <a href="/disclaimer" style={{ color: C.green }}>disclaimer</a>.
          </p>
        </div>

        <div style={card}>
          <h2 style={H2}>RELATED RESEARCH</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.8 }}>
            {/* ⚠️ THE TWO SIBLINGS FIRST, AND NEITHER WAS HERE. This page shipped before both of
                them and never gained a link to either, while both link to it — /filings/material-8k
                held one inbound link on the entire site as a result. */}
            <li>
              <a href="/insiders/ceo-cfo-buying" style={{ color: C.green }}>CEO and CFO purchases</a>
              &mdash; open-market buys by the sitting chief executive or chief financial officer.
            </li>
            <li>
              <a href="/filings/material-8k" style={{ color: C.green }}>Material 8-K filings</a>
              &mdash; what companies disclosed to the SEC, by category, with the event date and the
              filing date shown separately.
            </li>
            <li>
              <a href="/insiders" style={{ color: C.green }}>Insider trading tracker</a> &mdash;
              every open-market buy and sell from Form 4, filing by filing.
            </li>
            <li>
              <a href="/consensus" style={{ color: C.green }}>Pit Consensus</a> &mdash; where
              insider, congressional, institutional and SEC-filing evidence agrees, and where it
              conflicts.
            </li>
            <li>
              <a href="/institutions" style={{ color: C.green }}>13F institutional holdings</a>
              &mdash; what the largest managers reported holding at each quarter end.
            </li>
            <li>
              <a href="/politicians" style={{ color: C.green }}>Congress stock trades</a> &mdash;
              STOCK Act disclosures by member.
            </li>
            <li>
              <a href="/screener" style={{ color: C.green }}>Stock screener</a> &mdash; filter
              US-listed securities on RSI, relative volume and SEC-derived fundamentals.
            </li>
          </ul>
        </div>

        <Footer />
      </div>
    </div>
  );
}

