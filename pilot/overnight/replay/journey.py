import difflib
import json
import os
from pathlib import Path
import select
import signal
import subprocess
import sys
import tempfile


HERE = Path(__file__).resolve().parent
COPIED = "# Fictional trip copy\n\nSee [the plan](../evidence/plan.md).\n"
BOARDING = "The shuttle boards at 09:00.\n"
PAYMENT = "Reservation R-FAKE-8 is paid.\n"
TIME = "The workshop starts at 10:00.\n"
OWNERSHIP = "The copper whirler was installed on 2026-10-09.\n"
TRIP = "# Copper coast trip\n\n## Facts\n\n- [claim:boarding] Boarding time is unconfirmed.\n- [claim:payment] Payment is pending.\n- [claim:time] Workshop time is unconfirmed.\n\nKeep the human's snack reminder.\n"
PRODUCT = "# Copper Whirler\n\n## Facts\n\n- [claim:ownership] The copper whirler was installed on 2026-10-09.\n"
PAID = "- [claim:payment] Reservation R-FAKE-8 is paid."
HUMAN = "- [claim:time] Human moved the workshop to 11:30."


def write(root, name, text):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def binding(path, snapshot, heading=None):
    item = {"path": path, "snapshot": snapshot}
    if heading is not None:
        item["heading"] = heading
    return item


def prepared(root):
    root.mkdir()
    write(root, "SYNTHETIC-ONLY", "Disposable fictional replay inputs.\n")
    write(root, "copied/trip.md", COPIED)
    write(root, "evidence/plan.md", f"# Plan\n\n## Boarding\n\n{BOARDING}\n## Payment\n\n{PAYMENT}")
    write(root, "evidence/time.md", TIME)
    write(root, "copied/whirler.md", OWNERSHIP)
    write(root, "wiki/projects/copper-coast.md", TRIP)
    direct = binding("copied/trip.md", COPIED)
    proposals = [
        {
            "id": "boarding", "claim": "boarding", "record": "wiki/projects/copper-coast.md",
            "create": False, "before": "- [claim:boarding] Boarding time is unconfirmed.",
            "after": "- [claim:boarding] The shuttle boards at 09:00.",
            "evidence": [direct, binding("evidence/plan.md", BOARDING, "Boarding")],
        },
        {
            "id": "ownership", "claim": "ownership", "record": "wiki/products/copper-whirler.md",
            "create": True, "before": None, "prefix": "# Copper Whirler\n\n## Facts\n\n",
            "after": "- [claim:ownership] The copper whirler was installed on 2026-10-09.",
            "evidence": [binding("copied/whirler.md", OWNERSHIP)],
        },
        {
            "id": "payment", "claim": "payment", "record": "wiki/projects/copper-coast.md",
            "create": False, "before": "- [claim:payment] Payment is pending.", "after": PAID,
            "evidence": [direct, binding("evidence/plan.md", PAYMENT, "Payment")],
        },
        {
            "id": "time", "claim": "time", "record": "wiki/projects/copper-coast.md",
            "create": False, "before": "- [claim:time] Workshop time is unconfirmed.",
            "after": "- [claim:time] The workshop starts at 10:00.",
            "evidence": [direct, binding("evidence/time.md", TIME)],
        },
        {"id": "ambiguous-item", "hold": "Ownership is unconfirmed. Human review is required."},
    ]
    write(root, "approval.json", json.dumps({"proposals": proposals}, indent=2) + "\n")


def snapshot(root):
    return {str(path.relative_to(root)): path.read_text() for path in sorted(root.rglob("*")) if path.is_file()}


def delta(before, after):
    changes = {}
    for name in sorted(before.keys() | after.keys()):
        if before.get(name) != after.get(name):
            changes[name] = "".join(difflib.unified_diff(
                before.get(name, "").splitlines(keepends=True), after.get(name, "").splitlines(keepends=True),
                fromfile=name + ":before", tofile=name + ":after",
            ))
    return changes


def run(root):
    result = subprocess.run([sys.executable, str(HERE / "replay.py"), str(root)], capture_output=True, text=True, timeout=10)
    assert result.returncode == 0, (result.returncode, result.stdout, result.stderr)
    assert result.stderr == "", result.stderr
    return json.loads(result.stdout)


def event(child, wanted):
    assert select.select([child.stdout], [], [], 10)[0], f"No {wanted} barrier."
    observed = child.stdout.readline()
    assert json.loads(observed) == {"event": wanted}, observed
    return observed


def baseline(root):
    prepared(root)
    before = snapshot(root)
    first = run(root)
    assert first["applied"] == ["boarding", "ownership", "payment", "time"], first
    assert first["recovered"] == [] and list(first["holds"]) == ["ambiguous-item"], first
    assert (root / "wiki/products/copper-whirler.md").read_text() == PRODUCT
    trip = (root / "wiki/projects/copper-coast.md").read_text()
    assert "- [claim:boarding] The shuttle boards at 09:00." in trip
    assert PAID in trip and "- [claim:time] The workshop starts at 10:00." in trip
    after_first = snapshot(root)
    second = run(root)
    assert second == {"applied": [], "recovered": [], "holds": {"ambiguous-item": {
        "state": "review", "reason": "Ownership is unconfirmed. Human review is required.",
    }}}, second
    after_second = snapshot(root)
    assert delta(after_first, after_second) == {}
    return {"firstPass": first, "secondPass": second, "firstDiff": delta(before, after_first), "secondDiff": {}}


def interrupted(root):
    prepared(root)
    source = root / "evidence/plan.md"
    source.write_text(source.read_text().replace(BOARDING, "The shuttle is cancelled.\n"))
    before = snapshot(root)
    child = subprocess.Popen(
        [sys.executable, str(HERE / "replay.py"), str(root)], stdin=subprocess.PIPE,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        env={**os.environ, "SYNTHETIC_REPLAY_BARRIERS": "yes"},
    )
    observed_events = []
    try:
        observed_events.append(event(child, "approval-loaded"))
        trip = root / "wiki/projects/copper-coast.md"
        trip.write_text(trip.read_text().replace("- [claim:time] Workshop time is unconfirmed.", HUMAN))
        child.stdin.write("continue\n")
        child.stdin.flush()
        observed_events.append(event(child, "first-record-written-before-checkpoint"))
        child.kill()
        stdout, stderr = child.communicate(timeout=10)
    finally:
        if child.poll() is None:
            child.kill()
            child.communicate(timeout=10)
    assert child.returncode == -signal.SIGKILL and stdout == "" and stderr == ""
    after_crash = snapshot(root)
    assert after_crash["wiki/products/copper-whirler.md"] == PRODUCT
    crash_journal = json.loads(after_crash["replay-journal.json"])
    assert list(crash_journal["claims"]) == ["boarding"]
    assert crash_journal["claims"]["boarding"]["reason"] == "evidence-changed"
    resumed = run(root)
    assert resumed["applied"] == ["payment"] and resumed["recovered"] == ["ownership"], resumed
    assert sorted(resumed["holds"]) == ["ambiguous-item", "boarding", "time"], resumed
    boarding = resumed["holds"]["boarding"]
    assert boarding["reason"] == "evidence-changed"
    assert [(item["path"], item["heading"]) for item in boarding["changed"]] == [("evidence/plan.md", "Boarding")]
    assert resumed["holds"]["time"] == {
        "state": "review", "reason": "claim-conflict", "claim": "time",
        "expected": "- [claim:time] Workshop time is unconfirmed.", "actual": HUMAN,
        "proposed": "- [claim:time] The workshop starts at 10:00.",
    }
    assert trip.read_text() == TRIP.replace("- [claim:payment] Payment is pending.", PAID).replace(
        "- [claim:time] Workshop time is unconfirmed.", HUMAN,
    )
    assert (root / "wiki/products/copper-whirler.md").read_text() == PRODUCT
    assert len(list((root / "wiki/products").glob("*.md"))) == 1
    after_resume = snapshot(root)
    final = run(root)
    assert final == {"applied": [], "recovered": [], "holds": resumed["holds"]}, final
    assert delta(after_resume, snapshot(root)) == {}
    return {
        "firstPassExit": child.returncode, "events": observed_events, "resumedPass": resumed, "finalReplay": final,
        "firstDiff": delta(before, after_crash), "resumeDiff": delta(after_crash, after_resume), "finalDiff": {},
    }


if __name__ == "__main__":
    destination = Path(sys.argv[1]).resolve()
    destination.mkdir(parents=True, exist_ok=True)
    run_root = Path(tempfile.mkdtemp(prefix="synthetic-replay-", dir=destination))
    receipt = {"runtime": sys.version, "baseline": baseline(run_root / "baseline"), "interrupted": interrupted(run_root / "interrupted")}
    write(run_root, "receipt.json", json.dumps(receipt, indent=2, sort_keys=True) + "\n")
    print(json.dumps({"status": "passed", "runRoot": str(run_root), "scenarios": 2, "unmet": 0}))
