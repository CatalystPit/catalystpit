#!/usr/bin/env python3
"""One-time primary-statement discovery. Tags/labels are leads, never values.

SEC NUM dates are nearest month-end, not filed ISO dates. Match accession and
issuer, preserve that limitation, count each affected ticker once per concept.
No ratios, no DB connection, no source substitution or automatic recovery.
"""
import argparse, calendar, csv, io, json, re, zipfile
from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

DEBT=re.compile(r'debt|borrow|line\s*of\s*credit|credit\s*facilit|financ(?:e|ing)\s*lease|capital\s*lease|notes\s*payable|commercial\s*paper|loan|securitiz',re.I)
DA=re.compile(r'depreciat|amorti[sz]|deplet',re.I)
ANNUAL=re.compile(r'^(10-K|20-F|40-F)(/A)?$')
STANDARD=re.compile(r'^us-gaap/\d{4}$',re.I)

def read(z,name,columns):
    with z.open(name+'.txt') as data:
        r=csv.DictReader(io.TextIOWrapper(data,encoding='utf-8-sig'),delimiter='\t')
        if not set(columns)<=set(r.fieldnames or []):
            raise ValueError(f'{name}: missing {set(columns)-set(r.fieldnames or [])}')
        yield from r

def rounded(d):
    d=date.fromisoformat(d)
    previous=d.replace(day=1)-timedelta(days=1)
    current=d.replace(day=calendar.monthrange(d.year,d.month)[1])
    # A tie is not evidence of an exact date; retain both candidates.
    return {x.strftime('%Y%m%d') for x in (previous,current) if abs((x-d).days)==min(abs((previous-d).days),abs((current-d).days))}

def survey(z,targets):
    eligible={}
    for r in read(z,'sub',('adsh','cik','form','period')):
        for t in targets.get(r['adsh'],[]):
            if r['cik'].isdigit() and int(r['cik'])==t['cik'] and ANNUAL.fullmatch(r['form']) and r['period']==t['end'].replace('-',''):
                eligible.setdefault(r['adsh'],[]).append(t)
    lines=defaultdict(set)
    for r in read(z,'pre',('adsh','tag','version','stmt','inpth','negating','report','line','plabel')):
        if r['adsh'] not in eligible or r['inpth']!='0': continue
        combined=r['tag']+' '+r['plabel']
        cat='debt' if r['stmt']=='BS' and DEBT.search(combined) else 'da' if r['stmt']=='CF' and DA.search(combined) else None
        if cat:
            lines[(r['adsh'],r['tag'],r['version'])].add((cat,r['report'],r['line'],r['plabel'],r['negating']))
    interested={(t,v) for _,t,v in lines}
    taxonomy={}
    for r in read(z,'tag',('tag','version','custom','abstract','datatype','iord')):
        key=(r['tag'],r['version'])
        if key in interested and r['abstract']=='0' and r['datatype']=='monetary' and r['iord'] in ('I','D'):
            if r['custom']=='0' and STANDARD.fullmatch(r['version']): taxonomy[key]=('standard',r['iord'])
            elif r['custom']=='1': taxonomy[key]=('extension',r['iord'])
    values=defaultdict(set)
    for r in read(z,'num',('adsh','tag','version','ddate','qtrs','uom','segments','coreg','value')):
        key=(r['adsh'],r['tag'],r['version']);t=taxonomy.get(key[1:]);
        if key not in lines or not t or r['segments'] or r['coreg'] or r['uom']!='USD' or r['qtrs']!=('0' if t[1]=='I' else '4'):continue
        try:v=Decimal(r['value'])
        except InvalidOperation:v=None
        values[(key,r['ddate'])].add(v if v is not None and v.is_finite() else None)
    for key,reports in lines.items():
        kind=taxonomy.get(key[1:]);
        if not kind:continue
        for cat,report,line,label,negating in reports:
            if kind[1]!=('I' if cat=='debt' else 'D'):continue
            for t in eligible[key[0]]:
                roles=['closing','opening'] if cat=='debt' else ['annual']
                for role in roles:
                    if cat=='da' and 'full_da_missing_or_invalid' not in t['ev']:continue
                    if cat=='debt' and not any(x.startswith(role+'.') and ('debt' in x or 'lease' in x or 'borrow' in x or 'maturit' in x) for x in t['ev']+t['roic']):continue
                    day=t['opening'] if role=='opening' else t['end']
                    dates=rounded(day)
                    matching=[values[(key,d)] for d in dates if (key,d) in values]
                    if len(matching)!=1 or len(matching[0])!=1 or None in matching[0]:continue
                    yield (t['ticker'],key[0],cat,role,kind[0],key[1],label,report,line,negating)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('targets');p.add_argument('archives',nargs='+');a=p.parse_args()
    targets=defaultdict(list)
    with open(a.targets,encoding='utf-8') as f:items=json.load(f)
    for t in items:
        if isinstance(t.get('cik'),int):targets[t['accn']].append(t)
    evidence=set()
    for path in a.archives:
        with zipfile.ZipFile(path) as z:evidence.update(survey(z,targets))
    grouped=defaultdict(set);samples=defaultdict(set);role_counts=defaultdict(set)
    for ticker,accn,cat,role,kind,tag,label,report,line,negating in evidence:
        # Extension concepts with equal local names are not equivalent; label
        # patterns are discovery-only, not a common taxonomy mapping.
        key=(cat,role,kind,tag if kind=='standard' else label)
        grouped[key].add(ticker);samples[key].add((ticker,accn,tag,label,report,line,negating));role_counts[(cat,role)].add(ticker)
    print('ISSUE41_PRIMARY_SURVEY '+json.dumps({'candidateStocks':len({r['ticker'] for r in items}),'candidateAccessions':len(targets),'observedCandidateStocks':len({r[0] for r in evidence}),'observedStocksByRole':{'/'.join(k):len(v) for k,v in sorted(role_counts.items())},'warning':'Rounded dates and lexical presentation clues only; no verified recovery, no financial value published.'}))
    for cat in ('debt','da'):
        keys=sorted((k for k in grouped if k[0]==cat),key=lambda k:(-len(grouped[k]),k))[:30]
        for k in keys:
            print('ISSUE41_PRESENTATION_LEAD '+json.dumps({'category':k[0],'period':k[1],'taxonomy':k[2],'conceptOrLabel':k[3],'distinctStocks':len(grouped[k]),'sample':sorted(samples[k])[:3]},ensure_ascii=True))

if __name__=='__main__':main()
