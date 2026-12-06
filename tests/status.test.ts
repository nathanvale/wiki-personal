import { expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { applyArgs, crashCase, crashCli } from "./support/note-name-crash.ts";
import { rewriteHeavyScenario } from "./support/note-name-crash-scenarios.ts";
import {
  runStatus,
  seedUnresolvedOperation,
} from "./support/status-fixture.ts";
import { testFolder } from "./support/test-folder.ts";

const stageMark = ".note-name-stage-";

test("status reports wikiRoot and wikiExists: false for an unresolved note-name apply whose wiki folder was deleted", async () => {
  const run = crashCase(rewriteHeavyScenario);
  const expectedWikiRoot = realpathSync.native(run.fixture);
  const killed = await crashCli(run, applyArgs(run), {
    log: join(run.folder, "kill.log"),
    killOnPath: stageMark,
  });
  expect(killed.killed).toBe(true);

  rmSync(run.fixture, { recursive: true, force: true });
  expect(existsSync(expectedWikiRoot)).toBe(false);

  const status = runStatus(run.stateHome);
  expect({
    exitCode: status.exitCode,
    causeCode: status.causeCode,
    message: status.message,
    unfinished: status.unfinished.map((entry) => ({
      commandIdentity: entry.commandIdentity,
      wikiRoot: entry.wikiRoot,
      wikiExists: entry.wikiExists,
    })),
    nextMentionsWikiRoot: status.nextText.includes("wiki root"),
    nextSaysBlocksNothing: status.nextText.includes("blocks nothing"),
  }).toEqual({
    exitCode: 0,
    causeCode: "SUCCESS_UNCHANGED",
    message:
      "The command-line tool runs (0 unfinished operations for existing wikis; 1 for a wiki that no longer exists).",
    unfinished: [
      {
        commandIdentity: "wiki-personal.note-name.apply",
        wikiRoot: expectedWikiRoot,
        wikiExists: false,
      },
    ],
    nextMentionsWikiRoot: true,
    nextSaysBlocksNothing: true,
  });
}, 60_000);

test("status reports wikiRoot and wikiExists: true for an unresolved note-name apply on an existing wiki", async () => {
  const run = crashCase(rewriteHeavyScenario);
  const expectedWikiRoot = realpathSync.native(run.fixture);
  const killed = await crashCli(run, applyArgs(run), {
    log: join(run.folder, "kill.log"),
    killOnPath: stageMark,
  });
  expect(killed.killed).toBe(true);

  const status = runStatus(run.stateHome);
  expect({
    exitCode: status.exitCode,
    causeCode: status.causeCode,
    message: status.message,
    unfinished: status.unfinished.map((entry) => ({
      commandIdentity: entry.commandIdentity,
      wikiRoot: entry.wikiRoot,
      wikiExists: entry.wikiExists,
      hasLocations: entry.locationsCount > 0,
    })),
  }).toEqual({
    exitCode: 0,
    causeCode: "SUCCESS_UNCHANGED",
    message:
      "The command-line tool runs (1 unfinished operation for an existing wiki; 0 for wikis that no longer exist).",
    unfinished: [
      {
        commandIdentity: "wiki-personal.note-name.apply",
        wikiRoot: expectedWikiRoot,
        wikiExists: true,
        hasLocations: true,
      },
    ],
  });
}, 60_000);

test("status reports wikiRoot: null and wikiExists: null for an unresolved run whose scope names no wiki resource", async () => {
  const unknownFolder = testFolder("status-unscoped-unknown-");
  const unknownStateHome = join(unknownFolder, "state");
  await seedUnresolvedOperation(unknownStateHome, { unknown: true });

  const unknownStatus = runStatus(unknownStateHome);
  expect({
    exitCode: unknownStatus.exitCode,
    causeCode: unknownStatus.causeCode,
    message: unknownStatus.message,
    unfinished: unknownStatus.unfinished.map((entry) => ({
      wikiRoot: entry.wikiRoot,
      wikiExists: entry.wikiExists,
    })),
  }).toEqual({
    exitCode: 0,
    causeCode: "SUCCESS_UNCHANGED",
    message:
      "The command-line tool runs (0 unfinished operations for existing wikis; 0 for wikis that no longer exist; 1 with no wiki scope).",
    unfinished: [{ wikiRoot: null, wikiExists: null }],
  });

  const otherFolder = testFolder("status-unscoped-other-");
  const otherStateHome = join(otherFolder, "state");
  await seedUnresolvedOperation(
    otherStateHome,
    { resources: [{ resource: "other", key: "alpha" }] },
    "wiki-personal.other.apply",
  );

  const otherStatus = runStatus(otherStateHome);
  expect({
    exitCode: otherStatus.exitCode,
    causeCode: otherStatus.causeCode,
    message: otherStatus.message,
    unfinished: otherStatus.unfinished.map((entry) => ({
      wikiRoot: entry.wikiRoot,
      wikiExists: entry.wikiExists,
    })),
  }).toEqual({
    exitCode: 0,
    causeCode: "SUCCESS_UNCHANGED",
    message:
      "The command-line tool runs (0 unfinished operations for existing wikis; 0 for wikis that no longer exist; 1 with no wiki scope).",
    unfinished: [{ wikiRoot: null, wikiExists: null }],
  });
});

test("property: for any mix of existing and missing wiki folders, message counts add up to total and each wikiExists matches disk", async () => {
  const mixes: readonly (readonly [number, number])[] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [2, 0],
    [0, 2],
    [2, 3],
    [3, 1],
    [4, 2],
  ];
  const countPattern =
    /^\D+(\d+) unfinished operations? for (?:an existing wiki|existing wikis); (\d+) for (?:a wiki that no longer exists|wikis that no longer exist)\)\.$/;

  for (const [existingCount, missingCount] of mixes) {
    const folder = testFolder(`status-mix-${existingCount}-${missingCount}-`);
    const stateHome = join(folder, "state");
    const expected = new Map<string, boolean>();

    for (let index = 0; index < existingCount; index += 1) {
      const wikiRoot = join(folder, `existing-${index}`);
      mkdirSync(wikiRoot, { recursive: true });
      const canonical = realpathSync.native(wikiRoot);
      expected.set(canonical, true);
      await seedUnresolvedOperation(stateHome, {
        resources: [{ resource: "wiki", key: canonical }],
      });
    }

    for (let index = 0; index < missingCount; index += 1) {
      const wikiRoot = join(folder, `missing-${index}`);
      mkdirSync(wikiRoot, { recursive: true });
      const canonical = realpathSync.native(wikiRoot);
      rmSync(canonical, { recursive: true, force: true });
      if (index === 0 && missingCount > 1) {
        writeFileSync(canonical, "not-a-directory");
      }
      expected.set(canonical, false);
      await seedUnresolvedOperation(stateHome, {
        resources: [{ resource: "wiki", key: canonical }],
      });
    }

    const status = runStatus(stateHome);
    const match = countPattern.exec(status.message);
    expect(match).not.toBeNull();
    const parsedExisting = Number(match?.[1]);
    const parsedMissing = Number(match?.[2]);
    expect({
      mix: [existingCount, missingCount],
      total: status.unfinished.length,
      sum: parsedExisting + parsedMissing,
      parsedExisting,
      parsedMissing,
    }).toEqual({
      mix: [existingCount, missingCount],
      total: existingCount + missingCount,
      sum: existingCount + missingCount,
      parsedExisting: existingCount,
      parsedMissing: missingCount,
    });

    for (const entry of status.unfinished) {
      expect(entry.wikiRoot).not.toBeNull();
      const wikiRoot = entry.wikiRoot ?? "";
      expect(expected.has(wikiRoot)).toBe(true);
      expect(entry.wikiExists).toBe(expected.get(wikiRoot) ?? null);
    }
  }
}, 60_000);
