'use client';
// ═══════════════════════════════════════════════════════════════════════════
//  CATALYST INTELLIGENCE — four disclosure streams, read together
// ═══════════════════════════════════════════════════════════════════════════
//
// A ticker page already carried SEC filings, insider trades, institutional holdings and
// congressional activity. It carried them as four separate tabs, so answering "what is going on
// with this company" meant opening four of them and holding the answer in your head. Everything
// here is the SAME data from the SAME evidence engine; what is new is that it is assembled.
//
// ⚠️ NOTHING HERE SCORES, RATES OR PREDICTS. There is no number that could be read as a signal,
// because the evidence does not support one and somebody would trade on it if there were. Every
// row is a filing, with the date it happened, the date the market could know, one factual sentence
// and a link to the document. The reader draws the conclusion.
//
// ⚠️ AND IT NEVER SAYS AN EVENT MOVED THE PRICE. The engine computes reactions, but a reaction is
// "the stock was down 4% the day this filed", not "this filing caused it". The copy here says the
// first and never the second.
import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { C, Dot, Skel, timeAgo } from '../lib/cp-shared';
import { crossSourceAgreement, clockLabel, FAMILY_LABEL } from '../lib/evidence/agreement.mjs';

const WINDOW_DAYS = 180;

const fmtDay = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

const DIR_COLOR = { positive: '#1a7f4b', negative: '#b42318', mixed: '#8a6d1f', unknown: C.dim, neutral: C.dim };

function Chip({ children, tone }) {
  return (
    <span style={{
      fontFamily: "'DM Sans',sans-serif", fontSize: 9.5, fontWeight: 600, letterSpacing: '0.4px',
      color: tone || C.dim, border: `1px solid ${tone || C.border}`, borderRadius: 4,
      padding: '1px 5px', whiteSpace: 'nowrap',
    }}>{children}</span>
  );
}

function Row({ ev }) {
  const clock = clockLabel(ev);
  const tone = DIR_COLOR[ev.direction] || C.dim;
  return (
    <li style={{ listStyle: 'none', padding: '10px 0', borderTop: `1px solid ${C.border}` }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <Chip tone={tone}>{FAMILY_LABEL[ev.family] || ev.family}</Chip>
        <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 12.5, color: C.ink, fontWeight: 500, flex: '1 1 240px' }}>
          {ev.summary || ev.type}
        </span>
        {/*
          ⚠️ BOTH CLOCKS, WHENEVER THEY DIFFER. A congressional trade is disclosed up to 45 days
          after it happens and a 13F position is a quarter old before anyone sees it. Printing one
          date would make a disclosure look like news, or old news look like a fresh trade.
        */}
        <span className="cp-num" style={{ fontSize: 11, color: C.dim, whiteSpace: 'nowrap' }}>
          {clock.showBoth
            ? `traded ${fmtDay(clock.secondary)} · disclosed ${fmtDay(clock.primary)}`
            : fmtDay(clock.primary)}
        </span>
      </div>
      {/*
        ⚠️ CONTEXT IS PRINTED ONLY WHEN THE ENGINE PRODUCED IT. `context` is null wherever the claim
        could not be proved from history, and inventing a sentence to fill the gap is exactly the
        unsupported significance claim this section must not make.
      */}
      {ev.context?.text && (
        <div style={{ marginTop: 3, fontFamily: "'DM Sans',sans-serif", fontSize: 11.5, color: C.dim, lineHeight: 1.5 }}>
          {ev.context.text}
        </div>
      )}
      {ev.referencePeriod && (
        <div style={{ marginTop: 2, fontSize: 10.5, color: C.dim }}>
          Reporting period {fmtDay(ev.referencePeriod)}
        </div>
      )}
      {ev.url && (
        <a href={ev.url} target="_blank" rel="noopener noreferrer"
          style={{ marginTop: 3, display: 'inline-block', fontSize: 10.5, color: C.green, textDecoration: 'none' }}>
          {ev.source === 'congress' ? 'Disclosure ↗' : 'SEC filing ↗'}
        </a>
      )}
    </li>
  );
}

export default function CatalystIntelligence({ symbol }) {
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const [state, setState] = useState({ loading: true, error: null, data: null, coverage: null });

  useEffect(() => {
    if (!symbol) return;
    let alive = true;
    setState({ loading: true, error: null, data: null, coverage: null });
    const from = new Date(Date.now() - WINDOW_DAYS * 86400000).toISOString().slice(0, 10);
    Promise.all([
      fetch(`/api/evidence?ticker=${encodeURIComponent(symbol)}&from=${from}`).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      }),
      // Coverage is a separate, cheap call and is allowed to fail on its own: a missing disclosure
      // notice must not take the whole section down with it.
      fetch('/api/institutions/coverage').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([d, cov]) => { if (alive) setState({ loading: false, error: null, data: d, coverage: cov }); })
      // ⚠️ A FAILED FETCH IS AN ERROR STATE, NOT AN EMPTY ONE. Rendering an outage as "no catalysts"
      // is the most misleading thing this section could do — the same rule What Changed follows.
      .catch((e) => { if (alive) setState({ loading: false, error: String(e.message || e), data: null, coverage: null }); });
    return () => { alive = false; };
  }, [symbol]);

  const { loading, error, data, coverage } = state;
  const items = data?.evidence || [];
  const { families, agree, disagree, gaps } = crossSourceAgreement(items);

  const card = { marginTop: 14, background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' };
  const head = { padding: '10px 16px', borderBottom: `1px solid ${C.border}`, background: C.surface, display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' };
  const h = { fontFamily: "'DM Sans',sans-serif", fontSize: 10, fontWeight: 700, letterSpacing: '0.7px', color: C.dim, margin: '0 0 6px' };

  if (loading) {
    return (
      <div style={card}>
        <div style={head}><Dot /><span style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>Catalyst Intelligence</span></div>
        <div style={{ padding: 16 }}><Skel /><Skel /><Skel /></div>
      </div>
    );
  }
  if (error) {
    return (
      <div style={card}>
        <div style={head}><Dot /><span style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>Catalyst Intelligence</span></div>
        <div style={{ padding: 16, fontSize: 12, color: C.dim }}>
          Evidence is temporarily unavailable. This is a fault on our side, not an absence of activity.
        </div>
      </div>
    );
  }

  const ownership = families.filter((f) => ['insider', 'institution', 'congress'].includes(f.family));

  return (
    <div style={card}>
      <div style={head}>
        <Dot />
        <span style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>Catalyst Intelligence</span>
        <span style={{ fontSize: 11, color: C.dim }}>
          SEC filings, insiders, institutions and Congress · last {WINDOW_DAYS} days
        </span>
      </div>

      {/*
        ⚠️ THE 13F DISCLOSURE SITS ABOVE THE EVIDENCE, NOT BELOW IT. While a quarter is still being
        filed, institutional figures describe the managers who have reported — and a reader who
        meets that caveat after the numbers has already formed an impression.
      */}
      {coverage?.notice && (
        <div style={{ padding: '8px 16px', background: '#fdf6e3', borderBottom: `1px solid ${C.border}`, fontSize: 11, color: '#6b5312', lineHeight: 1.5 }}>
          {coverage.notice}
        </div>
      )}

      <div style={{ padding: '12px 16px' }}>
        {items.length === 0 ? (
          <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.6 }}>
            No SEC filings, insider trades, institutional changes or congressional disclosures for {symbol} in
            the last {WINDOW_DAYS} days. That is an absence of filings, not evidence about the company.
          </div>
        ) : (
          <>
            {/* ── WHERE THE EVIDENCE AGREES AND DISAGREES ───────────────────────────────── */}
            <div style={{ marginBottom: 14 }}>
              <div style={h}>WHERE THE EVIDENCE AGREES</div>
              {agree ? (
                <div style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.6 }}>
                  <strong style={{ color: DIR_COLOR[agree.direction] }}>
                    {agree.families.join(' and ')}
                  </strong>{' '}
                  independently lean {agree.direction} over this window.
                </div>
              ) : (
                <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.6 }}>
                  No two independent sources lean the same way. Agreement is counted across families —
                  several filings from one source are one source, not several.
                </div>
              )}

              <div style={{ ...h, marginTop: 10 }}>WHERE IT DISAGREES, AND WHAT IS MISSING</div>
              {disagree && (
                <div style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.6, marginBottom: 4 }}>
                  <strong style={{ color: DIR_COLOR.positive }}>{disagree.positive.join(', ')}</strong> lean positive
                  while <strong style={{ color: DIR_COLOR.negative }}>{disagree.negative.join(', ')}</strong> lean negative.
                </div>
              )}
              {gaps.length > 0 && (
                <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.6 }}>
                  {/*
                    ⚠️ "FILED NOTHING" IS NOT "NEUTRAL". A family with no activity is a gap in what we
                    can see, and reporting it as balance would invent evidence out of silence.
                  */}
                  No filings in this window from: {gaps.join(', ')}. That is missing evidence, not neutral evidence.
                </div>
              )}
              {!disagree && gaps.length === 0 && (
                <div style={{ fontSize: 12, color: C.dim }}>No contradictory evidence, and every source filed something.</div>
              )}
            </div>

            {/* ── WHO IS BUYING OR SELLING ──────────────────────────────────────────────── */}
            <div style={{ marginBottom: 14 }}>
              <div style={h}>WHO IS BUYING OR SELLING</div>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                {ownership.map((f) => (
                  <div key={f.family} style={{ minWidth: 128 }}>
                    <div style={{ fontSize: 11.5, color: C.ink, fontWeight: 600 }}>{f.label}</div>
                    <div className="cp-num" style={{ fontSize: 11.5, color: f.total ? DIR_COLOR[f.lean] : C.dim }}>
                      {f.total === 0 ? 'no filings' : `${f.positive} buying · ${f.negative} selling`}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 6, fontSize: 10.5, color: C.dim, lineHeight: 1.5 }}>
                Institutional figures are positions as of a quarter end, disclosed later — they are holdings,
                not trades happening now. Congressional trades are shown on both their transaction and
                disclosure dates.
              </div>
            </div>

            {/* ── WHAT HAPPENED ─────────────────────────────────────────────────────────── */}
            <div>
              <div style={h}>WHAT HAPPENED</div>
              <ul style={{ margin: 0, padding: 0 }}>
                {items.slice(0, 20).map((ev) => <Row key={ev.evidenceId} ev={ev} />)}
              </ul>
              {items.length > 20 && (
                <div style={{ marginTop: 8, fontSize: 11, color: C.dim }}>
                  Showing the 20 most recent of {items.length} disclosures in this window.
                </div>
              )}
            </div>
          </>
        )}

        {/*
          ⚠️ THIS GATES NOTHING, AND THAT IS THE WHOLE DESIGN. Every disclosure above is free and
          stays free. What a free account adds is being TOLD when the next one lands, which is a
          different product from reading the ones that already have — and it is offered here, after
          the evidence, because that is the first moment the offer means anything. An upsell above
          the research would be asking for a signup in exchange for nothing.
          ⚠️ AND ONLY WHEN SIGNED OUT. A signed-in reader already has the alert control in the hero;
          a second prompt for a thing they have is noise. /sign-up is the product's own path — see
          AlertToggle, where linking to a /pro page that does not exist was a bug once already.
        */}
        {authLoaded && !isSignedIn && items.length > 0 && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${C.border}`, fontSize: 11.5, color: C.ink, lineHeight: 1.6 }}>
            Catalyst Pit reads these filings for every US-listed company, free.{' '}
            <a href="/sign-up" style={{ color: C.green, fontWeight: 600, textDecoration: 'none' }}>
              A free account
            </a>{' '}
            adds Evidence Alerts — an email when new evidence lands for {symbol}.
          </div>
        )}

        <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${C.border}`, fontSize: 10, color: C.dim, lineHeight: 1.6 }}>
          Every row links to the filing it came from. Dates are the date of the event and the date it became
          public, which are not the same thing. Nothing here is a rating, a score or a prediction, and no
          price movement is attributed to any event.
        </div>
      </div>
    </div>
  );
}
