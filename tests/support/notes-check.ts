import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root, wikiFixture } from "./wiki.ts";

export type NotesCheckEnvelope = {
  readonly contractVersion: string;
  readonly message: string;
  readonly result: {
    readonly commandIdentity: string;
    readonly causeCode: string;
    readonly outcome: string;
    readonly repairAction: string | null;
    readonly data: Record<string, unknown> | null;
  };
  readonly diagnostics?: {
    readonly status: string;
    readonly file: string | null;
  };
};

export const cleanTargetNote = `---
type: entity
title: "Ada Lovelace"
status: active
created: "2026-11-23"
updated: "2026-11-23"
tags: [vault-pilot]
record_id: person_ada
family: person
aliases: []
contact_sources: []
---

# Ada Lovelace

## Context

Ada Lovelace is a clean fixture note with prose intentionally longer than eighty characters so MD013 stays disabled on real wiki prose.
`;

export function runNotesCheck(
  args: readonly string[],
  extraEnv: Readonly<Record<string, string>> = {},
  workingDirectory: string = root,
): { readonly exitCode: number; readonly envelope: NotesCheckEnvelope } {
  const stateHome = wikiFixture({});
  const run = Bun.spawnSync(
    ["bun", join(root, "src/cli.ts"), "notes", "check", ...args, "--json"],
    {
      cwd: workingDirectory,
      env: {
        ...process.env,
        XDG_STATE_HOME: stateHome,
        ...extraEnv,
      },
      stdout: "pipe",
      stderr: "pipe",
      timeout: 4_000,
    },
  );
  const stdout = run.stdout.toString();
  if (stdout.trim() === "") {
    throw new Error(
      `Expected JSON stdout, got exit=${String(run.exitCode)} stderr=${run.stderr.toString()}`,
    );
  }
  return {
    exitCode: run.exitCode,
    envelope: JSON.parse(stdout) as NotesCheckEnvelope,
  };
}

export function makeFakeRumdl(scriptBody: string): string {
  const dir = wikiFixture({});
  const scriptPath = join(dir, "fake-rumdl.sh");
  writeFileSync(scriptPath, `#!/bin/sh\n${scriptBody}\n`);
  chmodSync(scriptPath, 0o755);
  return scriptPath;
}

export function readDiagnosticsEvents(
  envelope: NotesCheckEnvelope,
): Record<string, unknown>[] {
  const file = envelope.diagnostics?.file;
  if (typeof file !== "string") return [];
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}
