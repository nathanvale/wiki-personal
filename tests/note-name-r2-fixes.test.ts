import { expect, test } from "bun:test";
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
  return {
    exitCode: run.exitCode,
    message: readString(parsed["message"], "envelope.message"),
    ...fields,
  };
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

test("R2 P1: fresh identical-bytes collision refuses with DOMAIN_NOTE_NAME_COLLISION and changes nothing", () => {
  const identicalNote = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "Duplicate note with identical bytes."',
    "---",
    "",
    "# Moved note",
    "",
    "Exact same body bytes.",
    "",
  ].join("\n");
  const fixture = wikiFixture({
    "wiki/reference/old.md": identicalNote,
    "wiki/research/moved-note.md": identicalNote,
  });
  const before = fingerprint(fixture);

  const res = runNoteName("note-name", "plan", "--wiki", fixture);
  expect(res.exitCode).toBe(3);
  expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
  expect(fingerprint(fixture)).toBe(before);
});

test("R2 P1: note-name plan leaves non-link Markdown syntax untouched across blockquoted code, reference continuation titles, escaped links, and HTML attributes", () => {
  const fixture = wikiFixture({
    "wiki/reference/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Note with non-link Markdown constructs."',
      "---",
      "",
      "# Moved note",
      "",
      "Real link: [real](./peer-note.md) and [used][ref-link].",
      "",
      ">     [bq-indented](./peer-note.md)",
      "",
      "> ````markdown",
      "> ```",
      "> [bq-fence-inner](./peer-note.md)",
      "> ````",
      "",
      "Escaped non-link: \\[escaped](./peer-note.md).",
      "",
      '<div title="[html-attr](./peer-note.md)">text</div>',
      "",
      "[ref-link]: ./peer-note.md",
      '  "title [ref-title](./peer-note.md)"',
      "",
    ].join("\n"),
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
      from: "./peer-note.md",
      to: "../reference/peer-note.md",
    },
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./peer-note.md",
      to: "../reference/peer-note.md",
    },
  ]);
});

test("R2 P1: link identity uses resolved percent-decoded paths for .%2F, %23, and %3F destinations", () => {
  const encodedSlash = wikiFixture({
    "wiki/reference/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Note with percent-encoded slash in link."',
      "---",
      "",
      "# Moved note",
      "",
      "See [peer](.%2Fpeer-note.md).",
      "",
    ].join("\n"),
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
  });
  const beforeEncoded = fingerprint(encodedSlash);
  const planned = runNoteName("note-name", "plan", "--wiki", encodedSlash);
  expect(planned.exitCode).toBe(0);
  expect(planned.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(fingerprint(encodedSlash)).toBe(beforeEncoded);
  const encodedDetails = readPlanDetails(planned.data);
  expect(encodedDetails.moves).toEqual([
    { from: "wiki/reference/old.md", to: "wiki/research/moved-note.md" },
  ]);
  expect(encodedDetails.unrewritable).toEqual([]);
  expect(encodedDetails.rewrites).toEqual([
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: ".%2Fpeer-note.md",
      to: "../reference/peer-note.md",
    },
  ]);

  const hashAndQueryHtml = wikiFixture({
    "wiki/reference/a#b.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Note with hash in filename."',
      "---",
      "",
      "# Hash Note",
      "",
    ].join("\n"),
    "wiki/reference/a?b.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Note with query mark in filename."',
      "---",
      "",
      "# Query Note",
      "",
    ].join("\n"),
    "wiki/systems/linker.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "Raw HTML links to percent-encoded hash and query filenames."',
      "---",
      "",
      "# Linker",
      "",
      '<a href="../reference/a%23b.md">Hash</a>',
      '<a href="../reference/a%3Fb.md">Query</a>',
      "",
    ].join("\n"),
  });
  const beforeHtml = fingerprint(hashAndQueryHtml);
  const htmlRes = runNoteName("note-name", "plan", "--wiki", hashAndQueryHtml);
  expect(htmlRes.exitCode).toBe(3);
  expect(htmlRes.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
  expect(fingerprint(hashAndQueryHtml)).toBe(beforeHtml);
});

test("R2 P1: replaced_by handles valid YAML forms or refuses unrewritable block scalars and quoted keys with a one-line repair", () => {
  const movedTarget = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "Moved research note."',
    "---",
    "",
    "# Moved note",
    "",
  ].join("\n");

  const spaceBeforeColon = wikiFixture({
    "wiki/reference/old.md": movedTarget,
    "wiki/research/earlier-note.md": [
      "---",
      "family: research",
      'created: "2026-09-01"',
      'replaced_by : "old.md"',
      "tags: [vault-pilot]",
      'summary: "Whitespace before colon."',
      "---",
      "",
      "# Earlier note",
      "",
    ].join("\n"),
  });
  const beforeSpace = fingerprint(spaceBeforeColon);
  const spacePlanned = runNoteName(
    "note-name",
    "plan",
    "--wiki",
    spaceBeforeColon,
  );
  expect(spacePlanned.exitCode).toBe(0);
  expect(spacePlanned.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(fingerprint(spaceBeforeColon)).toBe(beforeSpace);
  const spaceDetails = readPlanDetails(spacePlanned.data);
  expect(spaceDetails.moves).toEqual([
    { from: "wiki/reference/old.md", to: "wiki/research/moved-note.md" },
  ]);
  expect(spaceDetails.unrewritable).toEqual([]);
  expect(spaceDetails.rewrites).toEqual([
    {
      path: "wiki/research/earlier-note.md",
      kind: "replaced-by",
      from: "old.md",
      to: "moved-note.md",
    },
  ]);

  const unrewritableHeaders = [
    ["replaced_by: >-", "  old.md"].join("\n"),
    ["replaced_by: >- # successor", "  old.md"].join("\n"),
    ["replaced_by: |-", "  old.md"].join("\n"),
    '"replaced_by": "old.md"',
  ] as const;

  for (const replacedByBlock of unrewritableHeaders) {
    const fixture = wikiFixture({
      "wiki/reference/old.md": movedTarget,
      "wiki/research/earlier-note.md": [
        "---",
        "family: research",
        'created: "2026-09-01"',
        replacedByBlock,
        "tags: [vault-pilot]",
        'summary: "Unrewritable replaced_by YAML form."',
        "---",
        "",
        "# Earlier note",
        "",
      ].join("\n"),
    });
    const before = fingerprint(fixture);
    const res = runNoteName("note-name", "plan", "--wiki", fixture);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
    expect(res.message).toContain('replaced_by: "moved-note.md"');
    expect(fingerprint(fixture)).toBe(before);
  }
});
