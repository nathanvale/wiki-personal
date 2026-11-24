import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { testFolder } from "./support/test-folder.ts";
import { envelopeData, fingerprint, wiki } from "./support/wiki.ts";

const record = "wiki/me/robin.md";

function page(sections: Record<string, string>): string {
  const body = Object.entries(sections)
    .map(([name, text]) => `## ${name}\n\n${text}\n`)
    .join("\n");
  return `---\ntitle: "Robin Invented"\nfamily: me\n---\n\n# Robin Invented\n\n${body}`;
}

function repository(
  versions: [date: string, sections: Record<string, string>][],
): string {
  const folder = testFolder("wiki-history-");
  const git = (...args: string[]) =>
    Bun.spawnSync(["git", ...args], {
      cwd: folder,
      env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" },
    });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "invented@example.test");
  git("config", "user.name", "Invented");
  git("config", "maintenance.auto", "false");
  git("config", "gc.auto", "0");
  mkdirSync(join(folder, "wiki/me"), { recursive: true });
  for (const [date, sections] of versions) {
    writeFileSync(join(folder, record), page(sections));
    git("add", "--", record);
    Bun.spawnSync(["git", "commit", "-q", "-m", date], {
      cwd: folder,
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_AUTHOR_DATE: `${date}T10:00:00+11:00`,
        GIT_COMMITTER_DATE: `${date}T10:00:00+11:00`,
      },
    });
  }
  return folder;
}

const history = (folder: string) =>
  wiki("sections", "history", "--wiki", folder, "--record", record);

test("sections history dates each section's edits and carries a renamed section's history", () => {
  const folder = repository([
    [
      "2026-01-05",
      { Identity: "A.", Signals: "S1.", Values: "V.", Evidence: "E." },
    ],
    [
      "2026-02-10",
      { Identity: "A.", Signals: "S1.\nS2.", Values: "V.", Evidence: "E." },
    ],
    [
      "2026-03-15",
      {
        Identity: "A.",
        Signals: "S1.\nS2.\nS3.",
        Values: "V.",
        Evidence: "E.",
      },
    ],
    [
      "2026-04-01",
      {
        Identity: "A.",
        Signals: "S1.\nS2.\nS3.",
        "What lights me up": "V.",
        Evidence: "E.",
      },
    ],
    [
      "2026-05-01",
      {
        Identity: "A2.",
        Signals: "S1.\nS2.\nS3.",
        "What lights me up": "V.",
        Evidence: "E.",
      },
    ],
  ]);
  const before = fingerprint(folder);
  const { exitCode, envelope } = history(folder);
  expect(exitCode).toBe(0);
  const data = envelopeData(envelope);
  expect(data["enoughHistory"]).toBe(true);
  expect(data["sections"]).toEqual([
    {
      name: "Identity",
      added: "2026-01-05",
      lastChanged: "2026-05-01",
      edits: 1,
      renamedFrom: [],
    },
    {
      name: "Signals",
      added: "2026-01-05",
      lastChanged: "2026-03-15",
      edits: 2,
      renamedFrom: [],
    },
    {
      name: "What lights me up",
      added: "2026-01-05",
      lastChanged: "2026-04-01",
      edits: 1,
      renamedFrom: ["Values"],
    },
    {
      name: "Evidence",
      added: "2026-01-05",
      lastChanged: "2026-01-05",
      edits: 0,
      renamedFrom: [],
    },
  ]);
  expect(data["untouched"]).toEqual(["Evidence"]);
  expect(fingerprint(folder)).toBe(before);
});

test("sections history reports a removed section with the day it went", () => {
  const folder = repository([
    ["2026-01-05", { Identity: "A.", Routines: "R." }],
    ["2026-02-20", { Identity: "A2.", Routines: "R." }],
    ["2026-03-25", { Identity: "A2." }],
  ]);
  expect(envelopeData(history(folder).envelope)["removed"]).toEqual([
    { name: "Routines", lastChanged: "2026-01-05", removedOn: "2026-03-25" },
  ]);
});

test("sections history says plainly when a record has too little history to judge", () => {
  const folder = repository([
    ["2026-11-22", { Identity: "A.", Signals: "S." }],
  ]);
  const { exitCode, envelope } = history(folder);
  expect(exitCode).toBe(0);
  const data = envelopeData(envelope);
  expect(data["enoughHistory"]).toBe(false);
  expect(data["untouched"]).toEqual([]);
  expect(envelope.message).toContain("Too little history to judge");
});

test("sections history refuses a wiki that is not in a git repository", () => {
  const folder = testFolder("wiki-history-plain-");
  mkdirSync(join(folder, "wiki/me"), { recursive: true });
  writeFileSync(join(folder, record), page({ Identity: "A." }));
  const { exitCode, envelope } = history(folder);
  expect(exitCode).toBe(3);
  expect(envelope.result.outcome).toBe("refused");
});
