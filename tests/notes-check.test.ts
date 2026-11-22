import { expect, test } from "bun:test";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  fingerprint,
  personTemplate,
  root,
  wikiFixture,
} from "./support/wiki.ts";

type Envelope = {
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

function runNotesCheck(
  args: readonly string[],
  extraEnv: Readonly<Record<string, string>> = {},
): { readonly exitCode: number; readonly envelope: Envelope } {
  const stateHome = wikiFixture({});
  const run = Bun.spawnSync(
    ["bun", "src/cli.ts", "notes", "check", ...args, "--json"],
    {
      cwd: root,
      env: {
        ...process.env,
        XDG_STATE_HOME: stateHome,
        ...extraEnv,
      },
      stdout: "pipe",
      stderr: "pipe",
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
    envelope: JSON.parse(stdout) as Envelope,
  };
}

function makeFakeRumdl(scriptBody: string): string {
  const dir = wikiFixture({});
  const scriptPath = join(dir, "fake-rumdl.sh");
  writeFileSync(scriptPath, `#!/bin/sh\n${scriptBody}\n`);
  chmodSync(scriptPath, 0o755);
  return scriptPath;
}

function readDiagnosticsEvents(envelope: Envelope): Record<string, unknown>[] {
  const file = envelope.diagnostics?.file;
  if (typeof file !== "string") return [];
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

const cleanTargetNote = `---
type: entity
title: "Ada Lovelace"
status: active
created: "2026-11-23"
updated: "2026-11-23"
tags: [vault-pilot]
record_id: person_ada
family: person
aliases: []
contact_sources: []
---

# Ada Lovelace

## Context

Ada Lovelace is a clean fixture note with prose intentionally longer than eighty characters so MD013 stays disabled on real wiki prose.
`;

const cleanSourceNote = `---
type: entity
title: "Charles Babbage"
status: active
created: "2026-11-23"
updated: "2026-11-23"
tags: [vault-pilot]
record_id: person_charles
family: person
aliases: []
contact_sources: []
---

# Charles Babbage

## Context

Collaborated with [Ada Lovelace](./ada-lovelace.md).
`;

test("passes on clean notes with long prose, valid relative links, and records diagnostics", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
    "wiki/people/charles-babbage.md": cleanSourceNote,
  });
  const before = fingerprint(folder);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(0);
  expect(envelope.result.commandIdentity).toBe("wiki-personal.notes.check");
  expect(envelope.result.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(envelope.result.data).toMatchObject({
    rumdlVersion: "0.3.5",
    filesChecked: 2,
    findingCount: 0,
    findings: [],
  });
  expect(typeof envelope.result.data?.["durationMilliseconds"]).toBe("number");
  expect(fingerprint(folder)).toBe(before);

  const events = readDiagnosticsEvents(envelope);
  const completed = events.find(
    (entry) => entry["event"] === "notes.check.completed",
  );
  expect(completed).toBeDefined();
  expect(completed?.["facts"]).toMatchObject({
    rumdlVersion: "0.3.5",
    filesChecked: 2,
    findingCount: 0,
  });
  expect(
    typeof (completed?.["facts"] as Record<string, unknown> | undefined)?.[
      "durationMilliseconds"
    ],
  ).toBe("number");
});

test("passes on a properties-block title paired with a # {{title}} heading and family templates with {{title}} values", () => {
  const folder = wikiFixture({
    "wiki/people/placeholder.md": `---
title: "{{title}}"
---

# {{title}}

## Context

Notes with a properties-block title and a top-level heading must pass.
`,
    "templates/person.md": personTemplate,
  });
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(0);
  expect(envelope.result.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(envelope.result.data).toMatchObject({
    rumdlVersion: "0.3.5",
    filesChecked: 2,
    findingCount: 0,
  });
});

test("refuses a broken relative link with DOMAIN_NOTES_BROKEN_LINKS, note and line, and wiki repair guidance without modifying the note", () => {
  const folder = wikiFixture({
    "wiki/people/broken-link.md": `---
title: "Broken Link"
---

# Broken Link

See [missing](./does-not-exist.md).
`,
  });
  const before = fingerprint(folder);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(3);
  expect(envelope.result.outcome).toBe("refused");
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_BROKEN_LINKS");
  expect(envelope.result.data).toBeNull();
  expect(envelope.message).toContain("wiki/people/broken-link.md:7");
  expect(envelope.message).toContain("MD057");
  expect(envelope.message).toContain("find record");
  expect(envelope.message).toContain("Repair:");
  expect(fingerprint(folder)).toBe(before);

  const events = readDiagnosticsEvents(envelope);
  const completed = events.find(
    (entry) => entry["event"] === "notes.check.completed",
  );
  expect(completed?.["facts"]).toMatchObject({
    rumdlVersion: "0.3.5",
    filesChecked: 1,
    findingCount: 1,
  });
});

test("refuses mixed list markers with DOMAIN_NOTES_LIST_AND_TABLE_FORMAT and never auto-fixes", () => {
  const folder = wikiFixture({
    "wiki/people/mixed-list.md": `---
title: "Mixed List"
---

# Mixed List

- first item
* second item
`,
  });
  const before = fingerprint(folder);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_LIST_AND_TABLE_FORMAT");
  expect(envelope.message).toContain("wiki/people/mixed-list.md:8");
  expect(envelope.message).toContain("MD004");
  expect(envelope.message).toContain("Repair:");
  expect(fingerprint(folder)).toBe(before);
});

test("refuses skipped heading levels with DOMAIN_NOTES_HEADING_STRUCTURE", () => {
  const folder = wikiFixture({
    "wiki/people/skipped-heading.md": `---
title: "Skipped Heading"
---

# Skipped Heading

### Too Deep
`,
  });
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_HEADING_STRUCTURE");
  expect(envelope.message).toContain("wiki/people/skipped-heading.md:7");
  expect(envelope.message).toContain("MD001");
  expect(envelope.message).toContain("Repair:");
});

test("refuses fenced code blocks without a language with DOMAIN_NOTES_CODE_AND_INLINE_SYNTAX", () => {
  const folder = wikiFixture({
    "wiki/people/plain-fence.md": `---
title: "Plain Fence"
---

# Plain Fence

\`\`\`
plain code
\`\`\`
`,
  });
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_CODE_AND_INLINE_SYNTAX");
  expect(envelope.message).toContain("wiki/people/plain-fence.md:7");
  expect(envelope.message).toContain("MD040");
  expect(envelope.message).toContain("Repair:");
});

test("refuses trailing whitespace with DOMAIN_NOTES_WHITESPACE_AND_ENCODING", () => {
  const folder = wikiFixture({
    "wiki/people/trailing-space.md": `---
title: "Trailing Space"
---

# Trailing Space

Line with trailing space.   
`,
  });
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe(
    "DOMAIN_NOTES_WHITESPACE_AND_ENCODING",
  );
  expect(envelope.message).toContain("wiki/people/trailing-space.md:7");
  expect(envelope.message).toContain("MD009");
  expect(envelope.message).toContain("Repair:");
});

test("reports every finding group with its cause code and repair when a note breaks multiple groups", () => {
  const folder = wikiFixture({
    "wiki/people/multi.md": `---
title: "Multi"
---

# Multi

### Skipped

- dash
* star

See [broken](./missing.md).
`,
  });
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_BROKEN_LINKS");
  expect(envelope.message).toContain("DOMAIN_NOTES_BROKEN_LINKS");
  expect(envelope.message).toContain("DOMAIN_NOTES_HEADING_STRUCTURE");
  expect(envelope.message).toContain("DOMAIN_NOTES_LIST_AND_TABLE_FORMAT");
  expect(envelope.message).toContain("MD057");
  expect(envelope.message).toContain("MD001");
  expect(envelope.message).toContain("MD004");
});

test("refuses an unmapped rumdl rule with DOMAIN_NOTES_UNMAPPED_RULE, rumdl's own message, and a repair to add a mapping", () => {
  const folder = wikiFixture({
    "wiki/people/unmapped.md": cleanTargetNote,
  });
  const notePath = join(folder, "wiki/people/unmapped.md");
  const fakeRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.3.5"
  exit 0
fi
printf '[{"file":%s,"line":12,"column":1,"rule":"MD999","message":"Future rule triggered","severity":"warning","fixable":false}]\\n' '${JSON.stringify(notePath)}'
exit 1
`);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: fakeRumdl,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_UNMAPPED_RULE");
  expect(envelope.message).toContain("wiki/people/unmapped.md:12");
  expect(envelope.message).toContain("MD999");
  expect(envelope.message).toContain("Future rule triggered");
  expect(envelope.message).toContain("mapping");
});

test("refuses when rumdl is missing with DOMAIN_NOTES_LINTER_MISSING and a repair", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const missingPath = join(folder, "no-such-rumdl");
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: missingPath,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_LINTER_MISSING");
  expect(envelope.message).toContain("0.3.5");
  expect(envelope.result.repairAction).toContain("bun install");
});

test("refuses when rumdl is at the wrong version with DOMAIN_NOTES_LINTER_VERSION_MISMATCH and a repair", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const wrongRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.4.0"
  exit 0
fi
exit 0
`);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: wrongRumdl,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe(
    "DOMAIN_NOTES_LINTER_VERSION_MISMATCH",
  );
  expect(envelope.message).toContain("0.4.0");
  expect(envelope.message).toContain("0.3.5");
  expect(envelope.result.repairAction).toContain("0.3.5");
});

test("refuses when rumdl fails unexpectedly with DOMAIN_NOTES_LINTER_FAILED", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const failingRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.3.5"
  exit 0
fi
echo "config parse error" >&2
exit 2
`);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: failingRumdl,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_LINTER_FAILED");
  expect(envelope.message).toContain("config parse error");
});

test("refuses a path that is not a wiki root with DOMAIN_PRECONDITION_UNMET", () => {
  const notAWiki = wikiFixture({ "notes/readme.md": "# Not a wiki\n" });
  const { exitCode, envelope } = runNotesCheck(["--wiki", notAWiki]);
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
  expect(envelope.message).toBe(
    "That path is not a wiki root: it has no wiki/ folder inside it.",
  );
});

test("skips relative links escaping outside the wiki root (sibling source vaults) while reporting them in data and diagnostics", () => {
  const folder = wikiFixture({
    "wiki/people/filed.md": `---
title: "Filed Person"
---

# Filed Person

Filed from [old note](../../../old-vault/people/filed.md).
`,
  });
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(0);
  expect(envelope.result.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(envelope.result.data).toMatchObject({
    findingCount: 0,
    externalLinksSkipped: [
      {
        path: "wiki/people/filed.md",
        line: 7,
        target: "../../../old-vault/people/filed.md",
      },
    ],
  });
});

test("the real wiki-personal repository passes notes check with zero findings", () => {
  const { exitCode, envelope } = runNotesCheck(["--wiki", root]);
  expect(exitCode).toBe(0);
  expect(envelope.result.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(envelope.result.data).toMatchObject({
    rumdlVersion: "0.3.5",
    findingCount: 0,
    findings: [],
  });
});
