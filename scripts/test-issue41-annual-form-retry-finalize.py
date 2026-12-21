#!/usr/bin/env python3
import json
import subprocess
import sys
import tempfile
from pathlib import Path


SCRIPT = Path(__file__).with_name("finalize-issue41-annual-form-retry.py")
base = {"cik": 1, "accn": "a", "start": "2025-01-01", "end": "2025-12-31"}
queued = {**base, "tickers": [{"ticker": "X"}, {"ticker": "X.A"}]}


def run(retry_queue_row, retry_row):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        queue = {"batches": [[queued]]}
        retry_queue = {"batches": [[retry_queue_row]]}
        prior = [{**base, "ticker": "X", "error": "HTTP Error 502: Bad Gateway"},
                 {**base, "ticker": "X.A", "error": "HTTP Error 502: Bad Gateway"}]
        for name, value in [("q", queue), ("rq", retry_queue), ("prior", prior), ("retry", [retry_row])]:
            (root / f"{name}.json").write_text(json.dumps(value))
        return subprocess.run([sys.executable, SCRIPT, root/"q.json", root/"rq.json", root/"out.json",
            root/"prior.json", "--retry", root/"retry.json"], capture_output=True, text=True)


assert run(queued, {**base, "ticker": "X", "packets": {}}).returncode != 0
def successful_multi():
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp); queue={"batches":[[queued]]}; prior=[{**base,"ticker":x,"error":"HTTP Error 502: Bad Gateway"} for x in ("X","X.A")]
        retry=[{**base,"ticker":x,"packets":{}} for x in ("X","X.A")]
        for name,value in [("q",queue),("rq",queue),("prior",prior),("retry",retry)]: (root/f"{name}.json").write_text(json.dumps(value))
        return subprocess.run([sys.executable,SCRIPT,root/"q.json",root/"rq.json",root/"out.json",root/"prior.json","--retry",root/"retry.json"],capture_output=True,text=True)
assert successful_multi().returncode == 0
assert run(queued, {**base, "ticker": "X", "error": "HTTP Error 502: Bad Gateway"}).returncode != 0
assert run({**queued, "cik": 2}, {**base, "cik": 2, "ticker": "X"}).returncode != 0
print("Transient-failure-only replacement and failed/unexpected retry refusal passed.")
