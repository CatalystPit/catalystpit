#!/usr/bin/env python3
"""Bounded SEC filing evidence pilot; no database, ratios or recovery writes.

Unlike flattened NUM month-end dates, the original extracted instance carries
exact date/entity/unit/context information. Calculation arcs are checked at
the same context. A balanced subtotal is NOT a proof of debt/D&A completeness.
"""
import hashlib, io, json, re, sys, time, urllib.request, xml.etree.ElementTree as E
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from urllib.parse import urlparse

ANNUAL_FORMS=frozenset(('10-K','10-K/A','20-F','20-F/A','40-F','40-F/A'))

X='http://www.xbrl.org/2003/instance';L='http://www.xbrl.org/2003/linkbase';XL='http://www.w3.org/1999/xlink';I='http://www.xbrl.org/2003/iso4217'
Q=lambda ns,k:'{'+ns+'}'+k
DEBT=re.compile(r'debt|borrow|lines?ofcredit|creditfacilit|financelease|capitallease|notespayable|commercialpaper|loan|securitiz',re.I)
DA=re.compile(r'depreciat|amorti[sz]|deplet',re.I)
BS_ROOT={'Assets','Liabilities','LiabilitiesCurrent','LiabilitiesNoncurrent','LiabilitiesAndStockholdersEquity'}
CF_ROOT={'NetCashProvidedByUsedInOperatingActivities','NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'}
CORE={'Assets','Liabilities','LiabilitiesCurrent','LiabilitiesNoncurrent','StockholdersEquity','StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest','CashAndCashEquivalentsAtCarryingValue','OperatingIncomeLoss','IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest','IncomeTaxExpenseBenefit'}
# Every filename stem verified against the actual EDGAR filing-detail index.
PILOT=[('TNL',1361658,'0001361658-26-000009','tnl-20251231','2025-01-01','2025-12-31'),('PKOH',76282,'0000076282-26-000007','pkoh-20251231','2025-01-01','2025-12-31'),('MPC',1510295,'0001510295-26-000009','mpc-20251231','2025-01-01','2025-12-31'),('PRG',1808834,'0001808834-26-000012','prg-20251231','2025-01-01','2025-12-31'),('ITRI',780571,'0000780571-26-000033','itri-20251231','2025-01-01','2025-12-31'),('ABBV',1551152,'0001551152-26-000008','abbv-20251231','2025-01-01','2025-12-31'),('AAPL',320193,'0000320193-26-000026','aapl-20260926','2025-09-28','2026-09-26')]

def parse(data):
    # Reject nonstandard DTD/entity processing, and ambiguous namespace aliases.
    if re.search(br'<!DOCTYPE|<!ENTITY',data,re.I):raise ValueError('DTD/entity declaration rejected')
    ns={};ambiguous=set()
    for _,(prefix,uri) in E.iterparse(io.BytesIO(data),events=['start-ns']):
        if prefix in ns and ns[prefix]!=uri:ambiguous.add(prefix)
        ns[prefix]=uri
    for prefix in ambiguous:ns.pop(prefix,None)
    return E.fromstring(data),ns

def iso(s):
    try:return s if date.fromisoformat(s).isoformat()==s else None
    except (TypeError,ValueError):return None

def extract(xml,cik,start,end):
    root,ns=parse(xml);opening=(date.fromisoformat(start)-timedelta(days=1)).isoformat()
    if root.tag!=Q(X,'xbrl'):raise ValueError('Not XBRL instance')
    contexts={};unit_ids=set();duplicates=set();seen=set()
    for c in root.findall(Q(X,'context')):
        cid=c.get('id');
        if cid in seen:duplicates.add(cid)
        seen.add(cid)
        ent=c.find(Q(X,'entity'));p=c.find(Q(X,'period'))
        if ent is None or p is None or ent.find(Q(X,'segment')) is not None or c.find(Q(X,'scenario')) is not None:continue
        ident=ent.find(Q(X,'identifier'))
        if ident is None or ident.get('scheme')!='http://www.sec.gov/CIK' or not (ident.text or '').isdigit() or int(ident.text)!=cik:continue
        inst=iso(p.findtext(Q(X,'instant')));a=iso(p.findtext(Q(X,'startDate')));b=iso(p.findtext(Q(X,'endDate')))
        if inst==end and len(p)==1:contexts[cid]='closing'
        elif inst==opening and len(p)==1:contexts[cid]='opening'
        elif a==start and b==end and len(p)==2:contexts[cid]='annual'
    for c in duplicates:contexts.pop(c,None)
    seen_units=set();bad_units=set()
    for u in root.findall(Q(X,'unit')):
        uid=u.get('id');
        if uid in seen_units:bad_units.add(uid)
        seen_units.add(uid)
        measure=u.findtext(Q(X,'measure')) or '';prefix,sep,local=measure.partition(':')
        if len(u)==1 and sep and ns.get(prefix)==I and local=='USD':unit_ids.add(uid)
    unit_ids-=bad_units
    data=defaultdict(list);metadata=defaultdict(set)
    for f in root:
        role=contexts.get(f.get('contextRef'))
        if not role:continue
        namespace,sep,local=f.tag[1:].partition('}') if f.tag.startswith('{') else ('','','')
        if not sep:continue
        if local in ('DocumentType','DocumentPeriodEndDate','EntityCentralIndexKey') and namespace.startswith('http://xbrl.sec.gov/dei/'):
            metadata[local].add((f.text or '').strip())
        if f.get('unitRef') not in unit_ids:continue
        try:
            value=Decimal((f.text or '').strip());dec=f.get('decimals');digits=None if dec=='INF' else int(dec)
            if not value.is_finite() or (digits is not None and abs(digits)>18):raise ValueError()
            radius=Decimal(0) if digits is None else Decimal('0.5')*Decimal(10)**(-digits)
        except (InvalidOperation,TypeError,ValueError):
            data[(f.tag,role)].append(None);continue
        data[(f.tag,role)].append((value,radius,f.get('contextRef'),f.get('id'),dec))
    forms=metadata.get('DocumentType',set())
    # An annual amendment or foreign annual form is eligible to be examined,
    # not automatically a full filing. Identity/date and every financial context
    # plus the independently reconciled primary statements remain mandatory.
    if len(forms)!=1 or not forms<=ANNUAL_FORMS or metadata.get('DocumentPeriodEndDate')!={end} or not metadata.get('EntityCentralIndexKey') or any(not x.isdigit() or int(x)!=cik for x in metadata['EntityCentralIndexKey']):
        raise ValueError('Exact DEI filing identity/period not established: '+repr(dict(metadata)))
    output={}
    for key,vals in data.items():
        if None in vals or len({v[0] for v in vals})!=1:continue
        # Same value may have duplicate IDs: retain all and most precise radius.
        output[key]=(vals[0][0],min(v[1] for v in vals),[(v[2],v[3],v[4]) for v in vals])
    return output,ns

def local(tag):return tag.rsplit('}',1)[-1]
def linkroles(doc,instance_ns,linkname,arcname):
    root,ns=parse(doc);combined={**instance_ns,**ns};out=defaultdict(dict)
    for link in root.findall(Q(L,linkname)):
        role=link.get(Q(XL,'role')) or '';locs=defaultdict(set)
        for loc in link.findall(Q(L,'loc')):
            fragment=(loc.get(Q(XL,'href')) or '').rsplit('#',1)[-1];prefix,sep,name=fragment.partition('_')
            concept=Q(combined[prefix],name) if sep and prefix in combined else 'unresolved:'+fragment
            locs[loc.get(Q(XL,'label'))].add(concept)
        for arc in link.findall(Q(L,arcname)):
            parent=locs.get(arc.get(Q(XL,'from')),set());child=locs.get(arc.get(Q(XL,'to')),set())
            if len(parent)!=1 or len(child)!=1:continue
            a=next(iter(parent));b=next(iter(child));key=(a,b)
            weight=arc.get('weight','1') if arcname=='calculationArc' else '1'
            # Complex/prohibited arc relationships are non-authoritative in this pilot.
            if arc.get('use')=='prohibited' or arc.get('priority','0')!='0':weight='unresolved'
            if key in out[role] and out[role][key]!=weight:weight='unresolved'
            out[role][key]=weight
    return out

def reconcile(facts,edges,parent,period):
    children=[(b,w) for (a,b),w in edges.items() if a==parent]
    root=facts.get((parent,period))
    if not root or not children:return {'status':'unavailable'}
    total=Decimal(0);radius=root[1];missing=[];components=[]
    for child,w in children:
        f=facts.get((child,period))
        if not f or w not in ('1','-1','1.0','-1.0'):missing.append(local(child));continue
        weight=Decimal(w);total+=f[0]*weight;radius+=f[1]*abs(weight)
        components.append({'concept':child,'weight':w,'value':str(f[0]),'contexts':f[2]})
    delta=root[0]-total
    status='incomplete' if missing else 'exact' if delta==0 else 'within_reported_rounding' if abs(delta)<=radius else 'conflict'
    return {'status':status,'parent':str(root[0]),'components':components,'missing':missing,'difference':str(delta)}

def fetch(url):
    if urlparse(url).hostname!='www.sec.gov' or not url.startswith('https://www.sec.gov/Archives/edgar/data/'):raise ValueError('SEC origin required')
    time.sleep(0.3)
    req=urllib.request.Request(url,headers={'User-Agent':'CatalystPit Research contact@catalystpit.com','Accept':'application/xml,text/xml,*/*'})
    with urllib.request.urlopen(req,timeout=35) as r:
        if not r.geturl().startswith('https://www.sec.gov/Archives/edgar/data/'):raise ValueError('Unexpected redirect')
        raw=r.read(25*1024*1024+1)
    if len(raw)>25*1024*1024:raise ValueError('Pilot file limit exceeded')
    return raw

def run(ticker,cik,accn,stem,start,end):
    base=f'https://www.sec.gov/Archives/edgar/data/{cik}/{accn.replace("-", "")}/'
    filenames=[stem+'_htm.xml',stem+'_cal.xml',stem+'_pre.xml'];docs=[fetch(base+n) for n in filenames]
    facts,ns=extract(docs[0],cik,start,end);cal=linkroles(docs[1],ns,'calculationLink','calculationArc');pre=linkroles(docs[2],ns,'presentationLink','presentationArc')
    result={'ticker':ticker,'cik':cik,'accn':accn,'start':start,'end':end,'provenance':[{'url':base+n,'sha256':hashlib.sha256(d).hexdigest()} for n,d in zip(filenames,docs)],'roles':[]}
    for role,edges in cal.items():
        # Require the same role in the filed presentation and calculation linkbase.
        if role not in pre:continue
        role_tail=role.rsplit('/',1)[-1].lower();cat='balance' if 'balancesheet' in role_tail or 'financialposition' in role_tail else 'cashflow' if 'cashflow' in role_tail and 'supplement' not in role_tail else None
        if not cat or any(x in role_tail for x in ('detail','schedule','parenthetical','disclosure')):continue
        presented={x for edge in pre[role] for x in edge};roots=BS_ROOT if cat=='balance' else CF_ROOT
        checks=[];leads=[]
        for period in (('closing','opening') if cat=='balance' else ('annual',)):
            for p in sorted({a for a,b in edges if a in presented and local(a) in roots and a.startswith('{http://fasb.org/us-gaap/')}):
                rec=reconcile(facts,edges,p,period);checks.append({'period':period,'root':p,**rec})
            for (concept,when),fact in sorted(facts.items()):
                if when==period and concept in presented and (local(concept) in CORE or (DEBT if cat=='balance' else DA).search(local(concept))):leads.append({'period':period,'concept':concept,'value':str(fact[0]),'contexts':fact[2]})
        if not checks:continue
        result['roles'].append({'role':role,'category':cat,'checks':checks,'exact_context_leads':leads})
    result['warning']='Exact contexts and checked calculation arcs establish individual facts and subtotal arithmetic only; not completeness of debt or D&A, not recovered or published ratios.'
    print('ISSUE41_EXACT_FILING '+json.dumps(result,separators=(',',':')))
    return bool(result['roles'])

if __name__=='__main__':
    failures=[]
    for args in PILOT:
        try:
            if not run(*args):failures.append(args[0]+': no matching statement roles')
        except Exception as exc:failures.append(args[0]+': '+str(exc))
    print('ISSUE41_PILOT_COMPLETE '+json.dumps({'filings':len(PILOT),'failures':failures,'published':0}))
    if failures:sys.exit(1)
