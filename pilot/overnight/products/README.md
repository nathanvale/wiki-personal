# Local product preview comparison

This read-only prototype compares the public `filing plan` command with an actual alternate preview for [MAG-190](https://linear.app/myagentdojo/issue/MAG-190), [MAG-191](https://linear.app/myagentdojo/issue/MAG-191), [MAG-192](https://linear.app/myagentdojo/issue/MAG-192), [MAG-193](https://linear.app/myagentdojo/issue/MAG-193) and [MAG-194](https://linear.app/myagentdojo/issue/MAG-194). It adds no application command and writes no record. The journey creates disposable input copies and captures process output in local runtime state.

Run from the repository root with the original, already-used pilot copies:

```sh
python3 pilot/overnight/products/journey.py \
  --baseline-inputs "$HOME/.local/state/wiki-personal/intake-20261124/product/runs/20261124T-product/pilot/wiki/inbox" \
  --output "$HOME/.local/state/wiki-personal/intake-overnight/products"
```

The command prints its fresh `runRoot`. Its `receipt.json` records all twelve baseline and alternative invocations, exits, exact output, developer selections and empty input diffs. Both alternatives see the same bytes in the same disposable wiki. Every process has a timeout and asserts its exit, JSON stdout and empty stderr. Original input digests are checked before copying and again afterward. No external service is called.

To inspect one preview directly:

```sh
python3 pilot/overnight/products/preview.py <disposable-wiki-root> wiki/inbox/lamp.md --family product
```

Omit `--family` to inspect its suggestion and ask for confirmation. Supplying a contradictory choice keeps the source held. `--existing wiki/products/<record>.md` allows the later-mention comparison after a developer has placed the reviewed earlier draft in that disposable root.

## Original input comparison

The comparison uses the exact original legacy product and newer project index from Luna's baseline, not a reconstruction from their filed records. Their pinned SHA-256 fingerprints are `e5a75c26d0acde47f601803e7ea9cfc6e297f9ebb17f4d078442542d926be2ed` and `2f11860215308980131563120cd10377e9bf3d395a72e18bc04c99faf6eb8a0a`. Fresh holdouts and contact records are excluded. The already-used equipment index was checked only for its matching lamp and monitor rows when judging the product evidence.

| Same original input and choice | Public CLI baseline | Alternative observed on 24 November 2026 |
| --- | --- | --- |
| Product, family omitted | Exit 2, required family missing. | Exit 3, suggests product from the source's type and equipment evidence; requires confirmation. |
| Product, product confirmed | Exit 3, unsupported source format; no draft. | Exit 0, actual review body with Item, Purchase, Current state and Evidence sections. Seller is Scorptec. Mounted display and USB power facts are retained with copied-source links. |
| Project index, family omitted | Exit 2, required family missing. | Exit 3, suggests project from source type, purpose and current work; requires confirmation. |
| Project index, project confirmed | Exit 3, unsupported source format. | Exit 3, explicitly routes to manual project review and the real filed-record lookup. This product preview does not convert projects. |

The product's setup is rendered as recorded in source updated **2026-03-28**. That date comes from the source header and is labeled `source-updated-context`; it is not presented as a fresh observation. The draft contains these source facts:

```text
Seller named in the source: Scorptec.

As recorded in source updated 2026-03-28:

- Mounted on the Dell U4025QW (40" curved)
- USB power source: monitor downstream USB-A port (KVM-switched)
```

The actual preview also links the copied source. Key specifications, tips and extra source fields remain visible as unmapped content, including the multiline monitor connection. They are not silently lost or promoted into new claims. A human must review those fields before filing.

## Dedicated unsupported-format diagnostic

The separate [diagnostic](diagnostic.py) qualifies [MAG-190](https://linear.app/myagentdojo/issue/MAG-190) on both original inputs without converting either note. It runs the public planner for each copied source and accepts only the actual expected exit 3 and unsupported-format explanation. It combines both refusals into one actionable message. That message preserves the exact missing source feature:

```text
This note is not in playground source format: its sources name no qmd://vault/context/ note. Only the playground converter is built.
```

The same message gives both executable `find record --filed-only` invocations, then tells the reader to inspect any filed paths and review the copied sources locally before preparing a manual draft. Unresolved copies stay in the inbox. A fabricated source link, an empty lookup or a missing ledger does not establish filing authority or absence.

Run its independent journey:

```sh
python3 pilot/overnight/products/diagnostic-journey.py \
  --baseline-inputs "$HOME/.local/state/wiki-personal/intake-20261124/product/runs/20261124T-product/pilot/wiki/inbox" \
  --output "$HOME/.local/state/wiki-personal/intake-overnight/products-diagnostic"
```

The observed receipt is `$HOME/.local/state/wiki-personal/intake-overnight/products-diagnostic/refusal-diagnostic-0q9phbdg/receipt.json`. Both original SHA-256 pins match. The wrapper exits 3 and records two actual planner refusals; its journey then executes both suggested lookups, each exiting 0 with `SUCCESS_UNCHANGED`. This disposable root contains only the two inbox copies, so both lookups return none with a missing ledger. The diagnostic explicitly avoids interpreting that as proof of absence. All source-copy and original-input hashes remain unchanged, no extra file appears in the disposable root, and no draft or record is created.

Three disposable faults were detected: losing the exact format explanation, omitting the project refusal and mutating an input. The unmodified journey then passed again. Raw fault receipts are in `sensitivity.json` beside the run roots. The existing preview and twelve-case comparison remain unchanged; this diagnostic qualifies guidance for the two known format refusals, not a converter or an arbitrary failure handler.

## Fictional regression comparison

Eight further comparisons use only the fixture strings in `journey.py`. Every public baseline either refuses its missing family (exit 2) or its unsupported source format (exit 3). These cases test behavior that Luna's refusal-only baseline did not reach.

| Case and observed developer selection | Alternative outcome |
| --- | --- |
| Owned product, no selection | Product suggestion; explicit confirmation required. |
| Untyped source with equipment and itinerary evidence, no selection | Both product and project candidates, no preferred family. |
| Same ambiguous source, product selected | Hold; the explicit choice does not erase contradictory source evidence. |
| Untyped sketch, product selected | Actionable hold with the existing `find record --filed-only` invocation and a local review step. The journey executes that exact suggested command successfully. Its missing ledger remains visible; a source lookup is not treated as proof of absence. |
| Product source, project selected | Hold the disagreement rather than silently overriding the selection. |
| Owned product, product confirmed | Review draft with fictional seller, copied-source links and setup date 2026-03-28. |
| Same item with ownership evidence removed, product selected | Hold the filing preference and show a preview under consideration. No purchase, ownership or installed-setup claim is proposed. |
| Same item mentioned later, product selected with an existing reviewed draft | No change; exact earlier draft bytes and 2026-03-28 setup date are retained. |

The listing-only pair keeps the same item, overview, listing URL, source date and `status: active`. It removes the purchase seller, monitor connection and entire setup section. Those are all the locations that supplied ownership evidence. Changing only a status field would leave that evidence intact and is not this counterexample. The later-mention variant contains no purchase or setup evidence and has a newer header date, 2026-11-24. That newer date does not refresh the older setup claim.

These selections are the developer's fixed choices in the harness. Nathan did not run a timed session. There is no estimate of time saved or classifier accuracy.

## Sensitivity and limits

Four disposable faults were each detected: dropping family confirmation, inventing the seller, treating active status as ownership and refreshing the setup date from a mere mention. After those copies failed, the unchanged twelve-case journey passed again. Raw failed and successful receipts stay in the local runtime-state directory.

This preview supports scalar legacy front matter, preserved multiline extra fields and the observed Overview/My Setup shape. It outputs a review body plus structured context; it does not install a production source adapter, assign identity, complete every family-template field, follow arbitrary links or apply drafts. Dated text takes precedence over a source header date. Ambiguous, negated, incomplete or unsupported evidence stays for review. The two original inputs were already seen in development; synthetic regressions and successful previews do not qualify a broader converter or a fresh holdout corpus.
