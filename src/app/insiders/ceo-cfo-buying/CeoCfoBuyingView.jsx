'use client';
import { C, BrandStyles, Logo, Footer } from '../../../lib/cp-shared';

// ── ⚠️ WHAT THIS PAGE MAY AND MAY NOT SAY ──────────────────────────────────
//
// It reports a FACT: the person whose filed Form 4 title names them the chief executive or chief
// financial officer of this issuer bought its stock at the market price, on these dates, and
// disclosed it on these dates. It links to the filing. It does not say that is bullish, that the
// officer knows something, or that anyone should buy.
//
// ⚠️ THE ROLE IS READ OUT OF FREE TEXT, AND THE PAGE SAYS SO. Form 4's officer checkbox is NULL on
// 95% of the purchases here, so the office comes from the title the filer typed. The rule, its four
// measured failure modes and its limits are in lib/insider-officer-role.mjs; the page states the
// two exclusions it applies and publishes how many filings each one removed, so a reader can see
// that the totals are not quietly smaller than they claim.
//
// ⚠️ AND THE ORDER IS RECENCY, NOT MONEY. Deliberate, for the reason the cluster page documents at
// length: a dollar ordering inherits every price defect in the source, and the newest purchase is
// both the thing a searcher is asking for and the one figure no price defect can distort.

const fmtUsd = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return null;
  const v = Number(n);
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (Math.abs(v) >= 1e3) return `$${Math.round(v / 1e3)}K`;
  return `$${Math.round(v).toLocaleString('en-US')}`;
};
// ⚠️ FRACTIONAL SHARE COUNTS ARE REAL HERE and rounding them to zero would print "0 shares" for a
// purchase that happened. Four of the hundred issuers on the current page report a fraction —
// Figure Technology's chief financial officer bought 3.8095 shares for $100.
const fmtShares = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return null;
  const v = Number(n);
  if (v > 0 && v < 1000 && !Number.isInteger(v)) return v.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return Math.round(v).toLocaleString('en-US');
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
const tdDate = { ...td, fontSize: 12, color: C.muted, whiteSpace: 'nowrap' };

export default function CeoCfoBuyingView({ data }) {
  const available = Array.isArray(data?.companies);
  const companies = available ? data.companies : [];
  const windowDays = data?.windowDays ?? 30;
  const qualifying = data?.qualifying ?? 0;
  const excl = data?.roleExclusions ?? { formerOfficerFilings: 0, unitScopedFilings: 0 };
  // ⚠️ EVERY STATISTIC THIS PAGE STATES ABOUT ITSELF COMES FROM THE QUERY. The first draft typed
  // "1,289 of 1,357", "all 68" and "776 lines inside 485 Form 4s" into the prose. All three were
  // true when measured and all three go false with the next ingest — on the one page whose
  // argument is that it is fresher than the pages above it.
  const win = data?.window ?? { purchases: 0, form4s: 0 };
  const flag = data?.officerFlag ?? { ticked: 0, blank: 0, contradicting: 0 };
  const flagTotal = flag.ticked + flag.blank + flag.contradicting;
  const capped = qualifying > companies.length;

  // The newest TRANSACTION date anywhere in the set — the honest "as of" for the page. It is a date
  // from a filing, not a timestamp of when this HTML was generated.
  const latestBought = companies.reduce((a, c) => (c.lastBuy && c.lastBuy > a ? c.lastBuy : a), '');
  const latestFiled = companies.reduce((a, c) => (c.lastFiled && c.lastFiled > a ? c.lastFiled : a), '');
  const purchases = companies.reduce((n, c) => n + (c.purchases || 0), 0);
  const form4s = companies.reduce((n, c) => n + (c.form4s || 0), 0);
  const officers = companies.reduce((n, c) => n + (c.officers || 0), 0);
  const ceoOnly = companies.filter((c) => c.roles === 'CEO').length;
  const cfoOnly = companies.filter((c) => c.roles === 'CFO').length;
  const bothRoles = companies.filter((c) => c.roles === 'CEO & CFO').length;
  const totalWithheld = companies.reduce((n, c) => n + (c.valueWithheld || 0), 0);
  const totalUnpriced = companies.reduce((n, c) => n + (c.unpricedFilings || 0), 0);
  const noTotal = companies.filter((c) => c.value == null).length;
  // The widest lines-to-filings gap on the page, found rather than named: it is whichever officer
  // is running a daily purchase programme this month, and that changes.
  const busiest = companies.reduce((a, c) => ((c.purchases || 0) > (a?.purchases || 0) ? c : a), null);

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

      <div style={{ maxWidth: 1060, margin: '0 auto', padding: '36px 20px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>
          <a href="/insiders" style={{ color: C.green, textDecoration: 'none' }}>Insider trading</a>
          <span style={{ color: C.hint }}> / </span>
          <span>CEO and CFO purchases</span>
        </nav>

        <h1 style={{
          fontFamily: "'DM Sans',sans-serif", fontSize: 32, fontWeight: 700, color: C.ink,
          margin: '0 0 10px', letterSpacing: '-0.5px', lineHeight: 1.15,
        }}>
          CEO and CFO stock purchases
        </h1>

        {/* ── THE ANSWER, FIRST, IN ONE SENTENCE ──────────────────────────────
            Someone arriving from "CEO buying stock" or "CFO insider purchase" gets the count, the
            criteria and the date before a chart, a filter bar or a definition they did not ask
            for. Every number in it is computed from the rows below, not written in by hand. */}
        {!available ? <p role="status" style={{fontSize:16,color:C.muted}}>The officer-purchase snapshot is temporarily unavailable. No absence of activity can be inferred. <a href="/insiders" style={{color:C.green}}>Open the insider tracker</a>.</p> : companies.length ? (
          <>
            <p style={{ fontSize: 16, color: C.text, lineHeight: 1.55, margin: '0 0 8px', fontWeight: 400 }}>
              <strong>{plural(qualifying, 'US-listed company has', 'US-listed companies have')}</strong> had
              a sitting chief executive or chief financial officer buy its stock on the open market in
              the last {windowDays} days
              {latestBought ? <>, the most recent on {dayLong(latestBought)}</> : null}.
            </p>
            <p style={{ fontSize: 14, color: C.text, lineHeight: 1.6, margin: '0 0 8px', fontWeight: 300 }}>
              Across the {companies.length} shown here that is {plural(purchases, 'purchase', 'purchases')}
              {' '}by {plural(officers, 'officer', 'officers')}, reported on{' '}
              {plural(form4s, 'Form 4', 'Form 4s')}
              {latestFiled ? <> and disclosed to the SEC through {dayLong(latestFiled)}</> : null}.
              {' '}{bothRoles
                ? <>The chief executive alone bought at {ceoOnly}, the chief financial officer alone
                    at {cfoOnly}, and both bought at {bothRoles}.</>
                : <>The chief executive bought at {ceoOnly} and the chief financial officer at {cfoOnly}.</>}
            </p>
          </>
        ) : (
          <p style={{ fontSize: 16, color: C.text, lineHeight: 1.55, margin: '0 0 8px' }}>
            No US-listed company currently shows an open-market stock purchase by a sitting chief
            executive or chief financial officer inside a {windowDays}-day window. That is the
            answer rather than a gap &mdash; this page is rebuilt from SEC Form 4 filings every few
            minutes, and officer purchases are not an everyday event.
          </p>
        )}
        <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, margin: '0 0 24px', fontWeight: 300 }}>
          Open-market purchases only &mdash; transaction code P. Grants, option exercises, gifts and
          tax withholdings are excluded, because none of them is a decision to buy at the market
          price. The office comes from the title on the filing itself, and the rule counts the person
          holding it now: a former chief financial officer who still files is not the chief financial
          officer, and a division&rsquo;s chief executive is not the company&rsquo;s.
        </p>

        {capped ? (
          <p style={{ fontSize: 12, color: C.muted, margin: '-14px 0 22px', fontWeight: 300 }}>
            Showing the {companies.length} with the most recent purchase, of {qualifying} that qualify.
          </p>
        ) : null}

        {companies.length ? (
          <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <caption style={{
                  captionSide: 'top', textAlign: 'left', padding: '16px 14px 10px',
                  fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700,
                  color: C.muted, letterSpacing: '0.6px',
                }}>
                  OPEN-MARKET PURCHASES BY SITTING CEOs AND CFOs · LAST {windowDays} DAYS · NEWEST FIRST
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={th}>Ticker</th>
                    <th scope="col" style={th}>Company and officer</th>
                    <th scope="col" style={th}>Office</th>
                    <th scope="col" style={{ ...th, textAlign: 'right' }}>Purchases</th>
                    <th scope="col" style={{ ...th, textAlign: 'right' }}>Shares</th>
                    <th scope="col" style={{ ...th, textAlign: 'right' }}>Value</th>
                    {/* ⚠️ TWO COLUMNS, NOT ONE. The date the officer bought and the date the SEC was
                        told are different facts, and collapsing them is the commonest misstatement
                        on pages of this kind. Atlassian's chief executive bought on 3 December and
                        it reached EDGAR on the 4th. */}
                    <th scope="col" style={th}>Bought</th>
                    <th scope="col" style={th}>Filed</th>
                    <th scope="col" style={th}>Form 4</th>
                  </tr>
                </thead>
                <tbody>
                  {companies.map((c) => {
                    const incomplete = (c.valueWithheld || 0) + (c.unpricedFilings || 0);
                    const money = fmtUsd(c.value);
                    const shares = fmtShares(c.shares);
                    const names = Array.isArray(c.executives) ? c.executives : [];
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
                        <td style={{ ...td, maxWidth: 280 }}>
                          {c.company || '—'}
                          {/* The name exactly as the filer entered it on the Form 4 — surname
                              first, in EDGAR's own style. Not reformatted, because a reformatted
                              name no longer matches the filing it came from. */}
                          {names.length ? (
                            <div style={{ fontSize: 11, color: C.muted, fontWeight: 300, marginTop: 2 }}>
                              {names.slice(0, 2).join(' · ')}
                              {names.length > 2 ? ` · +${names.length - 2} more` : ''}
                            </div>
                          ) : null}
                        </td>
                        <td style={{ ...td, whiteSpace: 'nowrap', fontSize: 12, fontWeight: 700, color: C.ink }}>
                          {c.roles}
                        </td>
                        <td style={{ ...tdNum, color: C.muted }}>
                          {c.purchases}
                          <div style={{ fontSize: 10, color: C.dim, fontWeight: 300, marginTop: 2 }}>
                            in {plural(c.form4s, 'filing', 'filings')}
                          </div>
                        </td>
                        <td style={tdNum}>
                          {shares != null ? shares : <span style={{ color: C.dim }}>—</span>}
                        </td>
                        <td style={tdNum}>
                          {/* ⚠️ NULL IS A DASH, NEVER $0. An issuer whose every purchase fails the
                              price rule has no statable total — five of them when this was written
                              — and "$0" would say they bought nothing, which is the opposite of
                              what the filings say. The count is stated below, computed. */}
                          {money != null ? money : <span style={{ color: C.dim }}>—</span>}
                          {incomplete ? (
                            <div style={{ fontSize: 10, color: C.muted, fontWeight: 300, marginTop: 2 }}>
                              {c.unpricedFilings ? `${c.unpricedFilings} unpriced` : null}
                              {c.unpricedFilings && c.valueWithheld ? ' · ' : null}
                              {c.valueWithheld ? `${c.valueWithheld} unreconciled` : null}
                            </div>
                          ) : null}
                        </td>
                        <td style={tdDate}>
                          <time dateTime={c.lastBuy}>{c.lastBuy || '—'}</time>
                          {c.firstBuy && c.firstBuy !== c.lastBuy ? (
                            <div style={{ fontSize: 10, color: C.dim, fontWeight: 300, marginTop: 2 }}>
                              from <time dateTime={c.firstBuy}>{c.firstBuy}</time>
                            </div>
                          ) : null}
                        </td>
                        <td style={tdDate}>
                          <time dateTime={c.lastFiled}>{c.lastFiled || '—'}</time>
                        </td>
                        <td style={{ ...td, whiteSpace: 'nowrap', fontSize: 12 }}>
                          {c.filingUrl ? (
                            <a href={c.filingUrl} rel="nofollow noopener" target="_blank"
                              style={{ color: C.green }}>
                              SEC ↗
                            </a>
                          ) : <span style={{ color: C.dim }}>—</span>}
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
              <strong>Source:</strong> SEC Form 4 filings. The Form 4 column links to the most recent
              of the issuer&rsquo;s officer purchases on SEC.gov; the ticker links to our research
              page for that company, where each filing carries its own link.
            </li>
            <li>
              <strong>Open-market purchases only</strong> &mdash; transaction code P, non-derivative.
              A written call option is priced at a premium rather than at the share price, so it is
              not a purchase of stock. Amended and superseded filings are excluded, so a corrected
              Form 4 does not count its filer twice. Transactions dated after today are excluded
              too: filers do occasionally enter a date in the future, and a purchase that has not
              happened cannot be reported as one.
            </li>
            {/* ⚠️ THE ROLE RULE, IN PUBLIC. Not because a reader asked, but because the office is
                the one claim on this page that is derived rather than filed, and a derived claim
                that does not show its working cannot be checked. */}
            <li>
              <strong>The office is read from the title on the filing.</strong> Form 4 also has an
              officer checkbox, and it cannot answer this question: in this window it is blank on{' '}
              {flagTotal ? <>{flag.blank.toLocaleString('en-US')} of {flagTotal.toLocaleString('en-US')}</>
                : 'an unmeasured number'} of these purchases. The title text is the basis of the officer rule.
              {/* ⚠️ THE CORROBORATION SENTENCE BRANCHES, because for the last three months there
                  has been none to report — the checkbox is blank on every recent row — and writing
                  "it agrees on 0 purchases and contradicts none" would dress an absence of
                  evidence up as a clean bill of health. */}
              {!flagTotal ? <> Checkbox corroboration counts are not available for this window.</> : flag.blank === flagTotal ? (
                <> Across this window it is blank on every one of them, so it corroborates the
                  title rule neither way: the office here rests on the filed title alone.</>
              ) : (
                <> Where it <em>is</em> set it is independent evidence about the same thing, so the
                  agreement is published rather than assumed &mdash; it marks the filer an officer
                  on {plural(flag.ticked, 'purchase', 'purchases')} and contradicts the title rule
                  on {flag.contradicting
                    ? <strong>{plural(flag.contradicting, 'purchase', 'purchases')}</strong>
                    : 'none'}.</>
              )}
            </li>
            <li>
              <strong>Sitting officers only.</strong> A title carrying &ldquo;former&rdquo;,
              &ldquo;outgoing&rdquo; or &ldquo;retiring&rdquo; is not counted: an officer who has
              left the role still files Form 4s while they hold stock, and that purchase is not an
              officer&rsquo;s purchase. &ldquo;Interim&rdquo; and &ldquo;acting&rdquo; <em>are</em>
              {' '}counted &mdash; those people hold the office now.
            </li>
            <li>
              <strong>The company&rsquo;s officer, not a division&rsquo;s.</strong> Titles such as
              &ldquo;KFC Division CEO&rdquo; or &ldquo;CEO of Reinsurance&rdquo; name the head of a
              business unit, and counting them here would misstate who bought.
            </li>
            <li>
              <strong>What those two rules removed from this window:</strong>{' '}
              {!available ? <>Snapshot unavailable; exclusions cannot be counted.</> : excl.formerOfficerFilings || excl.unitScopedFilings ? (
                <>
                  {plural(excl.formerOfficerFilings, 'purchase', 'purchases')} by a former officer and
                  {' '}{plural(excl.unitScopedFilings, 'purchase', 'purchases')} by a division&rsquo;s
                  officer. Both are excluded from every count and total above.
                </>
              ) : (
                <>nothing. No purchase in the current {windowDays}-day window carries a former-officer
                  or division-scoped title. The figure is published either way, so that a window in
                  which the rules <em>do</em> remove something says so.</>
              )}
            </li>
            <li>
              <strong>Purchases are transaction lines, not filings.</strong> A Form 4 reports each
              purchase separately, so one filing often carries several &mdash; a day&rsquo;s buying
              split across price tranches. {available ? <>Over this {windowDays}-day window the officer purchases
              are {plural(win.purchases, 'line', 'lines')} inside{' '}
              {plural(win.form4s, 'Form 4', 'Form 4s')}
              {busiest && busiest.form4s && busiest.purchases > busiest.form4s ? (
                <>, and for the heaviest buyer on this page, {busiest.ticker}, the difference is{' '}
                  {plural(busiest.purchases, 'purchase', 'purchases')} inside{' '}
                  {plural(busiest.form4s, 'filing', 'filings')}</>
              ) : null}. Both numbers are shown rather than one labelled ambiguously.</> : <>Counts are unavailable for this window.</>}
            </li>
            <li>
              <strong>Shares and Value are summed over the purchases we can check</strong> &mdash;
              those whose stated price per share agrees with our own licensed closing price for that
              security to within a factor of ten. Where it does not, or where we hold no price
              history for the security at all, the purchase is still counted in Purchases but
              contributes to neither column, and the row says which kind it is.
              {totalWithheld || totalUnpriced ? (
                <> Right now that is {totalUnpriced ? plural(totalUnpriced, 'unpriced purchase', 'unpriced purchases') : null}
                  {totalUnpriced && totalWithheld ? ' and ' : null}
                  {totalWithheld ? plural(totalWithheld, 'unreconciled purchase', 'unreconciled purchases') : null}
                  {noTotal ? <>, and {plural(noTotal, 'issuer', 'issuers')} for which no total can be
                    stated at all</> : null}.
                </>
              ) : null}
            </li>
            {/* ⚠️ WHY THE SHARE COUNT IS GOVERNED BY A PRICE RULE, which looks wrong until you
                know the ADS case. Stated here because the alternative is a reader concluding we
                threw away a perfectly good number. */}
            <li>
              <strong>A share count can be wrong about the wrong security.</strong> That is why the
              price rule governs the Shares column too: an officer of a foreign issuer sometimes
              files the home-market line, whose shares are not the same unit as the US-listed
              security this row names. The price disagreement is the only signal available that the
              two are different instruments, so it decides both columns.
            </li>
            <li>
              <strong>Bought and Filed are different dates.</strong> Bought is the transaction date
              from the filing; Filed is when it reached the SEC, up to two business days later and
              sometimes much more. The {windowDays}-day window is measured on the transaction date.
            </li>
            <li>
              <strong>Currency is not recorded on a Form 4</strong>, and some officers of
              foreign-domiciled issuers file their home-market listing rather than the US line. Where
              that happens the amount is counted as stated, so a dollar figure for such an issuer can
              be overstated. The purchase, officer and date columns are unaffected, which is one
              reason this page is ordered by date rather than by money.
            </li>
          </ul>
        </div>

        {/* ⚠️ WHAT AN OFFICER PURCHASE IS NOT. Stated as plainly as what it is, because the whole
            commercial temptation of a page like this is to imply a prediction. */}
        <div style={{ ...card, background: C.surface }}>
          <h2 style={H2}>WHAT THIS DOES AND DOES NOT ESTABLISH</h2>
          <p style={{ fontSize: 13, color: C.text, lineHeight: 1.65, margin: '0 0 10px' }}>
            Each row establishes that a person with a legal duty to disclose, holding the office
            named, bought their own company&rsquo;s stock at the market price on the dates shown and
            said so on the record. That is a fact about disclosure, and every part of it is checkable
            in the linked filing.
          </p>
          <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.65, margin: 0, fontWeight: 300 }}>
            It does <strong>not</strong> establish that the stock will rise, that the officer knows
            something the market does not, or that the purchase reflects a view on value at all.
            Officers buy for reasons a Form 4 never states, including share-ownership requirements
            written into their employment terms, pre-arranged purchase plans adopted months earlier,
            and ordinary personal portfolio decisions. A large figure in the Value column can be one
            officer executing a standing plan on a schedule rather than a judgement made this week.
            CatalystPit publishes no score, rating or signal for any of this, and nothing here is
            investment advice &mdash; see our{' '}
            <a href="/disclaimer" style={{ color: C.green }}>disclaimer</a>.
          </p>
        </div>

        <div style={card}>
          <h2 style={H2}>RELATED RESEARCH</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.8 }}>
            <li>
              <a href="/insiders/cluster-buys" style={{ color: C.green }}>Insider cluster buys</a>
              &mdash; companies where three or more insiders bought inside thirty days.
            </li>
            {/* ⚠️ RECIPROCAL, AND IT WAS NOT. /filings/material-8k links here; this page did not
                link back, so the 8-K room had exactly ONE inbound server-rendered link on the
                whole site (from /scan). A link a crawler can only traverse in one direction does
                half the work. */}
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
      </div>

      <Footer />
    </div>
  );
}

