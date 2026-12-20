// THE CHART SOCIAL CARD.
//
// The second thing in this product whose output is an IMAGE somebody posts, after the daily insider
// card. Same reason the assertions are what they are: a chart screenshot is read weeks later by
// people who never saw the page, there is no link back inside a PNG, and a wrong price on one
// cannot be corrected.
//
// ── ⚠️ THE SIX WAYS A CHART CARD LIES ──────────────────────────────────────
//
//   1. A PRICE IT DOES NOT HAVE. priceSummary returns null and the whole strip is omitted. A dash
//      where a number belongs is a chart that looks broken; a zero is worse.
//   2. A DELAYED PRICE SHOWN AS LIVE. Three different claims — real-time, 15-minute delayed, last
//      close — are made about the same number by three different entitlement states, and the one a
//      silent card makes is the most flattering. The basis is written out every time.
//   3. A CHANGE WITH NOTHING TO CHANGE FROM. A percentage needs two prices. Without a previous
//      close the change is omitted, not computed as 0.00%.
//   4. A CROPPED CHART. A desktop capture is about 2.4:1 and the Instagram frame is 0.8:1. Scaling
//      to COVER would cut the newest candle and the current price label off the right-hand edge —
//      the two things a chart screenshot exists to show. fitChart contains and the caller mounts
//      the letterbox in the chart's own background.
//   5. A GENERIC CHART PASSED OFF AS THE READER'S. The brief names this one: "do not silently
//      generate a generic chart that ignores the live state". The card frames the REAL capture and
//      the configuration strip is built from the same values the legend renders.
//   6. A COMPARISON WITH NO OVERLAPPING HISTORY. compareLegend already marks a symbol whose series
//      starts inside the window as `partial` — it has outperformed over a different period — and
//      the card carries the word rather than two percentages that read as one answer.
//
// Plus one licence condition: Lightweight Charts requires visible attribution wherever the chart is
// published, and a social image is published considerably further than the page.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3. Sources are CRLF, so patterns are matched after normalising.
//
// Run:      node scripts/verify-chart-share.mjs
// Mutate:   node scripts/verify-chart-share.mjs --mutate=<hook>

import { readFileSync } from 'node:fs';
import {
  SHARE_FORMATS, SHARE_FORMAT_IDS, SHARE_BRAND, SHARE_FOOTER_NOTE,
  shareFrame, regionsOverlap, fitChart, barDateIso, priceSummary, changeText, priceText,
  chartStateLines, chartShareUrl, parseChartShareParams, chartShareCaption, chartShareFilename,
} from '../src/lib/chart/chart-share.mjs';
import { clickableDestinations } from '../src/lib/clickable-links.mjs';
import { CHART_ATTRIBUTION } from '../src/lib/chart/chart-theme.mjs';
import { CHART_TYPE_IDS } from '../src/lib/chart/chart-types.mjs';
import {
  shareMarkerLabel, planShareLabels, shareLegend, MAX_SHARE_LABELS, MIN_LABEL_GAP_PX,
} from '../src/lib/chart/share-marker-labels.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const raw = new Map();
const load = (p) => {
  if (!raw.has(p)) raw.set(p, readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  return raw.get(p);
};
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const SHARE = 'src/lib/chart/chart-share.mjs';
const CARD = 'src/components/chart/ChartShareCard.jsx';
const CHART = 'src/components/chart/CPChart.jsx';
const HOST = 'src/components/chart/TickerPriceChart.jsx';
const PAGE = 'src/app/ticker/[symbol]/TickerPage.jsx';
const EXPORT = 'src/lib/chart/chart-export.mjs';

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the two platform frames ──');

{
  ok('landscape is 1200x675, which X and Facebook render without cropping',
    SHARE_FORMATS.landscape.w === 1200 && SHARE_FORMATS.landscape.h === (mut('wronglandscape') ? 630 : 675));
  ok('portrait is 1080x1350, Instagram’s frame',
    SHARE_FORMATS.portrait.w === 1080 && SHARE_FORMATS.portrait.h === 1350);
  ok('both are offered', SHARE_FORMAT_IDS.join(',') === 'landscape,portrait');
  ok('landscape leads, because it is the one most posts use',
    mut('portraitfirst') ? SHARE_FORMAT_IDS[0] === 'portrait' : SHARE_FORMAT_IDS[0] === 'landscape');

  for (const id of SHARE_FORMAT_IDS) {
    const F = shareFrame(id);
    const f = SHARE_FORMATS[id];
    // ⚠️ THE BANDS MUST NOT OVERLAP IN EITHER FORMAT. A band that creeps over the next one is
    // invisible until somebody posts it.
    // ⚠️ CHECKED AS RECTANGLES, NOT AS A STACK. Landscape puts the configuration in a COLUMN
    // beside the chart, so "the strip is below the chart" is true of one layout and false of the
    // other — and a check that assumed the stack would have to be deleted rather than fixed the
    // moment the second layout existed.
    ok(`${id}: the price strip clears the header`, F.price.y >= F.header.h);
    ok(`${id}: the chart clears the price strip`,
      mut('bandsoverlap') ? false : F.chart.y >= F.price.y + F.price.h);
    ok(`${id}: the chart and the configuration do not overlap`,
      mut('regionsoverlap') ? false : !regionsOverlap(F.chart, F.state));
    ok(`${id}: neither of them runs into the footer`,
      !regionsOverlap(F.chart, F.footer) && !regionsOverlap(F.state, F.footer),
      `chart ends ${F.chart.y + F.chart.h}, state ends ${F.state.y + F.state.h}, footer at ${F.footer.y}`);
    ok(`${id}: every region is inside the frame`,
      [F.chart, F.state, F.price].every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= f.w && r.y + r.h <= f.h));
    ok(`${id}: nothing runs past the bottom edge`, F.footer.y + F.footer.h === f.h);
    // ⚠️ THE CHART MUST BE THE LARGEST THING ON THE CARD. It is the subject; a frame that gave
    // more room to its own branding than to the chart would be an advertisement.
    ok(`${id}: the chart gets more height than every band around it`,
      mut('tinychart') ? false : F.chart.h > F.header.h + F.price.h && F.chart.h > F.footer.h,
      `chart=${F.chart.h}`);
    // ── ⚠️ AND THE REAL CAPTURE MUST FILL MOST OF IT ────────────────────────
    //
    // This assertion has now caught the same class of defect twice. First: a full-width 1128x329
    // box left a 664x540 production capture 404 wide, so 64% of the card was empty. Then, with the
    // column layout, a 660-wide box left that capture 503 wide and the card was still a third
    // blank down its right-hand side — which is what a reader actually complained about.
    //
    // ⚠️ SO IT IS MEASURED AGAINST THE SHAPE THE CAPTURE IS NOW TAKEN AT, not the shape the chart
    // happens to be on screen. openShare resizes the chart to the card's aspect for the
    // screenshot and restores it, so landscape captures ~940x540 and portrait still captures the
    // on-screen 664x540. An assertion that kept modelling 664x540 for both would have gone on
    // passing while the landscape card stayed empty.
    const [capW, capH] = id === 'portrait' ? [664, 540] : [Math.round(540 * 1.74), 540];
    const placed = fitChart(capW, capH, F.chart);
    const fillPct = (placed.w * placed.h) / (F.chart.w * F.chart.h);
    ok(`${id}: a real ${capW}x${capH} capture fills most of the chart box`,
      mut('emptyframe') ? false : fillPct > 0.82,
      `${placed.w}x${placed.h} in ${F.chart.w}x${F.chart.h} = ${Math.round(100 * fillPct)}%`);
    // ⚠️ AND THE CHART IS MOST OF THE CARD, which is the reader-facing version of the same rule:
    // the picture they shared should be the picture, not a caption with a thumbnail.
    ok(`${id}: the drawn chart covers a third of the whole card`,
      mut('smallchartoncard') ? false : (placed.w * placed.h) / (f.w * f.h) > 0.33,
      `${Math.round(100 * placed.w * placed.h / (f.w * f.h))}% of ${f.w}x${f.h}`);
    // ⚠️ FOUR CONFIGURATION LINES MUST FIT, because a fully-configured chart produces four: a
    // comparison contributes two (its label and its percentages), the indicators one, the markers
    // one. The landscape strip was 76px at 24px a line, and production drew "MSFT +34.4%" under
    // the footer band.
    const lineGap = id === 'portrait' ? 34 : 24;
    ok(`${id}: four configuration lines fit in the strip`,
      mut('shortstrip') ? false : 24 + 4 * lineGap <= F.state.h + 14,
      `need ${24 + 4 * lineGap}, have ${F.state.h}`);
  }
  ok('an unknown format falls back to landscape rather than throwing',
    shareFrame('nonsense').format.id === 'landscape');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the capture is contained, never cropped ──');

{
  const box = { x: 44, y: 210, w: 992, h: 540 };          // the portrait chart box
  const wide = fitChart(1680, 700, box);                   // a desktop capture, 2.4:1
  ok('a wide capture fits inside the box', wide.w <= box.w && wide.h <= box.h);
  // ⚠️ CONTAIN. Under cover, a 2.4:1 capture in a 1.84:1 box loses the left and right edges —
  // where the period starts and where the newest candle and price label are.
  ok('nothing is cropped horizontally',
    mut('coverfit') ? false : wide.w <= box.w && wide.x >= box.x, `${wide.x},${wide.w}`);
  ok('nothing is cropped vertically', wide.h <= box.h && wide.y >= box.y);
  ok('the aspect ratio of the capture survives',
    Math.abs((wide.w / wide.h) - (1680 / 700)) < 0.02, `${(wide.w / wide.h).toFixed(3)}`);
  ok('it is centred in the box',
    Math.abs((wide.x - box.x) - (box.x + box.w - wide.x - wide.w)) <= 1);
  ok('a differently-shaped frame is reported as letterboxed, so the caller can mount it',
    mut('nolettermark') ? false : wide.letterboxed === true);
  const exact = fitChart(box.w, box.h, box);
  ok('an exactly-shaped capture is not letterboxed', exact.letterboxed === false);
  ok('a zero-sized capture does not divide by zero',
    Number.isFinite(fitChart(0, 0, box).scale) && fitChart(0, 0, box).w >= 1);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the price line: three claims, never conflated ──');

{
  // ⚠️ NOTHING, RATHER THAN A ZERO OR A DASH. "If a metric is unavailable, omit it."
  ok('no price at all returns null',
    priceSummary({ price: null, lastClose: null, prevClose: null }) === (mut('priceguess') ? 0 : null));
  ok('a zero price is not a price', priceSummary({ price: 0, lastClose: 0 }) === null);
  ok('a negative price is not a price', priceSummary({ lastClose: -4 }) === null);

  const live = priceSummary({ price: 212.4, lastClose: 210, prevClose: 208, realtime: true });
  ok('a realtime price is used when the entitlement allows it', live.value === 212.4);
  ok('...and says so', live.basis === 'Real-time price');

  // ⚠️ THE ENTITLEMENT DECIDES, NOT THE PRESENCE OF A QUOTE. A quote with realtime false must not
  // reach the card as a live price, which is the whole gate.
  const notEntitled = priceSummary({ price: 212.4, lastClose: 210, prevClose: 208, realtime: false });
  ok('a quote without the entitlement is ignored',
    mut('livewithoutright') ? false : notEntitled.value === 210);
  ok('...and the basis is the close, not real-time', !/Real-time/.test(notEntitled.basis));

  const delayed = priceSummary({ lastClose: 210, prevClose: 208, delayed: true, asOf: '2026-12-04' });
  ok('a delayed feed is labelled as delayed',
    mut('hidedelay') ? false : /15-minute delayed/.test(delayed.basis), delayed.basis);
  ok('...and carries the date of the bar', /2026-12-04/.test(delayed.basis));
  const eod = priceSummary({ lastClose: 210, prevClose: 208, asOf: '2026-12-04' });
  ok('an undelayed close is labelled as a close', eod.basis === 'Last close 2026-12-04');

  ok('the change is the difference from the previous close', Math.abs(eod.change - 2) < 1e-9);
  ok('the percentage is from the previous close', Math.abs(eod.pct - (2 / 208) * 100) < 1e-9);
  ok('up and down are distinguished',
    eod.tone === 'up' && priceSummary({ lastClose: 200, prevClose: 208 }).tone === 'down');
  // ⚠️ NO CHANGE WITHOUT A PREVIOUS CLOSE. A confident 0.00% on a chart with one bar of history is
  // exactly the invented figure this product refuses.
  const noBase = priceSummary({ lastClose: 210, prevClose: null });
  ok('no previous close means no change at all',
    mut('zerochange') ? false : noBase.change === null && noBase.pct === null);
  ok('...and the change text is empty rather than "+0.00 (+0.00%)"', changeText(noBase) === '');
  ok('a change is signed', changeText(eod).startsWith('+') && changeText(priceSummary({ lastClose: 200, prevClose: 208 })).startsWith('-'));
  ok('a price keeps cents', priceText(210) === '$210.00');
  ok('a sub-dollar price keeps four decimals', priceText(0.0421) === '$0.0421');
  ok('a large price is grouped', priceText(5243.1) === '$5,243.10');
  ok('a missing price is a dash, never a zero', priceText(null) === '—');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── a bar time has three shapes ──');

{
  ok('a yyyy-mm-dd string passes through', barDateIso('2026-12-04') === '2026-12-04');
  // ⚠️ SECONDS, NOT MILLISECONDS. Lightweight Charts' UTCTimestamp is in seconds; treating it as
  // milliseconds dates every intraday chart to January 1970.
  ok('a UTCTimestamp in seconds resolves to its Eastern trading day',
    mut('msnotseconds') ? false : barDateIso(1796418000) === '2026-12-04',
    String(barDateIso(1796418000)));
  ok('a business-day object resolves',
    barDateIso({ year: 2026, month: 12, day: 4 }) === '2026-12-04');
  ok('nothing resolves to nothing rather than to Invalid Date',
    barDateIso(null) === null && barDateIso('') === null && barDateIso(0) === null);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the configuration strip is the LIVE state ──');

{
  const lines = chartStateLines({
    tfLabel: '1 hour', chartTypeLabel: 'Candles',
    compare: [
      { symbol: 'MSFT', percent: 4.21, partial: false },
      { symbol: 'NVDA', percent: 11.9, partial: true },
      { symbol: 'XYZQ', refused: 'no-bars', text: 'no overlapping history' },
    ],
    indicators: ['EMA 21', 'RSI 14'],
    evidenceOn: true, evidenceCount: 7, newsOn: true, drawings: 3, extendedHours: true,
  });
  const by = Object.fromEntries(lines.map((l) => [l.key, l]));
  ok('the interval and chart type lead', lines[0].key === 'interval' && /1 hour/.test(lines[0].label));
  ok('the chart type is on the card', /Candles/.test(lines[0].label));
  ok('compared symbols are named',
    mut('nocompare') ? false : /MSFT, NVDA, XYZQ/.test(by.compare.label));
  ok('each comparison carries its own percentage', /MSFT \+4\.2%/.test(by.compare.detail));
  // ⚠️ THE PARTIAL FLAG. A symbol whose history starts inside the window outperformed over a
  // different period; two bare percentages side by side read as one answer to one question.
  ok('a partial history is said to be partial',
    mut('hidepartial') ? false : /NVDA \+11\.9% \(partial history\)/.test(by.compare.detail), by.compare.detail);
  ok('a refused comparison carries its reason rather than being dropped',
    mut('droprefused') ? false : /XYZQ: no overlapping history/.test(by.compare.detail));
  ok('indicators are named, not counted',
    mut('countindicators') ? false : /Indicators: EMA 21, RSI 14/.test(by.indicators.label));
  ok('evidence markers are named with their count', /Evidence markers \(7\)/.test(by.markers.label));
  ok('news markers are named', /News markers/.test(by.markers.label));
  ok('drawings are counted', /3 drawings/.test(by.markers.label));
  ok('extended hours is stated when shown', /Extended hours/.test(by.ext.label));

  // ⚠️ AN OFF FEATURE IS ABSENT, NOT PRESENT-AND-EMPTY. A strip of "Compare: none. Indicators:
  // none." reads as a checklist and buries the one line that matters.
  const bare = chartStateLines({ tfLabel: '1 day', chartTypeLabel: 'Candles' });
  ok('nothing optional appears when nothing optional is on',
    mut('alwaysallrows') ? false : bare.length === 1 && bare[0].key === 'interval',
    bare.map((l) => l.key).join(','));
  ok('one drawing is singular', /1 drawing\b/.test(chartStateLines({ drawings: 1 })[0]?.label || ''));
  ok('evidence on with nothing visible still says evidence',
    /Evidence markers$/.test(chartStateLines({ evidenceOn: true, evidenceCount: 0 })[0].label));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the link reopens the chart and indexes nothing ──');

{
  const u = chartShareUrl('https://www.catalystpit.com', 'AAPL', {
    tf: '1h', compare: ['MSFT', 'NVDA'], indicators: ['ema', 'rsi'],
    evidenceOn: true, newsOn: true, chartType: 'candles', defaultTf: '1D',
  });
  ok('it points at the ticker page', u.startsWith('https://www.catalystpit.com/ticker/AAPL?'));
  ok('the timeframe is carried', /[?&]tf=1h/.test(u));
  ok('the comparisons are carried', /[?&]cmp=MSFT%2CNVDA|[?&]cmp=MSFT,NVDA/.test(u), u);
  ok('the indicators are carried', /ind=ema/.test(u));
  ok('news on is carried', /news=1/.test(u));
  // ⚠️ ONLY THE NON-DEFAULT STATE. Evidence markers are ON by default, so ev=1 would be on every
  // link ever copied and would carry no information; ev=0 is the instruction that matters.
  ok('evidence ON adds no parameter', mut('alwaysev') ? false : !/ev=/.test(u));
  ok('evidence OFF does add one',
    /ev=0/.test(chartShareUrl('https://x', 'AAPL', { evidenceOn: false })));
  ok('the default timeframe adds no parameter',
    !/tf=/.test(chartShareUrl('https://x', 'AAPL', { tf: '1D', defaultTf: '1D', evidenceOn: true })));
  ok('a bare chart produces a bare URL',
    chartShareUrl('https://x', 'AAPL', { evidenceOn: true }) === 'https://x/ticker/AAPL');
  ok('compare entries may be objects or strings',
    /cmp=MSFT/.test(chartShareUrl('https://x', 'A', { compare: [{ symbol: 'MSFT' }], evidenceOn: true })));

  // ── ⚠️ THE CHART TYPE NEVER SURVIVED THE ROUND TRIP, AND PRODUCTION SHOWED IT ─────────────────
  //
  // Measured in a real browser against the deployed page: every copied link read
  // "…/ticker/AAPL?ct=Candles&cmp=MSFT" — including from a chart whose type nobody had touched.
  // Two halves of one mistake, each of which guessed at a registry it could have asked:
  // chartShareUrl compared the id against the literal 'candles' while CHART_TYPES declares
  // 'Candles', so the parameter was always written; and parseChartShareParams validated the SHAPE
  // (/^[a-z-]+$/) rather than the id list, so the value it wrote was then always refused.
  ok('the real registry id of the default chart type is capitalised',
    CHART_TYPE_IDS.includes('Candles') && !CHART_TYPE_IDS.includes('candles'), CHART_TYPE_IDS.join(','));
  ok('an unchanged chart type adds no parameter',
    mut('alwaysct') ? false : !/ct=/.test(chartShareUrl('https://x', 'A',
      { chartType: 'Candles', defaultChartType: 'Candles', evidenceOn: true })));
  ok('a changed chart type is carried as its registry id',
    /ct=Line/.test(chartShareUrl('https://x', 'A', { chartType: 'Line', defaultChartType: 'Candles', evidenceOn: true })));
  ok('...and comes back out again',
    mut('ctshapecheck') ? false
      : parseChartShareParams('?ct=Line', { allowedChartTypes: CHART_TYPE_IDS }).chartType === 'Line');
  ok('an unknown chart type is dropped',
    parseChartShareParams('?ct=Hollow', { allowedChartTypes: CHART_TYPE_IDS }).chartType === undefined);
  ok('the host passes the registry list, not a shape',
    mut('hostshapecheck') ? false : /allowedChartTypes: CHART_TYPE_IDS/.test(strip(load(HOST))));
  ok('the chart passes the registry default',
    /defaultChartType: DEFAULT_VIEW\.chartType/.test(strip(load(CHART))));

  // Round trip.
  const back = parseChartShareParams(new URL(u).search, {
    allowedTf: ['1D', '1h', '5m'], allowedIndicators: ['ema', 'rsi', 'sma'],
  });
  ok('the link round-trips the timeframe', back.tf === '1h');
  ok('the link round-trips the comparisons', back.compare.join(',') === 'MSFT,NVDA');
  ok('the link round-trips the indicators', back.indicators.join(',') === 'ema,rsi');
  ok('the link round-trips the news flag', back.newsOn === true);
  // ⚠️ WHITELISTED, NOT TRUSTED. A hand-edited URL must not be able to request an interval we do
  // not serve or an indicator the registry does not declare.
  ok('an unknown timeframe is dropped',
    mut('trustanytf') ? false : parseChartShareParams('?tf=99y', { allowedTf: ['1D'] }).tf === undefined);
  ok('an unknown indicator is dropped',
    parseChartShareParams('?ind=evil', { allowedIndicators: ['ema'] }).indicators === undefined);
  ok('a malformed compare symbol is dropped',
    mut('trustanysym') ? false : parseChartShareParams('?cmp=../../etc,MSFT').compare.join(',') === 'MSFT');
  ok('the compare list is bounded',
    parseChartShareParams(`?cmp=${Array.from({ length: 30 }, (_, i) => `S${i}`).join(',')}`).compare.length <= 8);
  ok('an empty query parses to nothing', Object.keys(parseChartShareParams('')).length === 0);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the arrows have to say what they are ──');

// ⚠️ A SHARED IMAGE HAS NO HOVER. On the live chart an insider marker is an arrow — direction by
// side and shape, family by colour, everything else on hover — and evidence-markers.mjs argues at
// length for keeping it that way. Posted to X or Instagram, that arrow is unexplained decoration.
{
  const grp = (o = {}) => ({
    family: 'insider', direction: 'positive', items: [{ facts: {} }],
    x: 100, y: 100, position: 'belowBar', color: '#1E5C38', prominent: false, epoch: 1, ...o,
  });

  ok('a buy says Insider Buy',
    shareMarkerLabel(grp()) === (mut('nobuyword') ? 'Insider' : 'INSIDER BUY'));
  ok('a sell says Insider Sell',
    mut('sellsaysbuy') ? false : shareMarkerLabel(grp({ direction: 'negative' })) === 'INSIDER SELL');
  ok('a value is kept when the engine produced one',
    shareMarkerLabel(grp({ items: [{ facts: { totalValueLabel: '$3.2M' } }] })) === 'INSIDER BUY $3.2M');
  ok('...on sells too',
    shareMarkerLabel(grp({ direction: 'negative', items: [{ facts: { totalValueLabel: '$850K' } }] }))
      === 'INSIDER SELL $850K');
  ok('no value means the words alone, never a computed one',
    mut('inventvalue') ? false : shareMarkerLabel(grp()) === 'INSIDER BUY');
  // ⚠️ TWO RECORDS ON ONE BAR DO NOT GET THEIR VALUES ADDED. That total would be this file's
  // invention; the count is a fact.
  ok('several records on one bar get a count, not a summed figure',
    mut('sumvalues') ? false
      : shareMarkerLabel(grp({ items: [{ facts: { totalValueLabel: '$1M' } }, { facts: {} }] })) === 'INSIDER BUYS (2 EVENTS)');
  // ⚠️ A BAR CARRYING A PURCHASE AND A SALE IS NEITHER.
  ok('a mixed bar is not called a buy or a sell',
    mut('mixedisbuy') ? false
      : shareMarkerLabel(grp({ direction: 'mixed', items: [{}, {}] })) === 'INSIDER ACTIVITY (2 EVENTS)');
  ok('planned sales remain explicitly marked on chart exports',
    shareMarkerLabel(grp({direction:'negative',items:[{family:'insider',type:'insider_planned_sell',direction:'negative',facts:{sellers:1,transactions:1,totalValueLabel:'$255K',salePlan:'planned'}}]})) === 'INSIDER PLANNED SELL $255K');
  ok('a non-insider family takes no inline label',
    shareMarkerLabel(grp({ family: 'congress' })) === null
    && shareMarkerLabel(grp({ family: 'catalyst' })) === null);

  // The plan.
  const many = Array.from({ length: 40 }, (_, i) => grp({ x: i * 12, y: 100, epoch: i, prominent: i === 30 }));
  const plan = planShareLabels(many, { bounds: { x: 0, y: 0, w: 600, h: 400 } });
  ok('the number of inline labels is bounded', plan.length <= MAX_SHARE_LABELS, String(plan.length));
  ok('no two labels land on top of each other',
    mut('nogap') ? false : plan.every((a, i) => i === 0 || Math.abs(a.x - plan[i - 1].x) >= MIN_LABEL_GAP_PX),
    plan.map((p) => p.x).join(','));
  // ── ⚠️ THE GAP IS THE REAL WIDTH OF THE WORDS, NOT A GUESS AT IT ─────────────────────────────
  //
  // A fixed 104px was a guess about how wide a chip is, and it was wrong: "Insider Buy $1.9M"
  // renders about 155px. Two labels 125px apart passed the rule and then overlapped on production
  // — twice, since the first attempt fixed the scaling and left the width alone.
  const wide = planShareLabels(
    [grp({ x: 200, y: 100, items: [{ facts: { totalValueLabel: '$1.9M' } }] }),
      grp({ x: 325, y: 100, items: [{ facts: { totalValueLabel: '$1.9M' } }] })],
    { widthOf: () => 155, bounds: { x: 0, y: 0, w: 900, h: 400 } },
  );
  ok('two chips whose RECTANGLES overlap cannot both be drawn',
    mut('ignorewidth') ? false : wide.length === 1, `${wide.length} kept`);
  ok('...while two that clear each other both survive',
    planShareLabels(
      [grp({ x: 100, y: 100 }), grp({ x: 500, y: 100 })],
      { widthOf: () => 155, bounds: { x: 0, y: 0, w: 900, h: 400 } },
    ).length === 2);
  ok('...and two at the same x on different rows both survive',
    planShareLabels(
      [grp({ x: 300, y: 80 }), grp({ x: 300, y: 220 })],
      { widthOf: () => 155, bounds: { x: 0, y: 0, w: 900, h: 400 } },
    ).length === 2);
  ok('the card measures the real text rather than passing a constant',
    mut('constantwidth') ? false
      : /const widthOf = \(t\) => ctx\.measureText\(String\(t \|\| ''\)\)\.width \+ padX \* 2;/.test(strip(load(CARD))));
  ok('...with the font already set, since the measurement depends on it',
    strip(load(CARD)).indexOf('ctx.font = `600 ${size}px') < strip(load(CARD)).indexOf('const labels = planShareLabels('));
  ok('the labels come out in left-to-right order', plan.every((a, i) => i === 0 || a.x >= plan[i - 1].x));
  // ⚠️ SIGNIFICANCE FIRST, THEN RECENCY — and `prominent` is the canonical attention tag the chart
  // already sized the marker by, not a second rule invented for the export.
  ok('a promoted marker is never crowded out by ordinary ones',
    mut('ignoreprominence') ? false : plan.some((p) => p.prominent === true));
  const recent = planShareLabels(
    [grp({ x: 10, epoch: 1 }), grp({ x: 500, epoch: 99 })],
    { maxLabels: 1, bounds: { x: 0, y: 0, w: 600, h: 400 } },
  );
  ok('with room for one, the most recent wins', recent.length === 1 && recent[0].epoch === 99);
  ok('a marker scrolled off the chart gets no label',
    planShareLabels([grp({ x: -400 }), grp({ x: 9000 })], { bounds: { x: 0, y: 0, w: 600, h: 400 } }).length === 0);
  ok('a marker with no coordinate is skipped rather than drawn at zero',
    mut('guessposition') ? false : planShareLabels([grp({ x: null }), grp({ y: undefined })]).length === 0);
  ok('the side is carried through, so a buy label sits below and a sell above',
    planShareLabels([grp()], {})[0].below === true
    && planShareLabels([grp({ position: 'aboveBar', direction: 'negative' })], {})[0].below === false);

  // The legend.
  const legend = shareLegend([
    grp(), grp({ direction: 'negative' }), grp({ family: 'congress', color: '#5A2A98' }),
    grp({ direction: 'negative' }),
  ]);
  ok('the legend names insider buys and sells separately',
    mut('onelegendentry') ? false
      : legend.some((e) => e.text === 'Insider buy') && legend.some((e) => e.text === 'Insider sell'));
  ok('the legend covers the other families present too', legend.some((e) => e.text === 'Congress trade'));
  ok('the legend counts the records behind each kind', legend.find((e) => e.key === 'insiderSell').count === 2);
  // ⚠️ ONLY WHAT IS ON THE IMAGE. A key naming a family the reader cannot see implies the chart is
  // showing something it is not.
  ok('a family not in the capture gets no legend entry',
    mut('legendeverything') ? false : !legend.some((e) => e.text === 'Institutional 13F'));
  ok('an off-screen marker contributes no legend entry',
    shareLegend([grp({ x: null })]).length === 0);
  ok('the legend carries each kind own colour, so it keys the chart',
    legend.every((e) => /^#[0-9A-F]{6}$/i.test(e.color || '')));
}

{
  const k = load(CARD);
  const s = strip(k);
  ok('the card draws the inline labels', mut('nolabeldraw') ? false : /drawMarkerLabels\(ctx, capture, place, f\)/.test(s));
  // ── ⚠️ THE COLLISION PLAN RUNS IN CARD PIXELS, AFTER THE SCALING ─────────────────────────────
  //
  // The capture is contained into the frame — a 540px-tall chart inside a 409px landscape box is
  // compressed by 0.76 — so a gap rule applied BEFORE that scaling is applied to the wrong
  // distances. Chips that cleared each other by 110px in chart space landed 83px apart on the
  // card. Measured on production: three chips on TEAM drew over one another. Only the card knows
  // its scale, and the two formats do not share one.
  ok('the candidates are mapped into card space before they are planned',
    mut('planbeforescale') ? false
      : /const mx = place\.x \+ c\.x \* sx;\s*\n\s*const my = place\.y \+ c\.y \* sy;/.test(s));
  ok('...and the chart hands over candidates rather than a finished plan',
    /markerCandidates: groups\.slice\(0, 200\)/.test(strip(load(CHART))));
  ok('...so the chip is drawn at the planned coordinate, not re-scaled a second time',
    mut('doublescale') ? false : /const x = Math\.round\(l\.x - w \/ 2\);/.test(s) && !/l\.x \* sx/.test(s));
  // ⚠️ MAPPED THROUGH THE SAME SCALE THE CAPTURE WAS DRAWN AT, and in CSS pixels — the composed
  // canvas is devicePixelRatio times larger, so a raw pixel coordinate would land a label at a
  // third of its marker's position on a retina capture.
  ok('the coordinates are scaled from the capture CSS size',
    mut('rawcoords') ? false : /const sx = place\.w \/ cssW;/.test(s) && /const sy = place\.h \/ cssH;/.test(s));
  ok('a capture without a CSS size draws no labels rather than wrong ones',
    /if \(!\(cssW > 0 && cssH > 0\)\) return;/.test(s));
  ok('the chip keeps the marker own colour, so buy and sell still read as buy and sell',
    mut('onecolourchip') ? false : /ctx\.fillStyle = l\.color \|\| B\.green;/.test(s));
  // ── ⚠️ THE PLAN MUST SEE THE RECTANGLE THAT WILL BE PAINTED ─────────────────────────────────
  //
  // One overlap took four attempts, and each earlier fix was real and left the next one standing:
  // the plan ran in CHART pixels while the chips were drawn SCALED; the gap was a fixed 104px
  // against a 155px chip; the edge clamp pulled two separated chips onto the same boundary; and
  // finally the plan compared MARKER centres while the draw offset each chip by its direction — a
  // buy below its bar and a sell above — so two markers 60px apart vertically became two chips
  // 18px apart. Production drew that on TEAM.
  //
  // The invariant these four assertions hold: everything that moves a chip happens BEFORE the
  // plan, and the drawing loop decides nothing.
  ok('the direction offset is applied before the plan',
    mut('offsetafterplan') ? false
      : /const cy = below \? my \+ 16 \* sy \+ 6 \+ h \/ 2 : my - 16 \* sy - 6 - h \/ 2;/.test(s));
  ok('both clamps are applied before the plan',
    mut('clampafterplan') ? false
      : /const clamp = \(cx, cy, text\)/.test(s)
        && s.indexOf('const clamp = (cx, cy, text)') < s.indexOf('const labels = planShareLabels('));
  ok('...and the clamp bounds the centre on both axes',
    /const right = place\.x \+ place\.w - axisW - 4 - halfW;/.test(s)
      && /const left = place\.x \+ 4 \+ halfW;/.test(s)
      && /y: Math\.max\(place\.y \+ 4 \+ halfH/.test(s));
  // ⚠️ THE RIGHT EDGE IS THE PLOT, NOT THE CANVAS. The capture carries the price scale down its
  // right-hand side; clamping to the canvas painted a chip across it. Measured on CRESY: "Insider
  // Sell $123K" sat over the 16.00, 15.00 and 14.00 labels.
  ok('the price scale is reserved so a chip cannot cover it',
    mut('chipoveraxis') ? false : /const axisW = Math\.max\(0, Number\(capture\?\.axisRight\) \|\| 0\) \* sx;/.test(s));
  // ⚠️ AND A PLOT NARROWER THAN THE CHIP MUST NOT INVERT THE BOUNDS. Math.min against a right edge
  // that has fallen left of the left edge would pin every chip off the card.
  ok('...without inverting when the plot is narrower than a chip',
    /Math\.max\(left, Math\.min\(cx, Math\.max\(left, right\)\)\)/.test(s));
  // ⚠️ THE DRAWING LOOP PAINTS THE PLANNED CENTRE AND NOTHING ELSE. A position computed in the
  // loop is one the collision rule never saw, which is how this bug survived three fixes.
  ok('the drawing loop paints the planned centre and computes no position of its own',
    mut('unclamped') ? false
      : /const x = Math\.round\(l\.x - w \/ 2\);/.test(s) && /const y = Math\.round\(l\.y - h \/ 2\);/.test(s)
        && !/l\.below \? my/.test(s));
  ok('the legend is drawn above the configuration lines',
    mut('nolegenddraw') ? false : /sy \+= drawLegend\(ctx, capture\?\.markerLegend/.test(s));
  ok('the legend draws a coloured dot per kind', /ctx\.arc\(x \+ dot \/ 2, y, dot \/ 2/.test(s));
  ok('no legend is drawn when the capture carries no markers', /if \(!legend\?\.length\) return 0;/.test(s));

  const c = load(CHART);
  const cs = strip(c);
  // ⚠️ THE POSITIONS COME FROM THE CHART, NOT FROM ARITHMETIC OVER THE BARS — which is also what
  // makes the set honest about the VISIBLE range, since a scrolled-off marker returns null.
  ok('marker positions are read from the live chart',
    mut('computecoords') ? false
      : /ts\.timeToCoordinate\(m\.time\)/.test(cs) && /series\.priceToCoordinate\(/.test(cs));
  ok('the y is the bar high or low, matching the side the marker was placed on',
    /m\.position === 'belowBar' \? bar\.low : bar\.high/.test(cs));
  ok('the build is kept rather than recomputed at capture time',
    mut('rebuildmarkers') ? false : /evidenceBuiltRef\.current = built;/.test(cs));
  ok('significance comes from the size the chart already gave the marker',
    mut('newsignificance') ? false : /prominent: Number\(m\.size\) > TIER_SIZE\.routine/.test(cs));
  ok('a mixed group is detected before the label is written',
    /items\.some\(\(e\) => e\.direction !== items\[0\]\.direction\)/.test(cs));
  ok('the capture carries its CSS size for the mapping', /cssWidth: capW/.test(cs) && /cssHeight: h0/.test(cs));
  // ── ⚠️ THE CAPTURE IS TAKEN AT THE CARD'S SHAPE, NOT THE SCREEN'S ─────────
  //
  // The chart host is 664x540 on a 1440px viewport: aspect 1.23 against a 1.78 card. Contained —
  // and it must be contained, because covering crops candles off both ends — a third of the
  // landscape card was blank. The chart is briefly resized, screenshotted and put back.
  ok('the chart is captured at the card’s aspect',
    mut('narrowcapture') ? false
      : /const targetW = Math\.round\(h0 \* aspect\);/.test(cs) && /chart\.resize\(targetW, h0\)/.test(cs));
  // ⚠️ AND THE ASPECTS COME FROM THE FRAME, so a change to the card layout cannot leave the capture
  // shaped for the old one. A hardcoded 1.74 here was wrong for portrait within one commit.
  ok('the capture aspect is derived from the frame, not hardcoded',
    mut('hardcodedaspect') ? false
      : /const box = shareFrame\(id\)\.chart;/.test(cs) && /return box\.w \/ box\.h;/.test(cs));
  // ⚠️ ONCE PER FORMAT. Landscape's chart box is 1.97 and portrait's is 1.20; one capture sized for
  // either letterboxes badly in the other, trading one blank margin for another.
  ok('a capture is taken for each format',
    mut('onecapture') ? false
      : /landscape: captureAt\(aspectOf\('landscape'\)\)/.test(cs)
        && /portrait: captureAt\(aspectOf\('portrait'\)\)/.test(cs));
  ok('...and the card draws the one matching the chosen format',
    /const capture = captureIn\?\.byFormat\?\.\[formatId\] \|\| captureIn;/.test(load('src/components/chart/ChartShareCard.jsx')));
  // ⚠️ THE READER'S OWN BARS, NOT MORE OF THEM. Widening without restoring the logical range would
  // reveal history they had not chosen to look at — which the brief forbids in so many words.
  ok('the visible range is saved and restored around the resize',
    mut('rangedrift') ? false
      : /return chart\.timeScale\(\)\.getVisibleLogicalRange\(\);/.test(cs)
        && (cs.match(/setVisibleLogicalRange\(range0\)/g) || []).length >= 2);
  ok('...and the chart is put back to the size it was', /chart\.resize\(w0, h0\)/.test(cs));
  // ⚠️ AND A CHART WITH DRAWINGS KEEPS THE NARROWER CAPTURE. The drawing overlay is a separate
  // canvas that does not re-render inside this synchronous block, and the price scale does not
  // scale with the plot, so a restored trendline would drift toward the right edge. A reader's own
  // drawing in the wrong place is a worse defect than a wide margin.
  ok('a chart carrying drawings is not resized',
    mut('resizeoverdrawings') ? false
      : /const hasDrawings = \(drawingsRef\.current\?\.length \|\| 0\) > 0;/.test(cs)
        && /if \(!hasDrawings && Math\.abs\(targetW - w0\) > 24\)/.test(cs));
  // ⚠️ AND THE MARKER COORDINATES ARE READ WHILE IT IS STILL WIDE. timeToCoordinate answers for the
  // current width; reading it after the restore would place every chip at 0.68 of its bar.
  ok('the marker coordinates are read before the chart is restored',
    mut('markersafterrestore') ? false
      : cs.indexOf('...markerOverlay()') < cs.indexOf('if (resized) restore();\n          return made;'));
  // ⚠️ THE LIVE MARKER POLICY IS UNTOUCHED. This is the regression the brief names: shapes, sides,
  // colours, sizes and the promoted text all still come from evidence-markers.mjs.
  ok('the live marker build is still the only thing setting markers on the series',
    mut('touchlivemarkers') ? false : /markersApiRef\.current\.setMarkers\(visibleMarkers\)/.test(cs) && /const visibleMarkers = viewportMarkers\(built\.markers\)/.test(cs) && /plugin\.setMarkers\(markers\)/.test(cs));
  const em = load('src/lib/chart/evidence-markers.mjs');
  ok('the live marker text uses the canonical label except for popup-only sales',
    /text: g\.popupOnly \? '' : g\.label \|\| \(g\.items\.length > 1 \? String\(g\.items\.length\) : ''\)/.test(em));
  ok('discretionary insider and Congress labels use the zoom-aware viewport layout',
    /g\.label = markerLabelFor\(g\.items\)/.test(em) &&
    /layoutMarkerLabels\(markers, time => ts\.timeToCoordinate\(time\), ts\.width\(\), evidenceVisRef\.current\?\.congressLabels\)/.test(cs));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the caption ──');

{
  const price = priceSummary({ lastClose: 210.4, prevClose: 208, asOf: '2026-12-04' });
  const stateLines = chartStateLines({
    tfLabel: '1 hour', chartTypeLabel: 'Candles',
    compare: [{ symbol: 'MSFT', percent: 4.2, partial: false }],
    indicators: ['EMA 21'], evidenceOn: true, evidenceCount: 7,
  });
  const cap = chartShareCaption({
    symbol: 'AAPL', company: 'Apple Inc.', tfLabel: '1 hour', price, stateLines,
    url: 'https://www.catalystpit.com/ticker/AAPL?tf=1h',
  });
  ok('the caption names the ticker and the company', /AAPL \(Apple Inc\.\)/.test(cap));
  ok('the caption names the timeframe', /stock chart, 1 hour/.test(cap));
  ok('the caption carries the price and its basis',
    mut('captionnobasis') ? false : /\$210\.40/.test(cap) && /Last close 2026-12-04/.test(cap));
  // ── ⚠️ THE CONFIGURATION IS NOT RECITED ANY MORE ──────────────────────────
  //
  // This used to require "EMA 21" in the caption, along with every other indicator and every
  // marker count. All of it is drawn ON the picture, labelled, in the reader's own colours.
  // Repeating it reads as machine output and buries the one line a reader needs. What survives is
  // what the picture cannot say: the comparison symbol, which is otherwise just a second line.
  ok('the caption names a comparison, which the picture alone does not explain',
    /Compared with MSFT/.test(cap));
  ok('...and does not recite the indicator list',
    mut('captionlistsindicators') ? false : !/EMA 21/.test(cap) && !/Indicators:/.test(cap));
  ok('the caption carries the link', /ticker\/AAPL\?tf=1h/.test(cap));
  // ── ⚠️ EXACTLY ONE CLICKABLE DESTINATION, AND NO BARE DOMAIN ──────────────
  //
  // X autolinks `CatalystPit.com` exactly as it autolinks a full URL, and **it builds its card
  // from the FIRST link in the post**. The caption read "Explore the research at CatalystPit.com:"
  // above the chart's own address, so X carded the homepage — whose Open Graph image is the brand
  // wordmark. That is the generic logo that survived a correct og:image, a correct twitter:image
  // and a byte-verified upload: the image was never the problem, the link order was.
  //
  // ⚠️ COUNTED, NOT EYEBALLED. A string search for "https" cannot see a bare domain, which is
  // precisely how this one hid for two rounds of fixes aimed at the image.
  {
    const d = clickableDestinations(cap);
    ok('the caption offers exactly one clickable destination',
      mut('twodestinations') ? false : d.length === 1, d.map((x) => x.text).join(' | '));
    ok('...and it is not a bare domain',
      mut('baredomain') ? false : !d.some((x) => x.bare), d.filter((x) => x.bare).map((x) => x.text).join(' | '));
    ok('...and the sentence offering it names no domain',
      !/CatalystPit\.com/i.test(cap.replace(/https?:\/\/\S+/g, '')));
  }
  ok('the caption disclaims advice',
    mut('captionnoadvice') ? false : /Not investment advice/.test(cap));
  // ⚠️ NO VIEW ON THE STOCK, AND NO TAG FARM. The thing a chart card is normally for is exactly
  // what this one must not do.
  // ⚠️ IT LOOKS FOR A RECOMMENDATION, NOT FOR THE WORDS "BUY" AND "SELL". The old pattern banned
  // the bare words, and so reddened on "Insider buys and sells are marked directly on the chart" —
  // a description of what is drawn on the picture, which is the opposite of a call. A guard that
  // cannot tell a noun from an imperative gets relaxed by whoever trips it next; this one names the
  // constructions that would actually be advice.
  ok('the caption makes no call',
    mut('captionsignal') ? false
      : !/\b(buy|sell|short|long) (now|here|this|the dip)|price target|our target|bullish|bearish|breakout imminent|(will|going to) (rise|fall|run|moon|crash|pop|dump)|should (buy|sell)|strong (buy|sell)|load(ing)? up/i
        .test(cap.replace(/#\w+/g, '')));
  // ⚠️ AND THE FACTUAL SENTENCE IS STILL ALLOWED, so nobody "fixes" the guard by deleting it.
  ok('...while still describing what the markers are',
    cap.includes('Insider buys and sells are marked directly on the chart.'));
  ok('the tags describe the content and there are three at most',
    (cap.match(/#\w+/g) || []).length <= 3);
  ok('a company we do not know is omitted rather than invented',
    !/\(\)/.test(chartShareCaption({ symbol: 'AAPL', tfLabel: '1 day', url: 'u' })));
  ok('no price means no price line in the caption',
    !/\$/.test(chartShareCaption({ symbol: 'AAPL', tfLabel: '1 day', price: null, url: 'u' })));
  ok('the filename carries the symbol, interval and format',
    chartShareFilename('AAPL', '1h', 'landscape', new Date('2026-12-06T12:00:00Z'))
      === 'catalystpit-AAPL-1h-landscape-2026-12-06.png');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the card component ──');

{
  const k = load(CARD);
  const s = strip(k);
  ok('the canvas is sized from the frame, not from literals', /canvas\.width = f\.w; canvas\.height = f\.h/.test(s));
  ok('the capture is drawn through fitChart',
    mut('drawstretched') ? false : /fitChart\(/.test(s) && /drawImage\(capture\.canvas, place\.x/.test(s));
  // ⚠️ THE MOUNT IS DRAWN AROUND THE IMAGE, NOT AROUND THE BOX. A near-square capture — a Terminal
  // host, or any chart with the News drawer open, which takes its width FROM the chart — inside a
  // 3.4:1 landscape box left a 363-pixel chart in the middle of a 1128-pixel white rectangle on
  // production, which reads as a chart that failed to load.
  ok('the mount and the border follow the placed image',
    mut('mountthebox') ? false
      : /ctx\.fillRect\(place\.x, place\.y, place\.w, place\.h\)/.test(s)
        && /ctx\.strokeRect\(place\.x \+ 1/.test(s));
  ok('the mount is the chart own background colour',
    mut('whitemount') ? false : /capture\.background \|\| B\.white/.test(s));
  // ⚠️ THE HEADER ALREADY SAYS THE INTERVAL, so the strip must not spend a line repeating it —
  // that line is what pushed the comparison under the footer.
  ok('the strip does not repeat the interval the header carries',
    mut('repeatinterval') ? false : /if \(ln\.key === 'interval'\) continue;/.test(s));
  ok('a configuration line is drawn only if it fits entirely above the footer',
    mut('cliphalfline') ? false : /const floor = F\.footer\.y - 10;/.test(s) && /if \(sy > floor\) break;/.test(s));
  ok('a failed capture says so rather than shipping an empty frame',
    /could not be captured/.test(k));
  ok('the webfonts are awaited before drawing',
    mut('nofontwait') ? false : /await fontsReady\(\)/.test(s) && /document\.fonts\.load/.test(s));
  ok('the wordmark is the two halves the Logo component uses',
    /fillText\('Catalyst'/.test(s) && /fillText\('Pit'/.test(s) && /italic/.test(s));
  ok('CatalystPit.com is on the image',
    mut('nodomain') ? false : /fillText\('CatalystPit\.com'/.test(s));
  ok('the required footer note is on the image', /SHARE_FOOTER_NOTE/.test(s));
  ok('...and it is the wording asked for', SHARE_FOOTER_NOTE === 'Chart and evidence from Catalyst Pit');
  // ⚠️ THE LIBRARY'S LICENCE. Visible attribution wherever the chart is published, and this is the
  // furthest it gets published.
  ok('the chart library attribution is drawn on the card',
    mut('noattribution') ? false : /attribution/.test(s) && /ctx\.fillText\(attribution/.test(s));
  ok('...and the host passes the real constant',
    /attribution: CHART_ATTRIBUTION/.test(strip(load(CHART))) && CHART_ATTRIBUTION.length > 4);
  ok('the Eastern timestamp is on the image',
    mut('notimestamp') ? false : /etStamp\(now\)/.test(s) && /America\/New_York/.test(s));
  ok('the price strip is omitted entirely when there is no price',
    mut('alwayspricestrip') ? false : /if \(price\) \{/.test(s));
  ok('the price basis is drawn beside the price', /fillText\(fit\(ctx, price\.basis/.test(s));
  ok('the configuration lines are drawn', /for \(const ln of stateLines\)/.test(s));
  // ⚠️ EVERY REGION IS DRAWN AT ITS OWN ORIGIN. The strip was drawn at F.pad, which equals
  // F.state.x in the stacked portrait layout and does NOT in the landscape column — production
  // rendered "Evidence markers (103) · News markers" across the candles at x=36 while the column
  // it belonged to started at x=724.
  ok('the configuration column is drawn at its own x, not at the page padding',
    mut('stripatpad') ? false
      : /ctx\.fillText\(fit\(ctx, ln\.label, F\.state\.w\), F\.state\.x, sy\)/.test(s)
        && /ctx\.fillText\(fit\(ctx, ln\.detail, F\.state\.w\), F\.state\.x, sy\)/.test(s));
  ok('the ticker and company are drawn', /fillText\(symbol \|\| ''/.test(s) && /if \(company\)/.test(s));

  ok('both formats are selectable in the modal', /SHARE_FORMAT_IDS\.map/.test(s));
  ok('the image is produced as a PNG blob', /'image\/png'/.test(s));
  ok('download names the file after the chart', /a\.download = filename/.test(s));
  ok('the object URL is revoked after the click, not in the same frame',
    mut('revokenow') ? false : /setTimeout\(\(\) => URL\.revokeObjectURL/.test(s));
  ok('the caption can be copied', /clipboard\.writeText\(caption\)/.test(s));
  ok('the link can be copied', /clipboard\.writeText\(url\)/.test(s));
  ok('native sharing tries the FILE first',
    mut('noshareapi') ? false : /navigator\.canShare\?\.\(\{ files: \[file\] \}\)/.test(s));
  ok('...then text and link', /navigator\.share\(\{ title, text: caption, url \}\)/.test(s));
  ok('...then falls back to a download and a copied caption',
    mut('nofallback') ? false : /await download\(\);\s*\n\s*await copyCaption\(\)/.test(s));
  ok('a cancelled share sheet is not an error', /AbortError/.test(s));
  ok('the blob is invalidated when the format changes',
    mut('staleblob') ? false : /blobRef\.current = null/.test(s));
  ok('the card is redrawn when the format changes', /\[info, capture, formatId\]/.test(s));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the chart: the button, the capture and the live state ──');

{
  const c = load(CHART);
  const s = strip(c);
  ok('a Share button is in the toolbar',
    mut('nosharebutton') ? false : /title="Share this chart"/.test(c));
  ok('it sits with Compare, Evidence and News', c.indexOf('title="Share this chart"') > c.indexOf('title="News for this ticker"'));
  // ⚠️ RESIZING MAY MOVE AN ACTION, NOT REMOVE ONE. The rule this file states twice already, once
  // for News and once for Compare, each of which was dropped outright on a phone.
  ok('Share is also in the overflow menu, so a narrow panel keeps it',
    mut('shareonlywide') ? false : /onClick=\{openShare\}>Share chart…</.test(c));
  ok('the overflow maths accounts for the new button',
    mut('uncountedwidth') ? false : /share: 74/.test(s) && /ACTION_W\.share/.test(s));
  ok('it is in the chart context menu too', (c.match(/Share chart…/g) || []).length >= 2);

  // ⚠️ THE SAME CAPTURE "Save chart image…" USES, not a second renderer.
  ok('the capture is the library screenshot plus our overlay',
    mut('redrawchart') ? false : /chart\.takeScreenshot\(\)/.test(s) && /canvas\[data-cp-drawings\]/.test(s));
  ok('they are composited by the existing composeExport', /composeExport\(\{/.test(s));
  ok('the share capture carries no second caption strip', /caption: null/.test(s));
  ok('only the chart canvases are read, so nothing else on the page can leak',
    mut('capturepage') ? false : !/document\.body/.test(s.slice(s.indexOf('const openShare'), s.indexOf('const shareInfo'))));

  const info = c.slice(c.indexOf('const shareInfo'), c.indexOf('const shareLink'));
  ok('the price comes from priceSummary, not from a literal', /priceSummary\(\{/.test(info));
  ok('the realtime flag is the chart own entitlement result', /realtime: liveIsRealtime/.test(info));
  ok('the delayed flag cannot disagree with the footer',
    mut('delayeddisagrees') ? false : /delayed: !liveIsRealtime && meta\?\.delayed === true/.test(info));
  ok('the as-of date comes from the last bar', /asOf: barDateIso\(lastBar\?\.time/.test(info));
  // ⚠️ LIVE STATE, NOT DEFAULTS. "Do not silently generate a generic chart that ignores the live
  // state" — these are the same values the legend and the compare chips render from.
  ok('the comparisons come from compareRows', /compare: comparisons/.test(info) && /compareRows \|\| \[\]/.test(info));
  ok('the base symbol is excluded from "compared with"',
    mut('baseincompare') ? false : /r\.symbol !== sym/.test(info));
  ok('the indicators come from the legend the reader sees',
    mut('genericindicators') ? false : /indicatorLegend \|\| \[\]/.test(info));
  ok('a hidden or undrawable indicator is not claimed',
    /l\.visible !== false && !l\.unavailable/.test(info));
  ok('evidence visibility comes from the live toggle', /evidenceVis\?\.enabled !== false/.test(info));
  ok('the visible evidence count is filtered by the same rule the chart draws with',
    /filterEvidence\(evidence \|\| \[\], evidenceVis\)/.test(info));
  ok('the news flag is the live drawer state', /newsOn: newsOpen/.test(info));
  ok('hidden drawings are not counted', /d\.visible !== false/.test(info));
  ok('the company is passed in and never invented here',
    mut('fakecompany') ? false : /company: company \|\| null/.test(info));

  ok('the link is built by chartShareUrl', /chartShareUrl\(/.test(s));
  ok('the default timeframe is passed, so an unchanged interval adds no parameter',
    /defaultTf: initialTimeframe/.test(s));
  ok('the modal is mounted only while open', /\{shareOpen && \(/.test(c));
  ok('closing it drops the capture rather than holding a canvas',
    mut('holdcapture') ? false : /setShareOpen\(false\); setShareCapture\(null\)/.test(s));

  // The seeding of a shared link.
  const seed = c.slice(c.indexOf('const seeded = useRef'), c.indexOf('const p = palette(theme)'));
  ok('a shared link seeds the chart once', /if \(seeded\.current \|\| !initialShared/.test(seed));
  ok('an unknown timeframe in a link is ignored',
    mut('seedanytf') ? false : /if \(s\.tf && timeframe\(s\.tf\)\)/.test(seed));
  ok('a compare list from a link is normalised against the symbol',
    /normaliseCompareList\(s\.compare, sym\)/.test(seed));
  ok('...and bounded by MAX_COMPARE', /slice\(0, MAX_COMPARE\)/.test(seed));
  // ⚠️ THE SAME COERCION THE STORED PAYLOAD USES. A hand-edited link must not be able to introduce
  // an indicator the registry does not declare.
  ok('indicators from a link go through the stored-payload coercion',
    mut('seedanyindicator') ? false : /__coerceInstance\(\{ id \}, built\)/.test(seed));
  ok('the evidence and news flags are seeded', /s\.evidenceOn === false/.test(seed) && /s\.newsOn === true/.test(seed));
  ok('the reason it runs after the stored settings is recorded',
    mut('noseedreason') ? false : /declaration order/.test(c));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the host, and the canonical ──');

{
  const h = load(HOST);
  const s = strip(h);
  ok('the host parses the link', /parseChartShareParams\(window\.location\.search/.test(s));
  // ⚠️ NOT useSearchParams: it needs a Suspense boundary and opts the route out of its static shell.
  ok('useSearchParams is not used', mut('usesearchparams') ? false : !/useSearchParams/.test(s));
  ok('the whitelists come from the registries rather than being retyped',
    mut('retypedwhitelist') ? false : /TIMEFRAMES\.map/.test(s) && /Object\.keys\(INDICATORS\)/.test(s));
  ok('the parsed state reaches the chart', /initialShared=\{shared\}/.test(h));
  ok('the company reaches the chart', /company=\{company\}/.test(h));

  const p = load(PAGE);
  ok('the page passes the MERGED company name, the one it renders itself',
    mut('providername') ? false : /company=\{data\.name \|\| null\}/.test(p));
  // ⚠️ AND NO INDEXABLE JUNK URL IS CREATED. The page keeps its bare self-canonical.
  ok('the ticker page still self-canonicalises to the bare path',
    mut('canonicalquery') ? false : !/alternates:\s*\{\s*canonical:[^}]*search/.test(load('src/app/ticker/[symbol]/page.jsx')));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── and the existing export is untouched ──');

{
  // ⚠️ THE PLAIN PNG EXPORT IS A DIFFERENT PRODUCT AND MUST STILL WORK. "Save chart image…" is the
  // picture at the size it is on screen; this change adds a card beside it rather than replacing it.
  const e = load(EXPORT);
  ok('composeExport still exists', /export function composeExport/.test(e));
  ok('its caption height is unchanged', /CAPTION_HEIGHT = 34/.test(e));
  ok('the plain export is still wired to the menu',
    mut('killexport') ? false : /onClick=\{exportPng\}>Save chart image…</.test(load(CHART)));
  ok('the plain export still carries the library attribution', /attribution: CHART_ATTRIBUTION/.test(strip(load(CHART))));
}

if (MUT) {
  const HOOKS = new Set([
    'wronglandscape', 'portraitfirst', 'bandsoverlap', 'tinychart', 'regionsoverlap', 'emptyframe', 'smallchartoncard', 'chipoveraxis', 'narrowcapture',
    'rangedrift', 'resizeoverdrawings', 'markersafterrestore', 'hardcodedaspect', 'onecapture',
    'coverfit', 'nolettermark',
    'priceguess', 'livewithoutright', 'hidedelay', 'zerochange',
    'msnotseconds',
    'nocompare', 'hidepartial', 'droprefused', 'countindicators', 'alwaysallrows',
    'alwaysev', 'trustanytf', 'trustanysym', 'alwaysct', 'ctshapecheck', 'hostshapecheck',
    'captionnobasis', 'captionnoadvice', 'captionsignal', 'captionlistsindicators', 'twodestinations', 'baredomain',
    'drawstretched', 'whitemount', 'mountthebox', 'repeatinterval', 'cliphalfline', 'shortstrip', 'stripatpad', 'nofontwait', 'nodomain', 'noattribution', 'notimestamp',
    'alwayspricestrip', 'revokenow', 'noshareapi', 'nofallback', 'staleblob',
    'nosharebutton', 'shareonlywide', 'uncountedwidth', 'redrawchart', 'capturepage',
    'delayeddisagrees', 'baseincompare', 'genericindicators', 'fakecompany', 'holdcapture',
    'seedanytf', 'seedanyindicator', 'noseedreason',
    'usesearchparams', 'retypedwhitelist', 'providername', 'canonicalquery', 'killexport',
    // the marker labels
    'nobuyword', 'sellsaysbuy', 'inventvalue', 'sumvalues', 'mixedisbuy', 'nogap',
    'ignoreprominence', 'guessposition', 'onelegendentry', 'legendeverything',
    'nolabeldraw', 'rawcoords', 'onecolourchip', 'unclamped', 'nolegenddraw', 'planbeforescale', 'doublescale', 'ignorewidth', 'constantwidth', 'clampafterplan', 'offsetafterplan',
    'computecoords', 'rebuildmarkers', 'newsignificance', 'touchlivemarkers',
  ]);
  if (!HOOKS.has(MUT)) {
    console.error(`\nUNKNOWN HOOK "${MUT}" — a stale hook is a false pass, not a skip.`);
    process.exit(2);
  }
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
if (MUT && fail === 0) {
  console.error(`\n⚠️ MUTATION "${MUT}" CHANGED NOTHING — the assertion it targets cannot fail.`);
  process.exit(3);
}
process.exitCode = fail === 0 ? 0 : 1;

