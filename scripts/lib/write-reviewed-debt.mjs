// Only called after the whole-universe release gate, inside one transaction.
export async function writeReviewedUpdates(q,updates,close,dateEq){
for(const {ticker,new:n,source,snapshot:s} of updates){
  if(source!=='sec')throw Error('unexpected source '+ticker);
  const rf=await q.query(`update screener_fundamentals set ebitda=$2,fiscal_ev_adjustment=$3,roic=$4,capital_fiscal_year_end=$5::date
    where ticker=$1 and source='sec' and ebitda is not distinct from $6 and fiscal_ev_adjustment is not distinct from $7 and roic is not distinct from $8
      and capital_fiscal_year_end is not distinct from $9::date returning ticker`,
    [ticker,n.ebitda,n.fiscalEvAdjustment,n.roic,n.capitalFiscalYearEnd,s.ebitda,s.fiscal_ev_adjustment,s.stored_roic,s.stored_capital_date]);
  // Use actual transaction snapshot values in the optimistic row guard.
  if(rf.length!==1)throw Error('fundamental snapshot changed '+ticker);
  const rs=await q.query(`update screener_stocks set ev_ebitda=$2,roic=$3,capital_fiscal_year_end=$4::date
    where ticker=$1 and capital_fiscal_year_end is not distinct from $5::date and ev_ebitda is not distinct from $6 and roic is not distinct from $7 returning ticker`,
    [ticker,n.ev,n.roic,n.publicCapitalDate,s.capital_fiscal_year_end,s.ev_ebitda,s.roic]);
  if(rs.length!==1)throw Error('public snapshot changed '+ticker);
  const [r]=await q.query(`select s.ev_ebitda,s.roic,s.capital_fiscal_year_end::text as public_date,
    f.ebitda,f.fiscal_ev_adjustment,f.roic as fundamental_roic,f.capital_fiscal_year_end::text as fundamental_date
    from screener_stocks s join screener_fundamentals f using(ticker) where s.ticker=$1`,[ticker]);
  if(!r||!close(r.ev_ebitda,n.ev)||!close(r.roic,n.roic)||!close(r.ebitda,n.ebitda)||
    !close(r.fiscal_ev_adjustment,n.fiscalEvAdjustment)||!close(r.fundamental_roic,n.roic)||
    !dateEq(r.public_date,n.publicCapitalDate)||!dateEq(r.fundamental_date,n.capitalFiscalYearEnd))throw Error('readback mismatch '+ticker);
}
return updates.length;
}
