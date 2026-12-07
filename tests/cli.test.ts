import { expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { testFolder } from "./support/test-folder.ts";

const cli = join(import.meta.dir, "../src/cli.ts");

test("state report runs from any folder", () => {
  const elsewhere = testFolder("cli-");
  try {
    const child = Bun.spawnSync(
      [process.execPath, "run", cli, "state", "report", "--json"],
      {
        cwd: elsewhere,
        env: { ...process.env, XDG_STATE_HOME: elsewhere },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect({
      exitCode: child.exitCode,
      stderr: child.stderr.toString(),
    }).toEqual({ exitCode: 0, stderr: "" });
    expect(JSON.parse(child.stdout.toString())).toMatchObject({
      result: {
        commandIdentity: "wiki-personal.state.report",
        causeCode: "SUCCESS_UNCHANGED",
        data: { unfinished: [] },
      },
    });
  } finally {
    rmSync(elsewhere, { recursive: true });
  }
});

test("state report refuses unreadable or corrupt state instead of succeeding", () => {
  const stateHome = testFolder("cli-state-unreadable-");
  try {
    mkdirSync(join(stateHome, "wiki-personal"), { recursive: true });
    writeFileSync(join(stateHome, "wiki-personal", "state"), "not-a-directory");
    const child = Bun.spawnSync(
      [process.execPath, "run", cli, "state", "report", "--json"],
      {
        cwd: stateHome,
        env: { ...process.env, XDG_STATE_HOME: stateHome },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect(child.exitCode).toBe(3);
    expect(JSON.parse(child.stdout.toString())).toMatchObject({
      result: {
        commandIdentity: "wiki-personal.state.report",
        outcome: "refused",
        causeCode: "DOMAIN_PRECONDITION_UNMET",
        data: null,
      },
    });
  } finally {
    rmSync(stateHome, { recursive: true, force: true });
  }
});
