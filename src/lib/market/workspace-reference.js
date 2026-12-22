// Exact symbol joins, one existing-snapshot lookup for either private workspace. No quotes or
// upstream calls; keep entitled price and change fields from withPrices intact.
import {db} from '../db';
import {sql} from 'drizzle-orm';
export async function withWorkspaceReference(rows,{snapshot=false}={}){
  if(!rows.length)return rows;
  const arr='{'+rows.map(r=>r.ticker).join(',')+'}';
  const fields=snapshot?sql`, s.market_cap, s.pe, s.rsi14, s.volume, s.rel_vol, s.perf_1m, s.perf_ytd`:sql``;
  const res=await db.execute(sql`
    select w.ticker, coalesce(s.company,i.name,m.name) as company,
      coalesce(s.sector,m.sector) as sector, coalesce(s.industry,m.industry) as industry
      ${fields}
    from unnest(${arr}::text[]) as w(ticker)
    left join screener_stocks s on s.ticker=w.ticker
    left join screener_meta m on m.ticker=w.ticker
    left join security_identity i on i.ticker=w.ticker`).catch(()=>({rows:[]}));
  const by=new Map((res.rows??res).map(r=>[r.ticker,r]));
  const number=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
  return rows.map(r=>{const ref=by.get(r.ticker)||{};return {...r,
    company:ref.company??null,sector:ref.sector??null,industry:ref.industry??null,
    ...(snapshot?{marketCap:number(ref.market_cap),pe:number(ref.pe),rsi14:number(ref.rsi14),volume:number(ref.volume),
      relVol:number(ref.rel_vol),perf1m:number(ref.perf_1m),perfYtd:number(ref.perf_ytd)}:{})};});
}
