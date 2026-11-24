import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseJsonRecord,
  readNullableRecord,
  readNullableString,
  readOptionalRecord,
  readRecord,
  readString,
} from "./json.ts";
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

function readNotesCheckEnvelope(stdout: string): NotesCheckEnvelope {
  const envelope = parseJsonRecord(stdout, "envelope");
  const result = readRecord(envelope["result"], "envelope.result");
  const diagnosticsRecord = readOptionalRecord(
    envelope["diagnostics"],
    "envelope.diagnostics",
  );
  const base: NotesCheckEnvelope = {
    contractVersion: readString(
      envelope["contractVersion"],
      "envelope.contractVersion",
    ),
    message: readString(envelope["message"], "envelope.message"),
    result: {
      commandIdentity: readString(
        result["commandIdentity"],
        "envelope.result.commandIdentity",
      ),
      causeCode: readString(result["causeCode"], "envelope.result.causeCode"),
      outcome: readString(result["outcome"], "envelope.result.outcome"),
      repairAction: readNullableString(
        result["repairAction"],
        "envelope.result.repairAction",
      ),
      data: readNullableRecord(result["data"], "envelope.result.data"),
    },
  };
  if (diagnosticsRecord === undefined) return base;
  return {
    ...base,
    diagnostics: {
      status: readString(
        diagnosticsRecord["status"],
        "envelope.diagnostics.status",
      ),
      file: readNullableString(
        diagnosticsRecord["file"],
        "envelope.diagnostics.file",
      ),
    },
  };
}

export function runNotesCheck(
  args: readonly string[],
  extraEnv: Readonly<Record<string, string>> = {},
  workingDirectory: string = root,
  spawnTimeoutMilliseconds = 4_000,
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
      timeout: spawnTimeoutMilliseconds,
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
    envelope: readNotesCheckEnvelope(stdout),
  };
}

export function makeFakeRumdl(scriptBody: string): string {
  const dir = wikiFixture({});
  const scriptPath = join(dir, "fake-rumdl.sh");
  writeFileSync(scriptPath, `#!/bin/sh\n${scriptBody}\n`);
  chmodSync(scriptPath, 0o755);
  return scriptPath;
}

export function recordingRumdl(logPath: string): string {
  const realRumdl = join(root, "node_modules/.bin/rumdl");
  return makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  exec ${JSON.stringify(realRumdl)} "$@"
fi
for argument in "$@"; do
  printf '%s\\n' "$argument" >> ${JSON.stringify(logPath)}
done
exec ${JSON.stringify(realRumdl)} "$@"
`);
}

function recordedArguments(logPath: string): string[] {
  return existsSync(logPath) ? readFileSync(logPath, "utf8").split("\n") : [];
}

export function pathsGivenToRumdl(logPath: string, folder: string): string[] {
  return recordedArguments(logPath)
    .filter((line) => line.startsWith(`${folder}/`))
    .map((line) => line.slice(folder.length + 1));
}

export function rumdlCheckRuns(logPath: string): number {
  return recordedArguments(logPath).filter((line) => line === "check").length;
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
    .map((line, index) => parseJsonRecord(line, `diagnostics[${index}]`));
}
