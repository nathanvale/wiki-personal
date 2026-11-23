import json
import re

from proof import save, snapshot


PROGRAM = "- As of 2020-02-17, Confirmed fact: River offered to bring my signed program on Thursday."
RIDE = "- As of 2020-02-17, Confirmed fact: River offered me a lift to the hall."
CHANGE = ("- As of 2020-02-18, Confirmed fact: The February 17 note recorded a Thursday handover. "
          "River corrected the arrangement to Friday at the library.")
DECISION = "- As of 2020-02-18, Confirmed fact: River arranged a taxi to the hall."
ORIGINAL = ["I will bring your signed program on Thursday.", "I can give you a lift to the hall."]
EDITED = ["Correction: Friday at the library for your signed program.", "Update: I booked you a taxi to the hall instead."]


def read_pair(proof, cutoff, expected_texts):
    proof.source("start", "--cutoff", cutoff)
    batch = proof.source("next")
    assert batch["kind"] == "batch" and batch["chat_id"] == 11
    rows = batch["messages"]
    assert [r["text"] for r in rows] == expected_texts
    assert all(re.fullmatch(r"[0-9a-f]{24}", r["revision"]) for r in rows)
    return batch, rows


def finish_pair(proof, batch, record):
    proof.source("ack", batch["token"], "--result", "reviewed", "--person", record)
    assert proof.source("next")["kind"] == "finished"


def edit_source_rows(proof):
    fixture = proof.scratch / "bin/messages.json"
    data = json.loads(fixture.read_text())
    replacements = dict(zip(ORIGINAL, EDITED))
    updated = []
    for row in data["messages"]:
        if row["text"] in replacements:
            row["text"] = replacements[row["text"]]
            updated.append(dict(guid=row["guid"], timestamp=row["created_at"], text=row["text"]))
    assert len(updated) == 2
    save(fixture, data)
    save(proof.evidence / "fictional-source-edits.json", updated)


def revision_trials(p, record, path, proposal):
    cutoff = "2020-02-19T00:00:00Z"
    target = p.wiki / path
    fence = "```markdown\n" + PROGRAM + "\n```"
    original = target.read_bytes()
    assert original.count(b"## Facts\n") == 1
    target.write_bytes(original.replace(b"## Facts\n", ("## Facts\n\n" + fence + "\n").encode()))
    baseline = snapshot(p.wiki)
    batch, old = read_pair(p, "2020-02-18T00:00:00Z", ORIGINAL)

    def spec(row, key, text, **fields):
        return proposal(key, text, [row["ref"]], section="Facts", revisions={row["ref"]: row["revision"]}, **fields)

    first = p.filing("queue", payload=spec(old[0], "signed-program", PROGRAM))
    assert first["status"] == "pending" and PROGRAM in first["diff"]
    p.stage("10-fenced-preview", baseline, first["diff"])
    assert p.filing("approve", first["version"])["status"] == "filed"
    with_program = p.stage("10-fenced-approval", baseline, first["diff"], path)
    assert target.read_bytes().count(fence.encode()) == 1
    outside_example = target.read_text().replace(fence, "")
    program_line = PROGRAM + " [iMessage](" + old[0]["ref"] + ")"
    assert outside_example.splitlines().count(program_line) == 1
    initial_ride = p.filing("queue", payload=spec(old[1], "ride-to-hall", RIDE))
    assert initial_ride["status"] == "pending"
    assert p.filing("decline", initial_ride["version"])["status"] == "declined"
    finish_pair(p, batch, record)

    edit_source_rows(p)
    batch, latest = read_pair(p, cutoff, EDITED)
    for before, after in zip(old, latest):
        assert (before["ref"], before["created_at"]) == (after["ref"], after["created_at"])
        assert before["revision"] != after["revision"]
        reopened = p.source("reopen", before["ref"])
        assert reopened["text"] == after["text"] and reopened["revision"] == after["revision"]
    reason = "River edited the original message. The earlier dated note recorded Thursday; the revised message says Friday."
    change = spec(latest[0], "signed-program", CHANGE, replace=program_line, reason=reason)
    preview = p.filing("queue", payload=change)
    assert preview["status"] == "pending" and reason in str(preview), preview
    assert program_line in preview["diff"] and CHANGE in preview["diff"]
    assert p.filing("approve", preview["version"])["status"] == "filed"
    accepted = p.stage("11-approved-source-edit", with_program, preview["diff"], path)
    assert target.read_bytes().count(fence.encode()) == 1
    note = target.read_text()
    assert note.count(CHANGE) == 1
    evidence_section = note.split("## Evidence", 1)[1]
    assert PROGRAM[2:] in evidence_section and old[0]["ref"] in evidence_section
    reconsider = spec(latest[1], "ride-to-hall", DECISION)
    new_ride = p.filing("queue", payload=reconsider)
    assert new_ride["status"] == "pending" and DECISION in new_ride["diff"], new_ride
    assert new_ride["version"] != initial_ride["version"]
    p.stage("11-declined-source-edit", accepted, new_ride["diff"])
    assert p.filing("decline", new_ride["version"])["status"] == "declined"
    finish_pair(p, batch, record)
    p.source("start", "--cutoff", cutoff)
    assert p.source("next")["kind"] == "finished"
    for payload in [change, reconsider]:
        replay = p.filing("queue", payload=payload)
        assert replay["action"] == "No change" and replay["diff"] == "", replay
    p.stage("11-source-edit-replay", accepted)
