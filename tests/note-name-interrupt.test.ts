import { expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  watch,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { stopProcess } from "../scripts/test-run.ts";
import { readNumber } from "./support/json.ts";
import {
  buildInterruptNotes,
  hasStageFile,
  runNoteName,
  runNoteNameWithState,
  wikiSnapshot,
} from "./support/note-name-interrupt.ts";
import type { InterruptNote } from "./support/note-name-interrupt.ts";
import { fingerprint, root, wikiFixture } from "./support/wiki.ts";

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

async function waitForCondition(
  fixture: string,
  matched: () => boolean,
  child: ReturnType<typeof Bun.spawn>,
): Promise<boolean> {
  if (matched()) return true;
  let reached = false;
  await new Promise<void>((resolve) => {
    const check = () => {
      if (matched()) {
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

async function killApplyAtCondition(
  fixture: string,
  stateHome: string,
  matched: () => boolean,
): Promise<{ readonly reached: boolean; readonly exitCode: number | null }> {
  const child = Bun.spawn(
    ["bun", "run", "start", "note-name", "apply", "--wiki", fixture, "--json"],
    {
      cwd: root,
      env: { ...process.env, XDG_STATE_HOME: stateHome },
      stdout: "pipe",
      stderr: "pipe",
      detached: true,
    },
  );
  let reached = false;
  let exitCode: number | null = null;
  try {
    reached = await waitForCondition(fixture, matched, child);
    stopProcess(child.pid, true, "SIGKILL");
    exitCode = await child.exited;
  } finally {
    stopProcess(child.pid, true, "SIGKILL");
    await child.exited;
  }
  return { reached, exitCode };
}

test("killed mid-run, then a destination hand-edited, then rerun refuses with DOMAIN_NOTE_NAME_APPLY_UNRESOLVED and leaves the edit untouched", async () => {
  const notes = buildInterruptNotes(20);
  const fixture = wikiFixture(buildInterruptFixtureFiles(notes));
  const stateHome = wikiFixture({});

  const killed = await killApplyAtCondition(fixture, stateHome, () =>
    notes.some((note) => existsSync(join(fixture, note.to))),
  );
  expect(killed.reached).toBe(true);
  expect(killed.exitCode).not.toBe(0);

  const placed = notes.find((note) => existsSync(join(fixture, note.to)));
  expect(placed).toBeDefined();
  if (placed === undefined) return;

  const destinationPath = join(fixture, placed.to);
  const editedText = `${readFileSync(destinationPath, "utf8")}\nMANUAL EDIT\n`;
  writeFileSync(destinationPath, editedText, "utf8");
  const snapshotBeforeRerun = wikiSnapshot(fixture);

  for (const verb of ["plan", "apply"] as const) {
    const rerun = runNoteNameWithState(
      stateHome,
      "note-name",
      verb,
      "--wiki",
      fixture,
    );
    expect({
      verb,
      exitCode: rerun.exitCode,
      causeCode: rerun.causeCode,
    }).toEqual({
      verb,
      exitCode: 3,
      causeCode: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
    });
    expect(readFileSync(destinationPath, "utf8")).toBe(editedText);
    expect(wikiSnapshot(fixture)).toEqual(snapshotBeforeRerun);
  }
}, 30_000);

test("killed mid-run, then an unrelated file placed at a planned destination, then rerun refuses with DOMAIN_NOTE_NAME_APPLY_UNRESOLVED and leaves that file untouched", async () => {
  const notes = buildInterruptNotes(20);
  const fixture = wikiFixture(buildInterruptFixtureFiles(notes));
  const stateHome = wikiFixture({});

  const killed = await killApplyAtCondition(fixture, stateHome, () =>
    hasStageFile(fixture),
  );
  expect(killed.reached).toBe(true);
  expect(killed.exitCode).not.toBe(0);

  const unplaced = [...notes]
    .reverse()
    .find((note) => !existsSync(join(fixture, note.to)));
  expect(unplaced).toBeDefined();
  if (unplaced === undefined) return;

  const targetFull = join(fixture, unplaced.to);
  const unrelatedText = "# Unrelated file\n\nDo not touch these bytes.\n";
  mkdirSync(dirname(targetFull), { recursive: true });
  writeFileSync(targetFull, unrelatedText, "utf8");
  const snapshotBeforeRerun = wikiSnapshot(fixture);

  for (const verb of ["plan", "apply"] as const) {
    const rerun = runNoteNameWithState(
      stateHome,
      "note-name",
      verb,
      "--wiki",
      fixture,
    );
    expect({
      verb,
      exitCode: rerun.exitCode,
      causeCode: rerun.causeCode,
    }).toEqual({
      verb,
      exitCode: 3,
      causeCode: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
    });
    expect(readFileSync(targetFull, "utf8")).toBe(unrelatedText);
    expect(wikiSnapshot(fixture)).toEqual(snapshotBeforeRerun);
  }
}, 30_000);

test("an uninterrupted plan, apply, apply still reports 0 changes on the second apply", () => {
  const fixture = wikiFixture({
    "wiki/reference/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Note moved cleanly."',
      "---",
      "",
      "# Moved note",
      "",
      "Body with [peer](./peer-note.md).",
      "",
    ].join("\n"),
    "wiki/reference/peer-note.md": [
      "---",
      "family: reference",
      "tags: [vault-pilot]",
      'summary: "Peer note."',
      "---",
      "",
      "# Peer note",
      "",
      "Fact.",
      "",
    ].join("\n"),
    "startup.md": [
      "# Startup",
      "",
      "- Read `$HOME/code/wiki-personal/wiki/reference/old.md`.",
      "",
    ].join("\n"),
  });
  const stateHome = wikiFixture({});

  const planned = runNoteNameWithState(
    stateHome,
    "note-name",
    "plan",
    "--wiki",
    fixture,
  );
  expect(planned.exitCode).toBe(0);
  expect(planned.causeCode).toBe("SUCCESS_UNCHANGED");

  const firstApply = runNoteNameWithState(
    stateHome,
    "note-name",
    "apply",
    "--wiki",
    fixture,
  );
  expect(firstApply.exitCode).toBe(0);
  expect(firstApply.causeCode).toBe("SUCCESS_COMPLETED");
  expect(
    readNumber(firstApply.data?.["changeCount"], "changeCount"),
  ).toBeGreaterThan(0);

  const secondApply = runNoteNameWithState(
    stateHome,
    "note-name",
    "apply",
    "--wiki",
    fixture,
  );
  expect({
    exitCode: secondApply.exitCode,
    causeCode: secondApply.causeCode,
    changeCount: readNumber(secondApply.data?.["changeCount"], "changeCount"),
  }).toEqual({
    exitCode: 0,
    causeCode: "SUCCESS_COMPLETED",
    changeCount: 0,
  });

  const statusAfter = runNoteNameWithState(stateHome, "status");
  expect(statusAfter.exitCode).toBe(0);
  expect(statusAfter.data?.["unfinished"]).toEqual([]);
});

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
