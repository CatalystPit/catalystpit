// Private accounting journal. New DDL is proposed for the owner's review; no history is synthesized
// for portfolios that predate the journal. All mutation and journal writes occur in one statement.
import {sql} from 'drizzle-orm';
import {db} from '../db.js';
import {ownsPortfolio,listPositions} from './portfolio-store.js';
import {validateActivity,activitySummary,mergePosition,MAX_POSITIONS_PER_PORTFOLIO,MAX_SHARES} from './portfolio-math.mjs';
const rows=r=>r.rows??r;
let ensured=false;
export async function ensureActivityTable(){
  if(ensured)return;
  await db.execute(sql`create table if not exists portfolio_activity (
    id serial primary key, portfolio_id integer not null references portfolios(id) on delete cascade,
    request_id text not null, kind text not null check(kind in ('buy','sale','dividend')),
    ticker text not null, event_date date not null, shares double precision, price double precision,
    amount double precision not null, cost_basis double precision, realized double precision,
    created_at timestamptz not null default now(), unique(portfolio_id,request_id)
  )`);
  await db.execute(sql`create index if not exists idx_portfolio_activity_date on portfolio_activity(portfolio_id,event_date desc,id desc)`);
  ensured=true;
}
const fields=sql`a.id,a.request_id,a.kind,a.ticker,a.event_date::text as event_date,a.shares,a.price,a.amount,a.cost_basis,a.realized,a.created_at`;
function mapped(r){return {id:Number(r.id),kind:r.kind,ticker:r.ticker,date:r.event_date,shares:r.shares,price:r.price,amount:r.amount,costBasis:r.cost_basis,realized:r.realized,createdAt:r.created_at};}
export async function portfolioActivity(userId,id){
  if(!await ownsPortfolio(userId,id))return null;
  await ensureActivityTable();
  // History is bounded in the UI, totals cover all recorded events via one aggregate.
  const [history,totals]=await Promise.all([
    db.execute(sql`select ${fields} from portfolio_activity a join portfolios p on p.id=a.portfolio_id where p.id=${id} and p.user_id=${userId} order by a.event_date desc,a.id desc limit 200`),
    db.execute(sql`select kind,count(*)::int as count,sum(amount) as amount,sum(realized) as realized from portfolio_activity a join portfolios p on p.id=a.portfolio_id where p.id=${id} and p.user_id=${userId} group by kind`)
  ]);
  const ag=rows(totals);const buy=ag.find(r=>r.kind==='buy');const sale=ag.find(r=>r.kind==='sale'),div=ag.find(r=>r.kind==='dividend');
  const summary=activitySummary([...(sale?[{kind:'sale',realized:sale.realized}]:[]),...(div?[{kind:'dividend',amount:div.amount}]:[])]);
  return {rows:rows(history).map(mapped),summary:{...summary,buys:buy?.count??0,sales:sale?.count??0,dividends:div?.count??0},limit:200};
}
export async function recordPortfolioActivity(userId,id,input){
  if(!await ownsPortfolio(userId,id))return {error:'not_found'};
  await ensureActivityTable();
  // A repeated request can be acknowledged without replaying a sale whose shares are already gone.
  const existing=async()=>rows(await db.execute(sql`select a.id from portfolio_activity a join portfolios p on p.id=a.portfolio_id where p.id=${id} and p.user_id=${userId} and a.request_id=${String(input?.requestId||'')} limit 1`)).length>0;
  if(await existing())return {ok:true,replayed:true};
  const positions=['sale','buy'].includes(input?.kind)?await listPositions(userId,id):[];
  const pos=positions.find(p=>p.ticker===input?.ticker);
  const v=validateActivity(input,pos);if(!v.ok)return {error:'input',message:v.error};
  try{
    if(v.kind==='dividend'){
      const r=await db.execute(sql`insert into portfolio_activity(portfolio_id,request_id,kind,ticker,event_date,amount)
        select p.id,${v.requestId},'dividend',${v.ticker},${v.date}::date,${v.amount} from portfolios p where p.id=${id} and p.user_id=${userId}
        on conflict(portfolio_id,request_id) do nothing returning id`);
      return rows(r).length||await existing()?{ok:true}:{error:'not_found'};
    }
    if(v.kind==='buy'){
      if(!pos&&positions.length>=MAX_POSITIONS_PER_PORTFOLIO)return {error:'input',message:'Portfolio position limit reached'};
      const merged=pos?mergePosition(pos,{shares:v.shares,avgCost:v.price}):{shares:v.shares,avgCost:v.price};
      if(merged.shares>MAX_SHARES)return {error:'input',message:'Share count too large'};
      const change=pos?sql`update portfolio_positions x set shares=${merged.shares},avg_cost=${merged.avgCost},updated_at=now() from portfolios p where x.portfolio_id=p.id and p.id=${id} and p.user_id=${userId} and x.id=${pos.id} and x.shares=${pos.shares} and x.avg_cost=${pos.avgCost} returning x.portfolio_id`
        :sql`insert into portfolio_positions(portfolio_id,ticker,shares,avg_cost) select p.id,${v.ticker},${v.shares},${v.price} from portfolios p where p.id=${id} and p.user_id=${userId} and (select count(*) from portfolio_positions where portfolio_id=p.id)<${MAX_POSITIONS_PER_PORTFOLIO} on conflict(portfolio_id,ticker) do nothing returning portfolio_id`;
      const r=await db.execute(sql`with changed as (${change}) insert into portfolio_activity(portfolio_id,request_id,kind,ticker,event_date,shares,price,amount)
          select portfolio_id,${v.requestId},'buy',${v.ticker},${v.date}::date,${v.shares},${v.price},${v.amount} from changed returning id`);
      return rows(r).length||await existing()?{ok:true}:{error:'conflict',message:'The portfolio changed; refresh before recording the purchase.'};
    }
    // Optimistic compare-and-swap of the exact quantities valued above. A concurrent edit or sale
    // fails closed, and the insert and holding mutation either both commit or neither does.
    const change=v.shares===pos.shares?sql`delete from portfolio_positions x using portfolios p
      where x.portfolio_id=p.id and p.id=${id} and p.user_id=${userId} and x.id=${pos.id} and x.shares=${pos.shares} and x.avg_cost=${pos.avgCost} returning x.portfolio_id`
      :sql`update portfolio_positions x set shares=x.shares-${v.shares},updated_at=now() from portfolios p
      where x.portfolio_id=p.id and p.id=${id} and p.user_id=${userId} and x.id=${pos.id} and x.shares=${pos.shares} and x.avg_cost=${pos.avgCost} returning x.portfolio_id`;
    const r=await db.execute(sql`with changed as (${change}) insert into portfolio_activity(portfolio_id,request_id,kind,ticker,event_date,shares,price,amount,cost_basis,realized)
      select portfolio_id,${v.requestId},'sale',${v.ticker},${v.date}::date,${v.shares},${v.price},${v.amount},${v.costBasis},${v.realized} from changed returning id`);
    return rows(r).length||await existing()?{ok:true}:{error:'conflict',message:'The holding changed. Refresh before recording the sale.'};
  }catch(e){if(await existing())return {ok:true,replayed:true};throw e;}
}
