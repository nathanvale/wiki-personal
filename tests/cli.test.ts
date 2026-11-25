import { expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { testFolder } from "./support/test-folder.ts";

const cli = join(import.meta.dir, "../src/cli.ts");

test("status reports that the command-line tool runs, from any folder", () => {
  const elsewhere = testFolder("cli-");
  try {
    const child = Bun.spawnSync(
      [process.execPath, "run", cli, "status", "--json"],
      { cwd: elsewhere, env: process.env, stdout: "pipe", stderr: "pipe" },
    );
    expect({
      exitCode: child.exitCode,
      stderr: child.stderr.toString(),
    }).toEqual({ exitCode: 0, stderr: "" });
    expect(JSON.parse(child.stdout.toString())).toMatchObject({
      result: {
        commandIdentity: "wiki-personal.status",
        causeCode: "SUCCESS_UNCHANGED",
        data: { ready: true },
      },
    });
  } finally {
    rmSync(elsewhere, { recursive: true });
  }
});

test("P1: status refuses unreadable or corrupt state instead of reporting ready", () => {
  const stateHome = testFolder("cli-state-unreadable-");
  try {
    mkdirSync(join(stateHome, "wiki-personal"), { recursive: true });
    writeFileSync(join(stateHome, "wiki-personal", "state"), "not-a-directory");
    const child = Bun.spawnSync(
      [process.execPath, "run", cli, "status", "--json"],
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
        commandIdentity: "wiki-personal.status",
        outcome: "refused",
        causeCode: "DOMAIN_PRECONDITION_UNMET",
        data: null,
      },
    });
  } finally {
    rmSync(stateHome, { recursive: true, force: true });
  }
});
