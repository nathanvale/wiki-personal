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
EXPECTED_MESSAGE = "This note is not in playground source format: its sources name no qmd://vault/context/ note. Only the playground converter is built."
EXPECTED_INPUTS = {
    "lamp.md": "e5a75c26d0acde47f601803e7ea9cfc6e297f9ebb17f4d078442542d926be2ed",
    "holiday.md": "2f11860215308980131563120cd10377e9bf3d395a72e18bc04c99faf6eb8a0a",
}


def hashes(root):
    return {str(path.relative_to(root)): hashlib.sha256(path.read_bytes()).hexdigest()
            for path in sorted(root.rglob("*")) if path.is_file()}


def invoke(argv, expected_exit):
    process = subprocess.run(argv, cwd=REPOSITORY, capture_output=True, text=True, timeout=20)
    assert process.returncode == expected_exit, (process.returncode, process.stdout, process.stderr)
    assert process.stderr == "", process.stderr
    return {"argv": argv, "exitCode": process.returncode, "stdout": json.loads(process.stdout)}


def journey(inputs, destination):
    originals_before = {name: hashlib.sha256((inputs / name).read_bytes()).hexdigest() for name in EXPECTED_INPUTS}
    assert originals_before == EXPECTED_INPUTS, "Original pilot source revision changed; inspect it before using this diagnostic qualification."
    destination.mkdir(parents=True, exist_ok=True)
    run_root = Path(tempfile.mkdtemp(prefix="refusal-diagnostic-", dir=destination))
    root = run_root / "disposable"
    inbox = root / "wiki/inbox"
    inbox.mkdir(parents=True)
    for name in EXPECTED_INPUTS:
        shutil.copyfile(inputs / name, inbox / name)
    before = hashes(root)
    wrapped = invoke([sys.executable, str(HERE / "diagnostic.py"), str(root)], 3)
    diagnostic = wrapped["stdout"]
    assert diagnostic["message"].count(EXPECTED_MESSAGE) == 1
    assert "sources name no qmd://vault/context/ note" in diagnostic["message"]
    assert "Only the playground converter is built." in diagnostic["message"]
    assert "From the repository root, run" in diagnostic["message"]
    assert "manual draft" in diagnostic["message"] and "not proof of absence" in diagnostic["message"]
    assert diagnostic["conversionAttempted"] is False and diagnostic["writes"] == []
    assert "record" not in diagnostic and "draft" not in diagnostic
    assert [item["source"] for item in diagnostic["refusals"]] == ["wiki/inbox/lamp.md", "wiki/inbox/holiday.md"]
    lookups = []
    for item in diagnostic["refusals"]:
        assert item["plannerExitCode"] == 3 and item["causeCode"] == "DOMAIN_PRECONDITION_UNMET"
        assert item["plannerMessage"] == EXPECTED_MESSAGE
        assert item["nextLookup"][:4] == ["bun", "src/cli.ts", "find", "record"]
        assert item["nextLookup"][-2:] == ["--filed-only", "--json"]
        found = invoke(item["nextLookup"], 0)
        result = found["stdout"]["result"]
        assert result["commandIdentity"] == "wiki-personal.find.record" and result["causeCode"] == "SUCCESS_UNCHANGED"
        assert result["data"]["answer"] == "none" and result["data"]["matches"] == []
        assert result["data"]["sourceLedger"] == "missing"
        assert result["effects"] == {"completed": [], "remaining": [], "uncertain": [], "inventoryComplete": True}
        assert hashes(root) == before
        lookups.append(found)
    after = hashes(root)
    assert after == before and len(after) == 2
    assert {name: hashlib.sha256((inputs / name).read_bytes()).hexdigest() for name in EXPECTED_INPUTS} == originals_before
    receipt = {"runtime": sys.version, "wrappedRefusals": wrapped, "executedLookups": lookups,
               "beforeSha256": before, "afterSha256": after, "diff": {}, "recordsCreated": 0, "conversionAttempts": 0}
    (run_root / "receipt.json").write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n")
    return {"status": "passed", "runRoot": str(run_root), "plannerRefusals": 2, "executedLookups": 2, "writes": 0}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Qualify the combined original-source refusal diagnostic without changing the preview comparison.")
    parser.add_argument("--baseline-inputs", required=True)
    parser.add_argument("--output", required=True)
    options = parser.parse_args()
    print(json.dumps(journey(Path(options.baseline_inputs).resolve(), Path(options.output).resolve())))
