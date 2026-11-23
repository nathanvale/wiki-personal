import json
import os
import shutil
import subprocess
import sys
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
RIVER = "wiki/people/river-valeport.md"
POINTER = "google:people/c701"
HAND = "I wrote this myself.  My spacing stays."
OTHER = "wiki/reference/handwritten.txt"

CHAT_NAMES = {
    11: "River Valeport",
    12: "Robin",
    13: "Sketch circle",
    14: "Parcel robot",
    15: "System notices",
}
SCRIPTED = [
    (11, "01T09:00:00", True, "I'm running late for the matinee."),
    (11, "01T09:03:00", False, "I saved you an aisle seat."),
    (11, "01T11:00:00", True, "Made it. Thanks for saving the seat."),
    (11, "03T10:00:00", False, "I will bring your sketchbook back on Friday."),
    (11, "03T10:00:00", True, "Thanks, I will leave the desk clear."),
    (11, "05T11:00:00", False, "Correction: the courier is returning the sketchbook. I only arranged pickup."),
    (11, "05T11:05:00", True, "Got it, I will look out for the courier."),
    (11, "07T12:00:00", True, "The loose map pages were awkward to carry."),
    (11, "07T12:05:00", False, "I bound those map pages for you this morning."),
    (11, "09T12:00:00", False, "I put a red cover on the map you brought."),
    (11, "11T12:00:00", False, "Update: I put a waterproof sleeve around the map after the cover tore."),
    (11, "13T12:00:00", False, "The sleeve leaked. I replaced it and dropped off the dry map."),
    (11, "13T12:30:00", True, "Got it here, dry and safe. Thank you."),
    (12, "01T11:10:00", False, "It is Robin. Can we finish the poster?"),
    (13, "01T11:11:00", False, "Sketch circle group reminder."),
    (14, "01T11:12:00", False, "Automated shipment status. Reply STOP to unsubscribe."),
    (15, "01T11:13:00", False, "Automated service notice: verification code expired."),
] + [(11, "15T12:00:00", i % 2 == 0, f"Fictional page marker {i}.") for i in range(70)] + [
    (11, "17T12:00:00", False, "I will bring your signed program on Thursday."),
    (11, "17T12:01:00", False, "I can give you a lift to the hall."),
]
OPEN_NAMES = {21: "Olive Reedford", 22: "Ellis Ternwood"}
OPEN = [
    (21, "01T09:00:00", True, "You left an envelope in my bag after rehearsal?"),
    (21, "01T09:07:00", False, "A blank ticket for next Thursday, if you fancy being in the audience."),
    (21, "01T09:10:00", True, "Yes please. I'll take the back row."),
    (22, "01T10:00:00", False, "I put the cracked little bell back by the gate."),
    (22, "01T10:02:00", True, "You remembered where I found it! Thank you."),
    (21, "03T09:05:00", False, "The rehearsal moved. That ticket will get you in on Sunday instead."),
    (21, "03T09:07:00", True, "That works. Same back row for me."),
    (22, "03T14:00:00", True, "The bell finally rang today and made me laugh."),
]


def seed_person(folder, name, pointer, alias):
    slug = name.lower().replace(" ", "-")
    note = (ROOT / "templates/person.md").read_text()
    note = note.replace("{{title}}", name).replace("{{date}}", "2020-01-01")
    note = note.replace('record_id: ""', f'record_id: person_{slug.replace("-", "_")}')
    note = note.replace("aliases: []", f"aliases: {json.dumps(alias)}")
    note = note.replace("contact_sources: []", f'contact_sources: ["{pointer}"]\nsummary: "A fictional fixture record."')
    note = note[:note.index("## Context")] + f"## Context\n\n{HAND}\n\n## Evidence\n\n- [Fixture registration](../reference/handwritten.txt)\n"
    (folder / f"wiki/people/{slug}.md").write_text(note)


def setup(folder, open_ended=False):
    wiki = folder / "home"
    for child in ("templates", "wiki/people", "wiki/reference", "wiki/meta/ledgers"):
        (wiki / child).mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / "templates/person.md", wiki / "templates/person.md")
    (wiki / OTHER).write_bytes(b"Fictional handwriting: blue ink.  \r\n\r\n")
    for filename, key in [("source-ledger", "sources"), ("claim-ledger", "claims")]:
        (wiki / f"wiki/meta/ledgers/{filename}.json").write_text(json.dumps({key: {}}))
    if open_ended:
        seed_person(wiki, OPEN_NAMES[22], "google:people/c802", [])
    else:
        seed_person(wiki, "Robin Dustleigh", "google:people/c702", ["Robin"])
        seed_person(wiki, "Robin Fenbrook", "google:people/c703", ["Robin"])
    bin_dir = folder / "bin"
    bin_dir.mkdir()
    shutil.copy2(HERE / "fixtures/imsg", bin_dir / "imsg")
    (bin_dir / "python3").symlink_to(sys.executable)
    names = OPEN_NAMES if open_ended else CHAT_NAMES
    messages = []
    for index, (chat, stamp, mine, text) in enumerate(OPEN if open_ended else SCRIPTED, 1):
        messages.append(dict(id=index, chat_id=chat, guid=str(uuid.uuid5(uuid.NAMESPACE_DNS, f"fixture-{chat}-{index}")),
                             created_at=f"2020-02-{stamp}Z", is_from_me=mine, text=text, reactions=[]))
    chats = []
    for chat, name in names.items():
        sender = f"fixture-{chat}@example.invalid"
        participants = [sender, "other@example.invalid"] if chat == 13 else [sender]
        chats.append(dict(id=chat, guid=f"iMessage;{'+' if chat == 13 else '-'};{sender}", identifier=sender,
                          service="iMessage", is_group=chat == 13, participants=participants, name=name,
                          contact_name=name, last_message_at=max(m['created_at'] for m in messages if m['chat_id'] == chat)))
    (bin_dir / "messages.json").write_text(json.dumps(dict(chats=chats, messages=messages), indent=2))
    env = {**os.environ, "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull,
           "PATH": str(bin_dir) + os.pathsep + os.environ["PATH"], "PYTHONDONTWRITEBYTECODE": "1"}
    assert Path(shutil.which("imsg", path=env["PATH"])).resolve() == bin_dir / "imsg"
    for args in (["init", "-b", "main"], ["config", "user.name", "Fixture"],
                 ["config", "user.email", "fixture@example.invalid"], ["add", "templates", "wiki"],
                 ["commit", "-m", "Seed fictional wiki"]):
        subprocess.run(["git", *args], cwd=wiki, env=env, check=True, capture_output=True)
    return env
