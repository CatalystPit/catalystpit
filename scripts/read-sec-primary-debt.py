#!/usr/bin/env python3
"""Extract direct total carrying debt on the SEC-rendered primary balance sheet.
No inferred zeros, no note totals, no assigning a value to a ticker.
Output is evidence for a subsequent accession/CIK/date-matched calculation.
"""
import argparse
import csv
import io
import json
import re
import sys
import zipfile
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from datetime import date

TAG = 'DebtAndCapitalLeaseObligations'
ANNUAL = re.compile(r'^(10-K|20-F|40-F)(/A)?$')
ACCESSION = re.compile(r'^\d{10}-\d{2}-\d{6}$')
US_GAAP = re.compile(r'^us-gaap/\d{4}$', re.I)
# Statement dates in NUM are rounded to month end, per SEC documentation.
# Keep dates as filed in the bulk extract. The consumer must match the
# anchor date EXACTLY, never guess the day from a month-end.
def valid_date(s):
    if not re.fullmatch(r'\d{8}', s or ''):
        return False
    try:
        date.fromisoformat(s[:4] + '-' + s[4:6] + '-' + s[6:])
    except ValueError:
        return False
    return True

def read(z, name, columns):
    with z.open(name + '.txt') as raw:
        reader = csv.DictReader(io.TextIOWrapper(raw, encoding='utf-8-sig'), delimiter='\t')
        if not set(columns).issubset(reader.fieldnames or []):
            raise ValueError(f'{name} missing columns {set(columns)-set(reader.fieldnames or [])}')
        yield from reader

def extract(z):
    subs = {}
    for r in read(z,'sub',('adsh','cik','form','period','filed')):
        if ANNUAL.fullmatch(r['form']) and ACCESSION.fullmatch(r['adsh']) and r['cik'].isdigit() and valid_date(r['period']) and valid_date(r['filed']):
            subs[r['adsh']] = r
    pre = defaultdict(set)
    for r in read(z,'pre',('adsh','tag','version','stmt','inpth','negating','report','line','plabel')):
        if r['adsh'] in subs and r['tag']==TAG and US_GAAP.fullmatch(r['version']) and r['stmt']=='BS' and r['inpth']=='0' and r['negating']=='0':
            pre[(r['adsh'],r['version'])].add((r['report'],r['line'],r['plabel']))
    # Independently establish the standard tag; an extension cannot masquerade
    # as a standard tag merely by reusing its local name.
    standard = set()
    for r in read(z,'tag',('tag','version','custom','abstract','datatype','iord')):
        if r['tag']==TAG and US_GAAP.fullmatch(r['version']) and r['custom']=='0' and r['abstract']=='0' and r['iord']=='I' and r['datatype']=='monetary':
            standard.add(r['version'])
    values = defaultdict(set)
    for r in read(z,'num',('adsh','tag','version','ddate','qtrs','uom','segments','coreg','value')):
        if r['tag']!=TAG or r['version'] not in standard or (r['adsh'],r['version']) not in pre or r['qtrs']!='0' or r['uom']!='USD' or r['segments'] or r['coreg'] or not valid_date(r['ddate']):
            continue
        key=(r['adsh'],r['version'],r['ddate'])
        try:
            val=Decimal(r['value'])
        except InvalidOperation:
            val=None
        # Ambiguous, null, nonfinite or negative source records poison the
        # group, rather than disappearing and leaving a convenient value.
        values[key].add(val if val is not None and val.is_finite() and val>=0 else None)
    for (accn,vers,ddate), v in sorted(values.items()):
        s=subs[accn]
        if len(v)!=1 or None in v or ddate>s['period'] or len(pre[(accn,vers)])!=1:
            continue
        report,line,label=next(iter(pre[(accn,vers)]))
        yield dict(accn=accn,cik=int(s['cik']),form=s['form'],filed=s['filed'],fiscalPeriod=s['period'],periodEnd=ddate,tag=TAG,version=vers,value=str(next(iter(v))),report=report,line=line,label=label,source='sec:primary-financial-statements')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archives', nargs='+')
    args=parser.parse_args()
    groups=defaultdict(list)
    for path in args.archives:
        with zipfile.ZipFile(path) as z:
            for r in extract(z):
                groups[(r['accn'],r['periodEnd'])].append(r)
    count=0
    ambiguous=0
    for rows in groups.values():
        if any(r!=rows[0] for r in rows[1:]):
            ambiguous+=1
            continue
        print(json.dumps(rows[0],separators=(',',':')))
        count+=1
    print(f'Primary total-debt evidence: {count} unambiguous accession-periods; {ambiguous} cross-archive conflicts withheld',file=sys.stderr)
if __name__=='__main__':
    main()
