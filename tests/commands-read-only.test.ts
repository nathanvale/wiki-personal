import { beforeAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { commands } from "../src/commands.ts";
import { cleanTargetNote } from "./support/notes-check.ts";
import { applicationTree } from "./support/application-tree.ts";
import {
  addedFamilyRules,
  approved,
  fingerprint,
  root,
  wikiFixture,
  wikiIn,
  writeFiles,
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

function madeUpWiki(tree: string): string {
  const folder = join(tree, "made-up-wiki");
  writeFiles(folder, madeUpFiles);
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

type RouteArguments = (folder: string, tree: string) => string[];

const argumentsByRoute: Record<string, RouteArguments> = {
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
  "freshness report": (folder, tree) => [
    "--wiki",
    folder,
    "--engine",
    join(tree, "tests/fixtures/fake-engine.py"),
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

test.each(["empty", "people/empty"])(
  "the fingerprint sees a new folder %s that holds nothing",
  (path) => {
    const folder = wikiFixture({ "people/ada.md": "# Ada\n" });
    const before = fingerprint(folder);
    mkdirSync(join(folder, path), { recursive: true });
    expect(fingerprint(folder)).not.toBe(before);
  },
);

test("the fingerprint sees a new symlink and a retargeted symlink", () => {
  const folder = wikiFixture({ "people/ada.md": "# Ada\n" });
  const before = fingerprint(folder);
  symlinkSync("missing-a.md", join(folder, "link.md"));
  const withLink = fingerprint(folder);
  expect(withLink).not.toBe(before);
  expect(withLink).toContain("link.md -> missing-a.md");
});

const routes = commands.map((command) => command.route.join(" "));

test("the read-only table names every routed command, so a new route cannot skip the read-only check", () => {
  expect(Object.keys(argumentsByRoute).sort()).toEqual([...routes].sort());
});

let tree = "";
let folder = "";
beforeAll(() => {
  tree = applicationTree();
  folder = madeUpWiki(tree);
});

test("the disposable copy of the application sits outside the repository, holds its routed source and leaves out its wiki notes", () => {
  expect(tree).not.toBe(root);
  expect(existsSync(join(tree, "src/cli.ts"))).toBe(true);
  expect(existsSync(join(tree, "wiki"))).toBe(false);
});

test.each(routes)(
  "%s runs through the CLI from a disposable copy of the application, against a made-up wiki inside it, and leaves every folder and file in that copy unchanged",
  (route) => {
    const before = fingerprint(tree);
    const argumentsFor = argumentsByRoute[route] ?? (() => []);
    const { envelope } = wikiIn(
      tree,
      ...route.split(" "),
      ...argumentsFor(folder, tree),
    );
    expect(envelope.result.outcome).toBe("success");
    expect(fingerprint(tree)).toBe(before);
  },
);
