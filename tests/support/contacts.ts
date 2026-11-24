import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseJson, readObject, readString, readStringArray } from "./json.ts";
import { testFolder } from "./test-folder.ts";
import { readResultFields, root } from "./wiki.ts";

export type FakeContact = { readonly id: string; readonly name: string };

export type FakeGog = {
  readonly path: string;
  readonly argvLog: string;
  readonly answers: string;
};

export function fakeGog(
  contacts: readonly FakeContact[],
  options: {
    readonly failure?: {
      readonly exitCode: number;
      readonly errorClass: string;
      readonly message: string;
      readonly output?:
        | "json"
        | "stdout-text"
        | "stderr-text"
        | "warning-then-stdout-text";
      readonly jsonCode?: number;
    };
    readonly stdout?: string;
  } = {},
): FakeGog {
  const folder = testFolder("fake-gog-");
  const path = join(folder, "gog");
  const argvLog = join(folder, "argv.jsonl");
  const answers = join(folder, "answers.json");
  writeFileSync(
    answers,
    JSON.stringify({
      contacts,
      failure: options.failure ?? null,
      stdout: options.stdout ?? null,
    }),
  );
  writeFileSync(
    path,
    `#!/bin/sh\nexport FAKE_GOG_ARGV_LOG=${JSON.stringify(argvLog)}\nexport FAKE_GOG_ANSWERS=${JSON.stringify(answers)}\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(root, "tests/fixtures/fake-gog.ts"))} "$@"\n`,
  );
  chmodSync(path, 0o755);
  return { path, argvLog, answers };
}

export function gogCalls(gog: FakeGog): string[][] {
  if (!existsSync(gog.argvLog)) return [];
  return readFileSync(gog.argvLog, "utf8")
    .trim()
    .split("\n")
    .filter((line) => line !== "")
    .map((line, index) =>
      readStringArray(
        parseJson(line, `argvLog[${index}]`),
        `argvLog[${index}]`,
      ),
    );
}

export type ContactsEnvelope = {
  readonly message: string;
  readonly result: {
    readonly causeCode: string;
    readonly outcome: string;
    readonly repairAction: string | null;
    readonly data: Record<string, unknown> | null;
  };
};

function readContactsEnvelope(stdout: string): ContactsEnvelope {
  return readObject(parseJson(stdout, "envelope"), "envelope", (envelope) => ({
    message: readString(envelope["message"], "envelope.message"),
    result: readObject(envelope["result"], "envelope.result", readResultFields),
  }));
}

export function contactsCheck(
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): { readonly exitCode: number; readonly envelope: ContactsEnvelope } {
  const run = Bun.spawnSync(
    [
      process.execPath,
      join(root, "src/cli.ts"),
      "contacts",
      "check",
      ...args,
      "--json",
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        XDG_STATE_HOME: testFolder("contacts-state-"),
        ...env,
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const stdout = run.stdout.toString();
  if (stdout.trim() === "")
    throw new Error(
      `Expected JSON stdout, got exit=${String(run.exitCode)} stderr=${run.stderr.toString()}`,
    );
  return {
    exitCode: run.exitCode,
    envelope: readContactsEnvelope(stdout),
  };
}
