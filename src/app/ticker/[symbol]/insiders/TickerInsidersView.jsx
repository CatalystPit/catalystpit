'use client';
import { C, BrandStyles, TopNav, Footer } from '../../../../lib/cp-shared';
import { insiderPageHeading } from '../../../../lib/ticker-insiders-meta.mjs';

// THE CRAWLABLE INSIDER RESEARCH PAGE for one security.
//
// ⚠️ A CLIENT COMPONENT THAT IS NEVER WAITED FOR. 'use client' here buys the shared nav, footer and
// brand styles — all of which are client modules — and costs nothing in crawlability: Next renders
// this to HTML on the server, so every number, heading and link below is in the initial response.
// There is no useState, no useEffect and no fetch in this file, which is the property that matters.
// The brief requires the page to be valuable with JavaScript disabled, and it is: nothing here needs
// hydration to be read.
//
// ⚠️ EVERY FIGURE COMES FROM props. This file computes no totals, derives no ratio and makes no
// judgement — the server model did that against the live tables under the Free cutoff. A number
// invented in the view is a number no suite can check.

const fmtInt = (v) => (Number.isFinite(Number(v)) ? Number(v).toLocaleString('en-US') : '—');

const usd = (v) => {
  const x = Number(v);
  if (!Number.isFinite(x) || x === 0) return '—';
  return x.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
};

/** Compact dollars for a table cell: $1.74M rather than $1,737,551.20. */
const money = (v) => {
  const x = Number(v);
  if (!Number.isFinite(x) || x === 0) return '—';
  const a = Math.abs(x);
  if (a >= 1e9) return `$${(x / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(x / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(x / 1e3).toFixed(1)}K`;
  return usd(x);
};

const ACTION = {
  BUY: { bg: C.greenLight, fg: C.green },
  SELL: { bg: C.redLight, fg: C.red },
};
const actionStyle = (a) => ACTION[String(a || '').toUpperCase()] || { bg: C.surface, fg: C.muted };

const TH = { padding: '8px 14px', fontFamily: "'DM Sans',sans-serif", fontSize: 9, color: C.dim, letterSpacing: '0.8px', fontWeight: 400, whiteSpace: 'nowrap' };
const TD = { padding: '10px 14px', fontSize: 13, color: C.text };
const NUM = { ...TD, textAlign: 'right', fontFamily: "'DM Sans',sans-serif", fontWeight: 500, whiteSpace: 'nowrap' };

function Card({ title, subtitle, children, id }) {
  return (
    <section id={id} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, marginBottom: 20, overflow: 'hidden' }}>
      <div style={{ padding: '14px 18px', borderBottom: `1px solid ${C.border}`, background: C.surface }}>
        <h2 style={{ margin: 0, fontFamily: "'DM Sans',sans-serif", fontSize: 14, fontWeight: 700, color: C.ink }}>{title}</h2>
        {subtitle ? <p style={{ margin: '4px 0 0', fontSize: 12, color: C.muted, fontWeight: 300 }}>{subtitle}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, note }) {
  return (
    <div style={{ padding: '12px 16px', minWidth: 120 }}>
      <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 9, letterSpacing: '0.8px', color: C.dim }}>{label.toUpperCase()}</div>
      <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 20, fontWeight: 700, color: C.ink, marginTop: 4 }}>{value}</div>
      {note ? <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{note}</div> : null}
    </div>
  );
}

/**
 * The roles a filer checked on the form itself. Officer / Director / 10% owner are boxes on the
 * Form 4, not an inference of ours, which is why they can be printed as fact.
 */
function roleTags(r) {
  const tags = [];
  if (r.isOfficer) tags.push('Officer');
  if (r.isDirector) tags.push('Director');
  if (r.isTenPctOwner) tags.push('10% owner');
  return tags;
}

export default function TickerInsidersView({ view }) {
  const t = view.totals;
  const heading = insiderPageHeading(view);
  const name = view.name || view.symbol;
  const tickerHref = `/ticker/${view.symbol}`;

  // ⚠️ THE LEAD PARAGRAPH IS THE ANSWER, IN ONE PLACE, IN PROSE.
  //
  // Priority 8 of the brief asks that an AI search platform be able to answer a stock-specific
  // question from the same visible research a person reads. That works when the answer is a sentence
  // of facts with its dates attached, not when it has to be assembled from eight table cells — so
  // the counts, the window and the source are stated once, here, above everything.
  //
  // It claims nothing the counts do not support: no accumulation, no pressure, no signal.
  const lead = [
    `${name} (${view.symbol}) has ${fmtInt(t.filings)} SEC Form 4 insider transactions on record`,
    t.documents > 0 && t.documents <= t.filings ? `, across ${fmtInt(t.documents)} ${t.documents === 1 ? 'filing' : 'filings'}` : '',
    ` from ${fmtInt(t.insiders)} reporting ${t.insiders === 1 ? 'insider' : 'insiders'}`,
    t.firstFiling && t.lastFiling ? `, filed between ${t.firstFiling} and ${t.lastFiling}` : '',
    '. ',
    t.buys > 0 || t.sells > 0
      ? `Of those, ${fmtInt(t.buys)} ${t.buys === 1 ? 'is an open-market purchase' : 'are open-market purchases'} and ${fmtInt(t.sells)} ${t.sells === 1 ? 'is an open-market sale' : 'are open-market sales'}; the remaining ${fmtInt(t.other)} are grants, option exercises, gifts or tax withholding, which are not trades. `
      : `All ${fmtInt(t.other)} are grants, option exercises, gifts or tax withholding rather than open-market trades. `,
    t.filings365d > 0
      ? `In the last 12 months there ${t.filings365d === 1 ? 'has been 1 transaction' : `have been ${fmtInt(t.filings365d)} transactions`}, including ${fmtInt(t.buys365d)} ${t.buys365d === 1 ? 'purchase' : 'purchases'} and ${fmtInt(t.sells365d)} ${t.sells365d === 1 ? 'sale' : 'sales'}.`
      : 'There have been no transactions in the last 12 months.',
  ].join('');

  // Other companies carrying the same classification whose own insider record clears the same
  // 15-filing / 3-insider gate. Empty is normal and renders nothing — BRK.B has no such company.
  const peers = view.peers || [];

  return (
    <>
      <BrandStyles />
      <TopNav active="ticker" />
      <main style={{ maxWidth: 1160, margin: '0 auto', padding: '24px 20px 56px' }}>

        {/* ⚠️ A CRAWLABLE TRAIL BACK TO THE CANONICAL PAGE, as ordinary links. This is the only
            route on the site one level below /ticker/[symbol], so without it the sub-page is a leaf
            a crawler can reach but not climb out of — and the canonical page is the one that should
            accumulate the authority. */}
        <nav aria-label="Breadcrumb" style={{ marginBottom: 14, fontSize: 12, color: C.muted }}>
          <a href="/" style={{ color: C.muted, textDecoration: 'none' }}>Home</a>
          <span style={{ margin: '0 6px', color: C.dim }}>/</span>
          <a href={tickerHref} style={{ color: C.green, textDecoration: 'none', fontWeight: 600 }}>{view.symbol}</a>
          <span style={{ margin: '0 6px', color: C.dim }}>/</span>
          <span style={{ color: C.ink }}>Insider trading</span>
        </nav>

        <h1 style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 28, fontWeight: 800, color: C.ink, margin: '0 0 6px', letterSpacing: '-0.5px' }}>
          {heading}
        </h1>
        <p style={{ margin: '0 0 18px', fontSize: 13, color: C.muted }}>
          SEC Form 4 filings{view.exchange ? ` · ${view.exchange}` : ''}
          {t.lastFiling ? ` · most recent ${t.lastFiling}` : ''}
        </p>

        {/* ⚠️ SAY WHAT THE CUTOFF IS HOLDING, RATHER THAN LOOKING LIKE WE HAVE NO DATA.
            On 2026-12-19 this page showed a signed-out reader nothing newer than 13 November while
            the homepage and a published Catalyst Pit article discussed Berkshire's December buying
            of DAL. Both were correct: six Form 4s were filed on the 18th and ingested at 01:55Z on
            the 19th, after Friday's close, so the free end-of-day boundary legitimately withheld
            them — and because the 19th was a Saturday the next release was Monday, roughly 68 hours
            of a page that read as stale.
            The boundary is unchanged and is not weakened here. Only a COUNT and the newest filing
            DATE are disclosed; no executive, size or dollar figure crosses it. A reader who can see
            that six filings exist and when they arrive is being told the truth, which is also the
            only honest reason to mention Pro on this page. */}
        {view.withheld && (
          <p style={{ fontSize: 12.5, lineHeight: 1.6, color: C.muted, margin: '0 0 14px', maxWidth: 860,
            background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, padding: '9px 13px' }}>
            {/* ⚠️ FILINGS, NOT TRANSACTION ROWS. This said "6 newer filings" for DAL when the six
                rows were one Form 4 (accession 0001193125-26-503585) reporting six transactions —
                the same conflation totals.documents exists to prevent. Both numbers are stated,
                and the transaction count only appears when it differs from the filing count. */}
            <strong style={{ color: C.ink }}>{fmtInt(view.withheld.filings)} newer{' '}
              {view.withheld.filings === 1 ? 'filing is' : 'filings are'} not shown here
              {view.withheld.transactions > view.withheld.filings
                ? ` (${fmtInt(view.withheld.transactions)} transactions)` : ''}.</strong>{' '}
            Catalyst Pit publishes Form 4s to everyone once the trading session they arrived in has
            closed{view.withheld.newestFiling ? `; the newest was filed ${view.withheld.newestFiling}` : ''}.
            They appear on this page after the next close.{' '}
            <a href="/account" style={{ color: C.green, fontWeight: 600, textDecoration: 'none' }}>
              Catalyst Pit Pro
            </a>{' '}
            reads them as they are filed.
          </p>
        )}

        <p style={{ fontSize: 15, lineHeight: 1.65, color: C.text, margin: '0 0 22px', maxWidth: 860 }}>{lead}</p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 1, background: C.border, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden', marginBottom: 22 }}>
          {/* ⚠️ TRANSACTIONS, NOT FILINGS, AND THE NOTE CARRIES THE OTHER NUMBER. One Form 4
              reports every transaction that day, so these are not the same count — HSY is 1,024
              rows from 178 documents. */}
          <div style={{ background: C.card, flex: '1 1 auto' }}><Stat label="Form 4 transactions" value={fmtInt(t.filings)} note={t.documents > 0 && t.documents <= t.filings ? `across ${fmtInt(t.documents)} filings` : 'all transaction types'} /></div>
          <div style={{ background: C.card, flex: '1 1 auto' }}><Stat label="Reporting insiders" value={fmtInt(t.insiders)} note="people and entities" /></div>
          <div style={{ background: C.card, flex: '1 1 auto' }}><Stat label="Open-market buys" value={fmtInt(t.buys)} note="lifetime" /></div>
          <div style={{ background: C.card, flex: '1 1 auto' }}><Stat label="Open-market sells" value={fmtInt(t.sells)} note="lifetime" /></div>
          <div style={{ background: C.card, flex: '1 1 auto' }}><Stat label="Last 90 days" value={fmtInt(t.filings90d)} note="transactions" /></div>
        </div>

        {/* ── THE BLOCK THAT EXISTS NOWHERE ON THE CANONICAL PAGE ───────────── */}
        <Card
          id="by-insider"
          title={`Who has filed Form 4s for ${view.symbol}`}
          subtitle={`Every reporting insider with a Form 4 on record \u2014 officers, directors and 10% holders, which may be an entity rather than a person \u2014 their most recent role as filed, and their open-market activity. Share counts are as stated on the filing.`}
        >
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 740 }}>
              <thead><tr style={{ background: C.surface, borderBottom: `1px solid ${C.border}` }}>
                <th scope="col" style={{ ...TH, textAlign: 'left' }}>INSIDER</th>
                <th scope="col" style={{ ...TH, textAlign: 'left' }}>ROLE</th>
                <th scope="col" style={{ ...TH, textAlign: 'right' }}>TRANSACTIONS</th>
                <th scope="col" style={{ ...TH, textAlign: 'right' }}>BUYS</th>
                <th scope="col" style={{ ...TH, textAlign: 'right' }}>SHARES BOUGHT</th>
                <th scope="col" style={{ ...TH, textAlign: 'right' }}>SELLS</th>
                <th scope="col" style={{ ...TH, textAlign: 'right' }}>SHARES SOLD</th>
                <th scope="col" style={{ ...TH, textAlign: 'right' }}>LAST FILED</th>
              </tr></thead>
              <tbody>
                {view.byInsider.map((r, i) => {
                  const tags = roleTags(r);
                  return (
                    <tr key={`${r.person}-${i}`} style={{ borderBottom: i < view.byInsider.length - 1 ? `1px solid ${C.surface}` : 'none' }}>
                      <td style={{ ...TD, fontWeight: 600 }}>{r.person}</td>
                      <td style={{ ...TD, color: C.muted, fontSize: 12 }}>
                        {r.role || '—'}
                        {tags.length ? <div style={{ fontSize: 10, color: C.dim, marginTop: 2 }}>{tags.join(' · ')}</div> : null}
                      </td>
                      <td style={NUM}>{fmtInt(r.filings)}</td>
                      <td style={{ ...NUM, color: r.buys > 0 ? C.green : C.muted, fontWeight: r.buys > 0 ? 700 : 500 }}>{r.buys > 0 ? fmtInt(r.buys) : '—'}</td>
                      <td style={NUM}>{r.sharesBought > 0 ? fmtInt(r.sharesBought) : '—'}</td>
                      <td style={{ ...NUM, color: r.sells > 0 ? C.red : C.muted, fontWeight: r.sells > 0 ? 700 : 500 }}>{r.sells > 0 ? fmtInt(r.sells) : '—'}</td>
                      <td style={NUM}>{r.sharesSold > 0 ? fmtInt(r.sharesSold) : '—'}</td>
                      <td style={{ ...NUM, color: C.dim, fontWeight: 400 }}>{r.lastFiling || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        {/* ── THE FILING HISTORY, EACH ROW LINKED TO THE FORM ON sec.gov ────── */}
        <Card
          id="filings"
          title={`${view.symbol} Form 4 transaction history`}
          subtitle={
            view.totals.filings > view.showing
              ? `The ${fmtInt(view.showing)} most recent of ${fmtInt(view.totals.filings)} transactions, newest first.`
              : `All ${fmtInt(view.showing)} transactions on record, newest first.`
          }
        >
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 880 }}>
              <thead><tr style={{ background: C.surface, borderBottom: `1px solid ${C.border}` }}>
                <th scope="col" style={{ ...TH, textAlign: 'left' }}>FILED</th>
                <th scope="col" style={{ ...TH, textAlign: 'left' }}>TRANSACTED</th>
                <th scope="col" style={{ ...TH, textAlign: 'left' }}>INSIDER</th>
                <th scope="col" style={{ ...TH, textAlign: 'left' }}>TYPE</th>
                <th scope="col" style={{ ...TH, textAlign: 'right' }}>SHARES</th>
                <th scope="col" style={{ ...TH, textAlign: 'right' }}>PRICE</th>
                <th scope="col" style={{ ...TH, textAlign: 'right' }}>VALUE</th>
                <th scope="col" style={{ ...TH, textAlign: 'left' }}>SOURCE</th>
              </tr></thead>
              <tbody>
                {view.filings.map((r, i) => {
                  const as = actionStyle(r.action);
                  return (
                    <tr key={i} style={{ borderBottom: i < view.filings.length - 1 ? `1px solid ${C.surface}` : 'none', borderLeft: `3px solid ${as.fg}` }}>
                      <td style={{ ...TD, fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, whiteSpace: 'nowrap' }}>{r.filedDate || '—'}</td>
                      <td style={{ ...TD, fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, whiteSpace: 'nowrap' }}>{r.transactionDate || '—'}</td>
                      <td style={TD}>
                        <div style={{ fontWeight: 600 }}>{r.person || '—'}</div>
                        {r.role ? <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{r.role}</div> : null}
                      </td>
                      <td style={TD}>
                        <span style={{ fontSize: 10, padding: '3px 9px', borderRadius: 3, fontFamily: "'DM Sans',sans-serif", fontWeight: 600, background: as.bg, color: as.fg }}>{r.action || 'OTHER'}</span>
                        {/* A checkbox on the form itself, and the difference between "the CFO sold"
                            and "a plan adopted months ago sold". */}
                        {r.planned10b5_1 === true ? <div style={{ fontSize: 10, color: C.dim, marginTop: 3 }}>10b5-1 plan</div> : null}
                      </td>
                      <td style={NUM}>{r.shares > 0 ? fmtInt(r.shares) : '—'}</td>
                      {/* ⚠️ A REASON, NOT AN EMPTY CELL. The dash means the filing stated no price;
                          "not reconcilable" means it stated one this security's own close
                          contradicts, and the share count beside it is still exactly as filed. */}
                      <td style={{ ...NUM, color: C.muted }}>{r.valueWithheld ? <span style={{ fontSize: 10, color: C.dim }}>not reconcilable</span> : usd(r.pricePerShare)}</td>
                      <td style={{ ...NUM, fontWeight: 700, color: r.valueWithheld ? C.dim : as.fg }}>{r.valueWithheld ? '—' : money(r.value)}</td>
                      <td style={TD}>
                        {r.filingUrl
                          ? <a href={r.filingUrl} rel="nofollow noopener" target="_blank" style={{ color: C.green, fontSize: 11, textDecoration: 'none', fontWeight: 600 }}>Form 4 ↗</a>
                          : <span style={{ color: C.dim, fontSize: 11 }}>—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        {/* ── WHAT THE RECORDS ESTABLISH, AND WHAT THEY DO NOT ──────────────── */}
        <Card id="method" title="About this data">
          <div style={{ padding: '16px 18px', fontSize: 13, lineHeight: 1.7, color: C.text }}>
            <p style={{ margin: '0 0 10px' }}>
              Every row above comes from a Form 4 filed with the U.S. Securities and Exchange
              Commission and links to the original document on sec.gov. Amendments supersede the
              filing they correct, and superseded originals are excluded, so a corrected transaction
              appears once with its corrected figures.
            </p>
            <p style={{ margin: '0 0 10px' }}>
              <strong style={{ color: C.ink }}>Open-market purchases and sales are counted separately</strong> from
              grants, option exercises, gifts and tax withholding. The latter are reported on the same
              form but are not trades, and counting them together is what turns a routine vesting
              schedule into apparent selling.
            </p>
            {view.valueWithheldRows > 0 ? (
              <p style={{ margin: '0 0 10px' }}>
                {view.valueWithheldRows === 1
                  ? 'One transaction above states '
                  : `${fmtInt(view.valueWithheldRows)} transactions above state `}
                a price per share that this security&apos;s own closing price on the transaction date
                contradicts by more than tenfold — most often a filing made across a stock split. The
                price and the computed value are withheld for those rows and the share count, which the
                filing asserts directly, is shown as filed.
              </p>
            ) : null}
            <p style={{ margin: 0, color: C.muted, fontSize: 12 }}>
              Form 4s are filed after the close, so this page reflects filings processed through the
              previous end of day. It states what was disclosed and when; it is not investment advice
              and contains no rating or recommendation.
            </p>
          </div>
        </Card>

        {/* ── RELATED RESEARCH, AS ORDINARY CRAWLABLE LINKS ─────────────────── */}
        <Card id="related" title={`More ${view.symbol} research`}>
          <div style={{ padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {[
              [tickerHref, `${view.symbol} overview, price and filings`],
              [`${tickerHref}?tab=institutions`, `${view.symbol} institutional ownership (13F)`],
              [`${tickerHref}?tab=government`, `${view.symbol} congressional trades`],
              [`${tickerHref}?tab=filings`, `${view.symbol} SEC filings`],
              ['/insiders', 'Insider Tracker: all recent Form 4 filings'],
              ['/insiders/cluster-buys', 'Cluster buys: 3+ insiders buying the same stock'],
              ['/insiders/ceo-cfo-buying', 'CEO and CFO open-market buying'],
            ].map(([href, label]) => (
              <a key={href} href={href} style={{ display: 'inline-block', padding: '8px 14px', border: `1px solid ${C.border}`, borderRadius: 6, background: C.surface, color: C.text, fontSize: 12.5, textDecoration: 'none' }}>
                {label}
              </a>
            ))}
          </div>

          {/* ── ⚠️ OTHER COMPANIES' INSIDER HISTORIES, AND THIS IS WHAT ENDS THE ORPHANING ────
              Measured before this block existed: not one of the 3,585 insider sub-pages was
              reachable from another one. Each linked to its own canonical ticker page and to the
              three hubs above, so the set was a star with one leaf per hub — and the single parent
              is a page the real Googlebot fetched ONCE in 24 hours (CDN request log, 2026-12-11,
              our own spoofed verification traffic separated out by edge region).

              ⚠️ A CLASSIFICATION AND A RECORD COUNT. NOT A PEER GROUP, NOT A COMPARISON, NOT A
              SIGNAL. Same basis and same wording as the canonical page's block: the SIC-derived
              industry we already publish, nearest in size, same asset type. The count on each link
              is the number of Form 4 transactions and distinct filers behind it, so the link says what
              a reader gets — and every destination clears the same 15/3 gate this page did, so none
              can redirect. */}
          {peers.length > 0 && (
            <div style={{ padding: '0 18px 16px' }}>
              <h3 style={{ margin: '4px 0 6px', fontSize: 13, fontWeight: 700, color: C.text }}>
                Insider filing histories for other companies in the same classification
              </h3>
              <p style={{ margin: '0 0 10px', fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
                Grouped by the SIC-derived classification {view.symbol} carries in our own data and
                ordered by closeness in market value. That is a classification, not a statement that
                these businesses are comparable or similarly valued, and nothing here characterises
                anyone&apos;s trading. Each count is the number of Form 4 transactions on record and
                the number of distinct people and entities who reported them.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {peers.map((p) => (
                  <a
                    key={p.symbol}
                    href={`/ticker/${encodeURIComponent(p.symbol)}/insiders`}
                    style={{ display: 'inline-block', padding: '8px 14px', border: `1px solid ${C.border}`, borderRadius: 6, background: C.surface, color: C.text, fontSize: 12.5, textDecoration: 'none' }}
                  >
                    <span style={{ fontWeight: 700, color: C.green }}>{p.symbol}</span>
                    {p.name ? ' · ' + p.name : ''} insider trading
                    <span style={{ color: C.muted }}>
                      {' — ' + p.filings.toLocaleString('en-US') + (p.filings === 1 ? ' transaction' : ' transactions')}
                      {', ' + p.insiders.toLocaleString('en-US') + (p.insiders === 1 ? ' filer' : ' filers')}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </Card>

      </main>
      <Footer />
    </>
  );
}
