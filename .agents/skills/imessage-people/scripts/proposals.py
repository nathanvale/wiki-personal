import argparse
import contextlib
import fcntl
import json
import os
import sqlite3
import subprocess
import sys
import uuid
from pathlib import Path

sys.dont_write_bytecode = True
from person_note import Hold, diff, digest, read_note, render, resolve_person, validate, validate_candidate, write_note


def encoded(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()


def git(root, *args):
    run = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    if run.returncode:
        raise ValueError("Choose the local wiki's main checkout and retry.")
    return run.stdout.strip()


def on_main(root):
    if Path(git(root, "rev-parse", "--show-toplevel")).resolve() != root or git(root, "branch", "--show-current") != "main":
        raise ValueError("Choose the wiki repository root checked out on main.")


@contextlib.contextmanager
def journal(root, state):
    git_dir = Path(git(root, "rev-parse", "--absolute-git-dir")).resolve()
    folder = Path(state).absolute() if state else git_dir / "imessage-people"
    if state and folder.resolve().is_relative_to(root):
        raise ValueError("Choose private state outside the wiki checkout.")
    if folder.is_symlink():
        raise ValueError("Use a real directory for private review state.")
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if folder.stat().st_mode & 0o077:
        raise ValueError("Use a private state directory with mode 0700.")
    path = folder / "proposals.sqlite3"
    if path.is_symlink():
        raise ValueError("Restore the ordinary private review journal.")
    with open(folder / "proposals.lock", "a+b", opener=lambda name, flags:
              os.open(name, flags | os.O_NOFOLLOW, 0o600)) as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        db = sqlite3.connect(path)
        db.row_factory = sqlite3.Row
        try:
            db.executescript("""
                PRAGMA secure_delete=ON;
                CREATE TABLE IF NOT EXISTS owner (root TEXT PRIMARY KEY);
                CREATE TABLE IF NOT EXISTS proposals (
                    version TEXT PRIMARY KEY, status TEXT, action TEXT, path TEXT,
                    request TEXT, spec TEXT, before BLOB, after BLOB, sha256 TEXT, reason TEXT);
                CREATE TABLE IF NOT EXISTS requests (request TEXT PRIMARY KEY, version TEXT);
                CREATE TABLE IF NOT EXISTS declined_evidence (
                    person TEXT, reference TEXT, PRIMARY KEY(person,reference));
                CREATE TABLE IF NOT EXISTS decisions (
                    person TEXT, item TEXT, reference TEXT, PRIMARY KEY(person,item,reference));
            """)
            owner = db.execute("SELECT root FROM owner").fetchone()
            if owner and owner[0] != str(root):
                raise ValueError("This private state belongs to another wiki. Choose its own state directory.")
            if not owner:
                db.execute("INSERT INTO owner VALUES (?)", (str(root),))
            db.commit()
            yield db
            db.commit()
        finally:
            db.close()


def evidence_token(ref, revision=None):
    return digest(encoded([ref, revision] if revision else ref))


def evidence_keys(spec, item, include_unversioned=False):
    person = digest(encoded(spec["record_id"]))
    key = digest(encoded(item["key"]))
    keys = set()
    for ref in item["evidence"]:
        revision = item.get("revisions", {}).get(ref)
        keys.add((person, key, evidence_token(ref, revision)))
        if include_unversioned:
            keys.add((person, key, evidence_token(ref)))
    return keys


def unreviewed(db, spec, item):
    for person, topic, reference in evidence_keys(spec, item):
        seen = db.execute("""
            SELECT 1 FROM decisions WHERE person=? AND item=? AND reference=?
            UNION ALL
            SELECT 1 FROM declined_evidence WHERE person=? AND reference=?
            LIMIT 1
        """, (person, topic, reference, person, reference)).fetchone()
        if seen is None:
            return True
    return False


def proposal(db, version):
    row = db.execute("SELECT * FROM proposals WHERE version=?", (version,)).fetchone()
    if row is None:
        raise ValueError("Unknown version. Use resume to see the current queue.")
    return row


def receipt(row):
    out = {key: row[key] for key in ("version", "status", "action", "path", "sha256")}
    out["diff"] = diff(row["path"], row["before"], row["after"]) if row["after"] is not None else ""
    if row["spec"]:
        spec = json.loads(row["spec"])
        out["name"] = spec["name"]
        if spec.get("hold"):
            out["evidence"] = spec.get("evidence", [])
        out["items"] = [{k: item[k] for k in ("key", "evidence", "revisions", "reason") if k in item}
                        for item in spec["items"]]
    if row["reason"]:
        out["reason"] = row["reason"]
    return out


def retire(db, version, status):
    db.execute("UPDATE proposals SET status=?, spec=NULL,before=NULL,after=NULL,reason=NULL WHERE version=?", (status, version))


def queue(db, root, spec, supersedes=None):
    validate(spec)
    request = digest(encoded(spec))
    if supersedes is None:
        previous = db.execute("SELECT p.* FROM requests r JOIN proposals p ON p.version=r.version WHERE r.request=?",
                              (request,)).fetchone()
        if previous:
            if previous["status"] in ("filed", "declined", "no-change"):
                return {"status": "no-change", "action": "No change", "diff": "", "path": previous["path"],
                        "reason": "This version or its reviewed edit was already " + previous["status"] + "."}
            return receipt(previous)
        for existing in active_rows(db):
            if json.loads(existing["spec"])["record_id"] == spec["record_id"]:
                return dict(receipt(existing), needs_edit=True,
                            next="Inspect the existing version. Merge the new evidence with edit before acknowledging the source.")
    active = [item for item in spec["items"] if not spec.get("hold") and unreviewed(db, spec, item)]
    spec = dict(spec, items=spec["items"] if spec.get("hold") else active)
    path = spec.get("path")
    before = after = reason = None
    try:
        path, before = resolve_person(root, spec)
        if not active:
            action, status = "No change", "no-change"
        else:
            after = render(root, before, spec, active)
            if before == after:
                action, status = "No change", "no-change"
            else:
                validate_candidate(path, before, after)
                action, status = "Update" if before is not None else "Create", "pending"
    except Hold as exc:
        action, status, reason = "Hold", "hold", str(exc)
        before = after = None
    if supersedes:
        retire(db, supersedes, "superseded")
    if status == "no-change":
        if supersedes:
            db.execute("UPDATE proposals SET status='no-change' WHERE version=?", (supersedes,))
        return {"action": action, "status": status, "path": path, "diff": "", "sha256": digest(before),
                "reason": "There is no new supported change to file."}
    version = uuid.uuid4().hex
    db.execute("INSERT INTO proposals VALUES (?,?,?,?,?,?,?,?,?,?)",
               (version, status, action, path, request, encoded(spec), before, after, digest(after), reason))
    if supersedes:
        db.execute("UPDATE requests SET version=? WHERE version=?", (version, supersedes))
    db.execute("INSERT OR REPLACE INTO requests VALUES (?,?)", (request, version))
    return receipt(proposal(db, version))


def require_status(row, *allowed):
    if row["status"] not in allowed:
        raise ValueError(f"This version is {row['status']}. Use resume to select an active version.")


def refresh(db, root, row):
    return queue(db, root, json.loads(row["spec"]), row["version"])


def verify_position(root, row):
    spec = json.loads(row["spec"])
    path, current = resolve_person(root, spec)
    if current is None and row["before"] is None and render(root, None, spec, spec["items"]) != row["after"]:
        raise Hold("The template changed. Review the refreshed note.")
    if path != row["path"]:
        raise Hold("The matching record moved. Review its current path.")
    return current


def record_decision(db, row, status):
    spec = json.loads(row["spec"])
    person = digest(encoded(spec["record_id"]))
    references = {evidence_token(ref) for ref in spec.get("evidence", [])}
    for item in spec["items"]:
        keys = evidence_keys(spec, item, include_unversioned=True)
        db.executemany("INSERT OR IGNORE INTO decisions VALUES (?,?,?)", keys)
        references.update(reference for _, _, reference in keys)
    if status == "declined":
        db.executemany("INSERT OR IGNORE INTO declined_evidence VALUES (?,?)",
                       [(person, reference) for reference in references])
    out = receipt(row)
    retire(db, row["version"], status)
    out.update(status=status)
    return out


def prepare(db, root, row):
    require_status(row, "pending", "skipped")
    if row["action"] == "Hold":
        raise ValueError("Resolve the hold with edit before approving a note.")
    try:
        current = verify_position(root, row)
    except Hold:
        return refresh(db, root, row)
    if current != row["before"]:
        return refresh(db, root, row)
    db.execute("UPDATE proposals SET status='approved' WHERE version=?", (row["version"],))
    db.commit()
    return receipt(proposal(db, row["version"]))


def complete(db, root, row, operation):
    if row["status"] == "filed":
        return receipt(row)
    require_status(row, "approved")
    on_main(root)
    if digest(row["after"]) != row["sha256"]:
        raise ValueError("The stored candidate failed its hash check. Restore private review state before filing.")
    try:
        current = verify_position(root, row)
    except Hold:
        return refresh(db, root, row)
    if current != row["after"]:
        if current != row["before"]:
            return refresh(db, root, row)
        if operation == "settle":
            raise ValueError("The approved bytes have not been written. Resume the approved change.")
        try:
            write_note(root, row["path"], current, row["after"])
        except (FileExistsError, FileNotFoundError, Hold):
            return refresh(db, root, row)
    if read_note(root, row["path"]) != row["after"]:
        raise ValueError("The written bytes changed before verification. Resume and review the destination.")
    if operation == "write":
        return dict(receipt(row), status="written")
    return record_decision(db, row, "filed")


def active_rows(db):
    return db.execute("SELECT * FROM proposals WHERE status IN ('pending','hold','skipped','approved') ORDER BY rowid").fetchall()


def run(db, root, args):
    op = args.operation
    if op == "queue":
        return queue(db, root, json.load(sys.stdin))
    if op == "resume":
        recovered = [complete(db, root, row, op) for row in active_rows(db) if row["status"] == "approved"]
        return {"recovered": recovered, "queue": [receipt(row) for row in active_rows(db)]}
    if op == "preview" and not args.version:
        rows = active_rows(db)
        return receipt(rows[0]) if rows else {"status": "empty", "queue": []}
    row = proposal(db, args.version)
    if op == "preview":
        result = receipt(row)
        if row["spec"]:
            result["proposal"] = json.loads(row["spec"])
        return result
    if op == "approve":
        if row["status"] == "filed":
            return receipt(row)
        if row["status"] != "approved":
            out = prepare(db, root, row)
            if args.prepare_only or out["status"] != "approved":
                return out
            row = proposal(db, row["version"])
        return receipt(row) if args.prepare_only else complete(db, root, row, op)
    if op in ("write", "settle"):
        return complete(db, root, row, op)
    require_status(row, "pending", "hold", "skipped")
    if op == "edit":
        return queue(db, root, json.load(sys.stdin), row["version"])
    if op == "decline":
        return record_decision(db, row, "declined")
    db.execute("UPDATE proposals SET status='skipped' WHERE version=?", (row["version"],))
    return receipt(proposal(db, row["version"]))


def main():
    parser = argparse.ArgumentParser(description="Review and file one version of a local person-note proposal.")
    parser.add_argument("--wiki", required=True, type=Path)
    parser.add_argument("--state", help="Private directory outside the checkout (default: repository git directory).")
    operations = parser.add_subparsers(dest="operation", required=True)
    for name in ("queue", "resume"):
        operations.add_parser(name)
    operations.add_parser("preview").add_argument("version", nargs="?")
    for name in ("approve", "edit", "skip", "decline", "write", "settle"):
        command = operations.add_parser(name)
        command.add_argument("version")
        if name == "approve":
            command.add_argument("--prepare-only", action="store_true")
    args = parser.parse_args()
    root = args.wiki.resolve(strict=True)
    on_main(root)
    with journal(root, args.state) as db:
        result = run(db, root, args)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    os.umask(0o077)
    try:
        main()
    except (ValueError, OSError, sqlite3.Error, KeyError, TypeError) as error:
        print(json.dumps({"error": str(error)}), file=sys.stderr)
        sys.exit(1)
