#!/usr/bin/env python3
"""One bounded, read-only source evidence batch. Explicit total debt corroborated
by disjoint, reconciled face components; complete cash-flow D&A corroborated by
independent note amounts. No implied zero, estimated or vendor-derived facts.
Machine candidates are not publication authority; the runtime source/metric
gate and note scope review are separate. Both XML formats supported."""
import concurrent.futures as pool, hashlib, importlib.util, json, re, sys
from collections import Counter
from decimal import Decimal
from pathlib import Path
def load(name):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+'.py'))
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
c=load('issue41-cohort-proofs');e=c.exact;b=load('issue41-embedded-recovery')
GAAP=c.GAAP
BS_CURRENT={'DebtCurrent','ShortTermBorrowings','ShortTermDebt','CommercialPaper','NotesPayableCurrent','LinesOfCreditCurrent','LoansPayableCurrent','LongTermDebtCurrent','LongTermDebtAndCapitalLeaseObligationsCurrent','LongTermDebtAndFinanceLeaseObligationsCurrent','FinanceLeaseLiabilityCurrent','CapitalLeaseObligationsCurrent'}
BS_LONG={'LongTermDebtNoncurrent','LongTermDebtAndCapitalLeaseObligations','LongTermDebtAndFinanceLeaseObligationsNoncurrent','FinanceLeaseLiabilityNoncurrent','CapitalLeaseObligationsNoncurrent'}
FINANCE_CURRENT={'FinanceLeaseLiabilityCurrent','CapitalLeaseObligationsCurrent'}
FINANCE_LONG={'FinanceLeaseLiabilityNoncurrent','CapitalLeaseObligationsNoncurrent'}
COMBINED_CURRENT={'LongTermDebtAndCapitalLeaseObligationsCurrent','LongTermDebtAndFinanceLeaseObligationsCurrent','DebtCurrent'}
COMBINED_LONG={'LongTermDebtAndCapitalLeaseObligations','LongTermDebtAndFinanceLeaseObligationsNoncurrent'}
LEASE_EXCLUDED={'OperatingLeaseLiabilityCurrent','OperatingLeaseLiabilityNoncurrent','OperatingLeaseLiability'}
CLAIM_TAGS={'PreferredStockValue','PreferredStockCarryingValue','PreferredStockLiquidationPreference','TemporaryEquityCarryingAmount','PreferredStockSharesOutstanding','PreferredStockSharesIssued'}
DA_DIRECT={'DepreciationDepletionAndAmortization','DepreciationAndAmortization'}
DA_COMPONENTS={'Depreciation','AmortizationOfIntangibleAssets'}
DA_EXCLUDED={'AmortizationOfFinancingCostsAndDiscounts','AmortizationOfDebtIssuanceCosts','AmortizationOfDebtDiscountPremium','AmortizationOfDebtDiscount','AmortizationOfFinancingCosts','OperatingLeaseRightOfUseAssetAmortizationExpense','AmortizationOfOperatingLeaseAssets'}
def integer(v):return v is not None and v==v.to_integral_value() and abs(v)<=2**53-1
def one(facts,tag,period):
    hits=[(k,f) for (k,p),f in facts.items() if p==period and GAAP.match(k) and e.local(k)==tag]
    if len(hits)!=1:return None
    k,f=hits[0]
    if not integer(f[0]):return None
    return {'concept':k,'tag':tag,'period':period,'value':int(f[0]),'contexts':f[2]}
def posfact(f):return f is not None and f['value']>=0
def listed(pre,role,concept):return any(concept in x for x in pre.get(role,{}))
def is_debt_note(role):
    s=role.rsplit('/',1)[-1].lower()
    return bool(re.search(r'debt|borrow|creditfacilit|financingarrangement|financingobligation',s)) and not any(x in s for x in ('balancesheet','cashflow','fairvalue','maturity','maturities','interestexpense','futurepayment','covenant','derivative'))
def proof_balance(facts,cal,pre,period):
    # Debt note totals can exclude inventory/vendor financing deliberately
    # classified as accounts payable. A positive balance in an independently
    # filed financing disclosure is an unresolved financing scope, even when
    # the face debt total reconciles perfectly. Require manual scope treatment.
    financing=re.compile(r'inventoryfinanc|supplierfinanc|vendorfinanc|floorplan|supplychainfinanc|reversefactor',re.I)
    for role,edges in pre.items():
        concepts={tag for pair in edges for tag in pair}
        if financing.search(role.rsplit('/',1)[-1]):
            if any(p==period and k in concepts and f[0]>0 for (k,p),f in facts.items()):
                return None,'separate_financing_disclosure_requires_scope_review'
        if any(p==period and financing.search(e.local(k)) and f[0]>0 for (k,p),f in facts.items()):
            return None,'separate_financing_fact_requires_scope_review'
    total=one(facts,'DebtAndCapitalLeaseObligations',period)
    if not posfact(total):return None,'no_explicit_standard_all_debt_total'
    note_roles=[role for role in pre if is_debt_note(role) and listed(pre,role,total['concept'])]
    if not note_roles:return None,'all_debt_total_not_in_debt_disclosure'
    results=[]
    for role,edges,presented in c.eligible_roles(cal,pre,'balance'):
        # Use current and noncurrent liabilities roots when explicitly
        # present; otherwise noncurrent items may be direct children of Liabilities.
        cur=[x for x in presented if GAAP.match(x) and e.local(x)=='LiabilitiesCurrent']
        long=[x for x in presented if GAAP.match(x) and e.local(x)=='LiabilitiesNoncurrent' and (x,period) in facts]
        if not long:long=[x for x in presented if GAAP.match(x) and e.local(x)=='Liabilities']
        if len(cur)!=1 or len(long)!=1:continue
        roots=(cur[0],long[0])
        subtotals=[e.reconcile(facts,edges,root,period) for root in roots]
        if any(x['status'] not in ('exact','within_reported_rounding') for x in subtotals):continue
        parts=[];bad=False
        for idx,root in enumerate(roots):
            allowed=BS_CURRENT if idx==0 else BS_LONG
            for (parent,child),w in edges.items():
                if parent!=root:continue
                tag=e.local(child)
                if tag in allowed and GAAP.match(child):
                    f=one(facts,tag,period)
                    if w not in ('1','1.0') or child not in presented or not posfact(f):
                        bad=True;break
                    parts.append({**f,'classification':'current' if idx==0 else 'noncurrent'})
                elif tag not in LEASE_EXCLUDED and e.DEBT.search(tag):
                    # Unknown or extension borrowing/lease liability: never
                    # silently omit, even if the rest of the total reconciles.
                    bad=True;break
            if bad:break
        if bad or not any(x['classification']=='current' for x in parts) or not any(x['classification']=='noncurrent' for x in parts):continue
        tags={x['tag'] for x in parts}
        if len(tags)!=len(parts):continue
        if len(tags&COMBINED_CURRENT)>1 or len(tags&COMBINED_LONG)>1:continue
        if (tags&COMBINED_CURRENT and tags&FINANCE_CURRENT) or (tags&COMBINED_LONG and tags&FINANCE_LONG):continue
        if 'DebtCurrent' in tags and tags&(BS_CURRENT-{'DebtCurrent'}):continue
        if ('LongTermDebtCurrent' in tags and tags&COMBINED_CURRENT) or ('LongTermDebtNoncurrent' in tags and tags&COMBINED_LONG):continue
        # Independently reported total measures all short/long debt and leases.
        # No value or absence of an individual borrowing is interpreted as zero.
        if sum(x['value'] for x in parts)!=total['value']:continue
        for lease_tags,combined,standalone in [(FINANCE_CURRENT,COMBINED_CURRENT,FINANCE_CURRENT),(FINANCE_LONG,COMBINED_LONG,FINANCE_LONG)]:
            vals=[one(facts,t,period) for t in lease_tags];reported=[v for v in vals if v and v['value']>0]
            if reported and not(tags&combined or tags&standalone):bad=True
        if bad:continue
        results.append({'period':period,'total':total,'parts':parts,'balanceRole':role,'debtNoteRoles':note_roles,'liabilityReconciliation':subtotals})
    # A multi-role duplicate is permitted only if identical quantitative scope.
    identities={tuple(sorted((x['tag'],x['value'],x['classification']) for x in r['parts'])) for r in results}
    if len(identities)!=1:return None,'face_note_total_not_uniquely_reconciled'
    return results[0],None
def term_scope_lead(facts,cal,pre,period):
    """Research only: corroborate term debt subtotal, retain other obligations.
    Never equate term debt with total debt or infer zero from omission."""
    term=[one(facts,t,period) for t in ('LongTermDebtCurrent','LongTermDebtNoncurrent','LongTermDebt')]
    if not all(posfact(f) for f in term) or term[0]['value']+term[1]['value']!=term[2]['value']:return None
    notes=[r for r in pre if is_debt_note(r) and listed(pre,r,term[2]['concept'])]
    if not notes:return None
    for role,edges,presented in c.eligible_roles(cal,pre,'balance'):
        roots=[]
        for tag,part in [('LiabilitiesCurrent',term[0]),('LiabilitiesNoncurrent',term[1])]:
            names=[k for k in presented if GAAP.match(k) and e.local(k)==tag and (k,period) in facts]
            if tag=='LiabilitiesNoncurrent' and not names:names=[k for k in presented if GAAP.match(k) and e.local(k)=='Liabilities' and (k,period) in facts]
            if len(names)!=1 or edges.get((names[0],part['concept'])) not in ('1','1.0'):break
            rec=e.reconcile(facts,edges,names[0],period)
            if rec['status'] not in ('exact','within_reported_rounding'):break
            roots.append(rec)
        if len(roots)!=2:continue
        other=[]
        for (k,p),f in facts.items():
            if p!=period or k in {x['concept'] for x in term}:continue
            tag=e.local(k)
            if not (tag in BS_CURRENT|BS_LONG or e.DEBT.search(tag) or re.search(r'inventoryfinanc|supplierfinanc|vendorfinanc|floorplan|supplychainfinanc|reversefactor',tag,re.I)):continue
            if tag in LEASE_EXCLUDED:continue
            other.append({'concept':k,'tag':tag,'value':str(f[0]),'contexts':f[2],'roles':[r for r in pre if listed(pre,r,k)][:12]})
        return {'period':period,'termDebtComponents':term,'balanceRole':role,'debtNoteRoles':notes,'liabilityReconciliation':roots,'otherReportedObligations':other,'scopePending':True}
    return None
def proof_da(facts,cal,pre):
    period='annual'; results=[]
    for role,edges,presented in c.eligible_roles(cal,pre,'cashflow'):
        for root in {p for p,ch in edges if GAAP.match(p) and e.local(p) in e.CF_ROOT}:
            rec=e.reconcile(facts,edges,root,period)
            if rec['status'] not in ('exact','within_reported_rounding'):continue
            parts=[];excluded=[];bad=False
            for (parent,child),w in edges.items():
                if parent!=root or not e.DA.search(e.local(child)):continue
                tag=e.local(child)
                if not GAAP.match(child) or tag not in DA_DIRECT|DA_COMPONENTS|DA_EXCLUDED:bad=True;break
                f=one(facts,tag,period)
                if not posfact(f) or w not in ('1','1.0') or child not in presented:bad=True;break
                (excluded if tag in DA_EXCLUDED else parts).append(f)
            if bad:continue
            tags={x['tag'] for x in parts}
            if len(parts)!=len(tags):continue
            if len(parts)==1 and tags=={'DepreciationDepletionAndAmortization'}:
                # Standard combined fact in complete primary operating cash
                # flow; not a lexical guess or a sum of potentially overlapping aliases.
                results.append({'role':role,'parts':parts,'excluded':excluded,'value':parts[0]['value'],'reconciliation':rec,'method':'standard_combined'})
                continue
            # Alternate D&A tag or separated components need independent
            # non-dimensional statement/note corroboration of the same amount.
            pairs=[one(facts,t,period) for t in DA_COMPONENTS]
            note_roles=[]
            for f in pairs:
                if not posfact(f):break
                roles=[r for r in pre if r!=role and ('depreciat' in r.lower() or 'property' in r.lower() or 'intangible' in r.lower() or 'amorti' in r.lower()) and listed(pre,r,f['concept'])]
                if not roles:break
                note_roles.append(roles)
            if len(note_roles)!=2:continue
            total=sum(f['value'] for f in pairs)
            if (len(parts)==1 and tags=={'DepreciationAndAmortization'} or tags==DA_COMPONENTS) and sum(f['value'] for f in parts)==total:
                results.append({'role':role,'parts':parts,'excluded':excluded,'value':total,'noteComponents':pairs,'noteRoles':note_roles,'reconciliation':rec,'method':'independent_note_components'})
    # A reported cash-flow addback may include financing fee amortization
    # classified as interest expense on the income statement (e.g. NCLH).
    # If an independently presented operating D&A line differs, refuse.
    income_lines=[]
    for role,edges in pre.items():
        tail=role.rsplit('/',1)[-1].lower()
        if not re.search(r'statement.*(?:income|operations|earnings|profit|loss)',tail) or re.search(r'detail|segment|schedule|note|disclos|parenthetical',tail):continue
        for tag in DA_DIRECT:
            f=one(facts,tag,period)
            if f and listed(pre,role,f['concept']):income_lines.append(f)
    if income_lines:
        results=[r for r in results if all(f['value']==r['value'] for f in income_lines)]
    ids={(r['value'],tuple(sorted(x['tag'] for x in r['parts']))) for r in results}
    if len(ids)!=1:return None,'no_unique_corroborated_complete_da'
    return results[0],None
def source_facts(facts):
    # Compact raw audit rows; no fabrication or tag renaming.
    tags={'Assets','Liabilities','LiabilitiesCurrent','LiabilitiesNoncurrent','StockholdersEquity','StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest','CashAndCashEquivalentsAtCarryingValue','OperatingIncomeLoss','IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest','IncomeTaxExpenseBenefit','LongTermDebt','DebtAndCapitalLeaseObligations'}|BS_CURRENT|BS_LONG|CLAIM_TAGS|DA_DIRECT|DA_COMPONENTS
    return [f for period in ('annual','closing','opening') for t in sorted(tags) if (f:=one(facts,t,period)) is not None]
def preferred_zero(xml,cik,end):
    """Explicit preferred shares outstanding/issued zero in the exact entity
    and instant context. A missing tag is never a zero preferred claim."""
    root,ns=e.parse(xml);q=e.Q;validctx=set();seen=set();duplicate=set()
    for ctx in root.findall(q(e.X,'context')):
        cid=ctx.get('id')
        if not cid or cid in seen:duplicate.add(cid)
        seen.add(cid)
        ent=ctx.find(q(e.X,'entity'));p=ctx.find(q(e.X,'period'))
        if ent is None or p is None or ent.find(q(e.X,'segment')) is not None or ctx.find(q(e.X,'scenario')) is not None:continue
        ident=ent.find(q(e.X,'identifier'))
        if ident is not None and ident.get('scheme')=='http://www.sec.gov/CIK' and (ident.text or '').isdigit() and int(ident.text)==cik and len(p)==1 and p.findtext(q(e.X,'instant'))==end:
            validctx.add(ctx.get('id'))
    validctx-=duplicate
    units=set();seen=set();duplicate=set()
    for u in root.findall(q(e.X,'unit')):
        uid=u.get('id')
        if not uid or uid in seen:duplicate.add(uid)
        seen.add(uid)
        measure=u.findtext(q(e.X,'measure')) or '';prefix,sep,local=measure.partition(':')
        if len(u)==1 and sep and ns.get(prefix)==e.X and local=='shares':units.add(u.get('id'))
    units-=duplicate
    candidates=[]
    for f in root:
        if GAAP.match(f.tag) and e.local(f.tag) in {'PreferredStockSharesOutstanding','PreferredStockSharesIssued'} and f.get('contextRef') in validctx and f.get('unitRef') in units:
            try:
                v=Decimal(f.text or '')
                if not v.is_finite() or v!=0:return None
            except Exception:return None
            candidates.append({'concept':f.tag,'context':f.get('contextRef'),'id':f.get('id'),'value':0})
    return candidates or None
def work(t):
    try:
        if not re.fullmatch(r'\d{10}-\d{2}-\d{6}',t['accn']) or not t['cik']>0:raise ValueError('invalid identity')
        base=f"https://www.sec.gov/Archives/edgar/data/{t['cik']}/{t['accn'].replace('-','')}/"
        docs={}
        if 'files' not in t:
            base,names,raws,method=b.select_files(t)
            docs=dict(zip(names,raws))
            order=[names[0],names[2],names[3],names[1]] if method=='instance_schema_linked_external' else list(names)
            t={**t,'files':[(n,hashlib.sha256(docs[n]).hexdigest()) for n in order]}
        for n,h in t['files']:
            if n in docs:continue
            if not c.SAFE_FILE.fullmatch(n):raise ValueError('unsafe source name')
            raw=c.fetch(base+n)
            if hashlib.sha256(raw).hexdigest()!=h:raise ValueError('source hash mismatch')
            docs[n]=raw
        names=[n for n,h in t['files']]
        if len(names)<3:raise ValueError('insufficient linkbase sources')
        xml=docs[names[0]]
        facts,ns=e.extract(xml,t['cik'],t['start'],t['end'])
        cal=b.roles(docs[names[1]],ns,'calculationLink','calculationArc')
        pre=b.roles(docs[names[2]],ns,'presentationLink','presentationArc')
        if not cal or not pre:raise ValueError('missing authoritative linkbases')
        result={k:t[k] for k in ('ticker','cik','accn','start','end','opening','group')}
        result['sources']=[{'url':base+n,'sha256':h} for n,h in t['files']]
        result['packets']={};result['withheld']={}
        for period in ('closing','opening'):
            p,why=proof_balance(facts,cal,pre,period)
            if p:result['packets'][period]=p
            else:result['withheld'][period]=why
        p,why=proof_da(facts,cal,pre)
        if p:result['packets']['annualDA']=p
        else:result['withheld']['annualDA']=why
        result['termScopeLeads']=[lead for period in ('closing','opening') if period not in result['packets'] and (lead:=term_scope_lead(facts,cal,pre,period)) is not None]
        result['preferredZero']=preferred_zero(xml,t['cik'],t['end'])
        result['facts']=source_facts(facts)
        # Retain the explicit note candidates for efficient human scope review,
        # even if machine gates fail; don't turn them into zero or ratios.
        if not result['packets']:
            result['notes']=[{'period':p,'tag':e.local(k),'value':str(f[0]),'roles':[r for r in pre if is_debt_note(r) and listed(pre,r,k)][:3]} for (k,p),f in facts.items() if p!='annual' and e.local(k) in {'DebtAndCapitalLeaseObligations','LongTermDebt','DebtCurrent','FinanceLeaseLiabilityCurrent','FinanceLeaseLiabilityNoncurrent'}]
        return result
    except Exception as exc:return {**{k:t[k] for k in ('ticker','cik','accn','start','end','opening','group')},'error':str(exc)[:250]}
def main():
    seeds=[x for f in sorted(Path(__file__).with_name('research').glob('issue41-scalable-seed-*.json')) for x in json.loads(f.read_text())]
    inv=json.loads(Path(sys.argv[1]).read_text())
    live={(x['ticker'],x['cik'],x['accn'],x['start'],x['end']) for x in inv['targets']}
    targets=[t for t in seeds if (t['ticker'],t['cik'],t['accn'],t['start'],t['end']) in live and t['ticker']!='DMC']
    if '--next' in sys.argv:
        prior={(t['ticker'],t['accn']) for t in seeds}
        # First unreviewed cohort by authorized capitalization, including
        # ROIC-only names with no capitalization after the EV+ROIC cohort.
        candidates=[{**t,'group':'marketwide-unreviewed'} for t in inv['targets'] if (t['ticker'],t['accn']) not in prior and t['ticker']!='DMC']
        targets=sorted(candidates,key=lambda t:(-(t.get('marketCap') or 0),t['ticker']))[:100]
    print('SCALE_BEGIN '+json.dumps({'seed':len(seeds),'current_targets':len(targets),'excluded_changed_or_ineligible':len(seeds)-len(targets)}),flush=True)
    result=[]
    with pool.ThreadPoolExecutor(max_workers=5) as executor:
        futures=[executor.submit(work,t) for t in targets]
        for f in pool.as_completed(futures):
            r=f.result();result.append(r)
            if r.get('packets',{}).get('closing') and r.get('packets',{}).get('opening') or r.get('packets',{}).get('annualDA'):
                print('SCALE_SOURCE_EVIDENCE '+json.dumps({'ticker':r['ticker'],'proofs':{k:v['total']['value'] if k in ('closing','opening') else v['value'] for k,v in r['packets'].items()},'explicitPreferredZero':bool(r.get('preferredZero'))}),flush=True)
            if len(result)%25==0:print('SCALE_PROGRESS '+str(len(result)),flush=True)
    result.sort(key=lambda x:x['ticker'])
    count=Counter(k for r in result for k in r.get('packets',{}))
    print('SCALE_END '+json.dumps({'processed':len(result),'parsed':sum('error' not in r for r in result),'proofCounts':count,'bothDebtDates':sum('closing' in r.get('packets',{}) and 'opening' in r.get('packets',{}) for r in result),'errors':dict(Counter(r['error'] for r in result if 'error' in r)),'published':0}),flush=True)
    Path(sys.argv[2]).write_text(json.dumps(result,separators=(',',':')))
if __name__=='__main__':main()
