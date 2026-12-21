// Filing-coherent fiscal-year quality and per-share growth. All stored inputs
// retain the actual standard tag, SEC accession, currency, and period.
// Never blend separate balance dates or compare EPS across split bases.
import { currentFiscalYearEnd } from './screener-annual-valuation.mjs';
import { reviewedCohortRecovery } from './fiscal-cohort-recovery.mjs';
import { recoverNoteScopeRoic } from './fiscal-note-scope-recovery.mjs';
import { reviewedRecovery } from './fiscal-recovery.mjs';
import { FISCAL_DEBT_EVIDENCE } from './fiscal-debt-evidence.mjs';

const SRC='sec:xbrl-companyfacts', DAY=86400000;
const annualForm=/^(10-K|20-F|40-F)(\/A)?$/;
const accession=/^[0-9]{10}-[0-9]{2}-[0-9]{6}$/;
const date=d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
const days=(a,b)=>(Date.parse(b)-Date.parse(a))/DAY;
const number=v=>typeof v==='number' && Number.isFinite(v);
const nonneg=v=>number(v)&&v>=0;
const positive=v=>number(v)&&v>0;
const near=(a,b)=>number(a)&&number(b)&&Math.abs(a-b)<=Math.max(1,Math.max(Math.abs(a),Math.abs(b))*0.0001);
const fullYear=(start,end)=>date(start)&&date(end)&&days(start,end)>=363&&days(start,end)<=370;
const adjacent=(prior,cur)=>days(prior.end,cur.start)===1&&days(prior.end,cur.end)>=364&&days(prior.end,cur.end)<=371;
const field=(kind,unit,...tags)=>({kind,unit,tags});
const usd=(...tags)=>field('duration','USD',...tags);
const instant=(...tags)=>field('instant','USD',...tags);

// D&A is the combined cash-flow fact, not depreciation alone, amortization
// alone, impairment, or an adjusted management EBITDA. The current debt tag
// is comprehensive; long-term current maturities are not short-term loans.
export const QUALITY_INPUTS=Object.freeze({
  operatingIncome:usd('OperatingIncomeLoss'),
  // Nonproduction D&A is not necessarily the full cash-flow D&A total.
  da:usd('DepreciationDepletionAndAmortization'),
  pretax:usd('IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest'),
  tax:usd('IncomeTaxExpenseBenefit'),
  assets:instant('Assets'),
  liabilities:instant('Liabilities'),
  parentEquity:instant('StockholdersEquity'),
  totalEquity:instant('StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'),
  cash:instant('CashAndCashEquivalentsAtCarryingValue'),
  debtCurrent:instant('DebtCurrent'),
  debtMaturing:instant('LongTermDebtAndFinanceLeaseObligationsCurrent','LongTermDebtAndCapitalLeaseObligationsCurrent','LongTermDebtCurrent'),
  debtNoncurrent:instant('LongTermDebtAndFinanceLeaseObligationsNoncurrent','LongTermDebtAndCapitalLeaseObligations','LongTermDebtNoncurrent'),
  debtInclusive:instant('LongTermDebt'),
  shortBorrowing:instant('ShortTermBorrowings','ShortTermDebt','CommercialPaper','NotesPayableCurrent','LinesOfCreditCurrent','LoansPayableCurrent'),
  financeLeaseCurrent:instant('FinanceLeaseLiabilityCurrent','CapitalLeaseObligationsCurrent'),
  financeLeaseNoncurrent:instant('FinanceLeaseLiabilityNoncurrent','CapitalLeaseObligationsNoncurrent'),
  preferredValue:instant('PreferredStockValue','PreferredStockCarryingValue','PreferredStockLiquidationPreference','TemporaryEquityCarryingAmount'),
  preferredShares:field('instant','shares','PreferredStockSharesOutstanding'),
});
const EPS=field('duration','USD/shares','EarningsPerShareDiluted','EarningsPerShareBasicAndDiluted');
const NI=usd('NetIncomeLoss');
const REVENUE=usd('RevenueFromContractWithCustomerExcludingAssessedTax','Revenues','RevenueFromContractWithCustomerIncludingAssessedTax','RevenuesNetOfInterestExpense');
const specs={...QUALITY_INPUTS,eps:EPS,netIncome:NI,revenue:REVENUE};
const prefix='fiscal:quality:';
const ep='fiscal:eps:';
function validRow(r,s,today,oldest) {
  return annualForm.test(r.form||'')&&accession.test(r.accn||'')&&date(r.filed)&&date(r.end)&&
    r.filed<=today&&r.end<=r.filed&&r.end>=oldest&&number(r.val)&&
    (s.kind==='duration'?fullYear(r.start,r.end):r.start==null);
}
function read(doc,s,today,oldest) {
  const out=[];
  for(const tag of s.tags) {
    const rows=doc.facts?.['us-gaap']?.[tag]?.units?.[s.unit];
    if(!Array.isArray(rows))continue;
    for(const r of rows)if(validRow(r,s,today,oldest))out.push({...r,tag,kind:s.kind,unit:s.unit==='USD/shares'?'USD-per-shares':s.unit});
  }
  return out;
}
// Refuse ambiguous values within a tag/context. Multiple overlapping debt
// components must not be added, and the priority chain is not a sum.
function pick(rows,accn,end,start,tag=null) {
  const candidates=rows.filter(r=>r.accn===accn&&r.end===end&&(start==null||r.start===start)&&(!tag||r.tag===tag));
  if(!candidates.length)return null;
  const first=candidates[0];
  const same=candidates.filter(r=>r.tag===first.tag);
  return same.every(r=>r.val===first.val&&r.start===first.start&&r.filed===first.filed)?first:null;
}
function latestFiling(rows,end) {
  const matching=rows.filter(r=>r.end===end).sort((a,b)=>b.filed.localeCompare(a.filed));
  if(!matching.length)return null;
  const first=matching[0];
  return matching.some(r=>r.filed===first.filed&&r.accn!==first.accn)?null:first;
}
const maxEnd=rows=>rows.reduce((a,r)=>r.end>a?r.end:a,'');
function uniqueEnd(rows) {return [...new Set(rows.map(r=>r.end))].sort().reverse();}

export function selectFiscalQualityFacts(doc,tickers,now,perShareTickers) {
  const today=now.toISOString().slice(0,10), oldest=new Date(+now-2400*DAY).toISOString().slice(0,10);
  if(!Array.isArray(tickers)||!tickers.length)return [];
  const by=Object.fromEntries(Object.entries(specs).map(([k,s])=>[k,read(doc,s,today,oldest)]));
  const out=[];
  const emit=(ticker,concept,r)=>{if(r)out.push({ticker,cik:Number(doc.cik),concept,taxonomy:'us-gaap',
    tag:r.tag,unit:r.unit,kind:r.kind,periodStart:r.start??null,periodEnd:r.end,
    fiscalLabel:null,val:r.val,accn:r.accn,frame:null,source:SRC});};
  const recentEnd=maxEnd([...by.operatingIncome,...by.revenue,...by.eps]);
  if(currentFiscalYearEnd(recentEnd,today)) {
    const anchor=latestFiling(by.operatingIncome,recentEnd);
    if(anchor) {
      const oi=pick(by.operatingIncome,anchor.accn,anchor.end,anchor.start);
      if(oi) {
        const startBalance=new Date(Date.parse(anchor.start)-DAY).toISOString().slice(0,10);
        for(const ticker of tickers)for(const [key,s] of Object.entries(QUALITY_INPUTS)) {
          if(s.kind==='duration')emit(ticker,prefix+key,pick(by[key],anchor.accn,anchor.end,anchor.start));
          else for(const end of [anchor.end,startBalance]) {
            // A conflict in any reported preferred claim is disqualifying. A
            // nonzero reported preferred share/equity amount is not ignored.
            let r=pick(by[key],anchor.accn,end,null);
            if(key==='shortBorrowing'&&r&&!['ShortTermBorrowings','ShortTermDebt'].includes(r.tag)) {
              const found=by[key].filter(x=>x.accn===anchor.accn&&x.end===end);
              if(found.some(x=>!near(x.val,r.val)))r=null;
            }
            if(key.startsWith('preferred')) {
              const found=by[key].filter(x=>x.accn===anchor.accn&&x.end===end);
              r=found.find(x=>x.val!==0)||r;
            }
            emit(ticker,prefix+key,r);
          }
        }
      }
    }
  }
  // Fiscal comparisons are never per-share evidence for an ADR or multi-class
  // mapping. A same-filing pair is retroactively split-adjusted under ASC 260.
  if(tickers.length!==1 || (perShareTickers&&!perShareTickers.has(tickers[0])))return out;
  const ticker=tickers[0], latestEnd=maxEnd([...by.eps,...by.revenue,...by.operatingIncome]);
  if(!currentFiscalYearEnd(latestEnd,today))return out;
  const annualEnds=uniqueEnd(by.eps).filter(end=>end<=latestEnd);
  if(annualEnds[0]!==latestEnd)return out;
  const anchor=latestFiling(by.eps,latestEnd);
  if(!anchor||!pick(by.eps,anchor.accn,anchor.end,anchor.start,anchor.tag))return out;
  emit(ticker,ep+'anchor',anchor);
  for(const end of annualEnds.slice(0,5)) {
    // A newer annual report can contain a better (restated and split-adjusted)
    // comparison. Use latest filing with both full periods and the SAME tag.
    const possible=by.eps.filter(r=>r.end===end).sort((a,b)=>b.filed.localeCompare(a.filed));
    let matched=false;
    for(const cur of possible) {
      const prevEnd=new Date(Date.parse(cur.start)-DAY).toISOString().slice(0,10);
      const nowEps=pick(by.eps,cur.accn,cur.end,cur.start,cur.tag);
      const prev=pick(by.eps,cur.accn,prevEnd,null,cur.tag);
      if(!nowEps||!prev||!adjacent(prev,nowEps))continue;
      // Do not fall back to an older profitable report after a restatement
      // into losses. Compare overlapping net-income values across links later.
      const ni=pick(by.netIncome,cur.accn,cur.end,cur.start);
      const priorNi=pick(by.netIncome,cur.accn,prev.end,prev.start);
      if(!positive(nowEps.val)||!positive(prev.val)||!ni||!priorNi||
          !positive(ni.val)||!positive(priorNi.val)||ni.val/nowEps.val<10000||priorNi.val/prev.val<10000)break;
      emit(ticker,ep+'current',nowEps);emit(ticker,ep+'previous',prev);
      emit(ticker,ep+'incomeCurrent',ni);emit(ticker,ep+'incomePrevious',priorNi);
      matched=true;break;
    }
    if(!matched)continue;
  }
  return out;
}
function normalized(f) {
  return {...f,start:f.period_start??f.periodStart,end:f.period_end??f.periodEnd};
}
function usable(f,s) {
  return f?.source===SRC&&f.taxonomy==='us-gaap'&&s.tags.includes(f.tag)&&
    f.unit===(s.unit==='USD/shares'?'USD-per-shares':s.unit)&&f.kind===s.kind&&
    accession.test(f.accn||'')&&number(f.val)&&date(f.end)&&
    (f.kind==='duration'?fullYear(f.start,f.end):f.start==null);
}
function exact(rows,concept,s,end,accn,start) {
  const found=rows.filter(f=>f.concept===concept&&f.end===end&&f.accn===accn&&
    (start==null||f.start===start));
  return found.length===1&&usable(found[0],s)?found[0]:null;
}
function balance(rows,anchor,end) {
  const get=k=>exact(rows,prefix+k,QUALITY_INPUTS[k],end,anchor.accn);
  const assets=get('assets')?.val, liabilities=get('liabilities')?.val, parent=get('parentEquity')?.val,
    total=get('totalEquity')?.val??parent, cash=get('cash')?.val;
  if(!positive(assets)||!nonneg(liabilities)||!number(parent)||!number(total)||!nonneg(cash)||
    !near(assets,liabilities+total)||total<parent-1||cash>assets)return null;
  const current=get('debtCurrent'), maturing=get('debtMaturing'), long=get('debtNoncurrent'),
    inclusive=get('debtInclusive'), short=get('shortBorrowing'), leaseC=get('financeLeaseCurrent'), leaseL=get('financeLeaseNoncurrent');
  // Current borrowing and current maturities are not intrinsically disjoint:
  // a face amount can include the other component (or contain a gross-vs-net
  // difference). Only exact, accession- and date-bound evidence authorizes a
  // sum, a deduplication, or an additional independently reported obligation.
  const reviewed=FISCAL_DEBT_EVIDENCE.find(x=>x.cik===Number(anchor.cik)&&x.accn===anchor.accn&&x.end===end);
  const match=(f,x)=>f&&Number(f.cik)===Number(anchor.cik)&&f.tag===x.tag&&f.val===x.value&&f.unit===x.unit;
  let c=current?.val;
  if(reviewed) {
    if(!match(short,reviewed.short)||!match(maturing,reviewed.maturity)||
      !nonneg(reviewed.current)||(current&&current.val!==reviewed.current))return null;
    c=reviewed.current;
    if(leaseC?.val>0&&!/LeaseObligations/.test(maturing.tag))return null;
  } else {
    if(!nonneg(c)) {
      if(!nonneg(maturing?.val)||!nonneg(short?.val))return null;
      // Fail closed for new or changed positive pairs; numerical inequality
      // (or equality) alone cannot prove different obligations.
      if(maturing.val>0&&short.val>0)return null;
      c=maturing.val+short.val;
      if(leaseC?.val>0&&!/LeaseObligations/.test(maturing.tag))return null;
    }
    if(nonneg(maturing?.val)&&c<maturing.val || nonneg(short?.val)&&c<short.val)return null;
    if(nonneg(maturing?.val)&&nonneg(short?.val)&&c+1<maturing.val+short.val)return null;
  }
  let l=long?.val;
  if(!nonneg(l)) {
    if(!nonneg(inclusive?.val)||!nonneg(maturing?.val)||inclusive.val<maturing.val)return null;
    l=inclusive.val-maturing.val;
  }
  if(reviewed?.noncurrent!==undefined&&(!long||Number(long.cik)!==Number(anchor.cik)||l!==reviewed.noncurrent))return null;
  if(leaseL?.val>0&&(!long||! /LeaseObligations/.test(long.tag)))return null;
  if(c+l>liabilities+Math.max(1,liabilities*0.0001))return null;
  const preferred=reviewed?.preferredClaim===true||[get('preferredValue'),get('preferredShares')].some(x=>x&&x.val!==0);
  const nci=total-parent;
  return {debt:c+l,capital:c+l+total-cash,evAdjustment:c+l+Math.max(0,nci)-cash,preferred};
}

export function deriveFiscalQuality(facts,asOf) {
  const rows=facts.map(normalized);
  const empty={ebitda:null,fiscalEvAdjustment:null,roic:null,capitalFiscalYearEnd:null,epsGrowth3y:null,epsGrowth5y:null,epsFiscalYearEnd:null};
  const result={...empty};
  const anchors=rows.filter(f=>f.concept===prefix+'operatingIncome').sort((a,b)=>b.end.localeCompare(a.end));
  const oi=anchors[0];
  const latestAnnualEnd=maxEnd(rows.filter(f=>['annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'].includes(f.concept)&&date(f.end)));
  if(usable(oi,QUALITY_INPUTS.operatingIncome)&&oi.end>=latestAnnualEnd&&currentFiscalYearEnd(oi.end,asOf)) {
    const get=k=>exact(rows,prefix+k,QUALITY_INPUTS[k],oi.end,oi.accn,oi.start);
    const da=get('da'), pretax=get('pretax'), tax=get('tax');
    const ending=balance(rows,oi,oi.end);
    const opening=balance(rows,oi,new Date(Date.parse(oi.start)-DAY).toISOString().slice(0,10));
    if(ending&&!ending.preferred&&nonneg(da?.val)&&positive(oi.val+da.val)) {
      result.ebitda=oi.val+da.val;result.fiscalEvAdjustment=ending.evAdjustment;
    }
    if(ending&&opening&&positive(ending.capital)&&positive(opening.capital)&&positive(pretax?.val)&&
      nonneg(tax?.val)&&tax.val<=pretax.val) {
      const roic=100*oi.val*(1-tax.val/pretax.val)/((ending.capital+opening.capital)/2);
      if(number(roic))result.roic=roic;
    }
    // Add only missing metrics, never replace an already-derived value.
    if(result.ebitda===null||result.roic===null){
      const recovered=reviewedRecovery(rows,oi,QUALITY_INPUTS,ending,opening);
      if(recovered){
        if(result.ebitda===null){result.ebitda=recovered.ebitda;result.fiscalEvAdjustment=recovered.adjustment;}
        if(result.roic===null&&recovered.roic!==null)result.roic=recovered.roic;
      }
    }
    if(result.roic===null)result.roic=recoverNoteScopeRoic(rows,oi);
    if(result.ebitda===null||result.roic===null){
      const cohort=reviewedCohortRecovery(rows,oi,QUALITY_INPUTS);
      if(cohort){
        if(result.roic===null)result.roic=cohort.roic;
        if(result.ebitda===null&&cohort.ebitda!==null){result.ebitda=cohort.ebitda;result.fiscalEvAdjustment=cohort.adjustment;}
      }
    }
    if(result.ebitda!==null||result.roic!==null)result.capitalFiscalYearEnd=oi.end;
  }
  const eps=rows.find(f=>f.concept===ep+'anchor');
  if(!usable(eps,EPS)||eps.end<latestAnnualEnd||!currentFiscalYearEnd(eps.end,asOf)||!positive(eps.val))return result;
  let end=eps.end, product=1, newerNI=null, newerStart=null, epsTag=eps.tag;
  for(let n=1;n<=5;n++) {
    const candidates=rows.filter(f=>f.concept===ep+'current'&&f.end===end);
    const cur=candidates.length===1?candidates[0]:null;
    if(!usable(cur,EPS)||!positive(cur.val)||cur.tag!==epsTag||(n===1&&(cur.accn!==eps.accn||cur.val!==eps.val||cur.start!==eps.start)))break;
    const prevEnd=new Date(Date.parse(cur.start)-DAY).toISOString().slice(0,10);
    const prev=exact(rows,ep+'previous',EPS,prevEnd,cur.accn);
    const ni=exact(rows,ep+'incomeCurrent',NI,end,cur.accn,cur.start);
    const priorNI=prev&&exact(rows,ep+'incomePrevious',NI,prevEnd,cur.accn,prev.start);
    if(!prev||!positive(prev.val)||prev.tag!==cur.tag||!adjacent(prev,cur)||!positive(ni?.val)||
      !positive(priorNI?.val)||ni.val/cur.val<10000||priorNI.val/prev.val<10000||
      (newerNI&&(!near(ni.val,newerNI)||newerStart!==cur.start)))break;
    product*=cur.val/prev.val;
    if(!positive(product))break;
    if(n===3||n===5) {result['epsGrowth'+n+'y']=100*(product**(1/n)-1);result.epsFiscalYearEnd=eps.end;}
    end=prev.end;newerNI=priorNI.val;newerStart=prev.start;
  }
  return result;
}

// Use the completed licensed close and authorized issuer (not per-class) cap.
export function fiscalEvEbitda({marketCap,price,assetType,source,ebitda,adjustment,fiscalYearEnd,asOf}) {
  if(assetType!=='Stock'||source!=='sec'||!positive(marketCap)||!positive(price)||
    !positive(ebitda)||!number(adjustment)||!currentFiscalYearEnd(fiscalYearEnd,asOf))return null;
  const value=(marketCap+adjustment)/ebitda;
  return positive(value)?value:null;
}
export function operatingCompany(sic) {
  const n=typeof sic==='string'&&/^[0-9]{4}$/.test(sic)?Number(sic):sic;
  return Number.isInteger(n)&&n>=100&&n<=9999&&!(n>=6000&&n<=6799);
}

// Neon HTTP caps each response at 64 MiB. Bound by unique ticker and reuse
// the existing ticker index, rather than re-reading the whole fact table or
// issuing one request per issuer. At 500 symbols even dense histories fit.
export function fiscalTickerBatches(tickers,size=500) {
  if(!Number.isInteger(size)||size<1||size>500)throw new Error('Invalid fiscal fact batch size');
  const unique=[...new Set(tickers)].filter(t=>typeof t==='string'&&t.length);
  const batches=[];
  for(let i=0;i<unique.length;i+=size)batches.push(unique.slice(i,i+size));
  return batches;
}


