#!/usr/bin/env python3
"""Recover only unresolved original-filing formats (not inferred financial values).
A schema with both embedded linkbases must be the actual instance schemaRef;
alternate external links must be uniquely identified. Same exact financial gates.
"""
import importlib.util,json,re,sys
from pathlib import Path
from urllib.parse import urlparse
spec=importlib.util.spec_from_file_location('cohort',Path(__file__).with_name('issue41-cohort-proofs.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
e=c.exact;XS='http://www.w3.org/2001/XMLSchema'
old_roles=e.linkroles
def roles(doc,ins,linkname,arcname):
    root,ns=e.parse(doc)
    if root.tag!=e.Q(XS,'schema'):return old_roles(doc,ins,linkname,arcname)
    links=root.findall('./'+e.Q(XS,'annotation')+'/'+e.Q(XS,'appinfo')+'/'+e.Q(e.L,'linkbase')+'/'+e.Q(e.L,linkname))
    # Reuse identical link-role extraction logic by retaining the namespaces
    # from the original, authoritative schema, including locator aliases.
    from collections import defaultdict
    out=defaultdict(dict);combined={**ins,**ns}
    for link in links:
        role=link.get(e.Q(e.XL,'role')) or '';locs=defaultdict(set)
        for loc in link.findall(e.Q(e.L,'loc')):
            fragment=(loc.get(e.Q(e.XL,'href')) or '').rsplit('#',1)[-1];prefix,sep,name=fragment.partition('_')
            concept=e.Q(combined[prefix],name) if sep and prefix in combined else 'unresolved:'+fragment
            locs[loc.get(e.Q(e.XL,'label'))].add(concept)
        for arc in link.findall(e.Q(e.L,arcname)):
            a=locs.get(arc.get(e.Q(e.XL,'from')),set());b=locs.get(arc.get(e.Q(e.XL,'to')),set())
            if len(a)!=1 or len(b)!=1:continue
            key=(next(iter(a)),next(iter(b)));weight=arc.get('weight','1') if arcname=='calculationArc' else '1'
            if arc.get('use')=='prohibited' or arc.get('priority','0')!='0':weight='unresolved'
            if key in out[role] and out[role][key]!=weight:weight='unresolved'
            out[role][key]=weight
    return out
def select_files(t):
    cik=t['cik'];accn=t['accn']
    if type(cik)!=int or cik<1 or not re.fullmatch(r'\d{10}-\d{2}-\d{6}',accn):raise ValueError('invalid filing identity')
    base=f'https://www.sec.gov/Archives/edgar/data/{cik}/{accn.replace("-","")}/'
    data=json.loads(c.fetch(base+'index.json'))
    if data['directory']['name'].rstrip('/')!=f'/Archives/edgar/data/{cik}/{accn.replace("-","")}':raise ValueError('directory mismatch')
    names={x['name'] for x in data['directory']['item'] if c.SAFE_FILE.fullmatch(x['name'])}
    instances=sorted(n for n in names if n.endswith('_htm.xml'))
    if len(instances)!=1:raise ValueError('no single original extracted instance')
    inst=instances[0];raw=c.fetch(base+inst);root,_=e.parse(raw)
    refs={x.get(e.Q(e.XL,'href')) for x in root.findall(e.Q(e.L,'schemaRef'))}
    candidates=[n for n in names if n.endswith('.xsd') and (n in refs or base+n in refs)]
    if len(candidates)!=1:raise ValueError('no unique instance-referenced local schema')
    schema=candidates[0];doc=c.fetch(base+schema);schema_root,_=e.parse(doc)
    local_refs={x.get(e.Q(e.XL,'href')) for x in schema_root.iter(e.Q(e.L,'linkbaseRef'))}
    pairs=[(n,n[:-8]+'_pre.xml') for n in names if n.endswith('_cal.xml') and n[:-8]+'_pre.xml' in names and
           (n in local_refs or base+n in local_refs) and (n[:-8]+'_pre.xml' in local_refs or base+n[:-8]+'_pre.xml' in local_refs)]
    if len(pairs)==1:
        return base,(inst,schema,*pairs[0]),[raw,doc,*[c.fetch(base+n) for n in pairs[0]]],'instance_schema_linked_external'
    if pairs:raise ValueError('ambiguous external linkbases')
    if not roles(doc,{},'calculationLink','calculationArc') or not roles(doc,{},'presentationLink','presentationArc'):raise ValueError('schema does not contain both linkbase roles')
    return base,(inst,schema,schema),[raw,doc,doc],'embedded_schema_linkbases'
def work(t):
    try:
        base,files,docs,method=select_files(t)
        if method=='instance_schema_linked_external':
            result=c.analyze(t,base,(files[0],files[2],files[3]),[docs[0],docs[2],docs[3]])
            import hashlib
            result['provenance'].append({'url':base+files[1],'sha256':hashlib.sha256(docs[1]).hexdigest()})
        else:result=c.analyze(t,base,files,docs)
        result['method']=method;return result
    except Exception as exc:return {**t,'cohorts':c.cohorts(t),'error':str(exc)[:220]}
if __name__=='__main__':
    e.linkroles=roles;c.work=work;c.main()
