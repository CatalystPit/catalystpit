// node --env-file=.env.local scripts/report-screener-volume.mjs
// Read only. Run before promotion. No vendor calls, writes or schema changes.
import postgres from 'postgres';
import { LICENSED_CANDLE_SOURCES } from '../src/lib/licensing/providers.mjs';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { sessionVolume } from '../src/lib/market/session-volume.mjs';

if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
const client = postgres(process.env.DATABASE_URL, {max:1, prepare:false});
try {
  await client.begin('isolation level repeatable read read only', async sql => {
    await sql`set local statement_timeout = '30s'`;
    const sources = sql.array([...LICENSED_CANDLE_SOURCES]);
    const counts = await sql`
      select date::text as date, count(*)::int as n from ticker_daily_candles
      where source = any(${sources}::text[]) group by date order by date desc limit 30`;
    const [latest,prev] = pickSessionDates(counts);
    if (!latest || !prev) throw Error('Need two completed sessions');
    const snapshot = sql`
      select c.ticker, c.open, c.close, c.volume, p.close as previous,
             v.observations, v.known, v.average, v.minimum
        from ticker_daily_candles c
        left join ticker_daily_candles p on p.ticker=c.ticker and p.date=${prev}::date
          and p.source=any(${sources}::text[])
        cross join lateral (
          select count(*)::int as observations,count(volume)::int as known,
                 avg(volume)::float8 as average,min(volume) as minimum
          from (select b.volume from ticker_daily_candles b
                where b.ticker=c.ticker and b.date<=c.date and b.source=any(${sources}::text[])
                order by b.date desc limit 30) recent
        ) v where c.source=any(${sources}::text[]) and c.date=${latest}::date`;
    const plan = await sql`explain (analyze,buffers,format json) ${snapshot}`;
    const report = plan[0]['QUERY PLAN'][0];
    console.log({latest,prev,executionMs:report['Execution Time'],rows:report.Plan['Actual Rows'],
      readBlocks:report.Plan['Shared Read Blocks'], hitBlocks:report.Plan['Shared Hit Blocks']});
    console.log(JSON.stringify(report.Plan,null,2));
    const rows = await sql`
      with proposed as (${snapshot})
      select s.ticker as symbol,s.rel_vol as old_ratio,s.asset_type,s.price,p.*
      from screener_stocks s left join proposed p on p.ticker=s.ticker`;
    const totals = {universe:rows.length, before:0, after:0, added:0, lost:0, changed:0, noBar:0, short:0, eligible:0, eligibleWithRatio:0};
    const examples = [];
    for (const r of rows) {
      const {relVol,avgVol} = sessionVolume(r);
      const before = r.old_ratio == null ? null : Number(r.old_ratio);
      if (before != null) totals.before++;
      if (relVol != null) totals.after++;
      if (!r.ticker) totals.noBar++;
      if (r.observations < 30 && r.ticker) totals.short++;
      if (before == null && relVol != null) totals.added++;
      if (before != null && relVol == null) totals.lost++;
      if (r.asset_type === 'Stock' && Number(r.close) >= 1 && avgVol >= 100000) {
        totals.eligible++;
        if (relVol != null) totals.eligibleWithRatio++;
      }
      const changed = before != null && relVol != null && Math.abs(before-relVol)>1e-6;
      if (changed) totals.changed++;
      if ((changed && examples.length<10) || ['RUBI','ZNB','AZI','MEGL','ZCMD','AAPL','SPY'].includes(r.symbol)) {
        examples.push({symbol:r.symbol,before,relVol,avgVol,volume:r.volume,bars:r.observations});
      }
    }
    console.log(totals);
    console.table(examples);
  });
} finally {
  await client.end();
}
