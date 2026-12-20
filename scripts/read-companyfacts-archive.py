"""Stream only mapped issuer JSON from the official SEC companyfacts ZIP (no extraction)."""
import json
import re
import sys
import zipfile

wanted = set(json.loads(sys.stdin.readline()))
seen = set()
with zipfile.ZipFile(sys.argv[1]) as archive:
    for name in archive.namelist():
        match = re.search(r"(?:^|/)CIK(\d+)\.json$", name)
        if not match:
            continue
        cik = int(match.group(1))
        if cik not in wanted or cik in seen:
            continue
        with archive.open(name) as member:
            doc = json.load(member)
        if int(doc["cik"]) != cik:
            raise ValueError("CIK mismatch in archive member")
        seen.add(cik)
        print(json.dumps(doc,separators=(",",":")),flush=True)
