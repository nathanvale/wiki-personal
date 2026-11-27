import { join } from "node:path";
import {
  parseJson,
  readNullableString,
  readObject,
  readString,
} from "./json.ts";
import { readResultFields, root, wikiFixture } from "./wiki.ts";

export type NoteCheckEnvelope = {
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

export function readNoteCheckEnvelope(stdout: string): NoteCheckEnvelope {
  return readObject(parseJson(stdout, "envelope"), "envelope", (envelope) => {
    const result = readObject(
      envelope["result"],
      "envelope.result",
      (record, path) => ({
        commandIdentity: readString(
          record["commandIdentity"],
          `${path}.commandIdentity`,
        ),
        ...readResultFields(record, path),
      }),
    );
    const checked = {
      contractVersion: readString(
        envelope["contractVersion"],
        "envelope.contractVersion",
      ),
      message: readString(envelope["message"], "envelope.message"),
      result,
    };
    if (envelope["diagnostics"] === undefined) return checked;
    return {
      ...checked,
      diagnostics: readObject(
        envelope["diagnostics"],
        "envelope.diagnostics",
        (record, path) => ({
          status: readString(record["status"], `${path}.status`),
          file: readNullableString(record["file"], `${path}.file`),
        }),
      ),
    };
  });
}

export function runNoteCheck(
  args: readonly string[],
  extraEnv: Readonly<Record<string, string>> = {},
  workingDirectory: string = root,
  spawnTimeoutMilliseconds = 4_000,
): { readonly exitCode: number; readonly envelope: NoteCheckEnvelope } {
  const stateHome = wikiFixture({});
  const run = Bun.spawnSync(
    ["bun", join(root, "src/cli.ts"), "note", "check", ...args, "--json"],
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
    envelope: readNoteCheckEnvelope(stdout),
  };
}
