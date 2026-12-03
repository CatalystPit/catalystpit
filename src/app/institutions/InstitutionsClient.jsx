'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { C, Dot, Skel, TopNav, Footer, BrandStyles, EntitySearch, TickerLogo } from '../../lib/cp-shared';
import InstitutionsHeatmap from './InstitutionsHeatmap';
import { groupFilingsByManager } from '../../lib/institutions-activity.mjs';
import DateText from '../../lib/date-text.mjs';

const fmtB = (n) => {
  if (n == null || isNaN(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${Math.round(n).toLocaleString()}`;
};
const fmtQ = (s) => {
  if (!s) return '—';
  const d = new Date(`${String(s).slice(0, 10)}T00:00:00`);
  return isNaN(d.getTime()) ? s : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

function FundCard({ f, onClick }) {
  return (
    <div className="card-hov" onClick={onClick}
      style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '14px 16px', cursor: 'pointer', transition: 'all 0.2s', opacity: f.hasData ? 1 : 0.6 }}>
      <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 15, fontWeight: 700, color: C.ink }}>{f.label}</div>
      <div style={{ fontSize: 12, color: C.muted, fontWeight: 300, marginBottom: 10 }}>{f.manager || '13F filer'}</div>
      {f.hasData ? (
        <div>
          <div className="cp-num" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 18, fontWeight: 700, color: C.green }}>{fmtB(f.totalValue)}</div>
          <div style={{ fontSize: 10, color: C.dim }}>{(f.holdingsCount ?? 0).toLocaleString()} holdings · as of <DateText value={f.quarter} format={fmtQ} /></div>
        </div>
      ) : (
        <div style={{ fontSize: 11, color: C.dim, fontStyle: 'italic' }}>Awaiting first filing import</div>
      )}
    </div>
  );
}

function CorporateCard({ f, onClick }) {
  return (
    <div className="card-hov" onClick={onClick}
      style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '14px 16px', cursor: 'pointer', transition: 'all 0.2s' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <TickerLogo symbol={f.ticker} size={28} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 14, fontWeight: 700, color: C.ink }}>{f.ticker}</div>
          <div style={{ fontSize: 11, color: C.muted, fontWeight: 300, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 150 }}>{f.label}</div>
        </div>
        {f.sector && <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: '0.3px', color: C.muted, background: C.surface, padding: '3px 6px', borderRadius: 4, whiteSpace: 'nowrap', flexShrink: 0 }}>{f.sector}</span>}
      </div>
      <div className="cp-num" style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 17, fontWeight: 700, color: C.green }}>{fmtB(f.totalValue)}</div>
      <div style={{ fontSize: 10, color: C.dim }}>{(f.holdingsCount ?? 0).toLocaleString()} positions · as of <DateText value={f.quarter} format={fmtQ} /></div>
    </div>
  );
}

const nShares = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const a = Math.abs(Number(n));
  if (a >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${Math.round(n / 1e3)}K`;
  return Math.round(n).toLocaleString('en-US');
};
const nDate = (s) => {
  if (!s) return '—';
  const d = new Date(`${String(s).slice(0, 10)}T00:00:00`);
  return isNaN(d.getTime()) ? s : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

// ⚠️ TONE ON THE VERB, NOT ON THE ROW. Green for added exposure, red for removed — applied to the
// action word and the delta only. A fully-tinted row turns a dense feed into a traffic light and
// makes the ticker, which is what a reader scans for, the least visible thing on the line.
const ACTION_LABEL = { NEW: 'NEW POSITION', INCREASED: 'INCREASED', REDUCED: 'REDUCED', EXITED: 'EXITED' };
const actionColor = (a) => (a === 'NEW' || a === 'INCREASED' ? C.green : C.red);

function ActivityRow({ r, first }) {
  const up = r.action === 'NEW' || r.action === 'INCREASED';
  const delta = r.prevShares != null && r.shares != null ? r.shares - r.prevShares : null;
  const pct = r.prevShares ? (delta / r.prevShares) * 100 : null;
  return (
    <div style={{ display: 'grid', gap: 10, alignItems: 'center', padding: '9px 14px',
      borderTop: first ? 'none' : `1px solid ${C.surface}`,
      gridTemplateColumns: 'minmax(150px,1.3fr) minmax(130px,1.2fr) 108px minmax(150px,1.1fr) 92px 96px 74px' }}>

      {/* TICKER + COMPANY */}
      <div style={{ minWidth: 0 }}>
        <a href={r.tickerUrl || '#'} className="cp-tkr"
          style={{ fontSize: 13, fontWeight: 800, color: C.green, textDecoration: 'none' }}>{r.ticker}</a>
        {r.putCall && (
          <span style={{ fontSize: 9, fontWeight: 700, marginLeft: 5, padding: '1px 5px', borderRadius: 3,
            background: /put/i.test(r.putCall) ? C.redLight : C.greenLight,
            color: /put/i.test(r.putCall) ? C.red : C.green }}>{r.putCall.toUpperCase()}</span>
        )}
        <div style={{ fontSize: 10.5, color: C.muted, fontWeight: 300, overflow: 'hidden',
          textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.company || ''}</div>
      </div>

      {/* MANAGER */}
      <a href={r.managerUrl} style={{ fontSize: 11.5, color: C.text, textDecoration: 'none', minWidth: 0,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.manager}</a>

      {/* ACTION */}
      <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.4px', color: actionColor(r.action),
        whiteSpace: 'nowrap' }}>{ACTION_LABEL[r.action] || r.action}</span>

      {/* POSITION CHANGE — the shape of the move, in shares */}
      <div style={{ fontSize: 11.5, color: C.text, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
        {r.action === 'NEW' ? `${nShares(r.shares)} shares`
          : r.action === 'EXITED' ? `${nShares(r.prevShares)} → 0`
            : `${nShares(r.prevShares)} → ${nShares(r.shares)}`}
        {delta != null && r.action !== 'NEW' && (
          <div style={{ fontSize: 10.5, color: actionColor(r.action), fontWeight: 600 }}>
            {up ? '+' : '−'}{nShares(Math.abs(delta))}{pct != null && isFinite(pct) ? ` · ${up ? '+' : '−'}${Math.abs(pct).toFixed(1)}%` : ''}
          </div>
        )}
      </div>

      {/* REPORTED VALUE */}
      <span className="cp-num" style={{ fontSize: 11.5, color: C.text, textAlign: 'right',
        fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{r.value ? fmtB(r.value) : '—'}</span>

      {/* ⚠️ BOTH CLOCKS, EACH LABELLED. Disclosed is when it became public; the quarter is what it
          describes. Showing one without the other is how "disclosed Sep 21" becomes "bought today". */}
      <div style={{ fontSize: 10.5, color: C.muted, whiteSpace: 'nowrap', lineHeight: 1.35 }}>
        <div>Disc. <DateText value={r.disclosed} format={nDate} /></div>
        <div style={{ color: C.dim }}>Q end <DateText value={r.quarterEnd} format={nDate} /></div>
      </div>

      {/* LINKS */}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        {r.filingUrl && (
          <a href={r.filingUrl} target="_blank" rel="noopener noreferrer"
            style={{ fontSize: 10, fontWeight: 700, color: C.green, textDecoration: 'none' }}>Filing ↗</a>
        )}
      </div>
    </div>
  );
}

// ── LATEST INSTITUTIONAL ACTIVITY ───────────────────────────────────────────
//
// ⚠️ TWO DATES, ALWAYS BOTH — the rule the old module established and this one keeps. A 13F
// describes a quarter that has already ended and is disclosed up to 45 days later, so a row
// showing only one of them misleads whichever it picks. Every row states the disclosure date it
// is sorted by AND the quarter the positions describe, and nothing here says what any manager is
// doing now: "disclosed an increased position", never "bought".
//
// Two views, because the page previously answered only the second one. ACTIVITY says what
// CHANGED; LATEST FILINGS says who FILED, which is still worth having and is preserved intact.
const LANDING_ROWS = 15;   // enough to scan, short enough not to own the landing page

function LatestActivity({ activity, filings }) {
  const [tab, setTab] = useState('activity');
  const [filter, setFilter] = useState('ALL');
  const [expanded, setExpanded] = useState(false);

  // ── ⚠️ ONE LOADING FLAG FOR TWO INDEPENDENT FETCHES WAS ALREADY WRONG ──────────────────────
  //
  // `activity == null && filings == null` is false as soon as EITHER arrives, so the tab whose own
  // data has not landed yet stops showing a skeleton and falls through to its empty state — which
  // for the activity tab reads "No position changes disclosed in the recent filing window." That
  // is a claim about the market, published while we simply had not finished asking.
  //
  // It was always reachable: the two requests are deliberately separate ("so a slow activity query
  // can never hold up the filings tab"), so any run where filings answered first showed it. Making
  // the server render the filings list made it reachable EVERY time, with the false sentence baked
  // into cached public HTML — which is how it was found.
  //
  // Each tab now waits for its own data. null still means "not asked yet" and [] still means "we
  // asked and there is nothing", which is the distinction that matters and the one this collapsed.
  const loading = tab === 'activity' ? activity == null : filings == null;
  const rows = (activity || []).filter((r) => filter === 'ALL' || r.action === filter);
  const groups = groupFilingsByManager(filings || []);

  const tabBtn = (id, label) => (
    <button key={id} type="button" onClick={() => setTab(id)}
      style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, letterSpacing: '0.5px',
        padding: '5px 12px', borderRadius: 5, cursor: 'pointer', border: 'none',
        background: tab === id ? C.green : 'transparent', color: tab === id ? '#fff' : C.muted }}>{label}</button>
  );
  const chip = (id, label) => {
    const on = filter === id;
    return (
      <button key={id} type="button" onClick={() => setFilter(id)}
        style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 10.5, fontWeight: on ? 700 : 500,
          padding: '3px 10px', borderRadius: 999, cursor: 'pointer',
          border: `1px solid ${on ? C.green : C.border}`,
          background: on ? C.greenLight : C.white, color: on ? C.green : C.muted }}>{label}</button>
    );
  };

  return (
    <div style={{ marginBottom: 26 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.dim, letterSpacing: '0.8px' }}>
          LATEST INSTITUTIONAL ACTIVITY
        </span>
        <span style={{ display: 'flex', gap: 4 }}>{tabBtn('activity', 'ACTIVITY')}{tabBtn('filings', 'LATEST FILINGS')}</span>
        <span style={{ fontSize: 10.5, color: C.muted, fontWeight: 300 }}>
          Newest disclosure first. Positions describe the quarter shown, not today.
        </span>
      </div>

      {tab === 'activity' && (
        <div style={{ display: 'flex', gap: 5, marginBottom: 8, flexWrap: 'wrap' }}>
          {chip('ALL', 'ALL')}{chip('NEW', 'NEW POSITIONS')}{chip('INCREASED', 'INCREASED')}
          {chip('REDUCED', 'REDUCED')}{chip('EXITED', 'EXITED')}
        </div>
      )}

      <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 14 }}>{[0, 1, 2].map((i) => <Skel key={i} h={16} mb={i < 2 ? 8 : 0} />)}</div>
        ) : tab === 'activity' ? (
          rows.length === 0 ? (
            // Nothing invented to fill the module — the honest empty state the old one also used.
            <div style={{ padding: '18px 14px', fontSize: 12, color: C.muted, fontWeight: 300 }}>
              {(activity || []).length === 0
                ? 'No position changes disclosed in the recent filing window.'
                : 'No changes of that kind in the recent filing window.'}
            </div>
          ) : (
            <>
              <div style={{ overflowX: 'auto' }}>
                <div style={{ minWidth: 900 }}>
                  {rows.slice(0, expanded ? rows.length : LANDING_ROWS).map((r, i) => (
                    <ActivityRow key={`${r.accession}-${r.ticker}-${r.action}-${i}`} r={r} first={i === 0} />
                  ))}
                </div>
              </div>
              {/* ⚠️ EXPANDS IN PLACE RATHER THAN LINKING AWAY. "View all activity" pointed at
                  /institutions/activity, a route that does not exist — a 404 on the landing page's
                  main call to action. The whole window is already in hand, so revealing it costs
                  nothing and adds no page to maintain; the landing view stays short by default. */}
              {rows.length > LANDING_ROWS && (
                <button type="button" onClick={() => setExpanded((v) => !v)}
                  style={{ display: 'block', width: '100%', padding: '9px 14px', borderTop: `1px solid ${C.surface}`,
                    border: 'none', borderTopStyle: 'solid', background: 'transparent', cursor: 'pointer',
                    fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.green }}>
                  {expanded ? 'Show fewer' : `View all activity (${rows.length}) →`}
                </button>
              )}
            </>
          )
        ) : groups.length === 0 ? (
          <div style={{ padding: '18px 14px', fontSize: 12, color: C.muted, fontWeight: 300 }}>No filings disclosed recently.</div>
        ) : (
          groups.map((g, i) => (
            <div key={`${g.manager}-${g.disclosed}-${i}`}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 14px',
                borderTop: i ? `1px solid ${C.surface}` : 'none', flexWrap: 'wrap' }}>
              <a href={g.managerUrl} style={{ flex: 1, minWidth: 180, fontSize: 13, fontWeight: 600, color: C.ink, textDecoration: 'none' }}>
                {g.manager}
              </a>
              <span style={{ fontSize: 11.5, color: C.text, whiteSpace: 'nowrap' }}>Disclosed <DateText value={g.disclosed} format={nDate} /></span>
              {/* ⚠️ GROUPED FOR READING, NEVER MERGED. A manager catching up on several quarters
                  files several legally distinct documents; the group says how many and which, and
                  every individual filing keeps its own link below. */}
              {g.count > 1 ? (
                <span style={{ fontSize: 11.5, color: C.muted, whiteSpace: 'nowrap' }}>
                  {g.count} filings · quarters ended <DateText value={g.oldestQuarter} format={nDate} /> – <DateText value={g.latestQuarter} format={nDate} />
                </span>
              ) : (
                <span style={{ fontSize: 11.5, color: C.muted, whiteSpace: 'nowrap' }}>Quarter ended <DateText value={g.latestQuarter} format={nDate} /></span>
              )}
              {g.holdings != null && (
                <span style={{ fontSize: 11, color: C.dim, whiteSpace: 'nowrap' }}>{g.holdings.toLocaleString('en-US')} positions</span>
              )}
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {g.filings.map((f) => f.filingUrl && (
                  <a key={f.accession} href={f.filingUrl} target="_blank" rel="noopener noreferrer"
                    title={`Filing for quarter ended ${f.quarterEnd}`}
                    style={{ fontSize: 10.5, fontWeight: 700, color: C.green, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                    {g.count > 1 ? nDate(f.quarterEnd) : 'Filing'} ↗
                  </a>
                ))}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/**
 * ── THE CURATED 13F DIRECTORY, SERVER-RENDERED ──────────────────────────────
 *
 * ⚠️ 439 WORDS AND TEN MANAGER LINKS. That was this page measured as Googlebot, out of a registry of
 * 10,013 institutions — and not one of the ~53 managers the feature was actually built around was
 * reachable without JavaScript, because every list below arrives from /api/institutions after mount.
 *
 * ⚠️ AND THIS IS NOT THE CAPPED FEED WITH THE CAP REMOVED. publicCap is a login funnel over the two
 * LIVE arrays — latest filings, latest activity — and it is untouched: a logged-out reader still
 * sees ten rows of each, with the rest reported as locked. What this renders is the product's own
 * curated list, chosen editorially in lib/institutions.mjs long before this change. Publishing a
 * list we wrote is a different act from publishing the uncapped version of a list the funnel caps.
 *
 * Every row is a complete, attributed, dated fact with no number of our own invention in it: the
 * organisation, the person who runs it, the reporting period, the date it was disclosed, the number
 * of positions reported, the value reported, a link to our research on that manager and a link to
 * the primary document on SEC EDGAR. Nothing is scored. Nothing is ranked by return.
 */
function CuratedDirectory({ data }) {
  if (!data?.managers?.length) return null;
  const { managers, quarters, curated } = data;

  // Grouped by the config's own categories, in the order the config lists them, so the directory
  // and the config cannot disagree about what a category is or which managers are in it.
  const order = [];
  const groups = new Map();
  for (const m of managers) {
    const key = m.category || 'Other managers';
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key).push(m);
  }
  // Within a category, by the value they themselves reported, largest first. An ordering over a
  // filed number, not a judgement: a manager reporting more is not a better manager.
  for (const list of groups.values()) {
    list.sort((a, b) => (b.reportedValue ?? -1) - (a.reportedValue ?? -1) || a.label.localeCompare(b.label));
  }

  const newest = quarters?.[0]?.quarter || null;
  const behind = (quarters || []).filter((q) => q.quarter !== newest);
  const money = (n) => {
    if (!Number.isFinite(n)) return null;
    const a = Math.abs(n);
    if (a >= 1e12) return `${(a / 1e12).toFixed(2)}T`;
    if (a >= 1e9) return `${(a / 1e9).toFixed(1)}B`;
    if (a >= 1e6) return `${(a / 1e6).toFixed(1)}M`;
    return `${Math.round(a).toLocaleString('en-US')}`;
  };

  const H2 = { fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.dim,
    letterSpacing: '0.8px', margin: '0 0 10px' };

  return (
    <section style={{ marginBottom: 26 }}>
      <h2 style={H2}>13F RESEARCH BY MANAGER</h2>
      <p style={{ fontSize: 13, color: C.muted, margin: '0 0 6px', maxWidth: 820, lineHeight: 1.55 }}>
        {`Every one of these ${managers.length} managers has filed a Form 13F-HR we hold in full. `}
        {newest ? <>Most recently reported period: <time dateTime={newest}>{newest}</time>.</> : null}
        {` Each row links to our research on that manager and to the filing itself on SEC EDGAR.`}
      </p>
      {/* ⚠️ THE QUARTER SPLIT, STATED. A directory that printed only the newest period it found would
          imply every row describes it. Measured: 47 of these managers have reported for the newest
          quarter and four have not — their most recent filing is one, two or four quarters older,
          which is a fact about what they have filed and not about what they now hold. */}
      {behind.length ? (
        <p style={{ fontSize: 12, color: C.dim, margin: '0 0 12px', maxWidth: 820, lineHeight: 1.5 }}>
          {`${quarters[0].managers} of these managers have reported for that period. `}
          {behind.map((q, i) => (
            <span key={q.quarter}>
              {i ? ', ' : ''}
              {`${q.managers} ${q.managers === 1 ? 'has' : 'have'} filed no later than `}
              <time dateTime={q.quarter}>{q.quarter}</time>
            </span>
          ))}
          {`. A manager who has not filed for a newer quarter has not filed; it is not a statement that they sold. `}
          {curated > managers.length
            ? `${curated - managers.length} of the ${curated} curated managers have no 13F we hold and are not listed.`
            : ''}
        </p>
      ) : null}

      {order.map((cat) => (
        <div key={cat} style={{ marginBottom: 18 }}>
          <h3 style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11.5, fontWeight: 600, color: C.muted,
            letterSpacing: '0.3px', margin: '0 0 6px' }}>{cat}</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  {['MANAGER', 'REPORTED FOR', 'DISCLOSED', 'POSITIONS', 'REPORTED VALUE', 'PRIMARY DOCUMENT'].map((h, i) => (
                    <th key={h} style={{ textAlign: 'left', fontSize: 10, color: C.dim, fontWeight: 400,
                      letterSpacing: '0.4px', padding: '0 12px 6px 0', borderBottom: `1px solid ${C.border}`,
                      whiteSpace: 'nowrap' }}
                      className={i >= 3 ? 'cp-inst-wide' : undefined}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.get(cat).map((m) => (
                  <tr key={m.slug}>
                    <td style={{ fontSize: 13, padding: '7px 12px 7px 0', borderBottom: `1px solid ${C.border}` }}>
                      <a href={m.managerUrl} style={{ color: C.green, fontWeight: 600, textDecoration: 'none' }}>{m.label}</a>
                      {m.manager && m.manager !== m.label
                        ? <span style={{ color: C.muted }}>{' · '}{m.manager}</span> : null}
                    </td>
                    <td style={{ fontSize: 12.5, color: C.ink, padding: '7px 12px 7px 0', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }}>
                      {m.quarterEnd ? <time dateTime={m.quarterEnd}>{m.quarterEnd}</time> : '—'}
                    </td>
                    <td style={{ fontSize: 12.5, color: C.muted, padding: '7px 12px 7px 0', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }}>
                      {m.disclosed ? <time dateTime={m.disclosed}>{m.disclosed}</time> : '—'}
                    </td>
                    <td className="cp-inst-wide" style={{ fontSize: 12.5, color: C.ink, padding: '7px 12px 7px 0', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }}>
                      {m.positions != null ? m.positions.toLocaleString('en-US') : '—'}
                    </td>
                    <td className="cp-inst-wide" style={{ fontSize: 12.5, color: C.ink, padding: '7px 12px 7px 0', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }}>
                      {money(m.reportedValue) || '—'}
                    </td>
                    <td className="cp-inst-wide" style={{ fontSize: 12.5, padding: '7px 0', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }}>
                      {m.filingUrl ? (
                        // rel=nofollow would be wrong: EDGAR is the primary source and linking to it
                        // plainly is the citation. noopener for the new tab, nothing more.
                        <a href={m.filingUrl} target="_blank" rel="noopener"
                          style={{ color: C.green, textDecoration: 'underline' }}>13F-HR on SEC.gov</a>
                      ) : <span style={{ color: C.dim }}>—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {/* ⚠️ A <details>, NOT A TOGGLE. A useState toggle starting closed renders nothing into the
          markup, so these limits would be invisible to exactly the readers most likely to repeat a
          holding figure without them. */}
      <details>
        <summary style={{ ...H2, cursor: 'pointer', listStyle: 'revert', marginBottom: 0 }}>
          <h3 style={{ ...H2, display: 'inline' }}>WHAT A 13F DOES AND DOES NOT SAY (5)</h3>
        </summary>
        <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 12.5, color: C.muted, lineHeight: 1.55, maxWidth: 820 }}>
          <li style={{ marginBottom: 7 }}>
            A Form 13F-HR reports positions held on the last day of a calendar quarter and may be
            filed up to 45 days after it. Both dates are shown above and they are different facts.
          </li>
          <li style={{ marginBottom: 7 }}>
            It is not a transaction record. A position appearing or disappearing between two filings
            is a change in what was reported, not a trade with a date and a price.
          </li>
          <li style={{ marginBottom: 7 }}>
            Coverage of the most recent quarter is incomplete while filings arrive. A manager who has
            not reported yet is not a manager who sold, and is never counted as one.
          </li>
          <li style={{ marginBottom: 7 }}>
            A 13F covers listed US equity positions and certain convertibles. It does not show short
            positions, cash, bonds, foreign listings or derivatives beyond the reportable set, so it
            is a partial view of any manager&apos;s book.
          </li>
          <li style={{ marginBottom: 7 }}>
            The value shown is the value the filer themselves reported for that quarter end. It is
            not a current valuation and nothing above is adjusted, estimated or marked to a later
            price.
          </li>
        </ul>
      </details>

      {/* The three narrow columns collapse on a phone rather than forcing a horizontal scroll past
          the manager name and the two dates, which are what the row is for. */}
      <style>{'@media (max-width: 760px) { .cp-inst-wide { display: none; } }'}</style>
    </section>
  );
}

export default function InstitutionsClient({ initialLatest = null, initialActivity = null, directory = null }) {
  // ⚠️ initialLatest IS THE SERVER'S RENDER OF THE FILINGS LIST, NOT A HINT.
  // app/institutions/page.jsx reads the same latestFilings this component fetches — now in
  // lib/institutions-queries.mjs beside the ffRel freshness boundary and the publicCap login cap it
  // must be paired with — so the 13F rows are in the HTML before any JavaScript runs. Measured on
  // production beforehand: 167 words and no link to any of the 10,013 managers in the registry.
  //
  // ⚠️ IT IS THE LOGGED-OUT VIEW, CAPPED, because shared HTML is the logged-out view by definition.
  // A signed-in reader's own fetch replaces it with the full history immediately after hydration.
  const [latest, setLatest] = useState(initialLatest);
  const [activity, setActivity] = useState(initialActivity);
  const [featured, setFeatured] = useState(null);
  const [largest, setLargest] = useState([]);
  const [corporate, setCorporate] = useState([]);
  const [corpActivity, setCorpActivity] = useState([]);
  const [dir, setDir] = useState({ items: [], total: 0, page: 0, pageSize: 48 });
  const [dirLoading, setDirLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [admin, setAdmin] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const router = useRouter();
  const debRef = useRef(null);

  const loadDir = useCallback(async (q, page) => {
    setDirLoading(true);
    try {
      const r = await fetch(`/api/institutions?q=${encodeURIComponent(q)}&page=${page}`);
      const j = r.ok ? await r.json() : null;
      setDir({ items: j?.directory || [], total: j?.total || 0, page: j?.page || 0, pageSize: j?.pageSize || 48 });
      setLargest(j?.largest || []);
      if (featured === null) setFeatured(j?.featured || []);
    } catch { setDir({ items: [], total: 0, page: 0, pageSize: 48 }); }
    setDirLoading(false);
  }, [featured]);

  useEffect(() => {
    loadDir('', 0);
    (async () => { try { const r = await fetch('/api/me/admin'); const j = r.ok ? await r.json() : null; setAdmin(!!j?.admin); } catch {} })();
    (async () => { try { const r = await fetch('/api/institutions?view=latest-filings'); const j = r.ok ? await r.json() : null; setLatest(j?.filings || []); } catch { setLatest([]); } })();
    // The cross-manager change feed. Separate request so a slow activity query can never hold up
    // the filings tab, the heatmap or the directory — each section fills as its own data lands.
    (async () => { try { const r = await fetch('/api/institutions?view=activity'); const j = r.ok ? await r.json() : null; setActivity(j?.activity || []); } catch { setActivity([]); } })();
    (async () => { try { const r = await fetch('/api/institutions?view=corporate'); const j = r.ok ? await r.json() : null; setCorporate(j?.portfolios || []); } catch {} })();
    (async () => { try { const r = await fetch('/api/institutions?view=corporate-activity'); const j = r.ok ? await r.json() : null; setCorpActivity(j?.events || []); } catch {} })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced search.
  function onSearch(v) {
    setQuery(v);
    if (debRef.current) clearTimeout(debRef.current);
    debRef.current = setTimeout(() => loadDir(v.trim(), 0), 280);
  }

  // Admin: run one bounded universe ingest pass (discovers filers + ingests a batch of holdings).
  async function runPass() {
    if (running) return;
    setRunning(true); setProgress('Running SEC 13F ingest pass (up to ~5 min)…');
    try {
      const r = await fetch('/api/cron/institutions-universe?indexes=2&ingestCap=200');
      const j = await r.json().catch(() => ({}));
      setProgress(j?.ok ? `Registered ${(j.registered || 0).toLocaleString()} filers · ingested ${j.ingestedNow || 0} this pass · ${(j.storedNow || 0).toLocaleString()} holdings stored` : 'Pass failed. Check logs.');
      loadDir(query.trim(), dir.page);
    } catch { setProgress('Pass failed. Check logs.'); }
    setRunning(false);
  }

  const cats = featured ? [...new Set(featured.map((f) => f.category))] : [];
  const pages = Math.max(1, Math.ceil(dir.total / (dir.pageSize || 48)));

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active="Institutions" />

      <div style={{ background: C.white, borderBottom: `1px solid ${C.border}`, padding: '20px 24px' }}>
        <div style={{ maxWidth: 1380, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Dot /><span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 10, color: C.muted, letterSpacing: '1px' }}>FORM 13F-HR · SEC EDGAR</span>
          </div>
          <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 32, fontWeight: 600, color: C.ink, margin: '0 0 4px', letterSpacing: '-0.5px' }}>Institutions</h1>
          <p style={{ fontSize: 13, color: C.muted, margin: '0 0 14px', fontWeight: 300 }}>
            What the big managers hold, from quarterly 13F filings, covering every SEC 13F filer, auto-discovered. Positions are reported up to 45 days after quarter-end; as-of dates shown per fund.
          </p>
          <EntitySearch
            endpoint="/api/institutions?ac="
            placeholder="Search an institution by name…"
            width={420}
            hrefFor={(f) => `/institutions/${f.slug}`}
            renderRow={(f) => (
              <>
                <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: C.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.label}</span>
                  {f.manager && <span style={{ fontSize: 11, color: C.muted, fontWeight: 300, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.manager}</span>}
                </span>
                {f.featured && <span style={{ marginLeft: 'auto', fontSize: 9, fontWeight: 700, letterSpacing: '0.5px', color: C.green, background: C.greenLight, padding: '2px 7px', borderRadius: 4, flexShrink: 0 }}>FEATURED</span>}
              </>
            )}
          />
          {admin && (
            <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button onClick={runPass} disabled={running}
                style={{ background: C.green, border: 'none', color: '#fff', padding: '8px 16px', borderRadius: 6, fontSize: 13, fontWeight: 600,
                  cursor: running ? 'default' : 'pointer', opacity: running ? 0.6 : 1, fontFamily: "'DM Sans',sans-serif" }}>
                {running ? 'Running…' : 'Run ingest pass'}
              </button>
              {progress && <span style={{ fontSize: 12, color: C.muted, fontFamily: "'DM Sans',sans-serif" }}>{progress}</span>}
            </div>
          )}
        </div>
      </div>

      <div style={{ maxWidth: 1380, margin: '20px auto', padding: '0 24px 48px' }}>
        {/* What has just been DISCLOSED. Everything below is organised by holdings and by quarter,
            which never answers "what landed today". */}
        <LatestActivity activity={activity} filings={latest} />

        {/* ⚠️ SERVER-RENDERED, AND THE ONLY PART OF THIS PAGE THAT IS. Every list below arrives from
            /api/institutions after mount, so a crawler read 439 words and ten manager links out of
            a registry of 10,013. This is the curated directory the feature was built around, with
            each manager's reporting period, its disclosure date and its primary document. */}
        <CuratedDirectory data={directory} />

        {/* Signature visual: where institutions actually moved this quarter, before the fund lists. */}
        <InstitutionsHeatmap />

        {/* Largest managers by 13F value — auto-featured (BlackRock, Vanguard, State Street, …) */}
        {largest.length > 0 && (
          <div style={{ marginBottom: 26 }}>
            <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.dim, letterSpacing: '0.8px', marginBottom: 10 }}>LARGEST MANAGERS</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
              {largest.map((f) => <FundCard key={`lg-${f.slug}`} f={f} onClick={() => router.push(`/institutions/${f.slug}`)} />)}
            </div>
          </div>
        )}

        {/* Corporate Portfolios — public companies (incl. insurers/holdcos) that file their own 13F */}
        {corporate.length > 0 && (
          <div style={{ marginBottom: 26 }}>
            <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.dim, letterSpacing: '0.8px', marginBottom: 4 }}>
              CORPORATE PORTFOLIOS <span style={{ fontWeight: 400, color: C.muted }}>· public companies&apos; own 13F holdings</span>
            </div>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: 300, marginBottom: 10 }}>Operating companies, insurers &amp; holding companies that disclose an equity portfolio (NVIDIA, Amazon, Berkshire-style insurers…).</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
              {corporate.map((f) => <CorporateCard key={`cp-${f.slug}`} f={f} onClick={() => router.push(`/institutions/${f.slug}`)} />)}
            </div>
          </div>
        )}

        {/* Corporate 13F holdings — market-wide NEW/INCREASED positions across corporate filers.
            ⚠️ THE COPY HERE USED TO SAY "What public companies just bought". A 13F reports a
            quarter that has already ended, disclosed up to 45 days later, so "just bought" claimed
            a trade at a time nobody could have acted on — the same overclaim the Latest 13F
            Filings module above was built to avoid. The DATA is unchanged; only the words are. */}
        {corpActivity.length > 0 && (
          <div style={{ marginBottom: 26 }}>
            <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.dim, letterSpacing: '0.8px', marginBottom: 4 }}>
              CORPORATE 13F HOLDINGS <span style={{ fontWeight: 400, color: C.muted }}>· latest reported new &amp; increased stakes</span>
            </div>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: 300, marginBottom: 10 }}>New and increased positions as disclosed in each filer&rsquo;s most recent 13F. Holdings describe the quarter reported, not today; the date on each row is when it was disclosed.</div>
            <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
              {corpActivity.slice(0, 40).map((e, i) => (
                <div key={i} className="card-hov" onClick={() => router.push(`/institutions/${e.filerSlug}`)}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', borderTop: i ? `1px solid ${C.surface}` : 'none', cursor: 'pointer' }}>
                  <TickerLogo symbol={e.filerTicker} size={22} />
                  <span style={{ fontFamily: "'DM Sans',sans-serif", fontWeight: 700, fontSize: 13, color: C.ink, minWidth: 46 }}>{e.filerTicker}</span>
                  <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: '0.3px', padding: '3px 7px', borderRadius: 4, whiteSpace: 'nowrap', background: e.action === 'NEW' ? C.greenLight : C.surface, color: e.action === 'NEW' ? C.green : C.muted }}>{e.action === 'NEW' ? 'NEW HOLDING' : 'INCREASED'}</span>
                  <span style={{ color: C.dim, fontSize: 13 }}>→</span>
                  {e.ticker && <TickerLogo symbol={e.ticker} size={18} />}
                  <span style={{ fontFamily: "'DM Sans',sans-serif", fontWeight: 700, fontSize: 13, color: C.green }}>{e.ticker || '—'}</span>
                  <span style={{ fontSize: 12, color: C.muted, fontWeight: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 }}>{e.issuer}</span>
                  <span className="cp-num" style={{ marginLeft: 'auto', fontFamily: "'DM Sans',sans-serif", fontWeight: 700, fontSize: 13, color: C.text, whiteSpace: 'nowrap' }}>{fmtB(e.value)}</span>
                  <span style={{ fontSize: 10, color: C.dim, minWidth: 62, textAlign: 'right', whiteSpace: 'nowrap' }}><DateText value={e.filedDate} format={fmtQ} /></span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Featured curated funds, grouped by category */}
        {featured === null ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
            {Array(9).fill(0).map((_, i) => <div key={i} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 16 }}><Skel w="60%" h={16} mb={8} /><Skel w="40%" h={12} mb={0} /></div>)}
          </div>
        ) : cats.map((cat) => (
          <div key={cat} style={{ marginBottom: 26 }}>
            <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, color: C.dim, letterSpacing: '0.8px', marginBottom: 10 }}>{(cat || 'Featured').toUpperCase()}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
              {featured.filter((f) => f.category === cat).map((f) => (
                <FundCard key={f.slug} f={f} onClick={() => router.push(`/institutions/${f.slug}`)} />
              ))}
            </div>
          </div>
        ))}

        {/* Full directory: every discovered 13F filer, searchable + paginated */}
        <div style={{ marginTop: 12, paddingTop: 22, borderTop: `1px solid ${C.border}` }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
            <div>
              <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 15, fontWeight: 700, color: C.ink }}>All 13F filers</div>
              <div style={{ fontSize: 12, color: C.muted, fontWeight: 300 }}>{dir.total.toLocaleString()} manager{dir.total === 1 ? '' : 's'}{query ? ` matching “${query}”` : ' tracked'} · deepest coverage first</div>
            </div>
            <input value={query} onChange={(e) => onSearch(e.target.value)} placeholder="Search managers…"
              style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 12px', fontSize: 13, color: C.text, width: 260, maxWidth: '100%', fontFamily: "'DM Sans',sans-serif", outline: 'none' }} />
          </div>

          {dirLoading ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
              {Array(8).fill(0).map((_, i) => <div key={i} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: 16 }}><Skel w="60%" h={16} mb={8} /><Skel w="40%" h={12} mb={0} /></div>)}
            </div>
          ) : dir.items.length === 0 ? (
            <div style={{ padding: '28px 4px', textAlign: 'center', color: C.muted, fontSize: 13 }}>
              {query ? `No managers match “${query}”.` : 'Directory is populating from SEC filings. Check back shortly.'}
            </div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
                {dir.items.map((f) => <FundCard key={f.slug} f={f} onClick={() => router.push(`/institutions/${f.slug}`)} />)}
              </div>
              {pages > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 20 }}>
                  <button disabled={dir.page <= 0} onClick={() => loadDir(query.trim(), dir.page - 1)}
                    style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 6, padding: '6px 14px', fontSize: 13, color: dir.page <= 0 ? C.dim : C.text, cursor: dir.page <= 0 ? 'default' : 'pointer', fontFamily: "'DM Sans',sans-serif" }}>← Prev</button>
                  <span style={{ fontSize: 12, color: C.muted, fontFamily: "'DM Sans',sans-serif" }}>Page {dir.page + 1} of {pages.toLocaleString()}</span>
                  <button disabled={dir.page >= pages - 1} onClick={() => loadDir(query.trim(), dir.page + 1)}
                    style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 6, padding: '6px 14px', fontSize: 13, color: dir.page >= pages - 1 ? C.dim : C.text, cursor: dir.page >= pages - 1 ? 'default' : 'pointer', fontFamily: "'DM Sans',sans-serif" }}>Next →</button>
                </div>
              )}
            </>
          )}
        </div>

        <div style={{ marginTop: 26, fontSize: 11, color: C.dim, fontWeight: 300, lineHeight: 1.5 }}>
          "13F AUM" = long US-listed positions reported on Form 13F (excludes cash, shorts, bonds, and non-US holdings, so it is not total firm AUM). Source: SEC EDGAR. Reported 13F positions are historical disclosures and may not represent a fund’s current holdings. Not financial advice.
        </div>
      </div>

      <Footer />
    </div>
  );
}
