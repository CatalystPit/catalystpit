#!/usr/bin/env python3
"""Process a deduplicated 100-filing block. Read-only SEC sources.
Throttle all HTTP starts with one shared limiter. Abort on SEC 403/429;
persist the attempted results before exiting. No retries or publication."""
import concurrent.futures as pool
import importlib.util,json,sys,threading
from collections import Counter
from pathlib import Path
from urllib.error import HTTPError
def load():
    spec=importlib.util.spec_from_file_location('source',Path(__file__).with_name('issue41-scalable-source-proofs.py'))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def flatten(group,proof):
    return [{**proof,'ticker':t['ticker'],'evTarget':t['ev'],'roicTarget':t['roic']} for t in group['tickers']]
def main():
    m=load();queue=json.loads(Path(sys.argv[1]).read_text());i=int(sys.argv[2]);out=Path(sys.argv[3])
    if len(queue['batches'])>30:raise ValueError('queue exceeds permitted one-shot batch bound')
    groups=queue['batches'][i] if i<len(queue['batches']) else []
    exhausted=threading.Event();original=m.c.fetch
    def guarded(url):
        if exhausted.is_set():raise ValueError('SEC rate-limit stop')
        try:return original(url)
        except HTTPError as e:
            if e.code in (403,429):exhausted.set()
            raise
    m.c.fetch=guarded;m.b.c.fetch=guarded
    def process(g):
        t={**g,'ticker':g['tickers'][0]['ticker'],'group':'sweep-'+str(i+1)}
        return g,m.work(t)
    results=[]
    print('FILING_SWEEP_START '+json.dumps({'batch':i+1,'filings':len(groups)}),flush=True)
    with pool.ThreadPoolExecutor(max_workers=5) as executor:
        # Incremental chunks cap outstanding work if rate-limited.
        for j in range(0,len(groups),5):
            futures=[executor.submit(process,g) for g in groups[j:j+5]]
            for f in pool.as_completed(futures):
                g,r=f.result();results.append((g,r))
            if exhausted.is_set():break
            if len(results)%25==0:print('FILING_SWEEP_PROGRESS '+str(len(results)),flush=True)
    rows=sorted([p for g,r in results for p in flatten(g,r)],key=lambda x:x['ticker'])
    out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(rows,separators=(',',':')))
    print('FILING_SWEEP_RESULT '+json.dumps({'batch':i+1,'filingsAttempted':len(results),'filingsParsed':sum('error' not in r for g,r in results),'securityTargets':len(rows),'sourceProofs':dict(Counter(k for g,r in results for k in r.get('packets',{}))),'termScopeLeads':sum(len(r.get('termScopeLeads',[])) for g,r in results),'errors':dict(Counter(r['error'] for g,r in results if 'error' in r)),'rateLimitStop':exhausted.is_set(),'published':0}),flush=True)
    if exhausted.is_set():raise SystemExit('SEC blocked requests; halted without retry')
if __name__=='__main__':main()
