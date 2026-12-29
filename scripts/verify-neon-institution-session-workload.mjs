import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { buildRecentSessionCountsQuery } from '../src/lib/market/session-counts.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from '../src/lib/licensing/providers.mjs';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';

const db = new PGlite();
try {
  await db.exec(`
    CREATE TABLE ticker_daily_candles (date date NOT NULL, source text);
    CREATE INDEX ON ticker_daily_candles (date DESC);
    CREATE TABLE fund_filings (cik text NOT NULL, quarter date NOT NULL, filed_date date, PRIMARY KEY(cik,quarter));
    CREATE TABLE fund_holdings (ticker text, cik text, quarter date, shares numeric, put_call text);
    INSERT INTO fund_filings VALUES
      ('A','2026-03-31','2026-05-01'),('A','2026-06-30','2026-08-01'),('A','2026-09-30','2026-11-01'),
      ('B','2026-06-30','2026-08-02'),('B','2026-09-30','2026-11-02'),
      ('C','2026-06-30','2026-08-03'),('C','2026-09-30','2026-11-03'),
      ('D','2026-09-30','2026-11-30'),
      ('E','2026-06-30','2026-08-04'),
      ('F','2026-06-30','2026-08-05'),('F','2026-09-30','2026-11-05');
    INSERT INTO fund_holdings VALUES
      ('X','A','2026-06-30',10,''),('X','A','2026-09-30',10,''),('X','A','2026-09-30',5,''),
      ('X','B','2026-06-30',10,''),('X','B','2026-09-30',5,''),
      ('X','C','2026-09-30',8,''),('X','D','2026-09-30',7,''),
      ('X','E','2026-06-30',9,''),('X','F','2026-06-30',3,''),
      ('X','A','2026-09-30',999,'CALL'),
      ('S','A','2026-09-30',1,''),('O','A','2026-09-30',1,'PUT'),
      ('T','A','2026-03-31',4,''),('T','A','2026-06-30',3,'');
  `);
  // Exercise precisely the query shipped in the batched resolver, not a rewritten copy.
  const source = readFileSync(new URL('../src/lib/consensus/build-context.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('with t(ticker) as (select unnest(${arr}::text[])),');
  assert.ok(start >= 0);
  const query = source.slice(start, source.indexOf('`),', start))
    .replace('${arr}', "ARRAY['X','S','O','T','MISSING']");
  assert.match(query, /filed_both as materialized/);
  assert.match(query, /quarter_disclosure as materialized/);
  const actual = (await db.query(query)).rows.sort((a,b)=>a.ticker.localeCompare(b.ticker));
  // Preexisting convention: increased includes initiated positions; noncomparable filers are
  // never counted as exits. All-options, one-quarter, older pair and missing tickers are included.
  assert.deepEqual(actual, [
    {ticker:'O',quarter_end:'2026-09-30',disclosed_at:'2026-11-30',increased:0,reduced:0,initiated:0,exited:0,holders:0,not_yet_reported:0},
    {ticker:'S',quarter_end:'2026-09-30',disclosed_at:'2026-11-30',increased:0,reduced:0,initiated:0,exited:0,holders:1,not_yet_reported:0},
    {ticker:'T',quarter_end:'2026-06-30',disclosed_at:'2026-08-05',increased:0,reduced:1,initiated:0,exited:0,holders:1,not_yet_reported:0},
    {ticker:'X',quarter_end:'2026-09-30',disclosed_at:'2026-11-30',increased:2,reduced:1,initiated:1,exited:1,holders:4,not_yet_reported:1},
  ]);

  async function checkSessions(label) {
    for (const licensedOnly of [true,false]) {
      const prior = (await db.query(`select date::text as date, count(*)::int as n from ticker_daily_candles
        ${licensedOnly ? 'where source = any(' + LICENSED_CANDLE_SOURCES_SQL + ')' : ''}
        group by date order by date desc limit 30`)).rows;
      const result = (await db.query(buildRecentSessionCountsQuery({ licensedOnly }))).rows;
      assert.deepEqual(result, prior, label + ' exact counts and text ordering ' + licensedOnly);
      assert.deepEqual(pickSessionDates(result,2), pickSessionDates(prior,2), label + ' quorum');
    }
  }
  await checkSessions('empty');
  await db.exec(`INSERT INTO ticker_daily_candles
    SELECT current_date - n,'tiingo_split_adj' FROM generate_series(0,10) n
    UNION ALL SELECT current_date - n,'tiingo_split_adj' FROM generate_series(100,130) n;
    INSERT INTO ticker_daily_candles VALUES(current_date,'polygon');`);
  await checkSessions('sparse archive');
  await db.exec(`INSERT INTO ticker_daily_candles SELECT current_date - n,'tiingo_split_adj' FROM generate_series(0,120) n;
    INSERT INTO ticker_daily_candles SELECT current_date - n,'polygon' FROM generate_series(0,60) n;`);
  await checkSessions('dense archive');
  await db.exec(`INSERT INTO ticker_daily_candles VALUES('4000-01-01 BC','tiingo_split_adj');`);
  await checkSessions('ancient archive text ordering');
  await db.exec(`DELETE FROM ticker_daily_candles WHERE source = 'tiingo_split_adj';`);
  await checkSessions('unlicensed only');

  const eod = readFileSync(new URL('../src/lib/market/eod-change.mjs',import.meta.url),'utf8');
  const movers = readFileSync(new URL('../src/lib/movers/movers-store.js',import.meta.url),'utf8');
  assert.match(eod,/buildRecentSessionCountsQuery\(\{ licensedOnly: true \}\)/);
  assert.match(movers,/buildRecentSessionCountsQuery\(\)/);
  console.log('PASS: institutional filing comparison, exact chronological/text counts, source filter and legacy sparse fallback.');
} finally { await db.close(); }
