// DOES IT ACTUALLY RENDER?
//
//   node scripts/verify-render.mjs
//
// Every other suite in this repo asserts things ABOUT the source. None of them ever rendered a
// component, and that gap let a chart regression reach production: a hook dependency array listed a
// `const` declared forty lines further down, React evaluated that array eagerly on the first render,
// and the whole Terminal went into the error boundary. The build compiled it happily — a temporal
// dead zone is valid JavaScript — and 931 chart assertions passed, because not one of them rendered
// anything.
//
// So this script does the one thing they did not: it bundles each major client component and renders
// it. A component that throws at module evaluation or on first render fails here instead of in front
// of a trader.
//
// It also runs a cheap static check for the specific defect above, because the error message a
// forward reference produces is much less obvious than the rule it breaks.

import { build } from 'esbuild';
import { renderToString } from 'react-dom/server';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
// INSIDE the project on purpose: react is left external so the component shares one React instance
// with the renderer, and node only resolves a bare 'react' specifier from inside the package tree.
const TMP = path.join(ROOT, "node_modules", ".cache", "cp-render");
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });

let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

// Next's own runtime hooks are not what is under test; stubbed so the component's code is.
const STUB = path.join(TMP, 'next-stub.mjs');
fs.writeFileSync(STUB, `
export const useRouter = () => ({ push() {}, replace() {}, refresh() {}, prefetch() {}, back() {} });
export const usePathname = () => '/';
export const useSearchParams = () => new URLSearchParams();
export const useSelectedLayoutSegments = () => [];
export const useSelectedLayoutSegment = () => null;
export const useParams = () => ({});
export const redirect = () => {};
export const permanentRedirect = () => {};
export const notFound = () => {};
export const RedirectType = { push: 'push', replace: 'replace' };
export default {};
`);

// Clerk ships CommonJS, which esbuild cannot turn into an ESM bundle without a dynamic require of
// React at runtime. Auth is not what is under test — every page-level component reaches it only
// through cp-shared's nav — so it is stubbed for the same reason Next's router is.
const CLERK_STUB = path.join(TMP, 'clerk-stub.mjs');
fs.writeFileSync(CLERK_STUB, `
export const SignedIn = () => null;
export const SignedOut = ({ children }) => children ?? null;
export const UserButton = () => null;
export const useAuth = () => ({ isLoaded: true, isSignedIn: false, userId: null });
export const useUser = () => ({ isLoaded: true, isSignedIn: false, user: null });
// ⚠️ EVERY CLERK EXPORT THE APP IMPORTS MUST EXIST HERE, or the bundle fails for every component
// downstream of cp-shared — thirteen of them, all reporting "Build failed with 1 error" and none
// naming the missing symbol. Adding AccountMenu's useClerk import broke the harness this way.
export const useClerk = () => ({ signOut: async () => {}, openUserProfile: () => {} });
export const ClerkProvider = ({ children }) => children ?? null;
export default {};
`);

/** The client components a broken render would take a whole page down with. */
const TARGETS = [
  {file:'src/app/etfs/ETFResearch.jsx', props:{rows:[{ticker:'SPY',company:'SPDR S&P 500 ETF',volume:100000,price:500}],initialTicker:'SPY'},assert:(html,check)=>check('ETF fund research renders exact ticker and SEC filing controls',html.includes('ETF research')&&html.includes('SPY')&&html.includes('Research holdings')&&html.includes('Expense ratios'))},
  {file:'src/app/short-interest/ShortInterestResearch.jsx',props:{initial:{rows:[{ticker:'AAA',issueName:'Example',shortShares:1000,daysToCover:2}],settlementDate:'2026-12-15',total:1}},assert:(html,check)=>check('short interest displays shared settlement and sourced quantities',html.includes('2026-12-15')&&html.includes('FINRA')&&html.includes('Days to cover'))},
  {file:'src/app/heatmap/research/ResearchMaps.jsx',props:{initial:[{ticker:'SPY',company:'SPY',changePct:1,volume:100}]},assert:(html,check)=>check('ETF and factor maps expose real controls',html.includes('ETF map')&&html.includes('Equity factors')&&html.includes('Return period'))},
  {file:'src/components/WorkspaceHeatmap.jsx',props:{rows:[{ticker:'AAA',marketValue:100,changePct:1}],mode:'portfolio'},assert:(html,check)=>check('private heatmap has explicit toggle',html.includes('Show portfolio heatmap'))},

  { file: 'src/components/chart/CPChart.jsx', props: { symbol: 'SPY', initialTimeframe: '1D', transparent: true } },
  { file: 'src/components/chart/TickerPriceChart.jsx', props: { symbol: 'SPY' } },
  { file: 'src/app/charts/ChartsWorkspace.jsx', props: {}, assert:(html,check)=>{
    check('Chart workspace exposes bounded layouts and saved-template controls',html.includes('Chart workspace')&&html.includes('2 charts')&&html.includes('4 charts')&&html.includes('12 charts')&&html.includes('Save layout'));
  }},
  { file: 'src/app/compare/StockComparison.jsx', props: {}, assert:(html,check)=>{
    check('Comparison has a usable entry form without fabricated initial results',html.includes('Stock comparison')&&html.includes('Compare stocks')&&html.includes('Ticker symbols to compare'));
  }},

  { file: 'src/components/research/DailyTechnicalResearch.jsx', props: { symbol: 'AAPL', snapshot: {
      symbol: 'AAPL', available: true, asOf: '2024-09-27', stale: false, close: 100, bars: 252,
      sma: { 20: {value: 95,distance: 5.263}, 50: null, 200: null }, rsi: 52,
      macd: {line: 1,signal: 0.5,histogram: 0.5}, atr: 2, relativeVolume: 1.5, highLow: {high: 110,low: 75},
    } }, assert: (html, check) => {
      check('daily technical analysis renders completed date and RSI', html.includes('2024-09-27') && html.includes('RSI (14)'));
      check('unavailable averages are explicitly missing', html.includes('Insufficient history'));
    } },
  { file: 'src/components/research/FinancialStatementView.jsx', props: { mode: 'annual', data: {
      cik: '0000320193', currency: 'USD', taxonomy: 'us-gaap', meta: {}, annual: {
        income: {columns:['2024-09-28','2023-09-30','2018-09-29'],rows:[
          {key:'revenue',label:'Reported revenue',values:[null,null,265595000000],evidence:[null,null,
            {method:'reported',sources:[{unit:'USD',tag:'us-gaap:Revenues',accn:'0000320193-18-000145',filed:'2018-11-05',start:'2017-10-01',end:'2018-09-29',val:265595000000}]}]},
          {key:'contractRevenue',label:'Revenue from customer contracts',values:[391035000000,383285000000,null],evidence:[
            {method:'reported',value:391035000000,start:'2023-10-01',end:'2024-09-28',sources:[{unit:'USD',tag:'us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax',accn:'0000320193-24-000123',filed:'2024-11-01',start:'2023-10-01',end:'2024-09-28',val:391035000000}]},
            {method:'reported',sources:[{unit:'USD',tag:'us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax',accn:'0000320193-24-000123',filed:'2024-11-01',start:'2022-09-25',end:'2023-09-30',val:383285000000}]},null]}]},
      },
    } }, assert: (html, check) => {
      check('source-specific financial statement link renders', html.includes('0000320193-24-000123-index.htm'));
      check('true period dates and unavailable value render',html.includes('2024-09-28')&&html.includes('—'));
      check('more complete revenue scope is the rendered default',html.includes('aria-label="Revenue from customer contracts historical trend; scroll for all periods"')&&html.includes('<option value="contractRevenue" selected="">'));
    } },
  { file: 'src/components/research/ValuationAndPeers.jsx', props: {symbol:'AAPL',industry:'Technology hardware',peers:[{symbol:'DELL'}]}, assert: (html,check)=> {
    check('valuation and comparison controls render without inventing values',html.includes('Load valuation history')&&html.includes('Load industry comparison'));
  }},
  { file:'src/components/WatchlistSection.jsx', props:{}, assert:(html,check)=>{
    check('watchlist management renders',html.includes('Select watchlist')&&html.includes('Create list')&&html.includes('Sort watchlist')&&html.includes('Customize columns')&&html.includes('Sort direction'));
  }},
  { file:'src/components/PortfolioClient.jsx', props:{} },
  { file:'src/components/WatchlistPriceAlerts.jsx',props:{rows:[{ticker:'AAPL'}]},assert:(html,check)=>check('threshold alert control renders',html.includes('Price &amp; change alerts')) },
  { file:'src/components/PortfolioAnalytics.jsx',props:{portfolioId:1,rows:[{ticker:'AAPL',marketValue:200,unrealizedPL:50,weightPct:100}]},assert:(html,check)=>{
    check('hypothetical portfolio analytics rendered',html.includes('Hypothetical price performance vs. SPY')&&html.includes('Top dollar gainers')&&html.includes('Analyze history')&&html.includes('Not your actual portfolio return'));
  }},
  { file:'src/app/earnings-calendar/EarningsResearch.jsx',props:{rows:[{ticker:'AAPL',company:'Apple',filedAt:'2026-12-21T22:00:00Z',filingUrl:'https://www.sec.gov/Archives/edgar/data/320193/example'}]},assert:(html,check)=>{
    check('earnings research and disclosure rendered',html.includes('Reported earnings calendar')&&html.includes('Research earnings')&&html.includes('Confirmed future earnings dates')&&html.includes('View filing'));
  }},

  // The ticker page's analysis cards. Each fetches on mount, so SSR renders the loading state —
  // what is asserted is that they evaluate and render at all.
  { file: 'src/components/MarketStructure.jsx', props: { symbol: 'MSFT' } },
  { file: 'src/components/WhatChanged.jsx', props: { symbol: 'MSFT' } },
  { file: 'src/components/scan/PitScanPanel.jsx', props: { onPick: () => {} } },
  { file: 'src/components/scan/CustomScannerPanel.jsx', props: { onPick: () => {} } },
  // The column-help tooltip, and the two pages that mount it. The Dividend Calendar renders eight of
  // them inside sortable headers; the Insiders page had its own copy until they were merged, and a
  // shared component that throws would now take BOTH pages down rather than one.
  { file: 'src/components/InfoTip.jsx', props: { title: 'Dividend Yield', body: 'An explanation.', label: 'Dividend Yield' } },
  // The hover preview reads window.innerWidth to flip itself on-screen, so its SSR contract is that
  // it renders NOTHING until something has been hovered. That is asserted, not assumed: a version
  // that touched the window during render would throw here rather than on a reader's first paint.
  { file: 'src/components/TickerHoverChart.jsx', export: 'TickerHoverPreview', props: { hover: null }, expectEmpty: true },
  {
    file: 'src/app/dividends/DividendsClient.jsx',
    props: {
      enabled: true,
      display: 'prelaunch',
      initial: {
        enabled: true, mode: 'ex', from: '2026-09-14', to: '2026-09-20', total: 1,
        events: [{
          ticker: 'UTF', company: 'COHEN & STEERS INFRASTRUCTURE FUND INC', sector: null,
          marketCap: 2.4e9, exDividendDate: '2026-09-18', paymentDate: '2026-09-30',
          recordDate: '2026-09-18', declarationDate: '2026-09-01', cashAmount: 0.155,
          currency: 'USD', dividendType: 'regular', frequency: 12, annualizedAmount: 1.86,
          yieldPct: 7.42,
        }],
        asOf: '2026-09-18T16:19:12.258Z', source: 'scheduled-ingest',
      },
    },
    // THE EIGHT COLUMN TOOLTIPS, asserted against the real markup rather than the source.
    assert: (html, check) => {
      const triggers = [...html.matchAll(/aria-label="What does ([^"]+) mean\?"/g)].map((m) => m[1]);
      check('every data column header carries an info trigger', triggers.length === 8, `got ${triggers.length}`);
      check('and they are the eight documented ones',
        [...triggers].sort().join('|') === [
          'Declaration Date', 'Dividend Amount', 'Dividend Frequency', 'Dividend Yield',
          'Ex-Dividend Date', 'Market Capitalization', 'Payment Date', 'Record Date',
        ].join('|'), triggers.join(', '));
      // Symbol and Company must NOT have one — the clutter this design deliberately avoids.
      check('Symbol and Company have no info trigger',
        !/What does Symbol mean/.test(html) && !/What does Company mean/.test(html));
      // Closed by default: a tooltip that renders its panel on the server would flash eight boxes
      // over the table on first paint.
      check('no tooltip panel is open on first paint', !/role="tooltip"/.test(html));
      // Real <button>s in the tab order, reporting their state — not spans with a hover handler,
      // which is what made the original version unreachable by keyboard.
      check('the triggers are real buttons, closed, in the tab order',
        (html.match(/<button type="button" aria-label="What does [^"]+ mean\?" aria-expanded="false"/g) || []).length === 8);
      // Themed from design tokens, so dark mode needs no second stylesheet and cannot drift.
      check('the trigger is themed from design tokens, not hard-coded colours',
        /aria-label="What does Dividend Yield mean\?"[^>]*var\(--cp-border/.test(html));
      // The trigger sits INSIDE the sortable header, so the header still sorts and the icon does not
      // replace it.
      check('the headers are still sortable', (html.match(/title="Sort"/g) || []).length >= 8);
    },
  },
  // The other page that mounts the shared tooltip. It was not covered before, which is precisely why
  // merging its private copy into a shared component needed it to be.
  { file: 'src/app/insiders/InsidersClient.jsx', props: {} },
  // The heatmap surface, shared by the Terminal panel and the dedicated page. It lays out on a
  // ResizeObserver, so on the server it has no measured box and must render the tiles' container
  // without throwing rather than drawing a zero-sized board.
  { file: 'src/components/heatmap/HeatmapCanvas.jsx', props: { rows: [], onPick: () => {} } },
  { file: 'src/components/HeatMap.jsx', props: { limit: 20 } },
  {
    file: 'src/app/heatmap/MarketHeatmapClient.jsx',
    props: {
      initial: {
        timeframe: '1D', universe: 'sp500', membership: {id:'sp500',representedCompanies:3,expectedCompanies:500,expectedSecurities:503,source:'https://en.wikipedia.org/',reviewedAt:'2026-12-20',missingCompanies:[]}, asOf: '2026-09-17', baselineDate: '2026-09-16',
        anchorDate: null, freshness: 'eod',
        access: { realtime: false, applied: false, note: 'Pre-launch: every viewer sees end-of-day data.' },
        source: 'ticker_daily_candles',
        counts: { rows: 3, measured: 2, unmeasured: 1 },
        rows: [
          { ticker: 'NVDA', company: 'NVIDIA CORP', sector: 'Technology', marketCap: 5.4e12, price: 219.34, volume: 9.2e7, pct: 2.54, latestDate: '2026-09-17', baselineDate: '2026-09-16', reason: null },
          { ticker: 'MSFT', company: 'Microsoft', sector: null, marketCap: 2.26e12, price: 300, volume: 1e7, pct: -1.2, latestDate: '2026-09-17', baselineDate: '2026-09-16', reason: null },
          { ticker: 'BNY', company: 'Bank of New York', sector: 'Financial', marketCap: 1.1e11, price: 153, volume: 5e6, pct: null, latestDate: '2026-09-17', baselineDate: '2025-09-17', reason: 'series_break' },
        ],
      },
    },
    assert: (html, check) => {
      // React splits adjacent text nodes with `<!-- -->` in SSR, so a sentence assembled from an
      // expression and a literal is not contiguous in the markup. Stripped before matching.
      const text = html.replace(/<!--\s*-->/g, '');
      // The freshness strip is the audit's first finding made visible: a board that cannot say how
      // old it is must not be shipped.
      check('the board states what kind of data it is', /End of day/.test(text));
      check('...and the two sessions it measures between',
        /Sep 16, 2026/.test(text) && /Sep 17, 2026/.test(text));
      check('...and how much of the board is measurable', /2 of 3 securities measurable/.test(text));
      // Windows are offered as returns, not as candle intervals.
      check('all four windows are offered', ['1D', '1W', '1M', '1Y'].every((t) => html.includes(`>${t}</button>`)));
      check('the leaders follow the selected window', /Top gainers · 1D/.test(html) && /Top losers · 1D/.test(html));
      // Named indices are sourced membership; size-ranked legacy endpoints must stay hidden.
      check('the three sourced indices are offered',
        /S&amp;P 500|S&P 500/.test(html) && /Nasdaq-100/.test(html) && /Dow Jones 30/.test(html));
      check('no unsupported index licensing notice is shown', !/needs licensed index data/.test(html));
      const universeSelect = html.match(/<select\b[^>]*aria-label="Universe"[^>]*>([\s\S]*?)<\/select>/)?.[1] || '';
      // Other market-wide panels can mention Top 100; the contract is the actual selector.
      check('the universe selector offers exactly the three sourced indices',
        [...universeSelect.matchAll(/<option\b[^>]*value="([^"]+)"/g)].map(m=>m[1]).join('|') === 'sp500|nasdaq100|dow');
      check('the index coverage is disclosed', /3 of 500 index companies represented/.test(text));
      // A security we could not measure keeps its tile and is never shown as 0%.
      check('an unmeasurable security is not rendered as a percentage', !/BNY[^<]*0\.0%/.test(html));
    },
  },
];

console.log('rendering the components a failure would take a page down with\n');

for (const target of TARGETS) {
  const out = path.join(TMP, `${path.basename(target.file, '.jsx')}.mjs`);
  let built = true;
  try {
    await build({
      entryPoints: [path.join(ROOT, target.file)],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: out,
      jsx: 'automatic',
      loader: { '.js': 'jsx' },
      // React stays external so hooks share one instance with the renderer below.
      external: ['react', 'react-dom', 'react/jsx-runtime', 'server-only'],
      alias: { 'next/navigation': STUB, 'next/link': STUB, 'next/image': STUB, '@clerk/nextjs': CLERK_STUB },
      logLevel: 'silent',
      absWorkingDir: ROOT,
    });
  } catch (e) {
    built = false;
    ok(`${target.file} bundles`, false, e.message.split('\n')[0]);
  }
  if (!built) continue;
  ok(`${target.file} bundles`, true);

  let mod = null;
  try {
    mod = await import(pathToFileURL(out).href);
  } catch (e) {
    ok(`${target.file} evaluates`, false, e.message);
    continue;
  }
  ok(`${target.file} evaluates`, true);
  // Most targets are a default export; a named one (the hover preview) says which.
  const Component = target.export ? mod[target.export] : mod.default;
  ok(`${target.file} exports a component`, typeof Component === 'function');
  if (typeof Component !== 'function') continue;

  // THE ASSERTION THAT MATTERS. A temporal-dead-zone reference, a missing import, a null deref on
  // first render — all of them surface here and nowhere else in this repo's tests.
  try {
    const html = renderToString(React.createElement(Component, target.props));
    ok(`${target.file} renders`,
      typeof html === 'string' && (target.expectEmpty ? html.length === 0 : html.length > 0));
    // A target may also assert things about the markup it produced — which is the only way to check
    // what a component actually rendered rather than what its source appears to say.
    if (target.assert) target.assert(html, ok);
  } catch (e) {
    ok(`${target.file} renders`, false, `${e.name}: ${e.message}`);
  }
}

// ── the static check for the exact defect ────────────────────────────────────
// A hook's dependency array is evaluated EAGERLY during render, so it may not name a `const`
// declared later in the same function. The callback body may — it runs afterwards — which is what
// makes this easy to write and hard to spot.
// ── IMPORTED BUT NEVER RENDERED ──────────────────────────────────────────────
//
// THE BUG THIS EXISTS FOR. Market Structure shipped with its import added to TickerPage and the
// `<MarketStructure />` tag missing: an automated edit matched the single-line import but not the
// multi-line JSX, because this repo's files are CRLF and the pattern used \n. The build compiled
// (an unused import is legal), every unit suite passed, the API served correctly and the component
// was in the bundle — and the card was absent from the page for every user.
//
// A component imported into a page and never used is almost always that mistake rather than an
// intention, so it is an error here. `rendersAll` lists the page files this applies to.
console.log('\nchecking that imported components are actually rendered');
{
  const PAGES = [
    'src/app/ticker/[symbol]/TickerPage.jsx',
    'src/components/CatalystPit.jsx',
  ];
  for (const rel of PAGES) {
    const abs = path.join(process.cwd(), rel);
    if (!fs.existsSync(abs)) { ok(`${rel} exists`, false); continue; }
    // Normalise line endings before any matching — the very hazard that caused the bug.
    const src = fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
    // Default imports of local components: `import Foo from './components/Foo'`.
    const imported = [...src.matchAll(/^import\s+([A-Z]\w*)\s+from\s+['"][^'"]*['"];?$/gm)]
      .map((m) => m[1]);
    const unused = imported.filter((name) => {
      // Used as a JSX element, or referenced anywhere outside its own import line.
      const asJsx = new RegExp(`<${name}[\\s/>]`).test(src);
      const otherRef = new RegExp(`(?<!import\\s)\\b${name}\\b`).test(
        src.split('\n').filter((l) => !l.startsWith(`import ${name} `)).join('\n'),
      );
      return !asJsx && !otherRef;
    });
    ok(`${rel}: every imported component is rendered`, unused.length === 0,
      unused.length ? `imported but never used: ${unused.join(', ')}` : '');
  }
  // And the specific ordering this page is supposed to have, asserted by name so a future edit
  // that drops the card is caught by more than a general rule.
  const tp = fs.readFileSync(path.join(process.cwd(), 'src/app/ticker/[symbol]/TickerPage.jsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  const iWhat = tp.indexOf('<WhatChanged');
  const iStruct = tp.indexOf('<MarketStructure');
  const iBulls = tp.indexOf('<BullsBears');
  ok('TickerPage renders <MarketStructure>', iStruct > -1);
  ok('Market Structure sits between What Changed and Bull & Bear',
    iWhat > -1 && iStruct > iWhat && iBulls > iStruct,
    `WhatChanged@${iWhat} MarketStructure@${iStruct} BullsBears@${iBulls}`);
}

console.log('\nchecking hook dependency arrays for forward references');
{
  const files = [
    'src/components/chart/CPChart.jsx',
    'src/components/chart/DrawingLayer.jsx',
    'src/components/chart/DrawingRail.jsx',
    'src/components/chart/ChartUI.jsx',
    'src/components/scan/PitScanPanel.jsx',
    'src/components/scan/CustomScannerPanel.jsx',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');

    // SCOPED PER FUNCTION. A name that is a parameter of one component and a const of another is not
    // a forward reference; checking the whole file at once reports those as offenders, and a check
    // that cries wolf stops being believed.
    const starts = [...src.matchAll(/^(?:export default )?function\s+\w+/gm)].map((m) => m.index);
    const blocks = starts.map((start, i) => src.slice(start, starts[i + 1] ?? src.length));

    const offenders = [];
    for (const body of blocks) {
      const declaredAt = new Map();
      for (const m of body.matchAll(/^\s*const\s+([A-Za-z_$][\w$]*)\s*=/gm)) {
        if (!declaredAt.has(m[1])) declaredAt.set(m[1], m.index);
      }
      for (const m of body.matchAll(/\b(?:useCallback|useMemo|useEffect|useLayoutEffect)\s*\(/g)) {
        const at = m.index;
        // ⚠️ THE CALL IS BOUNDED BY MATCHING ITS PARENTHESES, NOT BY A FIXED WINDOW.
        //
        // This used to read `body.slice(at, at + 2000)` and take the first `}, [...])` inside it. A
        // hook whose body runs past 2,000 characters — which a well-commented effect easily does —
        // had no dependency array found at all, so it was skipped silently: the check reported a
        // clean file for a hook it never looked at. A real forward reference in DrawingLayer's
        // repaint effect got through exactly this way. Matching the parens reads every hook whatever
        // its length, and takes the LAST array before the close, which is the dependency array.
        const openParen = body.indexOf('(', at);
        if (openParen < 0) continue;
        let depth = 0;
        let close = -1;
        for (let i = openParen; i < body.length; i += 1) {
          const ch = body[i];
          if (ch === '(') depth += 1;
          else if (ch === ')') {
            depth -= 1;
            if (depth === 0) { close = i; break; }
          }
        }
        if (close < 0) continue;
        const call = body.slice(openParen, close + 1);
        const deps = [...call.matchAll(/,\s*\[([^[\]]*)\]\s*$/g)];
        const dep = deps.length ? deps[deps.length - 1] : call.match(/\}\s*,\s*\[([^[\]]*)\]\s*\)\s*$/);
        if (!dep) continue;
        for (const raw of dep[1].split(',')) {
          const name = raw.trim().split('.')[0];
          if (!name || !declaredAt.has(name)) continue;
          if (declaredAt.get(name) > at) offenders.push(name);
        }
      }
    }
    ok(`${rel} has no forward reference in a hook dependency array`,
      offenders.length === 0, [...new Set(offenders)].join(', '));
  }
}

// ── can a menu row actually be clicked? ──────────────────────────────────────
// Rendering to a string proves a component does not throw; it cannot prove a menu WORKS. A popover
// that registered itself in the dismissal stack from an effect keyed on `open` ran that effect before
// its panel existed, so a mousedown on its own row counted as an outside click and shut the menu
// before the row's click landed. Every chart menu was affected, and it surfaced as "Ray, Horizontal
// Line and Vertical Line do nothing" — the three tools that can only be picked from the Lines flyout.
//
// So this MOUNTS the real rail with react-dom/client over a deliberately tiny DOM and delivers the
// gesture the way a browser does: mousedown, let React flush, then click — and, as a browser does,
// no click at all if the row was removed in between.
console.log('\nmounting the drawing rail and picking tools from its flyout');
{
  class FakeNode {
    constructor(nodeType, name, doc) {
      this.nodeType = nodeType; this.nodeName = name; this.tagName = name; this.ownerDocument = doc;
      this.childNodes = []; this.parentNode = null; this.style = {}; this.attributes = {};
      this.listeners = []; this.namespaceURI = 'http://www.w3.org/1999/xhtml'; this._text = '';
    }
    get firstChild() { return this.childNodes[0] || null; }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
    get nextSibling() {
      const p = this.parentNode; if (!p) return null;
      return p.childNodes[p.childNodes.indexOf(this) + 1] || null;
    }
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
    insertBefore(c, ref) {
      if (!ref) return this.appendChild(c);
      if (c.parentNode) c.parentNode.removeChild(c);
      c.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(ref), 0, c); return c;
    }
    removeChild(c) { const i = this.childNodes.indexOf(c); if (i >= 0) this.childNodes.splice(i, 1); c.parentNode = null; return c; }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    closest(sel) {
      const attr = sel.replace(/^\[|\]$/g, '');
      for (let x = this; x && x.nodeType === 1; x = x.parentNode) if (attr in x.attributes) return x;
      return null;
    }
    setAttribute(k, v) { this.attributes[k] = String(v); }
    removeAttribute(k) { delete this.attributes[k]; }
    getAttribute(k) { return this.attributes[k] ?? null; }
    hasAttribute(k) { return k in this.attributes; }
    addEventListener(type, fn) { this.listeners.push({ type, fn }); }
    removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn)); }
    getBoundingClientRect() { return { top: 40, bottom: 66, left: 0, right: 34, width: 34, height: 26 }; }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    get textContent() { return this._text + this.childNodes.map((c) => c.textContent ?? c.nodeValue ?? '').join(''); }
  }
  const doc = new FakeNode(9, '#document', null);
  doc.createElement = (t) => new FakeNode(1, t.toUpperCase(), doc);
  doc.createTextNode = (t) => { const n = new FakeNode(3, '#text', doc); n.nodeValue = t; return n; };
  doc.createElementNS = (ns, t) => { const n = new FakeNode(1, t, doc); n.namespaceURI = ns; return n; };
  doc.documentElement = doc.createElement('html');
  doc.body = doc.createElement('body');
  doc.appendChild(doc.documentElement);
  doc.documentElement.appendChild(doc.body);
  const win = {
    document: doc, event: undefined, innerWidth: 1400, innerHeight: 900, devicePixelRatio: 1,
    addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({}),
    HTMLIFrameElement: function HTMLIFrameElement() {}, HTMLElement: FakeNode,
  };
  doc.defaultView = win;
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.HTMLIFrameElement = win.HTMLIFrameElement;

  const all = (node, pred, acc = []) => {
    if (pred(node)) acc.push(node);
    for (const c of node.childNodes) all(c, pred, acc);
    return acc;
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  // Bubble from the target to the document, as the browser would, with window.event set so React
  // assigns the same (discrete) priority a real pointer gesture gets.
  const dispatch = (type, target) => {
    const ev = {
      type, target, srcElement: target, bubbles: true, cancelable: true, defaultPrevented: false,
      button: 0, buttons: 1, detail: 1, timeStamp: Date.now(), isTrusted: true,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {},
    };
    win.event = ev;
    const path = [];
    for (let x = target; x; x = x.parentNode) path.push(x);
    for (const node of path) for (const l of [...node.listeners]) if (l.type === type) l.fn(ev);
    win.event = undefined;
  };
  const press = async (target) => {
    dispatch('mousedown', target);
    await tick();
    // A row that was unmounted by its own mousedown never receives the click.
    if (doc.contains(target)) dispatch('click', target);
    await tick();
  };

  const railOut = path.join(TMP, 'DrawingRail.client.mjs');
  let DrawingRail = null;
  let ReactDOMClient = null;
  try {
    await build({
      entryPoints: [path.join(ROOT, 'src/components/chart/DrawingRail.jsx')],
      bundle: true, format: 'esm', platform: 'node', outfile: railOut, jsx: 'automatic',
      external: ['react', 'react-dom', 'react/jsx-runtime'], logLevel: 'silent', absWorkingDir: ROOT,
    });
    DrawingRail = (await import(pathToFileURL(railOut).href)).default;
    ReactDOMClient = await import('react-dom/client');
  } catch (e) {
    ok('the drawing rail mounts in a DOM', false, `${e.name}: ${e.message}`);
  }

  if (DrawingRail && ReactDOMClient) {
    const picks = [];
    const noop = () => {};
    const container = doc.createElement('div');
    doc.body.appendChild(container);
    let mountError = null;
    // React reports a render error through this hook rather than by throwing out of render(), so
    // without it a rail that crashed on mount would read as one that mounted.
    const root = ReactDOMClient.createRoot(container, { onUncaughtError: (e) => { mountError = mountError || e; } });
    try {
      // `style`, `onStyle` and `onToggleMagnet` are gone: the rail's paint tray and magnet were
      // removed, so it no longer takes them. Passing them here would test a signature nothing uses.
      root.render(React.createElement(DrawingRail, {
        theme: 'dark', activeTool: null, onPick: (t) => picks.push(t),
        selected: false, onDelete: noop,
        count: 0, showDrawings: true, onToggleShow: noop, onClearAll: noop,
        onOpenManager: noop, onUndo: noop, onRedo: noop,
      }));
      await tick(); await tick();
    } catch (e) { mountError = e; }
    ok('the drawing rail mounts in a DOM', !mountError && container.childNodes.length > 0, mountError ? `${mountError.name}: ${mountError.message}` : '');

    const flyoutArrow = () => all(doc, (n) => n.attributes?.['aria-label'] === 'Lines tools' && n.nodeName === 'BUTTON')[0] || null;
    const openMenu = () => all(doc.body, (n) => n.attributes?.role === 'menu' && n.attributes?.['aria-label'] === 'Lines tools')[0] || null;
    const rowFor = (label) => all(doc.body, (n) => n.nodeName === 'BUTTON' && n.attributes?.role === 'menuitemradio'
      && n.textContent.includes(label))[0] || null;

    for (const [label, id] of [['Ray', 'ray'], ['Horizontal line', 'horizontal'], ['Vertical line', 'vertical'], ['Trend line', 'trend']]) {
      picks.length = 0;
      const arrow = flyoutArrow();
      if (arrow) await press(arrow);
      ok(`the Lines flyout opens (for ${label})`, !!openMenu());
      const row = rowFor(label);
      ok(`the Lines flyout lists ${label}`, !!row);
      if (row) await press(row);
      ok(`picking ${label} from the Lines flyout arms '${id}'`, picks.length === 1 && picks[0] === id,
        `onPick received ${JSON.stringify(picks)}`);
      ok(`the Lines flyout closes after picking ${label}`, !openMenu());
    }

    // THE OTHER HALF OF DISMISSAL. A fix that simply never closed would pass everything above; an
    // outside mousedown must still shut the menu.
    const arrow = flyoutArrow();
    if (arrow) await press(arrow);
    const wasOpen = !!openMenu();
    const outside = doc.createElement('div');
    doc.body.appendChild(outside);
    // ⚠️ A WHOLE TASK LATER, BECAUSE A SECOND PRESS IS A SECOND TASK. A panel ignores presses until
    // the gesture that opened it is over — one physical click is a pointerdown AND a mousedown, and
    // without that the second of the two shuts the panel the first just opened. Dismissing here in
    // the same task as the open is something no user can do.
    await new Promise((r) => { setTimeout(r, 0); });
    dispatch('mousedown', outside);
    await tick();
    ok('an outside mousedown still closes the Lines flyout', wasOpen && !openMenu(),
      `open before: ${wasOpen}, open after: ${!!openMenu()}`);

    try { root.unmount(); } catch { /* the fake DOM is disposable */ }
  }
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.HTMLIFrameElement;
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);


