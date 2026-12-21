#!/usr/bin/env python3
"""Investigate only 36 identified live ratio overlap-risk filers.

Two independently tagged, positive, distinct sibling face lines under the
same reconciled current-liability subtotal establish addition can be valid for
those components. Everything else requires review; never infer debt zero.
Use alternate instance/linkbase naming only if the directory is unambiguous.
"""
import concurrent.futures, hashlib, importlib.util, json, re, sys
from collections import Counter,defaultdict
from datetime import date
from pathlib import Path
from decimal import Decimal
spec=importlib.util.spec_from_file_location('cohort',Path(__file__).with_name('issue41-cohort-proofs.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c);e=c.exact
def directory(t):
    cik=t['cik'];accn=t['accn']
    if type(cik)!=int or cik<1 or not re.fullmatch(r'\d{10}-\d{2}-\d{6}',accn):raise ValueError('invalid source identity')
    base=f'https://www.sec.gov/Archives/edgar/data/{cik}/{accn.replace("-","")}/'
    data=json.loads(c.fetch(base+'index.json'))
    if data['directory']['name'].rstrip('/')!=f'/Archives/edgar/data/{cik}/{accn.replace("-","")}':raise ValueError('directory mismatch')
    names={x['name'] for x in data['directory']['item'] if c.SAFE_FILE.fullmatch(x['name'])}
    triples=[(n,n[:-8]+'_cal.xml',n[:-8]+'_pre.xml') for n in names if n.endswith('_htm.xml') and n[:-8]+'_cal.xml' in names and n[:-8]+'_pre.xml' in names]
    if len(triples)==1:return base,triples[0]
    instances=sorted(n for n in names if n.endswith('_htm.xml'))
    pairs=sorted((n,n[:-8]+'_pre.xml') for n in names if n.endswith('_cal.xml') and n[:-8]+'_pre.xml' in names)
    if len(instances)==len(pairs)==1:return base,(instances[0],*pairs[0])
    raise ValueError('ambiguous filed instance or linkbases')
def annual_dates(raw,cik):
    root,_=e.parse(raw)
    ends={f.text for f in root if e.local(f.tag)=='DocumentPeriodEndDate' and f.tag.startswith('{http://xbrl.sec.gov/dei/')}
    if len(ends)!=1:raise ValueError('ambiguous DEI fiscal end')
    end=next(iter(ends));date.fromisoformat(end)
    contexts={}
    for x in root.findall(e.Q(e.X,'context')):
        ent=x.find(e.Q(e.X,'entity'));p=x.find(e.Q(e.X,'period'))
        if ent is None or p is None or ent.find(e.Q(e.X,'segment')) is not None or x.find(e.Q(e.X,'scenario')) is not None:continue
        ident=ent.find(e.Q(e.X,'identifier'));start=p.findtext(e.Q(e.X,'startDate'));last=p.findtext(e.Q(e.X,'endDate'))
        if ident is None or not (ident.text or '').isdigit() or int(ident.text)!=cik or last!=end or not start:continue
        if 363<=(date.fromisoformat(end)-date.fromisoformat(start)).days<=370:contexts[x.get('id')]=start
    matches={contexts[f.get('contextRef')] for f in root if e.local(f.tag)=='OperatingIncomeLoss' and c.GAAP.match(f.tag) and f.get('contextRef') in contexts}
    if len(matches)!=1:raise ValueError('ambiguous annual anchor')
    return next(iter(matches)),end
def classify(t,facts,cal,pre):
    period=t['period'];expected=[t['short'],t['maturity']]
    roles=[]
    for role,edges,presented in c.eligible_roles(cal,pre,'balance'):
        for parent in {a for a,b in edges if e.local(a)=='LiabilitiesCurrent' and c.GAAP.match(a) and a in presented}:
            rec=e.reconcile(facts,edges,parent,period)
            if rec['status'] not in ('exact','within_reported_rounding'):continue
            face=[]
            for x in expected:
                found=[b for (a,b),w in edges.items() if a==parent and w in ('1','1.0') and b in presented and c.GAAP.match(b) and e.local(b)==x['tag'] and facts.get((b,period),(None,))[0]==Decimal(x['value'])]
                face.append(found[0] if len(found)==1 else None)
            roles.append({'role':role,'parent':parent,'matchingFaceTags':face,'check':rec})
    if len(roles)!=1:return 'requires_review_no_unique_reconciled_current_liability_face',roles
    face=roles[0]['matchingFaceTags']
    if all(face) and face[0]!=face[1]:return 'distinct_reconciled_face_components',roles
    return 'requires_review_one_or_both_inputs_not_distinct_face_lines',roles
def work(items):
    t=items[0]
    try:
        base,files=directory(t);docs=[c.fetch(base+f) for f in files]
        start,end=annual_dates(docs[0],t['cik'])
        facts,ns=e.extract(docs[0],t['cik'],start,end);cal=e.linkroles(docs[1],ns,'calculationLink','calculationArc');pre=e.linkroles(docs[2],ns,'presentationLink','presentationArc')
        from datetime import timedelta
        opening=(date.fromisoformat(start)-timedelta(days=1)).isoformat()
        prov=[{'url':base+n,'sha256':hashlib.sha256(d).hexdigest()} for n,d in zip(files,docs)]
        results=[]
        for item in items:
            if item['end']!=(end if item['period']=='closing' else opening):raise ValueError('exact date mismatch')
            status,roles=classify(item,facts,cal,pre)
            results.append({**item,'status':status,'roles':roles,'provenance':prov,'start':start,'fiscalEnd':end})
        return results
    except Exception as exc:return [{**x,'status':'source_unavailable','error':str(exc)[:180]} for x in items]
def main():
    records=json.loads(Path(sys.argv[1]).read_text());groups=defaultdict(list)
    for r in records:groups[(r['cik'],r['accn'])].append(r)
    result=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        for vals in pool.map(work,groups.values()):
            result.extend(vals)
            for x in vals:print('ISSUE41_FACE_SCOPE '+json.dumps({'ticker':x['ticker'],'period':x['period'],'status':x['status'],'matched':[r['matchingFaceTags'] for r in x.get('roles',[])],'error':x.get('error')}),flush=True)
    Path(sys.argv[2]).write_text(json.dumps(result,separators=(',',':')))
    print('ISSUE41_FACE_SCOPE_TOTAL '+json.dumps({'stocks':len(groups),'periods':len(result),'counts':Counter(x['status'] for x in result),'published':0}))
if __name__=='__main__':main()
