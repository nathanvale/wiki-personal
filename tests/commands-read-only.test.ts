import { beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { commands } from "../src/commands.ts";
import { cleanTargetNote } from "./support/notes-check.ts";
import {
  addedFamilyRules,
  approved,
  fingerprint,
  root,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

const madeUpFiles: Record<string, string> = {
  "wiki/index.md": "# Index\n",
  "wiki/people/ada-lovelace.md": cleanTargetNote,
  "wiki/inbox/robin.md": [
    "---",
    'title: "Robin"',
    "type: person",
    "updated: 2026-08-06",
    "sources:",
    "  - qmd://vault/context/people/robin.md",
    "---",
    "",
    "# Robin",
    "",
    "## Nathan told us",
    "",
    "- Robin met Ada Lovelace at the rowing club.",
    "",
  ].join("\n"),
  "wiki/meta/ledgers/source-ledger.json": JSON.stringify({
    sources: {
      a: {
        origin: { kind: "file", locator: "evidence/x.txt" },
        title: "t",
        ingested_at: "2026-11-19",
        retrieved_at: "2026-11-19",
        refresh_due: "2026-12-03",
        pages: ["wiki/people/ada-lovelace.md"],
      },
    },
  }),
  "wiki/meta/ledgers/claim-ledger.json": JSON.stringify({
    claims: {
      c1: {
        location: { path: "wiki/people/ada-lovelace.md", anchor: "Context" },
        assessment: "accepted",
        reviewed_at: "2026-11-19",
      },
    },
  }),
  "fake-engine.json": JSON.stringify({ fails_from: { c1: "2026-12-01" } }),
  "templates/product.md": approved("product.md"),
  "gate-policy.json": JSON.stringify({
    pilots: { personal: { heading_templates: addedFamilyRules() } },
  }),
};

function madeUpWiki(): string {
  const folder = wikiFixture(madeUpFiles);
  const git = (...args: string[]) =>
    Bun.spawnSync(["git", ...args], {
      cwd: folder,
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_AUTHOR_NAME: "Invented",
        GIT_AUTHOR_EMAIL: "invented@example.test",
        GIT_COMMITTER_NAME: "Invented",
        GIT_COMMITTER_EMAIL: "invented@example.test",
      },
    });
  git("init", "-q", "-b", "main");
  git("config", "maintenance.auto", "false");
  git("config", "gc.auto", "0");
  git("add", "--", ...Object.keys(madeUpFiles));
  git("commit", "-q", "-m", "Made-up wiki");
  return folder;
}

const argumentsByRoute: Record<string, (folder: string) => string[]> = {
  status: () => [],
  "families list": () => [],
  "families render": () => [],
  "families check": (folder) => ["--wiki", folder],
  "families drift": (folder) => [
    "--wiki",
    folder,
    "--gate-policy",
    join(folder, "gate-policy.json"),
  ],
  "renames plan": (folder) => ["--wiki", folder],
  "filing plan": (folder) => [
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/robin.md",
    "--family",
    "person",
  ],
  "evidence check": (folder) => ["--wiki", folder],
  "freshness report": (folder) => [
    "--wiki",
    folder,
    "--engine",
    join(root, "tests/fixtures/fake-engine.py"),
    "--as-of",
    "2026-11-24",
  ],
  "duplicates check": (folder) => ["--wiki", folder],
  "find record": (folder) => ["--wiki", folder, "--query", "Ada Lovelace"],
  "sections history": (folder) => [
    "--wiki",
    folder,
    "--record",
    "wiki/people/ada-lovelace.md",
  ],
  "inbox shortlist": (folder) => ["--wiki", folder],
  "notes check": (folder) => ["--wiki", folder],
};

const routes = commands.map((command) => command.route.join(" "));

test("the read-only table names every routed command, so a new route cannot skip the read-only check", () => {
  expect(Object.keys(argumentsByRoute).sort()).toEqual([...routes].sort());
});

let folder = "";
beforeAll(() => {
  folder = madeUpWiki();
});

test.each(routes)(
  "%s runs through the CLI against a made-up wiki and leaves every file in it unchanged",
  (route) => {
    const before = fingerprint(folder);
    const argumentsFor = argumentsByRoute[route] ?? (() => []);
    const { envelope } = wiki(...route.split(" "), ...argumentsFor(folder));
    expect(envelope.result.outcome).toBe("success");
    expect(fingerprint(folder)).toBe(before);
  },
);
