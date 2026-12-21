#!/usr/bin/env python3
"""Replace only prior transient failures with exact successful retry rows.

The original 368-identity queue remains authority. Parsed identities may not be
retried or replaced, and a failed retry never reaches projection.
"""
import json
import sys
from pathlib import Path


def identity(row):
    return (int(row["cik"]), row["accn"], row["start"], row["end"])


def load_rows(names):
    rows = []
    for name in names:
        rows.extend(json.loads(Path(name).read_text()))
    return rows


def main():
    original_queue = json.loads(Path(sys.argv[1]).read_text())
    retry_queue = json.loads(Path(sys.argv[2]).read_text())
    output = Path(sys.argv[3])
    separator = sys.argv.index("--retry")
    prior = load_rows(sys.argv[4:separator])
    retry = load_rows(sys.argv[separator + 1:])

    expected = {identity(row) for batch in original_queue["batches"] for row in batch}
    retry_expected = {identity(row) for batch in retry_queue["batches"] for row in batch}
    prior_ids = [identity(row) for row in prior]
    retry_ids = [identity(row) for row in retry]
    if len(expected) != sum(len(batch) for batch in original_queue["batches"]):
        raise SystemExit("original queue contains duplicate identities")
    if len(prior_ids) != len(set(prior_ids)) or set(prior_ids) != expected:
        raise SystemExit("prior artifact does not exactly cover original queue")
    failed = {identity(row) for row in prior if "error" in row}
    if retry_expected != failed:
        raise SystemExit(f"retry queue must equal prior failures: queued={len(retry_expected)} failed={len(failed)}")
    if len(retry_ids) != len(set(retry_ids)) or set(retry_ids) != retry_expected:
        raise SystemExit("retry result identity mismatch")
    if any("error" in row for row in retry):
        raise SystemExit("retry still contains a failed identity")

    replacements = {identity(row): row for row in retry}
    final = [replacements.get(identity(row), row) for row in prior]
    if any("error" in row for row in final):
        raise SystemExit("final inventory still contains a failed identity")
    output.write_text(json.dumps(final, separators=(",", ":")))
    print("ANNUAL_FORM_RETRY_FINALIZED " + json.dumps({
        "originalIdentities": len(expected),
        "replacedTransientFailures": len(replacements),
        "parsedFilings": len(final),
        "failedFilings": 0,
        "published": 0,
    }))


if __name__ == "__main__":
    main()
