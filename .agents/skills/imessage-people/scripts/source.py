import argparse
import fcntl
import json
import os
import re
import sys
import tempfile
from collections import Counter
from datetime import datetime
from pathlib import Path

sys.dont_write_bytecode = True
from source_reader import (UTC, SourceError, classification, digest, instant, inventory,
                           next_batch, evidence, surrounding, stamp, thread_key)


def start(state, cutoff):
    end = stamp(instant(cutoff))
    previous = state.get("cutoff")
    if previous and not state["finished"]:
        if previous != end:
            raise SourceError(f"Resume the open review through {previous} before changing its cutoff.")
        return coverage(state)
    if previous and end < previous:
        raise SourceError(f"The last review reached {previous}. Choose an equal or later cutoff.")
    chats = inventory()
    threads = state.setdefault("threads", {})
    for thread in threads.values():
        thread["status"] = "unavailable"
        thread["count"] = 0
        thread.pop("reason", None)
    for chat in chats:
        key = thread_key(chat)
        thread = threads.setdefault(key, {"key": key})
        thread.update(chat_id=chat["id"], status=classification(chat), count=0)
    state.update(cutoff=end, finished=False, pending=None)
    return coverage(state)


def coverage(state):
    threads = list(state.get("threads", {}).values())
    counts = Counter(t["status"] for t in threads)
    reviewed = [t for t in threads if t["status"] in {"reviewed", "hold"}]
    people = {t["person"] for t in reviewed if t.get("person")}
    return dict(cutoff=state.get("cutoff"), finished=state.get("finished", False),
                thread_count=len(threads), counts=dict(counts), people=len(people),
                unresolved_threads=sum(1 for t in reviewed if not t.get("person")),
                threads=[{k: t[k] for k in ("key", "chat_id", "status", "earliest", "count",
                                             "completed_through", "reason") if k in t} for t in threads])


def next_item(state):
    for thread in sorted(state["threads"].values(), key=lambda t: t["chat_id"]):
        if thread["status"] != "pending":
            continue
        try:
            item = next_batch(thread, instant(state["cutoff"]))
        except (SourceError, KeyError, TypeError) as error:
            thread.update(status="incomplete", reason=str(error) if isinstance(error, SourceError)
                          else "Unexpected reader payload. Verify its schema and retry.")
            state["pending"] = None
            continue
        if item:
            result, state["pending"] = item
            return result
        status = thread.get("last_result", "reviewed") if thread.get("earliest") else "empty"
        thread.update(status=status, completed_through=state["cutoff"])
        thread.pop("reason", None)
    state.update(finished=True, pending=None)
    return dict(kind="finished", **coverage(state))


def acknowledge(state, token, result, person):
    pending = state.get("pending")
    if not pending or token != pending["token"]:
        raise SourceError("Batch token changed or was already acknowledged. Read next and the pending queue.")
    if person and (result != "reviewed" or not re.fullmatch(r"[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}", person)):
        raise SourceError("Pass a verified wiki record ID only with a reviewed batch.")
    thread = state["threads"][pending["key"]]
    person_key = digest("person", person) if person else None
    if person_key and thread.get("person") and thread["person"] != person_key:
        raise SourceError("This thread previously matched a different person. Queue an identity Hold and acknowledge it as hold.")
    thread.update(earliest=pending["earliest"], last_result=result)
    thread["tail"] = pending["tail"]
    thread["count"] += pending["count"]
    if person_key:
        thread["person"] = person_key
    if result in ("automated", "notification"):
        thread.update(status=result)
    if result != "reviewed":
        thread.pop("person", None)
    state["pending"] = None
    return dict(kind="acknowledged", result=result, token=token)


def execute(args, state):
    if args.command == "start":
        return start(state, args.cutoff)
    if args.command == "coverage":
        return coverage(state)
    if args.command in {"reopen", "context"}:
        cutoff = instant(state["cutoff"]) if state.get("cutoff") else datetime.now(UTC)
        if args.command == "context":
            if not (0 <= args.before <= 128 and 0 <= args.after <= 128):
                raise SourceError("Use 0 through 128 messages per side; anchor another lookup to extend it.")
            return surrounding(args.ref, cutoff, state.get("threads", {}), args.before, args.after)
        return evidence(args.ref, cutoff, state.get("threads", {}))[2]
    if "cutoff" not in state:
        raise SourceError("Begin a review with start --cutoff before requesting a batch.")
    if args.command == "resolve":
        thread = state["threads"].get(args.thread)
        if not thread or thread.get("status") != "hold":
            raise SourceError("Complete the source review and use the thread key of a held identity.")
        if not re.fullmatch(r"[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}", args.person):
            raise SourceError("Use the verified wiki record ID.")
        thread.update(person=digest("person", args.person), status="reviewed", last_result="reviewed")
        return coverage(state)
    if args.command == "ack":
        return acknowledge(state, args.token, args.result, args.person)
    return next_item(state)


def save(path, state):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, mode="w") as out:
        tmp = Path(out.name)
        try:
            json.dump(state, out, sort_keys=True)
            out.flush()
            os.fsync(out.fileno())
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)
    fd = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def main():
    parser = argparse.ArgumentParser(description="Review the local reader's direct iMessage threads.")
    parser.add_argument("--state", type=Path, required=True,
                        help="Private, per-wiki review directory outside any Git checkout")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("start").add_argument("--cutoff", required=True, help="Exclusive ISO 8601 timestamp")
    commands.add_parser("next")
    ack = commands.add_parser("ack")
    ack.add_argument("token")
    ack.add_argument("--result", choices=["reviewed", "automated", "notification", "hold"], required=True)
    ack.add_argument("--person", help="Verified wiki record ID")
    resolve = commands.add_parser("resolve", help="Bind a previously held, fully reviewed thread to its verified person")
    resolve.add_argument("thread")
    resolve.add_argument("--person", required=True)
    commands.add_parser("coverage")
    commands.add_parser("reopen").add_argument("ref")
    context = commands.add_parser("context")
    context.add_argument("ref")
    context.add_argument("--before", type=int, default=16)
    context.add_argument("--after", type=int, default=16)
    args = parser.parse_args()
    path = args.state.expanduser().resolve()
    if any((p / ".git").exists() for p in [path, *path.parents]):
        raise SourceError("Use a private review state directory outside Git.")
    os.umask(0o077)
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    if path.stat().st_mode & 0o077:
        raise SourceError("Use a private state directory with mode 0700.")
    with (path / "source.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        checkpoint = path / "source.json"
        state = json.loads(checkpoint.read_text()) if checkpoint.exists() else {}
        output = execute(args, state)
        if args.command in {"start", "next", "ack", "resolve"}:
            save(checkpoint, state)
        print(json.dumps(output, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (SourceError, OSError, ValueError) as error:
        sys.exit(str(error))
