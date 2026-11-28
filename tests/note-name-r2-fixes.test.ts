import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseJson, readRecord, readString } from "./support/json.ts";
import { runNoteCheck } from "./support/note-check.ts";
import {
  envelopeData,
  fingerprint,
  readResultFields,
  researchRequiredBody,
  root,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

function runNoteName(...args: string[]) {
  const stateHome = wikiFixture({});
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: root,
    env: { ...process.env, XDG_STATE_HOME: stateHome },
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

  for (const verb of ["plan", "apply"] as const) {
    const res = runNoteName("note-name", verb, "--wiki", fixture);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
    expect(fingerprint(fixture)).toBe(before);
  }
});

test("R2 P1: note-name apply leaves non-link Markdown syntax untouched across blockquoted code, reference continuation titles, escaped links, and HTML attributes", () => {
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

  const applied = runNoteName("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(0);
  expect(applied.causeCode).toBe("SUCCESS_COMPLETED");

  const movedAfter = readFileSync(
    join(fixture, "wiki/research/moved-note.md"),
    "utf8",
  );
  expect(movedAfter).toContain("[real](../reference/peer-note.md)");
  expect(movedAfter).toContain("[ref-link]: ../reference/peer-note.md");
  expect(movedAfter).toContain(">     [bq-indented](./peer-note.md)");
  expect(movedAfter).toContain("> [bq-fence-inner](./peer-note.md)");
  expect(movedAfter).toContain("\\[escaped](./peer-note.md)");
  expect(movedAfter).toContain(
    '<div title="[html-attr](./peer-note.md)">text</div>',
  );
  expect(movedAfter).toContain('  "title [ref-title](./peer-note.md)"');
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
  const planned = runNoteName("note-name", "plan", "--wiki", encodedSlash);
  expect(planned.exitCode).toBe(0);
  const applied = runNoteName("note-name", "apply", "--wiki", encodedSlash);
  expect(applied.exitCode).toBe(0);
  expect(applied.causeCode).toBe("SUCCESS_COMPLETED");
  const movedAfter = readFileSync(
    join(encodedSlash, "wiki/research/moved-note.md"),
    "utf8",
  );
  expect(movedAfter).toContain("[peer](../reference/peer-note.md)");
  expect(runNoteCheck(["--wiki", encodedSlash]).exitCode).toBe(0);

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
  for (const verb of ["plan", "apply"] as const) {
    const res = runNoteName("note-name", verb, "--wiki", hashAndQueryHtml);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
    expect(fingerprint(hashAndQueryHtml)).toBe(beforeHtml);
  }
});

test("R2 P1: replaced_by handles valid YAML forms or refuses unrewritable block scalars and quoted keys with a one-line repair", () => {
  const movedTarget = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    "variant: engineering",
    'summary: "Moved research note."',
    "---",
    "",
    "# Moved note",
    "",
    ...researchRequiredBody,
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
      "variant: engineering",
      'summary: "Whitespace before colon."',
      "---",
      "",
      "# Earlier note",
      "",
      ...researchRequiredBody,
      "",
    ].join("\n"),
  });
  const spaceApplied = runNoteName(
    "note-name",
    "apply",
    "--wiki",
    spaceBeforeColon,
  );
  expect(spaceApplied.exitCode).toBe(0);
  expect(
    envelopeData(wiki("family", "check", "--wiki", spaceBeforeColon).envelope)[
      "findings"
    ],
  ).toEqual([]);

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
    for (const verb of ["plan", "apply"] as const) {
      const res = runNoteName("note-name", verb, "--wiki", fixture);
      expect(res.exitCode).toBe(3);
      expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
      expect(res.message).toContain('replaced_by: "moved-note.md"');
      expect(fingerprint(fixture)).toBe(before);
    }
  }
});
