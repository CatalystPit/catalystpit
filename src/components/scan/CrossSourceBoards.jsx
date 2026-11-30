'use client';

// PIT SCAN — CROSS-SOURCE VIEWS, rendered.
//
// Six screens over the same published evidence board, answering the question the three price boards
// cannot: which stocks have MORE THAN ONE independent kind of disclosure saying something, and do
// those sources agree with each other?
//
// ── WHAT EVERY ROW HAS TO CARRY, AND WHY ────────────────────────────────────
//
//   WHICH SOURCES      a result that says "agreement" without naming the families is an opinion.
//                      Both sides are named, always, with their own state.
//   WHAT IS MISSING    a family that filed nothing is printed as a gap with the engine's reason.
//                      Leaving it out lets a reader assume it was checked and agreed.
//   TWO CLOCKS         a congressional trade is disclosed up to 45 days after it happens and a 13F
//                      position is a quarter old before anyone sees it. Where the family holds both
//                      dates and they differ, both are printed.
//   PRIMARY SOURCES    the newest filing of each kind, linked. The promise of this product is that
//                      the reader can go and check.
//
// ⚠️ NO SCORE AND NO RANK NUMBER ON THE ROW. The ordering is discovery prioritisation — most
// independent sources first — and nothing here is fitted against returns. Printing a position
// number would read as a league table of expected performance.

import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { C, TickerLogo } from '../../lib/cp-shared';
import { CROSS_VIEWS, UNUSUAL_RELVOL } from '../../lib/scan/cross-source.mjs';

const STATE_TONE = {
  POSITIVE_ALIGNMENT: C.green,
  POSITIVE_LEAN_WITH_CONFLICT: C.green,
  NEGATIVE_ALIGNMENT: C.red,
  NEGATIVE_LEAN_WITH_CONFLICT: C.red,
  BALANCED_CONFLICT: C.warnFg,
  MIXED: C.muted,
  SINGLE_SOURCE: C.muted,
  NO_EVIDENCE: C.dim,
};
const FAM_TONE = { POSITIVE: C.green, NEGATIVE: C.red, MIXED: C.muted, INACTIVE: C.dim };
const TREND_WORD = { NEW: 'new', STRENGTHENING: 'strengthening', WEAKENING: 'fading' };

const day = (d) => {
  if (!d) return null;
  const t = new Date(String(d).length <= 10 ? `${d}T00:00:00Z` : d);
  return Number.isNaN(t.getTime()) ? null
    : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

function Chip({ label, state, trend, title }) {
  return (
    <span title={title || undefined} style={{
      fontSize: 10.5, padding: '2px 7px', borderRadius: 999, whiteSpace: 'nowrap',
      background: C.surface, border: `1px solid ${C.border}`, color: C.text,
    }}>
      <b style={{ color: FAM_TONE[state] || C.text, fontWeight: 700 }}>{label}</b>
      {trend && TREND_WORD[trend] ? ` · ${TREND_WORD[trend]}` : ''}
    </span>
  );
}

function Row({ r }) {
  const tone = STATE_TONE[r.state] || C.muted;
  const unusual = r.relVol != null && r.relVol >= UNUSUAL_RELVOL;
  return (
    <div style={{ padding: '10px 0', borderTop: `1px solid ${C.surface}` }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <TickerLogo symbol={r.ticker} size={24} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <a href={r.evidenceUrl} className="cp-tkr"
              style={{ fontSize: 14, fontWeight: 800, color: C.ink, textDecoration: 'none' }}>{r.ticker}</a>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: tone }}>{r.stateLabel}</span>
            <span style={{ fontSize: 10.5, color: C.muted }}>
              {r.activeFamilies} of {r.totalFamilies} sources · {r.confidence} confidence
            </span>
            {/* ⚠️ VOLUME CARRIES ITS OWN SESSION. Of 157 board tickers, eleven had no candle for the
                last completed session and one was seven weeks old; a 13.8x reading from three weeks
                ago printed as today's volume would be a fabrication by omission. */}
            {r.relVol != null && (
              <span style={{ fontSize: 10.5, color: unusual ? C.ink : C.muted, fontWeight: unusual ? 700 : 400 }}>
                {r.relVol.toFixed(1)}× avg volume{r.relVolSession ? ` · ${day(r.relVolSession)}` : ''}
              </span>
            )}
          </div>

          <div style={{ fontSize: 12, color: C.text, marginTop: 4, lineHeight: 1.45 }}>{r.reason}</div>

          {/* WHICH SOURCES — named, with their own direction, and the disagreement kept visible. */}
          <div style={{ display: 'flex', gap: 5, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {r.agree.map((f) => <Chip key={f.family} label={f.label} state={f.state} trend={f.trend} title={f.reason} />)}
            {r.disagree.length > 0 && (
              <>
                <span style={{ fontSize: 10, color: C.conflictAccent, fontWeight: 700 }}>vs</span>
                {r.disagree.map((f) => <Chip key={f.family} label={f.label} state={f.state} trend={f.trend} title={f.reason} />)}
              </>
            )}
            {r.agree.length === 0 && r.disagree.length === 0
              && r.mixed.map((f) => <Chip key={f.family} label={f.label} state={f.state} trend={f.trend} title={f.reason} />)}
          </div>

          {/* ⚠️ MISSING IS PRINTED, NOT IMPLIED. "Congress: no disclosures in window" and "Congress
              sold" are different facts, and only one of them is ours to state. */}
          {r.gaps.length > 0 && (
            <div style={{ fontSize: 10.5, color: C.dim, marginTop: 5, lineHeight: 1.45 }}>
              No current evidence from {r.gaps.map((g) => g.label).join(', ')} — an absence of filings,
              not a view about the company.
            </div>
          )}

          {/* BOTH CLOCKS. */}
          {r.clocks.length > 0 && (
            <div style={{ fontSize: 10.5, color: C.dim, marginTop: 4, lineHeight: 1.45 }}>
              {r.clocks.map((c) => (
                <div key={c.family}>
                  {c.label}: {c.family === 'institutions' ? 'position as of' : 'traded'} {day(c.event)}
                  {' · disclosed '}{day(c.disclosed)}
                </div>
              ))}
            </div>
          )}

          {/* ⚠️ THE 13F GAP TRAVELS WITH THE ROW THAT USES 13F. */}
          {r.institutionsCoverage?.notYetReported > 0 && (
            <div style={{ fontSize: 10.5, color: C.dim, marginTop: 4, lineHeight: 1.45 }}>
              Counted among {r.institutionsCoverage.comparableManagers?.toLocaleString('en-US')} managers who
              reported for both quarters. {r.institutionsCoverage.notYetReported.toLocaleString('en-US')} more
              held this position last quarter and have not reported yet — they are not counted as sellers.
            </div>
          )}

          <div style={{ display: 'flex', gap: 12, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <a href={r.evidenceUrl} style={{ fontSize: 10.5, fontWeight: 700, color: C.green, textDecoration: 'none' }}>
              Open evidence →
            </a>
            {r.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer"
                style={{ fontSize: 10.5, color: C.muted, textDecoration: 'underline' }}>{l.label} at SEC ↗</a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CrossSourceBoards({ initial = null }) {
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const [view, setView] = useState(CROSS_VIEWS[0].id);
  // ⚠️ NOT `loading: true` WHEN THE SERVER ALREADY ANSWERED. Starting in the loading state with a
  // server-rendered payload in hand makes the section flash "Reading the evidence board…" over
  // content that is already on screen — and a crawler that runs no JavaScript sees the rows either
  // way. Same rule ConsensusClient follows for its own server-rendered board.
  const [state, setState] = useState({ loading: !initial, error: null, data: initial, coverage: null });

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch('/api/scan/cross-source?limit=15').then((r) => (r.ok ? r.json() : r.json().then((j) => Promise.reject(new Error(j.message || 'unavailable'))))),
      // The 13F coverage disclosure is its own request: if it fails, the views must still render.
      fetch('/api/institutions/coverage').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([d, cov]) => { if (alive) setState({ loading: false, error: null, data: d, coverage: cov }); })
      // ⚠️ A FAILED REFRESH MUST NOT THROW AWAY A GOOD SERVER-RENDERED BOARD. Replacing `data` with
      // null here would turn rows that are already correct and on screen into an error message,
      // because a later request failed — the reader loses research they already had. The refresh
      // only ever REPLACES the payload; it never empties it.
      .catch((e) => {
        if (alive) setState((s) => (s.data
          ? { ...s, loading: false }
          : { loading: false, error: String(e.message || e), data: null, coverage: null }));
      });
    return () => { alive = false; };
  }, []);

  const { loading, error, data, coverage } = state;
  const current = data?.views?.[view] || null;
  const meta = CROSS_VIEWS.find((v) => v.id === view);

  return (
    <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' }}>
      <div style={{ padding: '10px 14px', borderBottom: `1px solid ${C.border}`, background: C.surface }}>
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.6px', color: C.ink }}>CROSS-SOURCE EVIDENCE</div>
        <div style={{ fontSize: 11, color: C.muted, marginTop: 2, lineHeight: 1.45 }}>
          Where several independent kinds of disclosure are saying something about the same stock — and
          whether they agree. Agreement is counted across sources: several filings from one source are
          one source, not several.
        </div>
      </div>

      {/* ⚠️ ABOVE THE RESULTS. A reader who meets the 13F caveat after the numbers has already
          formed an impression — the same rule the ticker page follows. */}
      {coverage?.notice && (
        <div style={{ padding: '8px 14px', background: '#fdf6e3', borderBottom: `1px solid ${C.border}`,
          fontSize: 10.5, color: '#6b5312', lineHeight: 1.5 }}>
          {coverage.notice}
        </div>
      )}

      <div style={{ padding: '10px 14px' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {CROSS_VIEWS.map((v) => {
            const on = v.id === view;
            const n = data?.views?.[v.id]?.matched;
            return (
              <button key={v.id} type="button" onClick={() => setView(v.id)} className="cp-tap-pill"
                style={{ fontSize: 11, fontWeight: on ? 700 : 500, cursor: 'pointer', padding: '4px 10px',
                  borderRadius: 999, fontFamily: 'inherit', border: `1px solid ${on ? C.green : C.border}`,
                  background: on ? C.greenLight : C.white, color: on ? C.green : C.muted }}>
                {v.label}{Number.isFinite(n) ? ` ${n}` : ''}
              </button>
            );
          })}
        </div>

        <div style={{ fontSize: 10.5, color: C.muted, lineHeight: 1.5, marginBottom: 6 }}>{meta?.blurb}</div>

        {loading && <div style={{ fontSize: 11.5, color: C.dim, padding: '10px 0' }}>Reading the evidence board…</div>}

        {/* ⚠️ A FAULT IS NOT AN EMPTY BOARD, and it says which it is. */}
        {error && (
          <div style={{ fontSize: 11.5, color: C.dim, padding: '10px 0', lineHeight: 1.5 }}>
            {error} This is a fault on our side, not an absence of activity.
          </div>
        )}

        {!loading && !error && current && (
          current.rows.length === 0 ? (
            <div style={{ fontSize: 11.5, color: C.dim, padding: '10px 0', lineHeight: 1.5 }}>
              No stock on the current evidence board meets this condition. The board itself is
              {' '}{current.considered} names; this is an empty result, not a missing one.
            </div>
          ) : (
            <>
              {current.rows.map((r) => <Row key={r.ticker} r={r} />)}
              {current.matched > current.rows.length && (
                <div style={{ fontSize: 10.5, color: C.dim, marginTop: 8 }}>
                  Showing {current.rows.length} of {current.matched} matching names.
                </div>
              )}
            </>
          )
        )}

        {/* ⚠️ IT GATES NOTHING, AND IT SITS AFTER THE RESEARCH. Every name, every source and every
            filing above stays free and signed out. What an account buys is being TOLD when the next
            disclosure lands on one of these names, which is a different product from reading the
            ones already on the screen — and this is the first moment that offer means anything. An
            upsell above the list would be asking for a signup in exchange for nothing.
            ⚠️ AND ONLY WHEN SIGNED OUT: a signed-in reader already has the alert controls. */}
        {authLoaded && !isSignedIn && !loading && !error && (current?.rows?.length ?? 0) > 0 && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${C.border}`,
            fontSize: 11, color: C.ink, lineHeight: 1.6 }}>
            These boards are rebuilt as filings arrive, free and without an account.{' '}
            <a href="/sign-up" style={{ color: C.green, fontWeight: 600, textDecoration: 'none' }}>
              A free account
            </a>{' '}
            adds Evidence Alerts, so the next disclosure on one of these names reaches you instead of
            waiting here for you to come back.
          </div>
        )}

        <div style={{ marginTop: 12, fontSize: 10, color: C.dim, lineHeight: 1.6 }}>
          Evidence accounting, not a prediction. Agreement between independent sources describes the
          evidence that exists; it says nothing about what the stock will do. Relative volume is the
          last completed session against its 30-session average, from our own licensed daily data.
        </div>
      </div>
    </section>
  );
}
