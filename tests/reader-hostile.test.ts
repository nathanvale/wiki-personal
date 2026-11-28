import { describe, expect, test } from "bun:test";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { parseJson, readObject, readString } from "./support/json.ts";
import { testFolder } from "./support/test-folder.ts";
import { root, wikiFixture } from "./support/wiki.ts";

const hostileTimeoutMilliseconds = 10_000;
const testTimeoutMilliseconds = 15_000;

const linkedWikiMessage =
  "wiki/ is a symbolic link; a wiki root needs a real folder. Repair: Replace wiki/ with a real folder.";
const sharedRepairAction =
  "Read the message, correct the path or file it names, and run the command again.";

const playgroundSourceNote = [
  "---",
  'title: "Robin"',
  "type: person",
  "status: active",
  "updated: 2026-08-06",
  'summary: "Invented friend."',
  "person_id: person_robin",
  "sources:",
  "  - qmd://vault/context/people/robin.md",
  "---",
  "",
  "# Robin",
  "",
].join("\n");

const validPersonNote = [
  "---",
  "family: person",
  'title: "Ada Lovelace"',
  'summary: "Mathematician."',
  'created: "2026-11-01"',
  "tags: [vault-pilot]",
  "status: active",
  'updated: "2026-11-01"',
  'record_id: "person_ada"',
  "aliases: []",
  "contact_sources: []",
  "---",
  "",
  "# Ada Lovelace",
  "",
  "## Context",
  "",
  "Mathematician.",
  "",
  "## Evidence",
  "",
  "- Source.",
  "",
].join("\n");

function makeNamedPipe(path: string): void {
  const ran = Bun.spawnSync(["mkfifo", path], {
    env: process.env,
    stdout: "pipe",
    stderr: "pipe",
    timeout: hostileTimeoutMilliseconds,
    killSignal: "SIGKILL",
  });
  if (ran.exitCode !== 0) {
    throw new Error(
      `mkfifo failed for ${path}: ${ran.stderr.toString().trim()}`,
    );
  }
}

type RefusalEnvelope = {
  readonly exitCode: number;
  readonly message: string;
  readonly causeCode: string;
  readonly repairAction: string;
};

function runCliHostile(args: readonly string[]): RefusalEnvelope {
  const ran = Bun.spawnSync(
    [process.execPath, join(root, "src/cli.ts"), ...args, "--json"],
    {
      cwd: root,
      env: {
        ...process.env,
        XDG_STATE_HOME: testFolder("hostile-state-"),
      },
      stdout: "pipe",
      stderr: "pipe",
      timeout: hostileTimeoutMilliseconds,
      killSignal: "SIGKILL",
    },
  );
  const envelope = readObject(
    parseJson(ran.stdout.toString(), "envelope"),
    "envelope",
    (raw) => ({
      message: readString(raw["message"], "envelope.message"),
      result: readObject(raw["result"], "envelope.result", (result) => ({
        causeCode: readString(result["causeCode"], "envelope.result.causeCode"),
        repairAction: readString(
          result["repairAction"],
          "envelope.result.repairAction",
        ),
      })),
    }),
  );
  return {
    exitCode: ran.exitCode,
    message: envelope.message,
    causeCode: envelope.result.causeCode,
    repairAction: envelope.result.repairAction,
  };
}

function fixtureWithPipe(): string {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": validPersonNote,
    "wiki/inbox/robin.md": playgroundSourceNote,
  });
  mkdirSync(join(folder, "wiki/systems"), { recursive: true });
  makeNamedPipe(join(folder, "wiki/systems/pipe.md"));
  return folder;
}

function fixtureWithLinkedWiki(): string {
  const outside = wikiFixture({
    "real-wiki/people/ada-lovelace.md": validPersonNote,
    "real-wiki/inbox/robin.md": playgroundSourceNote,
  });
  const folder = wikiFixture({});
  symlinkSync(join(outside, "real-wiki"), join(folder, "wiki"));
  return folder;
}

type CommandCase = {
  readonly label: string;
  readonly argsFor: (folder: string) => readonly string[];
};

const pipeAndLinkCases: readonly CommandCase[] = [
  {
    label: "evidence check",
    argsFor: (folder) => ["evidence", "check", "--wiki", folder],
  },
  {
    label: "filing plan",
    argsFor: (folder) => [
      "filing",
      "plan",
      "--wiki",
      folder,
      "--record",
      "wiki/inbox/robin.md",
      "--family",
      "person",
    ],
  },
  {
    label: "note-name plan",
    argsFor: (folder) => ["note-name", "plan", "--wiki", folder],
  },
];

describe("consumer commands refuse hostile entries and linked wiki roots", () => {
  for (const commandCase of pipeAndLinkCases) {
    test(
      `${commandCase.label} refuses a pipe named wiki/systems/pipe.md within 10s with exit 3`,
      () => {
        const folder = fixtureWithPipe();
        const run = runCliHostile(commandCase.argsFor(folder));
        expect(run.exitCode).toBe(3);
        expect(run.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
        expect(run.message).toContain("wiki/systems/pipe.md");
        expect(run.repairAction).toBe(sharedRepairAction);
      },
      testTimeoutMilliseconds,
    );

    test(
      `${commandCase.label} refuses wiki/ as a symbolic link with exit 3 and the core linked-folder message`,
      () => {
        const folder = fixtureWithLinkedWiki();
        const run = runCliHostile(commandCase.argsFor(folder));
        expect(run.exitCode).toBe(3);
        expect(run.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
        expect(run.message).toBe(linkedWikiMessage);
        expect(run.repairAction).toBe(sharedRepairAction);
      },
      testTimeoutMilliseconds,
    );
  }

  test(
    "inbox shortlist refuses a non-wiki file path and a linked wiki/ root with exit 3",
    () => {
      const notRoot = runCliHostile([
        "inbox",
        "shortlist",
        "--wiki",
        join(root, "package.json"),
      ]);
      expect(notRoot.exitCode).toBe(3);
      expect(notRoot.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
      expect(notRoot.message).toContain("it has no wiki/ folder");

      const linked = runCliHostile([
        "inbox",
        "shortlist",
        "--wiki",
        fixtureWithLinkedWiki(),
      ]);
      expect(linked.exitCode).toBe(3);
      expect(linked.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
      expect(linked.message).toBe(linkedWikiMessage);
    },
    testTimeoutMilliseconds,
  );
});
