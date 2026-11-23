---
name: verify-imessage-people
description: Verify the iMessage people-note skill with local fictional conversations, exact approved patches and restart evidence.
---

# Verify iMessage people review

Run from the repository root. Use Python 3.9+, Git, Bun and the pinned dependencies. The fixture copies the repository's person template into a new local Git checkout. Its read-only fictional imsg executable supplies the source. Each drive creates its own scratch directory, wiki and progress state.

## Launch and doctor

If dependencies are missing, run `bun install --frozen-lockfile`. Read [the repository's verify-cli skill](../verify-cli/SKILL.md). Run the eight readiness checks.

```sh
python3 .agents/skills/verify-imessage-people/verify.py doctor
```

## Drive

Read the [feature map](features/README.md) for the expected outcomes, then run the complete mapped trial.

```sh
python3 .agents/skills/verify-imessage-people/verify.py drive
```

## Independent agent exercise

Start a cold agent in the candidate checkout. Give it this skill and ask it to use [the production skill](../imessage-people/SKILL.md) on the open-ended fixture. Run the following command first.

```sh
python3 .agents/skills/verify-imessage-people/verify.py fresh
```

Apply the printed environment to **every** command. Confirm `command -v imsg` resolves inside the printed fixture directory before running the reader. Use the printed `WIKI` and `STATE` in the production helper commands. Keep those fixture values when defining the shell functions in the source and proposal procedures. For every source invocation, restrict the reader search path to the fixture, as in the function below. Use only the two fictional identity confirmations and fixture approval provided by setup. A new shell must restore these values.

```sh
source_review() {
  PATH="$FIXTURE_BIN" "$FIXTURE_BIN/python3" -B .agents/skills/imessage-people/scripts/source.py --state "$STATE" "$@"
}
```

Invoke “review my available history” through the first cutoff. Read both direct exchanges, choose which observations deserve filing, preview a creation and an update, and apply the versions the fixture operator approved. Invoke “show me what’s new since last time” through the second cutoff and repeat that cutoff. Use real `find record` lookups.

Save the actual command/skill invocations, before/after file inventories with SHA-256, proposed and observed patches, and receipts into the fresh fixture directory. Show the original handwriting survived the update. Compare the later review with replay, and report any mismatch. This exchange has no scripted answer or prescribed prose.

## Evidence and cleanup

The drive prints its absolute evidence directory before and after the trial. The kernel keeps CLI scenario receipts. The `people-review/` folder contains the production helper commands, their inputs and outputs, file inventories and patches for each step. Open `summary.json` for the completed verdict and `layout-comparison.md` for the side-by-side judgement. A failing assertion identifies the first discrepancy. Retain its run, fix the cause and run a fresh drive.

The driver calls kernel cleanup on success and failure. Verify that the printed evidence survives and its sibling `scratch/` is gone. The fresh exercise uses short-lived commands and leaves its isolated directory available for inspection.
