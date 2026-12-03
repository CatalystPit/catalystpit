'use client';
// ─────────────────────────────────────────────────────────────────────────────
// THE SERVER-RENDERED HALF OF A MANAGER OR MEMBER PROFILE.
//
// Both profile routes handed Googlebot 63 and 64 crawlable words, because every fact on them
// arrived in a mount effect. These two components render from a prop the SERVER computed, so the
// facts are in the first byte of HTML and survive hydration unchanged — the same arrangement
// TickerPage's research block uses, and for the same reason: a crawler that does not run
// JavaScript sees the research, and one that does sees exactly the same research.
//
// ⚠️ `'use client'` AND YET IT NEVER FETCHES. The directive is here only because both parents are
// client components and a server component cannot be a child of one without being passed through
// as an element. Nothing in this file reads state, time or the network: given the same `ssr` object
// it renders the same markup on the server and in the browser, which is what keeps hydration quiet.
//
// ⚠️ EVERY DATE IS A <time> AND EVERY FIGURE CARRIES ITS PERIOD. The vocabulary rules live in
// profile-seo.mjs — this file decides layout and nothing else, so there is no second place where a
// 13F could come to be described as a current position.
import { C } from '../lib/cp-shared';
import {
  dayLong, money, count,
  fundSummary, fundLimits, fundRelated,
  memberSummary, memberLimits, memberRelated, memberSourceUrl, withoutHonorific,
} from '../lib/profile-seo.mjs';

const card = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: '20px 22px', marginTop: 14 };
const h2 = { fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, letterSpacing: '0.5px', margin: '0 0 10px', fontWeight: 400 };
const h3 = { fontFamily: "'DM Sans',sans-serif", fontSize: 11.5, color: C.muted, letterSpacing: '0.3px', margin: '14px 0 6px', fontWeight: 600 };
const th = { textAlign: 'left', fontSize: 10.5, color: C.dim, fontWeight: 400, letterSpacing: '0.4px', padding: '0 10px 6px 0', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' };
const td = { fontSize: 13, color: C.ink, padding: '6px 10px 6px 0', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' };
const tdWrap = { ...td, whiteSpace: 'normal', minWidth: 170 };
const para = { fontSize: 13.5, lineHeight: 1.55, color: C.ink, margin: '0 0 9px', maxWidth: 760 };
const link = { color: C.green, textDecoration: 'none' };
const note = { fontSize: 12, color: C.dim, marginTop: 10, maxWidth: 760, lineHeight: 1.5 };

const Day = ({ d }) => (d ? <time dateTime={d}>{dayLong(d) || d}</time> : <span style={{ color: C.dim }}>not stated</span>);

/**
 * The limitations, in the served markup.
 *
 * ⚠️ <details>, NOT A useState TOGGLE. A toggle that starts closed renders nothing at all into the
 * HTML, so the caveats would exist only for a reader who clicked — and not for a crawler, an answer
 * engine or a screen reader. A <details> element keeps its content in the markup and in the
 * accessibility tree while still being collapsed on screen.
 */
function Limits({ title, items }) {
  if (!items.length) return null;
  return (
    <div style={card}>
      <details>
        <summary style={{ cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, letterSpacing: '0.5px' }}>
          {title}
        </summary>
        <ul style={{ margin: '10px 0 0', paddingLeft: 18 }}>
          {items.map((t, i) => (
            <li key={i} style={{ fontSize: 12.5, lineHeight: 1.55, color: C.muted, marginBottom: 7, maxWidth: 820 }}>{t}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function Related({ links }) {
  if (!links.length) return null;
  return (
    <div style={card}>
      <h2 style={h2}>RELATED RESEARCH</h2>
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        {links.map((l) => (
          <li key={l.href} style={{ fontSize: 13, marginBottom: 6 }}>
            <a href={l.href} style={link}>{l.label}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MANAGER
// ═══════════════════════════════════════════════════════════════════════════

export function FundResearch({ ssr }) {
  if (!ssr?.verified) return null;
  const summary = fundSummary(ssr);
  const limits = fundLimits(ssr);
  const links = fundRelated(ssr);
  if (!summary.length) return null;
  const a = ssr.activity;
  const stockValue = ssr.stockValue;

  return (
    <div>
      <div style={card}>
        {/* The heading is the question the block answers, which is what an answer engine lifts. */}
        <h2 style={h2}>{`WHAT WE HOLD ON ${String(ssr.label).toUpperCase()}`}</h2>
        {summary.map((s, i) => <p key={i} style={para}>{s}</p>)}
      </div>

      <div style={card}>
        <h2 style={h2}>MOST RECENT FORM 13F-HR</h2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 760 }}>
            <thead>
              <tr>
                {/* ⚠️ TWO DATE COLUMNS, AND THEY ARE NEVER MERGED. A 13F is filed up to 45 days
                    after the quarter it describes; one column would make the two one fact. */}
                <th style={th}>QUARTER REPORTED</th>
                <th style={th}>DISCLOSED TO SEC</th>
                <th style={th}>POSITIONS</th>
                <th style={th}>REPORTED VALUE</th>
                <th style={th}>PRIMARY DOCUMENT</th>
              </tr>
            </thead>
            <tbody>
              {[ssr.latest, ssr.prior].filter(Boolean).map((f) => (
                <tr key={f.accession || f.quarterEnd}>
                  <td style={td}><Day d={f.quarterEnd} /></td>
                  <td style={td}><Day d={f.disclosed} /></td>
                  <td style={td}>{count(f.positions) || '—'}</td>
                  <td style={td}>{money(f.reportedValue) || '—'}</td>
                  <td style={td}>
                    {f.filingUrl
                      ? <a href={f.filingUrl} rel="nofollow noopener" target="_blank" style={link}>SEC EDGAR</a>
                      : <span style={{ color: C.dim }}>not on file</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!ssr.prior ? (
          <div style={note}>We hold one quarter for this manager, so no quarter-over-quarter
            comparison is shown. A single filing cannot say what changed.</div>
        ) : null}
      </div>

      {ssr.holdings.length ? (
        <div style={card}>
          <h2 style={h2}>LARGEST REPORTED STOCK POSITIONS</h2>
          <div style={{ fontSize: 12, color: C.dim, marginBottom: 6 }}>
            As reported for the quarter ended <Day d={ssr.latest.quarterEnd} />. Options positions are
            excluded from this table and summarised above.
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 820 }}>
              <thead>
                <tr>
                  <th style={th}>ISSUER</th>
                  <th style={th}>SYMBOL</th>
                  <th style={th}>SHARES REPORTED</th>
                  <th style={th}>REPORTED VALUE</th>
                  <th style={th}>SHARE OF STOCK POSITIONS</th>
                </tr>
              </thead>
              <tbody>
                {ssr.holdings.map((h, i) => (
                  <tr key={`${h.ticker || h.issuer}-${i}`}>
                    <td style={tdWrap}>{h.issuer || '—'}</td>
                    <td style={td}>
                      {/* A row with no servable symbol keeps its figures and loses only its link —
                          a clickable row that leads to a 404 was the old behaviour. */}
                      {h.href ? <a href={h.href} style={link}>{h.ticker}</a> : (h.ticker || <span style={{ color: C.dim }}>—</span>)}
                    </td>
                    <td style={td}>{count(h.shares) || '—'}</td>
                    <td style={td}>{money(h.value) || '—'}</td>
                    <td style={{ ...td, color: C.muted }}>
                      {stockValue && stockValue > 0 && h.value ? `${((h.value / stockValue) * 100).toFixed(1)}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ssr.holdingsLockedCount ? (
            <div style={note}>
              Showing the {ssr.holdings.length} largest of {count(ssr.holdings.length + ssr.holdingsLockedCount)} reported
              positions. The rest are available with a free account; the totals above are computed over all of them.
            </div>
          ) : null}
        </div>
      ) : null}

      {a ? (
        <div style={card}>
          <h2 style={h2}>WHAT CHANGED BETWEEN THE TWO FILINGS</h2>
          <div style={{ fontSize: 12, color: C.dim, marginBottom: 8 }}>
            Quarter ended <Day d={ssr.latest.quarterEnd} /> against quarter ended <Day d={ssr.prior.quarterEnd} />.
            A difference between two quarter-end snapshots is not a transaction.
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 640 }}>
              <thead>
                <tr><th style={th}>LINE-BY-LINE COMPARISON</th><th style={th}>POSITIONS</th></tr>
              </thead>
              <tbody>
                {[
                  ['Appears in this filing, not in the prior one', a.opened],
                  ['Larger reported position than the prior filing', a.increased],
                  ['Smaller reported position than the prior filing', a.reduced],
                  ['Unchanged share count', a.held],
                  ['In the prior filing, absent from this one', a.closed],
                ].filter(([, n]) => n !== null && n !== undefined).map(([label, n]) => (
                  <tr key={label}><td style={tdWrap}>{label}</td><td style={td}>{count(n)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          {a.topOpened?.length ? (
            <>
              <h3 style={h3}>LARGEST POSITIONS NEW TO THIS FILING</h3>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {a.topOpened.map((r, i) => (
                  <li key={i} style={{ fontSize: 13, marginBottom: 5 }}>
                    {r.issuer || r.ticker}{r.value ? ` — ${money(r.value)} reported` : ''}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {a.topClosed?.length ? (
            <>
              <h3 style={h3}>LARGEST POSITIONS ABSENT FROM THIS FILING</h3>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {a.topClosed.map((r, i) => (
                  <li key={i} style={{ fontSize: 13, marginBottom: 5 }}>
                    {r.issuer || r.ticker}{r.priorValue ? ` — ${money(r.priorValue)} reported in the prior quarter` : ''}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}

      {ssr.history.length > 1 ? (
        <div style={card}>
          <h2 style={h2}>FILINGS WE HOLD FOR THIS MANAGER</h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 760 }}>
              <thead>
                <tr>
                  <th style={th}>QUARTER REPORTED</th>
                  <th style={th}>DISCLOSED TO SEC</th>
                  <th style={th}>POSITIONS</th>
                  <th style={th}>REPORTED VALUE</th>
                  <th style={th}>DOCUMENT</th>
                </tr>
              </thead>
              <tbody>
                {ssr.history.map((f) => (
                  <tr key={f.accession || f.quarterEnd}>
                    <td style={td}><Day d={f.quarterEnd} /></td>
                    <td style={td}><Day d={f.disclosed} /></td>
                    <td style={td}>{count(f.positions) || '—'}</td>
                    <td style={td}>{money(f.reportedValue) || '—'}</td>
                    <td style={td}>
                      {f.filingUrl ? <a href={f.filingUrl} rel="nofollow noopener" target="_blank" style={link}>13F-HR</a> : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ssr.edgarUrl ? (
            <div style={note}>
              Every 13F this filer has submitted is on{' '}
              <a href={ssr.edgarUrl} rel="nofollow noopener" target="_blank" style={link}>SEC EDGAR</a>
              {ssr.cik ? ` under CIK ${ssr.cik}` : ''}. Our coverage begins with the earliest quarter shown here.
            </div>
          ) : null}
        </div>
      ) : null}

      <Related links={links} />
      <Limits title="WHAT A FORM 13F DOES AND DOES NOT SHOW" items={limits} />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MEMBER
// ═══════════════════════════════════════════════════════════════════════════

export function MemberResearch({ ssr }) {
  if (!ssr?.verified) return null;
  const summary = memberSummary(ssr);
  const limits = memberLimits(ssr);
  const links = memberRelated(ssr);
  const source = memberSourceUrl(ssr);
  if (!summary.length) return null;

  return (
    <div>
      <div style={card}>
        <h2 style={h2}>
          {`DISCLOSED STOCK TRANSACTIONS — ${String(ssr.title ? `${ssr.title} ${withoutHonorific(ssr.name)}` : ssr.name).toUpperCase()}`}
        </h2>
        {summary.map((s, i) => <p key={i} style={para}>{s}</p>)}
      </div>

      {ssr.recent.length ? (
        <div style={card}>
          <h2 style={h2}>MOST RECENT DISCLOSED TRANSACTIONS</h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  <th style={th}>SYMBOL</th>
                  <th style={th}>ASSET AS DESCRIBED</th>
                  <th style={th}>OWNER</th>
                  <th style={th}>TYPE</th>
                  {/* ⚠️ THE BAND, NOT AN AMOUNT. No exact figure exists in the public filing. */}
                  <th style={th}>AMOUNT BAND REPORTED</th>
                  <th style={th}>TRANSACTED</th>
                  <th style={th}>DISCLOSED</th>
                  <th style={th}>DAYS TO DISCLOSE</th>
                  <th style={th}>OFFICIAL FILING</th>
                </tr>
              </thead>
              <tbody>
                {ssr.recent.map((r, i) => (
                  <tr key={i}>
                    <td style={td}>
                      {r.href ? <a href={r.href} style={link}>{r.ticker}</a> : (r.ticker || <span style={{ color: C.dim }}>—</span>)}
                    </td>
                    <td style={tdWrap}>{r.asset || '—'}</td>
                    {/* A spouse's or dependent's trade attributed to the member is a different
                        claim, so the owner the filing names travels with the row. */}
                    <td style={td}>{r.owner || 'the member'}</td>
                    <td style={td}>{r.type || r.action || '—'}</td>
                    <td style={td}>{r.amountRange || <span style={{ color: C.dim }}>not stated</span>}</td>
                    <td style={td}><Day d={r.transacted} /></td>
                    <td style={td}><Day d={r.disclosed} /></td>
                    <td style={{ ...td, color: C.muted }}>
                      {r.lagDays === null ? <span style={{ color: C.dim }}>dates inconsistent</span> : count(r.lagDays)}
                    </td>
                    <td style={td}>
                      {r.sourceUrl
                        ? <a href={r.sourceUrl} rel="nofollow noopener" target="_blank" style={link}>disclosure</a>
                        : <span style={{ color: C.dim }}>—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ssr.recentLockedCount ? (
            <div style={note}>
              Showing the {ssr.recent.length} most recent of {count(ssr.trades)} transactions. The rest are
              available with a free account; the totals above are computed over all of them.
            </div>
          ) : null}
          {source ? (
            <div style={note}>
              Every filing linked above is the member&apos;s own periodic transaction report, published by{' '}
              <a href={source} rel="nofollow noopener" target="_blank" style={link}>the official disclosure office</a>.
            </div>
          ) : null}
        </div>
      ) : null}

      {ssr.topTickers.length ? (
        <div style={card}>
          <h2 style={h2}>SECURITIES APPEARING MOST OFTEN IN THESE DISCLOSURES</h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 700 }}>
              <thead>
                <tr>
                  <th style={th}>SYMBOL</th>
                  <th style={th}>TRANSACTIONS DISCLOSED</th>
                  <th style={th}>PURCHASES</th>
                  <th style={th}>SALES</th>
                  <th style={th}>MOST RECENT TRANSACTION</th>
                </tr>
              </thead>
              <tbody>
                {ssr.topTickers.map((t) => (
                  <tr key={t.ticker}>
                    <td style={td}>{t.href ? <a href={t.href} style={link}>{t.ticker}</a> : t.ticker}</td>
                    <td style={td}>{count(t.trades)}</td>
                    <td style={td}>{count(t.buys) ?? '—'}</td>
                    <td style={td}>{count(t.sells) ?? '—'}</td>
                    <td style={{ ...td, color: C.muted }}><Day d={t.lastTransacted} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <Related links={links} />
      <Limits title="WHAT A STOCK ACT DISCLOSURE DOES AND DOES NOT SHOW" items={limits} />
    </div>
  );
}
