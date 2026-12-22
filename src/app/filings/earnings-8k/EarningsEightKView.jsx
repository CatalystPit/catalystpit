// The Item 2.02 table. A SERVER COMPONENT: no 'use client', no hooks, no client JS.
//
// ⚠️ THE SAME RAIL AND TYPE SCALE AS THE DISCOVERY BOARD — max-width 1380, padding 16px 24px, taken
// from .cp-body-grid in layout.jsx. A room that sets its own width is how the site started looking
// like two sites.
import { C } from '../../../lib/cp-shared';

const TH = {
  padding: '6px 10px', fontSize: 10, fontWeight: 700, color: C.muted, textAlign: 'left',
  textTransform: 'uppercase', letterSpacing: '0.4px', borderBottom: `1px solid ${C.border}`,
  whiteSpace: 'nowrap',
};
const TD = { padding: '6px 10px', fontSize: 12.5, color: C.text, borderBottom: `1px solid ${C.border}` };

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toISOString().slice(0, 10);
}

export default function EarningsEightKView({ rows, days = 14 }) {
  // ⚠️ THREE STATES, NOT TWO. null = the read failed and that is our problem to say out loud;
  // [] = the SEC genuinely holds no Item 2.02 filings in the window, which on a trading week would
  // itself be news; otherwise, the table.
  const failed = rows == null;
  const list = Array.isArray(rows) ? rows : [];

  return (
    <main style={{ background: C.bg, padding: '0 0 28px' }}>
      <div style={{ maxWidth: 1380, margin: '0 auto', padding: '16px 24px' }}>
        <header style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: C.ink, letterSpacing: '-0.4px' }}>
            Companies That Just Reported Earnings
          </h1>
          <span style={{ fontSize: 12, color: C.muted }}>
            Form 8-K Item 2.02 · Results of Operations and Financial Condition · last {days} days
            {list.length ? ` · ${list.length} filings` : ''}
          </span>
          <a
            href="/market-discovery"
            style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: C.green, textDecoration: 'none' }}
          >
            Market Discovery →
          </a>
        </header>

        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: C.dim, maxWidth: 760, lineHeight: 1.5 }}>
          A company files Item 2.02 when it releases quarterly results. These are reports already
          filed with the SEC, not forecasts — each row links to the filing itself on EDGAR. For historical results and ticker-specific estimates, see the <a href="/earnings-calendar" style={{ color: C.green }}>earnings calendar</a>.
        </p>

        {failed ? (
          <div style={{
            border: `1px solid ${C.border}`, borderRadius: 6, background: C.white,
            padding: '14px', fontSize: 12.5, color: C.dim,
          }}
          >
            We could not read the filing index just now. That is a gap in what we can show rather than
            a statement about the market — companies almost certainly did report. Please try again
            shortly.
          </div>
        ) : (
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 6, background: C.white, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={TH}>Ticker</th>
                    <th style={TH}>Company</th>
                    <th style={TH}>Report date</th>
                    <th style={TH}>Filed</th>
                    <th style={TH}>Filing</th>
                  </tr>
                </thead>
                <tbody>
                  {list.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ ...TD, color: C.dim }}>
                        No Item 2.02 filings in the last {days} days.
                      </td>
                    </tr>
                  ) : list.map((r) => (
                    <tr key={`${r.ticker}-${r.filedAt || r.reportDate}`}>
                      <td style={{ ...TD, fontWeight: 700 }}>
                        <a
                          href={`/ticker/${encodeURIComponent(r.ticker)}`}
                          style={{ color: C.ink, textDecoration: 'none', fontSize: 13 }}
                        >
                          {r.ticker}
                        </a>
                      </td>
                      <td style={{ ...TD, color: C.muted }}>{r.company || '—'}</td>
                      <td style={TD}>{r.reportDate || '—'}</td>
                      <td style={TD}>{fmtDate(r.filedAt)}</td>
                      <td style={TD}>
                        {r.filingUrl ? (
                          <a
                            href={r.filingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: C.green, textDecoration: 'none', fontWeight: 700 }}
                          >
                            SEC →
                          </a>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

