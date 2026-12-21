#!/usr/bin/env python3
"""Re-fetch exact source for reviewed exhaustive debt notes and both dates."""
import hashlib, importlib.util, json, sys
from pathlib import Path
from decimal import Decimal
spec=importlib.util.spec_from_file_location('cohort',Path(__file__).with_name('issue41-cohort-proofs.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
e=c.exact
def verify(p):
    base=f"https://www.sec.gov/Archives/edgar/data/{p['cik']}/{p['accn'].replace('-','')}/"
    if not p['filing'].startswith(base) or len(p['provenance'])!=3:raise ValueError('filing identity mismatch')
    docs=[]
    for f in p['provenance']:
        if not f['url'].startswith(base):raise ValueError('source outside accession')
        raw=c.fetch(f['url'])
        if hashlib.sha256(raw).hexdigest()!=f['sha256']:raise ValueError('source changed')
        docs.append(raw)
    facts,ns=e.extract(docs[0],p['cik'],p['start'],p['end']);cal=e.linkroles(docs[1],ns,'calculationLink','calculationArc');pre=e.linkroles(docs[2],ns,'presentationLink','presentationArc')
    proofs={}
    for period in ('closing','opening'):
        n=p['review'][period]
        if not n['parts'] or any(type(x)!=int or x<0 for x in n['parts']) or any(type(x)!=int or x>0 for x in n['adjustments']) or sum(n['parts'])+sum(n['adjustments'])!=n['total'] or n['total']!=n['current']+n['noncurrent'] or not 0<=n['leases']<=n['total']:raise ValueError('exhaustive note carrying debt arithmetic mismatch')
        for tag,key,roots in [('LongTermDebtAndCapitalLeaseObligationsCurrent','current',{'LiabilitiesCurrent'}),('LongTermDebtAndCapitalLeaseObligations','noncurrent',{'Liabilities','LiabilitiesNoncurrent'})]:
            found=[]
            for role,edges,presented in c.eligible_roles(cal,pre,'balance'):
                for (parent,child),w in edges.items():
                    if e.local(parent) not in roots or not c.GAAP.match(parent) or not c.GAAP.match(child) or e.local(child)!=tag or w not in ('1','1.0') or parent not in presented or child not in presented:continue
                    f=facts.get((child,period))
                    if not f or f[0]!=Decimal(n[key]):continue
                    rec=e.reconcile(facts,edges,parent,period)
                    if rec['status'] not in ('exact','within_reported_rounding'):continue
                    found.append({'role':role,'concept':child,'value':n[key],'contexts':f[2],'check':rec})
            if len(found)!=1:raise ValueError('no unique reconciled carrying debt face fact '+period+' '+key)
            proofs[period+'.'+key]=found[0]
    raw=[{'period':period,'concept':concept,'tag':e.local(concept),'value':int(f[0]),'contexts':f[2]} for (concept,period),f in facts.items() if c.GAAP.match(concept) and f[0]==f[0].to_integral_value() and abs(f[0])<=2**53-1]
    return {**p,'proofs':proofs,'exactStandardFacts':raw}
def main():
    packets=json.loads(Path(sys.argv[1]).read_text());out=[]
    for p in packets:
        try:
            r=verify(p);out.append(r);print('ISSUE41_DEBT_SOURCE_VERIFIED '+json.dumps({'ticker':p['ticker'],'currentAndLong':{k:v['value'] for k,v in r['proofs'].items()}}),flush=True)
        except Exception as exc:print('ISSUE41_DEBT_SOURCE_REJECTED '+json.dumps({'ticker':p['ticker'],'reason':str(exc)}),flush=True)
    Path(sys.argv[2]).write_text(json.dumps(out,separators=(',',':')))
    print('ISSUE41_DEBT_SOURCE_TOTAL '+json.dumps({'reviewed':len(packets),'verified':len(out),'published':0}))
if __name__=='__main__':main()
