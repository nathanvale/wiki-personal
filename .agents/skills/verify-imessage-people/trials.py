from fiction import CHAT_NAMES, HAND, POINTER, RIVER
from proof import snapshot
from layouts import compare
from revisions import revision_trials

RECORD = "person_river_valeport"
NAME = CHAT_NAMES[11]
SEAT = "- As of 2020-02-01, Confirmed fact: River saved me an aisle seat at the matinee."
BOOK = "- As of 2020-02-03, Confirmed fact: River offered to return my sketchbook on Friday."
COURIER = "- As of 2020-02-05, Confirmed fact: River clarified that a courier would return my sketchbook."
MAP = "- As of 2020-02-07, Confirmed fact: River bound the loose map pages for me."
COVER = "- As of 2020-02-09, Confirmed fact: River put a red cover on the map."
SLEEVE = "- As of 2020-02-11, Confirmed fact: River put the map in a waterproof sleeve."


def proposal(key, text, refs, section="Current relationship context", **changes):
    return dict(name=NAME, record_id=RECORD, path=RIVER, source_ids=[POINTER],
                context="River and I went to a matinee together.", summary="A matinee shared with River.",
                items=[dict(key=key, section=section, text=text, evidence=refs, **changes)])


def review(proof, day, handle):
    proof.source("start", "--cutoff", f"2020-02-{day:02}T00:00:00Z")
    seen = []
    for _ in range(30):
        batch = proof.source("next")
        if batch["kind"] == "finished":
            coverage = proof.source("coverage")
            assert coverage["finished"] and coverage["thread_count"] == 5
            assert coverage["people"] == 1 and coverage["unresolved_threads"] == 1
            assert coverage["counts"] == dict(reviewed=1, hold=1, group=1, automated=1, notification=1), coverage
            return seen
        assert batch["kind"] == "batch", batch
        chat, rows = batch["chat_id"], batch["messages"]
        if chat == 11:
            assert rows
            assert [r["created_at"] for r in rows] == sorted(r["created_at"] for r in rows)
            assert len({r["ref"] for r in rows}) == len(rows)
            phrases = {2: ["matinee", "aisle seat", "saving the seat"],
                       4: ["bring your sketchbook", "leave the desk clear"],
                       6: ["courier is returning", "look out for the courier"],
                       8: ["map pages", "bound those map pages"],
                       10: ["red cover"], 12: ["waterproof sleeve"],
                       14: ["sleeve leaked", "dry and safe"]}
            assert len(rows) == len(phrases[day])
            assert all(phrase in row["text"] for phrase, row in zip(phrases[day], rows)), (day, rows)
            if day > 2:
                assert batch["context"], "later review lacks earlier messages"
            handle(rows, batch)
            if day == 2:
                reopened = proof.source("next")
                assert reopened["token"] == batch["token"] and reopened["messages"] == rows

            seen.extend(rows)
            proof.source("ack", batch["token"], "--result", "reviewed", "--person", RECORD)
        elif chat == 12:
            proof.filing("queue", payload=dict(name="Robin", record_id="unverified_robin", path="wiki/people/robin.md", source_ids=[], items=[],
                                               evidence=[rows[0]["ref"]], hold="Which Robin owns this unverified handle?"))
            proof.source("ack", batch["token"], "--result", "hold")
        else:
            assert chat in (14, 15), f"unexpected thread {chat}"
            proof.source("ack", batch["token"], "--result", "automated" if chat == 14 else "notification")
    raise AssertionError("source failed to finish after 30 batches")


def trial_run(p):
    blank = snapshot(p.wiki)
    p.cli("first-lookup", [
        ("missing-pointer", ["find", "record", "--query", POINTER], {"data.answer": "none"}),
        ("missing-record", ["find", "record", "--query", RECORD], {"data.answer": "none"}),
        ("shared-alias", ["find", "record", "--query", "Robin"], {"data.answer": "several", "data.matches.length": 2}),
    ])
    target = p.wiki / RIVER
    queued = []
    def queue(rows, key, text, indices, **extra):
        refs = [rows[i]["ref"] for i in indices]
        revisions = {rows[i]["ref"]: rows[i]["revision"] for i in indices}
        payload = proposal(key, text, refs, revisions=revisions, **extra)
        preview = p.filing("queue", payload=payload)
        queued.append((preview, refs, payload))
        return preview

    rows = review(p, 2, lambda rows, b: queue(rows, "aisle-seat", SEAT, [1, 2]))
    assert [r["is_from_me"] for r in rows] == [True, False, True]
    create, seat_refs, _ = queued[-1]
    assert create["action"] == "Create" and SEAT in create["diff"]
    retry = proposal("seat-at-matinee", SEAT.replace("an aisle seat", "a seat by the aisle"), seat_refs)
    waiting = p.filing("queue", payload=retry)
    assert waiting["needs_edit"] and waiting["version"] == create["version"]
    card = p.filing("preview", create["version"])
    assert card["proposal"]["items"][0]["evidence"] == seat_refs
    assert len([row for row in p.filing("resume")["queue"] if row["name"] == NAME]) == 1
    assert "Robin" in str(p.filing("resume")["queue"])
    p.stage("01-preview", blank, create["diff"])
    assert p.filing("preview", create["version"])["diff"] == create["diff"]
    receipt = p.filing("approve", create["version"])
    assert receipt["status"] == "filed", receipt
    p.stage("01-create", blank, create["diff"], RIVER)
    assert target.read_text().count(SEAT) == 1
    assert target.read_text().count("## Evidence") == 1
    assert "example.invalid" not in target.read_text()
    assert len(list((p.wiki / "wiki/people").glob("*.md"))) == 3
    p.cli("validate-create", [
        ("one-pointer", ["find", "record", "--query", POINTER], {"data.answer": "one", "data.matches.0.path": RIVER}),
        ("one-record", ["find", "record", "--query", RECORD], {"data.answer": "one", "data.matches.0.path": RIVER}),
        ("family-complete", ["families", "check"], {"data.findings.length": 0}),
        ("evidence-complete", ["evidence", "check"], {"data.findings.length": 0}),
    ])
    target.write_text(target.read_text().replace("## Context\n", "## Context\n\n" + HAND + "\n"))
    handwritten = snapshot(p.wiki)
    rows = review(p, 4, lambda rows, b: queue(rows, "return-book", BOOK, [0, 1]))
    assert len(rows) == 2 and len({r["created_at"] for r in rows}) == 1
    assert {r["is_from_me"] for r in rows} == {False, True}
    update, book_refs, book_input = queued[-1]
    assert update["action"] == "Update" and BOOK in update["diff"]
    p.stage("02-preview", handwritten, update["diff"])
    assert p.filing("approve", update["version"])["status"] == "filed"
    updated = p.stage("02-update", handwritten, update["diff"], RIVER)
    assert all(target.read_text().count(t) == 1 for t in [BOOK, SEAT, HAND])
    def reject_replay(rows, _batch):
        raise AssertionError(f"Completed review yielded new evidence: {rows}")

    assert not review(p, 4, reject_replay)
    repeat = p.filing("queue", payload=book_input)
    assert repeat["action"] == "No change" and not repeat.get("diff"), repeat
    p.stage("03-replay", updated)
    before_line = next(line for line in target.read_text().splitlines() if BOOK in line)
    reason = "River corrected who would return the book; the earlier offer remains dated evidence."
    review(p, 6, lambda rows, b: queue(rows, "return-book", COURIER, [0], replace=before_line, reason=reason))
    correction, correction_refs, _ = queued[-1]
    assert BOOK in correction["diff"] and COURIER in correction["diff"]
    assert reason in str(correction), correction
    assert p.filing("approve", correction["version"])["status"] == "filed"
    revised = p.stage("04-correction", updated, correction["diff"], RIVER)
    note = target.read_text()
    assert BOOK not in note and note.count(COURIER) == 1
    assert all(ref in note for ref in seat_refs + book_refs + correction_refs)
    for ref in [seat_refs[0], book_refs[0], correction_refs[0]]:
        assert ref in str(p.source("reopen", ref))
    pending = p.filing("resume")["queue"]
    assert "hold" in str(pending) and "Which Robin" in str(pending), pending
    for path in blank:
        assert blank[path] == revised[path], path
    hold = next(card for card in pending if card["status"] == "hold")
    assert len(hold["evidence"]) == 1
    held_exchange = p.source("reopen", hold["evidence"][0])
    assert held_exchange["ref"] == hold["evidence"][0] and "It is Robin." in held_exchange["text"]
    compare(p.evidence, correction, hold, COURIER[2:])
    p.stage("05-ambiguity", revised)
    review(p, 8, lambda rows, b: queue(rows, "map-pages", MAP, [1], section="Facts"))
    recovery, map_refs, _ = queued[-1]
    assert p.filing("approve", recovery["version"], "--prepare-only")["status"] == "approved"
    assert p.filing("write", recovery["version"])["status"] == "written"
    written = p.stage("06-interrupted-after-write", revised, recovery["diff"], RIVER)
    assert p.filing("resume")["recovered"]
    assert not p.filing("resume")["recovered"]
    p.stage("06-resumed", written)
    assert target.read_text().count(MAP) == 1
    assert target.read_text().count(map_refs[0]) == 2
    review(p, 10, lambda rows, b: queue(rows, "map-cover", COVER, [0], section="Facts"))
    stale, _, original = queued[-1]
    target.write_text(target.read_text().replace(HAND, HAND + " It still fits."))
    user_edit = snapshot(p.wiki)
    refreshed = p.filing("approve", stale["version"])
    assert refreshed["status"] == "pending" and refreshed["version"] != stale["version"], refreshed
    p.stage("07-stale-approval", user_edit, refreshed["diff"])
    edited_input = proposal("map-cover", COVER.replace("the map.", "my map."), original["items"][0]["evidence"],
                            section="Facts", revisions=original["items"][0]["revisions"])
    edited = p.filing("edit", refreshed["version"], payload=edited_input)
    assert edited["status"] == "pending" and edited["version"] != refreshed["version"]
    assert edited["diff"] != refreshed["diff"] and "my map." in edited["diff"]
    assert p.filing("approve", edited["version"])["status"] == "filed"
    p.stage("07-refreshed", user_edit, edited["diff"], RIVER)
    assert HAND + " It still fits." in target.read_text()
    assert target.read_text().count(COVER.replace("the map.", "my map.")) == 1
    review(p, 12, lambda rows, b: queue(rows, "map-sleeve", SLEEVE, [0], section="Facts"))
    waiting, _, sleeve_input = queued[-1]
    before = snapshot(p.wiki)
    p.filing("skip", waiting["version"])
    assert waiting["version"] in str(p.filing("resume")["queue"])
    p.filing("decline", waiting["version"])
    again = p.filing("queue", payload=sleeve_input)
    assert again["status"] in ["declined", "no-change"] and not again.get("diff"), again
    paraphrase = proposal("waterproofing", SLEEVE.replace("put the map in a waterproof sleeve", "waterproofed the map with a sleeve"),
                          sleeve_input["items"][0]["evidence"], section="Facts", revisions=sleeve_input["items"][0]["revisions"])
    again = p.filing("queue", payload=paraphrase)
    assert again["status"] in ["declined", "no-change"] and not again.get("diff"), again
    p.stage("08-decisions", before)
    review(p, 14, lambda rows, b: queue(rows, "map-sleeve",
            "- As of 2020-02-13, Confirmed fact: River replaced the leaking sleeve and returned the dry map.",
            [0, 1], section="Facts"))
    new_sleeve, _, _ = queued[-1]
    assert new_sleeve["status"] == "pending" and new_sleeve["version"] != waiting["version"]
    p.stage("08-materially-new-evidence", before)
    p.source("start", "--cutoff", "2020-02-16T00:00:00Z")
    markers = []
    refs = set()
    pages = 0
    for _ in range(10):
        page = p.source("next")
        if page["kind"] == "finished":
            break
        if page["chat_id"] == 12:
            p.source("ack", page["token"], "--result", "hold")
            continue
        assert page["chat_id"] == 11
        pages += 1
        if pages > 1:
            assert any(row["ref"] in refs for row in page["context"])
        markers.extend(row["text"] for row in page["messages"])
        refs.update(row["ref"] for row in page["messages"])
        p.source("ack", page["token"], "--result", "reviewed", "--person", RECORD)
    assert markers == [f"Fictional page marker {i}." for i in range(70)]
    assert len(refs) == 70 and pages > 1
    assert p.source("coverage")["finished"]
    p.stage("09-overlapping-pages", before)
    assert p.filing("decline", new_sleeve["version"])["status"] == "declined"
    revision_trials(p, RECORD, RIVER, proposal)
    return dict(trials=9, tied_message_count=len(refs), source_pages=pages, decisions="skip, decline, suppressed replay and materially new evidence", commands=p.steps)
