import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  applyMovesOnDisk,
  verifyMovesOnDisk,
} from "../src/shared/markdown-files.ts";
import { parseJson, readRecord } from "./support/json.ts";
import { runNotesCheck } from "./support/notes-check.ts";
import {
  envelopeData,
  fingerprint,
  readResultFields,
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
  return { exitCode: run.exitCode, ...fields };
}

test("P0: note-name plan refuses a blocking non-folder parent and applyMovesOnDisk preserves sources on destination failure", () => {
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

  const applied = runNoteName("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(3);
  expect(applied.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
  expect(existsSync(join(fixture, "wiki/reference/old.md"))).toBe(true);
  expect(readFileSync(join(fixture, "wiki/reference/old.md"), "utf8")).toBe(
    originalContent,
  );

  expect(() =>
    applyMovesOnDisk(fixture, [
      { from: "wiki/reference/old.md", to: "wiki/research/moved-note.md" },
    ]),
  ).toThrow(/EEXIST|ENOTDIR/);
  expect(existsSync(join(fixture, "wiki/reference/old.md"))).toBe(true);
  expect(readFileSync(join(fixture, "wiki/reference/old.md"), "utf8")).toBe(
    originalContent,
  );
});

test("P1: move confirmation compares destination bytes against source snapshots", () => {
  const fixture = wikiFixture({
    "wiki/research/moved-note.md": "corrupted destination bytes\n",
  });
  const mismatched = [
    {
      from: "wiki/reference/old.md",
      to: "wiki/research/moved-note.md",
      bytes: Buffer.from("original source bytes\n"),
    },
  ];
  expect(verifyMovesOnDisk(fixture, mismatched)).toBe(false);

  const matching = [
    {
      from: "wiki/reference/old.md",
      to: "wiki/research/moved-note.md",
      bytes: Buffer.from("corrupted destination bytes\n"),
    },
  ];
  expect(verifyMovesOnDisk(fixture, matching)).toBe(true);
});

test("P1: note-name apply preserves percent-encoding, indented code blocks, CRLF line endings, and rewrites multiline and blockquoted reference definitions", () => {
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

  const applied = runNoteName("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(0);
  expect(applied.causeCode).toBe("SUCCESS_COMPLETED");

  const movedAfter = readFileSync(
    join(fixture, "wiki/research/moved-note.md"),
    "utf8",
  );
  expect(movedAfter).toContain("[Asset](../reference/my%20image.png)");
  expect(movedAfter).toContain("    [literal](./peer-note.md)");
  expect(movedAfter).toContain("> [bq-ref]: ../reference/peer-note.md");
  expect(movedAfter).toContain(
    '[multi-ref]:\r\n  ../reference/peer-note.md\r\n  "Multi title"',
  );
  expect(movedAfter.replaceAll("\r\n", "")).not.toContain("\n");

  const runbookAfter = readFileSync(
    join(fixture, "wiki/systems/runbook.md"),
    "utf8",
  );
  expect(runbookAfter).toContain("    [example](../reference/old.md)");
  expect(runbookAfter).toContain("> [old-bq]: ../research/moved-note.md");
  expect(runbookAfter).toContain("[old-multi]:\n  ../research/moved-note.md");

  expect(Bun.markdown.html(movedAfter)).toContain(
    '<a href="../reference/my%20image.png">Asset</a>',
  );
  const notesAfter = runNotesCheck(["--wiki", fixture]);
  expect(notesAfter.envelope.result.causeCode).not.toBe(
    "DOMAIN_NOTES_BROKEN_LINKS",
  );
});

test("P1: note-name plan and apply refuse an untouched raw HTML link even when another Markdown rewrite produces the same destination text", () => {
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
  for (const verb of ["plan", "apply"] as const) {
    const res = runNoteName("note-name", verb, "--wiki", nested);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
    expect(fingerprint(nested)).toBe(nestedBefore);
  }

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
  for (const verb of ["plan", "apply"] as const) {
    const res = runNoteName("note-name", verb, "--wiki", chain);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
    expect(fingerprint(chain)).toBe(chainBefore);
  }
});

test("P1: note-name apply rewrites replaced_by with an inline YAML comment", () => {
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

  const applied = runNoteName("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(0);
  const earlierAfter = readFileSync(
    join(fixture, "wiki/research/earlier-note.md"),
    "utf8",
  );
  expect(earlierAfter).toContain('replaced_by: "moved-note.md" # successor');
  expect(
    envelopeData(wiki("families", "check", "--wiki", fixture).envelope)[
      "findings"
    ],
  ).toEqual([]);
});

test("P1: note-name apply rewrites links in wiki/meta and templates so notes check passes", () => {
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

  const applied = runNoteName("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(0);
  const metaAfter = readFileSync(join(fixture, "wiki/meta/routes.md"), "utf8");
  expect(metaAfter).toContain("[moved](../research/moved-note.md)");
  const notesAfter = runNotesCheck(["--wiki", fixture]);
  expect(notesAfter.exitCode).toBe(0);
});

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
  expect(runNotesCheck(["--wiki", encodedSlash]).exitCode).toBe(0);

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
  const spaceApplied = runNoteName(
    "note-name",
    "apply",
    "--wiki",
    spaceBeforeColon,
  );
  expect(spaceApplied.exitCode).toBe(0);
  expect(
    envelopeData(
      wiki("families", "check", "--wiki", spaceBeforeColon).envelope,
    )["findings"],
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
