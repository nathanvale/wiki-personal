# Wiki CLI glossary

This file is the source of truth for the words the wiki CLI owns: a wiki and
its records, the family table, filing, the checks the CLI runs and what they
report. No other glossary defines them. `GLOSSARY-MAP.md` names the glossaries
that own every other word.

Each term below is the word to use, with what it means and the words to avoid.

## Language

An `_Avoid_` line lists words not to use for its term. A note in parentheses
says when: it covers the words before it, back to the previous note or
semicolon. A word with no note after it is refused in every file and folder
name.

### A wiki and what it holds

**Wiki**:
One domain's Markdown knowledge: its records, family templates, evidence and,
when the engine runs on it, its ledgers. The engine and Obsidian call it a
vault.
_Avoid_: vault, second brain, knowledge base

**Wiki root**:
The folder that holds one wiki. The CLI's `--wiki` option takes a wiki root.
_Avoid_: vault, repo; domain home (for a wiki root: a domain home is the repository)

**Wiki folder**:
The `wiki/` folder inside a wiki root. It holds the family folders, the
family-free folders and, when present, the ledgers. The engine fixes its name.
_Avoid_: vault; wiki (for the folder: a wiki is the whole), wiki notes (the engine has its own notes folder inside the wiki folder)

**Note**:
One Markdown file inside the wiki folder. It holds knowledge. A family
template, a design doc and an instruction file such as `AGENTS.md` are not
notes.
_Avoid_: page (the engine's word); document

**Record**:
A note that owns one thing, such as one person or one project, and belongs to
a record family. In everyday speech a record may be named by its family: a
Person note or a Reference note is a record.
_Avoid_: entity (the engine's page type); entry

**Record ID**:
The stable identity of a record. It does not change when the record's title,
path or spelling does.
_Avoid_: slug, person ID

**Alias**:
Another name a reader might use to look for a record.

### Families

**Record family**:
The grouping of records by what they own, such as people, projects or
products. A family decides the record's folder, its family template and its
headings. Say family once the context is clear.
_Avoid_: type (the engine's native type); category, taxonomy; kind (for a family: a finding has a kind)

**Family table**:
The one table that defines every record family, the reserved families, the
family-free folders, the base tag, the discovery tags and the accepted renames.

**Family folder**:
The one folder inside the wiki folder that holds a family's records.

**Defined family**:
A record family that the family table gives a family template and a heading
rule.

**Installed family**:
A defined family whose family template is in a wiki. Where the wiki uses a
gate policy, the family's heading rule is in that policy too.

**Reserved family**:
A record family that the family table names with a family folder and no
family template yet.

**Contact base**:
The properties that every record of someone Nathan can contact shares: its
aliases and its contact sources. The person, me and organization families are
each built from it.

**Contact source**:
A pointer, such as a Google contact ID, to where a contact's canonical details
are kept. A record stores the pointer, never a copy of the phone number or email.

**Family-free folder**:
A folder inside the wiki folder that holds records of any family or none. The
inbox folder and the archive are family-free.

**Unfiled**:
Said of a note in the inbox folder. Nathan copies notes there from an old
vault and files each one himself; no rule checks a note until it is filed.

**Inbox folder**:
The family-free folder inside the wiki folder where unfiled notes wait.
_Avoid_: inbox (unqualified: the engine owns Inbox)

**Filing**:
Turning an unfiled note into a record in its family folder. Nathan names the
family; filing changes the note's shape, never his choice of family.

**Filing plan**:
The read-only view of one filing: the record the note would become and every
finding it would still have. Applying it is a separate step Nathan runs.
_Avoid_: proposal (the vault context's word)

**Already filed**:
Said of an unfiled note whose fingerprint equals a source that a filed record
already holds: a file the record cites through a relative link or image, read
the way the Markdown renderer reads it, or a source ledger row that lists the
record. A citation into the unfiled folder, including one of the note itself,
does not count. Filing plan names that record and proposes
zero edits. A matching record ID names the record to update, but does not by
itself make a note already filed.

**Shortlist**:
What the `inbox shortlist` command reports: the unfiled notes in the inbox
folder, grouped into Ready for review and Hold by the filed people each note
names. It matches a filed person's title and aliases in the note's visible
text, their record ID in the note's `person_id` or `record_id` front matter or
its visible text, and their contact sources in the note's `contact_sources`
front matter. It writes nothing; Nathan still files each note himself.

**Ready for review**:
Said of an unfiled note on the shortlist that matches exactly one filed
person, with no conflicting identity evidence.

**Hold**:
Said of an unfiled note on the shortlist that matches no filed person or more
than one, that has an uncertain name, or whose identity evidence conflicts,
such as two record IDs, a record ID that no filed person has, a contact source
that belongs to a different filed person than its record ID or names, or front
matter that cannot be read. A contact source that no filed person has is not
a conflict on its own. A one-word name is uncertain when a capitalised
word follows it, as in "May Pike" or "May I", unless the two words are a
filed person's full name.

**Source format**:
The way one old vault writes a note, such as the playground's short person
notes or the legacy vault's long profiles. Filing keeps what fits the chosen
family and links to the old note for what does not.

**Record check**:
Every rule about one record on its own: its folder, family, tags, headings,
title, summary, links and body. Two records that share a record ID, a contact
source, or a title or alias within one family form a duplicate group, which is
not a record check.

**Family template**:
The Markdown file a new record of one family starts from.
_Avoid_: template (unqualified: Template is the repository that makes repositories)

**Heading rule**:
The record of which headings a family's records carry, in what order, and
which may be left out when empty. Once it sits in a gate policy it may be
called a gate rule.
_Avoid_: heading template (the Personal plugin's key is `heading_templates`: it appears here only where the CLI reads or renders the gate policy)

**Base tag**:
The tag every record carries.

**Discovery tag**:
A tag that says where a reader might look. One discovery tag can cross
families.
_Avoid_: label (a provenance label is a different thing); category

**Accepted rename**:
A change of a family name, a family folder or a heading that Nathan accepted
and that an existing wiki has to follow.
_Avoid_: migration

### Evidence in a record

**Fact line**:
One line under a record's Facts heading. It carries a link to its evidence.
_Avoid_: fact (for the line: a fact is any confirmed statement, wherever it sits in a record)

**Relationship claim**:
One line in a record's Current relationship context section. It carries an as-of
date, one provenance label and a link.
_Avoid_: claim (unqualified: the engine's claim ledger holds ledger claims)

**Ledger claim**:
One row in the engine's claim ledger.
_Avoid_: claim (unqualified)

**Provenance label**:
The words that say what kind of relationship claim a line is: Confirmed fact,
Nathan's report or Approved interpretation.
_Avoid_: tag (for a provenance label: a discovery tag is a different thing), status (for a provenance label: status is where a record is in its life)

**Assessment wording**:
Words that name a personality assessment or its results.

**Fingerprint**:
The SHA-256 of a source's content.
_Avoid_: checksum, digest; hash (unqualified)

**First failing day**:
The first date on which the engine fails an accepted ledger claim.
_Avoid_: lapse, expiry

### The tools around a wiki

**Engine**:
The Claude Obsidian core that owns a wiki's ledgers, transactions and lint.
_Avoid_: core (unqualified), Obsidian (the reader app is not the engine)

**Gate policy**:
An optional file that holds a wiki's heading rules under the name the wiki is
registered by. The file calls a registered wiki a pilot.
_Avoid_: policy (unqualified), config (for this file), gate (unqualified: the template's gates are its own checks), pilot (the Personal plugin's word: it appears here only where the CLI reads the gate policy)

### What a check reports

**Finding**:
One thing a check reports about one path, with a kind and a detail.
_Avoid_: issue, problem, violation, error

**Note check**:
The check that runs the pinned rumdl Markdown linter over a wiki root's notes
and family templates and fails on any Markdown finding. It names each file to
rumdl, so an ignore file such as `.gitignore` cannot hide one. It leaves out
the inbox folder and refuses a symlink inside the wiki folder or the
`templates/` folder.
_Avoid_: lint (the engine owns Lint), markdown lint, notes check

**Checked file**:
One Markdown file that the note check gave rumdl by name. A file counts when
it sits under the wiki folder or the `templates/` folder, has an extension that
rumdl treats as Markdown, such as `.md` or `.markdown` in any case, and is not
excluded by the rumdl settings file, which excludes the inbox folder. The
count of checked files is the check's `filesChecked`.

**Markdown finding**:
A finding of the note check: one rumdl rule that one note or family template
breaks at one line. The check groups Markdown findings by cause code, and each
one carries a repair.
_Avoid_: lint error

**Skipped outside link**:
A relative link in a checked file whose target lies outside the wiki root,
such as a link back to an old vault. The note check does not report it as a
Markdown finding. It lists the link under `externalLinksSkipped` instead.
_Avoid_: external link (for the skipped link: any web link is external)

**Absolute link**:
A link or image in a filed record whose target does not move with the wiki: a
`file:` URL in any letter case, or a path that starts with `/`, `\`, `~` or a
Windows drive letter. The family check reads each target the way the
Markdown renderer does, after it decodes entities: Markdown links and images,
and raw HTML `<a href>` and `<img src>`. It reports each absolute one and asks
for a path relative to the record's folder. Web links, mail links, in-page
anchors, and text inside code or HTML comments are not absolute links. The
inbox folder is not checked.
_Avoid_: broken link (the target can exist on this Mac), external link

**Contact check**:
The read-only check of each person note's Contact source against Google
contacts, through gog. It reads filed records in `wiki/people/` and person
cards in the inbox folder. A note with a Google contact source is agree when
Google's name for that contact matches the note's title, partly when only the
first or last name matches, differs when neither does, and stale when Google
no longer has the contact. A note without one is searched by the first word
of its title: attach names the one contact with the same name, ask lists
every candidate when several have the same name or any shares the first or
last name, and none means no contact matched. A one-word title is never
attach: it is ask with every contact whose first or last name is that word.
It refuses with `DOMAIN_CONTACTS_LOOKUP_FAILED` when gog answers with a field
of the wrong type, and reads a contact without a name as unnamed. It never
attaches a Contact source; filing does that after review.
Its refusal causes `DOMAIN_CONTACTS_GOG_MISSING`,
`DOMAIN_CONTACTS_CREDENTIALS_MISSING` and `DOMAIN_CONTACTS_LOOKUP_FAILED` are
narrower than the Google Contacts skill's single
`DOMAIN_CONTACTS_GOG_UNAVAILABLE` on purpose: each carries its own repair, so
do not align them.
_Avoid_: contact sync (for the check: it writes nothing), contacts check

**Drift**:
A finding that an installed family template or heading rule differs from the
family table.

**Planned change**:
One change that an accepted rename would make to a wiki. Planning it changes
nothing.
_Avoid_: migration step

**Note name**:
The file name every filed note carries: `slugOf(title).md`, where the title is
the `title` property or else the first H1. No note name carries a date. A note
in the archive keeps its folder and follows the same base-name rule.

**Name change**:
Moving a filed note to the path its `family` property and title give, together
with every relative link, `startup.md` route and `replaced_by` rewrite that the
move needs. `note-name plan` lists name changes without writing;
`note-name apply` makes them.

**`name-mismatch`**:
A family check finding when a filed note's base name differs from the one its
title gives, or when its title gives no name.

**`created-missing`**:
A family check finding when a research note has no ISO `created` date
(`YYYY-MM-DD`).

**`shared-note-name`**:
A family check finding when two or more filed notes share a base name.

**`replaced-by-unresolved`**:
A family check finding when `replaced_by` names no existing research note, or
names one whose `created` date is earlier than the note's own `created` date.

**Collision**:
A planned change or name change that would move a file onto a path that already
exists, or give two filed notes the same name.

**Kept original**:
A verified copy of a file `note-name apply` will change (each moved note and each
rewritten file, `startup.md` included), written under `.note-name-originals/`
in the wiki root and checked by sha256 before the first change. The apply
records each file's path, kept copy and hash, and removes the copies once it
completes.

**Note-name refusal causes**:
The cause codes `note-name plan` and `note-name apply` return when they refuse or fail.

- `DOMAIN_NOTE_NAME_COLLISION`: `note-name plan` or `note-name apply` refuses, unchanged, when two filed notes share a name or a target path already exists. Retitle one note so every filed note has a unique name, then run the command again.
- `DOMAIN_NOTE_NAME_TITLE_EMPTY`: `note-name plan` or `note-name apply` refuses, unchanged, when a filed note's title gives no name. Retitle the note with ASCII letters or digits, then run the command again.
- `DOMAIN_NOTE_NAME_LINK_UNREWRITABLE`: `note-name plan` or `note-name apply` refuses, unchanged, when a relative link that needs rewriting uses a form the command cannot rewrite. Write each listed link as an inline Markdown link, then run the command again.
- `DOMAIN_NOTE_NAME_APPLY_HELD`: The held-lock station, where `note-name apply` refuses, unchanged, with a handoff because another `note-name apply` holds the coordination lock for the wiki. Wait for the running `note-name apply` to finish, then run `status`.
- `DOMAIN_NOTE_NAME_APPLY_UNRESOLVED`: The unresolved-case station, where `note-name apply` refuses, unchanged, with a handoff because an earlier `note-name apply` for the wiki never finished and the wiki differs from its record. The refusal and `status` name each touched file's kept original and each path that differs. Copy each kept original back to its path (or restore the wiki from git when git holds those exact bytes) and remove each leftover file; `note-name apply` then runs again and clears the earlier case. `note-name plan` refuses under the same rule.
- `DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE`: A refused, unchanged station with a handoff when `note-name apply` cannot keep a verified copy of every file it would change, cannot open a transaction in the state store for the wiki, or stops before any effect starts. Check filesystem permissions on the state folder and run `status`.
- `DOMAIN_NOTE_NAME_APPLY_PARTIAL`: A failed, partially-completed station with a handoff when `note-name apply` confirmed moves and rewrites never started. `note-name apply` puts every touched file back from its kept original before it answers and says whether it did; run it again.
- `DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED`: A failed, unknown station with a handoff when a move or rewrite in `note-name apply` could not be confirmed on read-back or an operation failed. `note-name apply` puts every touched file back from its kept original before it answers and says whether it did; run it again.

**Duplicate group**:
Two or more records that share a record ID or a contact source, or a title or
alias within one family.

**Match**:
One record that a search found, with what it matched on.

**Answer**:
What a search for a record comes to: none, one or several.
_Avoid_: verdict (the template's gates give a verdict), result (for a search answer: a command returns a command result), ruling (a ruling is one of Nathan's decisions)

### Running the wiki

Words for operating the wiki. The CLI uses Me note, Section history, Untouched,
Source locator and Tool status. Its family templates start a record at Status
active. The other terms are accepted for intake work that has not been built
yet.

**Candidate**:
A source the coordinator proposes for intake. Nathan picks which candidates go
in. The coordinator proposes at most ten at a time.

**Correction**:
A later source from the same sender that changes a fact already on a record.
It updates that record.

**Conflict**:
A later source that disagrees with a record and is not a correction. It goes
to Nathan for review.

**Skipped source**:
A source Nathan chose not to take in. It is recorded as rejected, so it is not
proposed again.
_Avoid_: skip record (the record of it is a rejected row in the engine's source ledger)

**Refresh date**:
The date by which a source must be checked again to still count as fresh. A
sent email or a receipt keeps until its event ends, or for a year.

**Section history**:
For each section of one record, when it was added, when it last changed, how
many times it changed and any earlier names, read from the record's history.
A section since removed is listed with the day it went.

**Untouched**:
Said of a section that has not changed since it was added. A record needs at
least three commits over thirty days before any section is called untouched.

**Source locator**:
Where a source itself can be found, such as a Gmail message, as the source
ledger records it. Record find answers a source locator with the records that
the source's ledger row lists.

**Tool status**:
What the status command reports: that the command-line tool runs. It is not a
record's Status.

**Status**:
Where a record is in its life: seed while it is being planned, active while it
is happening, archived once it is done or dropped.
_Avoid_: stage (a stage is one of the three adoption stages)

**Reference note**:
A record in the reference family. It holds durable facts kept for lookup that
belong to no single project.

**Research note**:
A record in the research family, kept in `wiki/research/`. It records what was
true on its `created` date (the source's original date). After merge, only a
typo, a broken link or a `replaced_by` property may be edited; new findings go
in a new research note that links back to the old one.

**`replaced_by`**:
The front matter property on a superseded research note holding the base name
of the newer research note that replaces it. The old note stays in
`wiki/research/` so links to it keep working.

**Me note**:
The one note about Nathan himself. It has everything a Person note has, plus
the me sections: identity and roles, personality and humour, family and
relationships, inner life, work and creative life, what lights him up, how he
shows up for others, pointers to his health note and working preferences, and
signals. It is the only record in
the me family, and it carries no assessment scores. Its family template is the
Person template followed by the me sections, which come from the headings of
the profile he already keeps.

## Retired terms

These terms are no longer used in this repository. Each line states why.

- **Routing verifier.** Nothing in this repository uses it; its skill lives only on an unmerged dotfiles branch.
- **Hardened.** No hardened checklist exists, and real notes are already filed.
- **Ingest gate.** No code or installed skill in this repository uses it; its Personal plugin skill stayed on an unmerged pilot branch, and filing now uses the inbox folder and a filing plan.
- **Mined.** Never accepted, unused in code, and its definition ("through the engine's inbox") contradicts the definitions of inbox folder, Filing and Filing plan.
- **Cutover.** Never accepted and unused in code; it referred to the old playground's vault routing file.
