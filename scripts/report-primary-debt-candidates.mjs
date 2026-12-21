// Read-only, one-time candidate discovery; not a source of production ratios.
// The SEC bulk dataset rounds ddate to a month end. A matched candidate still
// requires an independent exact companyfacts context before any calculation.
import {readFileSync} from 'node:fs';
import {neon} from '@neondatabase/serverless';
if (!process.env.DATABASE_URL_READONLY) throw Error('READONLY required');
const rows=readFileSync(process.argv[2],'utf8').split('\n').filter(Boolean).map(JSON.parse);
const byAccn=new Map();
for (const item of rows) {
  if(!byAccn.has(item.accn))byAccn.set(item.accn,[]);
  byAccn.get(item.accn).push(item);
}
const sql=neon(process.env.DATABASE_URL_READONLY);
const anchors=await sql.query(`select distinct on (s.ticker) s.ticker, s.ev_ebitda, s.roic,
  f.cik, f.accn, f.period_start::text as start, f.period_end::text as "end"
  from screener_stocks s join sec_xbrl_facts f on f.ticker=s.ticker
  where s.asset_type='Stock' and s.sic_code::text ~ '^[0-9]{1,4}$'
    and cast(s.sic_code as integer) not between 6000 and 6799
    and f.source='sec:xbrl-companyfacts' and f.concept='fiscal:quality:operatingIncome'
    and f.period_end>=current_date-interval '550 days'
  order by s.ticker,f.period_end desc`);
const compact=d=>d.replaceAll('-','');
const openDate=start=>new Date(Date.parse(start)-86400000).toISOString().slice(0,10);
const candidates=[];
for(const a of anchors) {
  const source=(byAccn.get(a.accn)||[]).filter(r=>r.cik===Number(a.cik));
  const closing=source.find(r=>r.periodEnd===compact(a.end)&&r.fiscalPeriod===compact(a.end));
  const opening=closing&&source.find(r=>r.periodEnd===compact(openDate(a.start))&&r.fiscalPeriod===compact(a.end));
  if(closing&&(a.ev_ebitda==null||a.roic==null&&opening))
    candidates.push({ticker:a.ticker,accn:a.accn,cik:a.cik,missingEV:a.ev_ebitda==null,missingROIC:a.roic==null,closing,opening:opening||null});
}
console.log('PRIMARY_DEBT_CANDIDATES '+JSON.stringify({balance_sheet_accessions:byAccn.size,anchors:anchors.length,
  matching_closing:candidates.length,possibly_missing_ev:candidates.filter(x=>x.missingEV).length,
  possibly_missing_roic_with_both_balances:candidates.filter(x=>x.missingROIC&&x.opening).length,
  caveat:'Candidates only: verify exact companyfacts context and value; no derived metrics or writes.'}));
for (const c of candidates.slice(0,40))console.log('CANDIDATE '+JSON.stringify(c));
