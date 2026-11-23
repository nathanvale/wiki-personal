import hashlib
import json
import sys
from pathlib import Path


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run():
    repository = Path(__file__).resolve().parents[3]
    home = Path.home()
    evidence_root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else home / "code"
    observations = json.loads((repository / "pilot/observations.json").read_text())
    sources = {
        "holiday": "my-second-brain-playground/projects/christmas-return-holiday-2026/README.md",
        "planning": "my-second-brain-playground/projects/christmas-return-holiday-2026/planning.md",
        "reconciliation": "my-second-brain-playground/projects/christmas-return-holiday-2026/sydney-plan-recovered.md",
        "sydney": "my-second-brain/context/projects/holiday-sydney-christmas-2026.md",
    }
    copy_hashes = {row["copy"]: row["sha256"] for row in observations["inputs"]}
    expected_hashes = {
        "holiday": copy_hashes["wiki/inbox/holiday.md"],
        "sydney": copy_hashes["wiki/inbox/sydney.md"],
        "planning": observations["evidenceSha256"][sources["planning"]],
        "reconciliation": observations["evidenceSha256"][sources["reconciliation"]],
    }
    before = {key: sha256(evidence_root / relative) for key, relative in sources.items()}
    changed = [key for key in sources if before[key] != expected_hashes[key]]
    if changed:
        print(json.dumps({"outcome": "hold", "reason": "Reviewed source bytes changed; repeat manual evidence review", "changed": changed, "filingWrites": 0}))
        return 3
    contents = {key: (evidence_root / relative).read_text().splitlines() for key, relative in sources.items()}
    review = json.loads((Path(__file__).with_name("manual-review.json")).read_text())
    rows = []
    for row in review["rows"]:
        evidence = []
        for source, needle in row["support"]:
            hits = [(number, line) for number, line in enumerate(contents[source], 1) if needle in line]
            if len(hits) != 1:
                raise ValueError(f"Reviewed support must identify exactly one line: {row['claim']}")
            number, line = hits[0]
            evidence.append({"source": sources[source], "line": number, "quote": line, "sha256": before[source]})
        rows.append({"tickets": row["tickets"], "claim": row["claim"], "reviewedDecision": row["decision"], "indexOnly": row["indexOnly"], "evidence": evidence})
    after = {key: sha256(evidence_root / relative) for key, relative in sources.items()}
    print(json.dumps({
        "outcome": "review-packet", "method": "Hash-pinned assisted manual review; decisions are the reviewer's recorded labels, not inferred classifications",
        "oracle": "pilot/expected.md committed before original pilot tools",
        "sourceFingerprints": before, "sourceBytesUnchanged": before == after,
        "filingWrites": 0, "rows": rows,
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(run())
