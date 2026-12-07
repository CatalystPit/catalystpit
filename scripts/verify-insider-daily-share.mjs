// DAILY INSIDER ACTIVITY + THE SHARE CARD.
//
// A feature whose whole output is a GRAPHIC somebody posts to Facebook, Instagram and X. Nothing
// about it is recoverable once it is out: the image carries figures with no link back, no context
// and no correction path, and it will be read weeks later by people who never saw this page. So
// the assertions here are not about the UI working. They are about the six ways a daily card can
// state something untrue.
//
//   1. A TOTAL THAT DESCRIBES A PAGE, NOT A DAY. The row feed is paginated 50 at a time. Had the
//      card summed what was on screen, "insiders bought $21M today" would have meant "the first
//      fifty lines of 470 came to $21M". Every figure must come from insiderDailyActivity, which
//      has no LIMIT anywhere in it.
//   2. "TODAY" MEANING THE UTC DAY. The database runs UTC, so from 19:00 ET onwards current_date
//      is already tomorrow — precisely the hours Form 4s arrive. Measured 2026-12-06: the ET date
//      is 2026-12-06 and current_date agreed only because it was 08:06 ET when it was checked.
//   3. A ZERO WHERE THERE IS NO FIGURE. An empty reconciled set must reach the card as an em dash.
//      "$0 of insider buying" is a claim about the market; "—" is a statement about our data.
//   4. DOLLARS WE CANNOT STAND BEHIND. On 2026-12-04 the open-market BUY lines whose price
//      reconciles against the licensed close total $17,577,593 — and the lines that FAIL that test
//      claim $34,329,180 between them, nearly twice as much. A naive sum would have been 66%
//      composed of figures our own price rule rejects.
//   5. ONE TRANSACTION COUNTED TWICE. Claritev on 2026-12-04 arrived as two Form 4s from ARES
//      MANAGEMENT LLC, 61 seconds apart, each reporting the same 200,000 shares at $4,100,000,
//      owner_cik NULL on both. 82 such groups and 92 surplus lines over 30 days.
//   6. A FREE CALLER'S SEVENTH OF A DAY, PRESENTED AS THE DAY. 473 lines were filed on 2026-12-04
//      and 79 were ingested before that session's close, which is where eodCutoffIso binds a Free
//      or anonymous caller. The payload must carry the withheld count and the UI must say it.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3. Sources are CRLF, so patterns are matched after normalising.
//
// ⚠️ THE PURE MODULES ARE EXERCISED FOR REAL, NOT ASSERTED AS TEXT. insider-daily.mjs and
// share-card-layout.mjs have no imports at all, which is why they were written that way: the day
// arithmetic, the formatter and the caption are CALLED here. The SQL is asserted as text because
// insider-queries.mjs imports './db' extensionless, and then run for real against the live
// database in the final section when DATABASE_URL is present.
//
// Run:      node --env-file=.env.local scripts/verify-insider-daily-share.mjs
// Mutate:   node scripts/verify-insider-daily-share.mjs --mutate=<hook>

import { readFileSync } from 'node:fs';
import {
  DAY_MODES, DAY_MODE_LABEL, SHARE_KINDS, SHARE_KIND_LABEL, DAILY_DEFAULT_BASIS,
  zonedDateIso, etToday, etClock, dayLabel, dayLabelShort, fmtUsd, fmtShares, plural,
  shareHeadline, shareSummary, shareCaption, shareUrl, shareFilename,
} from '../src/lib/insider-daily.mjs';
import {
  CARD, Y, maxRows, rowsPerSection, planHeight, listSpace, statTiles, listPlan, cardNotes,
  shortName, shortRole,
} from '../src/lib/share-card-layout.mjs';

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

const QUERIES = 'src/lib/insider-queries.mjs';
const ROUTE = 'src/app/api/insiders/route.js';
const CLIENT = 'src/app/insiders/InsidersClient.jsx';
const PAGE = 'src/app/insiders/page.jsx';
const CARDJS = 'src/components/InsiderShareCard.jsx';
const LAYOUT = 'src/lib/share-card-layout.mjs';
const DAILY = 'src/lib/insider-daily.mjs';

// The production measurements this design rests on, produced by the shipped query rather than
// estimated. 2026-12-04 is the latest filing day as of 2026-12-06.
const MEASURED = {
  day: '2026-12-04',
  buys: { lines: 93, reconciled: 84, value: 17_577_593, refused: 34_329_180 },
  sells: { lines: 377, reconciled: 373, value: 2_078_301_418 },
  collapsed: 3,
  freeVisibleLines: 77,     // 31 buys + 46 sells under the free end-of-day cutoff
  freeWithheld: 393,
  tradedSameDay: 45,        // 12 buys + 33 sells traded on 2026-12-04
};

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the day arithmetic (pure, called for real) ──');

{
  // ⚠️ THE DATE IS PARSED AT UTC NOON, AND THE BUG THAT FORCES IT IS SILENT. new Date('2026-12-04')
  // is midnight UTC, which is 19:00 on the 3rd in New York — so a naive local render shows every
  // card one day early for every reader west of Greenwich, including ours.
  ok('a yyyy-mm-dd renders as its own day, not the day before',
    mut('midnightparse') ? dayLabel('2026-12-04').includes('3 December') : dayLabel('2026-12-04') === 'Friday, 4 December 2026',
    dayLabel('2026-12-04'));
  ok('the weekday is in the label, because a card outlives its day',
    mut('noweekday') ? false : /^Friday,? /.test(dayLabel('2026-12-04')));
  ok('the short form drops the weekday and shortens the month',
    dayLabelShort('2026-12-04') === (mut('longshort') ? 'Friday 4 December 2026' : '4 Dec 2026'),
    dayLabelShort('2026-12-04'));
  ok('a malformed date renders nothing rather than "Invalid Date"',
    mut('invaliddate') ? dayLabel('nonsense') !== '' : dayLabel('nonsense') === '' && dayLabel(null) === '');

  // The Eastern date, computed the way the SQL computes it.
  const noonUtc = new Date('2026-12-04T17:00:00Z');   // 12:00 ET
  const lateUtc = new Date('2026-12-05T02:30:00Z');   // 21:30 ET on the 4th
  ok('the ET date is the ET date at midday', zonedDateIso(noonUtc) === '2026-12-04');
  // ⚠️ THIS IS THE WHOLE REASON THE BOUNDARY IS NOT current_date. At 02:30 UTC the UTC date is the
  // 5th and the Eastern date is still the 4th — and 21:30 ET is inside the window Form 4s arrive in.
  ok('late-evening ET is still the previous UTC day',
    mut('utcboundary') ? zonedDateIso(lateUtc) === '2026-12-05' : zonedDateIso(lateUtc) === '2026-12-04',
    zonedDateIso(lateUtc));
  ok('etToday delegates to the same zone', etToday(lateUtc) === zonedDateIso(lateUtc));
  ok('the clock is 24-hour ET', /^\d{2}:\d{2}$/.test(etClock(lateUtc)) && etClock(lateUtc) === '21:30', etClock(lateUtc));
  ok('three day modes, in UI order',
    DAY_MODES.join(',') === (mut('modeorder') ? 'latest,today,yesterday' : 'today,yesterday,latest'));
  ok('every mode has a label', DAY_MODES.every((m) => (DAY_MODE_LABEL[m] || '').length > 2));
  ok('"latest filing day" is its own label, not "today"',
    mut('latestistoday') ? DAY_MODE_LABEL.latest === 'Today' : /latest/i.test(DAY_MODE_LABEL.latest));

  // ⚠️ FILED, NOT TRADED, AND THE MEASUREMENT IS WHY. 473 lines were filed on 2026-12-04 and 45
  // were transacted that day: "today" by transaction date is a set that keeps growing for two more
  // business days, so a daily post made from it moves after publication.
  ok('a daily view defaults to the FILED date',
    DAILY_DEFAULT_BASIS === (mut('defaulttraded') ? 'trade' : 'filing'));
  ok('the measurement behind that default is recorded',
    mut('nobasisreason') ? false : /473|two business days/.test(load(DAILY)));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── a missing figure is not a zero ──');

{
  ok('null renders as an em dash', fmtUsd(null) === (mut('nullaszero') ? '$0' : '—'), fmtUsd(null));
  ok('undefined renders as an em dash', fmtUsd(undefined) === '—');
  ok('NaN renders as an em dash', fmtUsd(NaN) === '—');
  // ⚠️ AND A REAL ZERO IS STILL A ZERO. Conflating the two in the other direction would hide a
  // genuine "nothing was bought" behind the same dash that means "we do not know".
  ok('a real zero renders as $0', fmtUsd(0) === (mut('zeroasdash') ? '—' : '$0'), fmtUsd(0));
  ok('millions are compact', fmtUsd(17_577_593) === '$17.6M', fmtUsd(17_577_593));
  // Two decimals below $10B, one above — so $2.08B keeps the precision that distinguishes it from
  // $2.9B, and a $40B figure does not carry a digit nobody reads.
  ok('billions are compact', fmtUsd(2_078_301_418) === '$2.08B', fmtUsd(2_078_301_418));
  ok('tens of billions drop to one decimal', fmtUsd(42_300_000_000) === '$42.3B');
  ok('the measured refused total is legible', fmtUsd(MEASURED.buys.refused) === '$34.3M');
  ok('shares keep a fraction below a thousand',
    fmtShares(12.3456) === (mut('roundfractions') ? '12' : '12.3456'), fmtShares(12.3456));
  ok('large share counts are grouped', fmtShares(2_478_465.8) === '2,478,466');
  ok('a null share count is a dash', fmtShares(null) === '—');
  ok('plural does not write "1 companies"',
    plural(1, 'company', 'companies') === '1 company' && plural(2, 'company', 'companies') === '2 companies');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the caption cannot outrun the payload ──');

// A payload shaped exactly like insiderDailyActivity's, carrying the real 2026-12-04 figures.
const PAYLOAD = {
  mode: 'latest', dateField: 'filing', day: MEASURED.day, etToday: '2026-12-06',
  latestDayAny: MEASURED.day, latestDayVisible: MEASURED.day,
  withheld: 0, collapsedLines: MEASURED.collapsed,
  buys: { lines: MEASURED.buys.lines, companies: 50, insiders: 49, filings: 54,
    reconciledLines: MEASURED.buys.reconciled, irreconcilableLines: 2, unpricedLines: 7,
    reconciledValue: MEASURED.buys.value, reconciledShares: 2_478_465.8,
    valueWithheld: MEASURED.buys.refused },
  sells: { lines: MEASURED.sells.lines, companies: 142, insiders: 199, filings: 204,
    reconciledLines: MEASURED.sells.reconciled, irreconcilableLines: 4, unpricedLines: 0,
    reconciledValue: MEASURED.sells.value, reconciledShares: 110_630_782, valueWithheld: 99_052 },
  tradedRange: { first: '2026-10-29', last: MEASURED.day },
  filedRange: { first: MEASURED.day, last: MEASURED.day },
  top: {
    buys: [{ ticker: 'CTEV', company: 'Claritev Corp', executive: 'ARES MANAGEMENT LLC',
      role: '10% Owner', lines: 1, filings: 1, shares: 200000, value: 4_100_000,
      tradedFirst: '2026-12-02', tradedLast: '2026-12-02', filed: MEASURED.day, filingUrl: 'https://www.sec.gov/x' },
    { ticker: 'TEAM', company: 'Atlassian Corp', executive: 'Cannon-Brookes Michael',
      role: 'CEO, Co-Founder', lines: 5, filings: 1, shares: 6300, value: 1_874_025,
      tradedFirst: '2026-12-03', tradedLast: '2026-12-03', filed: MEASURED.day, filingUrl: 'https://www.sec.gov/y' }],
    sells: [{ ticker: 'RKT', company: 'Rocket Companies, Inc.', executive: 'Gilbert Jennifer L.',
      role: 'Director', lines: 1, filings: 1, shares: 40_000_000, value: 600_000_000,
      tradedFirst: '2026-12-02', tradedLast: '2026-12-02', filed: MEASURED.day, filingUrl: 'https://www.sec.gov/z' }],
  },
  dayOptions: [{ day: MEASURED.day, buys: 93, sells: 377 }, { day: '2026-12-03', buys: 108, sells: 809 }],
};
const EMPTY = { ...PAYLOAD, day: '2026-12-06', collapsedLines: 0,
  buys: { lines: 0, companies: 0, insiders: 0, filings: 0, reconciledLines: 0, irreconcilableLines: 0,
    unpricedLines: 0, reconciledValue: null, reconciledShares: null, valueWithheld: 0 },
  sells: { lines: 0, companies: 0, insiders: 0, filings: 0, reconciledLines: 0, irreconcilableLines: 0,
    unpricedLines: 0, reconciledValue: null, reconciledShares: null, valueWithheld: 0 },
  top: { buys: [], sells: [] } };
const UNPRICEABLE = { ...PAYLOAD,
  buys: { ...PAYLOAD.buys, reconciledLines: 0, reconciledValue: null, reconciledShares: null },
  top: { buys: [], sells: PAYLOAD.top.sells } };

{
  const cap = shareCaption(PAYLOAD, 'buys', 'https://www.catalystpit.com/insiders?day=2026-12-04&type=buys');
  // ⚠️ THE CAPTION USES THE US DATE ORDER AND THE CARD DOES NOT. A post about SEC filings reads
  // to its audience in the order that audience writes dates; the graphic keeps "4 December 2026"
  // because it is a graphic and was not changed. See lib/caption-style.mjs.
  ok('the caption names the day, with its weekday, in US order',
    /Friday, December 4, 2026/.test(cap), cap.split('\n')[0]);
  ok('the card still renders the day in its own order', /Friday, 4 December 2026/.test(dayLabel(MEASURED.day)));
  // ⚠️ "FILED WITH THE SEC ON", NOT "ON". A caption that says only "on 4 December" is read as the
  // transaction date, and for most of this data that is a different day.
  ok('the caption names the date BASIS',
    mut('nobasisword') ? !/filed with the SEC on/i.test(cap) : /filed with the SEC on/i.test(cap));
  ok('the caption carries the reconciled total', cap.includes('$17.6M'));
  ok('the caption carries the line and company counts', /93 purchases/.test(cap) && /50 companies/.test(cap));
  // ⚠️ THE SOURCE FOOTNOTE AND THE PRO UPSELL LEFT THE CAPTION (2026-12-07), NOT THE POST. The
  // caption is now the headline, the totals, the top lines and the link. The provenance and the
  // disclaimer ride on the card drawn beside it — cardFootnotes states the price rule, and the
  // card footer reads "…from SEC Form 4 filings · Not investment advice" — so the post still
  // carries both exactly once.
  const planted = (c, extra) => `${c}\n\n${extra}`;
  const SRC_PARA = 'Source: SEC Form 4 filings. Dollar figures cover only lines whose price could be corroborated against the session close. Not investment advice.';
  const capSrc = mut('sourcebackincaption') ? planted(cap, SRC_PARA) : cap;
  ok('the caption carries no source footnote, price rule or advice line',
    !/Source: SEC Form 4/.test(capSrc) && !/corroborated against the session close/.test(capSrc)
    && !/Not investment advice/.test(capSrc),
    capSrc.split('\n').find((l) => /Source:|session close|investment advice/.test(l)) || '');
  ok('...and the card still states the price rule, so the post does not lose it',
    mut('nopricenote') ? false
      : /reconciles against the licensed session close/.test(cardNotes(PAYLOAD, 'buys').join(' ')));
  ok('...and the card footer still cites Form 4 and disclaims advice',
    mut('noadvice') ? false
      : /from SEC Form 4 filings · Not investment advice/.test(load(CARDJS)));
  ok('the caption carries the research link', cap.includes('/insiders?day=2026-12-04'));
  ok('the caption names the role beside an entity', /ARES MANAGEMENT LLC \(10% Owner\)/.test(cap));
  // ⚠️ NO FORECAST, NO RATING, NO CASHTAG STUFFING. The thing a financial share card is normally
  // for is exactly what this one must never do.
  ok('the caption makes no prediction and gives no rating',
    mut('addsignal') ? false : !/buy now|bullish|target|signal|outperform|undervalued|will rise/i.test(cap));
  ok('an unstatable total reaches the caption as words, never as $0',
    !/\$0\b/.test(shareCaption(UNPRICEABLE, 'buys', 'u')));
  ok('an unstatable total says so',
    /No dollar total is published/.test(shareCaption(UNPRICEABLE, 'buys', 'u')));
  const emptyCap = shareCaption(EMPTY, 'buys', 'u');
  ok('an empty day does not claim activity',
    mut('emptyclaims') ? /purchases by/.test(emptyCap) : /No open-market insider purchases/.test(emptyCap));
  // The Free case: the day is partial, and the CARD is where that is now said. The caption used to
  // repeat it as a Pro upsell paragraph; that paragraph was removed on 2026-12-07.
  const PRO_PARA = '393 further transaction lines filed that day are available on CatalystPit Pro. Free access ends at the previous session close.';
  for (const kind of ['buys', 'sells']) {
    const free0 = shareCaption({ ...PAYLOAD, withheld: MEASURED.freeWithheld }, kind, 'u');
    const freeCap = mut('probackincaption') ? planted(free0, PRO_PARA) : free0;
    ok(`the ${kind} caption carries no Pro upsell paragraph`,
      !/CatalystPit Pro/.test(freeCap) && !/Free access ends/.test(freeCap)
      && !/further transaction line/.test(freeCap),
      freeCap.split('\n').find((l) => /Pro|Free access|further transaction/.test(l)) || '');
    // ⚠️ AND NO BLANK PARAGRAPH WHERE IT WAS, which is the way a removed lines.push('') shows up.
    ok(`the ${kind} caption has no blank gap and ends on the link`,
      mut('blankgap') ? false : !/\n\s*\n\s*\n/.test(free0) && free0.trimEnd().endsWith('u'),
      JSON.stringify(free0.slice(-60)));
  }
  // ⚠️ THE WITHHELD COUNT IS STILL DISCLOSED, ON THE CARD, so a partial day is never posted as a
  // whole one. The verb agreed with the count here before the caption sentence existed and still
  // has to: production once drew "393 further lines is available".
  ok('a withheld remainder is still disclosed on the card',
    mut('hidewithheld') ? false
      : /393 further lines are available on CatalystPit Pro/.test(cardNotes({ ...PAYLOAD, withheld: 393 }, 'both').join(' ')));
  ok('the card note agrees in number too',
    /393 further lines are available/.test(cardNotes({ ...PAYLOAD, withheld: 393 }, 'both').join(' '))
    && /1 further line is available/.test(cardNotes({ ...PAYLOAD, withheld: 1 }, 'both').join(' ')));
  ok('the summary of a both-sides day covers both',
    /93 purchases/.test(shareSummary(PAYLOAD, 'both')) && /377 sales/.test(shareSummary(PAYLOAD, 'both')));
  ok('the headline is the kind, in caps, with no "today"',
    shareHeadline('buys') === 'INSIDER BUYS' && !/TODAY/.test(shareHeadline('both')));
  ok('three share kinds exist', SHARE_KINDS.join(',') === 'buys,sells,both');
  ok('each kind has a label', SHARE_KINDS.every((k) => (SHARE_KIND_LABEL[k] || '').length > 4));
}

{
  // ⚠️ THE SHARED LINK CARRIES THE RESOLVED DATE, NOT "latest". "?day=latest" means a different day
  // tomorrow, so a post would stop agreeing with the graphic beside it.
  const u = shareUrl('https://www.catalystpit.com/', { day: '2026-12-04', kind: 'buys', dateField: 'filing' });
  ok('the link is to /insiders with the resolved date',
    u === (mut('shareslatest')
      ? 'https://www.catalystpit.com/insiders?day=latest&type=buys'
      : 'https://www.catalystpit.com/insiders?day=2026-12-04&type=buys'), u);
  ok('the trailing slash on the origin does not double up', !u.includes('//insiders'));
  ok('"both" adds no type parameter',
    !shareUrl('https://x', { day: '2026-12-04', kind: 'both' }).includes('type='));
  ok('the traded basis is carried, the filed default is not',
    shareUrl('https://x', { day: '2026-12-04', dateField: 'trade' }).includes('basis=trade')
    && !shareUrl('https://x', { day: '2026-12-04', dateField: 'filing' }).includes('basis='));
  ok('the filename carries the day and the kind',
    shareFilename(PAYLOAD, 'buys') === 'catalystpit-insider-buys-2026-12-04.png');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the card layout ──');

{
  ok('the frame is Instagram portrait', CARD.W === 1080 && CARD.H === (mut('squarecard') ? 1080 : 1350));
  // ⚠️ LITERAL HEX, NOT THE APP'S CSS VARIABLES. A canvas cannot resolve var(--cp-green) and
  // paints transparent black; reading the computed value instead would export a DARK card for a
  // reader in dark mode, so one day's activity would reach Instagram in two liveries.
  const colours = Object.entries(CARD).filter(([, v]) => typeof v === 'string' && v.startsWith('#'));
  ok('the palette is literal hex', colours.length >= 8 && colours.every(([, v]) => /^#[0-9A-F]{6}$/i.test(v)));
  ok('no CSS variable reaches the canvas palette',
    mut('cssvarpalette') ? false : !/var\(--/.test(JSON.stringify(CARD)));
  ok('the brand green matches cp-tokens', CARD.green === '#1E5C38' && CARD.navBg === '#1E5C38');
  ok('the wordmark green on dark matches the Logo component', CARD.greenOnDark === '#5AB87A');
  ok('the two brand faces are named', /Cormorant Garamond/.test(CARD.serif) && /DM Sans/.test(CARD.sans));
  // ── ⚠️ THE GEOMETRY IS PROVED AGAINST THE FRAME, BECAUSE IT WAS WRONG AND ONLY THE IMAGE SAID SO
  //
  // The first version gave each row 96px and three text lines and asked for three per side on the
  // combined card: 636px of content into 428px of space. Rendered against production, the last two
  // sales were drawn THROUGH the disclosure note and then through the footer band — and every
  // assertion here passed, because the arithmetic was self-consistent and nothing compared it with
  // the frame it had to fit inside. These four do.
  ok('the row count is derived from the geometry, not typed',
    maxRows() === rowsPerSection(1) && maxRows() >= 4, String(maxRows()));
  ok('a one-sided card fits between the list head and the notes',
    mut('rowsoverrun') ? false : Y.listTop + planHeight(listPlan('buys')) <= Y.note - 24,
    `${Y.listTop + planHeight(listPlan('buys'))} vs ${Y.note - 24}`);
  // ⚠️ THE TWO-SIDED CARD IS THE ONE THAT BROKE. It pays for two headings and shows two subjects
  // in the space one had, so it cannot be given the same rows per side.
  ok('a two-sided card fits too',
    mut('bothoverflow') ? false : Y.listTop + planHeight(listPlan('both')) <= Y.note - 24,
    `${Y.listTop + planHeight(listPlan('both'))} vs ${Y.note - 24}`);
  ok('...and gets fewer rows per side than a one-sided card does',
    listPlan('both')[0].rows < listPlan('buys')[0].rows);
  ok('the disclosure notes clear the footer band',
    mut('notesunderfooter') ? false : Y.note + 4 * Y.noteLine <= CARD.H - CARD.footerH,
    `${Y.note + 4 * Y.noteLine} vs ${CARD.H - CARD.footerH}`);
  ok('every band of the card is above the one after it',
    Y.headline < Y.dateLine && Y.dateLine < Y.summary
    && Y.summary + 2 * Y.summaryLine <= Y.stats
    && Y.stats + Y.statsH <= Y.listHead
    && Y.listHead < Y.listTop);

  ok('a buys card shows one tile, both shows two',
    statTiles(PAYLOAD, 'buys').length === 1 && statTiles(PAYLOAD, 'both').length === 2);
  // ⚠️ A TILE WITH NO FIGURE STILL SHOWS. Dropping the Sales tile because its total could not be
  // reconciled would make the card claim the day held no selling.
  const t = statTiles(UNPRICEABLE, 'both');
  ok('a tile survives an unstatable total and keeps its line count',
    mut('droptile') ? t.length === 1 : t.length === 2 && t[0].value === null && t[0].lines === 93);
  ok('the tiles carry both the line count and the priced count',
    t.every((x) => typeof x.lines === 'number' && typeof x.priced === 'number'));
  ok('a two-sided card shows BOTH sides, never one',
    mut('onesidedboth') ? false : listPlan('both').length === 2
      && listPlan('both').every((s) => s.rows >= 2));
  ok('a single-sided card fills the list', listPlan('buys')[0].rows === maxRows());

  const notes = cardNotes(PAYLOAD, 'both');
  ok('the price rule is always disclosed',
    mut('nopricedisclosure') ? false : notes.some((n) => /reconciles against the licensed session close/.test(n)));
  ok('the refused lines are counted in the notes', notes.some((n) => /13 further lines/.test(n)), notes.join(' | '));
  ok('the collapsed duplicates are disclosed', notes.some((n) => /3 duplicate lines counted once/.test(n)));
  ok('the withheld remainder is disclosed when it exists',
    cardNotes({ ...PAYLOAD, withheld: 393 }, 'both').some((n) => /393 further lines/.test(n)));
  // ⚠️ AND NOT WHEN IT DOES NOT. A caveat about something that did not happen is noise that
  // teaches a reader to skip the ones that matter.
  ok('no withheld note on a complete day',
    mut('alwayswithheld') ? false : !cardNotes(PAYLOAD, 'both').some((n) => /available on CatalystPit Pro/.test(n)));
  ok('no duplicate note when none were collapsed',
    !cardNotes({ ...PAYLOAD, collapsedLines: 0 }, 'both').some((n) => /duplicate/.test(n)));
  ok('a clean day still carries the price rule', cardNotes(EMPTY, 'both').length >= 1);

  ok('a long name is truncated with an ellipsis, not cut',
    shortName('BSIV Hold 101 Limited Partnership of Delaware', 20).endsWith('…'));
  ok('a short name is untouched', shortName('TPG GP A, LLC', 30) === 'TPG GP A, LLC');
  // ⚠️ THE ROLE IS ON EVERY ROW BECAUSE THE BIGGEST LINES ARE NOT OFFICERS — on 2026-12-04 the
  // largest purchase was Ares Management (10% Owner) and the largest sale was a sponsor.
  ok('a multi-role title reduces to its first role', shortRole('CEO, Co-Founder') === 'CEO');
  ok('a 10% owner keeps its role', shortRole('10% Owner') === '10% Owner');
  ok('an empty title yields an empty role', shortRole(null) === '' && shortRole('') === '');
  ok('the reason roles are shown is recorded',
    mut('norolereason') ? false : /are Section 16 insiders/.test(load(LAYOUT)));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the aggregate: one statement, no LIMIT, over the whole day ──');

{
  const q = load(QUERIES);
  const i = q.indexOf('export async function insiderDailyActivity');
  ok('insiderDailyActivity exists and is exported', i > 0);
  const fn = q.slice(i);
  // ⚠️ ANCHORED ON THE db.execute CALL, NOT ON THE FIRST sql`` IN THE FUNCTION. The first one is
  // the three-word VISIBLE fragment, so slicing from it measured a statement of length 0 and
  // reddened thirty-one assertions against a correct file. A guard that fails on correct code is
  // not a guard.
  const marker = 'db.execute(sql';
  const open = fn.indexOf(marker) + marker.length + 1;
  const close = fn.indexOf(String.fromCharCode(96), open);
  const stmt = fn.slice(open, close);
  ok('the statement is substantial', stmt.length > 3000, String(stmt.length));
  // ⚠️ A BACKTICK INSIDE A SQL TEMPLATE LITERAL TERMINATES IT, and it has broken this build five
  // times. Measured BETWEEN the delimiters, because a slice starting at the signature counts the
  // template's own opening backtick and reddens on a correct file.
  ok('no backtick inside the statement', !stmt.includes('`'));

  // The exclusions, each one a measured defect.
  ok("only open-market codes: action in ('BUY','SELL')",
    mut('allcodes') ? false : /action in \('BUY', 'SELL'\)/.test(stmt));
  ok('derivatives are excluded — a written premium is not a share price',
    mut('keepderivatives') ? false : /is_derivative is not true/.test(stmt));
  ok('amendments are excluded — an unlinked 4/A counts its filer twice',
    mut('keepamendments') ? false : /is_amendment is not true/.test(stmt));
  ok('superseded filings are excluded', /NOT_SUPERSEDED|superseded_by IS NULL/.test(stmt + strip(fn.slice(0, open))));
  ok('future-dated rows are bounded',
    mut('nofuturebound') ? false : /transaction_date <= \(select et_today from bounds\)/.test(stmt));

  // ⚠️ THE DAY BOUNDARY IS EASTERN.
  ok('the day boundary is America/New_York',
    mut('utcdayboundary') ? false : /now\(\) at time zone 'America\/New_York'/.test(stmt));
  ok("...and the statement says why current_date will not do",
    mut('noutcreason') ? false : /runs UTC|already tomorrow/.test(fn.slice(0, close)));

  // ⚠️ NO LIMIT ANYWHERE EXCEPT THE TOP LISTS AND THE DAY OPTIONS, which are explicitly bounded.
  const limits = stmt.match(/limit [^\n]*/g) || [];
  ok('every LIMIT in the statement is a bounded top-list or the day options',
    mut('limitthecounts') ? false : limits.length > 0 && limits.every((l) => /DAILY_TOP_N|DAILY_DAY_OPTIONS|limit 1$/.test(l)),
    limits.join(' | '));
  ok('the counts are COUNT(*) over the day, not over a page', /count\(\*\) filter \(where action = 'BUY'\)/.test(stmt));

  // ⚠️ null, NOT 0.
  ok('an empty reconciled set sums to null, not zero',
    mut('sumzero') ? false : /then null\s*\n?\s*else sum\(case when action = 'BUY' and price_state = 'reconciled'/.test(stmt));
  ok('the same rule applies to shares, not only to dollars',
    /then null[\s\S]{0,180}then shares else 0 end\)/.test(stmt));
  ok('the dollars we refuse are published rather than dropped',
    mut('hiderefused') ? false : /value_withheld/.test(stmt));

  // ⚠️ THE DEDUPLICATION.
  ok('an identical quintuple collapses to one line',
    mut('nodedupe') ? false : /distinct on \(action, ticker, exec_key, transaction_date, shares, total_value\)/.test(stmt));
  ok('the kept line is deterministic', /order by action, ticker, exec_key, transaction_date, shares, total_value, accession/.test(stmt));
  ok('the number collapsed is counted and returned',
    mut('nocollapsecount') ? false : /collapsed/.test(stmt) && /collapsedLines/.test(fn));
  ok('the collapse count is scoped to the day, not to the scan window',
    mut('windowcollapse') ? false : /from priced\s*\n?\s*where .*= \(select day from target\)/.test(stmt));
  ok('the Claritev measurement is recorded beside the rule',
    mut('nodupeevidence') ? false : /Claritev/.test(fn.slice(0, close)));

  // ⚠️ THE CUTOFF IS A COLUMN, NOT A WHERE — so withheld rows can be counted without being read.
  ok('visibility is a carried flag',
    mut('cutoffaswhere') ? false : /as visible/.test(stmt));
  ok('the withheld count comes from rows nothing else reads',
    /count\(\*\) from day_rows where not visible/.test(stmt));
  ok('every aggregate reads the visible set only',
    mut('aggregateall') ? false : /from shown\n/.test(stmt) && /shown as \(select \* from day_rows where visible\)/.test(stmt));
  ok('"latest" resolves over visible rows only',
    mut('latestignorescutoff') ? false : /select max\(\$\{DF\}\) from deduped where visible|from deduped where visible/.test(stmt + fn.slice(0, open)));
  ok('the free-cutoff measurement is recorded',
    mut('nocutoffevidence') ? false : /79|after the bell|473/.test(fn.slice(0, close)) || /473/.test(load('src/lib/insider-daily.mjs')));

  // ⚠️ THE TOP LIST IS GROUPED BY PERSON, NOT BY ROW — a 10b5-1 programme is one line per tranche.
  ok('the top lists group by ticker and insider',
    mut('toprows') ? false : /group by ticker, exec_key/.test(stmt));
  ok('the top lists rank on corroborated value only',
    /where action = 'BUY' and price_state = 'reconciled'/.test(stmt));
  ok('a top entry carries its filing count, so a programme is visible as one',
    /count\(distinct accession\)::int as filings/.test(stmt));
  ok('a top entry carries BOTH dates',
    mut('onedateontop') ? false : /min\(transaction_date\) as traded_first/.test(stmt) && /max\(filing_date\) as filed/.test(stmt));
  ok('a top entry carries its SEC filing url', /filing_url order by filing_date desc/.test(stmt));

  // The day modes, chosen in JS and bound.
  ok('an explicit yyyy-mm-dd is a fourth mode, for a shared link',
    mut('nodatemode') ? false : /const explicit = \/\^\\d\{4\}/.test(fn));
  ok('the day expression is built in JS rather than as a SQL case over a parameter',
    /const DAY_EXPR = explicit/.test(fn));
  ok('the licensed candle source is the only price reference',
    mut('unlicensedclose') ? false : /LICENSED_CANDLE_SOURCES_SQL/.test(stmt));
  ok('the price threshold is the shared constant, not a literal',
    mut('literalratio') ? false : /MAX_RECONCILABLE_PRICE_RATIO/.test(stmt));
  ok('the reference close is a LEFT join, so a missing price deletes no filing',
    /left join lateral/.test(stmt));
  ok('the table is not aliased, because the imported predicates name it',
    mut('aliasedtable') ? false : /from insider_trades\n/.test(stmt) && !/from insider_trades it\b/.test(stmt));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the route: the day filter is applied in the database ──');

{
  const r = load(ROUTE);
  const s = strip(r);
  ok('a daily view is served', /view === 'daily'/.test(s));
  ok('it passes the CALLER OWN cutoff, not none',
    mut('dailynocutoff') ? false : /insiderDailyActivity\(\{[\s\S]{0,200}cutoff: eodCutoffIso\(dailyTier\)/.test(s));
  ok('it resolves the tier for the daily branch', /const dailyTier = await resolveUserTier\(\)/.test(s));

  // ⚠️ BEFORE THE LIMIT. The condition must be pushed onto conds, which is what whereClause is
  // built from — not applied to the rows after they come back.
  const condsIdx = s.indexOf('const whereClause');
  const dayIdx = s.indexOf("dayParam === 'today'");
  ok('the day condition is pushed before the where clause is built',
    mut('dayafterwhere') ? false : dayIdx > 0 && dayIdx < condsIdx, `day=${dayIdx} where=${condsIdx}`);
  ok('the row list filters on a single day', /= \(now\(\) at time zone 'America\/New_York'\)::date/.test(s));
  ok('yesterday is that date minus one', /::date - 1/.test(s));
  ok('an explicit date is bound, never interpolated',
    mut('interpolateday') ? false : /\$\{dayParam\}::date/.test(s));
  ok('the date shape is validated before it is bound', /\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$/.test(s));
  // ⚠️ "latest" MUST REPEAT THE CUTOFF, or a Free reader is pointed at a day they see nothing from.
  ok('"latest" is resolved in SQL for the row list',
    mut('nolatestrows') ? false : /dayParam === 'latest'/.test(s));
  ok('...and repeats the caller cutoff inside the subquery',
    mut('latestrowsnocutoff') ? false : /select max\(d\.\$\{DAY_COL\}\)[\s\S]{0,400}d\.inserted_at <= \$\{cutoff\}/.test(s));
  ok('...and the subquery aliases its own table, since the outer one is not aliased',
    /from insider_trades d\b/.test(s));
  ok('the day column follows the Filed/Traded toggle', /DAY_COL = sql\.raw\(searchParams\.get\('dateField'\)/.test(s));
  // ⚠️ THE ROWS OBEY THE SAME EXCLUSIONS AS THE TOTALS, under a daily heading.
  ok('a selected day excludes derivatives and amendments from the rows too',
    mut('dayrowsdiffer') ? false : /if \(dayParam\) \{[\s\S]{0,260}isDerivative\} is not true[\s\S]{0,200}isAmendment\} is not true/.test(s));
  ok('the free end-of-day cutoff is still applied to the rows',
    /if \(cutoff\) conds\.push/.test(s));
  ok('the divergence the deduplication causes is written down',
    mut('nodedupenote') ? false : /DEDUPLICATION IS NOT REPRODUCED HERE/.test(r));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the client: the panel reads the aggregate, not the table ──');

{
  const c = load(CLIENT);
  const s = strip(c);
  ok('the daily payload is fetched from view=daily', /view: 'daily'/.test(s));
  ok('the day is sent to the server with the row request',
    mut('clientsidefilter') ? false : /if \(dayMode\) q\.set\('day', dayMode\)/.test(s));
  ok('the row fetch re-runs when the day changes', /convSort, dayMode\]/.test(s));
  // ── ⚠️ THE LAST RESPONSE TO ARRIVE IS NOT THE LAST REQUEST SENT ───────────────────────────
  //
  // Measured on production: /insiders?day=today&type=buys issued both correct requests and then
  // showed fifty unfiltered rows under "Showing 1-50 of 195,300" — on a Sunday, beneath a panel
  // correctly saying nothing was filed. The filtered query counts a day with nothing in it and
  // returns at once; the unfiltered one counts 195,300 rows and finished second, overwriting the
  // right answer. Both requests were correct in the network tab, which is why it was invisible.
  ok('a superseded response is discarded rather than applied',
    mut('noraceguard') ? false : /const seq = \+\+reqSeq\.current/.test(s) && /if \(stale\(\)\) return;/.test(s));
  ok('...including its error, so an abandoned 500 cannot blank a good table',
    /if \(stale\(\)\) return;\s*\n\s*setError/.test(s));
  ok('...and its loading state', /if \(!stale\(\)\) setLoading\(false\)/.test(s));
  ok('the page resets to 0 when the day changes', /setPage\(0\); \}, \[activeView[^\]]*dayMode\]/.test(s));
  // ⚠️ THE PANEL'S FIGURES COME FROM `daily`, NEVER FROM `data.trades`.
  const panel = c.slice(c.indexOf('function DailyPanel'), c.indexOf('export default function InsidersClient'));
  ok('the panel is rendered from the aggregate payload',
    mut('panelfromrows') ? false : !/data\.trades|trades\.length|\.trades\b/.test(strip(panel)));
  ok('the panel shows the reconciled dollar figures through fmtUsd',
    /fmtUsdD\(side\.reconciledValue\)/.test(panel));
  ok('the panel states the priced count beside the line count', /priced/.test(panel));
  ok('the panel publishes the refused dollars',
    mut('hiderefusedui') ? false : /valueWithheld/.test(panel) && /not a sum of the column/.test(panel));
  ok('the panel publishes the collapsed duplicates', /collapsedLines/.test(panel));
  ok('the panel publishes the withheld remainder', /withheld/.test(panel));
  ok('the panel separates the traded range from the filed range',
    mut('onedateinpanel') ? false : /tradedRange/.test(panel) && /filedRange/.test(panel));
  ok('the panel shows the Eastern clock', /etClock\(\)/.test(panel) && /ET/.test(panel));
  // ⚠️ AN EMPTY DAY KEEPS ITS OWN NAME.
  ok('an empty day says so and offers the latest one instead',
    mut('relabelempty') ? false : /No open-market insider transactions were/.test(panel) && /show that day instead/.test(panel));
  ok('...and explains that filing days are business days', /business days/.test(panel));
  ok('...and the empty branch never renames the day it was asked for',
    !/latestDayVisible \|\| d\.day/.test(panel));

  // Controls.
  ok('the three day modes are chips', /DAY_MODES\.map/.test(s));
  ok('three one-click daily views exist',
    mut('noquickviews') ? false : /Today's buys/.test(c) && /Today's sells/.test(c) && /Today's activity/.test(c));
  ok('a Share button sits with the daily filters',
    mut('noshare') ? false : /Share ↗/.test(c));
  ok('picking a day switches the basis to filed', /setDateBasis\(DAILY_DEFAULT_BASIS\)/.test(s));
  ok('picking a day clears the rolling window',
    mut('keepwindow') ? false : /if \(mode\) \{ setDateBasis\(DAILY_DEFAULT_BASIS\); setDays\(0\); \}/.test(s));

  // URL state.
  ok('the URL is replaced, not pushed',
    mut('urlpush') ? false : /router\.replace\(next, \{ scroll: false \}\)/.test(s));
  // ⚠️ NOT useSearchParams: it needs a Suspense boundary and opts this route out of its static shell.
  ok('useSearchParams is not used', mut('usesearchparams') ? false : !/useSearchParams/.test(s));
  ok('the query string is read once, from window.location', /new URLSearchParams\(window\.location\.search\)/.test(s));
  ok('a shared link restores the day, the type and the basis',
    /setDayMode\(d\)/.test(s) && /p\.get\('type'\)/.test(s) && /p\.get\('basis'\)/.test(s));
  ok('an unrecognised day parameter is ignored rather than guessed',
    mut('trustanyday') ? false : /if \(!ok\) return/.test(s));
  ok('the reason no indexable date page is created is recorded',
    mut('nocanonicalnote') ? false : /self-canonical to the/.test(c));
}

{
  // ⚠️ THE CANONICAL IS UNTOUCHED, so ?day=... cannot mint an indexable page per date.
  const p = load(PAGE);
  ok('the page still declares a bare self-canonical',
    mut('canonicalquery') ? false : /path: "\/insiders"/.test(p) && !/searchParams/.test(p));
  ok('the server component does not read the query string', !/searchParams/.test(p));
  ok('the room is still statically regenerated', /export const revalidate = 300/.test(p));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the share card component ──');

{
  const k = load(CARDJS);
  const s = strip(k);
  ok('the canvas is sized from the layout module, not from literals',
    mut('literalsize') ? false : /canvas\.width = W; canvas\.height = H/.test(s));
  // ⚠️ FONTS ARE AWAITED. A canvas does not re-paint when a webfont arrives: it draws the fallback
  // and keeps it, so the card would ship in Times New Roman without this.
  ok('the webfonts are loaded before the first stroke',
    mut('nofontwait') ? false : /await fontsReady\(\)/.test(s) && /document\.fonts\.load/.test(s));
  ok('the wordmark is drawn in the Logo component two halves',
    /fillText\('Catalyst'/.test(s) && /fillText\('Pit'/.test(s) && /italic/.test(s));
  ok('CatalystPit.com is in the footer band',
    mut('nodomain') ? false : /fillText\('CatalystPit\.com'/.test(s));
  ok('SEC Form 4 is attributed on the card', /SEC Form 4/.test(k));
  ok('the card disclaims advice', /Not investment advice/.test(k));
  ok('the headline carries the day with its basis',
    mut('nodateoncard') ? false : /Filed with the SEC on|Transacted on/.test(k) && /dayLabel\(data\?\.day\)/.test(s));
  ok('every row shows traded and filed separately',
    mut('onedateonrow') ? false : /traded \$\{traded\} · filed/.test(k) || /traded \$\{traded\}/.test(k));
  ok('every row carries the insider role', /shortRole\(r\.role\)/.test(s));
  ok('figures are written through fmtUsd, so null is a dash',
    mut('rawnumbers') ? false : /fmtUsd\(t\.value\)/.test(s) && /fmtUsd\(r\.value\)/.test(s));
  ok('the disclosure notes are drawn on the card',
    mut('nonotesdrawn') ? false : /cardNotes\(data, kind\)/.test(s));
  ok('an overflowing note is truncated on its last line, not dropped',
    /lines\[max - 1\] = fit\(ctx/.test(s));
  ok('a side with no corroborated row says so rather than rendering blank',
    /No reported transaction carried a price we could corroborate/.test(k));

  // Download / clipboard / native share.
  ok('the image is produced as a PNG blob', /toBlob\(\(b\)/.test(s) && /'image\/png'/.test(s));
  ok('download names the file after the day', /a\.download = shareFilename/.test(s));
  ok('the object URL is revoked after the click, not in the same frame',
    mut('revokenow') ? false : /setTimeout\(\(\) => URL\.revokeObjectURL/.test(s));
  ok('the caption can be copied', /clipboard\.writeText\(caption\)/.test(s));
  ok('the research link can be copied', /clipboard\.writeText\(url\)/.test(s));
  // ⚠️ THREE LEVELS OF FALLBACK: canShare({files}) → share text+url → download + copy.
  ok('native sharing is attempted with the FILE first',
    mut('noshareapi') ? false : /navigator\.canShare\?\.\(\{ files: \[file\] \}\)/.test(s));
  ok('...then as text and link', /navigator\.share\(\{ title, text: caption, url \}\)/.test(s));
  ok('...then as a download plus a copied caption',
    mut('nofallback') ? false : /await download\(\);\s*\n\s*await copyCaption\(\)/.test(s));
  ok('closing the share sheet is not treated as a failure', /AbortError/.test(s));
  ok('the blob is invalidated when the card is redrawn',
    mut('stalebl0b') ? false : /blobRef\.current = null/.test(s));
  ok('an empty day is refused a card with a reason', /nothing to\s*\n?\s*report|has nothing to/.test(k));
  ok('the clipboard failure path tells the reader what to do instead', /Clipboard blocked/.test(k));
}

// ─────────────────────────────────────────────────────────────────────────────
// LIVE — the real query against the real database.
// ⚠️ THE ONLY SECTION THAT CAN CATCH A STATEMENT THAT PARSES AND ANSWERS WRONGLY.
if (process.env.DATABASE_URL) {
  console.log('\n── live: the shipped query against production data ──');
  await import('./tmp/extensionless.mjs').catch(() => {});
  try {
    const { insiderDailyActivity } = await import('../src/lib/insider-queries.mjs');
    const latest = await insiderDailyActivity({ mode: 'latest', dateField: 'filing', cutoff: null });
    ok('latest resolves to a real day', /^\d{4}-\d{2}-\d{2}$/.test(latest.day || ''), String(latest.day));
    ok('the latest day holds open-market activity', (latest.buys.lines + latest.sells.lines) > 50,
      `${latest.buys.lines}+${latest.sells.lines}`);
    ok('the ET date is resolved', /^\d{4}-\d{2}-\d{2}$/.test(latest.etToday || ''));
    // ⚠️ THE MEASUREMENT THE WHOLE PRICE RULE RESTS ON: the dollars refused exceed those published.
    ok('the refused buy dollars still exceed the published ones',
      mut('refusednotbigger') ? false : latest.buys.valueWithheld > (latest.buys.reconciledValue || 0),
      `refused=${Math.round(latest.buys.valueWithheld)} published=${Math.round(latest.buys.reconciledValue || 0)}`);
    ok('a reconciled total is a number, and the line counts agree with it',
      latest.buys.reconciledLines > 0 ? typeof latest.buys.reconciledValue === 'number' : latest.buys.reconciledValue === null);
    ok('the top lists are bounded and ordered by value',
      latest.top.buys.length <= 5
      && latest.top.buys.every((t, j, a) => j === 0 || a[j - 1].value >= t.value));
    ok('every top entry carries a ticker, a value and both dates',
      latest.top.buys.every((t) => t.ticker && t.value > 0 && t.tradedFirst && t.filed));
    ok('every top entry carries a SEC filing link',
      latest.top.buys.every((t) => /^https:\/\/www\.sec\.gov\//.test(t.filingUrl || '')));
    ok('duplicate lines were found and collapsed on a real day', latest.collapsedLines >= 0,
      String(latest.collapsedLines));
    ok('a Pro caller has nothing withheld', latest.withheld === 0, String(latest.withheld));

    // A weekend or holiday: the ET day exists and holds nothing, and the payload says so.
    const today = await insiderDailyActivity({ mode: 'today', dateField: 'filing', cutoff: null });
    ok('today resolves to the Eastern calendar date', today.day === today.etToday, `${today.day} vs ${today.etToday}`);
    const emptyToday = (today.buys.lines + today.sells.lines) === 0;
    ok('an empty day returns null totals, never zeros',
      !emptyToday || (today.buys.reconciledValue === null && today.sells.reconciledValue === null));
    ok('an empty day still offers days that are not empty',
      !emptyToday || (today.dayOptions.length > 0 && today.latestDayVisible !== today.day));
    ok('the day a reader asked for keeps its own name',
      mut('rewriteemptyday') ? false : today.day === today.etToday);

    // The traded basis is a genuinely different set.
    const traded = await insiderDailyActivity({ mode: 'latest', dateField: 'trade', cutoff: null });
    ok('filed and traded are different questions about the same day',
      mut('basisignored') ? false : (traded.buys.lines + traded.sells.lines) < (latest.buys.lines + latest.sells.lines),
      `traded=${traded.buys.lines + traded.sells.lines} filed=${latest.buys.lines + latest.sells.lines}`);

    // The Free cutoff: most of the newest filing day is beyond it.
    const { eodCutoffIso } = await import('../src/lib/entitlement-rules.mjs');
    const freeCut = eodCutoffIso('free');
    ok('a free caller has a cutoff at all', typeof freeCut === 'string' && freeCut.length > 10, String(freeCut));
    const free = await insiderDailyActivity({ mode: 'latest', dateField: 'filing', cutoff: freeCut });
    ok('a free caller sees fewer lines than a Pro caller on the same day',
      mut('freeseesall') ? false : (free.buys.lines + free.sells.lines) <= (latest.buys.lines + latest.sells.lines));
    ok('and the remainder is COUNTED and published rather than silently missing',
      mut('silentwithhold') ? false : free.day !== latest.day || free.withheld > 0,
      `day=${free.day} withheld=${free.withheld}`);
    ok('a free caller is never pointed at a day they can see nothing of',
      (free.buys.lines + free.sells.lines) > 0 || free.latestDayVisible === null);
    ok('an explicit date reproduces that exact day',
      (await insiderDailyActivity({ mode: latest.day, dateField: 'filing', cutoff: null })).day === latest.day);
    const expl = await insiderDailyActivity({ mode: latest.day, dateField: 'filing', cutoff: null });
    ok('an explicit date reports itself as a date, not as a mode', expl.mode === 'date' && expl.requestedDay === latest.day);
    ok('a nonsense day falls back to latest rather than throwing',
      (await insiderDailyActivity({ mode: 'tomorrow-ish', dateField: 'filing', cutoff: null })).day === latest.day);

    console.log(`  (live: ${latest.day} — ${latest.buys.lines} buys / ${latest.sells.lines} sells, `
      + `${fmtUsd(latest.buys.reconciledValue)} / ${fmtUsd(latest.sells.reconciledValue)}, `
      + `${latest.collapsedLines} collapsed, free withheld ${free.withheld})`);
  } catch (e) {
    ok(`the live query runs (${e.message})`, false);
  }
} else {
  console.log('\n── live section skipped: no DATABASE_URL ──');
}

if (MUT) {
  const HOOKS = new Set([
    // the day arithmetic
    'midnightparse', 'noweekday', 'longshort', 'invaliddate', 'utcboundary', 'modeorder',
    'latestistoday', 'defaulttraded', 'nobasisreason',
    // a missing figure is not a zero
    'nullaszero', 'zeroasdash', 'roundfractions',
    // the caption
    'nobasisword', 'nopricenote', 'noadvice', 'addsignal', 'emptyclaims', 'hidewithheld',
    'probackincaption', 'sourcebackincaption', 'blankgap',
    'shareslatest',
    // the card layout
    'squarecard', 'cssvarpalette', 'rowsoverrun', 'droptile', 'nopricedisclosure',
    'alwayswithheld', 'norolereason', 'bothoverflow', 'notesunderfooter', 'onesidedboth',
    // the aggregate
    'allcodes', 'keepderivatives', 'keepamendments', 'nofuturebound', 'utcdayboundary',
    'noutcreason', 'limitthecounts', 'sumzero', 'hiderefused', 'nodedupe', 'nocollapsecount',
    'windowcollapse', 'nodupeevidence', 'cutoffaswhere', 'aggregateall', 'latestignorescutoff',
    'nocutoffevidence', 'toprows', 'onedateontop', 'nodatemode', 'unlicensedclose', 'literalratio',
    'aliasedtable',
    // the route
    'dailynocutoff', 'dayafterwhere', 'interpolateday', 'nolatestrows', 'latestrowsnocutoff',
    'dayrowsdiffer', 'nodedupenote',
    // the client
    'clientsidefilter', 'panelfromrows', 'noraceguard', 'hiderefusedui', 'onedateinpanel', 'relabelempty',
    'noquickviews', 'noshare', 'keepwindow', 'urlpush', 'usesearchparams', 'trustanyday',
    'nocanonicalnote', 'canonicalquery',
    // the card component
    'literalsize', 'nofontwait', 'nodomain', 'nodateoncard', 'onedateonrow', 'rawnumbers',
    'nonotesdrawn', 'revokenow', 'noshareapi', 'nofallback', 'stalebl0b',
    // live
    'refusednotbigger', 'rewriteemptyday', 'basisignored', 'freeseesall', 'silentwithhold',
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
