#!/usr/bin/env python3
"""Build one deduplicated queue from existing filing evidence. No network or publication.
Rank both-date complete statement proofs first, then separate term-debt/finance
lease face reconciliations, then D&A and other unresolved scope. Rows which
already had every requested metric resolved can be excluded by a current
inventory of still-missing metrics. Exact filing-identity failures remain
distinct from successful parses. Only annual form/size compatibility failures
are sent to the separate retry queue; no refetch of successful parses.
"""
import json,re,sys
from pathlib import Path
from collections import Counter
def identity(t):return (t['cik'],t['accn'],t['start'],t['end'])
def build(inventory,proofs,done=()):
    groups={}
    for t in inventory['targets']:groups.setdefault(identity(t),[]).append(t)
    reviewed={tuple(x) for x in done};latest={}
    for batch in proofs:
        for r in batch:
            k=identity(r)
            if k not in latest or 'error' in latest[k]:latest[k]=r
    out={'retryAnnualForms':[],'retryLarge':[],'otherFailures':[],'scopeReview':[],'otherUnresolved':[],'notProcessed':[]}
    for k,ts in groups.items():
        if k in reviewed:continue
        t=ts[0];r=latest.get(k)
        base={'cik':t['cik'],'accn':t['accn'],'start':t['start'],'end':t['end'],'opening':t['opening'],'tickers':[{'ticker':x['ticker'],'ev':x['ev'],'roic':x['roic'],'marketCap':x.get('marketCap'),'missing':x.get('missing',{})} for x in sorted(ts,key=lambda t:t['ticker'])],'priorityMarketCap':max(t.get('marketCap') or 0 for t in ts)}
        if not r:out['notProcessed'].append(base);continue
        if 'error' in r:
            reason=r['error'];base['priorFailure']=reason
            if re.search(r"DocumentType.{0,5}\{'(?:10-K/A|20-F(?:/A)?|40-F(?:/A)?)'\}",reason):
                out['retryAnnualForms'].append(base)
            elif 'Pilot file limit exceeded' in reason:out['retryLarge'].append(base)
            else:out['otherFailures'].append(base)
            continue
        packets=r.get('packets',{});terms={q['period']:q for q in r.get('termScopeLeads',[])}
        complete=all(p in packets for p in ('closing','opening'))
        split=all(p in terms for p in ('closing','opening'))
        category='inclusive_both_dates' if complete else 'split_term_both_dates' if split else 'partial_or_da'
        if packets or terms:
            base|={'category':category,'sourceEvidence':{'sources':r.get('sources',[]),'packets':packets,'terms':terms,'preferredZero':r.get('preferredZero'),'facts':r.get('facts',[])},'sourceScopePending':True}
            out['scopeReview'].append(base)
        else:out['otherUnresolved'].append(base|{'reasons':r.get('withheld',{})})
    phase={'inclusive_both_dates':0,'split_term_both_dates':1,'partial_or_da':2}
    for k,v in out.items():
        v.sort(key=lambda t:(phase.get(t.get('category'),3),-t['priorityMarketCap'],t['cik'],t['accn']))
    return {'summary':{k:len(v) for k,v in out.items()}|{'scopeCategories':dict(Counter(x['category'] for x in out['scopeReview'])),'published':0},**out}
if __name__=='__main__':
    inventory=json.loads(Path(sys.argv[1]).read_text())
    output=Path(sys.argv[2])
    paths=sys.argv[3:];done=[]
    if paths and paths[0].startswith('--done='):
        done=json.loads(Path(paths.pop(0).split('=',1)[1]).read_text())
    result=build(inventory,[json.loads(Path(p).read_text()) for p in paths],done)
    output.write_text(json.dumps(result,separators=(',',':')))
    print(json.dumps(result['summary']))
