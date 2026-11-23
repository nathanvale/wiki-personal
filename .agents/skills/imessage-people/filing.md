# Queue and file one person's changes

Run from the checkout that contains the skill. Use the same private state directory on later invocations. In a fictional verification use the disposable main checkout and the state directory that its launcher supplies.

```sh
proposals() {
  python3 -B .agents/skills/imessage-people/scripts/proposals.py \
    --wiki "$WIKI" --state "$STATE" "$@"
}
proposals resume
```

Read the actual note and compare each proposed observation with its meaning. Use a stable claim key for the topic across new evidence and wording edits. Queue a single proposal for the person, combining verified threads where appropriate. If the receipt says `needs_edit`, keep the source batch unacknowledged. Run `proposals preview "$VERSION"` to recover the complete editable `proposal` object. Integrate the new evidence with `edit` and show the replacement card. If the earlier version was already approved, finish it with `resume` before queuing the new evidence.

Pass one JSON object to `proposals queue` on standard input. The following fictional example illustrates the shape. Substitute real references emitted by the source procedure when driving a review.

```json
{
  "name": "Fern Quill",
  "record_id": "person_fern_quill",
  "source_ids": ["google:people/c8001"],
  "path": "wiki/people/fern-quill.md",
  "summary": "Shared memories from the garden working bee.",
  "context": "Fern and Nathan helped at the same garden working bee.",
  "items": [
    {
      "key": "garden-working-bee",
      "section": "Current relationship context",
      "text": "- As of 2026-03-08 (Confirmed fact), Fern lent Nathan a second pair of gloves at the garden working bee.",
      "evidence": ["imsg://chat/aaaaaaaaaaaaaaaaaaaaaaaa/2026-03-08/bbbbbbbbbbbbbbbbbbbbbbbb"],
      "revisions": {
        "imsg://chat/aaaaaaaaaaaaaaaaaaaaaaaa/2026-03-08/bbbbbbbbbbbbbbbbbbbbbbbb": "cccccccccccccccccccccccc"
      }
    }
  ]
}
```

Supply `summary` and `context` for Create. For each reference, copy its observed `revision` into the item’s `revisions` map. An in-place edit can keep the same source identifier. Cite the stable reference and compare its revision with the earlier decision. If the reader now exposes only the edited text, retain the earlier dated understanding in the proposed correction and identify it as coming from the previous note. The helper reads the person template and appends the evidence links. Set `section` to the relevant template section. For an explicitly confirmed reading, add `"interpretation_confirmed": true` to that item alongside its Approved interpretation label. To revise or retire an old claim, add `replace` with the exact existing Markdown line, including its links, and `reason` with the reason for the revision. Put what was true then and what changed now into the proposed wording when both matter. Read back the earlier references in the resulting diff.

For Hold, provide the specific question in `hold`, a top-level `evidence` array of reopenable references, and an empty `items` array. Choose a reference that will let a later reviewer identify the exchange after the source cursor advances. Use an empty `source_ids` array for an unverified identity. Use a thread-scoped provisional key until the record ID is verified. A proposed path or provisional key in a hold cannot authorize filing. If two records share an alias, first ask Nathan to identify the person. Once the source pointer and record ID both match, submit the resolved proposal with `confirmed_path` set to that exact verified path. For a no-change review, acknowledge the source after recording any outstanding hold or proposal.

| Decision | Action |
| --- | --- |
| Approve the displayed diff | Run `proposals approve "$VERSION"`. Inspect the receipt for a refreshed version, a hold, or a confirmed write. |
| Edit the wording, resolve a hold, or add material evidence | Submit the revised complete object to `proposals edit "$VERSION"` on standard input. Show the new diff before filing. |
| Skip for now | Run `proposals skip "$VERSION"`. Bring it back in the next review. |
| Decline | Run `proposals decline "$VERSION"`. Keep the evidence decision on replay. |
| Recover after an interruption | Run `proposals resume`. Inspect its receipts and the current file. |

Review cards can contain sensitive findings. Send real proposal input via a local private pipe or protected temporary file. Keep it out of shell history. Use the version from the exact preview that Nathan selected. Never turn a refreshed diff into an automatic second approval.

After a write, check the exact file bytes and its scoped diff. File confirmed content on local main under the repository rules. If making a local commit, include only approved changes. Inspect existing staged and unstaged work first, including handwriting already present in that note. Do not include someone else's edits in the commit. Keep real review state local.
