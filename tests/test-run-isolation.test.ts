import { expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { insideFolder } from "../scripts/test-run.ts";
import { applyArgs, crashCase } from "./support/note-name-crash.ts";
import { rewriteHeavyScenario } from "./support/note-name-crash-scenarios.ts";
import { cli } from "./support/status-fixture.ts";
import { testFolder } from "./support/test-folder.ts";
import { root, wiki } from "./support/wiki.ts";

function homeWikiStatePath(homeFolder: string): string {
  return join(homeFolder, ".local", "state", "my-agent-dojo", "wiki-personal");
}

function diagnosticsFilesIn(stateBase: string): string[] {
  const folder = join(
    stateBase,
    "my-agent-dojo",
    "wiki-personal",
    "diagnostics",
  );
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((name) => name.endsWith(".jsonl"));
}

function withFakeHome<Value>(fakeHome: string, run: () => Value): Value {
  const previousHome = process.env.HOME;
  process.env.HOME = fakeHome;
  try {
    return run();
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
  }
}

test("test runner sets STATE_TEST_DIR and XDG_STATE_HOME outside ~/.local/state/my-agent-dojo/wiki-personal", () => {
  const runnerStateDir = process.env.STATE_TEST_DIR;
  const runnerXdgStateHome = process.env.XDG_STATE_HOME;
  const realHomeState = homeWikiStatePath(homedir());

  expect(runnerStateDir).toBeDefined();
  expect(isAbsolute(runnerStateDir ?? "")).toBe(true);
  expect(insideFolder(runnerStateDir ?? "", realHomeState)).toBe(false);

  expect(runnerXdgStateHome).toBeDefined();
  expect(isAbsolute(runnerXdgStateHome ?? "")).toBe(true);
  expect(insideFolder(runnerXdgStateHome ?? "", realHomeState)).toBe(false);
});

test("diagnostics-emitting note check through the wiki helper writes no diagnostics under HOME/.local/state/my-agent-dojo/wiki-personal", () => {
  const positiveHome = testFolder("isolation-diag-positive-home-");
  const unisolatedEnv: Record<string, string | undefined> = {
    ...process.env,
    HOME: positiveHome,
  };
  delete unisolatedEnv["XDG_STATE_HOME"];
  delete unisolatedEnv["STATE_TEST_DIR"];
  const positiveRun = Bun.spawnSync(
    [process.execPath, "run", cli, "note", "check", "--wiki", root, "--json"],
    {
      cwd: root,
      env: unisolatedEnv,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  expect(positiveRun.exitCode).toBe(0);
  expect(
    diagnosticsFilesIn(join(positiveHome, ".local", "state")).length,
  ).toBeGreaterThan(0);

  const isolatedHome = testFolder("isolation-diag-isolated-home-");
  const isolatedRun = withFakeHome(isolatedHome, () =>
    wiki("note", "check", "--wiki", root),
  );
  expect(isolatedRun.exitCode).toBe(0);
  expect(existsSync(homeWikiStatePath(isolatedHome))).toBe(false);
  expect(existsSync(join(isolatedHome, ".local", "state"))).toBe(false);
  expect(
    diagnosticsFilesIn(process.env.XDG_STATE_HOME ?? "").length,
  ).toBeGreaterThan(0);
});

test("inspect and changing commands under the test runner environment write state and diagnostics into the isolated folder and never into HOME/.local/state", () => {
  const positiveCase = crashCase(rewriteHeavyScenario);
  const positiveHome = testFolder("isolation-state-positive-home-");
  const unisolatedEnv: Record<string, string | undefined> = {
    ...process.env,
    HOME: positiveHome,
  };
  delete unisolatedEnv["XDG_STATE_HOME"];
  delete unisolatedEnv["STATE_TEST_DIR"];
  const positiveRun = Bun.spawnSync(
    [process.execPath, "run", cli, ...applyArgs(positiveCase), "--json"],
    {
      cwd: root,
      env: unisolatedEnv,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  expect(positiveRun.exitCode).toBe(0);
  expect(existsSync(homeWikiStatePath(positiveHome))).toBe(true);

  const isolatedHome = testFolder("isolation-class-home-");
  const inspectCommands: readonly (readonly string[])[] = [
    ["note", "check", "--wiki", root],
    ["family", "check", "--wiki", root],
    ["status"],
  ];
  withFakeHome(isolatedHome, () => {
    for (const args of inspectCommands) {
      const result = wiki(...args);
      expect(result.exitCode).toBe(0);
    }
    const isolatedCase = crashCase(rewriteHeavyScenario);
    const applyRun = Bun.spawnSync(
      [process.execPath, "run", cli, ...applyArgs(isolatedCase), "--json"],
      {
        cwd: root,
        env: { ...process.env },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect(applyRun.exitCode).toBe(0);
  });

  expect(existsSync(homeWikiStatePath(isolatedHome))).toBe(false);
  expect(existsSync(join(isolatedHome, ".local", "state"))).toBe(false);

  const isolatedXdgStateHome = process.env.XDG_STATE_HOME ?? "";
  expect(existsSync(join(isolatedXdgStateHome, "wiki-personal", "state"))).toBe(
    true,
  );
  expect(diagnosticsFilesIn(isolatedXdgStateHome).length).toBeGreaterThan(0);
}, 60_000);
