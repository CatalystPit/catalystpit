'use client';

// ONE EVIDENCE SETUP.
//
// ── WHAT THIS REPLACES ──────────────────────────────────────────────────────
//
// The V2.1 row led with a state label — POSITIVE ALIGNMENT, BALANCED CONFLICT — and a strip of
// chips reading "Institutions Positive", "Market Diverging". A trader learned the shape of a vote
// and nothing else: not what price did, not what it was diverging from, not that 448 managers held
// the stock against 433 a quarter earlier.
//
// This card leads with the SETUP — the research question — and then shows the facts that produced
// it. The hierarchy is fixed and deliberate:
//
//     SETUP            why this is a question at all
//     WHY THIS IS HERE one deterministic sentence answering it
//     KEY FACTS        the two strongest families, in their own numbers
//     MARKET           what price actually did, measured from public time
//     (expand)         every family, both clocks, historical context, verification
//
// ── COLOUR ──────────────────────────────────────────────────────────────────
//
// Direction carries colour; setup type does not. Seven archetypes each with their own hue would be
// a rainbow, and the reader would be decoding a legend instead of reading evidence. The setup badge
// is a neutral chip; green and red mean what they have always meant here.

import { useState } from 'react';
import { C, TickerLogo } from '../../lib/cp-shared';
// One definition of what a link is, shared with Pit Scan's cross-source views.
import { sourceLabel } from '../../lib/scan/cross-source.mjs';

/** The family trend words worth printing. STABLE says nothing and is omitted. */
const TREND_WORD = { NEW: 'new', STRENGTHENING: 'strengthening', WEAKENING: 'fading' };

const DIR = {
  POSITIVE: { fg: C.green, bg: C.greenLight, label: 'Positive' },
  NEGATIVE: { fg: C.red, bg: C.negBg, label: 'Negative' },
  MIXED: { fg: C.muted, bg: C.surface, label: 'Mixed' },
};

// ⚠️ WHERE PRICE SITS RELATIVE TO THE READING — an axis, never a vote. "Price has not moved yet"
// was previously buried as a footnote on three of five public rows; it is the most useful thing on
// the card, because evidence pointing somewhere before the move is the whole proposition.
const PRICE_UI = {
  EARLY:      { label: 'Price has not moved yet', fg: C.ink },
  CONFIRMING: { label: 'Price moving with it', fg: C.green },
  DIVERGING:  { label: 'Price moving against it', fg: C.red },
  EXTENDED:   { label: 'Move already made', fg: C.muted },
  UNKNOWN:    { label: '', fg: C.muted },
};

// MARKET IS SECONDARY. No ticker is forced into confirming or diverging: inside the dead zone, or
// with no recent public event to measure from, the honest answer is that there was no meaningful
// reaction — a real state, not a missing one.
const MARKET_UI = {
  CONFIRMING: { label: 'Confirming', fg: C.green },
  DIVERGING: { label: 'Diverging', fg: C.conflictAccent },
  NO_REACTION: { label: 'No meaningful reaction', fg: C.muted },
  NOT_MEASURED: { label: 'Not measured', fg: C.dim },
  MIXED: { label: 'Mixed', fg: C.muted },
  UNAVAILABLE: { label: 'Unavailable', fg: C.dim },
};

const FAM_ORDER = ['catalyst', 'insider', 'congress', 'institution'];

/** One family block: the engine's sentence, its own numbers, both clocks, context, verification. */
function FamilyBlock({ f, compact }) {
  const dirColor = f.direction === 'positive' ? C.green
    : f.direction === 'negative' ? C.red : C.muted;
  return (
    <div style={{ marginTop: compact ? 8 : 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
        <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.7px', color: C.dim }}>
          {f.familyLabel}
        </span>
        {/* Catalyst direction is `unknown` on most 8-K records; a chip is shown only when the
            record genuinely carries a direction, never as a neutral-looking placeholder. */}
        {f.direction && f.direction !== 'unknown' && (
          <span style={{ fontSize: 9.5, fontWeight: 700, color: dirColor }}>
            {f.direction.toUpperCase()}
          </span>
        )}
        {f.unusual && (
          <span style={{ fontSize: 9, fontWeight: 700, color: C.conflictAccent,
            background: C.conflictBg, border: `1px solid ${C.conflictBorder}`,
            borderRadius: 3, padding: '1px 5px', letterSpacing: '0.4px' }}>UNUSUAL</span>
        )}
      </div>
      {f.headline && (
        <div style={{ fontSize: 12.5, color: C.text, lineHeight: 1.4 }}>{f.headline}</div>
      )}
      {!compact && f.lines?.map((l, i) => (
        <div key={i} style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.45 }}>{l}</div>
      ))}
      {/* BOTH CLOCKS. "Traded Aug 7 · disclosed 31 days later" is the point-in-time fact. */}
      {f.dates && (
        <div style={{ fontSize: 11, color: C.dim, marginTop: 1 }}>{f.dates}</div>
      )}
      {f.context && (
        <div style={{ fontSize: 11.5, color: C.conflictAccent, marginTop: 2, lineHeight: 1.4 }}>
          {f.context}
        </div>
      )}
      {!compact && (
        <div style={{ fontSize: 10.5, color: C.dim, marginTop: 2 }}>
          {/* ⚠️ THE PUBLIC TIME STAYS; THE SECOND VERIFY LINK DOES NOT. Every card carried a
              per-record "Verify →" beside each timestamp AND an "Open evidence →" at the foot —
              two actions into the same evidence, competing for the same click. The foot action is
              the single path now. Source and public time are untouched. */}
          Public {f.publicAgo}
          {/* ⚠️ THE REGULATOR'S COPY IS NOT THE SAME DESTINATION AS OURS, which is why this is not
              the "Verify →" link that was removed. That one went to another page of Catalyst Pit,
              competing with "Open evidence →" for the same click. This goes OUT, to the filing
              itself, and it is the thing a product built on primary sources has to hand over.
              Expanded state only, so the compact card keeps one action.
              ⚠️ LABELLED FROM THE HOST, NEVER FROM THE FAMILY. Measured across 344 records on one
              live board: 205 sec.gov, 1 house.gov, 1 senate.gov, 1 prnewswire.com. "SEC filing" on
              a press release would be a false citation. */}
          {f.url && sourceLabel(f.url) && (
            <>
              {' · '}
              <a href={f.url} target="_blank" rel="noopener noreferrer"
                style={{ color: C.muted, textDecoration: 'underline' }}>
                {sourceLabel(f.url)} ↗
              </a>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function SetupCard({ row, bindTicker = null }) {
  const [open, setOpen] = useState(false);
  const s = row?.setup;
  const k = row?.canonical;
  if (!s) return null;

  const dir = DIR[s.direction] || DIR.MIXED;
  // ⚠️ THE READING IS THE HEADLINE. Falls back to the legacy direction so a row materialised by an
  // older board version still renders rather than blanking.
  const rd = row?.reading ?? null;
  const hs = row?.highSignificance?.high ? row.highSignificance : null;
  const readingUI = rd ? (DIR[rd.reading] || null) : null;
  const priceUI = rd?.price ? PRICE_UI[rd.price] : null;
  // The SECONDARY market state, not V2.1's structure verdict.
  const market = MARKET_UI[s.marketState] || MARKET_UI[row.market?.verdict] || MARKET_UI.UNAVAILABLE;
  const fams = FAM_ORDER.filter((f) => row.families?.[f]?.length);

  // The two strongest families by default. The engine already ranked them; this only truncates.
  const shown = open ? fams : fams.slice(0, 2);

  // ── WHAT THE CARD WAS NOT SAYING ──────────────────────────────────────────
  //
  // All three of these were already computed and carried on the row, and none of them was rendered.
  // Structure is price behaviour on its own axis and is never one of the disclosure sources.
  const canonFams = (k?.families || []).filter((f) => f.family !== 'structure');
  // ⚠️ A FAMILY THAT FILED NOTHING IS A GAP, NOT A SILENCE. `fams` above lists only families WITH
  // records, so a reader saw two sources and had no way to know whether the other two had been
  // consulted and agreed. coverage.inactiveFamilies has carried the reasons all along.
  const missing = canonFams.filter((f) => !f.active);
  // ⚠️ WHAT CHANGED SINCE LAST TIME. The trend words existed only inside the V2.1 chips this card
  // replaced, so the newest fact on the row had nowhere to appear.
  const changed = canonFams.filter((f) => f.active && TREND_WORD[f.trend]);
  // ⚠️ AND THE 13F QUARTER'S OWN INCOMPLETENESS, on the rows that use 13F. A manager who has not
  // filed yet is not a seller — see consensus/evidence.js for what counting them cost.
  const instCoverage = canonFams.find((f) => f.family === 'institutions' && f.active)?.coverage || null;

  return (
    <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10,
      padding: '13px 15px' }}>

      {/* ── SETUP: the research question, first ── */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 11 }}>
        <TickerLogo symbol={row.ticker} size={28} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {/* ⚠️ THE HOVER IS SPREAD ONTO THE EXISTING ANCHOR, NOT A WRAPPER. The link keeps its
                href and its click; the preview is pointerEvents:'none' and fixed-positioned, so it
                can neither swallow the navigation nor be clipped by the card. Same binder pattern
                as News, Screener, Dividends and the Heatmap movers. */}
            {/* ⚠️ NO HOVER WHERE THERE IS NOTHING TO DRAW. Measured on the live board, 5 of 95 rows
                are SEC filers with real insider evidence and no vendor price coverage at all —
                CYBN, HYAC, CBKM, WINV, ZCAR, each with a null price, market cap and exchange
                because Form 4 ingest admitted them and the screener universe never did. Binding a
                chart preview to them opened a popup that could only ever say "no data".
                isRenderableTicker cannot catch this: it tests the SHAPE of a symbol, and these are
                perfectly well-formed. What decides it is whether we hold candles. */}
            <a href={`/ticker/${encodeURIComponent(row.ticker)}`} className="cp-tkr"
              {...(bindTicker && row.market?.sessions > 0 ? bindTicker(row.ticker) : {})}
              style={{ fontSize: 15, fontWeight: 800, color: C.ink, textDecoration: 'none' }}>
              {row.ticker}
            </a>
            <span style={{ fontSize: 11, fontWeight: 700, color: C.ink, background: C.surface,
              border: `1px solid ${C.border2}`, borderRadius: 4, padding: '2px 8px',
              letterSpacing: '0.2px' }}>
              {s.label}
            </span>
            {hs && (
              // ⚠️ AN ATTENTION TAG, NOT A DIRECTION. It sits beside the setup chip rather than
              // near the Positive/Negative word, so it cannot be read as agreeing with it.
              <span title={hs.reasons.map((r) => r.reason).join(' · ')}
                style={{ fontSize: 9, fontWeight: 800, letterSpacing: '0.5px', color: C.gold,
                  background: C.surface, border: `1px solid ${C.border2}`, borderRadius: 3,
                  padding: '2px 6px' }}>
                HIGH SIGNIFICANCE
              </span>
            )}
            {s.whyNowAgo && (
              <span style={{ fontSize: 10.5, color: C.dim }}>trigger {s.whyNowAgo}</span>
            )}
          </div>

          {/* ⚠️ THE CONCRETE FACT, WITH ITS NUMBER. "CEO purchased $801K on the open market" can be
              checked against the filing below it; a bare badge cannot. Only the largest reason is
              shown inline — the rest are in the badge's title. */}
          {hs && (
            <div style={{ fontSize: 11.5, color: C.ink, fontWeight: 600, marginTop: 4 }}>
              {hs.reasons[0].reason}
              {hs.reasons[0].rarity && (
                <span style={{ fontWeight: 400, color: C.muted }}> · {hs.reasons[0].rarity}</span>
              )}
              {hs.count > 1 && (
                <span style={{ fontWeight: 400, color: C.dim }}> · +{hs.count - 1} more</span>
              )}
            </div>
          )}

          {/* Direction is SECONDARY — useful, never the headline. */}
          <div style={{ fontSize: 11, color: C.muted, marginTop: 4, display: 'flex',
            gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
            <b style={{ color: (readingUI || dir).fg, fontWeight: 700 }}>{(readingUI || dir).label}</b>
            {rd?.agreement?.total > 0 && (
              <>
                <span>·</span>
                <span>{rd.agreement.agree} of {rd.agreement.total} source{rd.agreement.total === 1 ? '' : 's'}</span>
              </>
            )}
            {priceUI?.label && (
              <>
                <span>·</span>
                <b style={{ color: priceUI.fg, fontWeight: 700 }}>{priceUI.label}</b>
              </>
            )}
            <span>·</span>
            <span>{k?.confidence ?? '—'} confidence</span>
          </div>
        </div>
      </div>

      {/* ── WHY THIS IS HERE — deterministic, from the same objects rendered below ── */}
      {row.why && (
        <div style={{ fontSize: 12.5, color: C.text, lineHeight: 1.5, marginTop: 10,
          paddingLeft: 10, borderLeft: `2px solid ${C.border2}` }}>
          {row.why}
        </div>
      )}

      {/* ── KEY FACTS ── */}
      <div style={{ marginTop: 6 }}>
        {shown.map((fam) => row.families[fam].map((f) => (
          <FamilyBlock key={f.evidenceId} f={f} compact={!open} />
        )))}
      </div>

      {/* ── WHAT CHANGED ── */}
      {changed.length > 0 && (
        <div style={{ fontSize: 11, color: C.muted, marginTop: 8, lineHeight: 1.45 }}>
          <span style={{ fontWeight: 700, color: C.ink }}>Recently changed</span>{' · '}
          {changed.map((f) => `${f.label} ${TREND_WORD[f.trend]}`).join(', ')}
        </div>
      )}

      {/* ── WHAT IS MISSING ──
          On the card, not behind the expander: a reader who never expands would otherwise take
          two named sources for the whole picture. */}
      {missing.length > 0 && (
        <div style={{ fontSize: 11, color: C.dim, marginTop: 5, lineHeight: 1.45 }}>
          No current evidence from {missing.map((f) => f.label).join(', ')} — an absence of filings,
          not a view about the company.
        </div>
      )}

      {/* ── THE 13F QUARTER IS STILL ARRIVING ── */}
      {instCoverage?.notYetReported > 0 && (
        <div style={{ fontSize: 11, color: C.dim, marginTop: 5, lineHeight: 1.45 }}>
          Institutional counts cover {Number(instCoverage.comparableManagers || 0).toLocaleString('en-US')} managers
          who reported for both quarters; {Number(instCoverage.notYetReported).toLocaleString('en-US')} more
          held the position last quarter and have not reported yet — they are not counted as sellers.
        </div>
      )}

      {/* ── REACTION TO EVIDENCE — what price did AFTER it became public. Nothing else. ── */}
      <div style={{ marginTop: 10, paddingTop: 9, borderTop: `1px solid ${C.surface}` }}>
        <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.7px', color: C.dim }}>
          REACTION TO EVIDENCE{row.market?.measured && <> · <span style={{ color: market.fg }}>{market.label.toUpperCase()}</span></>}
        </div>
        {/* ⚠️ FAIL CLOSED. Too early, or no measurable window, means we say so — never a
            last-session or 5D return standing in for a reaction it is not. */}
        {!row.market?.measured ? (
          <div style={{ fontSize: 12, color: C.muted }}>Not measured yet</div>
        ) : (
        <div>
          {row.market.lines.slice(0, open ? 9 : 3).map((l, i) => (
            <div key={i} style={{ fontSize: 12, color: C.text, lineHeight: 1.45 }}>{l}</div>
          ))}
          {open && row.market.explain && (
            <div style={{ fontSize: 11.5, color: C.muted, marginTop: 2 }}>{row.market.explain}</div>
          )}
        </div>
        )}
      </div>

      {/* ── MARKET STRUCTURE — where price sits relative to daily-chart levels ──
           A different question from the reaction above, so it gets its own block rather than
           sharing a list. Levels are computed server-side in structure-levels.mjs; this renders
           facts and contains no technical-analysis logic of its own. */}
      {row.market?.structureLines?.length > 0 && (
        <div style={{ marginTop: 10, paddingTop: 9, borderTop: `1px solid ${C.surface}` }}>
          <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.7px', color: C.dim }}>
            DAILY CHART
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 3 }}>
            {row.market.structureLines.map((l, i) => (
              <div key={i}>
                <div style={{ fontSize: 12, fontWeight: l.emphasis ? 700 : 600,
                  color: l.emphasis ? C.ink : C.text, lineHeight: 1.35 }}>{l.headline}</div>
                <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.35 }}>{l.detail}</div>
              </div>
            ))}
          </div>
          {open && row.market.structure?.asOf && (
            <div style={{ fontSize: 10, color: C.dim, marginTop: 5 }}>
              Completed daily sessions to {row.market.structure.asOf}. Swing levels are confirmed by
              three sessions either side, so none uses a candle later than its own confirmation.
            </div>
          )}
        </div>
      )}

      {/* ── ACTIONS ── */}
      <div style={{ display: 'flex', gap: 14, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <a href={`/ticker/${encodeURIComponent(row.ticker)}`}
          style={{ fontSize: 11.5, fontWeight: 700, color: C.green, textDecoration: 'none' }}>
          Open evidence →
        </a>
        <button type="button" onClick={() => setOpen((v) => !v)}
          style={{ fontSize: 11, color: C.muted, background: 'none', border: 'none', padding: 0,
            cursor: 'pointer', fontFamily: 'inherit' }}>
          {open ? 'Hide detail' : 'Full evidence'} {open ? '▴' : '▾'}
        </button>
        {s.secondary?.length > 0 && (
          <span style={{ fontSize: 10.5, color: C.dim }}>
            Also: {s.secondary.map((x) => x.replace(/_/g, ' ').toLowerCase()).join(', ')}
          </span>
        )}
        {row.degraded && (
          // An engine failure is not an absence of evidence, and the card says which part is missing.
          <span style={{ fontSize: 10.5, color: C.conflictAccent }}>
            {row.failedFamilies?.join(', ')} evidence unavailable
          </span>
        )}
      </div>
    </div>
  );
}
