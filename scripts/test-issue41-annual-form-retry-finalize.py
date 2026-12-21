#!/usr/bin/env python3
import json
import subprocess
import sys
import tempfile
from pathlib import Path


SCRIPT = Path(__file__).with_name("finalize-issue41-annual-form-retry.py")
base = {"cik": 1, "accn": "a", "start": "2025-01-01", "end": "2025-12-31"}


def run(retry_queue_row, retry_row):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        queue = {"batches": [[base]]}
        retry_queue = {"batches": [[retry_queue_row]]}
        prior = [{**base, "error": "HTTP Error 502: Bad Gateway"}]
        for name, value in [("q", queue), ("rq", retry_queue), ("prior", prior), ("retry", [retry_row])]:
            (root / f"{name}.json").write_text(json.dumps(value))
        return subprocess.run([sys.executable, SCRIPT, root/"q.json", root/"rq.json", root/"out.json",
            root/"prior.json", "--retry", root/"retry.json"], capture_output=True, text=True)


assert run(base, {**base, "packets": {}}).returncode == 0
assert run(base, {**base, "error": "HTTP Error 502: Bad Gateway"}).returncode != 0
assert run({**base, "cik": 2}, {**base, "cik": 2}).returncode != 0
print("Transient-failure-only replacement and failed/unexpected retry refusal passed.")
