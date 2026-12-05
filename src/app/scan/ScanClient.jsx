'use client';

// PIT SCAN — the standalone page.
//
// The boards have existed and been reachable only from a Terminal panel. A trader will not dig for
// a panel, so this puts all three on one page. It is an ARRANGEMENT, not a second product: the same
// /api/scan-board, the same ScanBoard component, the same compact row. Forking the row design would
// give us two things to keep in step and, eventually, two different answers.
//
// ⚠️ THE FEED STATE IS STATED ONCE AT THE TOP AND AGAIN ON EVERY ROW. Realtime is not entitled, so
// what these boards show is the last completed session. A page headed "what is moving right now"
// that quietly showed yesterday's move would be the one failure this scanner was built to refuse.

import { Fragment, useState } from 'react';
import { C, BrandStyles, TopNav, Footer } from '../../lib/cp-shared';
import { NO_ADS } from '../../lib/adsense.mjs';
import AdSlot from '../../components/ads/AdSlot';
import { ScanBoard, FeedBanner, BOARD_TABS, useScanBoards } from '../../components/scan/ScanBoardRows';
import CrossSourceBoards from '../../components/scan/CrossSourceBoards';
// The session accounting: pure functions over the SAME boards these rows render from, so the
// briefing and the boards cannot disagree about what is on them. lib/evidence-briefing.mjs.
import { scanBriefing, evidenceLimits, isoDay } from '../../lib/evidence-briefing.mjs';

// ⚠️ A THIN WRAPPER, NOT A SECOND SCAN. Pit Scan's home is the Terminal panel; this page exists so
// the boards are linkable and readable full-width. It imports the same boards, the same banner and
// the same compact row — there is no second Scan UI to keep in step.

/**
 * ── THE SESSION BRIEFING ────────────────────────────────────────────────────
 *
 * ⚠️ 2,948 WORDS, 44 TICKER LINKS, ZERO <time> AND ZERO h2. That was this page measured as
 * Googlebot: three boards and six cross-source views, all of them real research, none of it
 * accounted for and none of it dated in a form a machine can read. The banner says LAST CLOSE and
 * every row repeats it, which is honest about the BASIS and silent about WHICH session — and "last
 * close" cannot distinguish today's close from one two sessions old.
 *
 * Every number here is counted from the boards in hand. See lib/evidence-briefing.mjs.
 */
function SessionBriefing({ brief }) {
  if (!brief) return null;
  const H = { fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, letterSpacing: '0.5px',
    margin: '0 0 8px', fontWeight: 400 };
  return (
    <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
      padding: '16px 18px', marginBottom: 16 }} {...NO_ADS}>
      <h2 style={H}>WHAT THIS SESSION SHOWS</h2>
      {brief.asOf ? (
        <div style={{ fontSize: 11.5, color: C.dim, marginBottom: 8 }}>
          Built <time dateTime={brief.asOf}>{isoDay(brief.asOf)}</time> from the last completed
          session. Each board states its own basis on every row.
        </div>
      ) : null}
      {brief.sentences.map((s, i) => (
        <p key={i} style={{ fontSize: 13, lineHeight: 1.55, color: C.ink, margin: '0 0 8px', maxWidth: 760 }}>{s}</p>
      ))}
      {/* ⚠️ THE CROSS-SOURCE COUNTS AS A TABLE, because "matched 18 of 183 considered" is a
          calibration and a prose list of six of them is unreadable. The denominator travels with
          every numerator: a view that matched six names out of six considered and one that matched
          six out of 183 are not the same finding. */}
      {brief.views.length ? (
        <div style={{ overflowX: 'auto', marginTop: 6 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 620 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', fontSize: 10, color: C.dim, fontWeight: 400, letterSpacing: '0.4px', padding: '0 10px 6px 0', borderBottom: `1px solid ${C.border}` }}>CROSS-SOURCE VIEW</th>
                <th style={{ textAlign: 'left', fontSize: 10, color: C.dim, fontWeight: 400, letterSpacing: '0.4px', padding: '0 10px 6px 0', borderBottom: `1px solid ${C.border}` }}>MATCHED</th>
                <th style={{ textAlign: 'left', fontSize: 10, color: C.dim, fontWeight: 400, letterSpacing: '0.4px', padding: '0 10px 6px 0', borderBottom: `1px solid ${C.border}` }}>CONSIDERED</th>
                <th style={{ textAlign: 'left', fontSize: 10, color: C.dim, fontWeight: 400, letterSpacing: '0.4px', padding: '0 0 6px 0', borderBottom: `1px solid ${C.border}` }}>LEADING NAME</th>
              </tr>
            </thead>
            <tbody>
              {brief.views.map((v) => (
                <tr key={v.key}>
                  <td style={{ fontSize: 12.5, color: C.ink, padding: '6px 10px 6px 0', borderBottom: `1px solid ${C.border}` }}>{v.label}</td>
                  <td style={{ fontSize: 12.5, color: C.ink, padding: '6px 10px 6px 0', borderBottom: `1px solid ${C.border}` }}>{v.matched ?? '—'}</td>
                  <td style={{ fontSize: 12.5, color: C.muted, padding: '6px 10px 6px 0', borderBottom: `1px solid ${C.border}` }}>{v.considered ?? '—'}</td>
                  <td style={{ fontSize: 12.5, padding: '6px 0', borderBottom: `1px solid ${C.border}` }}>
                    {v.lead?.ticker ? (
                      <a href={`/ticker/${encodeURIComponent(v.lead.ticker)}`}
                        style={{ color: C.green, fontWeight: 600, textDecoration: 'none' }}>{v.lead.ticker}</a>
                    ) : <span style={{ color: C.dim }}>none</span>}
                    {v.lead?.stateLabel ? <span style={{ color: C.muted }}>{' · '}{v.lead.stateLabel}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

/**
 * ⚠️ A <details>, NOT A TOGGLE. A useState toggle starting closed renders nothing into the markup,
 * so the limits would be invisible to exactly the readers most likely to repeat a figure without
 * them. Collapsed <details> content is served, parsed and in the accessibility tree.
 */
function EvidenceLimits({ items }) {
  if (!items?.length) return null;
  const H = { fontFamily: "'DM Sans',sans-serif", fontSize: 11, color: C.dim, letterSpacing: '0.5px',
    margin: 0, fontWeight: 400, cursor: 'pointer' };
  return (
    <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
      padding: '16px 18px', marginTop: 20 }} {...NO_ADS}>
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

export default function ScanClient({ initialBoards = null, initialCrossSource = null }) {
  // Whichever board answers first sets the banner; they all read the same feed.
  const [freshness, setFreshness] = useState(null);
  // ⚠️ ONE REQUEST FOR ALL THREE. This page stacks the boards, so it used to make three requests
  // that each resolved the entitlement, read the published board and fetched the same hundred
  // quotes. They are three views of one dataset and they now arrive as one.
  const { boards, error, loading, locked, retry } = useScanBoards({ initial: initialBoards?.boards ?? null });

  // ⚠️ FROM THE HOOK'S BOARDS, NOT FROM THE PROP, AND THEY ARE THE SAME OBJECT ON THE FIRST RENDER.
  // useScanBoards is seeded with initialBoards, so the server render and the first client render
  // compute this from identical input — no hydration mismatch — and an entitled reader's own
  // refresh updates the accounting along with the rows it accounts for.
  //
  // The cross-source half comes from the server copy: CrossSourceBoards owns its own fetch and its
  // counts move on a five-minute cadence, so a stale matched/considered pair is not a thing a reader
  // can be misled by. Both halves are null-safe; the briefing returns null rather than inventing a
  // session when neither read landed.
  const brief = scanBriefing({
    boards, crossSource: initialCrossSource,
    tabs: BOARD_TABS.map((b) => ({ key: b.key, label: b.label })),
  });

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active="Scan" />

      <div style={{ maxWidth: 900, margin: '22px auto', padding: '0 20px 48px' }}>
        <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 30, fontWeight: 600,
          color: C.ink, margin: '0 0 2px' }}>Pit Scan</h1>
        <p style={{ fontSize: 13, color: C.muted, margin: '0 0 10px', fontWeight: 300, maxWidth: 640 }}>
          What is moving, and what the public evidence says about it. Pit Consensus answers what the
          evidence means; this answers what price is doing about it.
        </p>
        {/* ⚠️ A REAL ANCHOR, BECAUSE THE FILINGS THIS PAGE REASONS ABOUT HAVE A PAGE OF THEIR OWN
            NOW AND THE TWO ARE DIFFERENT QUESTIONS. This page sets disclosures against price;
            /filings/material-8k answers "what was disclosed" with no price in it at all. Linking
            it here is also what stops it shipping as the orphan /insiders/cluster-buys was. */}
        <p style={{ fontSize: 12, color: C.muted, margin: '0 0 14px', fontWeight: 300 }}>
          <a href="/filings/material-8k" style={{ color: C.green, textDecoration: 'none' }}>
            Material SEC 8-K filings →
          </a>
          <span style={{ color: C.dim }}>
            {' '}&mdash; what companies disclosed on the latest filing day, by category, with no price attached.
          </span>
        </p>

        <FeedBanner freshness={freshness} />

        {/* ⚠️ IN FRONT OF THE BOARDS. A reader who meets the accounting after three ranked lists has
            already taken the first row as the finding. */}
        <SessionBriefing brief={brief} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
          {BOARD_TABS.map((b, bi) => (
            <Fragment key={b.key}>
              {/* ⚠️ ADVERTISING GOES BETWEEN COMPLETE BOARDS, NEVER INSIDE ONE. Each board is a
                  self-contained piece of research — a ranked list with its own freshness and its own
                  explanation of an empty result — so an ad dropped into the middle of it breaks a
                  claim in half. Between boards there is no claim to interrupt.
                  Rendered only from the second board on, so the page never opens with an ad. */}
              {bi > 0 && bi % 2 === 0 && <AdSlot placement="inContent" minHeight={100} />}
              {/* ⚠️ data-cp-noads: everything below here is research and must never host an ad.
                  See NO_ADS in lib/adsense.mjs — the attribute is the stable selector the AdSense
                  excluded-area rule targets, because these components carry no layout classes. */}
              <section {...NO_ADS}>
                <div style={{ marginBottom: 8 }}>
                  {/* ⚠️ AN h2, NOT A STYLED div. Three boards, three labels, and a crawler could see no
                      structure at all on a page of ranked research. margin and fontWeight are
                      explicit so the heading looks exactly like the div it replaces. */}
                  <h2 style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.6px', color: C.ink, margin: 0 }}>
                    {b.label.toUpperCase()}
                  </h2>
                  <div style={{ fontSize: 11.5, color: C.muted, marginTop: 2 }}>{b.blurb}</div>
                </div>
                {/* An empty board renders as an empty board with its own explanation — never hidden,
                    and never padded with rows that do not qualify. Divergence is deliberately tight. */}
                <ScanBoard board={b.key} data={boards?.[b.key] || null} loading={loading}
                  errorText={error} locked={locked} onRetry={retry}
                  onState={(j) => { if (j?.freshness) setFreshness(j.freshness); }} />
              </section>
            </Fragment>
          ))}
        </div>

        {/* ⚠️ A SEPARATE SECTION, NOT A FOURTH TAB. The three boards above answer a question about
            PRICE and share a row built around a quote; these answer a question about EVIDENCE and
            their rows have to name which sources contributed, which disagreed and which said
            nothing. One row shape serving both questions is how a master score gets invented.
            It is below the price boards because "what is moving" is why a trader opens this page. */}
        <div style={{ marginTop: 26 }} {...NO_ADS}>
          <CrossSourceBoards initial={initialCrossSource} />
        </div>

        <EvidenceLimits items={evidenceLimits()} />

        <div style={{ marginTop: 26, fontSize: 10.5, color: C.dim, lineHeight: 1.6 }}>
          Evidence accounting, not a prediction. No score, no target, no recommendation. Intraday
          relative volume is unavailable on the current market-data entitlement and is omitted rather
          than estimated; the cross-source views above use completed-session volume against its
          30-session average, from our own licensed daily data, with the session printed.
        </div>
      </div>

      <Footer />
    </div>
  );
}
