// One-time targeted reconciliation, no writes, no repeated full-universe scan.
// Only classifications and identifiers in the report, never licensed prices.
import { neon } from '@neondatabase/serverless';
import { readFile, writeFile } from 'node:fs/promises';
import { getDailyBars, tiingoConfigured } from '../src/lib/market/tiingo.mjs';
import { tiingoDailyToCanonical, assertCanonicalCandles } from '../src/lib/market/candles.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';
import { lastCompletedSession, isTradingDay } from '../src/lib/market/market-session.mjs';
import { classifySeedFailure } from '../src/lib/market/seed-policy.mjs';

if (!process.env.DATABASE_URL_READONLY || !tiingoConfigured()) throw Error('Required read-only DB and vendor configuration absent; NOT run');
const db = neon(process.env.DATABASE_URL_READONLY);
const q = async (sql, params = []) => (await db.transaction([
  db.query('SET TRANSACTION READ ONLY'), db.query("SET LOCAL statement_timeout = '60s'"), db.query(sql, params)
]))[2];
const [role] = await q("select has_table_privilege(current_user,'ticker_daily_candles','INSERT,UPDATE,DELETE') as writable");
if (role.writable) throw Error('Refusing write-capable candle credential');
const targets = JSON.parse(await readFile(new URL('./history-reconcile-targets.json', import.meta.url), 'utf8'));
const through = lastCompletedSession();
const offset = (d,n) => new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const out = { through, requests: 0, breaks: [], coverage: [] };
let last = 0;
const request = async (ticker, from) => {
  if (out.requests >= 650) return {ok:false,reason:'audit_budget'};
  await new Promise(r=>setTimeout(r,Math.max(0,260-(Date.now()-last))));
  last=Date.now(); out.requests++;
  return getDailyBars(ticker,{from,to:through});
};
const fetchBars = async (ticker, from) => {
  let r=await request(ticker,from);
  if (!r.ok && r.status===404 && ticker.includes('.')) r=await request(ticker.replaceAll('.','-'),from);
  return r;
};
const failure = r => r.reason==='audit_budget' ? 'audit_budget' : classifySeedFailure(r.reason,r.status);
const equal = (a,b) => a!=null && b!=null && Number.isFinite(+a) && Number.isFinite(+b) &&
  Math.abs(+a-+b)<=Math.max(0.000001,Math.abs(+b)*0.00001);
const valid = r => r.date<=through && isTradingDay(r.date);
const canonical = (r,ticker) => {
  const c=tiingoDailyToCanonical(r.bars.map(b=>({...b,date:b.time})),{ticker}).filter(valid);
  assertCanonicalCandles(c,{ticker}); return c;
};
const save = async () => writeFile('history-vendor-reconciliation.json',JSON.stringify(out,null,2));
for (const [ticker, dates] of Object.entries(targets.breaks)) {
  try {
    const from=offset(dates.slice().sort()[0],-21);
    const r=await fetchBars(ticker,from);
    if (!r.ok) { out.breaks.push(...dates.map(date=>({ticker,date,result:failure(r)}))); continue; }
    const bars=canonical(r,ticker), byDate=new Map(bars.map(b=>[b.date,b]));
    const stored=await q(`select date::text,open,high,low,close from ticker_daily_candles
      where ticker=$1 and date between $2::date and $3::date and source=any(${SRC}) order by date`,[ticker,from,through]);
    for (const date of dates) {
      const window=stored.filter(b=>b.date>=offset(date,-14)&&b.date<=offset(date,14));
      const before=window.filter(b=>b.date<date), after=window.filter(b=>b.date>=date);
      const prev=before.at(-1), cur=after[0];
      if (!prev||!cur||cur.date!==date||!byDate.has(prev.date)||!byDate.has(date)) {
        out.breaks.push({ticker,date,result:'insufficient_vendor_overlap'});continue;
      }
      const mismatch=window.filter(b=>{
        const v=byDate.get(b.date);
        return v && !['open','high','low','close'].every(k=>equal(b[k],v[k]));
      });
      const split=r.bars.some(b=>b.time>=prev.date&&b.time<=date&&b.splitFactor!=null&&b.splitFactor!==1);
      const missing=window.some(b=>!byDate.has(b.date));
      const storedDates=new Set(window.map(b=>b.date));
      const missingStored=bars.some(b=>b.date>=window[0].date&&b.date<=window.at(-1).date&&!storedDates.has(b.date));
      const result=mismatch.length ? (split?'split_window_price_mismatch':'canonical_price_mismatch') :
        missing ? 'incomplete_vendor_window' : missingStored ? 'stored_session_gap' : 'vendor_matches_flagged_window';
      out.breaks.push({ticker,date,result,mismatchedSessions:mismatch.length,splitAtBoundary:split});
    }
  } catch { out.breaks.push(...dates.filter(date=>!out.breaks.some(b=>b.ticker===ticker&&b.date===date)).map(date=>({ticker,date,result:'verification_error'}))); }
  finally { await save(); }
}
for (const ticker of targets.coverage) {
  try {
    const [s]=await q(`select max(date)::text latest from ticker_daily_candles where ticker=$1 and date<=$2::date and source=any(${SRC})`,[ticker,through]);
    if (s.latest===through) {out.coverage.push({ticker,result:'already_current',latest:s.latest});continue;}
    const r=await fetchBars(ticker,offset(through,-400));
    if (!r.ok) {out.coverage.push({ticker,result:failure(r),latest:s.latest});continue;}
    const bars=canonical(r,ticker), latest=bars.at(-1)?.date??null;
    out.coverage.push({ticker,storedLatest:s.latest,vendorLatest:latest,result:latest===through?'recoverable_current_history':!latest?'vendor_no_recent_bars':latest>(s.latest??'')?'vendor_has_newer_but_stale_history':'vendor_not_more_recent'});
  } catch {out.coverage.push({ticker,result:'verification_error'});}
  finally {await save();}
}
for (const kind of ['breaks','coverage']) {
  const counts={};for (const row of out[kind]) counts[row.result]=(counts[row.result]??0)+1;
  console.log(kind,JSON.stringify(counts));out[kind+'Summary']=counts;
}
console.log('Bounded licensed requests:',out.requests);
await save();
if (out.breaks.length!==Object.values(targets.breaks).flat().length||out.coverage.length!==targets.coverage.length||
    [...out.breaks,...out.coverage].some(r=>['audit_budget','verification_error'].includes(r.result))) throw Error('Incomplete reconciliation — inspect classifications');
