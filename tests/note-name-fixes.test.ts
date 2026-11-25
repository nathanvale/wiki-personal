import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseJson,
  readObjectArray,
  readRecord,
  readString,
} from "./support/json.ts";
import {
  fingerprint,
  readResultFields,
  root,
  wikiFixture,
} from "./support/wiki.ts";

function runNoteName(...args: string[]) {
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: root,
    env: process.env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const parsed = readRecord(
    parseJson(run.stdout.toString(), "envelope"),
    "envelope",
  );
  const fields = readResultFields(
    readRecord(parsed["result"], "envelope.result"),
    "envelope.result",
  );
  return { exitCode: run.exitCode, ...fields };
}

function readPlanDetails(data: Record<string, unknown> | null) {
  expect(data).not.toBeNull();
  return {
    moves: readObjectArray(data?.["moves"], "data.moves", (item, path) => ({
      from: readString(item["from"], `${path}.from`),
      to: readString(item["to"], `${path}.to`),
    })),
    rewrites: readObjectArray(
      data?.["rewrites"],
      "data.rewrites",
      (item, path) => ({
        path: readString(item["path"], `${path}.path`),
        kind: readString(item["kind"], `${path}.kind`),
        from: readString(item["from"], `${path}.from`),
        to: readString(item["to"], `${path}.to`),
      }),
    ),
    unrewritable: readObjectArray(
      data?.["unrewritable"],
      "data.unrewritable",
      (item, path) => ({
        path: readString(item["path"], `${path}.path`),
        target: readString(item["target"], `${path}.target`),
      }),
    ),
  };
}

test("P0: note-name plan refuses a blocking non-folder parent without changing files", () => {
  const originalContent = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "A note whose destination parent is blocked by a regular file."',
    "---",
    "",
    "# Moved note",
    "",
    "Original bytes.",
    "",
  ].join("\n");
  const fixture = wikiFixture({
    "wiki/reference/old.md": originalContent,
    "wiki/research": "blocking-file",
  });
  const before = fingerprint(fixture);

  const planned = runNoteName("note-name", "plan", "--wiki", fixture);
  expect(planned.exitCode).toBe(3);
  expect(planned.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
  expect(fingerprint(fixture)).toBe(before);
  expect(existsSync(join(fixture, "wiki/reference/old.md"))).toBe(true);
  expect(readFileSync(join(fixture, "wiki/reference/old.md"), "utf8")).toBe(
    originalContent,
  );
});

test("P1: note-name plan preserves percent-encoding, indented code blocks, CRLF line endings, and plans multiline and blockquoted reference definitions", () => {
  const crlfNote = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "CRLF note with encoded asset, indented code, and reference definitions."',
    "---",
    "",
    "# Moved note",
    "",
    "Asset link: [Asset](./my%20image.png)",
    "",
    "    [literal](./peer-note.md)",
    "",
    "```markdown",
    "[fenced](./peer-note.md)",
    "```",
    "",
    "<!--",
    "[commented](./peer-note.md)",
    "-->",
    "",
    "Multiline ref: [multi][multi-ref]",
    "",
    "> Quoted ref: [quoted][bq-ref]",
    ">",
    "> [bq-ref]: ./peer-note.md",
    "",
    "[multi-ref]:",
    "  ./peer-note.md",
    '  "Multi title"',
    "",
  ].join("\r\n");

  const fixture = wikiFixture({
    "wiki/reference/old.md": crlfNote,
    "wiki/reference/peer-note.md": [
      "---",
      "family: reference",
      "tags: [vault-pilot]",
      'summary: "Peer note."',
      "---",
      "",
      "# Peer note",
      "",
      "Fact.",
      "",
    ].join("\n"),
    "wiki/reference/my image.png": "png-bytes",
    "wiki/systems/runbook.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "Runbook with indented code and multiline/blockquoted refs."',
      "---",
      "",
      "# Runbook",
      "",
      "    [example](../reference/old.md)",
      "",
      "Use [multi][old-multi].",
      "",
      "> Use [quoted][old-bq].",
      ">",
      "> [old-bq]: ../reference/old.md",
      "",
      "[old-multi]:",
      "  ../reference/old.md",
      "",
    ].join("\n"),
  });
  const before = fingerprint(fixture);

  const planned = runNoteName("note-name", "plan", "--wiki", fixture);
  expect(planned.exitCode).toBe(0);
  expect(planned.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(fingerprint(fixture)).toBe(before);

  const { moves, rewrites, unrewritable } = readPlanDetails(planned.data);
  expect(moves).toEqual([
    { from: "wiki/reference/old.md", to: "wiki/research/moved-note.md" },
  ]);
  expect(unrewritable).toEqual([]);
  expect(rewrites).toEqual([
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./my%20image.png",
      to: "../reference/my%20image.png",
    },
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./peer-note.md",
      to: "../reference/peer-note.md",
    },
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./peer-note.md",
      to: "../reference/peer-note.md",
    },
    {
      path: "wiki/systems/runbook.md",
      kind: "link",
      from: "../reference/old.md",
      to: "../research/moved-note.md",
    },
    {
      path: "wiki/systems/runbook.md",
      kind: "link",
      from: "../reference/old.md",
      to: "../research/moved-note.md",
    },
  ]);
});

test("P1: note-name plan refuses an untouched raw HTML link even when another Markdown rewrite produces the same destination text", () => {
  const nested = wikiFixture({
    "wiki/asset.png": "root-asset",
    "wiki/reference/asset.png": "ref-asset",
    "wiki/reference/nested/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Nested note with Markdown rewrite matching untouched HTML destination."',
      "---",
      "",
      "# Moved note",
      "",
      'Markdown [root](../../asset.png) and HTML <a href="../asset.png">ref</a>.',
      "",
    ].join("\n"),
  });
  const nestedBefore = fingerprint(nested);
  const nestedRes = runNoteName("note-name", "plan", "--wiki", nested);
  expect(nestedRes.exitCode).toBe(3);
  expect(nestedRes.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
  expect(fingerprint(nested)).toBe(nestedBefore);

  const chain = wikiFixture({
    "wiki/research/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Renames to new.md."',
      "---",
      "",
      "# New",
      "",
    ].join("\n"),
    "wiki/research/previous.md": [
      "---",
      "family: research",
      'created: "2026-09-08"',
      "tags: [vault-pilot]",
      'summary: "Renames to old.md."',
      "---",
      "",
      "# Old",
      "",
    ].join("\n"),
    "wiki/systems/chain.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "Rename chain with HTML link masked by Markdown rewrite."',
      "---",
      "",
      "# Chain",
      "",
      'Markdown [prev](../research/previous.md) and HTML <a href="../research/old.md">old</a>.',
      "",
    ].join("\n"),
  });
  const chainBefore = fingerprint(chain);
  const chainRes = runNoteName("note-name", "plan", "--wiki", chain);
  expect(chainRes.exitCode).toBe(3);
  expect(chainRes.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
  expect(fingerprint(chain)).toBe(chainBefore);
});

test("P1: note-name plan rewrites replaced_by with an inline YAML comment", () => {
  const fixture = wikiFixture({
    "wiki/reference/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Moved research note."',
      "---",
      "",
      "# Moved note",
      "",
    ].join("\n"),
    "wiki/research/earlier-note.md": [
      "---",
      "family: research",
      'created: "2026-09-01"',
      'replaced_by: "old.md" # successor',
      "tags: [vault-pilot]",
      'summary: "Earlier note with inline YAML comment on replaced_by."',
      "---",
      "",
      "# Earlier note",
      "",
      "Superseded.",
      "",
    ].join("\n"),
  });
  const before = fingerprint(fixture);

  const planned = runNoteName("note-name", "plan", "--wiki", fixture);
  expect(planned.exitCode).toBe(0);
  expect(planned.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(fingerprint(fixture)).toBe(before);

  const { moves, rewrites, unrewritable } = readPlanDetails(planned.data);
  expect(moves).toEqual([
    { from: "wiki/reference/old.md", to: "wiki/research/moved-note.md" },
  ]);
  expect(unrewritable).toEqual([]);
  expect(rewrites).toEqual([
    {
      path: "wiki/research/earlier-note.md",
      kind: "replaced-by",
      from: "old.md",
      to: "moved-note.md",
    },
  ]);
});

test("P1: note-name plan rewrites links in wiki/meta and templates", () => {
  const fixture = wikiFixture({
    "wiki/reference/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Moved research note."',
      "---",
      "",
      "# Moved note",
      "",
      "Body.",
      "",
    ].join("\n"),
    "wiki/meta/routes.md": [
      "# Routes",
      "",
      "See [moved](../reference/old.md).",
      "",
    ].join("\n"),
  });
  const before = fingerprint(fixture);

  const planned = runNoteName("note-name", "plan", "--wiki", fixture);
  expect(planned.exitCode).toBe(0);
  expect(planned.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(fingerprint(fixture)).toBe(before);

  const { moves, rewrites, unrewritable } = readPlanDetails(planned.data);
  expect(moves).toEqual([
    { from: "wiki/reference/old.md", to: "wiki/research/moved-note.md" },
  ]);
  expect(unrewritable).toEqual([]);
  expect(rewrites).toEqual([
    {
      path: "wiki/meta/routes.md",
      kind: "link",
      from: "../reference/old.md",
      to: "../research/moved-note.md",
    },
  ]);
});
