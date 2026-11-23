import hashlib
import json
import re
import subprocess
from datetime import datetime, timedelta, timezone

UTC = timezone.utc
PAGE = 32
OVERLAP = 8
REF = re.compile(r"imsg://chat/([a-f0-9]{24})/(\d{4}-\d\d-\d\d)/([a-f0-9]{24})\Z")


class SourceError(ValueError):
    pass


def instant(value):
    try:
        date = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if date.tzinfo is None:
            raise ValueError()
        return date.astimezone(UTC)
    except (AttributeError, TypeError, ValueError):
        raise SourceError("Expected an ISO 8601 timestamp with a timezone.") from None


def stamp(date):
    return date.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def digest(*values):
    data = json.dumps(values, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(data.encode()).hexdigest()[:24]


def read(command, *options):
    try:
        proc = subprocess.run(["imsg", command, *map(str, options), "--json"],
                              capture_output=True, check=True)
        rows = [json.loads(line) for line in proc.stdout.splitlines() if line.strip()]
        if any(not isinstance(row, dict) for row in rows):
            raise ValueError()
        return rows
    except (OSError, subprocess.CalledProcessError, ValueError):
        raise SourceError(f"imsg {command} failed or returned invalid JSON. Check the installed reader and its local read permission.") from None


def thread_key(chat):
    if chat.get("guid"):
        return digest("chat", chat["guid"])
    return digest("local-chat", chat.get("service"), chat.get("identifier"), chat["id"])


def inventory():
    limit = 64
    while True:
        chats = read("chats", "--limit", limit)
        if len(chats) < limit:
            break
        limit *= 2
    if any(type(c.get("id")) is not int for c in chats):
        raise SourceError("Chat inventory lacks a local chat ID. Check the reader version.")
    if len(set(thread_key(c) for c in chats)) != len(chats):
        raise SourceError("The reader returned conflicting chat identities. Resolve them before recording coverage.")
    return chats


def classification(chat):
    if chat.get("is_group") is True:
        return "group"
    if (chat.get("service") or "").lower() != "imessage":
        return "other_service" if chat.get("service") else "ambiguous_metadata"
    participants = chat.get("participants")
    if chat.get("is_group") is not False or not isinstance(participants, list):
        return "ambiguous_metadata"
    if len(participants) > 1:
        return "group"
    if len(participants) != 1 or not participants[0] or not chat.get("identifier"):
        return "ambiguous_metadata"
    return "pending"


def locate(thread):
    rows = read("group", "--chat-id", thread["chat_id"])
    if len(rows) != 1 or thread_key(rows[0]) != thread["key"] or classification(rows[0]) != "pending":
        raise SourceError("Chat identity or eligibility changed. Refresh the inventory with start.")
    return rows[0]


def page(chat_id, begin, end, limit):
    options = ["--chat-id", chat_id, "--end", stamp(end), "--limit", limit]
    if begin is not None:
        options.extend(["--start", stamp(begin)])
    rows = read("history", *options)
    if any(r.get("chat_id") != chat_id or type(r.get("id")) is not int
           or type(r.get("is_from_me")) is not bool for r in rows):
        raise SourceError("History has a missing identity or direction. Inspect this thread locally before resuming.")
    return rows


def chronological(chat_id, begin, end):
    limit = PAGE * 2
    while True:
        rows = page(chat_id, begin, end, limit)
        if len(rows) < limit:
            yield from sorted(rows, key=lambda r: (instant(r["created_at"]), r["id"]))
            return
        low = begin or datetime(1970, 1, 1, tzinfo=UTC)
        middle = (low + (end - low) / 2).replace(microsecond=0)
        if low < middle < end:
            yield from chronological(chat_id, begin, middle)
            yield from chronological(chat_id, middle, end)
            return
        limit *= 2


def ref_for(key, when, *identity):
    return f"imsg://chat/{key}/{when:%Y-%m-%d}/{digest(*identity)}"


def display(key, row, cutoff):
    when = instant(row["created_at"])
    identity = ("guid", row["guid"]) if row.get("guid") else ("local-row", row["id"])
    message = dict(ref=ref_for(key, when, *identity), created_at=stamp(when),
                   is_from_me=row["is_from_me"], text=row.get("text") or "")
    if row.get("reply_to_text"):
        message["reply_to_text"] = row["reply_to_text"]
    if row.get("reply_to_guid") or row.get("thread_originator_guid"):
        message["reply_to_id"] = digest("guid", row.get("reply_to_guid") or row["thread_originator_guid"])
    if row.get("is_reaction"):
        message["reaction"] = row.get("reaction_type")
        message["is_reaction_add"] = row.get("is_reaction_add")
        if row.get("reaction_emoji"):
            message["emoji"] = row["reaction_emoji"]
    reactions = []
    for r in row.get("reactions", []):
        date = instant(r["created_at"])
        if date < cutoff:
            reaction = dict(ref=ref_for(key, when, *identity, "reaction", r["id"]),
                            created_at=stamp(date), is_from_me=r["is_from_me"], type=r.get("type"))
            if r.get("emoji"):
                reaction["emoji"] = r["emoji"]
            reactions.append(reaction)
    message["reactions"] = sorted(reactions, key=lambda r: (r["created_at"], r["ref"]))
    return message


def versioned(item):
    fields = {key: value for key, value in item.items() if key != "reactions"}
    fields["revision"] = digest(fields)
    if "reactions" in item:
        fields["reactions"] = [versioned(reaction) for reaction in item["reactions"]]
    return fields


def next_batch(thread, cutoff):
    chat = locate(thread)
    old = thread.get("tail", {})
    begin = min((instant(pair[0]) for pair in old.values()), default=None)
    if begin is not None:
        begin = begin.replace(microsecond=0)
    processed, context, messages, following = {}, [], [], []
    earliest = thread.get("earliest")
    for row in chronological(chat["id"], begin, cutoff):
        msg = display(thread["key"], row, cutoff)
        pair = [msg["created_at"], digest(msg)]
        ref = msg["ref"]
        earliest = min(earliest or pair[0], pair[0])
        if ref in processed and processed[ref] != pair:
            raise SourceError("Conflicting versions of one message were returned. Re-read the thread.")
        if ref in processed:
            continue
        if old.get(ref) == pair:
            context.append(msg)
        elif len(messages) < PAGE:
            messages.append(msg)
        else:
            following.append(msg)
            if len(following) >= OVERLAP:
                break
            continue
        processed[ref] = pair
    if not messages:
        return None
    combined = {**old, **processed}
    ordered = sorted(pair[0] for pair in combined.values())
    floor = instant(ordered[-min(OVERLAP, len(ordered))]).replace(microsecond=0)
    if following:
        floor = min(floor, instant(messages[-1]["created_at"]).replace(microsecond=0))
    tail = {ref: pair for ref, pair in combined.items() if instant(pair[0]) >= floor}
    token = digest(thread["key"], stamp(cutoff), [(m["ref"], digest(m)) for m in messages], tail)
    result = dict(kind="batch", chat_id=chat["id"], thread=thread["key"], token=token,
                  contact_name=chat.get("contact_name") or chat.get("name"),
                  identifier=chat["identifier"], context=[versioned(m) for m in context[-OVERLAP:]],
                  messages=[versioned(m) for m in messages], following=[versioned(m) for m in following])
    ack = dict(key=thread["key"], token=token, earliest=earliest, tail=tail, count=len(messages))
    return result, ack


def evidence(ref, cutoff, threads):
    match = REF.fullmatch(ref)
    if not match:
        raise SourceError("Use the complete local evidence reference emitted by next.")
    key, day, _ = match.groups()
    thread = threads.get(key)
    if not thread:
        raise SourceError("The evidence belongs to a thread outside this inventory. Select the original state or refresh the review inventory.")
    chat = locate(thread)
    begin = instant(day + "T00:00:00Z")
    end = min(cutoff, begin + timedelta(days=1, seconds=1))
    if end <= begin:
        raise SourceError("The referenced day is outside the current review cutoff.")
    for row in chronological(chat["id"], begin - timedelta(seconds=1), end):
        msg = display(key, row, cutoff)
        if msg["ref"] == ref:
            return chat, msg, versioned(msg)
        for reaction in msg["reactions"]:
            if reaction["ref"] == ref:
                return chat, msg, dict(parent=msg["ref"], **versioned(reaction))
    raise SourceError("The referenced item is unavailable in the local reader.")


def surrounding(ref, cutoff, threads, before, after):
    chat, anchor, _ = evidence(ref, cutoff, threads)
    key = thread_key(chat)
    when = instant(anchor["created_at"])
    second = when.replace(microsecond=0)
    end = min(second + timedelta(seconds=1), cutoff)
    candidates = [display(key, row, cutoff) for row in chronological(chat["id"], second, end)]
    index = next((i for i, m in enumerate(candidates) if m["ref"] == anchor["ref"]), None)
    if index is None:
        raise SourceError("The referenced item changed during lookup. Reopen the evidence.")
    prior = candidates[:index]
    if len(prior) < before:
        extra = page(chat["id"], None, second, before - len(prior))
        extra.sort(key=lambda r: (instant(r["created_at"]), r["id"]))
        prior = [display(key, r, cutoff) for r in extra] + prior
    following = candidates[index + 1:]
    if len(following) < after and end < cutoff:
        for row in chronological(chat["id"], end, cutoff):
            following.append(display(key, row, cutoff))
            if len(following) == after:
                break
    return dict(anchor=anchor["ref"], before=[versioned(m) for m in prior[-before:]] if before else [],
                message=versioned(anchor), after=[versioned(m) for m in following[:after]])
