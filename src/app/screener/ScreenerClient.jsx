'use client';
import { screenQuery, readScreen, lastValidPage, SCREEN_PARAMS } from '../../lib/screener-state.mjs';
import { SCREEN_COLUMNS, SCREEN_SORT_KEYS, SCREEN_VIEWS, MAX_CUSTOM_COLUMNS, DEFAULT_CUSTOM_COLUMNS, customColumns, resultColumns, parseTickerSearch } from '../../lib/screener-layout.mjs';
import ChartGrid from './ChartGrid';
import { comparisonLink, workspaceLink, parseSymbols } from '../../lib/research/chart-workspace.mjs';
import ScreenEvidence, { EvidenceButton } from './ScreenEvidence';
import { evidenceCriteria } from '../../lib/screener-evidence.mjs';
import ErrorState from '../../components/ErrorState';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { C, Skel, Dot, TopNav, Footer, BrandStyles, TickerLogo } from '../../lib/cp-shared';
import { NO_ADS } from '../../lib/adsense.mjs';
import { useTickerHover, TickerHoverPreview } from '../../components/TickerHoverChart';
import DateText from '../../lib/date-text.mjs';
// ⚠️ THE PRESETS MOVED OUT OF THIS FILE AND THAT IS LOAD-BEARING, NOT TIDYING. They are now run on
// the SERVER too, to publish a handful of named screens as crawlable research, and a second copy of
// a screen's conditions is the one thing that must not exist: the page would state criteria in
// prose that this dropdown does not apply, and a reader clicking through would land on a different
// list from the one they were shown. See lib/screener-presets.mjs.
import { PRESETS, PRESET_VIEW, PUBLIC_SCREENS, screenHref } from '../../lib/screener-presets.mjs';

// Stock Screener — composable filters over our screener_stocks universe (/api/screener). Proprietary
// evidence filters are live now; descriptive/fundamental filters render "coming soon" until a
// bulk market-data feed is connected. Catalyst Pit design system; no third-party embeds.

const REAL_CATS = ['Descriptive', 'Fundamental', 'Technical', 'Performance', 'Ownership', 'News', 'ETF'];
const CATS = [...REAL_CATS, 'All'];   // Descriptive first (default), All last

const num0 = (n) => (n == null || !Number.isFinite(Number(n))) ? '—' : Math.round(n).toLocaleString();
const num2 = (n) => (n == null || !Number.isFinite(Number(n))) ? '—' : Number(n).toFixed(2);
const pct = (n) => (n == null || !Number.isFinite(Number(n))) ? '—' : `${n > 0 ? '+' : ''}${Number(n).toFixed(2)}%`;
const price = (n) => (n == null || !Number.isFinite(Number(n))) ? '—' : `$${Number(n).toFixed(2)}`;
const cap = (n) => { if (n == null || !Number.isFinite(Number(n))) return '—'; if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`; if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`; if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`; return `$${Math.round(n).toLocaleString()}`; };
const vol = (n) => { if (n == null || !Number.isFinite(Number(n))) return '—'; if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`; if (n >= 1e3) return `${(n / 1e3).toFixed(0)}K`; return String(Math.round(n)); };
const money = (n) => { if (n == null || !Number.isFinite(Number(n))) return '—'; const a = Math.abs(n); const s = n < 0 ? '-' : ''; if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`; if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`; if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(0)}K`; return `${s}$${Math.round(a)}`; };
const yesNo = (b) => b
  ? <span style={{ fontSize: 10, fontWeight: 700, color: C.green, background: C.greenLight, borderRadius: 3, padding: '2px 6px' }}>YES</span>
  : <span style={{ color: C.dim }}>—</span>;

// Shared whitelist: display and sort cannot diverge. All values in the table are the
// exact values used by the completed-session filter and order.
const plainPct = n => n == null || !Number.isFinite(Number(n)) ? '—' : `${Number(n).toFixed(2)}%`;
const fmt = { text: v => v == null || v === '' ? '—' : String(v), price, cap, vol, number: num2,
  integer: num0, signedPct: pct, pct: plainPct, ratio: v => v == null ? '—' : `${num2(v)}×`,
  bool: v => v == null ? '—' : v ? 'Yes' : 'No', money };
const COL = Object.fromEntries(Object.entries(SCREEN_COLUMNS).map(([key, [label, format, pit]]) => [
  key, { label, fmt: fmt[format], sort: key, pit, align: format === 'text' ? 'left' : format === 'bool' ? 'center' : 'right',
    color: format === 'signedPct' || format === 'money' },
]));
const SORTS = SCREEN_SORT_KEYS;
const DEFAULT_QUERY = screenQuery({ filters: {}, sort: 'insiderNet90d', dir: 'desc', page: 0 }, true);
const VIEWS = SCREEN_VIEWS;

// ⚠️ DERIVED FROM THE COLUMNS, NOT A SECOND LIST TO KEEP IN STEP. A view is Pro-only exactly when it
// renders a Pro aggregate column, so adding such a column to a view gates that view automatically —
// the opposite of how these eight fields came to be published in the first place. The names mirror
// PRO_AGGREGATE_FIELDS in lib/screener-entitlement.mjs, which is the server's authority; a suite
// asserts the two cannot drift.
const PRO_AGGREGATE_COLS = new Set([
  'insiderNet90d', 'insiderBuyers90d', 'insiderBuy90d', 'insiderSell90d',
  'congressNet90d', 'congressBuy90d', 'fundNetQoq', 'consensusScore',
]);
// ⚠️ A VIEW IS LOCKED ONLY IF *EVERY* COLUMN IN IT IS GATED. Written as `.some()` this over-reached and
// production QA caught it: the News view is [hasMaterial8k, insiderBuy90d, changePct], so one gated
// column locked a view whose other two are ordinary open data — denying Free readers something they are
// meant to have, which is the mirror image of the bug this task is about. Ownership is entirely gated
// columns, so it still locks.
const viewIsProOnly = (v) => {
  const cs = VIEWS[v] || [];
  return cs.length > 0 && cs.every((c) => PRO_AGGREGATE_COLS.has(c));
};

// ⚠️ AND A PARTIALLY-GATED VIEW SIMPLY DROPS THE GATED COLUMNS. The server already strips those keys from
// every row, so rendering the header would produce a permanently empty column — a worse answer than not
// offering it, because an empty cell reads as "no insider buying" rather than "not your tier".
const visibleCols = (v, isPro) => (VIEWS[v] || VIEWS.Overview)
  .filter((c) => isPro === true || !PRO_AGGREGATE_COLS.has(c));

// The PRESETS map and the published screens now live in lib/screener-presets.mjs — see the import
// at the top of this file for why.
// ═══════════════════════════════════════════════════════════════════════════
//  THE PUBLISHED SCREENS — THE CRAWLABLE RESEARCH HALF OF THIS PAGE
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ WHAT THE PAGE MEASURED BEFORE THIS. 905 words, 50 ticker links — the default unfiltered
// opening table, in whatever order the default ranking produced, on the URL that owns "stock
// screener". Real rows answering no question. See lib/screener-presets.mjs PUBLIC_SCREENS for the
// five rules these sections are held to, including the one that disqualified the four screens
// anybody would reach for first.
//
// ⚠️ SIX ROWS PER SCREEN, NOT SIXTY, AND THE COUNT IS PRINTED. "6 of 513 matching" is more useful
// than 513 rows and it is also the difference between research and a link farm. The interactive
// screener is one click away through a link carrying the screen's own conditions.

/** The numbers that justify a row's inclusion, formatted by what they are. */
const SCREEN_COL = {
  relVol: { label: 'Rel vol', fmt: (v) => (v == null ? '—' : `${Number(v).toFixed(1)}x`), align: 'right' },
  volume: { label: 'Volume', fmt: vol, align: 'right' },
  changePct: { label: 'Chg %', fmt: pct, align: 'right', signed: true },
  rsi14: { label: 'RSI(14)', fmt: (v) => (v == null ? '—' : Number(v).toFixed(1)), align: 'right' },
  perf1m: { label: '1M', fmt: pct, align: 'right', signed: true },
  perf3m: { label: '3M', fmt: pct, align: 'right', signed: true },
  marketCap: { label: 'Mkt cap', fmt: cap, align: 'right' },
  roe: { label: 'ROE', fmt: (v) => (v == null ? '—' : `${Number(v).toFixed(1)}%`), align: 'right' },
  netMargin: { label: 'Net margin', fmt: (v) => (v == null ? '—' : `${Number(v).toFixed(1)}%`), align: 'right' },
  revGrowthTtm: { label: 'Rev growth', fmt: (v) => (v == null ? '—' : `${Number(v).toFixed(1)}%`), align: 'right' },
  sector: { label: 'Sector', fmt: (v) => v || '—', align: 'left' },
};

const sTh = {
  padding: '6px 10px', fontSize: 10, letterSpacing: '0.5px', color: C.dim,
  fontWeight: 600, whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border}`,
};
const sTd = {
  padding: '6px 10px', fontSize: 12, color: C.text, whiteSpace: 'nowrap',
  borderBottom: `1px solid ${C.surface}`,
};

function ScreenSection({ screen, bindHover }) {
  const cols = (screen.columns || []).filter((c) => SCREEN_COL[c]);
  return (
    <section aria-labelledby={`cp-scr-${screen.slug}`} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ padding: '10px 14px', borderBottom: `1px solid ${C.border}`, background: C.surface, display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <h3 id={`cp-scr-${screen.slug}`} style={{ fontSize: 13, fontWeight: 700, color: C.ink, margin: 0 }}>
          <a href={'/research/screens/' + screen.slug} style={{color:C.green}}>{screen.heading}</a>
        </h3>
        {/* ⚠️ THE COUNT IS THE MATCHING TOTAL, NOT THE ROW COUNT. "6 of 513" tells a reader this is
            a sample and roughly how selective the screen is; printing "6" alone would imply the
            whole answer is six companies. */}
        <span style={{ marginLeft: 'auto', fontSize: 10, color: C.dim, letterSpacing: '0.6px', whiteSpace: 'nowrap' }}>
          {screen.total > 0
            ? <>{Math.min(screen.rows.length, screen.total)} OF {screen.total.toLocaleString()} MATCHING</>
            : <>NO MATCHES</>}
        </span>
      </div>

      <p style={{ margin: 0, padding: '10px 14px 0', fontSize: 12.5, color: C.ink, fontWeight: 600, lineHeight: 1.5 }}>
        {screen.question}
      </p>
      {/* The criteria in words, beside the rows they produced. Same object, same file — see
          lib/screener-presets.mjs rule 1. */}
      <p style={{ margin: 0, padding: '4px 14px 10px', fontSize: 11.5, color: C.muted, fontWeight: 300, lineHeight: 1.55 }}>
        {screen.criteria}
      </p>

      {/* ⚠️ RULE 3 — AN EMPTY SCREEN IS AN ANSWER AND SAYS SO IN ITS OWN WORDS. A screen whose query
          FAILED never reaches this component at all; lib/screener-screens.mjs drops it. So this
          branch can state a fact about the market without risking stating it about an outage. */}
      {screen.total === 0 || !screen.rows.length ? (
        <div style={{ padding: '14px', fontSize: 12, color: C.muted, borderTop: `1px solid ${C.border}` }}>
          Nothing in the universe met these criteria at the last rebuild. That is the screen&apos;s
          answer for today, not a loading state.
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th scope="col" style={{ ...sTh, textAlign: 'left' }}>Ticker</th>
                <th scope="col" style={{ ...sTh, textAlign: 'left' }}>Company</th>
                {cols.map((c) => (
                  <th key={c} scope="col" style={{ ...sTh, textAlign: SCREEN_COL[c].align }}>{SCREEN_COL[c].label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {screen.rows.map((r) => (
                <tr key={r.ticker} className="row-hov">
                  <td style={sTd}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} {...(bindHover ? bindHover(r.ticker) : {})}>
                      <TickerLogo symbol={r.ticker} size={16} />
                      {/* A real anchor. Every row in this section is reachable and crawlable
                          without a browser, which is the entire point of the section. */}
                      <a href={`/ticker/${encodeURIComponent(r.ticker)}`} style={{ fontWeight: 700, color: C.green, textDecoration: 'none' }}>{r.ticker}</a>
                    </span>
                  </td>
                  <td style={{ ...sTd, color: C.muted, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.company || '—'}</td>
                  {cols.map((c) => {
                    const def = SCREEN_COL[c];
                    const v = r[c];
                    const col = def.signed && v != null && !isNaN(v)
                      ? (Number(v) > 0 ? C.green : Number(v) < 0 ? C.red : C.muted)
                      : undefined;
                    return (
                      <td key={c} style={{ ...sTd, textAlign: def.align, color: col, fontWeight: def.signed ? 600 : 400, fontVariantNumeric: 'tabular-nums' }}>
                        {def.fmt(v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ padding: '9px 14px', borderTop: `1px solid ${C.border}` }}>
        {/* ⚠️ A REAL href CARRYING THE SCREEN'S OWN CONDITIONS, so the list shown here and the list
            the reader lands on come out of the same object. screenHref encodes the merged
            conditions — floor included — in the same `f` shape this component writes to the URL
            itself. A button would have made this section's own results unreachable, which is the
            defect it was built to fix. */}
        <a href={screenHref(screen)} style={{ fontSize: 12, fontWeight: 600, color: C.green, textDecoration: 'none' }}>
          Open this screen in the screener →
        </a>
      </div>
    </section>
  );
}

/**
 * All the published screens, with the rooms that answer the questions this page may not.
 *
 * ⚠️ THE "ELSEWHERE" LINKS ARE NOT FILLER. Insider Buying, Insider Accumulation, Congress Buying
 * and Institutional Accumulation are the four best screens in the dropdown and all four are illegal
 * to publish here, because /api/screener refuses a Pro-aggregate filter to a non-Pro caller and a
 * crawler is always one. The research itself is not gated — /insiders and /politicians each
 * server-render it — so the honest move is to say where it is rather than to omit the subject.
 */
function PublishedScreens({ data, bindHover }) {
  if (!data?.screens?.length) return null;
  return (
    <section aria-labelledby="cp-scr-screens" style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <h2 id="cp-scr-screens" style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 22, fontWeight: 600, color: C.ink, margin: '0 0 4px', letterSpacing: '-0.3px' }}>
          Screens with results today
        </h2>
        <p style={{ margin: 0, fontSize: 12.5, color: C.muted, fontWeight: 300, lineHeight: 1.6 }}>
          Each screen below states its criteria, how many of the{' '}
          {data.universe ? data.universe.toLocaleString() : ''} securities in the universe matched,
          and the numbers that put each company on the list.
          {/* ⚠️ "REBUILT", NOT "AS OF" — AND THE DISTINCTION IS A STANDING RULE HERE, NOT A
              PEDANTRY. screener_stocks carries updated_at, which is when the row was last written,
              and no column saying which trading session its price came from. Calling a rebuild
              timestamp a market date would be confusing one clock for another. */}
          {data.updatedAt ? (
            <> Screener values last rebuilt{' '}
              <DateText value={data.updatedAt} format={rebuiltAt} />.
            </>
          ) : null}
          {' '}Prices and technicals are previous-session closes from our own licensed daily bars.
        </p>
      </div>

      {data.screens.map((s) => <ScreenSection key={s.slug} screen={s} bindHover={bindHover} />)}

      <div style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: '12px 14px' }}>
        <h3 style={{ fontSize: 12, fontWeight: 700, color: C.ink, margin: '0 0 6px' }}>
          More disclosure research
        </h3>
        <p style={{ margin: 0, fontSize: 11.5, color: C.muted, fontWeight: 300, lineHeight: 1.6 }}>
          Screen insider, congressional and institutional disclosures using the Presets above, without an account. Read the underlying research filing by filing:{' '}
          <a href="/insiders" style={{ color: C.green }}>insider buying and selling</a>,{' '}
          <a href="/politicians" style={{ color: C.green }}>congressional stock trades</a>,{' '}
          <a href="/institutions" style={{ color: C.green }}>13F institutional holdings</a> and{' '}
          <a href="/heatmap" style={{ color: C.green }}>sector performance</a>. 
        </p>
      </div>
    </section>
  );
}
const rebuiltAt = (s) => new Date(s).toLocaleString('en-US', {
  timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
}) + ' UTC';

const inputStyle = { width: 72, height: 26, borderRadius: 5, border: `1px solid ${C.border}`, padding: '0 7px', fontSize: 11.5, fontFamily: "'DM Sans',sans-serif", outline: 'none' };
const selStyle = { height: 26, borderRadius: 5, border: `1px solid ${C.border}`, padding: '0 7px', fontSize: 11.5, fontFamily: "'DM Sans',sans-serif", background: C.white, cursor: 'pointer', outline: 'none' };

// Compact Finviz-style unit: label + dropdown on ONE line. Predefined metric options + Custom range.
function FilterControl({ def, val, onChange }) {
  const disabled = !def.available;
  const opts = def.opts || [];
  const isRange = def.type === 'range';
  const activeIdx = val ? opts.findIndex((o) => JSON.stringify(o.cond) === JSON.stringify(val)) : -1;
  const [custom, setCustom] = useState(false);
  const isCustomVal = !!val && activeIdx === -1;
  const showInputs = isRange && (custom || isCustomVal);
  const active = !!val;
  const selVal = activeIdx >= 0 ? String(activeIdx) : ((val || custom) ? 'custom' : '');
  const pick = (e) => {
    const v = e.target.value;
    if (v === '') { setCustom(false); onChange(null); }
    else if (v === 'custom') setCustom(true);
    else { setCustom(false); onChange(opts[Number(v)].cond); }
  };
  const sel = { flex: '1 1 auto', minWidth: 0, height: 23, borderRadius: 4, padding: '0 3px', fontSize: 11, fontFamily: "'DM Sans',sans-serif", cursor: disabled ? 'default' : 'pointer', outline: 'none', border: `1px solid ${active ? C.green : C.border}`, background: active ? C.greenLight : C.white, color: active ? C.green : C.text, fontWeight: active ? 600 : 400 };
  const inp = { width: 58, height: 22, borderRadius: 4, border: `1px solid ${C.border}`, padding: '0 5px', fontSize: 11, outline: 'none' };
  return (
    <div className="cp-screen-filter" style={{ opacity: disabled ? 0.5 : 1, display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <div className="cp-screen-filter-row" style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
        <span title={def.label} style={{ fontSize: 10.5, color: def.pit ? C.green : C.muted, fontWeight: def.pit ? 700 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: '0 1 auto', maxWidth: '52%' }}>
          {def.pit && '◆'}{def.label}
        </span>
        <select aria-label={def.label} disabled={disabled} value={selVal} onChange={pick} style={sel}>
          <option value="">Any</option>
          {opts.map((o, i) => <option key={i} value={i}>{o.label}</option>)}
          {isRange && <option value="custom">Custom…</option>}
        </select>
        {disabled && <span style={{ fontSize: 8, color: C.dim, flexShrink: 0 }}>soon</span>}
      </div>
      {showInputs && (
        <div style={{ display: 'flex', gap: 4, alignItems: 'center', paddingLeft: 2 }}>
          <input aria-label={def.label + " minimum"} type="number" placeholder="min" value={val?.min ?? ''} onChange={(e) => onChange({ ...(val || {}), min: e.target.value })} style={inp} />
          <span style={{ color: C.dim, fontSize: 10 }}>–</span>
          <input aria-label={def.label + " maximum"} type="number" placeholder="max" value={val?.max ?? ''} onChange={(e) => onChange({ ...(val || {}), max: e.target.value })} style={inp} />
        </div>
      )}
    </div>
  );
}

export default function ScreenerClient({ initialData = null, initialScreens = null }) {
  const router = useRouter();
  const [meta, setMeta] = useState(null);
  const [filters, setFilters] = useState({});
  // Default sort is a MEASURED QUANTITY, not a composite. The old default ranked the whole screener
  // by a 0-100 blend (execs*20 + value/250k*20 + members*25 + netFunds*18, times 1.6 or 2.4), so the
  // first thing every user saw was ordered by a number nobody could explain.
  const [sort, setSortValue] = useState('insiderNet90d');
  const [dir, setDir] = useState('desc');
  // ⚠️ A SECONDARY SORT KEY, PRESENT ONLY WHEN A LINK ASKS FOR ONE. Two discovery rankings have a
  // genuine second key (Insider Clusters is buyers then net dollars); everything else leaves these
  // null and behaves exactly as before.
  const [sort2, setSort2] = useState(null);
  const [dir2, setDir2] = useState(null);
  const [ticker, setTicker] = useState('');
  const [page, setPage] = useState(0);
  const setSort = (value) => { setPage(0); setSort2(null); setDir2(null); setSortValue(value); };
  const [view, setView] = useState('Overview');
  const [columns, setColumns] = useState([...DEFAULT_CUSTOM_COLUMNS]);
  const [editColumns, setEditColumns] = useState(false);
  const [columnSearch, setColumnSearch] = useState('');
  // null = entitlement not yet resolved. Deliberately a third state: it is never rendered as either.
  // ⚠️ THE ENTITLEMENT STATE IS GONE, AND ITS LAST EFFECT WAS A VISIBLE ONE. It survived the server
  // opening because visibleCols(view, pro) still read it, so until the fetch resolved the table
  // rendered the reduced column set and then widened — a flash of fewer columns on every load, for
  // a gate that no longer exists. The filters fetch below still runs; only the tier part is dropped.
  const [activeCat, setActiveCat] = useState('Descriptive');
  const [showFilters, setShowFilters] = useState(true);
  // COLLAPSED BY DEFAULT ON PHONES. The panel is ~22 stacked dropdowns; open, it filled the entire
  // first screen at 390px and the results table — the thing a reader came for — began about twenty
  // controls down. The existing "Filters ▾" toggle in the toolbar is unchanged and reopens it.
  //
  // Set in an effect rather than in useState, so the server and the first client render agree and
  // hydration does not mismatch. Desktop never runs the collapse.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 860px)').matches) {
      setShowFilters(false);
    }
  }, []);
  // ⚠️ initialData IS THE SERVER'S RENDER OF THE OPENING SCREEN. app/screener/page.jsx runs the same
  // unfiltered default this component opens with — no filters, sort insiderNet90d, descending,
  // page 0, through lib/screener-page.mjs, which imports the route's own SORT_MAP and nulls-last
  // ordering — so the table is in the HTML before any JavaScript runs. Measured on production
  // beforehand: FOUR words.
  //
  // ⚠️ AND THE CELLS IT CARRIES ARE PREVIOUS-SESSION CLOSES, from screener_stocks, which is written
  // from the daily candles. The delayed and real-time overlay below is untouched: /api/quotes still
  // paints over these values per viewer after hydration, so an entitled reader sees exactly what
  // they are entitled to and a shared cache holds only the closing basis.
  const [data, setData] = useState(initialData);
  const [dataQuery, setDataQuery] = useState(initialData ? DEFAULT_QUERY : null);
  const [evidenceTicker, setEvidenceTicker] = useState(null);
  // ⚠️ NOT `useState(true)` WHEN THE SERVER ALREADY ANSWERED — fifty rows replaced by skeletons for
  // the length of one fetch is a visible regression paid for an invisible gain.
  const [loading, setLoading] = useState(!initialData);
  // A 200 with zero rows means the filters matched nothing — a real answer, and the existing empty
  // state says so. This flag is only for a request that never produced an answer at all.
  const [loadError, setLoadError] = useState(false);
  const [saved, setSaved] = useState([]);
  const [prices, setPrices] = useState({});   // on-demand quote overlay for the visible page
  // Finviz-style ticker-hover daily-chart preview. Shared with the Dividend Calendar.
  const { hover, bind: bindHover } = useTickerHover();
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  // ⚠️ A LINK WHOSE FILTERS CANNOT BE PARSED RENDERS NO LIST AT ALL — see restore() below.
  const [linkError, setLinkError] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const load = () => setRetry(n => n + 1);
  const replaceNext = useRef(true);
  const restore = useCallback((search) => {
    let next;
    try {
      next = readScreen(search, SORTS, Object.keys(VIEWS));
      setNotice(''); setLinkError(false);
    } catch {
      // ⚠️ UNPARSEABLE FILTERS MUST NOT BECOME "HERE IS THE WHOLE MARKET". This restored the DEFAULT
      // screen and rendered all 18,354 rows under a one-line notice — rows that look exactly like a
      // result, ranked and sorted, answering a question the reader never asked. It is the same
      // unfiltered surface that put a bankrupt shell at +999,900% in front of the owner, reached
      // through a different door. Clamping cannot help here the way it helps a bad sort: a filter
      // that will not parse has no safe interpretation at all.
      //
      // So nothing is loaded and nothing is ranked. The reader is told the link is broken and given
      // an explicit control to open the default screener, which makes showing the whole market their
      // decision rather than ours.
      setLinkError(true);
      setNotice('');
      return;
    }
    setFilters(next.filters); setSortValue(next.sort); setDir(next.dir);
    setSort2(next.sort2 ?? null); setDir2(next.dir2 ?? null);
    setView(next.view); setTicker(next.ticker); setPage(next.page);
    if (next.view === 'Custom') setColumns(customColumns(next.columns));
    // ⚠️ SAY SO, BUT KEEP THE FILTERS. readScreen now clamps unusable settings instead of throwing,
    // so the reader keeps the screen they asked for and loses only the arrangement. The old path
    // caught the throw and restored the DEFAULT screen — which silently dropped every filter and
    // showed all 18,354 rows.
    if (next.settingsRefused) setNotice('Part of that link was not recognised. Showing your filters with the default sort.');
  }, []);

  useEffect(() => {
    let alive = true;
    fetch('/api/screener?meta=1').then(r => r.json())
      .then(j => { if (alive) setMeta(j.filters || {}); })
      .catch(() => { if (alive) setMeta({}); });
    fetch('/api/screener/saved').then(r => r.json())
      .then(j => { if (alive) setSaved(prev => prev.length ? prev : j.saved || []); }).catch(() => {});
    const sync = () => {
      replaceNext.current = true;
      restore(window.location.search);
    };
    sync();
    setReady(true);
    window.addEventListener('popstate', sync);
    return () => { alive = false; window.removeEventListener('popstate', sync); };
  }, [restore]);

  const state = { filters, sort, dir, sort2, dir2, page, ticker, view, columns };
  const qs = screenQuery(state, true);
  const query = screenQuery(state);
  const href = '/screener' + (query ? '?' + query : '');
  // Native history avoids a server navigation for a column switch. Keep campaign attribution.
  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    // ⚠️ SCREEN_PARAMS, NOT A LITERAL. This list was written out here and went stale the day sort2
    // shipped: clearing the secondary sort dropped it from the state and LEFT IT IN THE URL, so the
    // next refresh or Back read it straight back in and the ranking the reader had just replaced by
    // hand came back. Any parameter screenQuery can write, this must be able to clear.
    for (const k of SCREEN_PARAMS) url.searchParams.delete(k);
    for (const [k, value] of new URLSearchParams(query)) url.searchParams.set(k, value);
    const replace = replaceNext.current;
    replaceNext.current = false;
    if (url.href === window.location.href) return;
    const timer = setTimeout(() => {
      if (replace) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    }, 200);
    return () => clearTimeout(timer);
  }, [ready, query]);

  const serverRendered = useRef(!!initialData);
  useEffect(() => {
    if (!ready) return;
    const first = serverRendered.current;
    serverRendered.current = false;
    if (first && qs === DEFAULT_QUERY) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(`/api/screener?${qs}`, { cache: 'no-store', signal });
        if (!r.ok) throw Error('bad status');
        const j = await r.json();
        if (signal.aborted) return;
        if (j?.error || !Array.isArray(j?.rows)) throw Error('screener unavailable');
        const corrected = lastValidPage(page, j.total, j.pageSize || 50);
        if (page !== corrected) { replaceNext.current = true; setPage(corrected); return; }
        setData(j); setDataQuery(qs); setLoadError(false);
      } catch {
        if (signal.aborted) return;
        setData({ rows: [], total: 0 }); setLoadError(true);
      }
      setLoading(false);
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [ready, qs, page, retry]);

  const setFilter = (key, val) => { setPage(0); setFilters((prev) => { const next = { ...prev }; if (val == null || (typeof val === 'object' && Object.values(val).every((v) => v === '' || v == null))) delete next[key]; else next[key] = val; return next; }); };
  const removeFilter = (key) => { setPage(0); setFilters((prev) => { const n = { ...prev }; delete n[key]; return n; }); };
  const clearAll = () => { setPage(0); setFilters({}); setTicker(''); };
  // ⚠️ A PRESET IS A QUESTION, SO IT SETS THE ANSWER ORDER AND THE COLUMNS TOO — NOT ONLY FILTERS.
  //
  // This used to be `setFilters(obj); setPage(0)`, and the result was a screen that was correct and
  // unreadable: "Unusual Volume" filtered relVol >= 2 and then returned 268 rows ranked by
  // insiderNet90d descending in the Overview table, which has no relative-volume column at all. The
  // user asked which stocks traded unusually and got an answer ordered by something else, without
  // the number they asked about anywhere on screen.
  //
  // ⚠️ IT TAKES THE NAME, NOT THE FILTER OBJECT. The old signature received PRESETS[name] and the
  // name was discarded at the call site, so there was nothing left to look the presentation up by.
  //
  // ⚠️ MANUAL SORTING IS NOT TOUCHED. This sets the sort only when a preset is chosen; the ORDER
  // control, the sortable headers and loadSaved() all still win afterwards, because a preset is a
  // starting point and the user's next click is an instruction.
  const applyPreset = (name) => {
    const cond = PRESETS[name];
    if (!cond) return;
    const v = PRESET_VIEW[name];
    setFilters(cond);
    if (v?.sort) setSort(v.sort);
    if (v?.dir) setDir(v.dir);
    if (v?.view) setView(v.view);
    setPage(0);
  };
  const toggleSort = (col) => { if (!col) return; setPage(0); setSort2(null); setDir2(null); if (sort === col) setDir((d) => (d === 'asc' ? 'desc' : 'asc')); else { setSort(col); setDir('desc'); } };

  const saveScreener = async () => {
    const name = window.prompt('Name this screener')?.trim();
    if (!name || saving) return;
    setSaving(true); setNeedsLogin(false);
    try {
      const r = await fetch('/api/screener/saved', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        // ⚠️ A SAVED SCREEN MUST CARRY THE RANKING IT WAS SAVED WITH. Omitting these stored an
        // Insider Clusters screen that reloaded ranked by distinct buyers alone — the same rows in a
        // different order, with nothing to tell the user their saved screen had been reordered.
        body: JSON.stringify({ name, filters, sortBy: sort, sortDir: dir, sort2, dir2, view, ticker, ...(view === 'Custom' ? { customColumns: columns } : {}) }) });
      if (r.status === 401) { setNeedsLogin(true); setNotice('Sign in, then select Save again.'); return; }
      const j = r.ok ? await r.json() : null;
      if (!Array.isArray(j?.saved)) throw Error('Save failed');
      setSaved(j.saved); setNotice('Screen saved.');
    } catch { setNotice('Could not confirm the save. Check Saved before retrying.'); }
    finally { setSaving(false); }
  };
  // ⚠️ sort2/dir2 ARRIVE AS null FOR EVERY SCREEN SAVED BEFORE THEY EXISTED, and that is the whole
  // backward-compatibility contract: screenQuery omits the parameters entirely when they are null,
  // so an older saved screen produces byte for byte the link it always produced. A secondary sort is
  // never invented for a screen that never had one.
  const loadSaved = (s) => restore(screenQuery({ filters: s.filters || {}, sort: s.sortBy || 'insiderNet90d',
    dir: s.sortDir || 'desc', sort2: s.sort2 || null, dir2: s.dir2 || null,
    view: s.view || 'Overview', ticker: s.ticker || '', page: 0, columns: s.columns?.screenerLayout }));
  const copyLink = async () => {
    const link = new URL(href, window.location.origin).href;
    try { await navigator.clipboard.writeText(link); setNotice('Screen link copied.'); }
    catch { window.prompt('Copy this screen link', link); }
  };
  const delSaved = async (id) => { const r = await fetch(`/api/screener/saved?id=${id}`, { method: 'DELETE' }); const j = r.ok ? await r.json() : null; if (j?.saved) setSaved(j.saved); };

  const rows = data?.rows || [];
  const total = data?.total || 0;
  // Only the currently displayed, validated result rows are transferred; a prefix isn't an identity.
  const researchSymbols = rows.map(r=>r.ticker).filter(t=>parseSymbols([t],1)).slice(0,6);

  // Freshen the VISIBLE page's price/change/volume via the entitlement-aware quotes API (Pro=real-time,
  // Free=delayed). Provider-agnostic (Polygon now, Twelve Data later). Runs once per page/filter change.
  useEffect(() => {
    setPrices({});
    const need = (data?.rows || []).map((r) => r.ticker).slice(0, 80);
    if (!need.length) return;
    let alive = true;
    fetch(`/api/quotes?symbols=${encodeURIComponent(need.join(','))}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (alive && j) setPrices(j); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const activeChips = Object.entries(filters).filter(([k]) => meta?.[k]?.available);
  // ⚠️ THE COLUMNS A NON-PRO READER SEES, with the gated ones dropped rather than rendered empty. While
  // `pro` is null this yields the non-Pro set, which is the fail-closed direction: a gated column must
  // never appear before entitlement is known.
  // Every column is public: passed as a literal so there is no state to resolve and nothing to flash.
  const rank = data?.sortRefused ? 'marketCap' : sort;
  const cols = resultColumns(view, columns, rank, filters);
  let tickerError = '';
  try { parseTickerSearch(ticker); } catch (e) { tickerError = e.message; }
  const ignored = [...new Set([...(data?.droppedFilters || []), ...Object.keys(filters).filter(k => meta && !meta[k]?.available)])];
  const criteria = evidenceCriteria(filters, ignored);
  // A query change can render before its fetch effect starts. Never explain the previous
  // result using new cutoffs, and always read the original row (not the quote overlay).
  const canExplain = dataQuery === qs && !loading && !loadError && !linkError &&
    criteria.some(c => c.key !== 'assetType');
  const evidenceIndex = canExplain ? rows.findIndex(r => r.ticker === evidenceTicker) : -1;
  useEffect(() => { setEvidenceTicker(null); }, [qs, data, loading, linkError]);

  const groupsToShow = activeCat === 'All' ? REAL_CATS : [activeCat];

  const chipLabel = (key, cond) => {
    const d = meta?.[key]; if (!d) return key;
    const opt = (d.opts || []).find((o) => JSON.stringify(o.cond) === JSON.stringify(cond));
    if (opt) return `${d.label}: ${opt.label}`;
    if (cond.contains != null) return d.label + ' · contains ' + String(cond.contains);
    if (cond.eq != null) return d.label + ' · ' + String(cond.eq);
    if (cond.pct != null) return d.label + ' · ' + cond.pct + '%';
    if (cond.op) return d.label + ' · ' + cond.op;
    const lo = cond.min != null && cond.min !== '' ? cond.min : '', hi = cond.max != null && cond.max !== '' ? cond.max : '';
    return `${d.label}: ${lo === '' ? '−∞' : lo}–${hi === '' ? '∞' : hi}`;
  };

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active="Screener" />

      {/* HEADER CONTROLS */}
      <div style={{ background: C.white, borderBottom: `1px solid ${C.border}`, padding: '7px 20px' }}>
        <div className="cp-screen-toolbar" style={{ maxWidth: 1760, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {/* ⚠️ THIS WAS A <span> AND THE PAGE HAD NO h1 AT ALL. Measured on the build output: h1 = 0
              on an indexable page in our own sitemap, which had also been serving four words. Same
              text, same type treatment, same place in the layout — it is now the heading it already
              looked like. Nothing is added and nothing moves. */}
          <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 19, fontWeight: 600, color: C.ink, marginRight: 4, margin: '0 4px 0 0', display: 'inline' }}>Free Stock Screener</h1>
          {/* ⚠️ Rel Vol HERE IS A DAILY RATIO, NOT AN INTRADAY ONE. It is last session's composite
              volume over the average — computed from end-of-day bars by the nightly screener job.
              The column was unlabelled, which let "Rel Vol" read as the live intraday measure the
              product deliberately does not have. The label is the whole fix; the number is sound. */}
          <span title="Screening, sort and export use completed-session values. The smaller Latest quote follows your price access tier."
            style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 9, fontWeight: 700, letterSpacing: '0.6px',
              color: C.dim, border: `1px solid ${C.border2}`, borderRadius: 3, padding: '1px 6px', marginRight: 4 }}>
            COMPLETED SESSION
          </span>
          <select aria-label="Screener preset" onChange={(e) => { if (e.target.value) applyPreset(e.target.value); e.target.value = ''; }} style={selStyle} defaultValue="">
            <option value="">Presets…</option>
            {Object.keys(PRESETS).map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          {saved.length > 0 && (
            <select onChange={(e) => { const s = saved.find((x) => String(x.id) === e.target.value); if (s) loadSaved(s); e.target.value = ''; }} style={selStyle} defaultValue="">
              <option value="">Saved…</option>
              {saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {/*
            ⚠️ THE EXPORT IS THE SAME URL WITH format=csv, so what downloads is exactly the screen on
            screen — same filters, same sort, same server-side entitlement gate. Building a second
            query here is how an export drifts from the board it claims to be a copy of, and how an
            entitlement check gets forgotten in exactly one place.
          */}
          <a href={`/api/screener?${qs}&format=csv`} download style={{ ...selStyle, display: 'inline-flex', alignItems: 'center', textDecoration: 'none', color: C.ink }}
            title="Download these results as CSV (up to 1,000 rows)">{total > 1000 ? 'Export first 1,000' : 'Export CSV'}</a>
          <span style={{ fontSize: 10, color: C.dim }}>ORDER</span>
          <select aria-label="Sort screener" value={sort} onChange={(e) => setSort(e.target.value)} style={selStyle}>
            <option value="ticker">Ticker</option>
            {Object.keys(COL).filter((k) => COL[k].sort).map((k) => <option key={k} value={COL[k].sort}>{COL[k].label}</option>)}
          </select>
          <button onClick={() => { setPage(0); setDir(d => d === 'asc' ? 'desc' : 'asc'); }} style={{ ...selStyle, cursor: 'pointer', minWidth: 40 }}>{dir === 'asc' ? '↑' : '↓'}</button>
          {/* ⚠️ THE ROUTE ALREADY SAID THIS AND NOBODY RENDERED IT. sanitizeSort() falls a non-Pro
              caller back to marketCap on a gated sort column and the response carries
              `sortRefused: true` — but this component never read the flag, so the ORDER control went
              on naming a column the server had not sorted by. The rows were right for market cap and
              the label was wrong, which is indistinguishable from the data being wrong. Now the
              control says which order was actually applied. */}
          {data?.sortRefused && (
            <span title="The requested ranking is unavailable. These results are ordered by market cap."
              style={{ fontSize: 10, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 4, padding: '3px 7px', whiteSpace: 'nowrap' }}>
              ordered by Mkt Cap
            </span>
          )}
          <input value={ticker} aria-label="Ticker prefix or comma-separated ticker list" onChange={(e) => { setPage(0); setTicker(e.target.value.toUpperCase()); }} placeholder="AAPL, MSFT…" title="One ticker: prefix search. Multiple tickers: exact matches." style={{ ...inputStyle, width: 155, maxWidth: '100%' }} />
          <button onClick={() => setShowFilters((v) => !v)} style={{ ...selStyle, cursor: 'pointer', fontWeight: 600, color: showFilters ? C.green : C.muted }}>Filters {showFilters ? '▾' : '▸'}</button>
          {!loading && !data?.error && !tickerError && researchSymbols.length>=2 && <>
            <a href={comparisonLink(researchSymbols)} style={{...selStyle,textDecoration:'none',cursor:'pointer'}}>Compare first {researchSymbols.length}</a>
            <a href={workspaceLink(researchSymbols.slice(0,4))} style={{...selStyle,textDecoration:'none',cursor:'pointer'}}>Chart first {Math.min(4,researchSymbols.length)}</a>
          </>}
          <button onClick={clearAll} style={{ background: 'transparent', border: 'none', color: C.muted, cursor: 'pointer', fontSize: 12, textDecoration: 'underline' }}>Reset</button>
          <button type="button" style={{ ...selStyle, cursor: 'pointer' }} onClick={copyLink}>Copy link</button>
          <button disabled={saving || !!tickerError} onClick={saveScreener} style={{ background: C.green, color: '#fff', border: 'none', borderRadius: 5, padding: '6px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Save</button>
        </div>
      </div>

      {/* ⚠️ THE RECOVERY PANEL, AND IT REPLACES THE TABLE RATHER THAN SITTING ABOVE IT. A broken
          link used to show this message over a full market-wide list, so the message read as a
          footnote to results the reader then acted on. Opening the whole screener is offered as a
          button because it is a choice, not a fallback. */}
      {linkError && (
        <div role="alert" style={{ padding: '20px', background: C.white, borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.ink, marginBottom: 6 }}>
            This screen link could not be read
          </div>
          <div style={{ fontSize: 13, color: C.dim, maxWidth: 620, lineHeight: 1.5, marginBottom: 12 }}>
            Its filters are malformed, so we cannot show the screen it was meant to describe. No
            results are shown rather than a list that would answer a different question. The link may
            have been truncated when it was copied.
          </div>
          <button
            type="button"
            onClick={() => { setLinkError(false); restore(''); replaceNext.current = true; }}
            style={{
              padding: '7px 14px', fontSize: 13, fontWeight: 700, color: C.white,
              background: C.green, border: 'none', borderRadius: 5, cursor: 'pointer',
            }}
          >
            Open the default screener
          </button>
        </div>
      )}

      {!linkError && (notice || needsLogin || ignored.length > 0) && (
        <div role="status" style={{ padding: '8px 20px', background: C.white, fontSize: 13 }}>
          {notice} {needsLogin && <a style={{color:C.green}} href={'/sign-in?redirect_url=' + encodeURIComponent(href)}>Sign in to save this screen</a>}
          {ignored.length > 0 && <span> Filters unavailable or skipped · {ignored.join(', ')}. Reset to remove.</span>}
        </div>
      )}

      {/* FILTER PANEL */}
      {showFilters && meta && (
        <div style={{ background: C.surface, borderBottom: `1px solid ${C.border}`, padding: '7px 20px 9px' }}>
          <div style={{ maxWidth: 1760, margin: '0 auto' }}>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
              {CATS.filter(cat => cat === 'All' || Object.values(meta).some(d => d.available && d.category === cat)).map((cat) => (
                // ⚠️ C.selBg / C.selFg, NOT C.ink + '#fff'. `ink` is a FOREGROUND token — near-black
                // in light, near-WHITE in dark — so using it as a background rendered this pill
                // white-on-white at 1.12:1 the moment the theme flipped. The selected tokens carry
                // the right value per theme: light is unchanged, dark is the brand mid-green.
                <button key={cat} onClick={() => setActiveCat(cat)} style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 11, cursor: 'pointer', border: `1px solid ${activeCat === cat ? C.selBg : C.border}`, background: activeCat === cat ? C.selBg : C.white, color: activeCat === cat ? C.selFg : C.muted }}>{cat}</button>
              ))}
            </div>
            {groupsToShow.map((cat) => {
              const fs = Object.entries(meta).filter(([, d]) => d.category === cat && d.available);
              if (!fs.length) return null;
              return (
                <div key={cat} style={{ marginBottom: 8 }}>
                  {activeCat === 'All' && <div style={{ fontSize: 9.5, fontWeight: 700, color: C.dim, letterSpacing: '1px', margin: '2px 0 4px' }}>· {cat.toUpperCase()} ·</div>}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(210px, 100%), 1fr))', gap: '4px 16px' }}>
                    {fs.map(([key, def]) => <FilterControl key={key} fkey={key} def={def} val={filters[key]} onChange={(v) => setFilter(key, v)} />)}
                  </div>
                </div>
              );
            })}
            <div style={{ marginTop: 4, fontSize: 9.5, color: C.dim }}>◆ = Catalyst Pit filing research · Missing metrics are not treated as zero</div>
          </div>
        </div>
      )}

      {/* ACTIVE CHIPS + COUNTS */}
      <div style={{ maxWidth: 1760, margin: '0 auto', padding: '7px 20px 0', display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>Active: {activeChips.length}</span>
        <span style={{ fontSize: 12, color: C.ink, fontWeight: 700 }} className="cp-num">{loading ? '…' : `${total.toLocaleString()} results`}</span>
        {activeChips.map(([key, cond]) => (
          <span key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: C.greenLight, border: `1px solid ${C.greenBorder}`, borderRadius: 14, padding: '4px 10px', fontSize: 11, color: C.green, fontWeight: 600 }}>
            {chipLabel(key, cond)}
            <button onClick={() => removeFilter(key)} style={{ background: 'transparent', border: 'none', color: C.green, cursor: 'pointer', fontWeight: 700, padding: 0, lineHeight: 1 }}>×</button>
          </span>
        ))}
        {activeChips.length > 0 && <button onClick={clearAll} style={{ background: 'transparent', border: 'none', color: C.muted, cursor: 'pointer', fontSize: 11, textDecoration: 'underline' }}>Clear all</button>}
      </div>

      {/* VIEW TABS */}
      <div style={{ maxWidth: 1760, margin: '0 auto', padding: '7px 20px 0', display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {Object.keys(VIEWS).map((v) => {
          // ⚠️ THE LOCK IS GONE, NOT DISABLED — AND THAT MATTERS BECAUSE THE BRANCH LEFT IT HALF-DONE.
          // Every view is public under the ad-supported model, so the server stopped gating them. But
          // the tab kept `locked` driving C.dim and opacity 0.65, and kept an onClick whose two
          // branches had become identical — so the ownership views WORKED while rendering greyed out
          // and un-clickable-looking. A control that functions but reads as disabled is worse than one
          // that is honestly absent: nobody clicks it, so the feature is free and invisible.
          //
          // No entitlement is consulted, so there is also nothing left to flash: the old per-tab
          // null-handling existed only to avoid showing and then withdrawing a "· Pro" mark.
          return (
            <button key={v} type="button"
              onClick={() => { setView(v); setEditColumns(v === 'Custom'); }}
              style={{ fontSize: 10.5, fontWeight: 600, padding: '3px 10px', borderRadius: 5,
                cursor: 'pointer', border: 'none',
                background: view === v ? C.green : 'transparent',
                color: view === v ? '#fff' : C.muted,
                opacity: 1 }}>
              {v}
            </button>
          );
        })}
      </div>

      {view === 'Custom' && (
        <div style={{ maxWidth: 1760, margin: '8px auto', padding: '0 20px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button style={{ ...selStyle, cursor: 'pointer' }} onClick={() => setEditColumns(v => !v)} aria-expanded={editColumns}>Choose columns {editColumns ? '▾' : '▸'}</button>
            <span style={{ fontSize: 11, color: C.muted }}>{columns.length}/{MAX_CUSTOM_COLUMNS} selected · Ticker, sort and active filter columns stay visible.</span>
            <button style={{ ...selStyle, cursor: 'pointer' }} onClick={() => setColumns([...DEFAULT_CUSTOM_COLUMNS])}>Reset columns</button>
          </div>
          {editColumns && <div {...NO_ADS} style={{ marginTop: 8, padding: 12, background: C.white, border: `1px solid ${C.border}`, borderRadius: 6 }}>
            <input aria-label="Find columns" value={columnSearch} onChange={e => setColumnSearch(e.target.value)} placeholder="Find columns…" style={{ ...inputStyle, maxWidth: '100%', marginBottom: 8 }} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 5 }}>
              {Object.entries(COL).filter(([, c]) => c.label.toLowerCase().includes(columnSearch.toLowerCase())).map(([key,c]) =>
                <label key={key} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: C.text }}>
                  <input type="checkbox" checked={columns.includes(key)} disabled={columns.includes(key) ? columns.length === 1 : columns.length >= MAX_CUSTOM_COLUMNS}
                    onChange={e => setColumns(prev => customColumns(e.target.checked ? [...prev,key] : prev.filter(k => k !== key)))} />{c.label}
                </label>)}
            </div>
            <button onClick={() => setEditColumns(false)} style={{ ...selStyle, marginTop: 10, cursor: 'pointer' }}>Done</button>
          </div>}
        </div>
      )}
      {tickerError && <div role="alert" style={{ padding: '8px 20px', color: C.red }}>{tickerError}</div>}

      {/* RESULTS — absent entirely while a link's filters are unreadable, because a ranked list is
          a claim and we have no screen to make one about. */}
      {!linkError && !tickerError && (
      <div style={{ maxWidth: 1760, margin: '8px auto', padding: '0 20px 40px' }}>
        {/* ⚠️ data-cp-noads — a sortable table of securities is a single continuous claim, and an
            advertisement between two rows is a row that is not a security. See lib/adsense.mjs. */}
        <div {...NO_ADS} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' }}>
          {view === 'Charts' && !loading && !loadError && rows.length > 0
            ? <ChartGrid key={qs} rows={rows} offset={page * (data?.pageSize || 50)} rank={rank}
                rankLabel={COL[rank]?.label || 'Ticker'} formatRank={COL[rank]?.fmt || String}
                onExplain={canExplain ? setEvidenceTicker : undefined} />
            : (
          <div className="cp-screen-results" role="region" aria-label="Screener results; scroll for all columns" tabIndex={0} style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: C.surface, borderBottom: `1px solid ${C.border}` }}>
                  <th onClick={() => toggleSort('ticker')} style={{ position: 'sticky', left: 0, zIndex: 2, background: C.surface, padding: '9px 14px', textAlign: 'left', fontSize: 9, color: sort === 'ticker' ? C.green : C.dim, letterSpacing: '0.6px', cursor: 'pointer', whiteSpace: 'nowrap' }}>TICKER{sort === 'ticker' ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}</th>
                  {cols.map((ck) => { const c = COL[ck]; return (
                    <th key={ck} title={ck === 'marketCap' ? 'Estimated issuer common-equity value from reported shares and licensed closing prices; documented class and ADS conversion ratios may be used. A dash means unavailable.' : undefined} onClick={() => toggleSort(c.sort)} style={{ padding: '9px 14px', textAlign: c.align || 'left', fontSize: 9, color: sort === c.sort && c.sort ? C.green : C.dim, letterSpacing: '0.6px', cursor: c.sort ? 'pointer' : 'default', whiteSpace: 'nowrap' }}>
                      {c.pit && <span style={{ color: C.green }}>◆</span>}{c.label.toUpperCase()}{c.sort && sort === c.sort ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}
                    </th>
                  ); })}
                </tr>
              </thead>
              <tbody>
                {loading ? Array(10).fill(0).map((_, i) => <tr key={i}><td colSpan={cols.length + 1} style={{ padding: '10px 14px' }}><Skel h={16} mb={0} /></td></tr>)
                  : loadError ? <tr><td colSpan={cols.length + 1} style={{ padding: '18px 14px' }}><ErrorState compact title="Couldn't run the screen" message="The screener didn't come back. Your filters are still set — try again." onRetry={load} /></td></tr>
                  : rows.length === 0 ? <tr><td colSpan={cols.length + 1} style={{ padding: '40px 14px', textAlign: 'center', color: C.muted, fontSize: 13 }}>No stocks match these filters. Widen them or clear a chip.</td></tr>
                  : rows.map((r0) => {
                    const pr = prices[r0.ticker];
                    const r = r0;
                    return (
                    <tr key={r.ticker} className="row-hov" onClick={() => router.push(`/ticker/${encodeURIComponent(r.ticker)}`)} style={{ borderBottom: `1px solid ${C.surface}`, cursor: 'pointer' }}>
                      <td className="cp-tkr" style={{ position: 'sticky', left: 0, zIndex: 1, background: C.white, padding: '10px 14px', fontSize: 13, fontWeight: 700, color: C.green, whiteSpace: 'nowrap' }}
                        {...bindHover(r.ticker)}>
                        {/* ⚠️ A REAL ANCHOR, INSIDE THE STILL-CLICKABLE ROW. The row's onClick is what
                            a reader uses and it is unchanged; what it is not is a link, so the
                            screener — one of twelve pages in the sitemap — handed a crawler no route
                            to any of the ~21,000 ticker pages it lists. Same destination, so the two
                            cannot disagree; stopPropagation only prevents the row handler pushing the
                            same URL a second time. */}
                        <a href={`/ticker/${encodeURIComponent(r.ticker)}`}
                          onClick={(e) => e.stopPropagation()}
                          style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'inherit', textDecoration: 'none' }}>
                          <TickerLogo symbol={r.ticker} size={18} />{r.ticker}
                        </a>
                        {canExplain && <div style={{marginTop:5}}><EvidenceButton ticker={r0.ticker} onClick={setEvidenceTicker} /></div>}
                      </td>
                      {cols.map((ck) => { const c = COL[ck]; const v = r[ck];
                        const color = c.color && typeof v === 'number' ? (v > 0 ? C.green : v < 0 ? C.red : C.text) : C.text;
                        return <td key={ck} className={typeof v === 'number' ? 'cp-num' : undefined} style={{ padding: '10px 14px', textAlign: c.align || 'left', fontSize: 12.5, color, maxWidth: ck === 'company' ? 220 : undefined, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.fmt(v)}{ck === 'price' && pr?.price != null && Number.isFinite(Number(pr.price)) && Number(pr.price) !== Number(v) && <div title="Latest eligible quote; not used for screening or ranking" style={{ fontSize: 10, color: C.muted, marginTop: 3 }}>Latest {price(pr.price)}</div>}</td>;
                      })}
                    </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
            )}
        </div>

        {/* PAGINATION */}
        {total > (data?.pageSize || 50) && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 14 }}>
            <button disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} style={{ ...selStyle, cursor: page === 0 ? 'default' : 'pointer', opacity: page === 0 ? 0.5 : 1 }}>← Prev</button>
            <span style={{ fontSize: 12, color: C.muted }} className="cp-num">Page {page + 1} of {Math.ceil(total / (data?.pageSize || 50))}</span>
            <button disabled={(page + 1) * (data?.pageSize || 50) >= total} onClick={() => setPage((p) => p + 1)} style={{ ...selStyle, cursor: 'pointer', opacity: (page + 1) * (data?.pageSize || 50) >= total ? 0.5 : 1 }}>Next →</button>
          </div>
        )}

        {saved.length > 0 && (
          <div style={{ marginTop: 16, fontSize: 11, color: C.dim, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span>Saved:</span>
            {saved.map((s) => (
              <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: '3px 9px', color: C.muted }}>
                <button onClick={() => loadSaved(s)} style={{ background: 'transparent', border: 'none', color: C.green, cursor: 'pointer', fontSize: 11, fontWeight: 600 }}>{s.name}</button>
                <button onClick={() => delSaved(s.id)} style={{ background: 'transparent', border: 'none', color: C.dim, cursor: 'pointer', fontSize: 12 }}>×</button>
              </span>
            ))}
          </div>
        )}

        <div style={{ marginTop: 14, fontSize: 11, color: C.dim, lineHeight: 1.5 }}>
          {/* ⚠️ "SMART-MONEY SIGNALS" WAS THE WRONG NAME FOR WHAT THIS COLUMN IS. ◆ marks tickers
              carrying canonical Catalyst Pit evidence — filings, Form 4s, congressional disclosures
              — which is a statement about what has been publicly disclosed, not a claim that
              informed money is positioned or that the ticker will outperform. The filter and its
              calculation are unchanged; only the label is. */}
          Screening, sorting and CSV use completed-session values. Latest quotes, when shown below Close, follow your price access tier. A dash means unavailable, not zero. ◆ indicates Catalyst Pit filing research. FY EV/EBITDA uses completed-session common equity value plus filed book debt and noncontrolling equity, less unrestricted cash, divided by annual operating income plus D&amp;A. FY ROIC uses operating income after the filed effective tax rate over average annual book invested capital. EPS CAGR compounds same-filing diluted EPS comparisons (split-adjusted under SEC reporting rules). Missing or ambiguous inputs are withheld.
        </div>

        {/* ⚠️ BELOW THE TOOL, NOT ABOVE IT. Somebody arriving on /screener to screen stocks must
            still land on the controls and the table; the published screens are for the much larger
            group arriving from a question ("oversold stocks", "unusual volume") and for every
            crawler and answer engine, none of which can operate the control. Rendered from the
            server prop with no client refresh: the screens are a completed-session answer and do
            not change until the table is rebuilt. */}
        <PublishedScreens data={initialScreens} bindHover={bindHover} />

      </div>
      )}

      {evidenceIndex >= 0 && <ScreenEvidence row={rows[evidenceIndex]} criteria={criteria}
        remaining={Object.keys(filters).length - criteria.length}
        previous={evidenceIndex > 0 ? () => setEvidenceTicker(rows[evidenceIndex - 1].ticker) : null}
        next={evidenceIndex + 1 < rows.length ? () => setEvidenceTicker(rows[evidenceIndex + 1].ticker) : null}
        onClose={() => setEvidenceTicker(null)} />}

      {/* Hovering a ticker pops a little daily chart. Non-interactive (pointer-events none) so the
          row click still navigates to the stock page. Shared with the Dividend Calendar. */}
      <TickerHoverPreview hover={hover} />

      <Footer />
      <style>{`.row-hov:hover{background:${C.surface}!important}`}</style>
    </div>
  );
}
