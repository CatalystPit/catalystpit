#!/usr/bin/env python3
"""Verify and summarize a bounded annual-form retry.

This never opens a database and never publishes.  Every result must match one
exact queued CIK/accession/fiscal-period identity, and every queued identity
must appear exactly once.  Successful parses are evidence leads, not coverage.
"""
import json
import sys
from collections import Counter
from pathlib import Path


def identity(row):
    return (int(row["cik"]), row["accn"], row["start"], row["end"])


def main():
    queue = json.loads(Path(sys.argv[1]).read_text())
    output = Path(sys.argv[2])
    rows = []
    for name in sys.argv[3:]:
        rows.extend(json.loads(Path(name).read_text()))

    queued = [group for batch in queue["batches"] for group in batch]
    qids = [identity(row) for row in queued]
    if len(qids) != len(set(qids)):
        raise SystemExit("retry queue contains a duplicate filing identity")
    expected_targets = {(identity(group), ticker["ticker"]) for group in queued for ticker in group["tickers"]}
    result_targets = [(identity(row), row["ticker"]) for row in rows]
    if len(result_targets) != len(set(result_targets)):
        raise SystemExit("retry output contains a duplicate filing/security target")
    if set(result_targets) != expected_targets:
        missing = sorted(expected_targets - set(result_targets))
        unexpected = sorted(set(result_targets) - expected_targets)
        raise SystemExit(f"retry identity mismatch: missing={len(missing)} unexpected={len(unexpected)}")
    grouped = {key: [row for row in rows if identity(row) == key] for key in qids}
    parsed = [group[0] for group in grouped.values() if all("error" not in row for row in group)]
    failed = [group[0] for group in grouped.values() if any("error" in row for row in group)]
    summary = {
        "sourceRuns": queue["sourceRuns"],
        "identityKey": queue["identityKey"],
        "queuedFilings": len(qids),
        "securityTargets": len(result_targets),
        "attemptedFilings": len(grouped),
        "parsedFilings": len(parsed),
        "failedFilings": len(failed),
        "sourceProofs": dict(Counter(k for row in parsed for k in row.get("packets", {}))),
        "termScopeLeads": sum(len(row.get("termScopeLeads", [])) for row in parsed),
        "failureReasons": dict(Counter(row["error"] for row in failed)),
        "published": 0,
    }
    output.write_text(json.dumps({"summary": summary, "rows": rows}, separators=(",", ":")))
    print("ANNUAL_FORM_RETRY_SUMMARY " + json.dumps(summary))


if __name__ == "__main__":
    main()
