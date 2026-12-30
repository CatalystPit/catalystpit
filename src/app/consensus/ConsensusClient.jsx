'use client';

// PIT CONSENSUS — evidence alignment across independent public sources.
//
// ── WHAT THIS PAGE USED TO BE ───────────────────────────────────────────────
//
// A confluence leaderboard: "3/3 SIGNALS", "224 CONFLUENCE", split into Accumulation and
// Distribution tabs. A ticker qualified by having two of three "signals" and was ranked by
// (execs*20 + value/250k*20 + members*25 + netFunds*18) / 3, times 1.6 or 2.4. None of those
// constants was ever validated, the number had no units, and no part of it could be explained to
// the person reading it. The tabs made it worse: a ticker was filed under Accumulation or
// Distribution before the reader saw any evidence, so the conclusion arrived first.
//
// ── WHAT IT IS NOW ──────────────────────────────────────────────────────────
//
// The same question answered from the canonical engine: what do the independent evidence families
// say, and do they agree. A row leads with the state and the families that produced it, so the
// reader can disagree with one family and keep the rest — which is impossible once the families
// have been compressed into a score.
//
// ⚠️ NOT A PREDICTION. No expected return, no price target, no recommendation, no probability. The
// ordering is research priority, not a claim that the top row will perform better than the bottom.

import { useEffect, useRef, useState } from 'react';
import ErrorState from '../../components/ErrorState';
import { C, BrandStyles, TopNav, Footer, startCheckout } from '../../lib/cp-shared';
import PlanTerms from '../../components/PlanTerms';
import SetupCard from './SetupCard';
import { useTickerHover, TickerHoverPreview, PREVIEW_1Y } from '../../components/TickerHoverChart';
import ConsensusRow, { STATE_UI } from './ConsensusRow';
import { BOARD_FILTERS } from '../../lib/consensus/synthesis.mjs';
import { SETUP_FILTERS, filterSetups } from '../../lib/consensus/setup.mjs';
// The evidence accounting: pure functions over the SAME published board these rows render
// from, so the briefing and the cards cannot disagree about what is on the board. See
// lib/evidence-briefing.mjs for the five rules.
import { consensusBriefing, crossSourceAccumulation, scopeLine, evidenceLimits, isoDay } from '../../lib/evidence-briefing.mjs';

// Discovery filters over the CANONICAL states, imported from the engine so a filter cannot
// disagree with the label on the row it shows — or quietly leave a state unreachable.
const FILTERS = SETUP_FILTERS;
void BOARD_FILTERS;

// Non-predictive ordering only. None of these claims a security will perform better than another.
const SORTS = [
  { key: 'default', label: 'Research priority' },
  { key: 'coverage', label: 'Most evidence' },
  // ⚠️ RENAMED, NOT RECALCULATED. 'Highest confidence' read as confidence that the stock
  // will do well. The number is confidence in the EVIDENCE CONCLUSION — coverage, freshness and
  // cross-family alignment (see consensus/evidence-model.mjs) — so the label now says so. The sort
  // key, the ordering and CONF_RANK are untouched.
  { key: 'confidence', label: 'Strongest evidence' },
];
const CONF_RANK = { High: 3, Medium: 2, Low: 1 };

/**
 * ── THE EVIDENCE BRIEFING, AND WHY IT GOES IN FRONT OF THE BOARD ────────────
 *
 * ⚠️ 33,861 WORDS, 186 TICKER LINKS, ZERO <time> AND ZERO h2. That was this page measured as
 * Googlebot, and it is the shape of a page that says a great deal and accounts for none of it. A
 * crawler cannot tell which of thirty-four thousand words is the answer; an answer engine quoting
 * a row has no date to attribute it to. The rows were all here. The accounting was not.
 *
 * Every number below is counted from the board in hand — see lib/evidence-briefing.mjs for the five
 * rules, of which the load-bearing one is that a silent source is reported as silent and counted
 * against nothing. That is the single easiest thing on this page to get wrong in prose.
 */
function EvidenceBriefing({ brief }) {
  if (!brief) return null;
  const H = { fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, letterSpacing: '0.5px',
    margin: '0 0 8px', fontWeight: 400 };
  const card = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
    padding: '16px 18px', marginBottom: 14 };
  return (
    <section style={card}>
      <h2 style={H}>WHAT THE EVIDENCE SHOWS TODAY</h2>
      {brief.asOf ? (
        <div style={{ fontSize: 11.5, color: C.dim, marginBottom: 8 }}>
          Built <time dateTime={brief.asOf}>{isoDay(brief.asOf)}</time>. Each source below carries the
          date it published; the windows differ by source and are never merged.
        </div>
      ) : null}
      {brief.sentences.map((s, i) => (
        <p key={i} style={{ fontSize: 13, lineHeight: 1.55, color: C.ink, margin: '0 0 8px', maxWidth: 760 }}>{s}</p>
      ))}
    </section>
  );
}

/**
 * ⚠️ THE ONE QUESTION THIS PRODUCT ANSWERS BETTER THAN ANYONE AND NEVER ANSWERED IN WORDS.
 *
 * Searching on 2026-12-04 for companies with insider AND institutional buying returned only
 * listicles — Insider Monkey, Yahoo Finance, MarketBeat. NO DATA PAGE RANKED AT ALL, and Insider
 * Monkey's own piece says the insider signal "gets stronger when institutional buying lines up",
 * which is exactly the comparison this engine performs on every build for every company in the
 * universe. The board held the answer; the page stated its totals one family at a time and never
 * stated this PAIR, so neither a reader nor a crawler could find it.
 *
 * ⚠️ IT IS A SECTION, NOT A SECOND URL, and that is a deliberate restraint. A page titled for this
 * query, carrying a twelve-row subset of the board above it, would be a near-duplicate of the page
 * it sits on — the thing the standing instruction forbids. The page's own TITLE is what competes in
 * search, and that is what changed; this is the answer the title now promises.
 *
 * Every figure comes from crossSourceAccumulation() in lib/evidence-briefing.mjs, which is pure and
 * carries the four things this section may not say. The one worth repeating here: a 13F change is
 * NOT a purchase on a date. Each row below shows the quarter the holdings are as of, the day the
 * filings were disclosed, and — separately — the day the most recent Form 4 was filed.
 */
function CrossSource({ x, bind }) {
  if (!x) return null;
  const H = { fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, letterSpacing: '0.5px',
    margin: '0 0 8px', fontWeight: 400 };
  const card = { background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
    padding: '16px 18px', marginBottom: 14 };
  const th = { textAlign: 'left', padding: '6px 10px 6px 0', fontSize: 10, fontWeight: 700,
    color: C.muted, letterSpacing: '0.5px', borderBottom: `1px solid ${C.border2}`, whiteSpace: 'nowrap' };
  const td = { padding: '9px 10px 9px 0', fontSize: 12.5, color: C.ink, lineHeight: 1.5,
    borderBottom: `1px solid ${C.border}`, verticalAlign: 'top' };
  return (
    <section style={card}>
      {/* The heading a searcher would type, not the name of our module. */}
      <h2 style={H}>COMPANIES WITH BOTH INSIDER BUYING AND A RISING INSTITUTIONAL POSITION</h2>
      {x.sentences.map((s, i) => (
        <p key={i} style={{ fontSize: 13, lineHeight: 1.55, color: C.ink, margin: '0 0 8px', maxWidth: 760 }}>{s}</p>
      ))}

      {x.agree.length ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <caption style={{ captionSide: 'top', textAlign: 'left', fontSize: 10, fontWeight: 700,
              color: C.muted, letterSpacing: '0.5px', padding: '0 0 8px' }}>
              INSIDER PURCHASES AND A LARGER REPORTED INSTITUTIONAL POSITION · NEWEST FORM 4 FIRST
            </caption>
            <thead>
              <tr>
                <th scope="col" style={th}>Ticker</th>
                <th scope="col" style={th}>Insider filings</th>
                <th scope="col" style={th}>Form 4 filed</th>
                <th scope="col" style={th}>Reported institutional position</th>
                <th scope="col" style={th}>Quarter end</th>
                <th scope="col" style={th}>13F disclosed</th>
              </tr>
            </thead>
            <tbody>
              {x.agree.map((p) => (
                <tr key={p.ticker}>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    <a href={`/ticker/${encodeURIComponent(p.ticker)}`} {...(bind ? bind(p.ticker) : {})}
                      style={{ fontSize: 13, fontWeight: 700, color: C.green, textDecoration: 'none' }}>
                      {p.ticker}
                    </a>
                  </td>
                  <td style={{ ...td, maxWidth: 230 }}>
                    {p.insider.reasons[0] || `${p.insider.filings} insider filings`}
                    {/* The accession, printed rather than linked. It is a citable identifier anyone
                        can verify against EDGAR, and the filing's own link lives on the ticker
                        page — a link we can guarantee resolves. */}
                    {p.insider.newestAccession ? (
                      <div style={{ fontSize: 10, color: C.dim, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                        {p.insider.newestAccession}
                      </div>
                    ) : null}
                  </td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: C.muted }}>
                    {p.insider.latestFiling
                      ? <time dateTime={p.insider.latestFiling}>{p.insider.latestFiling}</time> : '—'}
                  </td>
                  <td style={{ ...td, maxWidth: 260 }}>
                    {p.institution.reasons[0] || 'Larger than the quarter before'}
                    {p.institution.notYetReported ? (
                      <div style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>
                        {p.institution.notYetReported} not yet reported for this quarter — not counted as sold
                      </div>
                    ) : null}
                  </td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: C.muted }}>
                    {p.institution.quarterEnd
                      ? <time dateTime={p.institution.quarterEnd}>{p.institution.quarterEnd}</time> : '—'}
                  </td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: C.muted }}>
                    {p.institution.disclosedAt
                      ? <time dateTime={p.institution.disclosedAt}>{p.institution.disclosedAt}</time> : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* ⚠️ THE OPPOSED CASES, IN THE SAME SECTION. They outnumber the agreements today, and a
          section that published only the agreements would be selecting its own evidence. */}
      {x.opposed.length ? (
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
          <h3 style={{ ...H, fontSize: 10.5, margin: '0 0 6px' }}>
            WHERE THESE TWO SOURCES POINT OPPOSITE WAYS
          </h3>
          <div style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.6, maxWidth: 760 }}>
            {x.opposed.map((p, i) => (
              <span key={p.ticker}>
                <a href={`/ticker/${encodeURIComponent(p.ticker)}`} {...(bind ? bind(p.ticker) : {})}
                  style={{ color: C.green, textDecoration: 'none', fontWeight: 600 }}>{p.ticker}</a>
                <span style={{ color: C.muted }}>
                  {' '}(insiders {p.insiderState.toLowerCase()}, institutions {p.institutionState.toLowerCase()})
                </span>
                {i < x.opposed.length - 1 ? <span style={{ color: C.dim }}>{' · '}</span> : null}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* ⚠️ THE LIMITS OF THE COMPARISON, IN THE SECTION THAT MAKES IT. Not in a footer. */}
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.border}`,
        fontSize: 12, color: C.muted, lineHeight: 1.6, maxWidth: 760 }}>
        <strong style={{ color: C.ink }}>What this comparison cannot establish.</strong> It does not
        say the stock will rise, that either side knows something, or that the two acted on the same
        information — the insider filings and the institutional snapshot describe different periods
        and the comparison cannot make them simultaneous. A larger reported position is a difference
        between two quarter-end snapshots among managers who filed for both quarters; managers who
        have not filed for the newer quarter are reported as not reported, never as sellers, and a
        manager who has stopped filing entirely leaves a gap that is ours and not a sale. Insiders
        buy for reasons a Form 4 never states. No score, rating or expected return is published for
        any of this &mdash; see our <a href="/disclaimer" style={{ color: C.green }}>disclaimer</a>.
      </div>
    </section>
  );
}

/** One source's contribution to a disagreement: what it said, and the date it said it on. */
function SideLine({ side, tone }) {
  const when = side.quarterEnd
    ? <>quarter ended <time dateTime={side.quarterEnd}>{side.quarterEnd}</time>
      {side.disclosedAt ? <>, disclosed <time dateTime={side.disclosedAt}>{side.disclosedAt}</time></> : null}</>
    : side.latestFiling
      ? <>filed <time dateTime={side.latestFiling}>{side.latestFiling}</time></>
      : null;
  return (
    <li style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.5, marginBottom: 4 }}>
      <span style={{ fontWeight: 600, color: tone }}>{side.label}</span>
      {side.reason ? <> — {side.reason}</> : null}
      {when ? <span style={{ color: C.muted }}> ({when})</span> : null}
    </li>
  );
}

/**
 * ⚠️ THE DISAGREEMENTS, NAMED, WITH BOTH SIDES AND BOTH DATES.
 *
 * This is the part of the product that cannot be got from a screener, and it was reachable only by
 * reading 183 cards. Ordered by how much evidence is in conflict and then by symbol, so the list is
 * reproducible from the board rather than chosen.
 */
function Disagreements({ rows, bind }) {
  if (!rows?.length) return null;
  const H = { fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, letterSpacing: '0.5px',
    margin: '0 0 10px', fontWeight: 400 };
  return (
    <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
      padding: '16px 18px', marginTop: 16 }}>
      <h2 style={H}>WHERE INDEPENDENT SOURCES DISAGREE</h2>
      <div style={{ fontSize: 12, color: C.muted, marginBottom: 10, maxWidth: 760 }}>
        Both sides of each conflict, as each source filed it. Nothing here resolves the
        disagreement — a reading that leans one way is a statement about which evidence is larger,
        not a finding that the other source is wrong.
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {rows.map((r) => (
          <li key={r.ticker} style={{ padding: '10px 0', borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <a href={`/ticker/${encodeURIComponent(r.ticker)}`} {...(bind ? bind(r.ticker) : {})}
                style={{ fontSize: 14, fontWeight: 700, color: C.green, textDecoration: 'none' }}>{r.ticker}</a>
              {r.stateLabel ? <span style={{ fontSize: 11.5, color: C.muted }}>{r.stateLabel}</span> : null}
              {r.confidence ? <span style={{ fontSize: 10.5, color: C.dim }}>{r.confidence} confidence</span> : null}
            </div>
            {r.why ? <div style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.5, margin: '4px 0 6px', maxWidth: 760 }}>{r.why}</div> : null}
            <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              {r.supporting.map((s) => <SideLine key={`s${s.family}`} side={s} tone={C.ink} />)}
              {r.opposing.map((s) => <SideLine key={`o${s.family}`} side={s} tone={C.red} />)}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What arrived on this build rather than being carried over, newest filing first. */
function NewlyDisclosed({ rows, bind }) {
  if (!rows?.length) return null;
  const H = { fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, letterSpacing: '0.5px',
    margin: '0 0 10px', fontWeight: 400 };
  return (
    <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
      padding: '16px 18px', marginTop: 16 }}>
      <h2 style={H}>WHAT IS NEW SINCE THE LAST BUILD</h2>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {rows.map((r, i) => (
          <li key={`${r.ticker}-${r.family}-${i}`} style={{ padding: '6px 0', borderBottom: `1px solid ${C.border}`, fontSize: 12.5 }}>
            {r.date ? <span style={{ color: C.muted }}><time dateTime={r.date}>{r.date}</time>{' · '}</span> : null}
            <a href={`/ticker/${encodeURIComponent(r.ticker)}`} {...(bind ? bind(r.ticker) : {})}
              style={{ color: C.green, fontWeight: 600, textDecoration: 'none' }}>{r.ticker}</a>
            {' · '}<span style={{ color: C.muted }}>{r.label}</span>
            {r.reason ? <> — {r.reason}</> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * ⚠️ A <details>, NOT A TOGGLE, FOR THE REASON THE FEAR & GREED METHODOLOGY IS ONE: a useState
 * toggle starting closed renders NOTHING into the markup, so the limits would be invisible to
 * exactly the readers most likely to repeat a figure without them. Collapsed <details> content is
 * served, parsed and in the accessibility tree.
 */
function EvidenceLimits({ items }) {
  if (!items?.length) return null;
  const H = { fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, letterSpacing: '0.5px',
    margin: 0, fontWeight: 400, cursor: 'pointer' };
  return (
    <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
      padding: '16px 18px', marginTop: 16 }}>
      <details>
        <summary style={{ ...H, listStyle: 'revert' }}>
          <h2 style={{ ...H, display: 'inline' }}>{`WHAT THIS EVIDENCE DOES AND DOES NOT SAY (${items.length})`}</h2>
        </summary>
        <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 12.5, color: C.muted, lineHeight: 1.55, maxWidth: 800 }}>
          {items.map((n) => <li key={n.key} style={{ marginBottom: 7 }}>{n.text}</li>)}
        </ul>
      </details>
    </section>
  );
}

function SkeletonRow() {
  const bar = (w, h = 10) => (
    <span style={{ display: 'inline-block', width: w, height: h, borderRadius: 4, background: C.surface }} />
  );
  return (
    <div aria-hidden="true" style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: '14px 16px', background: C.white, border: `1px solid ${C.border}`, borderRadius: 10 }}>
      <span style={{ width: 30, height: 30, borderRadius: '50%', background: C.surface, flexShrink: 0 }} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>{bar(52, 13)}{bar(86, 13)}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{bar(120, 16)}{bar(108, 16)}{bar(96, 16)}</div>
      </div>
    </div>
  );
}

// ⚠️ initialBoard IS THE SERVER'S RENDER OF THIS PAGE, NOT A HINT. app/consensus/page.jsx reads
// the published evidence board from the cache at generation time and passes the same payload shape
// /api/consensus-board returns, so the board is IN the HTML before any JavaScript runs. A crawler
// measured 163 words here and not one ticker symbol; the board itself was always in the cache.
//
// Nothing about the gate changed: the route's own words are "First-party evidence intelligence is
// free for all visitors" (rows = full, lockedCount = 0, no auth() call anywhere in it), which is
// what makes one shared copy correct rather than a leak. See lib/rooms-server.mjs.
// Keep the board cache and canonical URL independent of the active view.
// Only public control keys travel. Results always use the recipient's own access.
function readBoardView(hash) {
  const p = new URLSearchParams(hash.slice(1));
  return {
    filter: FILTERS.find(x => x.key === p.get('filter'))?.key || 'all',
    sort: SORTS.find(x => x.key === p.get('sort'))?.key || 'default',
  };
}

function boardLink(origin, filter, sort) {
  const url = new URL('/consensus', origin);
  url.search = 'utm_source=reader&utm_medium=share&utm_campaign=pit_consensus';
  url.hash = new URLSearchParams({ filter, sort }).toString();
  return url.href;
}

function CopyBoardView({ filter, sort }) {
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState('');
  async function copy() {
    const link = boardLink(window.location.origin, filter, sort);
    try {
      await navigator.clipboard.writeText(link);
      setManual('');
      setMessage('Link copied');
    } catch {
      setManual(link);
      setMessage('Select and copy the link below');
    }
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 10 }}>
      <button type="button" onClick={copy}
        style={{ background: C.white, border: `1px solid ${C.green}`, borderRadius: 6, padding: '7px 12px', color: C.green, font: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
        Copy view link
      </button>
      <span role="status" style={{ fontSize: 12, color: C.muted }}>{message || 'Shares your filters and order. Results update with new filings.'}</span>
      {manual && <input readOnly value={manual} aria-label="View link" onFocus={e => e.target.select()} onClick={e => e.target.select()}
        style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: 8 }} />}
    </div>
  );
}

export default function ConsensusClient({ initialBoard = null }) {
  const [data, setData] = useState(initialBoard);
  // ⚠️ NOT `useState(true)` WHEN THE SERVER ALREADY ANSWERED. Starting in the loading state with a
  // full board in hand renders the skeleton over research that is already on screen.
  const [loading, setLoading] = useState(!initialBoard);
  // THREE OUTCOMES, KEPT APART. A load failure is not an empty board, and a degraded evidence
  // system is not "nothing happened".
  const [loadError, setLoadError] = useState(false);
  const [degraded, setDegraded] = useState(false);
  const [reloadAt, setReloadAt] = useState(0);
  // ⚠️ ONE HOVER OWNER FOR THE WHOLE BOARD — one open timer, one popup, one implementation, as
  // every other surface does it. Consensus asks for a YEAR rather than the usual 3M: these are
  // research cards about a company's situation, and a quarter is too short to see the shape.
  const { hover, bind } = useTickerHover();
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('default');
  const controls = useRef(null);
  useEffect(() => {
    function restore() {
      const hash = window.location.hash;
      if (hash && !hash.startsWith('#filter=')) return;
      const view = readBoardView(hash);
      setFilter(view.filter);
      setSort(view.sort);
      if (hash) controls.current?.scrollIntoView({ block: 'start' });
    }
    restore();
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, []);

  // ⚠️ THE FIRST RUN MUST NOT RE-ENTER THE LOADING STATE, OR THE SERVER RENDER FLASHES AWAY.
  // This effect refreshes the board on mount and on every manual reload, and it used to announce
  // that by setting loading unconditionally. With server-rendered rows on screen that turns a
  // populated board into a skeleton for the length of one fetch — the reader watches the research
  // disappear and come back. Only the first run is special-cased: a reload the user asked for
  // still shows that it is working.
  // ⚠️ THE 13F QUARTER'S COMPLETENESS, FETCHED SEPARATELY AND DELIBERATELY. Half the rows on this
  // board rest partly on institutional evidence, and while a quarter is still arriving those counts
  // describe the managers who have reported — not institutions. Its own request, so a failure here
  // cannot take the board down; and if it fails the board simply has no notice, never a false one.
  const [coverage, setCoverage] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/institutions/coverage')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setCoverage(j); })
      .catch(() => { /* a missing disclosure is not a broken board */ });
    return () => { alive = false; };
  }, []);

  const serverRendered = useRef(!!initialBoard);
  useEffect(() => {
    let alive = true;
    /**
     * ⚠️ THE SERVER'S BOARD IS NOT REFETCHED, AND THE OLD BEHAVIOUR DOWNLOADED IT TWICE.
     *
     * Measured on production at 34c18ba4, a Pixel 7 at 4× CPU throttle: the document arrives in
     * 145.8 kB on the wire and 2,254.9 kB decoded, of which 1,348.2 kB is this very board
     * serialized as props for hydration — and then this effect fetched the same board again,
     * 1,201.6 kB decoded. Every visitor paid for the board twice: two parses, two allocations and a
     * second full render of 139 cards, on a load that already spent 1,658 ms in long tasks.
     *
     * It is redundant rather than merely expensive. This component reads exactly four fields of the
     * object — rows, universe, builtAt and lockedCount — and readConsensusRoom supplies all four
     * through THE SAME projection the route applies, so the refetch could not return anything this
     * page renders differently. The board is identical for every tier as well: /api/consensus-board
     * says so in its own comment and hard-codes lockedCount to 0, so no entitlement differs between
     * the two copies either.
     *
     * ⚠️ AND IT STILL FETCHES WHEN THE SERVER HAD NOTHING. A null board is the case the fetch exists
     * for, and the three outcomes this component keeps apart — degraded, empty, failed to load — are
     * only reachable through it. The manual reload path (reloadAt) also still fetches, because a
     * reader asking for a refresh is asking to go past the page's 300-second window.
     *
     * Freshness is unchanged in substance: this page is ISR at 300 seconds and prints builtAt, so
     * the board on screen is dated and at most one window behind, which is the contract every other
     * room on this site already serves under.
     */
    if (serverRendered.current) { serverRendered.current = false; return () => { alive = false; }; }
    setLoading(true);
    (async () => {
      try {
        // ⚠️ `view=board` IS THE FIELDS THIS PAGE READS, AND NOTHING ELSE. The unprojected response
        // carried 2.62 MB for 178 rows, of which _significant (426 KB, read only by the homepage
        // module), _consensusFamilies (361 KB, a build input to whyThisIsHere), evidence_layer,
        // reaction_layer, join_layer and consensusV1 are read by nothing that renders here —
        // 1.05 MB of parse and allocation on a phone, for fields no pixel depends on. The stored
        // board still carries all of them; see lib/consensus/board-projection.mjs.
        const r = await fetch('/api/consensus-board?view=board', { cache: 'no-store' });
        const j = await r.json().catch(() => null);
        if (!alive) return;
        if (r.status === 503 && j?.status === 'degraded') { setDegraded(true); setData(null); setLoadError(false); }
        else if (!r.ok) { setLoadError(true); setData(null); setDegraded(false); }
        else { setData(j); setLoadError(false); setDegraded(false); }
      } catch { if (alive) { setLoadError(true); setData(null); setDegraded(false); } }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [reloadAt]);

  const all = data?.rows || [];
  const locked = data?.lockedCount || 0;

  // Filtering and ordering are both over the canonical object. The server already ordered by
  // research priority; these only re-cut that, never re-interpret it.
  // Filtering is over the canonical SETUP object. The server already ordered by research
  // relevance; these controls only re-cut that ordering, never re-interpret the evidence.
  let list = filterSetups(all, filter);
  if (sort === 'coverage') {
    list = [...list].sort((x, y) => ((y.canonical?.coverage?.active || 0) - (x.canonical?.coverage?.active || 0))
      || x.ticker.localeCompare(y.ticker));
  } else if (sort === 'confidence') {
    list = [...list].sort((x, y) => ((CONF_RANK[y.canonical?.confidence] || 0) - (CONF_RANK[x.canonical?.confidence] || 0))
      || x.ticker.localeCompare(y.ticker));
  }
  const counts = Object.fromEntries(FILTERS.map((x) => [x.key, filterSetups(all, x.key).length]));
  // ⚠️ SCOPE, FROM COMPUTED VALUES ONLY. "Positive 46" invites the reading "there are 46 positive
  // stocks in the market", which is false — it is 46 that currently MEET the evidence criteria.
  // Both numbers come from the materialised board; neither is hardcoded.
  // ⚠️ THROUGH scopeLine, WHICH REFUSES A DENOMINATOR BELOW ITS OWN NUMERATOR. Measured on
  // production: this line published "183 current setups from 156 eligible US stocks" — more setups
  // than the universe they are drawn from, which is impossible on its face and was the first thing
  // under the heading. The denominator was filtered on the one copy of the asset type that
  // heatmap-universe.mjs documents as stale; fixed at the source in setup-board.js (156 -> 3,672),
  // and refused here as well so the impossibility cannot be published again whatever produces it.
  const scope = scopeLine(all.length, data?.universe);

  // The accounting, from the same board the cards render from. Null when there is no board, so a
  // failed read never becomes the finding "no evidence".
  const brief = consensusBriefing(data);
  // The insider-and-institution pair, from the same board, by the same five rules. Null when there
  // is no board, so a failed read never becomes the finding "nothing agrees".
  const crossSource = crossSourceAccumulation(data);

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active="Pit Consensus" />
      <div style={{ maxWidth: 860, margin: '22px auto', padding: '0 20px 48px' }}>
        <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 30, fontWeight: 600, color: C.ink, margin: '0 0 2px' }}>Pit Consensus</h1>
        <p style={{ fontSize: 13, color: C.muted, margin: '0 0 16px', fontWeight: 300, maxWidth: 640 }}>
          Companies where the public evidence currently forms a question worth investigating — a
          fresh filing, historically unusual insider activity, or price moving against the
          disclosures. Evidence accounting, not a prediction.
        </p>

        {/* ⚠️ ABOVE THE BOARD, NOT UNDER IT. A reader who meets the caveat after the rows has
            already formed an impression — the same placement rule the ticker page follows. */}
        {coverage?.notice && (
          <div style={{ background: '#fdf6e3', border: `1px solid ${C.border}`, borderRadius: 8,
            padding: '8px 12px', fontSize: 11, color: '#6b5312', lineHeight: 1.5, marginBottom: 14 }}>
            {coverage.notice}
          </div>
        )}

        {/* ⚠️ IN FRONT OF THE BOARD, NOT UNDER IT. A reader who meets the accounting after 183 cards
            has already formed an impression from whichever card happened to be first — the same
            placement rule the coverage notice above follows. */}
        <EvidenceBriefing brief={brief} />

        {/* ⚠️ DIRECTLY UNDER THE ACCOUNTING, AND ABOVE THE CONTROLS. This is the answer the
            page title now promises, so it cannot sit below ninety-six cards and a filter bar. */}
        <CrossSource x={crossSource} bind={bind} />

        {/* DISCOVERY CONTROLS. Every filter maps to canonical states, so a filter can never show a
            row whose own label contradicts it. None of these ranks securities by expected return. */}
        {!loading && !loadError && !degraded && all.length > 0 && (
          <div ref={controls} style={{ marginBottom: 14, scrollMarginTop: 110 }}>
          {/* ⚠️ ONE LINE, NOT A METHODOLOGY ESSAY. It exists to stop "Positive 50" being read as
              "there are 50 positive stocks in the market", and to say the evidence windows are
              source-specific rather than one arbitrary lookback. Both numbers are computed. */}
          {scope && <div style={{ fontSize: 10.5, color: C.dim, marginBottom: 8 }}>{scope}</div>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {FILTERS.filter((x) => x.key === 'all' || x.key === filter || counts[x.key] > 0).map((x) => (
              <button key={x.key} type="button" aria-pressed={filter === x.key} onClick={() => setFilter(x.key)}
                style={{
                  fontSize: 11, fontWeight: filter === x.key ? 700 : 500, cursor: 'pointer',
                  padding: '4px 10px', borderRadius: 999, fontFamily: 'inherit',
                  border: `1px solid ${filter === x.key ? C.green : C.border}`,
                  background: filter === x.key ? C.greenLight : C.white,
                  color: filter === x.key ? C.green : C.muted,
                }}>
                {x.label}{x.key !== 'all' ? ` ${counts[x.key]}` : ''}
              </button>
            ))}
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 10.5, color: C.dim }}>Order</span>
              <select value={sort} onChange={(e) => setSort(e.target.value)}
                style={{ fontSize: 11, padding: '3px 6px', borderRadius: 5, border: `1px solid ${C.border}`, background: C.white, color: C.text, fontFamily: 'inherit' }}>
                {SORTS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
              </select>
            </span>
          </div>
          <CopyBoardView key={filter + sort} filter={filter} sort={sort} />
          </div>
        )}

        {loadError && !loading ? (
          <ErrorState
            title="Couldn't load Pit Consensus"
            message="The board didn't come back. This is a loading problem, not an empty board."
            onRetry={() => setReloadAt((n) => n + 1)}
          />
        ) : degraded && !loading ? (
          // DEGRADED IS NOT EMPTY. Saying "no evidence" here would be a claim about the market.
          <ErrorState
            title="Evidence board unavailable"
            message="The evidence board could not be read. This is not a statement that there is no evidence — it means we cannot show it right now."
            onRetry={() => setReloadAt((n) => n + 1)}
          />
        ) : loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} aria-busy="true" aria-live="polite">
            <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>
              Loading the evidence board
            </span>
            {Array.from({ length: 5 }, (_, i) => <SkeletonRow key={i} />)}
          </div>
        /* ⚠️ "NOTHING HERE" AND "LOCKED" ARE DIFFERENT ANSWERS. Pit Consensus is Pro-only, so a
           non-Pro viewer now receives zero rows with a locked count — and this branch would have
           told them the board is empty, which is false and is the one message that would stop them
           ever upgrading. An empty board is only empty when nothing is locked either. */
        ) : (list.length === 0 && locked === 0) ? (
          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, padding: '40px 20px', textAlign: 'center', color: C.muted, fontSize: 13 }}>
            {all.length === 0
              ? 'No company currently has an active evidence setup. Evidence exists for many tickers — none of it is currently a reason to investigate.'
              : 'No company currently has that setup.'}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {list.map((r) => <SetupCard key={r.ticker} row={r} bindTicker={bind} />)}

            {locked > 0 && (
              <div style={{ position: 'relative', marginTop: 2 }}>
                <div style={{ filter: 'blur(5px)', pointerEvents: 'none', display: 'flex', flexDirection: 'column', gap: 10 }} aria-hidden="true">
                  {Array.from({ length: Math.min(locked, 4) }).map((_, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px', background: C.white, border: `1px solid ${C.border}`, borderRadius: 10 }}>
                      <div style={{ width: 30, height: 30, borderRadius: '50%', background: C.surface2 }} />
                      <div style={{ flex: 1 }}><div style={{ height: 12, width: '40%', background: C.surface2, borderRadius: 4, marginBottom: 8 }} /><div style={{ height: 10, width: '70%', background: C.surface2, borderRadius: 4 }} /></div>
                    </div>
                  ))}
                </div>
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ background: C.white, border: `1px solid ${C.greenBorder}`, borderRadius: 10, padding: '20px 26px', textAlign: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: C.ink, marginBottom: 6 }}>🔒 {locked} more {locked === 1 ? 'name' : 'names'}</div>
                    <div style={{ fontSize: 12.5, color: C.muted, marginBottom: 14 }}>See the full evidence board with Pro.</div>
                    <button onClick={() => startCheckout()} style={{ background: C.green, color: '#fff', border: 'none', borderRadius: 6, padding: '10px 22px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" }}>Go ad-free · $9.99/month</button>
                    <PlanTerms interval="monthly" />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ⚠️ BELOW THE BOARD BECAUSE THEY ARE DETAIL, NOT FRAMING. The counts belong in front of the
            rows; the named disagreements, the new disclosures and the limits are what a reader comes
            back down to. All three are server-rendered and all three carry real dates and real links
            to the company's own page. */}
        <Disagreements rows={brief?.conflicts?.slice(0, 10)} bind={bind} />
        <NewlyDisclosed rows={brief?.fresh?.slice(0, 12)} bind={bind} />
        <EvidenceLimits items={evidenceLimits()} />

        <div style={{ marginTop: 16, fontSize: 11, color: C.dim, lineHeight: 1.5 }}>
          Families: insider Form 4, institutional 13F, congressional STOCK Act disclosures, and SEC
          catalysts. Every family is dated by when the information became PUBLIC — a congressional
          trade by its disclosure, a 13F by its filing, not by when the trade or quarter happened.
          A family with no qualifying evidence is shown as inactive, never as neutral evidence.
          Ordering is research priority, not a performance ranking. Evidence accounting, not
          investment advice.
          {data?.builtAt && <> · Built {new Date(data.builtAt).toLocaleString('en-US', { timeZone: 'America/New_York' })} ET</>}
        </div>
      </div>
      {/* ⚠️ OUTSIDE EVERY CARD. A popup rendered inside a card would be clipped by that card;
          fixed positioning plus a top-level mount is what the other four hover surfaces rely on. */}
      <TickerHoverPreview hover={hover} {...PREVIEW_1Y} />

      <Footer />
    </div>
  );
}
