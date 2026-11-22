# Wiki CLI glossary

This file is the source of truth for the words the wiki CLI owns: a wiki and
its records, the family table, filing, the checks the CLI runs and what they
report. No other glossary defines them. `GLOSSARY-MAP.md` names the glossaries
that own every other word.

Nathan settles a term. A term with a `_From_` line is accepted, and that line
names the ruling it comes from. Every other term is proposed.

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
_From_: Nathan's ruling of 19 November 2026 (21:00 AEDT), accepting wiki root and the `--wiki` option in place of vault.

**Wiki folder**:
The `wiki/` folder inside a wiki root. It holds the family folders, the
family-free folders and, when present, the ledgers. The engine fixes its name.
_Avoid_: vault; wiki (for the folder: a wiki is the whole), wiki notes (the engine has its own notes folder inside the wiki folder)
_From_: Nathan's ruling of 19 November 2026 (21:58 AEDT), choosing wiki folder over wiki notes.

**Note**:
One Markdown file inside the wiki folder. It holds knowledge. A family
template, a design doc and an instruction file such as `AGENTS.md` are not
notes.
_Avoid_: page (the engine's word); document
_From_: Nathan's ruling of 19 November 2026 (22:18 AEDT), making a note only a Markdown file inside the wiki folder.

**Record**:
A note that owns one thing, such as one person or one project, and belongs to
a record family. In everyday speech a record may be named by its family: a
Person note or a Reference note is a record.
_Avoid_: entity (the engine's page type); entry
_From_: Nathan's ruling of 19 November 2026 (22:15 AEDT), keeping record as the precise word with Person note and Reference note still allowed.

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
_From_: Nathan's ruling of 19 November 2026 (22:16 AEDT), using defined for what the family table says and installed for what is in a wiki.

**Installed family**:
A defined family whose family template is in a wiki. Where the wiki uses a
gate policy, the family's heading rule is in that policy too.
_From_: Nathan's ruling of 19 November 2026 (22:16 AEDT), using defined for what the family table says and installed for what is in a wiki; gate policy made optional by his ruling of 22 November 2026 (22:41 AEDT).

**Reserved family**:
A record family that the family table names with a family folder and no
family template yet.

**Contact base**:
The properties that every record of someone Nathan can contact shares: its
aliases and its contact sources. The person, me and organization families are
each built from it.
_From_: Nathan's ruling of 22 November 2026 (17:56 AEDT).

**Contact source**:
A pointer, such as a Google contact ID, to where a contact's canonical details
are kept. A record stores the pointer, never a copy of the phone number or email.
_From_: Nathan's ruling of 22 November 2026 (17:56 AEDT).

**Family-free folder**:
A folder inside the wiki folder that holds records of any family or none. The
inbox folder and the archive are family-free.
_From_: Nathan's ruling of 22 November 2026 (17:29 AEDT).

**Unfiled**:
Said of a note in the inbox folder. Nathan copies notes there from an old
vault and files each one himself; no rule checks a note until it is filed.
_From_: Nathan's ruling of 22 November 2026 (17:29 AEDT): he sorts the inbox by eye, not an agent.

**Inbox folder**:
The family-free folder inside the wiki folder where unfiled notes wait.
_Avoid_: inbox (unqualified: the engine owns Inbox)
_From_: Nathan's ruling of 22 November 2026 (21:23 AEDT).

**Filing**:
Turning an unfiled note into a record in its family folder. Nathan names the
family; filing changes the note's shape, never his choice of family.
_From_: Nathan's ruling of 22 November 2026 (21:23 AEDT).

**Filing plan**:
The read-only view of one filing: the record the note would become and every
finding it would still have. Applying it is a separate step Nathan runs.
_Avoid_: proposal (the vault context's word)
_From_: Nathan's ruling of 22 November 2026 (21:23 AEDT).

**Source format**:
The way one old vault writes a note, such as the playground's short person
notes or the legacy vault's long profiles. Filing keeps what fits the chosen
family and links to the old note for what does not.
_From_: Nathan's ruling of 22 November 2026 (21:26 AEDT).

**Record check**:
Every rule about one record on its own: its folder, family, tags, headings,
title, summary, links and body. Two records that share a record ID, a contact
source, or a title or alias within one family form a duplicate group, which is
not a record check.
_From_: Nathan's ruling of 22 November 2026 (21:23 AEDT).

**Family template**:
The Markdown file a new record of one family starts from.
_Avoid_: template (unqualified: Template is the repository that makes repositories)

**Heading rule**:
The record of which headings a family's records carry, in what order, and
which may be left out when empty. Once it sits in a gate policy it may be
called a gate rule.
_Avoid_: heading template (the Personal plugin's key is `heading_templates`: it appears here only where the CLI reads or renders the gate policy)
_From_: Nathan's ruling of 19 November 2026 (22:22 AEDT), allowing gate rule as the everyday word for a heading rule in the gate policy.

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
_From_: Nathan's ruling of 19 November 2026 (22:11 AEDT), renaming the narrow term to fact line and leaving fact its everyday meaning.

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
_From_: Nathan's ruling of 19 November 2026 (22:21 AEDT), keeping `--pilot` as the Personal plugin's word, as with the engine's `--vault`.

### What a check reports

**Finding**:
One thing a check reports about one path, with a kind and a detail.
_Avoid_: issue, problem, violation, error

**Drift**:
A finding that an installed family template or heading rule differs from the
family table.

**Planned change**:
One change that an accepted rename would make to a wiki. Planning it changes
nothing.
_Avoid_: migration step

**Collision**:
A planned change that would move a file onto a path that already exists.

**Duplicate group**:
Two or more records that share a record ID or a contact source, or a title or
alias within one family.

**Match**:
One record that a search found, with what it matched on.

**Answer**:
What a search for a record comes to: none, one or several.
_Avoid_: verdict (the template's gates give a verdict), result (for a search answer: a command returns a command result), ruling (a ruling is one of Nathan's decisions)
_From_: Nathan's ruling of 19 November 2026 (22:19 AEDT), keeping answer for a search and calling his decisions rulings.

### Running the wiki

Words for operating the wiki, from Nathan's rulings of 19 and 22 November
2026. The CLI uses Me note, Section history, Untouched, Source locator and
Tool status. Its family templates start a record at Status active. The other
terms are accepted for intake work that has not been built yet.

**Candidate**:
A source the coordinator proposes for intake. Nathan picks which candidates go
in. The coordinator proposes at most ten at a time.
_From_: Nathan's ruling of 19 November 2026 (22:25 AEDT), accepting the eight terms drawn from his own grilling answers.

**Correction**:
A later source from the same sender that changes a fact already on a record.
It updates that record.
_From_: Nathan's ruling of 19 November 2026 (22:25 AEDT), accepting the eight terms drawn from his own grilling answers.

**Conflict**:
A later source that disagrees with a record and is not a correction. It goes
to Nathan for review.
_From_: Nathan's ruling of 19 November 2026 (22:28 AEDT), sending every later source that is not a correction to him for review.

**Skipped source**:
A source Nathan chose not to take in. It is recorded as rejected, so it is not
proposed again.
_Avoid_: skip record (the record of it is a rejected row in the engine's source ledger)
_From_: Nathan's ruling of 19 November 2026 (22:25 AEDT), accepting the eight terms drawn from his own grilling answers.

**Refresh date**:
The date by which a source must be checked again to still count as fresh. A
sent email or a receipt keeps until its event ends, or for a year.
_From_: Nathan's ruling of 19 November 2026 (22:25 AEDT), accepting the eight terms drawn from his own grilling answers.

**Section history**:
For each section of one record, when it was added, when it last changed, how
many times it changed and any earlier names, read from the record's history.
A section since removed is listed with the day it went.
_From_: Nathan's ruling of 22 November 2026 (22:41 AEDT).

**Untouched**:
Said of a section that has not changed since it was added. A record needs at
least three commits over thirty days before any section is called untouched.
_From_: Nathan's ruling of 22 November 2026 (22:41 AEDT).

**Source locator**:
Where a source itself can be found, such as a Gmail message, as the source
ledger records it. Find record answers a source locator with the records that
the source's ledger row lists.
_From_: Nathan's ruling of 22 November 2026 (22:41 AEDT).

**Tool status**:
What the status command reports: that the command-line tool runs. It is not a
record's Status.
_From_: Nathan's ruling of 22 November 2026 (22:41 AEDT).

**Status**:
Where a record is in its life: seed while it is being planned, active while it
is happening, archived once it is done or dropped.
_Avoid_: stage (a stage is one of the three adoption stages)
_From_: Nathan's ruling of 19 November 2026 (22:25 AEDT), accepting the eight terms drawn from his own grilling answers.

**Reference note**:
A record in the reference family. It holds long research or instructions that
a later record can link back to.
_From_: Nathan's ruling of 19 November 2026 (22:25 AEDT), accepting the eight terms drawn from his own grilling answers.

**Me note**:
The one note about Nathan himself. It has everything a Person note has, plus
the me sections: identity and roles, personality and humour, family and
relationships, inner life, work and creative life, what lights him up, how he
shows up for others, pointers to his health note and working preferences, and
signals. It is the only record in
the me family, and it carries no assessment scores. Its family template is the
Person template followed by the me sections, which come from the headings of
the profile he already keeps.
_From_: Nathan's rulings of 19 November 2026: accepted at 22:25 AEDT, then made one note composed of the Person note and the me sections at 22:27 AEDT; me sections taken from his profile's headings by his ruling of 22 November 2026 (18:43 AEDT).

## Retired terms

These terms from the pilot are no longer used in this repository. Each line
states why it was retired, and by whose ruling where Nathan had ruled on it.

- **Routing verifier.** Retired on 22 November 2026 by Nathan's ruling (22:41 AEDT). Nothing in this repository uses it; its skill lives only on an unmerged dotfiles branch.
- **Hardened.** Retired on 22 November 2026 by Nathan's ruling (22:41 AEDT). No hardened checklist exists, and real notes were filed from 22 November 2026.
- **Ingest gate.** Retired on 22 November 2026. No code or installed skill in this repository uses it; its Personal plugin skill stayed on an unmerged pilot branch, and filing now uses the inbox folder and a filing plan.
- **Mined.** Retired on 22 November 2026. Never accepted, unused in code, and its definition ("through the engine's inbox") contradicts Nathan's 22 November 2026 rulings for the inbox folder, Filing and Filing plan.
- **Cutover.** Retired on 22 November 2026. Never accepted and unused in code; it referred to the old playground's vault routing file.
