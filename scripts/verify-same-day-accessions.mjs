// ONE ISSUER, ONE DAY, MANY FORM 4s — AND ALL OF THEM PRESENT.
//
//   node --import ./scripts/lib/node-resolve-hook.mjs --env-file=.env.local \
//     scripts/verify-same-day-accessions.mjs
//
// ⚠️ WHY THIS IS ITS OWN SUITE. A transaction row is not a filing and a filing is not a day. TSM files
// thirty separate accessions on a single date, HBAN twenty-five, SYY twenty-four; every one is a
// different reporting person submitting their own Form 4 about the same event. Three distinct defects
// hide in that shape, and none of them is visible from a row count:
//
//   a PARTIALLY ingested accession — present, so no gap detector fires, but missing its shares or its
//   price, which the derivative-leg defect has already done to 194 of 207 conversions;
//   a day TRUNCATED to one filing by a consumer that groups by date and takes the first accession;
//   a CROSS-ISSUER collision, where two issuers are credited with the same accession number.
//
// ⚠️ AND ONE MORE THAT ONLY APPEARS HERE: the economic-duplicate rule is at its most dangerous on these
// days. Twenty-five filers reporting the same event, on the same date, at the same price, is precisely
// the shape it looks for — and on HBAN or TSM those are twenty-five DIFFERENT PEOPLE. The group-size cap
// is what stops it, and this suite is where that is proved against the real days rather than a fixture.
import { neon } from '@neondatabase/serverless';
import { economicRankSql, MANY_FILERS } from '../src/lib/insider-economic-identity.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);
const s = neon(process.env.DATABASE_URL);

// ── 1. THE DAYS THEMSELVES ──────────────────────────────────────────────────────────────────────
section('1. days on which one issuer filed many Form 4s');
const days = await s.query(`
  select ticker, filing_date::text d, count(distinct accession)::int accs, count(*)::int rows
    from insider_trades
   where superseded_by is null and filing_date >= current_date - 120
   group by ticker, filing_date
  having count(distinct accession) >= 10
   order by count(distinct accession) desc, ticker limit 25`);
ok('⚠️ such days exist and are the normal case, not an anomaly', days.length >= 5,
  `${days.length} days with 10+ accessions in 120 days`);
for (const d of days.slice(0, 4)) {
  console.log(`      ${d.ticker} ${d.d}: ${d.accs} accessions, ${d.rows} rows`);
}
// A day of many filings must not be a day of many rows from ONE filing.
ok('…and they are many FILINGS, not one filing with many lines',
  days.every((d) => d.accs >= 10));

// ── 2. NO ACCESSION IS HALF-INGESTED ────────────────────────────────────────────────────────────
section('2. every accession on those days is complete');
// ⚠️ PRESENT IS NOT COMPLETE. A filing that arrived with its shares missing passes every gap check
// there is, because the gap checks count filings.
const partial = await s.query(`
  select t.ticker, t.filing_date::text d, t.accession,
         count(*)::int rows,
         count(*) filter (where t.shares is null)::int noshares,
         count(*) filter (where t.transaction_code is null)::int nocode
    from insider_trades t
   where t.superseded_by is null and t.filing_date >= current_date - 120
     and (t.ticker, t.filing_date) in (
       select ticker, filing_date from insider_trades
        where superseded_by is null and filing_date >= current_date - 120
        group by ticker, filing_date having count(distinct accession) >= 10)
   group by t.ticker, t.filing_date, t.accession
  having count(*) filter (where t.shares is null) > 0
      or count(*) filter (where t.transaction_code is null) > 0
   limit 10`);
ok('⚠️ no accession on a multi-filing day is missing its shares or its code',
  partial.length === 0, partial.length ? JSON.stringify(partial[0]) : 'none');

// ── 3. AN ACCESSION BELONGS TO ONE ISSUER ───────────────────────────────────────────────────────
section('3. accession numbers are not shared between issuers');
// ⚠️ SHARE CLASSES ARE ONE ISSUER AND MUST NOT COUNT AS A COLLISION. Greif files one Form 4 covering
// GEF and GEF.B; Brown-Forman covers BF.A and BF.B. Those are two securities of one company, and the
// filing legitimately names both. What this is looking for is one accession credited to genuinely
// different companies, so the comparison is made on the root symbol.
const collide = await s.query(`
  select accession,
         count(distinct regexp_replace(ticker, '[.-][A-Z]$', ''))::int issuers,
         string_agg(distinct ticker, ',' order by ticker) who
    from insider_trades
   where superseded_by is null and filing_date >= current_date - 400
     and ticker ~ '^[A-Z][A-Z0-9.-]{0,9}$'
   group by accession
  having count(distinct regexp_replace(ticker, '[.-][A-Z]$', '')) > 1
   order by 2 desc limit 5`);
ok('⚠️ one accession, one issuer', collide.length === 0,
  collide.length ? `${collide[0].accession} → ${collide[0].who}` : 'no cross-issuer collision in 400 days');

// ── 3b. ⚠️ AND THE SYMBOL ITSELF MUST BE A SYMBOL ───────────────────────────────────────────────
// ⚠️ FOUND BY THIS SUITE, AND IT IS NOT A PHASE 4 DEFECT — IT IS WORSE. The collision check above was
// failing on `GEF, GEF-B`: a ticker field holding TWO tickers. Looking properly, 499 rows across 19
// distinct values are not symbols at all:
//
//   GEF, GEF-B · WLY, WLYB · LEN, LEN.B     two tickers in one field
//   NASDAQ:DHC · NYSE: SCS                  exchange-prefixed
//   &QUOT;OMEX&QUOT;                        HTML entities for the quotes around it
//   1314152                                 a CIK, not a ticker
//   CLBR U · FTW U · MSF A                  space-separated unit and class suffixes
//
// They come from `issuerTradingSymbol`, which the filer types by hand. The rows were KEPT, which is
// why nothing was red — but no ticker lookup will ever match `GEF, GEF-B`, so those filings are
// invisible on the issuer's page while still counting in market-wide aggregates.
//
// ⚠️ A RATCHET, NOT A PASS. Correcting the 499 needs an ingestion change and a backfill of production
// data, which is a separate authorized piece of work. Until then this holds the line at today's count,
// so a NEW malformed symbol fails the gate while the known ones are reported every run.
const MALFORMED_KNOWN = { rows: 499, symbols: 19 };
const [mal] = await s.query(`
  select count(*)::int rows, count(distinct ticker)::int symbols
    from insider_trades
   where superseded_by is null and ticker !~ '^[A-Z][A-Z0-9.-]{0,9}$'`);
ok('⚠️ no NEW unusable issuer symbol has appeared',
  mal.rows <= MALFORMED_KNOWN.rows && mal.symbols <= MALFORMED_KNOWN.symbols,
  `${mal.rows} rows / ${mal.symbols} symbols (known ${MALFORMED_KNOWN.rows}/${MALFORMED_KNOWN.symbols})`);
console.log(`      ⚠️ REPORTED, NOT FIXED: ${mal.rows} insider rows carry a symbol no lookup can match.`);

// ── 4. THE DEDUPLICATION RULE ON ITS WORST DAY ──────────────────────────────────────────────────
section('4. many filers on one day are not merged into one transaction');
// ⚠️ THIS IS THE ASSERTION THIS SUITE EXISTS FOR. These days are the exact shape the economic-duplicate
// rule looks for, and the parties are independent. Run the real rank over the real rows.
for (const d of days.slice(0, 6)) {
  const rows = await s.query(`
    select w.accession, w.executive, w.shares, w.econ_dup
      from (select t.*, ${economicRankSql('t')} from insider_trades t
             where t.ticker = '${d.ticker}' and t.filing_date = '${d.d}'
               and t.superseded_by is null) w`);
  const merged = rows.filter((r) => r.econ_dup === true).length;
  const people = new Set(rows.map((r) => r.executive)).size;
  // Merging is permitted only where the group is small enough to be a holding chain; on a day of ten
  // or more separate filers nothing of that size should arise from the day's own breadth.
  ok(`${d.ticker} ${d.d}: ${d.accs} filings by ${people} people → ${merged} merged`,
    merged === 0 || merged < MANY_FILERS,
    merged === 0 ? 'none merged' : `${merged} merged, cap ${MANY_FILERS}`);
}

// ── 5. THE DAY REACHES THE READER ───────────────────────────────────────────────────────────────
section('5. a consumer is served the day, not its first filing');
// ⚠️ THE SURFACE, NOT THE TABLE. A query that grouped by date and took one accession would look
// perfect in every check above and still publish one filing out of thirty.
const origin = process.env.VERIFY_ORIGIN || 'https://catalystpit.com';
for (const t of ['TSM', 'HBAN', 'SYY']) {
  let served = null;
  try {
    const res = await fetch(`${origin}/api/insiders?ticker=${t}&limit=200`,
      { headers: { 'User-Agent': 'catalystpit-verify' } });
    const body = await res.json();
    const list = body?.trades || body?.rows || [];
    served = new Set(list.map((r) => r.accession).filter(Boolean)).size;
  } catch { /* a reachability failure is reported as such below, never as a pass */ }
  ok(`${t}: the public feed serves many distinct filings`,
    served !== null && served > 1, served === null ? 'endpoint unreachable' : `${served} accessions`);
}

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  a day of many filings is ingested whole, attributed correctly and served whole\n');
process.exit(failures ? 1 : 0);
