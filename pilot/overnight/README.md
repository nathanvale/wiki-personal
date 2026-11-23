# Morning review, 24 November 2026

Review the small `find record --filed-only` code change separately from the disposable intake prototypes. The local comparisons show useful narrower previews, several safe holds and a real native citation failure. They do not establish general converter accuracy or time saved.

This is the report starter for MAG-184 through MAG-201. The coordinator owns the final cutoff, candidate snapshot, validation snapshot and MAG-202/203 report. Ticket rows below describe observed work, not tracker completion or permission to merge.

## Scope and evidence

The branch is `codex/intake-overnight`. The [original expectations](../expected.md) and [original fingerprints](../observations.json) predate these comparisons. Real-source work reused only the original pilot inputs and their already named evidence. Other comparisons used fictional fixtures. No fresh personal case or holdout was opened for this report. No private material was sent to a provider, no booking was made, and no wiki or source-vault note was changed by these trials.

Repository links here are relative. Runtime evidence paths use `$HOME`; expand it locally. Raw receipts stay outside Git.

| Evidence key | Exact local receipt or source |
| --- | --- |
| Lookup | Commit `21dadfe`; [lookup behavior](../../src/records/find.ts), [four filed-only regression cases](../../tests/records.test.ts) and [public command documentation](../../README.md). |
| Identity | `$HOME/.local/state/wiki-personal/intake-20261124/identity/results/MAG-185.json` through `MAG-189.json`. Each names its public commands, expected and observed values, checks and disposable files. |
| Product baseline | `$HOME/.local/state/wiki-personal/intake-20261124/product/runs/20261124T-product/summary.tsv`, command envelopes beside it, and `product/RESULTS.md` under the same dated state root. |
| Product alternative | `$HOME/.local/state/wiki-personal/intake-overnight/products/product-preview-w_6j9j4m/receipt.json`; four original-input comparisons plus eight fictional comparisons. Fault receipts: `products/sensitivity.json` under that overnight state root. [Method and limits](products/README.md). |
| Project | `$HOME/.local/state/wiki-personal/intake-overnight/projects-review/first.json`, `second.json`, `restored.json` and `stale-source.json`. [Manual review method](projects/README.md). |
| Citation | `$HOME/.local/state/wiki-personal/intake-overnight/projects-review/ui-observations.json`; generated copy receipt at `projects-citations-2/receipt.json` under that overnight state root. |
| Replay | `$HOME/.local/state/wiki-personal/intake-overnight/replay/synthetic-replay-rqtpr9iq/receipt.json`; fault receipts at `replay/sensitivity.json` under that overnight state root. [Process and limits](replay/README.md). |

The current individual identity receipts pass 44/44 checks: 4, 13, 17, 5 and 5 respectively. The older `rerun-summary.json` reports only eight MAG-187 checks; use the current per-ticket receipt for the later stale-approval and human-edit proof. These are bounded fixture checks, not an accuracy denominator for personal notes.

## Per-ticket result

| Ticket | Observed result | Evidence and boundary |
| --- | --- | --- |
| [MAG-184](https://linear.app/myagentdojo/issue/MAG-184) | Implemented the opt-in filed-only lookup before exact or partial selection. Inbox matches cannot mask filed records; ordinary lookup and archive eligibility remain. | Lookup. Four process-facing regression cases cover retained inbox copies, exact precedence, ledger filtering and missing or broken ledgers. Local branch candidate only. |
| [MAG-185](https://linear.app/myagentdojo/issue/MAG-185) | Typed fictional card resolves to its existing ID owner rather than a title-derived new path. Already cited input proposes no delta. | Identity `MAG-185.json`, 4/4 checks. Preview prototype, not a production writer. |
| [MAG-186](https://linear.app/myagentdojo/issue/MAG-186) | Renaming only the inbox copy preserves the canonical ID owner, existing citation and empty update diff. | Identity `MAG-186.json`, 13/13 checks. Stable fictional source locator retained. |
| [MAG-187](https://linear.app/myagentdojo/issue/MAG-187) | Applies only a fictional contact pointer and citation. Raw handle stays excluded. An intervening human pointer and prose edit survives; stale approval declines; re-preview then replay writes nothing. | Identity `MAG-187.json`, 17/17 checks, including independent file fingerprints. Disposable write qualification only. |
| [MAG-188](https://linear.app/myagentdojo/issue/MAG-188) | Current shortlist marks the contradictory card Ready; the pointer-aware prototype holds the differing ID and pointer owners with no delta. | Identity `MAG-188.json`, 5/5 checks. Production contradiction gap remains. |
| [MAG-189](https://linear.app/myagentdojo/issue/MAG-189) | Type gate changes six Ready to one Ready and five Held. Avoids three trip false positives and holds two valid untyped people. | Identity `MAG-189.json`, 5/5 checks. The false-positive benefit has an explicit coverage cost. |
| [MAG-190](https://linear.app/myagentdojo/issue/MAG-190) | Both original formats refuse in the public planner. The preview offers a local next action, but its message does not yet combine the missing format feature and next action on both originals. | Product baseline and alternative. Dedicated combined-refusal follow-up pending; do not count this ticket as qualified. |
| [MAG-191](https://linear.app/myagentdojo/issue/MAG-191) | Missing family produces a suggestion requiring confirmation. Ambiguous or contradictory selections remain held. Public planner requires a family and then refuses these source formats. | Product alternative, original product/project hint and choice rows plus fictional family rows. Fixed developer choices, not a timed user session. |
| [MAG-192](https://linear.app/myagentdojo/issue/MAG-192) | Public planner refuses the original legacy product; alternative produces an actual review body with seller, setup facts, source links and visible unmapped content. | Product alternative `original-product-preview`. Review body only; no generic adapter or filing. |
| [MAG-193](https://linear.app/myagentdojo/issue/MAG-193) | Removing all ownership-bearing evidence from the same fictional item produces a considered preview and holds filing preference. Active status alone does not establish ownership. | Product alternative `listing-only`. The earlier baseline changed only status and never passed the format gate, so it could not prove this distinction. |
| [MAG-194](https://linear.app/myagentdojo/issue/MAG-194) | Original setup keeps its source-updated 28 March context. A later fictional mention leaves the earlier draft bytes and setup date unchanged. | Product alternative `original-product-preview` and `later-mention`; no new installation observation inferred. |
| [MAG-195](https://linear.app/myagentdojo/issue/MAG-195) | Reading the linked dated plan increases supported distinctions from 1/5 to 5/5. Documents read increase from one to two. | Project. Manual judgments carry exact quoted support and source line numbers. Zero filing writes. |
| [MAG-196](https://linear.app/myagentdojo/issue/MAG-196) | Preserves six separate states: future plan, paid activity, booked room, unknown room payment, confirmed hotel without prepayment and unresolved pet permission. | Project. Index-only supports one state and holds five; linked plan supports all six. Historical saved evidence only. |
| [MAG-197](https://linear.app/myagentdojo/issue/MAG-197) | Explicitly replaces the older return while retaining outward accommodation context and holding the separate outward-project preference. | Project. One unresolved return becomes one scoped replacement; the retained outward fact and filing-preference hold remain. Three source documents read versus one. |
| [MAG-198](https://linear.app/myagentdojo/issue/MAG-198) | Actual main's relative citation opens the intended source in VS Code. Actual nested worktree's file URL remains inert. A generated native review copy with the citation rebased to its own directory opens that same source. | Citation. Review-copy alternative qualified; filed worktree link compatibility remains a finding. No original record repaired. |
| [MAG-199](https://linear.app/myagentdojo/issue/MAG-199) | A changed linked Boarding section holds that claim; unchanged Payment in the same source remains usable. | Replay. Changed dependency checked against immutable approval before application. Source changes after a completed filing remain unproved. |
| [MAG-200](https://linear.app/myagentdojo/issue/MAG-200) | Live human edit after approval load is preserved. Receipt shows expected, current and proposed workshop lines; only unaffected claims proceed. | Replay. Deterministic barrier before comparison. Concurrent uncooperative edits during final replacement remain unproved. |
| [MAG-201](https://linear.app/myagentdojo/issue/MAG-201) | Kill after first durable record write, before journal acknowledgement, resumes by recognizing existing content. Applies only Payment, preserves three holds and ends with zero-write replay. | Replay. First process exits -9; resume and final replay exit 0. Product exists once; final record and journal diffs are empty. |

## Replay and review caveats

The product journey records empty input diffs for all twelve comparisons. Its four planted faults were detected. It creates review output, not filed records. The project aid has byte-identical first, second and restored reports and zero source or filing writes. A changed disposable planning input correctly exits 3 rather than reusing its reviewed decisions.

The replay prototype's ordinary first pass applies four fictional claims and holds one ambiguous item. Its second pass applies zero claims, recovers zero writes and retains that hold. In the interrupted journey, resume recovers ownership, applies Payment and retains the changed-evidence, human-conflict and ambiguous-item holds. The subsequent replay changes no record, source, approval or journal file. Three planted faults were detected.

The native citation trial used Visual Studio Code 1.147.0, native Markdown Editor in read-only mode. Success was an actual click followed by the selected source file URL and `Melanie` heading. Existence checks alone were not counted. The browser rejected the additional local HTML file route; no workaround was attempted. Review copies are local runtime artifacts and depend on this Mac's directory layout.

No prototype establishes arbitrary Markdown interpretation, a broad source corpus, external reservation validity, concurrent production writers or unattended filing authority. Main, merge, installation and tracker closeout remain separate decisions. The coordinator will attach final validation and cutoff evidence without treating this starter as that snapshot.
