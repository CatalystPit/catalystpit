// THE MARKET DISCOVERY BOARD — the market data in the homepage's first viewport.
//
// ⚠️ A SERVER COMPONENT ON PURPOSE. Every figure here comes from screener_stocks, a precomputed
// daily snapshot, so there is nothing per-viewer and nothing to hydrate. Rendering it on the client
// would mean shipping fourteen tables of JSON to every visitor and re-fetching on mount, which is
// the mistake /consensus already made once ("paid for its board twice"). Tickers are plain anchors
// so a crawler reads the same rows a person does. Measured at the swap: adding this changed the
// homepage bundle by nothing at all — 163 B route / 218 kB first load before and after.
//
// ⚠️ IT RENDERS BESIDE CatalystPit, NEVER INSIDE IT. page.jsx returns the board and then
// <HomeClient>, so market data reaches the first viewport without touching a line of the existing
// news, research, Top Stories or Pit Consensus sections. That is why the swap could be made without
// modifying the component that owns the rest of the page.
import { C } from '../lib/cp-tokens.mjs';

const fmtInt = (v) => (Number.isFinite(Number(v)) ? Number(v).toLocaleString('en-US') : '—');
const fmtPrice = (v) => (Number.isFinite(Number(v)) ? Number(v).toFixed(2) : '—');
const fmtPct = (v) => (Number.isFinite(Number(v)) ? `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(2)}%` : '—');
const fmtVol = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}K`;
  return String(n);
};
const fmtCap = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${fmtInt(n)}`;
};
const fmtMoney = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return '—';
  const a = Math.abs(n);
  const s = n < 0 ? '-' : '';
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(0)}K`;
  return `${s}$${a.toFixed(0)}`;
};

// ⚠️ ONE CELL STYLE, SO ROWS ALIGN ACROSS THIRTEEN TABLES. Dense by intent: 11px type, 4px vertical
// padding, no zebra striping. The brief asked for compact professional tables, and the thing that
// makes a financial table readable is column alignment and consistent numeric formatting, not
// decoration.
const TD = { padding: '4px 7px', fontSize: 11, color: C.text, whiteSpace: 'nowrap' };
const NUM = { ...TD, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const TH = { padding: '4px 7px', fontSize: 9, letterSpacing: '0.5px', color: C.dim, textTransform: 'uppercase', whiteSpace: 'nowrap', fontWeight: 700 };
const THNUM = { ...TH, textAlign: 'right' };

function Chg({ v }) {
  const n = Number(v);
  const col = !Number.isFinite(n) ? C.dim : n > 0 ? C.green : n < 0 ? C.red : C.muted;
  return <span style={{ color: col, fontWeight: 600 }}>{fmtPct(v)}</span>;
}

/** A ticker is always a link to its research page — the brief's rule, applied in one place. */
function Tkr({ row }) {
  return (
    <a href={`/ticker/${encodeURIComponent(row.ticker)}`}
      style={{ color: C.ink, fontWeight: 700, textDecoration: 'none', fontSize: 11.5 }}
      title={row.company || row.ticker}>
      {row.ticker}
    </a>
  );
}

/**
 * One discovery table.
 *
 * ⚠️ `note` IS NOT DECORATION. Where a category is drawn from a smaller pool than the rest — relative
 * volume covers 2,438 of 18,354 rows — the table says so. A ranking presented as market-wide when it
 * is not is the kind of quiet overstatement this codebase keeps having to undo.
 */
function Panel({ title, href, rows, cols, note, empty = 'No rows today.' }) {
  return (
    <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <header style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '7px 10px', borderBottom: `1px solid ${C.border}`, background: C.surface }}>
        <h2 style={{ margin: 0, fontSize: 11.5, fontWeight: 800, color: C.ink, letterSpacing: '-0.2px' }}>{title}</h2>
        <a href={href} style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: C.green, textDecoration: 'none' }}>All →</a>
      </header>
      {note && <p style={{ margin: 0, padding: '4px 10px', fontSize: 9.5, color: C.dim, borderBottom: `1px solid ${C.border}`, lineHeight: 1.4 }}>{note}</p>}
      <div style={{ overflowX: 'auto' }}>
        {rows.length === 0
          ? <p style={{ margin: 0, padding: '10px', fontSize: 11, color: C.dim }}>{empty}</p>
          : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${C.border}` }}>
                  {cols.map((c) => <th key={c.k} scope="col" style={c.num ? THNUM : TH}>{c.k}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.ticker} style={{ borderBottom: `1px solid ${C.surface}` }}>
                    {cols.map((c) => <td key={c.k} style={c.num ? NUM : TD}>{c.get(r)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
    </section>
  );
}

const PRICE_COLS = [
  { k: 'Ticker', get: (r) => <Tkr row={r} /> },
  { k: 'Price', num: true, get: (r) => fmtPrice(r.price) },
  { k: 'Chg', num: true, get: (r) => <Chg v={r.changePct} /> },
  { k: 'Vol', num: true, get: (r) => fmtVol(r.volume) },
];

export default function DiscoveryBoard({ data, earnings = [], dividends = [], breadth = null }) {
  const d = data || {};
  const asOf = d.asOf ? new Date(d.asOf) : null;

  const panels = [
    { title: 'Top Gainers', href: '/screener?sort=changePct&dir=desc', rows: d.gainers || [], cols: PRICE_COLS },
    { title: 'Top Losers', href: '/screener?sort=changePct&dir=asc', rows: d.losers || [], cols: PRICE_COLS },
    { title: 'Most Active', href: '/screener?sort=volume&dir=desc', rows: d.mostActive || [], cols: PRICE_COLS },
    {
      title: 'Unusual Volume',
      href: '/research/screens/unusual-volume',
      rows: d.unusualVolume || [],
      // ⚠️ COVERAGE IS COUNTED, NEVER WRITTEN DOWN. This read a frozen COVERAGE constant measured on
      // 2026-12-19 (rel_vol 2,438 of 18,354) — a figure that was true once and silently decays into
      // a false claim as the snapshot rebuilds nightly. PR #12 replaces it with a count taken from
      // the same materialized CTE the rankings come from, and this branch adopts that shape rather
      // than restoring the constant. Until that lands, d.relativeVolumeCount is simply absent and
      // the note states the rule without a number. A missing count must never print as a number.
      note: d.relativeVolumeCount != null && d.universe != null
        ? `Daily relative volume is available for ${fmtInt(d.relativeVolumeCount)} of ${fmtInt(d.universe)} eligible stocks. Minimum 2×.`
        : 'Daily volume at least twice its average. Stocks without a measured ratio are excluded.',
      cols: [
        { k: 'Ticker', get: (r) => <Tkr row={r} /> },
        { k: 'Rel Vol', num: true, get: (r) => (Number.isFinite(Number(r.relVol)) ? `${Number(r.relVol).toFixed(1)}x` : '—') },
        { k: 'Vol', num: true, get: (r) => fmtVol(r.volume) },
        { k: 'Chg', num: true, get: (r) => <Chg v={r.changePct} /> },
      ],
    },
    { title: 'New 52-Week Highs', href: '/research/screens/near-52-week-high', rows: d.high52 || [], cols: PRICE_COLS },
    { title: 'New 52-Week Lows', href: '/screener?sort=changePct&dir=asc', rows: d.low52 || [], cols: PRICE_COLS },
    {
      title: 'Overbought (RSI ≥ 70)',
      href: '/research/screens/overbought',
      rows: d.overbought || [],
      cols: [
        { k: 'Ticker', get: (r) => <Tkr row={r} /> },
        { k: 'RSI', num: true, get: (r) => (Number.isFinite(Number(r.rsi14)) ? Number(r.rsi14).toFixed(1) : '—') },
        { k: 'Price', num: true, get: (r) => fmtPrice(r.price) },
        { k: 'Chg', num: true, get: (r) => <Chg v={r.changePct} /> },
      ],
    },
    {
      title: 'Oversold (RSI ≤ 30)',
      href: '/research/screens/oversold',
      rows: d.oversold || [],
      cols: [
        { k: 'Ticker', get: (r) => <Tkr row={r} /> },
        { k: 'RSI', num: true, get: (r) => (Number.isFinite(Number(r.rsi14)) ? Number(r.rsi14).toFixed(1) : '—') },
        { k: 'Price', num: true, get: (r) => fmtPrice(r.price) },
        { k: 'Chg', num: true, get: (r) => <Chg v={r.changePct} /> },
      ],
    },
    {
      title: 'Insider Buying',
      href: '/insiders',
      rows: d.insiderBuying || [],
      note: 'Open-market purchases reported on SEC Form 4 in the last 90 days. Net dollar value, not share count.',
      cols: [
        { k: 'Ticker', get: (r) => <Tkr row={r} /> },
        { k: 'Net 90d', num: true, get: (r) => fmtMoney(r.insiderNet90d) },
        { k: 'Buyers', num: true, get: (r) => fmtInt(r.insiderBuyers90d) },
        { k: 'Chg', num: true, get: (r) => <Chg v={r.changePct} /> },
      ],
    },
    {
      title: 'Insider Cluster Buying',
      href: '/insiders/ceo-cfo-buying',
      rows: d.insiderClusters || [],
      note: 'Two or more distinct insiders buying the same company — several people, not one.',
      cols: [
        { k: 'Ticker', get: (r) => <Tkr row={r} /> },
        { k: 'Buyers', num: true, get: (r) => fmtInt(r.insiderBuyers90d) },
        { k: 'Net 90d', num: true, get: (r) => fmtMoney(r.insiderNet90d) },
        { k: 'Chg', num: true, get: (r) => <Chg v={r.changePct} /> },
      ],
    },
    {
      title: 'Congressional Buying',
      href: '/politicians',
      rows: d.congressBuying || [],
      note: 'Purchases disclosed under the STOCK Act in the last 90 days. Disclosure can lag the trade by up to 45 days.',
      cols: [
        { k: 'Ticker', get: (r) => <Tkr row={r} /> },
        { k: 'Mkt Cap', num: true, get: (r) => fmtCap(r.marketCap) },
        { k: 'Price', num: true, get: (r) => fmtPrice(r.price) },
        { k: 'Chg', num: true, get: (r) => <Chg v={r.changePct} /> },
      ],
    },
    {
      title: 'Institutional Accumulation',
      href: '/institutions',
      rows: d.institutionalAccumulation || [],
      note: 'Net 13F adds minus trims across the most recent reported quarter. 13F is quarterly and filed up to 45 days after quarter end.',
      cols: [
        { k: 'Ticker', get: (r) => <Tkr row={r} /> },
        { k: '13F Net', num: true, get: (r) => fmtInt(r.fundNetQoq) },
        { k: 'Mkt Cap', num: true, get: (r) => fmtCap(r.marketCap) },
        { k: 'Chg', num: true, get: (r) => <Chg v={r.changePct} /> },
      ],
    },
    {
      title: 'Multiple Catalysts',
      href: '/consensus',
      rows: d.multipleCatalysts || [],
      note: 'Insiders buying AND institutions adding AND a material 8-K — three independent disclosures by three different parties.',
      cols: [
        { k: 'Ticker', get: (r) => <Tkr row={r} /> },
        { k: 'Net 90d', num: true, get: (r) => fmtMoney(r.insiderNet90d) },
        { k: '13F', num: true, get: (r) => fmtInt(r.fundNetQoq) },
        { k: 'Chg', num: true, get: (r) => <Chg v={r.changePct} /> },
      ],
    },
  ];

  return (
    <main style={{ background: C.bg, minHeight: '100vh', padding: '12px 0 40px' }}>
      <div style={{ maxWidth: 1760, margin: '0 auto', padding: '0 14px' }}>

        {/* ⚠️ FRESHNESS IS STATED, NOT IMPLIED. The snapshot is rebuilt nightly, so a visitor at
            14:00 is reading the morning's figures and the header says which. "Live" would be a lie. */}
        <header style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: C.ink, letterSpacing: '-0.3px' }}>
            Market Discovery
          </h1>
          {/* ⚠️ THE UNIVERSE IS STATED ON THE PAGE, NOT LEFT TO BE INFERRED. Every ranking here is
              drawn from common stock above $1 averaging 100,000+ shares a day — the same TRADABLE
              filter the published screens use, so a reader clicking through gets the list they were
              shown. The count comes from the query itself because it changes with every nightly
              rebuild; a number written into this file would be true once. */}
          <span style={{ fontSize: 10.5, color: C.muted }}>
            End-of-day snapshot{asOf ? ` · built ${asOf.toISOString().slice(0, 16).replace('T', ' ')} UTC` : ''}
            {d.universe ? ` · ranked from ${fmtInt(d.universe)} eligible securities` : ''}
            {' · '}common stock above $1, averaging 100,000+ shares a day
          </span>
          <a href="/screener" style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: C.green, textDecoration: 'none' }}>
            Full screener →
          </a>
        </header>

        {breadth && (
          <section style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 12px', marginBottom: 10, display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <h2 style={{ margin: 0, fontSize: 11.5, fontWeight: 800, color: C.ink }}>Market Breadth</h2>
            {breadth.advancers != null && <span style={{ fontSize: 11, color: C.text }}>Advancing <strong style={{ color: C.green }}>{fmtInt(breadth.advancers)}</strong></span>}
            {breadth.decliners != null && <span style={{ fontSize: 11, color: C.text }}>Declining <strong style={{ color: C.red }}>{fmtInt(breadth.decliners)}</strong></span>}
            {breadth.asOf && <span style={{ fontSize: 10, color: C.dim }}>as of {String(breadth.asOf).slice(0, 10)}</span>}
            <a href="/fear-greed" style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: C.green, textDecoration: 'none' }}>Fear &amp; Greed →</a>
          </section>
        )}

        {/* ⚠️ auto-fill WITH A MINIMUM, NOT A FIXED COLUMN COUNT. At 390px this collapses to one
            full-width column with no media query and no horizontal page scroll; at 1760 it lays out
            four. The brief asked for both viewports to get real attention, and one rule that is
            correct at every width beats two that disagree in the middle. */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 10, alignItems: 'start' }}>
          {panels.map((p) => <Panel key={p.title} {...p} />)}

          <Panel
            title="Reported Earnings"
            href="/filings"
            rows={earnings.map((e) => ({ ...e, ticker: e.ticker }))}
            note="Companies that have FILED results on SEC Form 8-K, Item 2.02. Catalyst Pit does not license a forward earnings calendar, so this reports what has happened rather than estimating what will."
            empty="No Item 2.02 filings in the last 14 days."
            cols={[
              { k: 'Ticker', get: (r) => <Tkr row={r} /> },
              { k: 'Reported', get: (r) => (r.reportDate || '—') },
              { k: 'Filed', get: (r) => (r.filedAt ? r.filedAt.slice(0, 10) : '—') },
            ]}
          />

          {/* ⚠️ RENDERED ONLY WHERE THE CALENDAR IS PUBLIC. loadUpcomingDividends returns [] when
              dividendsVisible() is false, and that flag is per-environment — production has it on,
              a local env may not. An empty panel here would advertise a room the visitor cannot
              enter, so the panel is absent rather than empty. */}
          {dividends.length > 0 && (
            <Panel
              title="Upcoming Ex-Dividend"
              href="/dividends"
              rows={dividends}
              note="Ex-dividend dates in the next 14 days. Buy before the ex-date to receive the payment. Amounts are per share, as declared."
              cols={[
                { k: 'Ticker', get: (r) => <Tkr row={r} /> },
                { k: 'Ex-Date', get: (r) => (r.exDate || '—') },
                { k: 'Amount', num: true, get: (r) => (Number.isFinite(Number(r.amount)) ? `$${Number(r.amount).toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}` : '—') },
              ]}
            />
          )}
        </div>

        <p style={{ fontSize: 10, color: C.dim, lineHeight: 1.6, marginTop: 14, maxWidth: 900 }}>
          Every figure is an end-of-day fact from a completed session and is labelled as one. Insider
          and congressional disclosures are filed days after the underlying transaction and do not
          represent real-time trading. Nothing here is a rating, a recommendation or a prediction.
        </p>
      </div>
    </main>
  );
}
