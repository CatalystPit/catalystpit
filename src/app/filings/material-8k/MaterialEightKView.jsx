'use client';
import { C, BrandStyles, Logo, Footer } from '../../../lib/cp-shared';

// ── ⚠️ WHAT THIS PAGE MAY AND MAY NOT SAY ──────────────────────────────────
//
// It reports what each company TOLD the SEC, when the event it reports took place, when the filing
// reached EDGAR, and which item codes it was filed under. Every one of those is a fact on the
// filing, and the filing is linked.
//
// ⚠️ IT MAY NOT SAY A FILING MOVED A STOCK, and the temptation here is stronger than on any other
// page in this product, because "why is my stock down" is the search behind half the demand. A
// disclosure and a price move on the same day are two facts about the same day. The page says so in
// as many words, says where a measured reaction actually lives, and publishes no price at all.
//
// ⚠️ AND IT MAY NOT ORDER BY MATERIALITY. 122 of 178 filings on a normal day are material and
// impactOf() scores every one of them 'high', so "most material first" is filing order with extra
// steps — a mistake three separate surfaces in this codebase have already made. The ordering is the
// item-code partition from lib/impact.js, and the page names the six categories it promotes.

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
const tdDate = { ...td, fontSize: 12, color: C.muted, whiteSpace: 'nowrap' };

export default function MaterialEightKView({ data }) {
  const filings = data?.filings ?? [];
  const categories = data?.categories ?? [];
  const asOf = data?.asOf ?? null;
  const qualifying = data?.qualifying ?? 0;
  const exceptional = data?.exceptional ?? 0;
  const sameDay = data?.sameDay ?? 0;
  const laterDays = data?.laterDays ?? 0;
  const maxGapDays = data?.maxGapDays ?? null;
  const contextDays = data?.contextDays ?? 7;
  const windowMaterial = data?.windowMaterial ?? 0;
  const windowIssuers = data?.windowIssuers ?? 0;
  const capped = qualifying > filings.length;
  const dayCategories = categories.filter((c) => c.day > 0);
  const withGap = filings.filter((f) => f.gapDays != null).length;

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, minHeight: '100vh', color: C.text }}>
      <BrandStyles />
      <div style={{
        background: C.navBg, height: 50, display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '0 24px', position: 'sticky', top: 0, zIndex: 100,
        borderBottom: '1px solid rgba(255,255,255,0.15)',
      }}>
        <a href="/" style={{ textDecoration: 'none' }}><Logo dark /></a>
        <a href="/scan" style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', textDecoration: 'none', fontWeight: 300 }}>
          ← Pit Scan
        </a>
      </div>

      <div style={{ maxWidth: 1060, margin: '0 auto', padding: '36px 20px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>
          <a href="/news" style={{ color: C.green, textDecoration: 'none' }}>Market research</a> · <a href="/catalysts" style={{color:C.green}}>Stock catalyst research</a>
          <span style={{ color: C.hint }}> / </span>
          <span>Material 8-K filings</span>
        </nav>

        <h1 style={{
          fontFamily: "'DM Sans',sans-serif", fontSize: 32, fontWeight: 700, color: C.ink,
          margin: '0 0 10px', letterSpacing: '-0.5px', lineHeight: 1.15,
        }}>
          Material SEC 8-K filings
        </h1>

        {/* ── THE ANSWER, FIRST ───────────────────────────────────────────────
            Someone searching "which companies filed an 8-K" or "material SEC filing today" gets
            the count, the day and the category mix before anything else. Every number is counted
            from the rows below. */}
        {filings.length ? (
          <>
            <p style={{ fontSize: 16, color: C.text, lineHeight: 1.55, margin: '0 0 8px', fontWeight: 400 }}>
              <strong>{plural(qualifying, 'US-listed company filed', 'US-listed companies filed')}</strong> a
              material 8-K on {asOf ? <time dateTime={asOf}>{dayLong(asOf)}</time> : 'the latest filing day'},
              the most recent filing day in our record
              {exceptional ? <>, and {plural(exceptional, 'of them reports', 'of them report')} an
                event in one of the six categories that is genuinely rare: bankruptcy, a delisting or
                listing-standard notice, a financial restatement, a change in control, an auditor
                change or a material impairment</> : null}.
            </p>
            {/* ⚠️ THE DISTINCTION THAT IS THE PAGE'S WHOLE EDGE, AND IT IS NOT A CAVEAT. The
                measurement is startling enough to be the second sentence: most material 8-Ks are
                NOT filed on the day of the event they report. */}
            {withGap ? (
              <p style={{ fontSize: 14, color: C.text, lineHeight: 1.6, margin: '0 0 8px', fontWeight: 300 }}>
                <strong>{sameDay} of those {withGap} were filed on the day the event took place.</strong>{' '}
                {plural(laterDays, 'was filed later', 'were filed later')}
                {maxGapDays != null && maxGapDays > 0 ? <>, the longest {plural(maxGapDays, 'day', 'days')}
                  {' '}after the event it reports</> : null}. Both dates are in the table, in separate
                columns, because an 8-K filed four days after a board decision is evidence about the
                board decision, not about the day it was filed.
              </p>
            ) : null}
            {windowMaterial ? (
              <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, margin: '0 0 24px', fontWeight: 300 }}>
                Over the last {contextDays} days there have been {plural(windowMaterial, 'material 8-K filing', 'material 8-K filings')}
                {' '}from {plural(windowIssuers, 'company', 'companies')}. The category counts below show both
                the day and the week, so a single busy day cannot read as a trend.
              </p>
            ) : null}
          </>
        ) : (
          <p style={{ fontSize: 16, color: C.text, lineHeight: 1.55, margin: '0 0 24px' }}>
            No material 8-K filings are available right now. That is a gap in what we can show rather
            than a statement about the market &mdash; this page is rebuilt from SEC EDGAR&rsquo;s own
            current-filings stream, and if it is empty here it is because our read of it failed, not
            because nobody filed.
          </p>
        )}

        {capped ? (
          <p style={{ fontSize: 12, color: C.muted, margin: '-14px 0 22px', fontWeight: 300 }}>
            Showing {filings.length} of the {qualifying} filed that day.
          </p>
        ) : null}

        {/* ── WHICH DISCLOSURE CATEGORIES ARE REPRESENTED ─────────────────── */}
        {dayCategories.length ? (
          <div style={card}>
            <h2 style={H2}>WHICH DISCLOSURE CATEGORIES ARE REPRESENTED</h2>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <caption style={{
                  captionSide: 'top', textAlign: 'left', padding: '0 0 10px',
                  fontFamily: "'DM Sans',sans-serif", fontSize: 10, fontWeight: 700,
                  color: C.muted, letterSpacing: '0.6px',
                }}>
                  BY SEC ITEM CATEGORY · THE FILING DAY AND THE TRAILING {contextDays} DAYS
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={th}>Category</th>
                    <th scope="col" style={{ ...th, textAlign: 'right' }}>
                      {asOf ? <time dateTime={asOf}>{asOf}</time> : 'Latest day'}
                    </th>
                    <th scope="col" style={{ ...th, textAlign: 'right' }}>Last {contextDays} days</th>
                  </tr>
                </thead>
                <tbody>
                  {dayCategories.map((c) => (
                    <tr key={c.label}>
                      <td style={td}>{c.label}</td>
                      <td style={{ ...tdNum, fontWeight: 700, color: C.ink }}>{c.day}</td>
                      <td style={{ ...tdNum, color: C.muted }}>{c.window}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {filings.length ? (
          <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <caption style={{
                  captionSide: 'top', textAlign: 'left', padding: '16px 14px 10px',
                  fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700,
                  color: C.muted, letterSpacing: '0.6px',
                }}>
                  MATERIAL 8-K DISCLOSURES · {asOf ? <time dateTime={asOf}>{asOf}</time> : 'LATEST FILING DAY'} ·
                  {' '}RARE CATEGORIES FIRST, THEN BY FILING TIME
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={th}>Ticker</th>
                    <th scope="col" style={th}>Company</th>
                    <th scope="col" style={th}>What was disclosed</th>
                    {/* ⚠️ TWO COLUMNS, NOT ONE, AND THE EVENT DATE COMES FIRST. */}
                    <th scope="col" style={th}>Event date</th>
                    <th scope="col" style={th}>Filed</th>
                    <th scope="col" style={th}>Items</th>
                    <th scope="col" style={th}>Filing</th>
                  </tr>
                </thead>
                <tbody>
                  {filings.map((f) => (
                    <tr key={f.accession || `${f.ticker}-${f.filedDate}-${f.codes.join()}`}>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>
                        <a href={`/ticker/${encodeURIComponent(f.ticker)}`}
                          style={{
                            color: C.green, textDecoration: 'none', fontWeight: 700,
                            fontFamily: "'DM Sans',sans-serif", fontSize: 13,
                          }}>
                          {f.ticker}
                        </a>
                      </td>
                      <td style={{ ...td, maxWidth: 220, fontSize: 12 }}>{f.company || '—'}</td>
                      <td style={{ ...td, maxWidth: 240 }}>
                        {/* ⚠️ THE LEAD LABEL, NOT THE FIRST ITEM'S. A row sitting at the top of
                            the page must say why it is there; see leadLabel in lib/eightk.js. */}
                        <span style={{ fontWeight: f.exceptional ? 700 : 400, color: f.exceptional ? C.ink : C.text }}>
                          {f.leadLabel || f.primaryLabel}
                        </span>
                        {f.items.length > 1 ? (
                          <div style={{ fontSize: 10, color: C.muted, fontWeight: 300, marginTop: 2 }}>
                            also {f.items.filter((l) => l !== (f.leadLabel || f.primaryLabel)).join(' · ')}
                          </div>
                        ) : null}
                      </td>
                      <td style={tdDate}>
                        {f.eventDate ? <time dateTime={f.eventDate}>{f.eventDate}</time>
                          : <span style={{ color: C.dim }}>not stated</span>}
                      </td>
                      <td style={tdDate}>
                        {f.filedDate ? <time dateTime={f.filedDate}>{f.filedDate}</time> : '—'}
                        {f.gapDays != null && f.gapDays > 0 ? (
                          <div style={{ fontSize: 10, color: C.dim, fontWeight: 300, marginTop: 2 }}>
                            {f.gapDays}d after
                          </div>
                        ) : null}
                      </td>
                      <td style={{ ...td, fontSize: 11, color: C.muted, whiteSpace: 'nowrap',
                        fontFamily: "'DM Sans',sans-serif" }}>
                        {f.codes.join(', ')}
                      </td>
                      <td style={{ ...td, whiteSpace: 'nowrap', fontSize: 12 }}>
                        {f.url ? (
                          <a href={f.url} rel="nofollow noopener" target="_blank" style={{ color: C.green }}>
                            SEC ↗
                          </a>
                        ) : <span style={{ color: C.dim }}>—</span>}
                        {f.eventPath && <> · <a href={f.eventPath} style={{color:C.green}}>Filing research</a></>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div style={card}>
          <h2 style={H2}>HOW THIS IS COMPUTED</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: C.text, lineHeight: 1.65 }}>
            <li>
              <strong>Source:</strong> SEC EDGAR&rsquo;s own stream of current 8-K filings, with each
              filing&rsquo;s item codes resolved from the issuer&rsquo;s submissions record. The Filing
              column links to the document on SEC.gov. No paid data is involved and nothing here is
              scraped from another site.
            </li>
            <li>
              <strong>Item codes decide the category</strong>, from the SEC&rsquo;s own Form 8-K
              general instructions &mdash; item 1.03 is bankruptcy, 3.01 a delisting or
              listing-standard notice, 4.02 a financial restatement, 5.01 a change in control. A
              filing reports more than one item often, and every item is listed on its row.
            </li>
            {/* ⚠️ THE ORDERING, EXPLAINED, BECAUSE IT IS NOT THE OBVIOUS ONE. */}
            <li>
              <strong>&ldquo;Material&rdquo; is not an ordering, and this page does not use it as
              one.</strong> On a normal day {qualifying || 'most'} of the roughly 190 8-Ks filed are
              material, so sorting by materiality would just be filing order. Rare categories are
              promoted instead &mdash; bankruptcy, delisting, restatement, change in control, auditor
              change, impairment, cybersecurity incident, a completed merger, a debt-trigger event
              and removal from listing &mdash; and everything else follows in filing order. That
              promotion is a statement about how often a category appears, not about how much it
              matters to any particular company.
            </li>
            <li>
              <strong>The event date and the filing date are different facts</strong>, and this page
              keeps them in different columns. An 8-K is due within four business days of the event
              and the SEC records the event&rsquo;s own date separately.
              {withGap ? (
                <> On the day shown, {sameDay} of {withGap} filings were filed the same day as the
                  event; the rest were later. A few are much later &mdash; a catch-up filing reporting
                  something from months earlier is a real and legitimate filing, and the gap column
                  is how a reader sees it.</>
              ) : null}
              {' '}Where a filing states no event date, the column says so rather than substituting
              the filing date.
            </li>
            <li>
              <strong>Companies without a resolved ticker are excluded.</strong> EDGAR&rsquo;s stream
              carries filings from entities with no trading symbol, and a row on this page that
              linked nowhere would be worse than its absence.
            </li>
            <li>
              <strong>Two of these are not 8-K items at all.</strong> &ldquo;Exchange removal from
              listing&rdquo; and &ldquo;Withdrawal from listing&rdquo; come from Form 25, which rides
              the same ingest so that de-listings appear beside the 8-K that usually precedes them.
              They are labelled as what they are.
            </li>
          </ul>
        </div>

        {/* ⚠️ THE CAUSATION SECTION. On this page it is the most important block on the screen. */}
        <div style={{ ...card, background: C.surface }}>
          <h2 style={H2}>WHAT THIS DOES AND DOES NOT ESTABLISH</h2>
          <p style={{ fontSize: 13, color: C.text, lineHeight: 1.65, margin: '0 0 10px' }}>
            Each row establishes that a company told the SEC something, under a particular item code,
            about an event on a particular date, and that the filing reached EDGAR on another. All of
            that is on the filing, and the filing is one click away.
          </p>
          <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.65, margin: '0 0 10px', fontWeight: 300 }}>
            It does <strong>not</strong> establish that any of it moved a share price. A disclosure
            and a price move on the same day are two facts about the same day, and the order in which
            they appear on a screen is not evidence about which caused the other. Much of what is
            filed here was already known &mdash; an 8-K often confirms a press release from hours
            earlier &mdash; and a price can move for reasons nobody filed anything about. This page
            publishes no price at all, deliberately.
          </p>
          <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.65, margin: 0, fontWeight: 300 }}>
            Where we <em>do</em> measure what happened after a disclosure, it is on the
            company&rsquo;s own research page: a split-adjusted return measured against the S&amp;P
            500 over fixed horizons from the close before the event, suppressed entirely where our
            price series stops describing the same security. That is a measurement of what the tape
            did, still not a claim about why. Nothing here is investment advice &mdash; see our{' '}
            <a href="/disclaimer" style={{ color: C.green }}>disclaimer</a>.
          </p>
        </div>

        <div style={card}>
          <h2 style={H2}>RELATED RESEARCH</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.8 }}>
            <li>
              <a href="/scan" style={{ color: C.green }}>Pit Scan</a> &mdash; today&rsquo;s
              disclosures set against what price did, with the two kept apart.
            </li>
            <li>
              <a href="/consensus" style={{ color: C.green }}>Insider and institutional buying</a>
              &mdash; where independent evidence sources agree about a company, and where they
              conflict.
            </li>
            <li>
              <a href="/insiders/ceo-cfo-buying" style={{ color: C.green }}>CEO and CFO purchases</a>
              &mdash; open-market buying by sitting chief executives and chief financial officers.
            </li>
            <li>
              <a href="/insiders/cluster-buys" style={{ color: C.green }}>Insider cluster buys</a>
              &mdash; companies where three or more insiders bought inside thirty days.
            </li>
            <li>
              <a href="/news" style={{ color: C.green }}>Market news and filings wire</a> &mdash; the
              same filings beside the reporting on them.
            </li>
            <li>
              <a href="/screener" style={{ color: C.green }}>Stock screener</a> &mdash; filter
              US-listed securities on RSI, relative volume and SEC-derived fundamentals.
            </li>
          </ul>
        </div>
      </div>

      <Footer />
    </div>
  );
}
