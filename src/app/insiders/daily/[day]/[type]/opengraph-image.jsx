import { ImageResponse } from 'next/og';
import { insiderDailyActivity } from '../../../../../lib/insider-queries.mjs';
import { eodCutoffIso } from '../../../../../lib/entitlement-rules.mjs';
import { fmtUsd } from '../../../../../lib/insider-daily.mjs';
import { captionDate, captionName } from '../../../../../lib/caption-style.mjs';
import {
  REPORT_LABEL, isReportDay, isReportType, reportRows,
} from '../../../../../lib/insider-share-report.mjs';

// ── THE PICTURE FACEBOOK ACTUALLY SHOWS ────────────────────────────────────
//
// One 1200x630 card per (day, type), served from this route's own URL. Sharing the 4 December
// Insider Buys report produced the brand wordmark and the room's generic title, because
// sharer.php renders the LINK's Open Graph card and the link was the room. This is the card.
//
// ⚠️ THE URL IS UNIQUE PER REPORT, WHICH IS THE OTHER HALF OF THE FIX. Facebook caches an og:image
// by URL and holds it for a long time; every report sharing /opengraph-image would have been
// served the first picture Facebook ever fetched for this site. A file-based image inside a
// dynamic segment gets its own path per (day, type), so there is nothing to collide.
//
// ⚠️ THE FIGURES COME FROM insiderDailyActivity, THE SAME QUERY THE PAGE AND THE SHARE CARD USE.
// Not a second aggregation, so a Facebook card cannot state a total the research page does not —
// and the same price rule applies: only lines whose price reconciles against the licensed session
// close are summed, and an unstatable total renders as an em dash rather than as $0.
//
// ⚠️ AND IT IS BUILT AT THE FREE TIER'S CUTOFF, because an Open Graph image is fetched by Facebook
// with no session and is then shown to everyone. Rendering it from the Pro dataset would publish,
// to a public cache, the figures that are the paid product.
export const alt = 'Catalyst Pit insider activity report';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 300;

const C = {
  navBg: '#1E5C38',
  green: '#1E5C38',
  greenOnDark: '#5AB87A',
  bg: '#F5F6F3',
  white: '#FFFFFF',
  ink: '#0C1410',
  text: '#1A2018',
  muted: '#5A6458',
  dim: '#8A9088',
  border: '#E0E2DC',
  red: '#A83030',
};

const sans = 'system-ui, "Segoe UI", sans-serif';

export default async function ReportOgImage({ params }) {
  const { day, type } = await params;
  const okDay = isReportDay(day);
  const kind = isReportType(type) ? type : 'both';

  let d = null;
  if (okDay) {
    d = await insiderDailyActivity({
      mode: day, dateField: 'filing', cutoff: eodCutoffIso('free'),
    }).catch(() => null);
  }

  const b = d?.buys || {};
  const s = d?.sells || {};
  // ⚠️ FOUR, AND THE NUMBER IS A HEIGHT BUDGET RATHER THAN A PREFERENCE. 630px holds a 104px brand
  // band, the headline block, the figures and an 86px footer; five rows at the original type sizes
  // ran past the bottom and production drew the third row THROUGH the footer band. The sizes below
  // were tightened in the same pass so four fit with room to spare.
  const rows = reportRows(d, kind, 4);
  const label = (REPORT_LABEL[kind] || REPORT_LABEL.both).toUpperCase();
  const empty = !d?.day || ((b.lines || 0) + (s.lines || 0)) === 0;

  // The two figures the headline carries. A side the report is not about is simply absent.
  const tiles = [];
  if (kind !== 'sells') tiles.push({ k: 'PURCHASES', v: fmtUsd(b.reconciledValue), n: b.lines || 0, tone: C.green });
  if (kind !== 'buys') tiles.push({ k: 'SALES', v: fmtUsd(s.reconciledValue), n: s.lines || 0, tone: C.red });

  return new ImageResponse(
    (
      <div style={{
        width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
        background: C.bg, fontFamily: sans,
      }}>
        {/* ── brand band ────────────────────────────────────────────────── */}
        <div style={{
          display: 'flex', alignItems: 'center', background: C.navBg,
          padding: '0 44px', height: 104,
        }}>
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            <span style={{ fontSize: 46, color: '#FFFFFF', fontFamily: 'Georgia, serif', letterSpacing: '-0.02em' }}>Catalyst</span>
            <span style={{ fontSize: 46, color: C.greenOnDark, fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 700, letterSpacing: '-0.02em' }}>Pit</span>
          </div>
          <div style={{
            marginLeft: 'auto', fontSize: 19, color: 'rgba(255,255,255,0.74)', letterSpacing: '0.1em',
          }}>
            SEC FORM 4 · OPEN-MARKET TRANSACTIONS
          </div>
        </div>

        {/* ── headline and date ─────────────────────────────────────────── */}
        <div style={{ display: 'flex', flexDirection: 'column', padding: '20px 44px 0' }}>
          <div style={{ fontSize: 44, fontWeight: 700, color: C.ink, letterSpacing: '-0.01em' }}>{label}</div>
          {/* ⚠️ THE FILING DATE, IN WORDS, ON THE CARD. A graphic outlives the moment it is posted;
              without the date it reads as "today" forever. */}
          <div style={{ fontSize: 23, color: C.muted, marginTop: 5 }}>
            {d?.day ? `Filed with the SEC on ${captionDate(d.day)}` : 'No report available for this date'}
          </div>
        </div>

        {empty ? (
          <div style={{ display: 'flex', padding: '34px 44px', fontSize: 26, color: C.text }}>
            No open-market insider transactions were filed with the SEC on this date.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', padding: '14px 44px 0' }}>
            {/* ── the figures ───────────────────────────────────────────── */}
            <div style={{ display: 'flex', gap: 18 }}>
              {tiles.map((t) => (
                <div key={t.k} style={{
                  display: 'flex', flexDirection: 'column', background: C.white,
                  border: `2px solid ${C.border}`, borderLeft: `8px solid ${t.tone}`,
                  borderRadius: 10, padding: '10px 16px', minWidth: 230,
                }}>
                  <div style={{ fontSize: 16, color: C.dim, letterSpacing: '0.06em', fontWeight: 600 }}>{t.k}</div>
                  <div style={{ fontSize: 38, fontWeight: 700, color: t.tone, marginTop: 2 }}>{t.v}</div>
                  {/* ⚠️ ONE CHILD, NOT TWO. Satori refuses any element with more than one child
                      that does not declare display:flex, and `{t.n} transaction lines` is two
                      children — an expression and a text node. It threw, the route answered 500,
                      and the page beside it rendered perfectly because this rule is Satori's
                      alone. Every text node in this file is a single string for that reason. */}
                  <div style={{ fontSize: 16, color: C.muted }}>{`${t.n} transaction lines`}</div>
                </div>
              ))}
            </div>

            {/* ── the transactions ──────────────────────────────────────── */}
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 12 }}>
              {rows.map((r) => (
                <div key={`${r.side}-${r.ticker}-${r.value}`} style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  borderTop: `1px solid ${C.border}`, padding: '6px 0',
                }}>
                  <div style={{
                    fontSize: 15, fontWeight: 700, color: '#FFFFFF', borderRadius: 5,
                    background: r.side === 'sell' ? C.red : C.green, padding: '3px 8px',
                  }}>
                    {r.side === 'sell' ? 'SELL' : 'BUY'}
                  </div>
                  <div style={{ fontSize: 23, fontWeight: 700, color: C.ink }}>{r.ticker}</div>
                  {/* Also one child — see the note on the tile above. */}
                  <div style={{
                    fontSize: 19, color: C.muted, overflow: 'hidden', whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis', maxWidth: 520,
                  }}>
                    {`${captionName(r.executive || '')}${r.role ? ` (${r.role})` : ''}`}
                  </div>
                  <div style={{
                    marginLeft: 'auto', fontSize: 23, fontWeight: 700,
                    color: r.side === 'sell' ? C.red : C.green,
                  }}>
                    {fmtUsd(r.value)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── footer ────────────────────────────────────────────────────── */}
        <div style={{
          marginTop: 'auto', display: 'flex', alignItems: 'center',
          background: C.navBg, padding: '0 44px', height: 86,
        }}>
          <div style={{ fontSize: 34, fontWeight: 700, color: '#FFFFFF' }}>CatalystPit.com</div>
          <div style={{ marginLeft: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            <div style={{ fontSize: 17, color: 'rgba(255,255,255,0.78)' }}>
              Totals cover only lines whose price reconciles against the session close
            </div>
            <div style={{ fontSize: 16, color: 'rgba(255,255,255,0.6)' }}>Not investment advice</div>
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
