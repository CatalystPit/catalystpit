#!/usr/bin/env python3
"""Re-fetch five reviewed annual filings, preserve actual source taxonomy.
No new derived standard facts. Checked total from cash-flow line and independently
reviewed exact note/income-statement reconciliation. Fail if source changed."""
import hashlib, importlib.util, json, sys
from pathlib import Path
from decimal import Decimal
spec=importlib.util.spec_from_file_location('cohort',Path(__file__).with_name('issue41-cohort-proofs.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
e=c.exact
def verify(p):
    r=p['review']
    if not r['components'] or any(type(x)!=int or x<0 for x in r['components']) or sum(r['components'])!=r['total']:raise ValueError('independent note arithmetic conflict')
    base=f"https://www.sec.gov/Archives/edgar/data/{p['cik']}/{p['accn'].replace('-','')}/"
    if not p['filing'].startswith(base) or len(p['provenance'])!=3:raise ValueError('filing identity mismatch')
    docs=[]
    for f in p['provenance']:
        if not f['url'].startswith(base):raise ValueError('source outside original filing')
        raw=c.fetch(f['url'])
        if hashlib.sha256(raw).hexdigest()!=f['sha256']:raise ValueError('SEC source changed; re-review required')
        docs.append(raw)
    facts,ns=e.extract(docs[0],p['cik'],p['start'],p['end']);cal=e.linkroles(docs[1],ns,'calculationLink','calculationArc');pre=e.linkroles(docs[2],ns,'presentationLink','presentationArc')
    proofs=[]
    for role,edges,presented in c.eligible_roles(cal,pre,'cashflow'):
        for (parent,child),weight in edges.items():
            if e.local(parent) not in e.CF_ROOT or not c.GAAP.match(parent) or e.local(child)!=r['tag'] or parent not in presented or child not in presented or weight not in ('1','1.0'):continue
            f=facts.get((child,'annual'))
            if not f or f[0]!=Decimal(r['total']) or sorted(f[2])!=sorted(tuple(x) for x in p['previousSourceFact']['contexts']):continue
            rec=e.reconcile(facts,edges,parent,'annual')
            if rec['status'] not in ('exact','within_reported_rounding'):continue
            # Other D&A lines are only permitted when independently identified
            # as financing amortization, separately excluded from EBITDA.
            others=[b for (a,b) in edges if a==parent and b!=child and e.DA.search(e.local(b))]
            if others:
                if len(others)!=1 or e.local(others[0])!='AmortizationOfFinancingCostsAndDiscounts' or facts.get((others[0],'annual'),(None,))[0]!=Decimal(r.get('excludedFinancingAmortization',-1)):continue
            proofs.append({'role':role,'concept':child,'value':r['total'],'contexts':f[2],'check':rec})
    if len(proofs)!=1:raise ValueError('no unique reconciled primary cash-flow D&A line')
    # Direct filed USD values with exact non-dimensional scope, used only
    # to corroborate already-stored CompanyFacts. No inferred missing value.
    raw=[{'period':period,'concept':concept,'tag':e.local(concept),'value':int(f[0]),'contexts':f[2]} for (concept,period),f in facts.items() if c.GAAP.match(concept) and f[0]==f[0].to_integral_value() and abs(f[0])<=2**53-1]
    return {**p,'proof':proofs[0],'exactStandardFacts':raw}
def main():
    packets=json.loads(Path(sys.argv[1]).read_text());out=[]
    for p in packets:
        try:
            r=verify(p);out.append(r);print('ISSUE41_DA_SOURCE_VERIFIED '+json.dumps({'ticker':p['ticker'],'tag':r['proof']['concept'],'da':r['proof']['value'],'cashFlow':r['proof']['check']['status']}),flush=True)
        except Exception as exc:print('ISSUE41_DA_SOURCE_REJECTED '+json.dumps({'ticker':p['ticker'],'reason':str(exc)}),flush=True)
    Path(sys.argv[2]).write_text(json.dumps(out,separators=(',',':')))
    print('ISSUE41_DA_SOURCE_TOTAL '+json.dumps({'reviewed':len(packets),'verified':len(out),'published':0}))
if __name__=='__main__':main()
