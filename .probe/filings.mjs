// READ ONLY, three tickers. What do the actual filings say?
import { neon } from '@neondatabase/serverless';
const s = neon(process.env.DATABASE_URL);
const cols = await s.query(`select column_name from information_schema.columns where table_name='insider_trades' order by ordinal_position`);
console.log('insider_trades columns:', cols.map(c => c.column_name).join(' '), '\n');
for (const t of ['LONA', 'LOOP', 'UUU']) {
  const r = await s.query(`
    select t.executive, t.title, t.action, t.transaction_code, t.shares, t.price_per_share, t.total_value,
           t.transaction_date::text txn, t.filing_date::text filed, t.security_title, t.is_derivative,
           t.accession, t.superseded_by, t.form_type,
           (select c.close from ticker_daily_candles c where c.ticker = t.ticker
              and c.source = any(ARRAY['tiingo_split_adj']::text[]) and c.date <= t.transaction_date and c.close > 0
            order by c.date desc limit 1) as ref_close
      from insider_trades t
     where t.ticker = '${t}' and t.transaction_date >= current_date - 90 and t.total_value > 0
       and t.superseded_by is null
     order by t.total_value desc limit 4`);
  console.log(`══ ${t} ══`);
  for (const x of r) {
    const ratio = x.ref_close > 0 && x.price_per_share > 0 ? (x.price_per_share / x.ref_close).toFixed(1) : '—';
    console.log(`  ${String(x.action).padEnd(5)} code=${x.transaction_code ?? '—'} deriv=${x.is_derivative}`
      + ` shares=${Number(x.shares).toLocaleString()} @ ${x.price_per_share} ref_close=${x.ref_close ?? '—'} ratio=${ratio}x`);
    console.log(`        value=$${Number(x.total_value).toLocaleString()} ${x.txn} filed ${x.filed} ${x.form_type ?? ''}`);
    console.log(`        "${x.security_title ?? '—'}" · ${x.executive} (${x.title ?? '—'}) · ${x.accession}`);
  }
  console.log();
}
