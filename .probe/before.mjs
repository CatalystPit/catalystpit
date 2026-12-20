// READ ONLY. The public default ranking as it stands today.
import { neon } from '@neondatabase/serverless';
const s = neon(process.env.DATABASE_URL);
const top = await s.query(`
  select ticker, company, insider_net_90d, insider_buyers_90d, price, market_cap
    from screener_stocks where insider_net_90d is not null
   order by insider_net_90d desc nulls last, ticker limit 20`);
console.log('BEFORE — default /screener ranking (insider_net_90d desc):');
top.forEach((r, i) => console.log(`  ${String(i + 1).padStart(2)}. ${String(r.ticker).padEnd(7)} ${String(Math.round(r.insider_net_90d)).padStart(13)}  px ${r.price ?? '—'}  ${String(r.company || '').slice(0, 30)}`));
const [w] = await s.query(`
  select count(*)::int rows, count(distinct ticker)::int tickers
    from insider_trades
   where transaction_date >= current_date - 90 and total_value > 0 and superseded_by is null`);
console.log(`\n90-day signal window: ${w.rows} rows over ${w.tickers} tickers`);
const [a] = await s.query(`
  select count(*) filter (where upper(action)='BUY')::int buys,
         count(*) filter (where upper(action)='SELL')::int sells,
         count(*) filter (where upper(action) not in ('BUY','SELL'))::int others,
         sum(total_value) filter (where upper(action) not in ('BUY','SELL'))::numeric other_dollars
    from insider_trades
   where transaction_date >= current_date - 90 and total_value > 0 and superseded_by is null`);
console.log(`  BUY ${a.buys} · SELL ${a.sells} · OTHER ${a.others} (OTHER carries $${Math.round(a.other_dollars).toLocaleString()}, all SUBTRACTED today)`);
