#!/usr/bin/env python3
"""Deterministic filing-identity queue for the remainder of the market.

Consumes a read-only market-inventory artifact and completed source artifacts.
Retains each ticker's eligibility separately; fetch one accession once but
do not share security-level calculations or market caps. No network, writes
only requested local queue file; no estimated fields or recurring jobs.
"""
import json,sys
from pathlib import Path
def identity(t):return (t['cik'],t['accn'],t['start'],t['end'])
def build(inventory,proofs):
    processed={identity(p) for batch in proofs for p in batch if 'error' not in p}
    failures={identity(p):p['error'] for batch in proofs for p in batch if 'error' in p}
    groups={}
    for t in inventory['targets']:
        key=identity(t)
        groups.setdefault(key,[]).append(t)
    queue=[];deferred=[]
    for k,targets in groups.items():
        if k in processed:continue
        item={'cik':k[0],'accn':k[1],'start':k[2],'end':k[3],
            'opening':targets[0]['opening'],'tickers':[{'ticker':t['ticker'],'ev':t['ev'],'roic':t['roic'],'marketCap':t.get('marketCap'),'missing':t['missing']} for t in sorted(targets,key=lambda t:t['ticker'])],
            'priorityMarketCap':max(t.get('marketCap') or 0 for t in targets),'priorFailure':failures.get(k)}
        if item['priorFailure'] and ('Pilot file limit exceeded' in item['priorFailure'] or 'DocumentType' in item['priorFailure']):deferred.append(item)
        else:queue.append(item)
    queue.sort(key=lambda t:(t['priorFailure'] is not None,-t['priorityMarketCap'],t['cik'],t['accn']))
    return {'asOf':inventory['summary']['asOf'],'targets':sum(len(v) for v in groups.values()),'uniqueFilings':len(groups),'processedFilings':sum(k in processed for k in groups),'remainingFilings':len(queue),'remainingTickers':sum(len(t['tickers']) for t in queue),'deferredFilings':len(deferred),'deferred':deferred,'batches':[queue[i:i+100] for i in range(0,len(queue),100)]}
if __name__=='__main__':
    if len(sys.argv)<4:raise SystemExit('Usage: inventory.json output.json source-proof1.json [source-proof2.json ...]')
    result=build(json.loads(Path(sys.argv[1]).read_text()),[json.loads(Path(p).read_text()) for p in sys.argv[3:]])
    Path(sys.argv[2]).write_text(json.dumps(result,separators=(',',':')))
    print(json.dumps({k:v for k,v in result.items() if k not in ('batches','deferred')}|{'batches':len(result['batches'])}))
