import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def local_path(root, name):
    path = (root / name).resolve()
    path.relative_to(root)
    return path


def durable_write(path, text, create=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        stream.write(text)
        stream.flush()
        os.fsync(stream.fileno())
    try:
        if create:
            os.link(temporary, path)
        else:
            os.replace(temporary, path)
        descriptor = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(descriptor)
        finally:
            os.close(descriptor)
    finally:
        temporary.unlink(missing_ok=True)


def evidence_text(root, binding):
    path = local_path(root, binding["path"])
    if not path.is_file():
        return None
    text = path.read_text()
    heading = binding.get("heading")
    if heading is None:
        return text
    sections = re.findall(r"^## (.+)\n([\s\S]*?)(?=^## |\Z)", text, re.MULTILINE)
    matches = [body.strip() + "\n" for title, body in sections if title == heading]
    return matches[0] if len(matches) == 1 else None


def evidence_hold(root, proposal):
    changed = []
    for binding in proposal["evidence"]:
        current = evidence_text(root, binding)
        if current != binding["snapshot"]:
            changed.append({
                "path": binding["path"],
                "heading": binding.get("heading"),
                "expectedSha256": digest(binding["snapshot"]),
                "actualSha256": None if current is None else digest(current),
            })
    return None if not changed else {"state": "review", "reason": "evidence-changed", "changed": changed}


def compare_claim(text, proposal):
    marker = f"- [claim:{proposal['claim']}] "
    matches = [] if text is None else [line for line in text.splitlines() if line.startswith(marker)]
    if len(matches) > 1:
        return {"state": "review", "reason": "duplicate-claim", "actual": matches}
    current = matches[0] if matches else None
    if current == proposal["after"]:
        return {"state": "applied"}
    if current != proposal["before"] or (text is not None and proposal["create"]):
        return {
            "state": "review", "reason": "claim-conflict", "claim": proposal["claim"],
            "expected": proposal["before"], "actual": current, "proposed": proposal["after"],
        }
    if text is None and not proposal["create"]:
        return {"state": "review", "reason": "record-missing", "claim": proposal["claim"]}
    return {"state": "pending"}


def barrier(name, enabled):
    if enabled:
        print(json.dumps({"event": name}), flush=True)
        if sys.stdin.readline().strip() != "continue":
            raise SystemExit("Synthetic replay barrier was not released.")


def save_journal(path, journal):
    content = json.dumps(journal, indent=2, sort_keys=True) + "\n"
    if not path.exists() or path.read_text() != content:
        durable_write(path, content)


def replay(root):
    if (root / "SYNTHETIC-ONLY").read_text() != "Disposable fictional replay inputs.\n":
        raise SystemExit("Use a marked disposable fictional replay root.")
    plan_text = (root / "approval.json").read_text()
    plan = json.loads(plan_text)
    journal_path = root / "replay-journal.json"
    journal = json.loads(journal_path.read_text()) if journal_path.exists() else {
        "approvalSha256": digest(plan_text), "claims": {},
    }
    if journal["approvalSha256"] != digest(plan_text):
        raise SystemExit("Approval changed. Prepare a new comparison and a new replay root.")
    save_journal(journal_path, journal)
    paused = os.environ.get("SYNTHETIC_REPLAY_BARRIERS") == "yes"
    barrier("approval-loaded", paused)
    applied = []
    recovered = []
    for proposal in plan["proposals"]:
        key = proposal["id"]
        prior = journal["claims"].get(key)
        if proposal.get("hold"):
            journal["claims"][key] = {"state": "review", "reason": proposal["hold"]}
            save_journal(journal_path, journal)
            continue
        held = evidence_hold(root, proposal)
        if held is not None:
            journal["claims"][key] = held
            save_journal(journal_path, journal)
            continue
        path = local_path(root, proposal["record"])
        text = path.read_text() if path.exists() else None
        compared = compare_claim(text, proposal)
        if compared["state"] == "pending":
            changed = proposal["prefix"] + proposal["after"] + "\n" if text is None else text.replace(
                proposal["before"], proposal["after"], 1,
            )
            durable_write(path, changed, create=proposal["create"])
            applied.append(key)
            barrier("first-record-written-before-checkpoint", paused and len(applied) == 1)
            compared = {"state": "applied"}
        elif compared["state"] == "applied" and (prior is None or prior["state"] != "applied"):
            recovered.append(key)
        journal["claims"][key] = compared
        save_journal(journal_path, journal)
    return {
        "applied": applied, "recovered": recovered,
        "holds": {key: value for key, value in journal["claims"].items() if value["state"] == "review"},
    }


if __name__ == "__main__":
    print(json.dumps(replay(Path(sys.argv[1]).resolve()), sort_keys=True))
