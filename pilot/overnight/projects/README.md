# Project evidence review prototype

Local, read-only trials for [MAG-195](https://linear.app/myagentdojo/issue/MAG-195), [MAG-196](https://linear.app/myagentdojo/issue/MAG-196), [MAG-197](https://linear.app/myagentdojo/issue/MAG-197) and [MAG-198](https://linear.app/myagentdojo/issue/MAG-198). This is an assisted manual review, not a project converter or an accuracy benchmark. Only the original holiday and Sydney inputs, their already cited planning and reconciliation, and the inherited person citation were used. No fresh personal cases, provider requests, bookings, tracker writes, or filed-note changes occurred.

## Repeat locally

From this worktree:

```sh
python3 pilot/overnight/projects/review.py
python3 pilot/overnight/projects/citation-review.py "$HOME/.local/state/wiki-personal/intake-overnight/projects-citations-new"
```

The first command prints the reviewed decisions with actual source lines, line numbers and SHA-256 fingerprints. It writes no files. It refuses with exit 3 if any original source differs from the original [pilot fingerprints](../../observations.json), requiring another manual review. Matching bytes only admit the reviewed input. Each decision also needs its quoted source support; the hash itself is not claim evidence.

The second command requires a fresh output directory. It creates two clearly labelled native Markdown review copies and a receipt in runtime state, never in a wiki or vault. Its receipt initially says that editor clicks have not been observed. Running it does not itself qualify a click.

## MAG-195: index versus linked plan

The manual route first read only `holiday.md`, then followed its actual `planning.md` link. The index's `status: planned` supported a planned project, but its statement that booking execution remains future work could not establish the later booking state. The reviewer read the 4 October, 5 October and 15 November checkpoints and compared their explicit replacement statements before retaining particular claims. The independently committed [expected outcome](../../expected.md) supplied the filing oracle.

| Same five questions | Index alone | Index plus linked planning |
| --- | ---: | ---: |
| Source documents read | 1 | 2 |
| Supported distinctions | 1 | 5 |
| Questions held for missing evidence | 4 | 0 |
| Filing writes | 0 | 0 |

The five distinctions are planned future travel, a booked Holbrook room, confirmed Hadley's stay, paid MONA activity and unresolved pet permission. The output retains exact support rather than treating every later line as authoritative. This is one agent's paired reading, not a timed Nathan session; it establishes neither minutes saved nor general classification quality.

## MAG-196: preserve different states within one project

The same two documents answer six separate questions. Manual index-only review supports the overall planned state and holds five booking details. Evidence-following review supports all six distinctions without marking travel completed:

| Question | Reviewed state and concrete evidence |
| --- | --- |
| Overall itinerary | Planned. The index says `status: planned`; the schedule puts travel in December and January, after this 24 November trial. |
| MONA | Paid and confirmed for 31 December. The 15 November checkpoint explicitly records a verified paid receipt. Paid does not establish attendance. |
| Holbrook room | Booked for 26 to 27 December. The 5 October checkpoint identifies the booking screenshots and room. |
| Holbrook payment | Unknown. That same checkpoint explicitly says the screenshots do not establish payment status. |
| Hadley's room | Confirmed future stay, no prepayment. The 4 October checkpoint distinguishes confirmation from property-handled payment. |
| Muffin's room permission | Unresolved. The booking checkpoint explicitly leaves permission unverified. |

Paired count: 1 supported state and 5 held details from the index, versus 6 separately supported states from index plus plan. Both routes made zero filing writes. These are reviewed dimensions of one known case, not six independent travel cases. Payment and booking evidence remain historical assertions in the saved planning note; no receipt portal or live reservation was reopened.

## MAG-197: replace only the return

The reviewer first read only the old Sydney input. Then the reviewer read `sydney-plan-recovered.md` and followed its final link to the agreed plan. The reconciliation explicitly replaces the older return dates and trip shape. It also explicitly retains the booked 21 to 26 December Mona Vale accommodation. Its older intermediate description still says 28 December pickup; the final planning checkpoint supplies the later 26 December Holbrook schedule. A document timestamp alone does not resolve that difference.

| Observable outcome | Old Sydney source alone | With reconciliation and final plan |
| --- | --- | --- |
| Outward accommodation retained | 1 historical booked fact | Same 1 historical booked fact |
| Explicitly replaced return resolved | 0; conflicting return unresolved | 1; current Holbrook and Hobart return retained |
| Separate outward-project preference | 1 hold | Same 1 hold |
| Source documents read | 1 | 3 |
| Filing writes | 0 | 0 |

The existing expected outcome, rather than an invented source decision, says Nathan must choose whether the wider outward stay gets a separate project. The aid records that hold. Neither broad archival of the old source nor a new outward project is proposed. A global newest-document rule would erase still-useful outward booking context; treating the old arc as current would restore its superseded mid-January return and Avalon New Year's Eve.

## MAG-198: actual rendered citation clicks

The selected citation was the inherited **Evidence: playground note** link in `wiki/people/melanie-strang.md`. The source is one of the original pilot inputs. Only document identities and the heading were retained in the UI receipt; no extra relationship material was promoted.

The renderer was **Visual Studio Code 1.147.0**, native **Markdown Editor**, read-only mode. No server, browser transport rewriting or fabricated target was used for the successful clicks.

| Start and action | Observed result |
| --- | --- |
| Actual normal checkout record, unchanged relative citation, native click | Opened `file:///Users/nathanvale/code/my-second-brain-playground/people/melanie.md`; selected document heading was `Melanie`. |
| Actual nested worktree record, unchanged `file://` citation, native click and two retries | No source navigation observed. The filed record stayed selected. Physical target existence did not count as success. |
| Native Markdown review copy derived from the nested branch Evidence paragraph, only the selected citation rebased relative to the review copy's actual directory, native click | Opened that same exact source file URL and `Melanie` heading. Original filed record remained unchanged. |

Native procedure: use Code's **File > Open** to open the actual normal record; render it in Markdown Editor; click the Evidence playground link and inspect the selected document's file URL and heading. Repeat on the actual nested record to observe the `file://` limitation. Run `citation-review.py` into a fresh runtime directory, open its `nested-native.md` in the same read-only renderer and click its playground citation. The generated receipt gives the exact original record, original href, rebased relative href and physically resolved target. The successful normal path resolves from the actual record directory; the review-copy path resolves from its actual generated Markdown directory.

An attempted additional local HTML preview was refused by the native browser's URL policy because `file:` is not admitted. No browser workaround was attempted and no browser click success is claimed. The generator now emits only the usable native Markdown route. This trial qualifies a local review-copy alternative, not the actual branch's file-URL behavior, Obsidian, another Mac, Linux, or links after repositories move. Keep the initial compatibility finding visible when choosing a production link convention.

## Receipts, replay and sensitivity

Actual local receipts are under `$HOME/.local/state/wiki-personal/intake-overnight/projects-review/`:

- `first.json`, `second.json` and `restored.json`: three real process outputs, exit 0. All four admitted source files were unchanged. First-to-second and first-to-restored output diffs are empty; no filing writes on any pass.
- `stale-source.json`: a disposable mirror changed only the MONA paid assertion in the linked planning file. The real process exited 3, held the changed `planning` dependency and reported zero filing writes. Original inputs were never edited. The original-source run then returned to exit 0 with the original packet bytes.
- `ui-observations.json`: observed renderer/version, starting surfaces, final source URL and heading, the inert file-URL result, and browser refusal. The source fingerprint matches the original `person-new.md` fingerprint. Both original filed record fingerprints remained unchanged.

The native review-copy generation created files only under `projects-citations-2/`. Each generation uses a fresh output directory; these are review artifacts, not filing or replay writes. The first and second read-only project passes had no source or record diff to apply. Repeating citation clicks did not write source or record bytes. Native editor navigation was observed manually through computer use; the generator does not automate or assert that outcome.

These probes fail closed on changed known inputs. They do not infer arbitrary Markdown claims, implement a generic chronology solver, prove concurrent review safety, or authorize any filing preference. The manuscript of reviewed decisions in `manual-review.json` is intentionally visible so a reviewer can challenge the judgment and inspect its source line.
