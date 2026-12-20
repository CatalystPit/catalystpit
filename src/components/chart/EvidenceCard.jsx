'use client';

// The card shown when a trader clicks an evidence marker.
//
// Answers exactly four questions, in the order they are asked: WHAT happened, WHEN did it become
// public, WHY is it notable, WHERE can I verify it. Everything it prints comes from the canonical
// evidence object — no text is generated here and no interpretation is added.
//
// TWO CLOCKS WHERE TWO CLOCKS EXIST. A congressional disclosure shows both the trade date and the
// disclosure date; a 13F shows both the quarter end and the disclosure date. The marker sits on the
// public date, and the card is where the underlying economic date is disclosed rather than hidden —
// showing only one of them is how a reader concludes the market knew something months early.

import { Fragment } from 'react';
import { C } from '../../lib/cp-shared';
import { markerPalette, insiderEntryDetail } from '../../lib/chart/evidence-markers.mjs';

const FAMILY_LABEL = {
  catalyst: 'SEC 8-K', insider: 'FORM 4', institution: 'INSTITUTIONS',
  congress: 'CONGRESS', market: 'PRICE',
};

// ⚠️ timeZone: 'UTC' — A FILED DATE IS A CALENDAR DATE, NOT AN INSTANT.
//
// transaction_date, filing_date, period_of_report and quarter_end are Postgres DATE columns. They
// serialise as '2026-08-12', which `new Date()` parses as midnight UTC — and toLocaleDateString then
// converts that instant into the VIEWER's zone. Every viewer west of UTC therefore read every SEC
// date one day early: in America/New_York, 2026-08-12 rendered as "Aug 11, 2026".
//
// Measured on MTDR, where it was reported: Joseph Foran's 2026-08-12 purchase showed as Aug 11, and
// the filing it came from showed Aug 13 instead of Aug 14. The dates were correct in the database and
// correct in the filing; only the rendering moved them.
//
// ⚠️ IT IS NOT A DISPLAY NICETY. These dates are the evidence — a reader checks them against EDGAR,
// and a purchase attributed to the wrong day is a different fact about an identifiable person. The
// chart's own axis already formats in UTC for exactly this reason (CPChart.jsx), so this was the one
// surface still converting.
const fmtDay = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime())
    ? null
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};
// 8-K carries a real timestamp; Form 4 and Congress are day-resolution, so a time would be invented.
const fmtWhen = (v) => {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  const hasTime = d.getUTCHours() || d.getUTCMinutes();
  return hasTime
    ? d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    : fmtDay(v);
};

function Row({ ev, pal }) {
  const color = ev.family === 'insider'
    ? (ev.direction === 'negative' ? pal.insiderSell : pal.insiderBuy)
    : pal[ev.family] || pal.market;

  // The second clock, only where it genuinely differs from the first.
  let second = null;
  if (ev.family === 'institution' && ev.facts?.quarterEnd) {
    second = `Quarter ended ${fmtDay(ev.facts.quarterEnd)} · Quarterly holdings snapshot, not a trade or single disclosure`;
  } else if (ev.family === 'congress' && ev.facts?.transactionDate) {
    const lag = ev.facts.disclosureLagDays;
    second = `Traded ${fmtDay(ev.facts.transactionDate)}`
      + (Number.isFinite(lag) ? ` · disclosed ${lag} day${lag === 1 ? '' : 's'} later` : '');
  } else if (ev.family === 'insider' && !ev.facts?.transactionDate && ev.facts?.transactionSpan) {
    // Several filings on several days. Both ends are dates a filing states; the middle is not
    // claimed, and no single day is chosen to stand for the rest.
    const s = ev.facts.transactionSpan;
    second = `Transacted ${fmtDay(s.from)} – ${fmtDay(s.to)}`;
  } else if (ev.family === 'insider' && ev.facts?.transactionDate) {
    // ⚠️ THE FORM 4'S TWO CLOCKS, WHICH THE CARD COULD NOT SHOW BEFORE. insiderEvidence never
    // selected transaction_date, so every Form 4 arrived with eventTime null and the card had only
    // the filing date to print — the marker sat on the right candle but could not say what day the
    // trade actually happened. A cluster with several transaction dates still shows nothing here,
    // because there is no single date to show.
    second = `Transacted ${fmtDay(ev.facts.transactionDate)}`;
  } else if (ev.eventTime && fmtDay(ev.eventTime) !== fmtDay(ev.publicTime)) {
    second = `Event dated ${fmtDay(ev.eventTime)}`;
  }

  // ⚠️ THE FIGURES A TRADER ASKS FOR NEXT, AND ONLY THE ONES THE FILING STATES. A share count sums
  // exactly across filings; a price per share does not, so the engine omits it for a multi-fill
  // group rather than blending one. Each line is absent when its value is, never zero-filled.
  const insiderLines = [];
  if (ev.family === 'insider') {
    const f = ev.facts || {};
    const who = [f.executive, f.title].filter(Boolean).join(' · ');
    if (who) insiderLines.push(who);
    const entries = insiderEntryDetail(ev);
    if (entries) insiderLines.push(entries);
    const size = [];
    if (Number.isFinite(f.shares) && f.shares > 0) size.push(`${Math.round(f.shares).toLocaleString()} shares`);
    if (Number.isFinite(f.pricePerShare) && f.pricePerShare > 0) size.push(`@ $${f.pricePerShare.toFixed(2)}`);
    if (size.length) insiderLines.push(size.join(' '));
  }

  return (
    <div style={{ padding: '8px 0', borderTop: `1px solid ${C.border}` }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span style={{
          fontFamily: "'DM Sans',sans-serif", fontSize: 8, letterSpacing: '0.7px',
          color, fontWeight: 700,
        }}>{FAMILY_LABEL[ev.family] || ev.family?.toUpperCase()}</span>
        {/* ⚠️ THE DIRECTION IN A WORD, BECAUSE AN ARROW IS NOT A WORD. The marker's shape already
            encodes buy or sell, but a reader who has just hovered should not have to decode it —
            and `direction` is the engine's own field, not a reading of the summary text. */}
        {ev.family === 'insider' && (ev.direction === 'positive' || ev.direction === 'negative') && (
          <span style={{
            fontFamily: "'DM Sans',sans-serif", fontSize: 8, letterSpacing: '0.7px', fontWeight: 700,
            color: '#fff', background: color, borderRadius: 3, padding: '1px 4px',
          }}>{ev.direction === 'positive' ? 'BUY' : ev.facts?.salePlan === 'planned' ? 'PLANNED SELL' : ev.facts?.salePlan === 'unknown' ? 'SELL (PLAN UNKNOWN)' : 'SELL'}</span>
        )}
        {ev.facts?.totalValueLabel && (
          <span className="cp-num" style={{ fontSize: 11, fontWeight: 600, color: C.ink }}>
            {ev.facts.totalValueLabel}
          </span>
        )}
      </div>
      <div style={{ fontSize: 12, fontWeight: 600, color: C.ink, marginTop: 2, lineHeight: 1.35 }}>
        {ev.summary}
      </div>
      {insiderLines.map((line, i) => (
        <div key={i} style={{ fontSize: 11, color: C.muted, marginTop: 2, lineHeight: 1.3 }}>{line}</div>
      ))}
      {/* Absent when the engine could not PROVE it. Never a placeholder. */}
      {ev.context?.text && (
        <div style={{ fontSize: 11, color: C.ink, marginTop: 3, lineHeight: 1.35 }}>{ev.context.text}</div>
      )}
      <div style={{ fontSize: 10, color: C.muted, marginTop: 3 }}>
        {ev.family === 'institution' ? <>Latest observed filing reference {fmtWhen(ev.publicTime)}</> : <>Filed {fmtWhen(ev.publicTime)}</>}
      </div>
      {second && <div style={{ fontSize: 10, color: C.muted, marginTop: 1 }}>{second}</div>}
      {/* Only ever the URL the ingester stored. A link we cannot honour is worse than none. */}
      {ev.url && (
        <a href={ev.url} target="_blank" rel="noopener noreferrer"
          style={{ display: 'inline-block', marginTop: 4, fontSize: 10, color: C.green, textDecoration: 'none' }}>
          View filing →
        </a>
      )}
    </div>
  );
}

// ── market reaction ──────────────────────────────────────────────────────────
//
// WORDING IS PART OF THE CORRECTNESS. "After public disclosure" is a statement about time; "impact",
// "result" or "signal performance" would be claims about cause, which this data cannot support and
// which nothing in the product is allowed to imply. The heading and the sub-label are deliberate.
//
// Only completed horizons appear. A blank row would read as "no movement"; an omitted one reads as
// what it is — not enough sessions have passed yet.
const HORIZON_LABEL = { 1: '1D', 5: '5D', 20: '20D', 63: '63D' };

function pctText(n) {
  if (n == null) return null;
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
}

function MarketReaction({ reaction }) {
  if (!reaction?.hasAny) return null;
  const done = Object.entries(reaction.horizons)
    .filter(([, v]) => v && v.return != null)
    .sort((a, b) => Number(a[0]) - Number(b[0]));
  if (!done.length) return null;

  return (
    <div style={{ marginTop: 8, paddingTop: 7, borderTop: `1px solid ${C.border}` }}>
      <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 8, letterSpacing: '0.7px', color: C.dim }}>
        MARKET REACTION
      </div>
      <div style={{ fontSize: 9, color: C.muted, marginTop: 1, marginBottom: 4 }}>
        After public disclosure · from {reaction.anchorDate} close
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: '2px 8px', alignItems: 'baseline' }}>
        {done.map(([h, v]) => (
          <Fragment key={h}>
            <span style={{ fontSize: 9, color: C.dim, fontFamily: "'DM Sans',sans-serif" }}>
              {HORIZON_LABEL[h] || `${h}D`}
            </span>
            <span className="cp-num" style={{
              fontSize: 11, fontWeight: 600,
              color: v.return > 0 ? C.green : v.return < 0 ? C.red : C.muted,
            }}>{pctText(v.return)}</span>
            {/* Relative to SPY over the same two dates. Absent when a benchmark close is missing —
                a relative number against a guessed benchmark is worse than none. */}
            <span className="cp-num" style={{ fontSize: 10, color: C.muted, textAlign: 'right' }}>
              {v.relative == null ? '' : `${pctText(v.relative)} vs ${reaction.benchmark}`}
            </span>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

export default function EvidenceCard({ detail, theme, onClose, hostWidth = 0, hostHeight = 0 }) {
  if (!detail?.items?.length) return null;
  const pal = markerPalette(theme);
  const W = 268;

  // ONE REACTION PATH PER ANCHOR. Grouped markers share a bar, so their items share a public
  // trading anchor and their reactions are the same path — printing it once per item would repeat
  // the same three numbers and, where two items resolved to different anchors, would show two
  // contradictory paths for one marker. Rendered once, from the earliest anchor present.
  const reactions = detail.items.map((e) => e.reaction).filter((r) => r?.hasAny);
  const anchors = new Set(reactions.map((r) => r.anchorDate));
  const groupReaction = reactions.length
    ? reactions.reduce((a, b) => (a.anchorDate <= b.anchorDate ? a : b))
    : null;

  // Flip toward whichever side has room, so a marker near the right edge does not open a card that
  // is half off the canvas.
  const left = hostWidth && detail.x + W + 16 > hostWidth
    ? Math.max(8, detail.x - W - 12)
    : detail.x + 12;
  const top = hostHeight ? Math.min(Math.max(8, detail.y - 20), Math.max(8, hostHeight - 180)) : detail.y;

  return (
    <div
      style={{
        position: 'absolute', left, top, width: W, zIndex: 6,
        background: C.white, border: `1px solid ${C.border2}`, borderRadius: 6,
        boxShadow: '0 4px 16px rgba(0,0,0,0.13)', padding: '8px 11px 10px',
        // ⚠️ THIS ONE SITS DIRECTLY OVER THE PLOT, so a wheel that ran past its end would chain to the
        // page and move the chart the card is anchored to. Contained, like every other chart overlay.
        maxHeight: 260, overflowY: 'auto', overscrollBehavior: 'contain',
      }}
      // The chart's own pointer handlers would otherwise close the card the moment it is touched.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingBottom: 4 }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: C.ink, letterSpacing: '0.3px' }}>
          EVIDENCE
        </span>
        {detail.items.length > 1 && (
          <span style={{ fontSize: 9, color: C.muted }}>{detail.items.length} items</span>
        )}
        <button
          onClick={onClose}
          aria-label="Close evidence detail"
          style={{
            marginLeft: 'auto', background: 'transparent', border: 'none', cursor: 'pointer',
            color: C.dim, fontSize: 14, lineHeight: 1, padding: 0,
          }}
        >×</button>
      </div>
      {detail.items.map((ev) => <Row key={ev.evidenceId} ev={ev} pal={pal} />)}
      <MarketReaction reaction={groupReaction} />
      {anchors.size > 1 && (
        // Two items on one bar resolved to different anchors — an 8-K filed after the close beside
        // a Form 4 dated that day, say. One path is shown and it is said which.
        <div style={{ fontSize: 9, color: C.muted, marginTop: 3 }}>
          Shown from the earliest disclosure on this bar.
        </div>
      )}
    </div>
  );
}

