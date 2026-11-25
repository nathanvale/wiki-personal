import { expect, test } from "bun:test";
import { existsSync, watch } from "node:fs";
import { join } from "node:path";
import { stopProcess } from "../scripts/test-run.ts";
import { readNumber } from "./support/json.ts";
import {
  buildInterruptNotes,
  hasAnyBytesOnDisk,
  hasExactBytes,
  hasStageFile,
  runNoteName,
  runNoteNameWithState,
  snapshotFromFiles,
  wikiSnapshot,
} from "./support/note-name-interrupt.ts";
import type { InterruptNote } from "./support/note-name-interrupt.ts";
import { fingerprint, root, wikiFixture } from "./support/wiki.ts";

type KillTrigger =
  | { readonly kind: "delay"; readonly ms: number }
  | { readonly kind: "first-destination" }
  | { readonly kind: "first-source-removed" }
  | { readonly kind: "all-sources-removed" };

function buildInterruptFixtureFiles(
  notes: readonly InterruptNote[],
): Record<string, string> {
  const files: Record<string, string> = Object.fromEntries(
    notes.map((note) => [note.from, note.content]),
  );
  files["wiki/reference/peer-note.md"] = [
    "---",
    "family: reference",
    "tags: [vault-pilot]",
    'summary: "Peer note staying in reference."',
    "---",
    "",
    "# Peer note",
    "",
    "Durable reference fact.",
    "",
  ].join("\n");
  files["wiki/systems/runbook.md"] = [
    "---",
    "family: system",
    "tags: [vault-pilot]",
    'summary: "Runbook linking to moved notes."',
    "---",
    "",
    "# Runbook",
    "",
    "- First [old-01](../reference/old-01.md)",
    "- Middle [old-10](../reference/old-10.md)",
    "- Last [old-20](../reference/old-20.md)",
    "",
  ].join("\n");
  files["wiki/research/earlier-note.md"] = [
    "---",
    "family: research",
    'created: "2026-09-01"',
    'replaced_by: "old-01.md"',
    "tags: [vault-pilot]",
    'summary: "Earlier research note."',
    "---",
    "",
    "# Earlier note",
    "",
    "Superseded.",
    "",
  ].join("\n");
  files["startup.md"] = [
    "# Startup",
    "",
    "- Read `$HOME/code/wiki-personal/wiki/reference/old-01.md` first.",
    "- Also read `$HOME/code/wiki-personal/wiki/reference/old-20.md`.",
    "",
  ].join("\n");
  return files;
}

function buildExpectedInterruptFiles(
  notes: readonly InterruptNote[],
): Record<string, string> {
  const files: Record<string, string> = {};
  for (const note of notes) {
    files[note.to] = note.content.replace(
      "[peer](./peer-note.md)",
      "[peer](../reference/peer-note.md)",
    );
  }
  files["wiki/reference/peer-note.md"] = [
    "---",
    "family: reference",
    "tags: [vault-pilot]",
    'summary: "Peer note staying in reference."',
    "---",
    "",
    "# Peer note",
    "",
    "Durable reference fact.",
    "",
  ].join("\n");
  files["wiki/systems/runbook.md"] = [
    "---",
    "family: system",
    "tags: [vault-pilot]",
    'summary: "Runbook linking to moved notes."',
    "---",
    "",
    "# Runbook",
    "",
    "- First [old-01](../research/moved-note-01.md)",
    "- Middle [old-10](../research/moved-note-10.md)",
    "- Last [old-20](../research/moved-note-20.md)",
    "",
  ].join("\n");
  files["wiki/research/earlier-note.md"] = [
    "---",
    "family: research",
    'created: "2026-09-01"',
    'replaced_by: "moved-note-01.md"',
    "tags: [vault-pilot]",
    'summary: "Earlier research note."',
    "---",
    "",
    "# Earlier note",
    "",
    "Superseded.",
    "",
  ].join("\n");
  files["startup.md"] = [
    "# Startup",
    "",
    "- Read `$HOME/code/wiki-personal/wiki/research/moved-note-01.md` first.",
    "- Also read `$HOME/code/wiki-personal/wiki/research/moved-note-20.md`.",
    "",
  ].join("\n");
  return files;
}

function triggerMatched(
  trigger: KillTrigger,
  fixture: string,
  notes: readonly InterruptNote[],
): boolean {
  if (trigger.kind === "first-destination") {
    return (
      hasStageFile(fixture) ||
      notes.some((note) => hasExactBytes(join(fixture, note.to), note.bytes))
    );
  }
  if (trigger.kind === "first-source-removed") {
    return notes.some((note) => !existsSync(join(fixture, note.from)));
  }
  if (trigger.kind === "all-sources-removed") {
    return notes.every((note) => !existsSync(join(fixture, note.from)));
  }
  return false;
}

async function waitForTrigger(
  trigger: KillTrigger,
  fixture: string,
  notes: readonly InterruptNote[],
  child: ReturnType<typeof Bun.spawn>,
): Promise<boolean> {
  if (trigger.kind === "delay") {
    if (trigger.ms === 0) return true;
    let exitedBeforeTimer = false;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, trigger.ms);
      void child.exited.then(() => {
        exitedBeforeTimer = true;
        done();
      });
    });
    return !exitedBeforeTimer;
  }
  if (triggerMatched(trigger, fixture, notes)) return true;
  let reached = false;
  await new Promise<void>((resolve) => {
    const check = () => {
      if (triggerMatched(trigger, fixture, notes)) {
        reached = true;
        done();
      }
    };
    const watcher = watch(join(fixture, "wiki"), { recursive: true }, check);
    const poll = setInterval(check, 1);
    const done = () => {
      clearInterval(poll);
      clearTimeout(limit);
      watcher.close();
      resolve();
    };
    const limit = setTimeout(done, 10_000);
    void child.exited.then(done);
    check();
  });
  return reached;
}

test("an apply killed at any moment loses no note and finishes on a rerun", async () => {
  const notes = buildInterruptNotes(20);
  const files = buildInterruptFixtureFiles(notes);
  const expectedFiles = buildExpectedInterruptFiles(notes);
  const expectedSnapshot = snapshotFromFiles(expectedFiles);
  const expectedMovedBytes = new Map(
    notes.map((note) => [
      note.to,
      Buffer.from(expectedFiles[note.to] ?? "", "utf8"),
    ]),
  );
  const stationaryPaths = [
    "wiki/reference/peer-note.md",
    "wiki/systems/runbook.md",
    "wiki/research/earlier-note.md",
    "startup.md",
  ] as const;
  const stationaryBeforeBytes = new Map(
    stationaryPaths.map((path) => [
      path,
      Buffer.from(files[path] ?? "", "utf8"),
    ]),
  );
  const stationaryAfterBytes = new Map(
    stationaryPaths.map((path) => [
      path,
      Buffer.from(expectedFiles[path] ?? "", "utf8"),
    ]),
  );

  const triggers: readonly KillTrigger[] = [
    { kind: "delay", ms: 0 },
    { kind: "first-destination" },
    { kind: "first-source-removed" },
    { kind: "all-sources-removed" },
  ];

  for (const trigger of triggers) {
    const fixture = wikiFixture(files);
    const stateHome = wikiFixture({});
    const child = Bun.spawn(
      [
        "bun",
        "run",
        "start",
        "note-name",
        "apply",
        "--wiki",
        fixture,
        "--json",
      ],
      {
        cwd: root,
        env: { ...process.env, XDG_STATE_HOME: stateHome },
        stdout: "pipe",
        stderr: "pipe",
        detached: true,
      },
    );
    let killedExitCode: number | null;
    let reached: boolean;
    try {
      reached = await waitForTrigger(trigger, fixture, notes, child);
      stopProcess(child.pid, true, "SIGKILL");
      killedExitCode = await child.exited;
    } finally {
      stopProcess(child.pid, true, "SIGKILL");
      await child.exited;
    }
    expect(reached).toBe(true);
    if (trigger.kind !== "delay") {
      expect(killedExitCode).not.toBe(0);
    }

    for (const note of notes) {
      const rewrittenBytes = expectedMovedBytes.get(note.to);
      const preserved =
        hasAnyBytesOnDisk(fixture, note.bytes) ||
        (rewrittenBytes !== undefined &&
          hasExactBytes(join(fixture, note.to), rewrittenBytes));
      expect(preserved).toBe(true);
    }
    for (const path of stationaryPaths) {
      const beforeBytes = stationaryBeforeBytes.get(path);
      const afterBytes = stationaryAfterBytes.get(path);
      const preserved =
        (beforeBytes !== undefined &&
          hasExactBytes(join(fixture, path), beforeBytes)) ||
        (afterBytes !== undefined &&
          hasExactBytes(join(fixture, path), afterBytes));
      expect(preserved).toBe(true);
    }

    const rerun = runNoteNameWithState(
      stateHome,
      "note-name",
      "apply",
      "--wiki",
      fixture,
    );
    expect({
      exitCode: rerun.exitCode,
      causeCode: rerun.causeCode,
    }).toEqual({
      exitCode: 0,
      causeCode: "SUCCESS_COMPLETED",
    });
    expect(wikiSnapshot(fixture)).toEqual(expectedSnapshot);

    const followUp = runNoteNameWithState(
      stateHome,
      "note-name",
      "apply",
      "--wiki",
      fixture,
    );
    expect({
      exitCode: followUp.exitCode,
      causeCode: followUp.causeCode,
      changeCount: readNumber(followUp.data?.["changeCount"], "changeCount"),
    }).toEqual({
      exitCode: 0,
      causeCode: "SUCCESS_COMPLETED",
      changeCount: 0,
    });
  }
}, 30_000);

test("destination with different bytes from its source still refuses with DOMAIN_NOTE_NAME_COLLISION and changes nothing", () => {
  const sourceNote = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "Source note moving to moved-note.md."',
    "---",
    "",
    "# Moved note",
    "",
    "Source body bytes.",
    "",
  ].join("\n");
  const differentDestinationNote = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "Existing note with different bytes."',
    "---",
    "",
    "# Moved note",
    "",
    "Different destination body bytes.",
    "",
  ].join("\n");

  const sameTitleDiffBytes = wikiFixture({
    "wiki/reference/old.md": sourceNote,
    "wiki/research/moved-note.md": differentDestinationNote,
  });
  const beforeSameTitle = fingerprint(sameTitleDiffBytes);
  for (const verb of ["plan", "apply"] as const) {
    const res = runNoteName("note-name", verb, "--wiki", sameTitleDiffBytes);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
    expect(fingerprint(sameTitleDiffBytes)).toBe(beforeSameTitle);
  }
});
