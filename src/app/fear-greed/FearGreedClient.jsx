'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { C, Dot, TopNav, Footer, BrandStyles } from '../../lib/cp-shared';
import ErrorState from '../../components/ErrorState';
import FearGreedMeter from '../../components/FearGreedMeter';
import FearGreedHistory from '../../components/FearGreedHistory';
import { featureEnabled } from '../../lib/feature-availability.mjs';
import DateText from '../../lib/date-text.mjs';
import { readingSummary, recentReadings } from '../../lib/fear-greed/reading-text.mjs';

// CATALYST PIT FEAR & GREED — the page.
//
// ⚠️ THE COMPONENT TABLE IS NOT DECORATION. A single 0-100 number is a magic number unless the
// reader can see what produced it, and the interesting days are the ones where the components
// disagree — a board reading 39 with credit at 83 and breadth at 6 is telling a story that the
// headline number alone hides. The breakdown is the product, not an appendix to it.

const ZONE_COLOR = (label) => {
  if (label === 'EXTREME FEAR') return { fg: C.red, bg: C.redLight };
  if (label === 'FEAR') return { fg: C.red, bg: C.redLight };
  if (label === 'NEUTRAL') return { fg: C.muted, bg: C.surface };
  if (label === 'GREED') return { fg: C.green, bg: C.greenLight };
  if (label === 'EXTREME GREED') return { fg: C.green, bg: C.greenLight };
  return { fg: C.dim, bg: C.surface };
};

function Gauge({ score, zone, asOf }) {
  // ⚠️ A DIAL, NOT A BAR. The horizontal scale that used to live here made a reader measure a
  // proportion; the arc is read positionally — 39 is visibly left of centre, in the fear half,
  // before anyone reads a number. The drawing itself is FearGreedMeter.
  return (
    <div style={{ textAlign: 'center', padding: '24px 16px 18px' }}>
      <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 10, letterSpacing: '1.6px', color: C.dim }}>
        CATALYST PIT
      </div>
      <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 13, letterSpacing: '2.4px', color: C.muted, marginTop: 2, marginBottom: 6 }}>
        FEAR &amp; GREED
      </div>
      <FearGreedMeter score={score} zone={zone} asOf={asOf} />
    </div>
  );
}

/** Short visible form; DateText puts the unambiguous ISO day in the attribute either way. */
const fgDay = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`)
  .toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const fgLong = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`)
  .toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });

// ⚠️ EACH COMPARISON CARRIES A DATE, AND THE DATE WAS ALREADY IN THE PAYLOAD. /api/fear-greed
// publishes comparisons as { date, score, zone }; this component rendered the score and the zone and
// dropped the date, so the page said "1 WEEK AGO: 18" and never which day that was. "A week ago" is
// relative to a reading that is itself a day old and served from a five-minute cache, so without the
// date the comparison cannot be checked by a reader or quoted by anything else.
function Compare({ label, point }) {
  const col = ZONE_COLOR(point?.zone);
  return (
    <div style={{ flex: '1 1 0', textAlign: 'center', padding: '10px 6px' }}>
      <div style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 9, color: C.dim, letterSpacing: '0.8px' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: C.ink, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
        {point ? Math.round(point.score) : '—'}
      </div>
      <div style={{ fontSize: 9, color: col.fg, letterSpacing: '0.6px' }}>{point?.zone || '—'}</div>
      {point?.date && (
        <div style={{ fontSize: 9, color: C.dim, marginTop: 2 }}>
          <DateText value={point.date} format={fgDay} />
        </div>
      )}
    </div>
  );
}

const rTh = {
  textAlign: 'left', padding: '6px 16px', fontSize: 10, letterSpacing: '0.6px',
  color: C.dim, fontWeight: 600, borderBottom: `1px solid ${C.border}`,
};
const rTd = { padding: '6px 16px', fontSize: 12, color: C.text, borderBottom: `1px solid ${C.surface}` };

/**
 * The most recent readings as dated rows.
 *
 * ⚠️ NOT A SECOND CHART AND NOT A DUPLICATE OF ONE. FearGreedHistory draws 504 points, which is the
 * right presentation for 504 points and is invisible to anything that is not a pair of eyes. Ten
 * dated rows answer the question a drawing answers only approximately — "what was it on Tuesday" —
 * and they are the only part of this page's history that can be quoted or cached with its meaning
 * intact.
 */
function RecentReadings({ rows }) {
  if (!rows?.length) return null;
  return (
    <>
      <div style={{ borderTop: `1px solid ${C.border}`, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 7, background: C.surface }}>
        <Dot />
        <h2 id="cp-fg-recent" style={{ fontSize: 12, fontWeight: 600, color: C.ink, margin: 0 }}>RECENT READINGS</h2>
        <span style={{ marginLeft: 'auto', fontFamily: "'DM Sans',sans-serif", fontSize: 9, color: C.dim, letterSpacing: '0.8px' }}>
          LAST {rows.length} SESSIONS
        </span>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }} aria-labelledby="cp-fg-recent">
        <caption style={{ captionSide: 'bottom', textAlign: 'left', padding: '8px 16px 12px', fontSize: 11, color: C.dim, fontWeight: 300, lineHeight: 1.5 }}>
          One row per completed U.S. equity session for which the index was calculated. A session
          whose components fell below the publishing threshold produces no reading and is absent
          here rather than carried forward from the day before.
        </caption>
        <thead>
          <tr>
            <th scope="col" style={rTh}>Session</th>
            <th scope="col" style={{ ...rTh, textAlign: 'right' }}>Index</th>
            <th scope="col" style={{ ...rTh, textAlign: 'right' }}>Zone</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const col = ZONE_COLOR(p.zone);
            return (
              <tr key={p.date}>
                <td style={rTd}><DateText value={p.date} format={fgLong} /></td>
                <td style={{ ...rTd, textAlign: 'right', fontWeight: 700, color: C.ink, fontVariantNumeric: 'tabular-nums' }}>
                  {Math.round(p.score)}
                </td>
                <td style={{ ...rTd, textAlign: 'right', fontSize: 10, letterSpacing: '0.6px', fontWeight: 700, color: col.fg }}>
                  {p.zone || '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

/**
 * Where to look next.
 *
 * ⚠️ THESE ARE ROOM LINKS AND DELIBERATELY NOT TICKER LINKS. This page measured ZERO links to any
 * research on the site, and the temptation when a page has no outbound links is to manufacture
 * some: a list of "stocks to watch in a fearful market" would invent an association between a
 * market-wide index and individual securities that the index does not contain. THERE IS NO TICKER
 * IN THE FEAR & GREED INDEX. So each link below goes to a room that measures something a reader of
 * this number plausibly wants next, and the text states what that room actually shows rather than
 * implying it explains the reading.
 */
function RelatedResearch() {
  const items = [
    ['/heatmap', 'Market heatmap by sector',
      'Which sectors led and lagged in the completed session, weighted by market capitalization.'],
    ['/markets', 'Market performance and catalysts',
      'Breadth and sector movement beside the latest SEC filings and Congressional disclosures.'],
    ['/scan', 'Pit Scan',
      'Technical and evidence screens across our covered universe, with the criteria stated on each.'],
    ['/insiders', 'Insider buying and selling',
      'What corporate insiders disclosed on Form 4 — sentiment they were required to file, rather than sentiment inferred from prices.'],
  ];
  return (
    <section aria-labelledby="cp-fg-related" style={{ marginTop: 16, background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ padding: '10px 16px', borderBottom: `1px solid ${C.border}`, background: C.surface, display: 'flex', alignItems: 'center', gap: 7 }}>
        <Dot />
        <h2 id="cp-fg-related" style={{ fontSize: 12, fontWeight: 600, color: C.ink, margin: 0 }}>RELATED MARKET RESEARCH</h2>
      </div>
      <ul style={{ margin: 0, padding: '6px 0', listStyle: 'none' }}>
        {items.map(([href, title, what]) => (
          <li key={href} style={{ padding: '9px 16px', borderBottom: `1px solid ${C.surface}` }}>
            <a href={href} style={{ fontSize: 13, fontWeight: 600, color: C.green, textDecoration: 'none' }}>{title}</a>
            <div style={{ fontSize: 11.5, color: C.muted, marginTop: 2, lineHeight: 1.5 }}>{what}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ComponentRow({ c }) {
  const col = ZONE_COLOR(c.zone);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px', borderTop: `1px solid ${C.border}` }}>
      <div style={{ flex: '1 1 auto', minWidth: 0 }}>
        <div style={{ fontSize: 13, color: C.ink, fontWeight: 600 }}>{c.label}</div>
        <div style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>{c.meaning}</div>
      </div>
      {/* the score bar: position on the same 0-100 scale as the headline */}
      <div style={{ width: 120, flex: '0 0 auto' }}>
        <div style={{ height: 6, borderRadius: 999, background: C.surface2, overflow: 'hidden' }}>
          <div style={{
            width: `${c.available ? Math.min(100, Math.max(0, c.score)) : 0}%`,
            height: '100%', background: col.fg, opacity: 0.8,
          }} />
        </div>
      </div>
      <div style={{ width: 44, textAlign: 'right', fontSize: 16, fontWeight: 700, color: C.ink, fontVariantNumeric: 'tabular-nums' }}>
        {c.available ? Math.round(c.score) : '—'}
      </div>
      <div style={{ width: 104, textAlign: 'right', fontSize: 10, fontWeight: 700, letterSpacing: '0.8px', color: col.fg }}>
        {c.available ? c.zone : 'UNAVAILABLE'}
      </div>
    </div>
  );
}

// ⚠️ NO VERSION STAMP ON THE PUBLIC PAGE. "Index version fear_greed_v1" used to be printed at
// the foot of this panel, alongside the window and component minimum. The identifier is an
// implementation detail that means nothing to a reader, and the other two numbers were already
// stated in prose above it — a line repeating them in smaller grey type reads as debug output that
// escaped, which is a strange thing to find at the bottom of a financial product. The version still
// travels in the API payload and the store, where it is load-bearing; it just is not printed here.
function Methodology({ m, components }) {
  if (!m) return null;
  return (
    <div style={{ padding: '14px 16px 18px', fontSize: 12, color: C.text, lineHeight: 1.6 }}>
      <P label="Update frequency" text={m.updateFrequency} />
      <P label="Normalisation" text={m.normalization} />
      <P label="Composite" text={m.composite} />
      <div style={{ marginTop: 14, fontFamily: "'DM Sans',sans-serif", fontSize: 10, letterSpacing: '1px', color: C.dim }}>COMPONENTS</div>
      {(components || []).map((c) => (
        <div key={c.key} style={{ marginTop: 10, paddingLeft: 10, borderLeft: `2px solid ${C.border}` }}>
          <div style={{ fontWeight: 700, color: C.ink, fontSize: 12 }}>
            {c.label}
            <span style={{ marginLeft: 8, fontWeight: 400, color: C.dim, fontSize: 11 }}>
              {c.direction === -1 ? 'higher = more fear' : 'higher = more greed'}
            </span>
          </div>
          <div style={{ color: C.muted, marginTop: 2 }}><b>Calculation.</b> {c.calculation}</div>
          <div style={{ color: C.muted }}><b>Source.</b> {c.source}</div>
        </div>
      ))}
      {/* ⚠️ THE NON-INCLUSION DISCLOSURE IS CURRENTLY OFF, and the methodology ends with the
          component descriptions above. The text is not deleted — it stays in METHODOLOGY.excluded,
          where code comments elsewhere already point for the reasoning behind a component's
          construction. NOT RENDERED rather than hidden: a display:none block still ships four
          paragraphs of disclosure to every reader and is still in the accessibility tree.
          See feature-availability.mjs. */}
      {featureEnabled('fearGreedExclusions') && (
        <>
          <div style={{ marginTop: 16, fontFamily: "'DM Sans',sans-serif", fontSize: 10, letterSpacing: '1px', color: C.dim }}>
            WHAT WE DELIBERATELY DO NOT INCLUDE
          </div>
          {(m.excluded || []).map((x) => (
            <div key={x.name} style={{ marginTop: 8, paddingLeft: 10, borderLeft: `2px solid ${C.border}` }}>
              <div style={{ fontWeight: 700, color: C.ink, fontSize: 12 }}>{x.name}</div>
              <div style={{ color: C.muted }}>{x.why}</div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
const P = ({ label, text }) => (
  <div style={{ marginTop: 8 }}>
    <span style={{ fontWeight: 700, color: C.ink }}>{label}. </span>
    <span style={{ color: C.muted }}>{text}</span>
  </div>
);

// ⚠️ initialData IS THE SERVER'S RENDER OF THIS PAGE, NOT A HINT. app/fear-greed/page.jsx calls the
// same fearGreedPublicPayload the API route calls — the one function that decides what this index
// publishes and what it withholds — so the score, the zone, every component and the methodology are
// in the HTML before any JavaScript runs. Measured on production beforehand: 53 words on a page
// whose entire subject is a number and the reasoning behind it.
export default function FearGreedClient({ initialData = null }) {
  const [data, setData] = useState(initialData);
  // ⚠️ NOT `useState(true)` WHEN THE SERVER ALREADY ANSWERED — the gauge and every component bar
  // replaced by a skeleton for the length of one fetch is a visible regression for an invisible
  // gain.
  const [loading, setLoading] = useState(!initialData);
  const [failed, setFailed] = useState(false);

  // ⚠️ THE FIRST RUN MUST NOT RE-ENTER THE LOADING STATE, or the server render flashes away. The
  // mount effect refreshes the index and announced that by setting loading unconditionally; only
  // the first run is special-cased, so a manual reload still shows that it is working.
  const serverRendered = useRef(!!initialData);
  const load = useCallback(async () => {
    if (serverRendered.current) serverRendered.current = false;
    else setLoading(true);
    try {
      const r = await fetch('/api/fear-greed', { cache: 'no-store' });
      const j = await r.json();
      setData(j); setFailed(false);
    } catch { setData(null); setFailed(true); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const zone = data?.zone?.label ?? data?.zone ?? null;
  // Derived, not stored: there is one source of truth for the reading and these are two views of
  // it, so they cannot fall out of step with the dial the way a second piece of state could.
  const summary = readingSummary(data);
  const recent = recentReadings(data, { limit: 10 });

  return (
    <>
      <BrandStyles />
      <TopNav active="Fear & Greed" />
      <main style={{ maxWidth: 780, margin: '0 auto', padding: '20px 16px 60px' }}>
        {/* ⚠️ THIS PAGE HAD NO HEADING ELEMENT AT ALL. Measured on the build output: h1 = 0, on an
            indexable page in our own sitemap — the gauge rendered the number and nothing named what
            the number was. The words are the page's actual subject and claim nothing the index does
            not already publish; it sits outside the card so it is present whether the index is
            available, unavailable or still loading. */}
        <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 28, fontWeight: 600,
          color: C.ink, margin: '0 0 10px', letterSpacing: '-0.4px' }}>
          Fear &amp; Greed Index
        </h1>

        {/* ── ⚠️ THE SENTENCE. See lib/fear-greed/reading-text.mjs for the five rules behind it ──
            This page had a dial, five zone labels and four numbers, and nowhere did it STATE the
            reading. A reader can see a dial; a snippet, a voice assistant and an answer engine
            cannot — they need a sentence, and a page that does not supply one either gets skipped
            or gets a sentence composed for it out of whatever fragments were nearest.

            ⚠️ AND IT IS RENDERED OUTSIDE THE CARD, so an UNAVAILABLE index still gets a sentence
            saying it is unavailable. The index fails closed by design — "no stored index" is never
            a 50 — and the prose has to fail closed with it rather than going quiet. */}
        {summary && (
          <p style={{ fontSize: 14, lineHeight: 1.65, color: C.text, margin: '0 0 14px' }}>{summary}</p>
        )}

        {failed && <ErrorState onRetry={load} />}

        {!failed && (
          <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
            {loading && <div style={{ padding: 48, textAlign: 'center', color: C.dim, fontSize: 13 }}>Loading…</div>}

            {!loading && data && data.available === false && (
              <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: C.ink }}>INDEX UNAVAILABLE</div>
                {/* ⚠️ NOT A 50. An unavailable index says so; it does not render neutral. */}
                <div style={{ fontSize: 12, color: C.muted, marginTop: 6, maxWidth: 420, margin: '6px auto 0' }}>
                  {data.reason === 'insufficient-components'
                    /* ⚠️ THE THRESHOLD ITSELF IS NOT PUBLISHED. It used to interpolate
                       data.minComponents, which states the refusal rule as an integer. The reader
                       needs to know the index refused and why, not the number it refused at. */
                    ? 'Too few components could be calculated, so no score is published.'
                    : 'The index has not been calculated yet.'}
                </div>
              </div>
            )}

            {!loading && data?.available && (
              <>
                <Gauge score={data.score} zone={zone} asOf={data.asOf} />

                <div style={{ display: 'flex', borderTop: `1px solid ${C.border}`, background: C.surface }}>
                  <Compare label="PREVIOUS CLOSE" point={data.comparisons?.previousClose} />
                  <Compare label="1 WEEK AGO" point={data.comparisons?.weekAgo} />
                  <Compare label="1 MONTH AGO" point={data.comparisons?.monthAgo} />
                </div>

                {/* ⚠️ HEADINGS, NOT STYLED SPANS. This page offered a crawler exactly one heading
                    element — the h1 — above four distinct research sections, so nothing in the
                    document said where the history ended and the component breakdown began. */}
                <div style={{ borderTop: `1px solid ${C.border}`, padding: '10px 16px 0', display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Dot /><h2 style={{ fontSize: 12, fontWeight: 600, color: C.ink, margin: 0 }}>HISTORY</h2>
                </div>
                <FearGreedHistory history={data.history} />

                <RecentReadings rows={recent} />

                <div style={{ borderTop: `1px solid ${C.border}`, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 7, background: C.surface }}>
                  <Dot />
                  <h2 style={{ fontSize: 12, fontWeight: 600, color: C.ink, margin: 0 }}>WHAT IS DRIVING IT</h2>
                  <span style={{ marginLeft: 'auto', fontFamily: "'DM Sans',sans-serif", fontSize: 9, color: C.dim, letterSpacing: '0.8px' }}>
                    {data.componentCount}/{(data.components || []).length} COMPONENTS
                  </span>
                </div>
                {(data.components || []).map((c) => <ComponentRow key={c.key} c={c} />)}

                {/* ── ⚠️ <details>, NOT A useState TOGGLE, AND THAT IS THE WHOLE POINT ──────────
                    The methodology was gated behind `showMethod`, which starts false — so the
                    published calculation and source of every one of the eight components was
                    absent from the served HTML entirely. On a first-party index whose honesty
                    rests on being auditable, the audit trail was the one part of the page a
                    crawler, an answer engine and a reader with no JavaScript could not reach.

                    A native disclosure widget is in the DOM, in the accessibility tree and in the
                    served markup while still closed by default — the same two clicks for a reader,
                    and no JavaScript required for either. It is NOT `display: none` content
                    either, which is the distinction the exclusions block below is still held to:
                    this is collapsed, not hidden. The useState is gone with it. */}
                <details style={{ borderTop: `1px solid ${C.border}` }}>
                  <summary style={{
                    padding: '10px 16px', cursor: 'pointer', listStyle: 'revert',
                    display: 'flex', alignItems: 'center', gap: 10,
                  }}>
                    <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 10, color: C.dim, letterSpacing: '0.8px' }}>
                      {data.componentCount}/{(data.components || []).length} COMPONENTS · {data.historySessions} SESSIONS
                    </span>
                    <span style={{
                      marginLeft: 'auto', border: `1px solid ${C.border2}`, borderRadius: 999,
                      padding: '4px 12px', fontSize: 11, color: C.text,
                    }}>Methodology</span>
                  </summary>
                  <div style={{ borderTop: `1px solid ${C.border}`, background: C.surface }}>
                    <h2 style={{ fontSize: 12, fontWeight: 600, color: C.ink, margin: 0, padding: '10px 16px 0' }}>
                      How the index is calculated
                    </h2>
                    <Methodology
                      m={data.methodology}
                      components={data.componentMeta}
                    />
                  </div>
                </details>
              </>
            )}
          </div>
        )}

        {/* Outside the card and outside the availability branch: these links are useful whether or
            not the index computed today, and they are the page's only outbound research links. */}
        <RelatedResearch />
      </main>
      <Footer />
    </>
  );
}
