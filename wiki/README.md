# Wiki

Most folders below are still empty, and the me note in `me/` is not written yet.

Each note is a Markdown file in one of these folders. People, the me note and organizations carry contact sources: pointers to where their contact details are kept, never copies. `bun run start family list --wiki .` shows which folders have a family template.

| Folder              | What belongs there                                                                                                                                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `me/`               | The me note: Nathan's person details plus identity, personality, family, inner life, work, what lights him up, how he shows up for others, pointers to his health note and working preferences, and signals. Read only the part a task needs. |
| `people/`           | One note per person.                                                                                                                                                                                     |
| `pets/`             | One note per animal in the household.                                                                                                                                                                    |
| `places/`           | One note per city, town, beach or road worth remembering. Somewhere run by someone you could book, pay or contact is an organization, from its first note.                                               |
| `organizations/`    | One note per company, venue, shop or other organization you could book, pay or contact, even before you do.                                                                                              |
| `areas/`            | Ongoing parts of life with no end date, such as home, health or money.                                                                                                                                   |
| `projects/`         | Work with an end: a trip, a purchase decision, a move.                                                                                                                                                   |
| `products/`         | One note per thing owned or being chosen.                                                                                                                                                                |
| `systems/`          | How a recurring routine or tool is set up, such as the household calendar.                                                                                                                               |
| `reference/`        | Durable facts kept for lookup that belong to no single project.                                                                                                                                          |
| `research/`         | Dated research snapshots recording what was true on their `created` date. After merge, edit only typos, broken links or `replaced_by`; put new findings in a new research note.                          |
| `source-artifacts/` | One note per original source, such as an email, booking or receipt, linking to where the original is kept.                                                                                               |
| `inbox/`            | Notes Nathan copies from an old vault, waiting for him to file them himself. No rule checks them until they are filed.                                                                                   |
| `archive/`          | Notes of any family that are finished or replaced, kept for history.                                                                                                                                     |

## Importing notes

Review every imported batch against these rules before filing:

- **Names:** Follow the title-based naming rule for every note, and ensure no file name appears in two folders.
- **Summaries:** Write a summary that states what the note is for rather than a vague opening sentence.
- **Provenance:** Record the original source (`repository@commit:path`) inside the note rather than only in the commit message, and ask before introducing a new front matter property.
- **Dates:** Every filed note carries `created` from the source's first appearance, and the note is imported through the CLI rather than copied in by hand.
- **Stale pointers:** Check every plain-text cross-repository pointer and note the fate of any target that is archived or moving.
- **Duplicates:** Check that the same fact is not maintained in two notes, such as a system runbook and its supporting research note.
- **Staleness:** Flag dated claims that are no longer true (such as installed tool versions) rather than rewriting them silently.
- **Redirects:** Keep an old-to-new map so downstream routes, skills, ADRs and ownership records are updated, and replace old source copies with tombstones instead of leaving second copies behind.
- **Privacy:** Confirm that no personal content enters `startup.md` or any note it points to, since agent sessions read those files.
- **Checklist:** Keep these import rules current in this guide so every future batch follows them.
