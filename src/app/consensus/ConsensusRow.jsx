'use client';

// ONE ROW OF THE CONSENSUS BOARD.
//
// ── WHY THIS IS COMPACT ─────────────────────────────────────────────────────
//
// The previous card printed five equally-weighted family rows, a confidence word, a positive/
// negative tally and a full-width KEY CONFLICT box — for every ticker. That is the model's working
// state, not a reading of it, and it made the trader do the synthesis the engine had already done.
// It was also tall enough that a market-wide board could not be scanned.
//
// So the default row answers the four questions and stops: what does the evidence say, what
// meaningfully disagrees, is price confirming, and why. Everything else is behind Details, and the
// full investigation lives on the ticker page rather than being duplicated here.

import { useState } from 'react';
import { C, TickerLogo } from '../../lib/cp-shared';

export const STATE_UI = {
  POSITIVE_ALIGNMENT: { label: 'Positive alignment', tone: 'pos' },
  NEGATIVE_ALIGNMENT: { label: 'Negative alignment', tone: 'neg' },
  POSITIVE_LEAN_WITH_CONFLICT: { label: 'Positive lean · conflict', tone: 'pos' },
  NEGATIVE_LEAN_WITH_CONFLICT: { label: 'Negative lean · conflict', tone: 'neg' },
  BALANCED_CONFLICT: { label: 'Balanced conflict', tone: 'warn' },
  MIXED: { label: 'Mixed / ambiguous', tone: 'flat' },
  SINGLE_SOURCE: { label: 'Single-source', tone: 'flat' },
  NO_EVIDENCE: { label: 'No current evidence', tone: 'flat' },
};
// Every colour is a theme token. These were literal hexes — #A83030 on #FBEDED, #7A5018 on
// #FFF6E8 — which is a pale pink and a pale cream chip rendered on a near-black card in dark mode.
const TONE = {
  pos: { fg: C.green, bg: C.greenLight },
  neg: { fg: C.red, bg: C.negBg },
  warn: { fg: C.warnFg, bg: C.warnBg },
  flat: { fg: C.muted, bg: C.surface },
};

const NSTATE = { POSITIVE: 'Positive', NEGATIVE: 'Negative', MIXED: 'Mixed', INACTIVE: 'Inactive' };
const NCOLOR = { POSITIVE: C.green, NEGATIVE: C.red, MIXED: C.muted, INACTIVE: C.dim };
const TREND = { NEW: 'New', STRENGTHENING: 'Strengthening', WEAKENING: 'Weakening', STABLE: null };
const MARKET_UI = {
  CONFIRMING: { label: 'Confirming', fg: C.green },
  DIVERGING: { label: 'Diverging', fg: C.red },
  MIXED: { label: 'Mixed', fg: C.muted },
  UNAVAILABLE: { label: 'Unavailable', fg: C.dim },
};

/** A family as a single inline chip: state, trend, and its own descriptor.
 *  `opposing` tints the chip with the conflict surface so the two sides of a KEY CONFLICT are
 *  separable at a glance, rather than relying on the reader parsing a "vs" between identical pills. */
function FamilyChip({ f, dim, opposing }) {
  const trend = TREND[f.trend];
  return (
    <span style={{
      fontSize: 10.5, padding: '2px 7px', borderRadius: 999,
      background: opposing ? C.conflictBg : C.surface,
      border: `1px solid ${opposing ? C.conflictBorder : C.border}`,
      color: dim ? C.dim : (opposing ? C.conflictText : C.text), whiteSpace: 'nowrap',
    }}>
      <b style={{ color: dim ? C.dim : NCOLOR[f.state], fontWeight: 700 }}>{f.label}</b>
      {' '}{NSTATE[f.state]}{trend ? ` · ${trend}` : ''}
    </span>
  );
}

export default function ConsensusRow({ r }) {
  const [open, setOpen] = useState(false);
  const k = r.canonical;
  if (!k) return null;

  const ui = STATE_UI[k.state] || STATE_UI.MIXED;
  const tone = TONE[ui.tone];
  const market = MARKET_UI[k.market.confirmation] || MARKET_UI.UNAVAILABLE;

  // Structure is price behaviour on its own axis, never one of the independent disclosure sources.
  const disclosure = (k.families || []).filter((f) => f.family !== 'structure');
  const changed = disclosure.filter((f) => f.active && TREND[f.trend]);
  const missing = disclosure.filter((f) => !f.active);
  const instCoverage = disclosure.find((f) => f.family === 'institutions' && f.active)?.coverage || null;
  // ⚠️ BOTH CLOCKS FOR EVERY FAMILY THAT HOLDS THEM, not just 13F. A congressional trade is
  // disclosed up to 45 days after it happens, and the row used to print only its disclosure date —
  // which makes a trade from six weeks ago read as news. Printed only where the two dates differ,
  // because "traded Nov 9 · disclosed Nov 9" is noise.
  const clocks = disclosure.filter((f) => f.active).map((f) => ({
    family: f.family,
    label: f.label,
    verb: f.family === 'institutions' ? 'position as of' : 'traded',
    event: f.dates?.quarterEnd ?? f.dates?.latestTransaction ?? null,
    disclosed: f.dates?.disclosedAt ?? f.dates?.latestDisclosure ?? f.dates?.latestFiling ?? null,
  })).filter((c) => c.event && c.disclosed
    && String(c.event).slice(0, 10) !== String(c.disclosed).slice(0, 10));

  return (
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 9 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 11, padding: '11px 13px' }}>
        <TickerLogo symbol={r.ticker} size={26} />
        <div style={{ minWidth: 0, flex: 1 }}>
          {/* 1-3. TICKER · STATE · CONFIDENCE + COVERAGE */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <a href={`/ticker/${encodeURIComponent(r.ticker)}`} className="cp-tkr"
              style={{ fontSize: 14.5, fontWeight: 800, color: C.ink, textDecoration: 'none' }}>{r.ticker}</a>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: tone.fg, background: tone.bg,
              border: `1px solid ${tone.fg}22`, borderRadius: 4, padding: '2px 7px' }}>{ui.label}</span>
            <span style={{ fontSize: 11, color: C.muted }}>
              {k.confidence} confidence · {k.coverage.active} of {k.coverage.total} families
            </span>
            {/* 6. MARKET — its own axis, never mixed into the family count. */}
            <span style={{ fontSize: 11, color: C.muted }}>
              · Market <b style={{ color: market.fg, fontWeight: 700 }}>{market.label}</b>
            </span>
          </div>

          {/* 4-5. DRIVING vs OPPOSING — the synthesis, not five equal rows.
              When the state names no direction there is nothing to drive it, so the row shows which
              families simply HOLD evidence, dimmed and without the "vs". Printing drivers under a
              "too slight to name a direction" headline would have the row argue with itself. */}
          <div style={{ display: 'flex', gap: 5, marginTop: 7, flexWrap: 'wrap', alignItems: 'center' }}>
            {k.drivers.length > 0 ? (
              <>
                {k.drivers.map((f) => <FamilyChip key={f.family} f={f} />)}
                {k.opposition.length > 0 && (
                  <>
                    <span style={{ fontSize: 10, color: C.conflictAccent, fontWeight: 700,
                      letterSpacing: '0.4px' }}>vs</span>
                    {k.opposition.map((f) => <FamilyChip key={f.family} f={f} opposing />)}
                  </>
                )}
              </>
            ) : (
              <>
                <span style={{ fontSize: 10, color: C.dim, fontWeight: 700 }}>HOLDING EVIDENCE</span>
                {k.families.filter((f) => f.active && f.family !== 'structure')
                  .map((f) => <FamilyChip key={f.family} f={f} dim />)}
              </>
            )}
          </div>

          {/* MINOR CONTRARY EVIDENCE is surfaced, never hidden — but it does not get a conflict box.
              A family outweighed by more than 5:1 is a footnote, and printing it as a contest
              misrepresents the evidence. */}
          {k.minorContrary.length > 0 && (
            <div style={{ fontSize: 10.5, color: C.contraryText, marginTop: 6, paddingLeft: 8,
              borderLeft: `2px solid ${C.contraryRule}`, lineHeight: 1.4 }}>
              <span style={{ fontWeight: 600 }}>Minor contrary evidence</span>
              {' · '}{k.minorContrary.map((f) => f.label).join(', ')}
            </div>
          )}

          {/* 7. WHY — deterministic, from the families. */}
          <div style={{ fontSize: 11.5, color: C.text, marginTop: 6, lineHeight: 1.45 }}>{k.why}</div>

          {/* ── WHAT CHANGED ─────────────────────────────────────────────────
              ⚠️ THE TREND WORDS WERE ONLY EVER INSIDE THE CHIPS, where "Insiders Negative · New"
              reads as part of the label rather than as the newest thing on the row. A reader
              scanning a market-wide board for what is DIFFERENT today had no line to scan. STABLE
              is omitted: printing "unchanged" on every family is noise that hides the one that is
              not. */}
          {changed.length > 0 && (
            <div style={{ fontSize: 10.5, color: C.muted, marginTop: 5, lineHeight: 1.45 }}>
              <span style={{ fontWeight: 700, color: C.ink }}>Recently changed</span>{' · '}
              {changed.map((f) => `${f.label} ${TREND[f.trend].toLowerCase()}`).join(', ')}
            </div>
          )}

          {/* ── WHAT IS MISSING ──────────────────────────────────────────────
              ⚠️ ON THE ROW, NOT ONLY BEHIND "DETAILS". A family that filed nothing is a gap in what
              we can see, and a reader who never opens the details panel would otherwise assume
              every source had been consulted and agreed. coverage.inactiveFamilies has carried
              these reasons all along and nothing rendered them. */}
          {missing.length > 0 && (
            <div style={{ fontSize: 10.5, color: C.dim, marginTop: 4, lineHeight: 1.45 }}>
              No current evidence from {missing.map((f) => f.label).join(', ')} — an absence of
              filings, not a view about the company.
            </div>
          )}

          {/* ⚠️ AND THE 13F QUARTER'S OWN INCOMPLETENESS, where this row uses 13F. While the
              quarter is still arriving, these counts describe the managers who have reported. The
              managers who have not are not sellers. */}
          {instCoverage?.notYetReported > 0 && (
            <div style={{ fontSize: 10.5, color: C.dim, marginTop: 4, lineHeight: 1.45 }}>
              Institutional counts cover {instCoverage.comparableManagers?.toLocaleString('en-US')} managers
              who reported for both quarters; {instCoverage.notYetReported.toLocaleString('en-US')} more
              held the position last quarter and have not reported yet.
            </div>
          )}

          {/* 8. OPEN EVIDENCE — into the ticker experience, not a duplicate viewer here. */}
          <div style={{ display: 'flex', gap: 14, marginTop: 8, alignItems: 'center' }}>
            <a href={`/ticker/${encodeURIComponent(r.ticker)}`}
              style={{ fontSize: 11, fontWeight: 700, color: C.green, textDecoration: 'none' }}>Open evidence →</a>
            {/* ⚠️ THE FILING ITSELF, not another page of ours. A board that claims every statement
                is traceable to a primary source has to hand the reader the primary source. */}
            {(r.sourceLinks || []).map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer"
                style={{ fontSize: 10.5, color: C.muted, textDecoration: 'underline' }}>{l.label} at SEC ↗</a>
            ))}
            <button type="button" onClick={() => setOpen((v) => !v)}
              style={{ fontSize: 10.5, color: C.muted, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit' }}>
              {open ? 'Hide details' : 'Details'} {open ? '▴' : '▾'}
            </button>
          </div>

          {open && (
            <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${C.surface}` }}>
              {k.families.map((f) => (
                <div key={f.family} style={{ display: 'flex', gap: 8, fontSize: 11.5, marginBottom: 3, flexWrap: 'wrap' }}>
                  <span style={{ minWidth: 96, color: C.muted }}>{f.label}</span>
                  {f.active ? (
                    <>
                      <span style={{ fontWeight: 600, color: NCOLOR[f.state] }}>{NSTATE[f.state]}</span>
                      {f.reasons?.[0] && <span style={{ color: C.dim, overflowWrap: 'anywhere' }}>· {f.reasons[0]}</span>}
                    </>
                  ) : (
                    <span style={{ color: C.dim, fontStyle: 'italic' }}>No qualifying evidence</span>
                  )}
                </div>
              ))}
              {/* ⚠️ EVERY FAMILY'S TWO CLOCKS, NOT ONLY 13F's. Dates are never collapsed: a 13F
                  published yesterday can describe a position ~135 days old, and a congressional
                  disclosure can arrive 45 days after the trade. This block used to read only the
                  institutions family, so a Congress row printed one date and that date was the
                  wrong one to trade off. */}
              {clocks.map((c) => (
                <div key={c.family} style={{ fontSize: 10.5, color: C.dim, marginTop: 5 }}>
                  {c.label}: {c.verb} {String(c.event).slice(0, 10)} · disclosed {String(c.disclosed).slice(0, 10)}
                </div>
              ))}
              <div style={{ fontSize: 10.5, color: C.dim, marginTop: 6 }}>{k.market.text}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
