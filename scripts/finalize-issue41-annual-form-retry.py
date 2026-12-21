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


def targets(queue):
    out = {}
    for batch in queue["batches"]:
        for row in batch:
            key = identity(row)
            if key in out:
                raise SystemExit("queue contains a duplicate filing identity")
            out[key] = {item["ticker"] for item in row["tickers"]}
    return out


def group_rows(rows):
    out = {}
    seen = set()
    for row in rows:
        key = (identity(row), row["ticker"])
        if key in seen:
            raise SystemExit("artifact contains a duplicate filing/security target")
        seen.add(key)
        out.setdefault(key[0], []).append(row)
    return out


def require_exact_targets(expected, grouped, label):
    if set(grouped) != set(expected):
        raise SystemExit(f"{label} filing identity mismatch")
    for key, tickers in expected.items():
        if {row["ticker"] for row in grouped[key]} != tickers:
            raise SystemExit(f"{label} share-class target mismatch")


def main():
    original_queue = json.loads(Path(sys.argv[1]).read_text())
    retry_queue = json.loads(Path(sys.argv[2]).read_text())
    output = Path(sys.argv[3])
    separator = sys.argv.index("--retry")
    prior = load_rows(sys.argv[4:separator])
    retry = load_rows(sys.argv[separator + 1:])

    expected = targets(original_queue)
    retry_expected = targets(retry_queue)
    prior_grouped = group_rows(prior)
    retry_grouped = group_rows(retry)
    require_exact_targets(expected, prior_grouped, "prior artifact")
    require_exact_targets(retry_expected, retry_grouped, "retry result")
    failed = {key for key, rows in prior_grouped.items() if any("error" in row for row in rows)}
    if set(retry_expected) != failed:
        raise SystemExit(f"retry queue must equal prior failures: queued={len(retry_expected)} failed={len(failed)}")
    if any("error" in row for row in retry):
        raise SystemExit("retry still contains a failed identity")

    replacements = {(identity(row), row["ticker"]): row for row in retry}
    final = [replacements.get((identity(row), row["ticker"]), row) for row in prior]
    if any("error" in row for row in final):
        raise SystemExit("final inventory still contains a failed identity")
    output.write_text(json.dumps(final, separators=(",", ":")))
    print("ANNUAL_FORM_RETRY_FINALIZED " + json.dumps({
        "originalIdentities": len(expected),
        "securityTargets": sum(len(x) for x in expected.values()),
        "replacedTransientFailures": len(retry_expected),
        "parsedFilings": len(expected),
        "failedFilings": 0,
        "published": 0,
    }))


if __name__ == "__main__":
    main()
