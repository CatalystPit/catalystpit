#!/usr/bin/env python3
"""Exact-source recovery candidates for the three highest-priority blocker cohorts.

Only explicit monetary US GAAP facts in a reconciled primary statement qualify.
No zero inferred from absence, no lexical extension mapping, no synthetic filing facts.
Filing-level debt scope and D&A completeness still require review before publication.
"""
import concurrent.futures as pool
import hashlib, importlib.util, json, re, sys, threading, time
from collections import Counter
from decimal import Decimal
from pathlib import Path

spec=importlib.util.spec_from_file_location('exact',Path(__file__).with_name('issue41-exact-filing-pilot.py'))
exact=importlib.util.module_from_spec(spec);spec.loader.exec_module(exact)
EV_DEBT={'closing.current_debt_and_short_borrowing_missing_or_invalid'}
ROIC_DEBT=EV_DEBT|{'opening.current_debt_and_short_borrowing_missing_or_invalid'}
EV_DA={'full_da_missing_or_invalid'}
GAAP=re.compile(r'^\{http://fasb\.org/us-gaap/\d{4}\}')
SAFE_FILE=re.compile(r'^[a-zA-Z0-9][a-zA-Z0-9_.-]*$')
START_LOCK=threading.Lock();NEXT_START=0.0

def cohorts(t):
    return [name for name,key,reasons in [('ev-debt','ev',EV_DEBT),('roic-debt','roic',ROIC_DEBT),('ev-da','ev',EV_DA)] if set(t[key])==reasons]

def fetch(url):
    global NEXT_START
    # One process-wide SEC pacing limit; even with workers, < 5 requests/sec.
    with START_LOCK:
        delay=max(0,NEXT_START-time.monotonic())
        if delay:time.sleep(delay)
        NEXT_START=time.monotonic()+0.25
    return exact.fetch(url)

def directory(t):
    cik=t['cik'];accn=t['accn']
    if type(cik)!=int or cik<1 or not re.fullmatch(r'\d{10}-\d{2}-\d{6}',accn):raise ValueError('bad identity')
    base=f'https://www.sec.gov/Archives/edgar/data/{cik}/{accn.replace("-","")}/'
    data=json.loads(fetch(base+'index.json'))
    if data['directory']['name'].rstrip('/')!=f'/Archives/edgar/data/{cik}/{accn.replace("-","")}':raise ValueError('wrong SEC filing directory')
    names={x['name'] for x in data['directory']['item'] if SAFE_FILE.fullmatch(x['name'])}
    # Require one unambiguous extracted instance with matching CAL/PRE.
    triples=[(n,n[:-8]+'_cal.xml',n[:-8]+'_pre.xml') for n in names if n.endswith('_htm.xml') and n[:-8]+'_cal.xml' in names and n[:-8]+'_pre.xml' in names]
    if len(triples)!=1:raise ValueError('no unique matching instance/CAL/PRE')
    return base,triples[0]

def eligible_roles(cal,pre,category):
    for role,edges in cal.items():
        if role not in pre:continue
        tail=role.rsplit('/',1)[-1].lower()
        if any(x in tail for x in ('detail','schedule','parenthetical','disclosure','supplement')):continue
        if category=='balance' and not ('balancesheet' in tail or 'financialposition' in tail):continue
        if category=='cashflow' and 'cashflow' not in tail:continue
        yield role,edges,{x for e in pre[role] for x in e}

def fact_proof(facts,cal,pre,period,category,names):
    out=[]
    roots={'LiabilitiesCurrent'} if category=='balance' else exact.CF_ROOT
    for role,edges,presented in eligible_roles(cal,pre,category):
        for (parent,child),weight in edges.items():
            if child not in presented or parent not in presented or exact.local(parent) not in roots or not GAAP.match(parent) or not GAAP.match(child) or exact.local(child) not in names or weight not in ('1','1.0'):continue
            f=facts.get((child,period))
            if not f or f[0]<0 or f[0]!=f[0].to_integral_value() or abs(f[0])>2**53-1:continue
            rec=exact.reconcile(facts,edges,parent,period)
            if rec['status']!='exact':continue
            # A second depreciation/amortization line could indicate that the
            # combined tag is a subset. Refuse; leave its scope to a reviewer.
            if category=='cashflow' and any(a==parent and b!=child and exact.DA.search(exact.local(b)) for (a,b) in edges):continue
            out.append({'period':period,'tag':exact.local(child),'concept':child,'value':int(f[0]),'contexts':f[2],'role':role,'parent':parent,'reconciliation':rec})
    # Overlapping aliases or statement roles never get summed.
    if len({(x['concept'],x['value']) for x in out})!=1:return None
    return out[0] if out else None

def review_leads(facts,cal,pre,period,category):
    found={}
    pattern=exact.DEBT if category=='balance' else exact.DA
    for role,edges,presented in eligible_roles(cal,pre,category):
        for (concept,when),f in facts.items():
            if when==period and concept in presented and pattern.search(exact.local(concept)):
                found[concept]={'tag':exact.local(concept),'value':str(f[0]),'contexts':f[2]}
    # Separate primary-statement observations, not recovered inputs.
    return list(sorted(found.values(),key=lambda v:v['tag']))[:25]

def analyze(t,base,files,docs):
    facts,ns=exact.extract(docs[0],t['cik'],t['start'],t['end'])
    cal=exact.linkroles(docs[1],ns,'calculationLink','calculationArc')
    pre=exact.linkroles(docs[2],ns,'presentationLink','presentationArc')
    result={**t,'cohorts':cohorts(t),'provenance':[{'url':base+n,'sha256':hashlib.sha256(d).hexdigest()} for n,d in zip(files,docs)],'proofs':{},'reviewLeads':{}}
    if 'ev-da' in result['cohorts']:
        p=fact_proof(facts,cal,pre,'annual','cashflow',{'DepreciationDepletionAndAmortization'})
        if p:result['proofs']['annual.da']=p
        result['reviewLeads']['annual']=review_leads(facts,cal,pre,'annual','cashflow')
    for period in ('closing','opening'):
        if period=='opening' and 'roic-debt' not in result['cohorts']:continue
        if period=='closing' and not any(x.endswith('debt') for x in result['cohorts']):continue
        p=fact_proof(facts,cal,pre,period,'balance',{'DebtCurrent'})
        if p:result['proofs'][period+'.debtCurrent']=p
        else:
            p=fact_proof(facts,cal,pre,period,'balance',{'ShortTermBorrowings','ShortTermDebt'})
            if p:result['proofs'][period+'.shortBorrowing']=p
        result['reviewLeads'][period]=review_leads(facts,cal,pre,period,'balance')
    return result

def work(t):
    try:
        base,files=directory(t)
        docs=[fetch(base+f) for f in files]
        return analyze(t,base,files,docs)
    except Exception as exc:return {**t,'cohorts':cohorts(t),'error':str(exc)[:220]}

def main():
    targets=json.loads(Path(sys.argv[1]).read_text())
    targets=sorted((t for t in targets if cohorts(t)),key=lambda t:(0 if 'ev-da' in cohorts(t) else 1,t['ticker']))
    if len({t['ticker'] for t in targets})!=len(targets):raise ValueError('nonunique ticker cohort')
    results=[];counts=Counter(c for t in targets for c in cohorts(t))
    print('ISSUE41_COHORT_BEGIN '+json.dumps({'stocks':len(targets),'metricCohorts':counts}),flush=True)
    # Cache by filing identity, dates and cohort requirements; do not merge
    # distinct ticker-eligibility data. Requests are globally paced.
    grouped={}
    for t in targets:grouped.setdefault((t['cik'],t['accn'],t['start'],t['end'],tuple(cohorts(t))),[]).append(t)
    with pool.ThreadPoolExecutor(max_workers=5) as p:
        futures={p.submit(work,v[0]):v for v in grouped.values()}
        for f in pool.as_completed(futures):
            source=f.result()
            for t in futures[f]:
                r={**source,**t};results.append(r)
                # Compact results accessible without the artifact. Only real
                # direct evidence candidates go to the projection step.
                if r.get('proofs'):print('ISSUE41_DIRECT_PROOF '+json.dumps({'ticker':r['ticker'],'accn':r['accn'],'proofs':{k:{a:v[a] for a in ('tag','value','contexts')} for k,v in r['proofs'].items()}}),flush=True)
            if len(results)%20==0:print('ISSUE41_COHORT_PROGRESS '+str(len(results)),flush=True)
    results.sort(key=lambda r:r['ticker'])
    Path(sys.argv[2]).write_text(json.dumps(results,separators=(',',':')))
    errors=Counter(r['error'] for r in results if 'error'in r)
    print('ISSUE41_COHORT_END '+json.dumps({'stocks':len(results),'parsed':sum('error'not in r for r in results),'errors':errors,'explicitProofStocks':sum(bool(r.get('proofs')) for r in results),'leadStocks':sum(any(r.get('reviewLeads',{}).values()) for r in results),'published':0}),flush=True)
if __name__=='__main__':main()
