"""Stream only identity-verified mapped issuer JSON from the SEC companyfacts ZIP."""
import io
import json
import re
import sys
import tempfile
import zipfile


def documents(filename, wanted, report=sys.stderr):
    seen = set()
    invalid = []
    with zipfile.ZipFile(filename) as archive:
        for name in archive.namelist():
            match = re.search(r"(?:^|/)CIK(\d+)\.json$", name)
            if not match:
                continue
            cik = int(match.group(1))
            if cik not in wanted or cik in seen:
                continue
            # ZIP corruption is fatal. A successfully read member lacking an
            # issuer identity or facts is not evidence; count and skip that member.
            with archive.open(name) as member:
                try:
                    doc = json.load(member)
                    if not isinstance(doc, dict) or int(doc.get("cik", 0)) != cik or not isinstance(doc.get("facts"), dict):
                        raise ValueError("identity or facts missing/mismatched")
                except (ValueError, TypeError, UnicodeError, OverflowError):
                    invalid.append(cik)
                    continue
            seen.add(cik)
            yield doc
    print("archive identity-verified documents:", len(seen),
          "invalid/unusable members:", len(invalid),
          "sample CIKs:", invalid[:5], file=report)


def self_test():
    with tempfile.TemporaryDirectory() as d:
        path = d + "/fixture.zip"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("CIK0000000001.json", json.dumps({"cik": 1, "facts": {"us-gaap": {}}}))
            archive.writestr("CIK0000000002.json", json.dumps({"error": "no facts"}))
            archive.writestr("CIK0000000003.json", json.dumps({"cik": 4, "facts": {}}))
            archive.writestr("CIK0000000004.json", "{ invalid json")
            archive.writestr("CIK0000000005.json", json.dumps({"cik": 5, "facts": {}}))
        report = io.StringIO()
        result = list(documents(path, {1, 2, 3, 4}, report))
        assert [item["cik"] for item in result] == [1]
        assert "invalid/unusable members: 3" in report.getvalue()
        print("PASS: bulk archive missing, mismatched and malformed issuer identities refused")


if __name__ == "__main__":
    if sys.argv[1] == "--self-test":
        self_test()
    else:
        wanted = set(json.loads(sys.stdin.readline()))
        for doc in documents(sys.argv[1], wanted):
            print(json.dumps(doc, separators=(",", ":")), flush=True)
