#!/usr/bin/env python3
import json
import subprocess
import sys
import tempfile
from pathlib import Path


SCRIPT = Path(__file__).with_name("summarize-issue41-annual-form-retry.py")


def run(queue, rows):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "q.json").write_text(json.dumps(queue))
        (root / "r.json").write_text(json.dumps(rows))
        return subprocess.run(
            [sys.executable, SCRIPT, root / "q.json", root / "out.json", root / "r.json"],
            text=True,
            capture_output=True,
        )


base = {"cik": 1, "accn": "a", "start": "2025-01-01", "end": "2025-12-31"}
queue = {
    "sourceRuns": [1],
    "identityKey": "CIK|accession|period-start|period-end",
    "securityTargets": 1,
    "batches": [[{**base, "tickers": [{"ticker": "X"}]}]],
}
assert run(queue, [{**base, "packets": {"annualDA": {}}, "termScopeLeads": []}]).returncode == 0
assert run(queue, []).returncode != 0
assert run(queue, [{**base}, {**base}]).returncode != 0
assert run(queue, [{**base, "cik": 2}]).returncode != 0
print("Exact retry identity completeness, duplicate refusal and unexpected-result refusal passed.")
