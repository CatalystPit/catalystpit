import { sql } from 'drizzle-orm';
import { db } from '../../../../lib/db';
import { apiRateLimit } from '../../../../lib/api-guard.mjs';
import { lastCompletedSession } from '../../../../lib/market/market-session.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from '../../../../lib/licensing/providers.mjs';
import { chartSymbols } from '../../../../lib/screener-charts.mjs';

export async function GET(request) {
  const limited = await apiRateLimit(request, 'screener', 'heavy');
  if (limited) return limited;
  const names = chartSymbols(new URL(request.url).searchParams.get('symbols'));
  if (!names.length) return Response.json({error:'Invalid symbols'}, {status:400});
  try {
    const through = lastCompletedSession();
    // Bind each name separately. One indexed batch, no upstream quote calls or gap fills.
    const result = await db.execute(sql`
      select s.ticker, b.date::text as date, b.close
      from screener_stocks s
      cross join lateral (
        select date, close from ticker_daily_candles
        where ticker = s.ticker and date <= ${through}::date
          and source = any(${sql.raw(LICENSED_CANDLE_SOURCES_SQL)})
          and close > 0
        order by date desc limit 60
      ) b
      where s.ticker in (${sql.join(names.map(t => sql`${t}`), sql`, `)})
      order by s.ticker, b.date desc`);
    const series = Object.fromEntries(names.map(t => [t, []]));
    for (const r of result.rows ?? result) series[r.ticker].push({date:r.date, close:Number(r.close)});
    return Response.json({ series, through }, { headers:{'Cache-Control':'private, max-age=300'} });
  } catch {
    return Response.json({error:'Chart data unavailable'}, { status:503 });
  }
}
