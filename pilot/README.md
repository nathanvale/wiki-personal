# Intake pilot

Two new records and one update came from five source notes. Review the [lamp](../wiki/products/benq-screenbar-pro.md), [return holiday](../wiki/projects/christmas-return-holiday-2026.md) and [contact-pointer change](../wiki/people/melanie-strang.md). The [expected outcomes](expected.md) were committed at `c9109d1` before testing either classifier.

## First pass and replay

| Original copy | First pass on both the disposable wiki and pilot branch | Replay against populated records |
| --- | --- | --- |
| lamp.md | Create product. The equipment note identifies the seller and describes the lamp installed on the monitor. | Found by title, same record bytes. |
| holiday.md | Create planned project. Follow the index to the dated checkpoints to distinguish an agreed itinerary, particular bookings and an outstanding pet condition. | Found by title, same record bytes. |
| sydney.md | Hold. The recovery note explicitly supersedes the old return itinerary. Its outward stay could warrant a separate record. | Same hold, no record created. |
| person-old.md | Update the single person_melanie record. The Google Contacts pointer was absent. Keep the existing title, ID, aliases and relationship text. | Found by ID and by contact pointer, same record bytes. |
| person-new.md | Hold as already represented. The filed person cites this source. | Same ID, same citation, no second person. |

Each source was copied byte-for-byte to an inbox under a private temporary directory. That directory started with `git archive 4dba467 wiki`. No live inbox file was an input. I acted as the manual filer, chose the families, looked up existing records, followed the evidence, then prepared the three edits locally. I repeated that process with the same reviewed content on the branch. Once copies are in the inbox, `find record` can return an inbox copy as a title match. I checked the returned path before counting a filed match.

The write-capable replay checked all five copy digests, queried filed destinations, compared the proposed record bytes, and would create a missing approved record or update the original person record from its known preimage. It declined an unexpected existing version. I ran it again after the records commit `0f7ef03`. Three records were already filed, two inputs stayed held and there were zero writes. Both `git diff --exit-code HEAD -- wiki` and `git status --porcelain -- wiki` were empty. The sandbox records matched the branch byte-for-byte. I also repeated all five CLI plans on the populated disposable wiki. Each returned the same outcome and plan data as on the first pass.

I resolved all nine Markdown link occurrences in the three records to local files, including the historical pointer already present on Melanie's record. Source links use this Mac's file URLs so they resolve in the nested worktree and the usual checkout. The contact-source ID was compared directly with the older card and resolved through `find record` to the existing wiki person. The raw messaging handle and source narrative were excluded from the update.

## What the existing CLI did

I ran `inbox shortlist` once over the five copies and `filing plan --record wiki/inbox/<copy> --family <family>` once per copy, each with `--wiki` set to the disposable root. “Ready” below means ready for a review of a person mention. I assessed its suitability as a filing destination separately.

| Copy | Default shortlist | Filing plan with the family I supplied | Judgment the filer still had to make |
| --- | --- | --- | --- |
| lamp | Hold, no person match | Product refused | Read the setup and purchase details, find the item, choose product. |
| holiday | Ready, Melanie by alias | Project refused | Melanie is a traveller. Open planning.md for the actual booking state. |
| sydney | Ready, Melanie by alias | Project refused | Follow the recovery note to distinguish historical proposals from current plans. |
| person-old | Hold, a name continuing after the alias could identify somebody else | Person refused | Keep the hold until the stable ID and source pointer reconcile with the canonical person. |
| person-new | Ready, Melanie by record ID | Proposed wiki/people/melanie.md | Check the existing full-title path. The preview flagged duplicate groups for record ID and two aliases, an incomplete person title and one borrowed date. It carried no contact pointer. |

Four plans exited 3 with `DOMAIN_PRECONDITION_UNMET`. Their sources lacked a `qmd://vault/context/` entry required by the converter. This included the holiday README from the playground itself. The fifth exited 0 and signalled the duplicate risk. The converter did not write a record. The filer retained the existing person instead of accepting the proposed new path.

**Observed effort.** Five copies, five explicit family selections for the planner, one batch shortlist, and five ground-truth lookups (two subject names, person ID, person alias and contact-source pointer). I reopened all five copied notes to check the retained or held evidence. The holiday additionally needed the linked plan and reconciliation. The lamp's index corroborated setup, and the person needed a comparison with the filed note. The read-only shortlist and plan made zero filing edits. Nathan did not run a timed filing session. The two eliminated misleading destinations are a count of suggestions, with no estimate of minutes saved.

The [observed CLI rows and SHA-256 fingerprints](observations.json) identify the exact copies, supporting notes and final record bytes.

## Prototype and recommendation

Run `bun run start inbox shortlist --wiki <disposable-root> --person-cards` for a batch of imported person cards. The option requires a readable source header with `type: person` before it offers a filed person as a candidate. All other inputs remain visible on Hold. An explicit person card still goes through the existing identity checks.

| Same five input files | Ready | Held | Wrong person destinations among Ready |
| --- | ---: | ---: | ---: |
| Existing mention search | 3 | 2 | 2 |
| Person-card option | 1 | 4 | 0 |

Both trip rows moved to Hold with empty candidates. The lamp stayed held and the two person rows kept their earlier dispositions. This option prevents a specific error during person intake. It does not classify all families, match an untyped person card or settle a conflict. The existing mention search is useful when the question is who appears in a note. The trip, product and person examples all fit existing families. Four converter refusals show limited input coverage, but three subjects are too few to specify another converter.

**For the next batch**, send clearly identified owned items and dated, source-reconciled plans straight to reviewable product and project drafts. For an existing person, an exact unique ID plus a new contact pointer supports a narrow reviewed update. Keep alias-only identities, uncertain ownership, conflicting itineraries and broader private narratives in Nathan's inbox. A clean duplicate warning or paid classifier answer alone gives no filing authority.

**Decisions for Nathan.** Should the outward Sydney stay have its own project? Until decided, the return project cites the reconciliation. Should a shopping shortlist alone warrant a 'being chosen' product record, or wait in the inbox? The lamp supplies purchase evidence and cannot settle that preference. The existing Melanie note already asks whether to promote any additional relationship material. This batch needed only her contact pointer.

## JEV evidence

The local Claude Code issue-label experiment ran a paid model against the same 75 test issues under successive label definitions. Session `e2c14934-090b-45b2-92a5-c99f13a785f1`, lines 2041 and 2043, contains the command and the tool result for the final JEV run. It reported 75 completed inferences, 211,999 tokens and 34 seconds. Lines 2047 to 2049 record rescoring. On Nathan's 11 labelled examples JEV matched 10 types, 5 states and 10 single-versus-bundled decisions. The final wording incorporated those labels. These are in-sample scores. The historical email-filing session read an earlier report of 157 messages moved and verified. The session's read was evidence recovery, not another paid classification run. The design review explicitly recorded that it sent no paid request. [Issue-label transcript](file:///Users/nathanvale/.claude/projects/-Users-nathanvale-code-herdr-projects/e2c14934-090b-45b2-92a5-c99f13a785f1.jsonl) · [Saved issue scores](file:///Users/nathanvale/.local/state/kernel-split/label-classifier-bakeoff/REPORT.md) · [Email review transcript, lines 108 and 110](file:///Users/nathanvale/.claude/projects/-Users-nathanvale-code-dotfiles--worktrees-jev-email-filing/4c0c932c-172f-4342-8c06-801c6d7eb31b.jsonl) · [Email design review, line 285](file:///Users/nathanvale/.claude/projects/-Users-nathanvale-code-dotfiles--worktrees-jev-email-filing/b1636cc6-08e8-42f0-9122-8d482a5a5c5a.jsonl) · [Historical filing report](file:///Users/nathanvale/code/my-second-brain-playground/projects/jev/inbox-filing-2026-10-30.md)

For this pilot I classified four wholly fictional notes manually and committed my answers before requesting inference. Both routes saw the exact same note text, invented person registry and eight questions. The manual judgments are mine, not a separately blinded human label set. After Nathan approved one call, Connectors returned a completed answer from `jev-1.14.0`, using 1,203 input and 343 output tokens. No real note, name, ID or source path was included. [Exact request](synthetic-request.json) · [Pre-call manual answers](synthetic-manual.json) · [Provider answer, distributions, usage and receipt ID](synthetic-result.json)

| Fictional case | Manual | JEV-assisted review |
| --- | --- | --- |
| A. Installed copper whirler, bookmarked sibling | Product, owned | Same. Review a record for the installed item. |
| B. Blue sifter, saved listing and closed cart | Product, considered | Same. Hold the filing preference. |
| C. Reserved future ferry with a known person mentioned | Project, planned | Same. Review a planned trip. |
| D. Shared nickname, exact registry ID | Person, P8 | Same. Match P8 and retain the directory pointer. |

JEV agreed on eight of eight answers and changed zero manual decisions. This establishes that one bundled request can express these distinctions. Four constructed cases do not measure accuracy on historical notes, prove a speed advantage over manual work, or test a human reviewer's effort. The observed improvement on the personal records came from the local source-type check.

## Checks

Family and evidence checks found zero issues across three records. Duplicate check found zero groups. Family drift found zero table differences (no external gate policy supplied), renames plan proposed zero changes, and notes check found zero Markdown issues in 11 files. The repository check passed, including 179 tests. Top-level help and shortlist help both ran. The kernel verification sweep passed 176 discovery checks. The specific person-card regression failed against the old parser (exit 2), then passed alongside the other 40 shortlist tests.

## Repeat the shortlist comparison locally

From this worktree, these commands copy the five originals into a fresh private directory. The two reports can be compared with the saved observations. Neither command sends data or changes the disposable wiki.

```sh
pilot_copy=$(mktemp -d)
git archive 4dba467 wiki | tar -x -C "$pilot_copy"
old_vault="$HOME/code/my-second-brain/context"
new_vault="$HOME/code/my-second-brain-playground"
copy_inbox="$pilot_copy/wiki/inbox"
cp "$old_vault/products/benq-screenbar-pro.md" "$copy_inbox/lamp.md"
cp "$new_vault/projects/christmas-return-holiday-2026/README.md" "$copy_inbox/holiday.md"
cp "$old_vault/projects/holiday-sydney-christmas-2026.md" "$copy_inbox/sydney.md"
cp "$old_vault/people/melanie.md" "$copy_inbox/person-old.md"
cp "$new_vault/people/melanie.md" "$copy_inbox/person-new.md"
bun run start inbox shortlist --wiki "$pilot_copy"
bun run start inbox shortlist --wiki "$pilot_copy" --person-cards
```
