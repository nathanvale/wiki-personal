import argparse
import json
from pathlib import Path
import re
import shlex
import subprocess
import sys


REPOSITORY = Path(__file__).resolve().parents[3]
UNSUPPORTED = "This note is not in playground source format: its sources name no qmd://vault/context/ note. Only the playground converter is built."
ORIGINALS = [("wiki/inbox/lamp.md", "product"), ("wiki/inbox/holiday.md", "project")]


def diagnose(root):
    refusals = []
    for source, family in ORIGINALS:
        source_path = (root / source).resolve()
        source_path.relative_to(root)
        title = re.search(r'^title: "([^"]+)"$', source_path.read_text(), re.MULTILINE)
        if title is None:
            raise ValueError(f"No supported title in {source}; review the source locally before choosing a lookup.")
        argv = ["bun", "src/cli.ts", "filing", "plan", "--wiki", str(root), "--record", source, "--family", family, "--json"]
        process = subprocess.run(argv, cwd=REPOSITORY, capture_output=True, text=True, timeout=15)
        envelope = json.loads(process.stdout)
        result = envelope["result"]
        if process.returncode != 3 or process.stderr or result["causeCode"] != "DOMAIN_PRECONDITION_UNMET" or envelope["message"] != UNSUPPORTED:
            raise ValueError(f"The expected unsupported-format refusal changed for {source}; inspect the public planner result before using this diagnostic.")
        lookup = ["bun", "src/cli.ts", "find", "record", "--wiki", str(root), "--query", title[1], "--filed-only", "--json"]
        refusals.append({"source": source, "plannerArgv": argv, "plannerExitCode": process.returncode,
                         "causeCode": result["causeCode"], "plannerMessage": envelope["message"], "nextLookup": lookup})
    commands = " Then run ".join(shlex.join(item["nextLookup"]) + "." for item in refusals)
    message = (
        f"Both copied notes need manual review. {UNSUPPORTED} "
        f"From the repository root, run {commands} "
        "Inspect any returned filed paths, then review each copied source locally before preparing a manual draft. "
        "Keep unresolved copies in the inbox; do not invent a qmd source link. An empty lookup or missing source ledger is not proof of absence."
    )
    return {"message": message, "refusals": refusals, "conversionAttempted": False, "writes": []}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Explain both original unsupported-format refusals with executable local lookup steps.")
    parser.add_argument("wiki")
    options = parser.parse_args()
    print(json.dumps(diagnose(Path(options.wiki).resolve()), sort_keys=True))
    raise SystemExit(3)
