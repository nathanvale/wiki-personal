#!/usr/bin/env python3
import argparse
import json
import shlex
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
from fiction import ROOT, setup
from proof import VERIFY, Proof, save
from trials import trial_run


def kernel(*args):
    subprocess.run(["bun", str(VERIFY), *map(str, args)], check=True, cwd=ROOT)


def fresh():
    folder = Path(tempfile.mkdtemp(prefix="imsg-fresh-")).resolve()
    setup(folder, open_ended=True)
    def quote(value):
        return shlex.quote(str(value))

    print(f"Fixture directory {folder}")
    print(f'export PATH={quote(folder / "bin")}:"$PATH"')
    print(f"export FIXTURE_BIN={quote(folder / 'bin')}")
    print(f"export WIKI={quote(folder / 'home')}")
    print(f"export STATE={quote(folder / 'review-state')}")
    print("export PYTHONDONTWRITEBYTECODE=1")
    print("First cutoff 2020-02-02T00:00:00Z. Later cutoff 2020-02-04T00:00:00Z.")
    print("Fictional operator confirms chat 21 is Olive Reedford, google:people/c801, person_olive_reedford.")
    print("Fictional operator confirms chat 22 is Ellis Ternwood, google:people/c802, person_ellis_ternwood.")
    print("The fixture operator approves each grounded version after its preview and identity check.")
    print("Make your own decisions about the wording and whether a follow-up warrants a change.")


def drive():
    if not __debug__:
        raise RuntimeError("Run with Python assertions enabled to verify the fixture.")
    parent = Path(tempfile.mkdtemp(prefix="imsg-proof-")).resolve()
    run = parent / "run"
    print(f"Evidence: {run / 'evidence'}", flush=True)
    kernel("ready", "src/cli.ts")
    kernel("launch", run, "src/cli.ts")
    try:
        env = setup(run / "scratch")
        proof = Proof(run, env)
        result = trial_run(proof)
    finally:
        kernel("cleanup", run)
    report = subprocess.run(["bun", str(VERIFY), "report", str(run), "--json"], cwd=ROOT,
                            check=True, capture_output=True, text=True)
    kernel_receipt = json.loads(report.stdout)
    save(proof.evidence / "kernel-report.json", kernel_receipt)
    observed = kernel_receipt["result"]["data"]
    assert not observed["unmet"] and not observed["unconfirmed"] and observed["findings"] == 0
    assert (proof.evidence / "01-create/actual.diff").is_file()
    assert not (run / "scratch").exists()
    save(proof.evidence / "summary.json", result)
    print(json.dumps(result))
    print(f"Evidence: {run / 'evidence'}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["fresh", "doctor", "drive"])
    command = parser.parse_args().command
    if command == "fresh":
        fresh()
    elif command == "doctor":
        kernel("ready", "src/cli.ts")
    else:
        drive()
