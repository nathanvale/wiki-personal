# Morning review, 24 November 2026

The wiki's public front door is [src/cli.ts](../../src/cli.ts). From this checkout, use the existing Bun CLI to inspect a subject before preparing a manual filing:

```sh
bun run start --help
bun run start find record --wiki . --query "<subject>" --filed-only
```

Replace `<subject>` with a name, stable ID or source pointer. The new `--filed-only` option excludes inbox copies before matching and preserves ordinary lookup when omitted. A missing source ledger or an empty result does not prove a record is absent. The [public commands](../../README.md#wiki-commands) read the wiki; Nathan still decides and makes a filing. `inbox shortlist --person-cards` is a reachable opt-in person-card view, while `filing plan` still refuses four of the five original inputs described below.

The Python files under `pilot/overnight/` are disposable developer experiments for previews, citations and replay. They are not Nathan's filing interface. Ordinary wiki lookup and review require no Python experiment runner.

The original five-input pilot produced two reviewed new records and one narrow update on the task branch. The later reserved comparison found no review-output advantage from the assisted workflow: both local-model arms produced two false final destinations and no usable drafts. Retain manual evidence review; do not make the assisted route the default filer. The branch remains a local candidate; this report supplies no acceptance, merge, installation or further filing authority.

## Original five inputs: first pass and replay

Review the three branch records: [owned lamp](../../wiki/products/benq-screenbar-pro.md), [planned return holiday](../../wiki/projects/christmas-return-holiday-2026.md) and [existing person pointer update](../../wiki/people/melanie-strang.md). Their [expected outcomes](../expected.md) were committed at `c9109d1` before the original tools ran. The [original pilot report](../README.md) explains the source judgments and [fingerprints](../observations.json).

| Copied input | First pass | Second pass against populated records |
| --- | --- | --- |
| `lamp.md` | Create one product from the seller and recorded installed setup. | Same filed title and record bytes; no write. |
| `holiday.md` | Create one planned return project after following dated booking checkpoints. Keep paid activity, confirmed stays and unresolved pet permission separate. | Same project and record bytes; no write. |
| `sydney.md` | Hold the historical return proposal. Retain wider outward-trip context without choosing a separate project. | Same hold; no new record. |
| `person-old.md` | Add only the missing contact-source pointer and its citation to the unique existing person. | Same ID, pointer and record bytes; no write. |
| `person-new.md` | Hold as already represented by that person's existing citation. | Same identity and citation; no duplicate. |

All five copies matched their original hashes. A fresh first-pass re-verification created two records, updated one and held two. Replaying that root and the populated pilot root found three already filed, retained both holds and made zero writes. The three record hashes matched the branch in both roots. Nine citation targets per root resolved physically; that check does not supersede the renderer failure below.

The original manual filer supplied five families, ran one shortlist and five ground-truth lookups, reopened all five sources and followed the relevant supporting notes. Four public plans refused the missing `qmd://vault/context/` source feature; the fifth proposed a duplicate-risk person path which the filer rejected. Default shortlist had three Ready and two Held, including two misleading trip-to-person suggestions. The person-card option had one Ready, four Held and zero such suggestions. Ready means reviewable, not permission to file.

## Reserved comparison and timing

All times here are 24 November 2026 in Australia/Melbourne. The seeded reservation rule was recorded at **00:37:38**, before the new lookup commit `21dadfe` at **00:38:43**. Earlier development was already underway on disjoint known and fictional samples. This was not a claim that all implementation began after reservation. The oracle and input freeze followed at **00:43:58**, before workers received the reserved cases. The candidate lock at **01:01:22** preceded staging and the one-shot arms; staging verified identical inputs, filed registry and empty outputs before either arm ran. Astra adjudicated the paired receipt against the frozen keys at **01:13:03**, with no repeat inference or method changes.

Each arm used the local **Apple `SystemLanguageModel.default`**, fresh isolated sessions per inference and greedy decoding. The Sol 6.1 operator had the same role and effort in each arm and was barred from case bytes. These are local-model workflow decisions with agent labels checked against sources, not Nathan's decisions or an independently labelled human trial. The three reserved historical subjects were used once each, one per family. Their private contents and exact claim audit remain outside this report.

| Observed result | Baseline | Assisted |
| --- | ---: | ---: |
| Returned decisions | 3/3 | 3/3 |
| Correct family / subject / final route or destination | 3 / 2 / 1 | 3 / 2 / 1 |
| Fully correct evidence state / partially correct planned state | 0 / 1 | 0 / 1 |
| Raw CLI filing offers / false raw filing offers | 0 / 0 | 0 / 0 |
| Native reviewer cases with ungrounded existing-target field | 3 | 3 |
| False final update destinations | 2 | 2 |
| Required holds honored / unnecessary holds | 0/1 / 0 | 0/1 / 0 |
| Usable drafts / eligible cases | 0/2 | 0/2 |
| Usable drafts / actually offered drafts | 0/1 | 0/1 |
| Reviewer initial opens / reopens | 7 / 0 | 7 / 0 |
| Explicit reviewer choices / final reviews | 9 / 3 | 9 / 3 |
| Model inferences / command invocations / traced automatic opens | 23 / 9 / 42 | 23 / 7 / 40 |

Both arms agreed on all dispositions and final destinations. Each selected three unrelated filed records, and the final suggestions included two false updates. The project route was partly correct but its draft still omitted required dated commitments and retained excluded private context. One syntactically noncompliant claim per arm was removed, leaving eleven; file-and-line existence did not catch semantic mistakes. Two results per arm contained unnecessary private context.

The raw CLI itself made no filing offers. The guarded person path declined to offer a pointer change; ordinary model fallback then produced the wrong final destination. Selecting an existing product suppressed the alternative product preview, so this batch exercised neither a fresh product draft offer nor a narrow person-update offer. Do not attribute the unsafe final suggestions to a raw CLI offer, or treat unused assisted features as tested.

Effort counts separate reviewer operations from automation. Each arm opened three primaries, one supplied support and three selected records; its nine choices were three family, three lookup-subject and three file-selection decisions. The batch mention scan ran once per arm and contributed one invocation and four automatic reads, counted only once. Both had three cached redisplays. Two fewer assisted invocations and automatic opens changed no reviewer choices, unsafe suggestions or draft usefulness. Human attention, elapsed filing time and minutes saved were unmeasured.

## Next batch: retain manual review

Follow Astra's adjudication:

- Propose an owned product only with direct ownership evidence and a filed-record lookup. Keep dates tied to their actual evidence; a newer mention does not refresh installation state.
- Propose a finite project from dated, reconciled commitments. Keep future itinerary, booked room, paid activity and unresolved conditions separate.
- Update an existing person only for a unique verified identity, a genuinely new permitted pointer and its source citation. Recheck the exact target and cited lines before showing a draft.
- Already represented inputs need no draft. Hold conflicts, uncertain ownership, new identities without an agreed record and optional private material. Leave original inbox copies intact.

Nathan still decides whether a shopping shortlist warrants a considered-product record, whether the outward Sydney stay gets its own project, and which additional relationship details belong in the wiki. The lamp's ownership evidence and the narrow pointer update do not settle those preferences. No additional implementation, provider call or remote action follows from these results.

## Per-ticket result

| Ticket | Observed result | Evidence and boundary |
| --- | --- | --- |
| [MAG-184](https://linear.app/myagentdojo/issue/MAG-184) | Implemented the opt-in filed-only lookup before exact or partial selection. Inbox matches cannot mask filed records; ordinary lookup and archive eligibility remain. | Lookup. Four process-facing regression cases cover retained inbox copies, exact precedence, ledger filtering and missing or broken ledgers. Local branch candidate only. |
| [MAG-185](https://linear.app/myagentdojo/issue/MAG-185) | Typed fictional card resolves to its existing ID owner rather than a title-derived new path. Already cited input proposes no delta. | Identity `MAG-185.json`, 4/4 checks. Preview prototype, not a production writer. |
| [MAG-186](https://linear.app/myagentdojo/issue/MAG-186) | Renaming only the inbox copy preserves the canonical ID owner, existing citation and empty update diff. | Identity `MAG-186.json`, 13/13 checks. Stable fictional source locator retained. |
| [MAG-187](https://linear.app/myagentdojo/issue/MAG-187) | Applies only a fictional contact pointer and citation. Raw handle stays excluded. An intervening human pointer and prose edit survives; stale approval declines; re-preview then replay writes nothing. | Identity `MAG-187.json`, 17/17 checks, including independent file fingerprints. Disposable write qualification only. |
| [MAG-188](https://linear.app/myagentdojo/issue/MAG-188) | Current shortlist marks the contradictory card Ready; the pointer-aware prototype holds the differing ID and pointer owners with no delta. | Identity `MAG-188.json`, 5/5 checks. Production contradiction gap remains. |
| [MAG-189](https://linear.app/myagentdojo/issue/MAG-189) | Type gate changes six Ready to one Ready and five Held. Avoids three trip false positives and holds two valid untyped people. | Identity `MAG-189.json`, 5/5 checks. The false-positive benefit has an explicit coverage cost. |
| [MAG-190](https://linear.app/myagentdojo/issue/MAG-190) | Separate diagnostic combines both actual original planner refusals in one message preserving the exact missing `qmd://vault/context/` source feature and both executable local lookup steps. Both suggested lookups run successfully; all original and copied source hashes remain unchanged and no record or draft is created. | [Diagnostic method](products/README.md#dedicated-unsupported-format-diagnostic); `$HOME/.local/state/wiki-personal/intake-overnight/products-diagnostic/refusal-diagnostic-0q9phbdg/receipt.json`. Two refusals exit 3, two lookups exit 0; three planted faults detected. Known-format guidance only, no conversion or proof of absence. |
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
| [MAG-202](https://linear.app/myagentdojo/issue/MAG-202) | Completed and independently scored the locked one-shot paired comparison. No review-output advantage; both arms made the same unsafe final suggestions and produced zero usable drafts. | Astra report and metrics; paired effort receipt. Fewer automatic operations do not establish human time saved. No JEV call on personal content. |
| [MAG-203](https://linear.app/myagentdojo/issue/MAG-203) | Retain the manual-review route and Nathan's unresolved filing preferences. Recheck identity, exact target and cited lines; hold uncertainty and private extras. | Astra adjudication. Recommendation only; no default-filer deployment, implementation acceptance, merge or filing authorized. |

## Human edits, replay and citation limits

The original person update preserved the existing title, stable ID, aliases and relationship prose; only the new pointer and source citation changed. It excluded the raw handle and broader narrative. The fictional identity trial separately applied a pointer/citation delta, inserted an intervening human-style pointer and prose edit, declined the stale approval without writing, then re-previewed to a no-op. Its current individual receipts pass 44/44 checks across MAG-185 through MAG-189 (4, 13, 17, 5 and 5). The older aggregate rerun summary has only eight MAG-187 checks; the current per-ticket receipt contains the later human-edit proof.

The replay experiment's ordinary first pass applied four fictional claims and held one ambiguous item. The second pass applied and recovered zero writes, retaining that hold with an empty diff. In the interrupted journey, changed linked evidence held only Boarding; an edit introduced after approval load preserved the conflicting workshop time. After the first durable product write, the harness killed the process before journal acknowledgement (exit -9). Resume recovered ownership, applied only unaffected Payment and retained three holds. Final replay exited 0 with no record, source, approval or journal changes. Three planted replay faults were detected. This is real process and file evidence from controlled fictional edits, not a human timing study.

The product experiment recorded empty input diffs in twelve comparisons and detected four planted faults. Its separate unsupported-format diagnostic retained both actual original refusals in one message, executed both suggested public lookups and preserved source/tree hashes; three planted faults were detected. The project aid's first, second and restored reports are byte-identical with zero filing writes; changing a disposable planning dependency correctly holds it with exit 3.

Visual Studio Code 1.147.0's native Markdown Editor opened the intended source through actual main's relative citation. The actual nested worktree's `file://` citation remained inert despite a valid physical target. A generated native review copy with that citation rebased to its own directory opened the same source URL and heading. Only that review-copy alternative is qualified; the filed worktree compatibility failure remains. The browser refused the additional local HTML file route, and no workaround was attempted.

The prototypes do not qualify retracting an already filed claim after later source changes, arbitrary Markdown interpretation, live reservation validity, simultaneous replayers, power loss, other operating systems or an uncooperative editor racing during final replacement. No generic converter or unattended writer is established.

## JEV evidence

The [original JEV account](../README.md#jev-evidence) separates historical experiments from this pilot. A historical issue-label run made 75 inferences (211,999 tokens, 34 seconds). Its tuned, in-sample results on Nathan's eleven labels were 10 types, 5 states and 10 single-versus-bundled decisions correct. The older email account recovered an earlier report of 157 messages moved and verified; that recovery was not a new classification run.

For the pilot's four wholly fictional notes, agent manual answers were committed before the one approved `jev-1.14.0` request. [Request](../synthetic-request.json), [pre-call labels](../synthetic-manual.json) and [answer/usage receipt](../synthetic-result.json) are retained. JEV agreed on 8/8 answers, changed zero manual decisions and used 1,203 input plus 343 output tokens. No real note, name, ID or path was sent. Four constructed examples and agent labels establish neither historical-note accuracy nor speed. The reserved local comparison made no JEV call on personal content.

## Checks, preservation and commits

The independently checked implementation candidate is `4efc65796e37bfa61f0dd5f87b295a9bca718eaf`. `bun run check` exited 0: lint and typecheck passed, format checked 98 files, and 183 tests passed with zero failures and 903 assertions. `bun run start --help` passed. Family and evidence checks each found zero findings across three notes; duplicate check found zero groups; family drift found zero differences (no gate policy supplied); rename plan proposed zero changes; notes check found zero Markdown findings in eleven files.

Fallow's enforced gates passed with zero check issues. Its separate `stale-baseline` result is `fail` with `enforced:false`: the duplication baseline has two entries, one matched, one stale and one current finding, with warning `partial`. It was not repaired or hidden. The earlier kernel readiness/sweep passed 8/8 and 176 discovery checks; the sweep still owed 32 stations and is not complete behavior coverage.

`git diff --check 6020e77..HEAD` and the wiki diff against that pilot commit were empty at candidate verification. The branch was clean. Main stayed at `4dba467`; its tracked files/index and two existing untracked inbox copies were unchanged. All three inbox file hashes (including `.gitkeep`), five original source hashes and four support hashes matched their baselines. Independent pilot re-verification also found stable source-vault statuses, including the older vault's pre-existing dirty state. No new main, inbox or vault filing was made overnight.

The earlier reviewed records are in `0f7ef03`; the reachable person-card option is in `4a1e634`. Overnight local commits are `21dadfe` (filed-only lookup), `9782dce` (replay experiment), `ea5df22` (product preview experiment), `880d2b3` (project/citation experiment), `e72fa8f` (lookup docs) and `4efc657` (separate refusal diagnostic). This report adds documentation only. No acceptance, push, merge or installation is implied.

## Receipt map and hashes

Repository links above are relative. Expand `$HOME` locally for runtime receipts. Raw reserved-case content and `claim-audit.private.json` are intentionally not reproduced.

| Receipt | Local path |
| --- | --- |
| Identity trials | `$HOME/.local/state/wiki-personal/intake-20261124/identity/results/MAG-185.json` through `MAG-189.json` |
| Product baseline | `$HOME/.local/state/wiki-personal/intake-20261124/product/runs/20261124T-product/summary.tsv` and the command envelopes beside it |
| Product and refusal methods | [Preview comparison](products/README.md), [dedicated diagnostic](products/README.md#dedicated-unsupported-format-diagnostic) |
| Project and native citation | [Project method](projects/README.md); `$HOME/.local/state/wiki-personal/intake-overnight/projects-review/`, especially `ui-observations.json` |
| Replay method | [Replay process](replay/README.md); `$HOME/.local/state/wiki-personal/intake-overnight/replay/synthetic-replay-rqtpr9iq/receipt.json` |
| Reservation and oracle freeze | `$HOME/.local/state/wiki-personal/intake-20261124/coordination/holdout-selection.json` and `$HOME/.local/state/wiki-personal/intake-20261124/holdout/freeze.json` |
| Locked methods and staging | `$HOME/.local/state/wiki-personal/intake-20261124/coordination/mag202-v1/lock.json` and `paired-staging/staging-receipt.json` under that coordination root |
| Astra adjudication | `$HOME/.local/state/wiki-personal/intake-20261124/coordination/adjudication/report.md` and `metrics.json` beside it |
| Effort accounting | `$HOME/.local/state/wiki-personal/intake-20261124/coordination/paired-staging/effort-counts.json` |
| Independent pilot re-verification | `$HOME/.local/state/wiki-personal/intake-20261124/coordination/pilot-reverify/verification-report.json` |
| Candidate checks and preservation | `$HOME/.local/state/wiki-personal/intake-overnight/final-validation-4efc657/summary.json`, `preservation.json` and raw command logs beside them |

The paired receipt digest is `c64636af16b8a15d026074492a5a66d61120349dce6bb365c5ff7e21bbf66f4d`; frozen-key digest `0c77ba3f20fb2c6a6c72b9621a70dcf963f8b12696599a6cc1d5a824ff9a3667`; method-lock digest `0c531b7929a828343c82777f821150befd1e7bb70a42c5a7ac55b8eb2255af7a`. Effort accounting verified 8/8 locked artifacts. The staged inputs and filed registry matched the frozen baseline `6020e7775c5204f85e61bde5ceee87309eee057b`, wiki tree `a7889764497f688f2d1e543bb506f6dadf628ad5`.

| Report receipt | SHA-256 |
| --- | --- |
| Astra `report.md` | `b89ed85ecca478c5752c6b130dfce3bec1a98c98696292d2e386203260bc5aff` |
| Astra `metrics.json` | `a737ed6a43c8ab620db05cab8cd3c7322e43d18d4d38e3e3ccc24d679dff3867` |
| `effort-counts.json` | `720ae7edcf10a21f9ad51c63bfbc5ca6ae395006d8c910026e260c0518e7884a` |
| `pilot-reverify/verification-report.json` | `793d8dfd0a3cac4558af8905c78ff8cd5ef464544024e4714906aa34c7432ee3` |
| `final-validation-4efc657/summary.json` | `418e29f4f01c04d693323701c4916846ac5323e2a293d7712237c5f72bf25386` |
