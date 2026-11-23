import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


HERE = Path(__file__).resolve().parent
REPOSITORY = HERE.parents[2]
OWNED = """---
title: "Copper Whirler"
type: product
status: active
updated: 2026-03-28
purchased_from: "Fictional Supply"
source_url: https://example.invalid/copper-whirler
connected_to:
  - fictional-display.md
---

# Copper Whirler

## Overview

A monitor-mounted copper desk light.

## My Setup

- Mounted on the fictional display
- USB power source: display USB-A port

## Quirks & Tips

Keep the clamp flat.
"""
CONSIDERED = """---
title: "Copper Whirler"
type: product
status: active
updated: 2026-03-28
source_url: https://example.invalid/copper-whirler
---

# Copper Whirler

## Overview

A monitor-mounted copper desk light.

## Quirks & Tips

Keep the clamp flat.
"""
AMBIGUOUS = """---
title: "Copper coast preparation"
---

# Copper coast preparation

## Overview

A desk-light selection and a weekend trip share this note.

## My Setup

- Mounted on a display in the planning example

## Purpose

Prepare for the weekend trip.

## Itinerary

Travel on 2026-12-26.
"""
UNTYPED = "# Unclassified note\n\n## Notes\n\nA copper shape appeared in a sketch.\n"
MENTION = """---
title: "Copper Whirler"
type: product
status: active
updated: 2026-11-24
---

# Copper Whirler

## Mention

The copper whirler came up in a conversation about a desk.
"""


def write(root, name, text):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def digests(root):
    return {str(path.relative_to(root)): hashlib.sha256(path.read_bytes()).hexdigest()
            for path in sorted(root.rglob("*")) if path.is_file()}


def command(argv, expected):
    process = subprocess.run(argv, cwd=REPOSITORY, capture_output=True, text=True, timeout=15)
    assert process.returncode == expected, (argv, process.returncode, process.stdout, process.stderr)
    assert process.stderr == "", process.stderr
    return {"argv": [str(word) for word in argv], "exitCode": process.returncode, "stdout": json.loads(process.stdout)}


def compare(root, source, family, baseline_exit, alternative_exit, existing=None):
    before = digests(root)
    common = ["--family", family] if family is not None else []
    baseline = command(["bun", "src/cli.ts", "filing", "plan", "--wiki", str(root), "--record", source, *common, "--json"], baseline_exit)
    extra = ["--existing", existing] if existing is not None else []
    alternative = command([sys.executable, str(HERE / "preview.py"), str(root), source, *common, *extra], alternative_exit)
    assert digests(root) == before
    return {"baseline": baseline, "alternative": alternative, "inputDiff": {}}


def observed(row):
    return row["alternative"]["stdout"]


def fictional(root):
    write(root, "wiki/inbox/owned.md", OWNED)
    write(root, "wiki/inbox/considered.md", CONSIDERED)
    write(root, "wiki/inbox/ambiguous.md", AMBIGUOUS)
    write(root, "wiki/inbox/untyped.md", UNTYPED)
    write(root, "wiki/inbox/mention.md", MENTION)
    rows = {}
    rows["implicit-product"] = compare(root, "wiki/inbox/owned.md", None, 2, 3)
    assert observed(rows["implicit-product"])["hint"]["suggested"] == "product"
    assert observed(rows["implicit-product"])["decision"] == "confirm-family"
    rows["ambiguous-family"] = compare(root, "wiki/inbox/ambiguous.md", None, 2, 3)
    ambiguous = observed(rows["ambiguous-family"])
    assert ambiguous["hint"]["suggested"] is None and ambiguous["hint"]["candidates"] == ["product", "project"]
    rows["ambiguous-explicit-hold"] = compare(root, "wiki/inbox/ambiguous.md", "product", 3, 3)
    assert observed(rows["ambiguous-explicit-hold"])["decision"] == "hold"
    rows["untyped-refusal"] = compare(root, "wiki/inbox/untyped.md", "product", 3, 3)
    untyped = observed(rows["untyped-refusal"])
    assert untyped["hint"]["candidates"] == [] and untyped["decision"] == "hold"
    lookup = command(untyped["nextLocalStep"]["argv"] + ["--json"], 0)
    assert lookup["stdout"]["result"]["data"]["sourceLedger"] == "missing"
    rows["untyped-refusal"]["executedNextLocalStep"] = lookup
    rows["family-mismatch"] = compare(root, "wiki/inbox/owned.md", "project", 3, 3)
    assert observed(rows["family-mismatch"])["choice"] == "project"
    assert observed(rows["family-mismatch"])["decision"] == "hold"
    rows["owned-preview"] = compare(root, "wiki/inbox/owned.md", "product", 3, 0)
    owned = observed(rows["owned-preview"])
    assert owned["ownership"] == "supported-by-setup" and owned["setupEvidenceDate"] == "2026-03-28"
    assert owned["setupDateBasis"] == "source-updated-context"
    assert "Seller named in the source: Fictional Supply." in owned["record"]
    assert "Mounted on the fictional display" in owned["record"]
    assert owned["unmappedFields"]["connected_to"].strip() == "- fictional-display.md"
    assert owned["unmappedSections"] == {"quirks & tips": "Keep the clamp flat."}
    rows["listing-only"] = compare(root, "wiki/inbox/considered.md", "product", 3, 3)
    considered = observed(rows["listing-only"])
    assert "purchased_from" not in CONSIDERED and "My Setup" not in CONSIDERED and "connected_to" not in CONSIDERED
    assert "status: active" in OWNED and "status: active" in CONSIDERED
    assert considered["ownership"] == "not-established" and considered["setupEvidenceDate"] is None
    assert considered["decision"] == "hold-filing-preference"
    assert "Under consideration." in considered["record"] and "As recorded in source updated" not in considered["record"]
    write(root, "wiki/products/copper-whirler.md", owned["record"])
    rows["later-mention"] = compare(root, "wiki/inbox/mention.md", "product", 3, 0, "wiki/products/copper-whirler.md")
    later = observed(rows["later-mention"])
    assert later["decision"] == "no-change" and later["setupEvidenceDate"] == "2026-03-28"
    assert later["record"] == owned["record"]
    assert "2026-11-24" not in later["record"]
    choices = [{"case": key, "suggested": observed(row)["hint"]["suggested"], "selected": observed(row)["choice"],
                "outcome": observed(row)["decision"]} for key, row in rows.items()]
    return {"rows": rows, "observedDeveloperChoices": choices}


def original_inputs(root, inputs):
    expected = {
        "lamp.md": "e5a75c26d0acde47f601803e7ea9cfc6e297f9ebb17f4d078442542d926be2ed",
        "holiday.md": "2f11860215308980131563120cd10377e9bf3d395a72e18bc04c99faf6eb8a0a",
    }
    before = {name: hashlib.sha256((inputs / name).read_bytes()).hexdigest() for name in expected}
    assert before == expected, "The original pilot copies changed; compare their source revision before using this qualification."
    for name in expected:
        destination = root / "wiki/inbox" / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(inputs / name, destination)
    rows = {
        "original-product-hint": compare(root, "wiki/inbox/lamp.md", None, 2, 3),
        "original-product-preview": compare(root, "wiki/inbox/lamp.md", "product", 3, 0),
        "original-project-hint": compare(root, "wiki/inbox/holiday.md", None, 2, 3),
        "original-project-choice": compare(root, "wiki/inbox/holiday.md", "project", 3, 3),
    }
    product = observed(rows["original-product-preview"])
    assert observed(rows["original-product-hint"])["hint"]["suggested"] == "product"
    assert product["ownership"] == "supported-by-setup" and product["setupEvidenceDate"] == "2026-03-28"
    assert "Seller named in the source: Scorptec." in product["record"]
    assert "Mounted on the Dell U4025QW" in product["record"] and "monitor downstream USB-A port" in product["record"]
    assert observed(rows["original-project-hint"])["hint"]["suggested"] == "project"
    assert observed(rows["original-project-choice"])["decision"] == "hold"
    assert {name: hashlib.sha256((inputs / name).read_bytes()).hexdigest() for name in expected} == before
    return {"inputSha256": before, "rows": rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Compare the public filing planner with the local read-only product preview.")
    parser.add_argument("--output", required=True)
    parser.add_argument("--baseline-inputs", required=True)
    options = parser.parse_args()
    destination = Path(options.output).resolve()
    destination.mkdir(parents=True, exist_ok=True)
    run_root = Path(tempfile.mkdtemp(prefix="product-preview-", dir=destination))
    receipt = {"runtime": sys.version, "fictional": fictional(run_root / "fictional"),
               "originalPilotInputs": original_inputs(run_root / "originals", Path(options.baseline_inputs).resolve())}
    write(run_root, "receipt.json", json.dumps(receipt, indent=2, sort_keys=True) + "\n")
    print(json.dumps({"status": "passed", "runRoot": str(run_root), "comparisons": 12, "unmet": 0}))
