# Disposable replay prototype

This local prototype qualifies replay between approval and application for [MAG-199](https://linear.app/myagentdojo/issue/MAG-199), [MAG-200](https://linear.app/myagentdojo/issue/MAG-200) and [MAG-201](https://linear.app/myagentdojo/issue/MAG-201). All names, claims, dates and identifiers are fictional. It writes only a marked disposable root made by its journey. It adds no application command, converter, external call or private source input.

Run from the repository root:

```sh
python3 pilot/overnight/replay/journey.py "$HOME/.local/state/wiki-personal/intake-overnight/replay"
```

The printed `runRoot` holds the actual Markdown records, immutable approval snapshot, replay journal and `receipt.json`. The receipt includes process exits, first-pass and replay results, and unified diffs read independently from the durable files. Each invocation uses fresh roots. The prototype needs Python 3.11 or later and a local filesystem supporting hard links, atomic replacement and `fsync`; the observed run used Python 3.11.9 on macOS.

## What is approved

Each proposed claim names its record, stable claim marker, exact previous line, proposed line and the source text or named linked section reviewed for that claim. The journal binds to the exact approval file digest. Changing the approval itself refuses replay and requires a fresh comparison. A changed dependency holds its claim before selection of an apply or already-applied outcome. A changed record line reports the exact expected, human and proposed values. Other claim lines and surrounding prose are preserved.

The existing record has three claims. Boarding and Payment cite different sections of the same linked plan. A separate product record owns one installation claim. An ambiguous item is explicitly held without a proposed record. This makes holding an entire source file, whole record or whole batch the wrong answer.

## Observed first and second passes

Two journeys passed on 24 November 2026 in Australia/Melbourne. There were no skipped scenarios.

| Journey | First pass | Second pass | Subsequent replay |
| --- | --- | --- | --- |
| Unchanged approval and sources | Exit 0. Boarding, ownership, Payment and workshop time applied. Ambiguous item remained held. | Exit 0. Zero applies or recovered writes; same hold. Record, source, approval and journal diff empty. | No further pass needed. |
| Changed linked evidence, live human edit and interruption | Boarding section changed after approval. After the worker loaded approval, the human changed the workshop time to 11:30. The worker persisted Boarding's hold, wrote the first new product record, then paused before acknowledging that write. The journey killed it with `SIGKILL`, observed exit -9 and inspected the durable record and journal. | Exit 0. Reconciled ownership from exact persisted content; applied only Payment. The changed Boarding claim, conflicting workshop claim and ambiguous item remained held. Product existed once, and the full trip bytes matched the independently specified expected text. | Exit 0. Zero applies or recoveries, identical three holds and an empty diff across every file, including the journal. |

The changed Boarding hold names only `evidence/plan.md`, section `Boarding`. The untouched `Payment` section remains usable. The workshop conflict reports this exact comparison:

```text
Expected: - [claim:time] Workshop time is unconfirmed.
Human:    - [claim:time] Human moved the workshop to 11:30.
Proposed: - [claim:time] The workshop starts at 10:00.
```

After interruption, the first record is already durable while the journal contains only Boarding's evidence hold. Recovery acknowledges that existing record without rewriting it. The sole resumed record change is:

```diff
 - [claim:boarding] Boarding time is unconfirmed.
-- [claim:payment] Payment is pending.
+- [claim:payment] Reservation R-FAKE-8 is paid.
 - [claim:time] Human moved the workshop to 11:30.
```

The journal also gains the recovered ownership, applied Payment, exact workshop conflict and explicit ambiguous-item hold. No hold is silently dropped. The receipt records these journal diffs rather than inferring success from a filename or writer message.

The harness detected three disposable faults: skipping linked-evidence comparison, skipping the human preimage comparison and forgetting already-applied content. Each mutated copy exited nonzero. The unmodified harness then passed both journeys again. Raw receipts remain under the local runtime-state directory printed by the command, outside Git.

## Limits

This is a synthetic trial through real processes. It qualifies changed evidence between approval and application. It does not qualify retracting a filed claim after a later source change, live source access, arbitrary Markdown claim parsing, Windows, power loss or simultaneous replayers. The live human edit occurs at a deterministic barrier after approval load and before current-record comparison. An uncooperative editor racing between the final comparison and atomic replacement remains unproved. Production replay needs an agreed mechanism for owning writes during that window.

The barriers are confined to this disposable prototype. A failed journey preserves its local scratch for inspection. Remove those synthetic run roots only when their retained evidence is no longer needed.
