import { expect, test } from "bun:test";
import { chmodSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  applyArgs,
  controlRun,
  crashCase,
  crashCli,
  namedDiffers,
  namedLocations,
  originalHashes,
  planArgs,
  restoreFromMessage,
  sha256,
  treeDifference,
  treeSnapshot,
} from "./support/note-name-crash.ts";
import type { CrashCase } from "./support/note-name-crash.ts";
import { git } from "./support/git-fixture.ts";
import { root } from "./support/wiki.ts";
import { rewriteHeavyScenario } from "./support/note-name-crash-scenarios.ts";

const stageMark = ".note-name-stage-";

async function killedOnceStaged(): Promise<CrashCase> {
  const run = crashCase(rewriteHeavyScenario);
  const killed = await crashCli(run, applyArgs(run), {
    log: join(run.folder, "kill.log"),
    killOnPath: stageMark,
  });
  expect(killed.killed).toBe(true);
  return run;
}

test("note-name apply stopped once a stage file exists names a kept copy of every touched file, each with its original sha256", async () => {
  const control = await controlRun(rewriteHeavyScenario);
  const run = await killedOnceStaged();
  const original = originalHashes(rewriteHeavyScenario);

  const rerun = await crashCli(run, applyArgs(run));
  expect(rerun.causeCode).toBe("DOMAIN_NOTE_NAME_APPLY_UNRESOLVED");
  const named = namedLocations(rerun.message);
  const stateReport = await crashCli(run, ["state", "report"]);
  expect(stateReport.data?.["unfinished"]).toHaveLength(1);

  const kept = control.touched.map((path) => {
    const fromRefusal = named.get(path);
    return {
      path,
      keptHash:
        fromRefusal !== undefined && existsSync(join(run.fixture, fromRefusal))
          ? sha256(readFileSync(join(run.fixture, fromRefusal)))
          : "(not named)",
    };
  });
  expect(kept).toEqual(
    control.touched.map((path) => ({
      path,
      keptHash: original.get(path) ?? "",
    })),
  );
}, 60_000);

test("note-name apply stopped once a stage file exists runs again after every kept copy is put back: plan succeeds, the tree equals the control and a second apply reports 0 changes", async () => {
  const control = await controlRun(rewriteHeavyScenario);
  const run = await killedOnceStaged();

  const refused = await crashCli(run, applyArgs(run));
  expect(refused.causeCode).toBe("DOMAIN_NOTE_NAME_APPLY_UNRESOLVED");
  restoreFromMessage(run.fixture, refused.message);
  const planned = await crashCli(run, planArgs(run));
  const applied = await crashCli(run, applyArgs(run));
  const tree = treeSnapshot(run.fixture);
  const second = await crashCli(run, applyArgs(run));
  const stateReport = await crashCli(run, ["state", "report"]);

  expect({
    plan: planned.causeCode,
    apply: applied.causeCode,
    differsFromControl: treeDifference(tree, control.final),
    secondApply: [second.causeCode, second.data?.["changeCount"]],
    unfinished: stateReport.data?.["unfinished"],
  }).toEqual({
    plan: "SUCCESS_UNCHANGED",
    apply: "SUCCESS_COMPLETED",
    differsFromControl: [],
    secondApply: ["SUCCESS_COMPLETED", 0],
    unfinished: [],
  });
}, 60_000);

test("note-name apply and plan still refuse a partly restored wiki, unchanged, and name the path that differs and each kept copy", async () => {
  const run = await killedOnceStaged();
  const refused = await crashCli(run, applyArgs(run));
  expect(refused.causeCode).toBe("DOMAIN_NOTE_NAME_APPLY_UNRESOLVED");
  const staged = namedDiffers(refused.message).find((item) =>
    item.path.includes(stageMark),
  );
  expect(staged).toBeDefined();
  const leftOut = staged?.path.slice(0, staged.path.indexOf(stageMark)) ?? "";
  restoreFromMessage(
    run.fixture,
    refused.message,
    new Set([leftOut, staged?.path ?? ""]),
  );
  const before = treeSnapshot(run.fixture);

  for (const args of [applyArgs(run), planArgs(run)]) {
    const rerun = await crashCli(run, args);
    expect({
      verb: args[1],
      cause: rerun.causeCode,
      namesLeftOut: rerun.message.includes(`${leftOut} (missing)`),
      namesStage: rerun.message.includes(`${staged?.path ?? ""} (leftover)`),
      keptCopies: namedLocations(rerun.message).size,
      changed: treeDifference(treeSnapshot(run.fixture), before),
    }).toEqual({
      verb: args[1],
      cause: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
      namesLeftOut: true,
      namesStage: true,
      keptCopies: 8,
      changed: [],
    });
  }
}, 60_000);

test("note-name apply that fails inside its work puts the kept originals back, so the wiki ends unchanged and the next apply runs", async () => {
  const control = await controlRun(rewriteHeavyScenario);
  const run = crashCase(rewriteHeavyScenario);
  const before = treeSnapshot(run.fixture);
  const research = join(run.fixture, "wiki/research");
  chmodSync(research, 0o555);
  const failed = await crashCli(run, applyArgs(run)).finally(() => {
    chmodSync(research, 0o755);
  });
  const wikiChanges = treeDifference(treeSnapshot(run.fixture), before).filter(
    (path) => !path.startsWith(".note-name-originals/"),
  );
  const rerun = await crashCli(run, applyArgs(run));

  expect({
    failed: failed.causeCode,
    wikiChanges,
    rerun: rerun.causeCode,
    differsFromControl: treeDifference(
      treeSnapshot(run.fixture),
      control.final,
    ),
  }).toEqual({
    failed: "DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED",
    wikiChanges: [],
    rerun: "SUCCESS_COMPLETED",
    differsFromControl: [],
  });
}, 60_000);

test("kept copies left by an interrupted note-name apply never show in git status of a wiki that uses this repository's .gitignore", async () => {
  const run = crashCase(rewriteHeavyScenario);
  copyFileSync(join(root, ".gitignore"), join(run.fixture, ".gitignore"));
  git(run.fixture, "init", "--quiet", "--initial-branch=main");
  git(
    run.fixture,
    "add",
    "--",
    ".gitignore",
    ...Object.keys(rewriteHeavyScenario.files),
  );
  git(run.fixture, "commit", "--quiet", "-m", "Fixture wiki");
  const killed = await crashCli(run, applyArgs(run), {
    log: join(run.folder, "kill.log"),
    killOnPath: stageMark,
  });
  const kept = [...treeSnapshot(run.fixture).keys()].filter((path) =>
    path.startsWith(".note-name-originals/"),
  );
  const listed = git(
    run.fixture,
    "status",
    "--porcelain",
    "--untracked-files=all",
  )
    .split("\n")
    .filter((line) => line.includes(".note-name-originals"));

  expect({
    killed: killed.killed,
    keptCopies: kept.length,
    listedInGitStatus: listed,
  }).toEqual({
    killed: true,
    keptCopies: 8,
    listedInGitStatus: [],
  });
}, 60_000);

test("note-name plan and apply recovery stations point to state report rather than retired status", async () => {
  const run = crashCase(rewriteHeavyScenario);
  for (const identity of [
    "wiki-personal.note-name.plan",
    "wiki-personal.note-name.apply",
  ]) {
    const discovered = await crashCli(run, ["--discover-command", identity]);
    expect(discovered.exitCode).toBe(0);
    const serialized = JSON.stringify(discovered.data);
    expect(serialized).toContain("state report");
    expect(serialized).toContain("wiki-personal.state.report");
    expect(serialized).not.toContain("wiki-personal.status");
    expect(serialized).not.toContain("Run status");
    expect(serialized).not.toContain("run status");
  }
});
