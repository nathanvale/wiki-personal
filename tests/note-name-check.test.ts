import { expect, test } from "bun:test";
import {
  readObjectArray,
  readRecordArray,
  readString,
} from "./support/json.ts";
import {
  envelopeData,
  researchRequiredBody,
  root,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

function findingsOf(folder: string): {
  readonly path: string;
  readonly check: string;
  readonly kind: string;
  readonly detail: string;
}[] {
  const { exitCode, envelope } = wiki("family", "check", "--wiki", folder);
  expect(exitCode).toBe(0);
  return readObjectArray(
    envelopeData(envelope)["findings"],
    "data.findings",
    (item, path) => ({
      path: readString(item["path"], `${path}.path`),
      check: readString(item["check"], `${path}.check`),
      kind: readString(item["kind"], `${path}.kind`),
      detail: readString(item["detail"], `${path}.detail`),
    }),
  );
}

test("AC-01: family check reports name-mismatch and created-missing for a research note", () => {
  const datedFolder = wikiFixture({
    "wiki/research/2026-09-09-herdr-theming.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      "variant: engineering",
      'summary: "Herdr theming findings."',
      "---",
      "",
      "# Herdr theming research",
      "",
      ...researchRequiredBody,
      "",
    ].join("\n"),
  });
  expect(findingsOf(datedFolder)).toEqual([
    {
      path: "wiki/research/2026-09-09-herdr-theming.md",
      check: "note-name",
      kind: "name-mismatch",
      detail:
        'Note file name "2026-09-09-herdr-theming.md" does not match expected "herdr-theming-research.md".',
    },
  ]);

  const undatedFolder = wikiFixture({
    "wiki/research/herdr-theming-research.md": [
      "---",
      "family: research",
      "tags: [vault-pilot]",
      "variant: engineering",
      'summary: "Herdr theming findings."',
      "---",
      "",
      "# Herdr theming research",
      "",
      ...researchRequiredBody,
      "",
    ].join("\n"),
  });
  expect(findingsOf(undatedFolder).map((f) => f.kind)).toEqual([
    "created-missing",
  ]);
});

test("AC-02: family check reports name-mismatch for plain and date-prefixed system notes", () => {
  const folder = wikiFixture({
    "wiki/systems/browser-access.md": [
      "---",
      "family: system",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Browser automation setup."',
      "---",
      "",
      "# Browser Automation",
      "",
      "Details.",
      "",
    ].join("\n"),
    "wiki/systems/2026-09-09-calendar-sync.md": [
      "---",
      "family: system",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Calendar sync setup."',
      "---",
      "",
      "# Calendar Sync",
      "",
      "Details.",
      "",
    ].join("\n"),
  });
  expect(findingsOf(folder)).toEqual([
    {
      path: "wiki/systems/2026-09-09-calendar-sync.md",
      check: "note-name",
      kind: "name-mismatch",
      detail:
        'Note file name "2026-09-09-calendar-sync.md" does not match expected "calendar-sync.md".',
    },
    {
      path: "wiki/systems/browser-access.md",
      check: "note-name",
      kind: "name-mismatch",
      detail:
        'Note file name "browser-access.md" does not match expected "browser-automation.md".',
    },
  ]);
});

test("AC-03: family check reports one shared-note-name naming both paths and ignores inbox notes", () => {
  const folder = wikiFixture({
    "wiki/systems/x.md": [
      "---",
      "family: system",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "System X."',
      "---",
      "",
      "# X",
      "",
      "System note.",
      "",
    ].join("\n"),
    "wiki/archive/x.md": [
      "---",
      "family: system",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Archived X."',
      "---",
      "",
      "# X",
      "",
      "Archived note.",
      "",
    ].join("\n"),
    "wiki/inbox/x.md": [
      "---",
      'title: "Anything At All"',
      "---",
      "",
      "# Anything At All",
      "",
      "Unfiled inbox note.",
      "",
    ].join("\n"),
  });
  const findings = findingsOf(folder);
  expect(findings).toHaveLength(1);
  expect(findings[0]?.kind).toBe("shared-note-name");
  expect(findings[0]?.detail).toContain("wiki/archive/x.md");
  expect(findings[0]?.detail).toContain("wiki/systems/x.md");
});

test("AC-04: family check validates replaced_by against existing research notes and created dates", () => {
  const missingTarget = wikiFixture({
    "wiki/research/old-finding.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      'replaced_by: "does-not-exist.md"',
      "tags: [vault-pilot]",
      "variant: engineering",
      'summary: "Old finding."',
      "---",
      "",
      "# Old finding",
      "",
      ...researchRequiredBody,
      "",
    ].join("\n"),
  });
  expect(findingsOf(missingTarget).map((f) => f.kind)).toEqual([
    "replaced-by-unresolved",
  ]);

  const olderTarget = wikiFixture({
    "wiki/research/old-finding.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      'replaced_by: "earlier-finding.md"',
      "tags: [vault-pilot]",
      "variant: engineering",
      'summary: "Old finding."',
      "---",
      "",
      "# Old finding",
      "",
      ...researchRequiredBody,
      "",
    ].join("\n"),
    "wiki/research/earlier-finding.md": [
      "---",
      "family: research",
      'created: "2026-09-01"',
      "tags: [vault-pilot]",
      "variant: engineering",
      'summary: "Earlier finding."',
      "---",
      "",
      "# Earlier finding",
      "",
      ...researchRequiredBody,
      "",
    ].join("\n"),
  });
  expect(findingsOf(olderTarget).map((f) => f.kind)).toEqual([
    "replaced-by-unresolved",
  ]);

  const newerTarget = wikiFixture({
    "wiki/research/old-finding.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      'replaced_by: "newer-finding.md"',
      "tags: [vault-pilot]",
      "variant: engineering",
      'summary: "Old finding."',
      "---",
      "",
      "# Old finding",
      "",
      ...researchRequiredBody,
      "",
    ].join("\n"),
    "wiki/research/newer-finding.md": [
      "---",
      "family: research",
      'created: "2026-09-12"',
      "tags: [vault-pilot]",
      "variant: engineering",
      'summary: "Newer finding."',
      "---",
      "",
      "# Newer finding",
      "",
      ...researchRequiredBody,
      "",
    ].join("\n"),
  });
  expect(findingsOf(newerTarget)).toEqual([]);
});

test("AC-07: filing plan files a research note with target path and created date, and reports created-missing when absent", () => {
  const withCreated = wikiFixture({
    "wiki/inbox/herdr-theming.md": [
      "---",
      'created: "2026-09-09"',
      'summary: "Herdr theming research summary."',
      "sources:",
      "  - qmd://vault/context/research/herdr-theming.md",
      "---",
      "",
      "# Herdr theming research",
      "",
      "Notes.",
      "",
    ].join("\n"),
  });
  const planCreated = wiki(
    "filing",
    "plan",
    "--wiki",
    withCreated,
    "--record",
    "wiki/inbox/herdr-theming.md",
    "--family",
    "research",
  );
  expect(planCreated.exitCode).toBe(0);
  const createdData = envelopeData(planCreated.envelope);
  expect(createdData["targetPath"]).toBe(
    "wiki/research/herdr-theming-research.md",
  );
  expect(readString(createdData["record"], "data.record")).toContain(
    'created: "2026-09-09"',
  );
  const createdFindings = readRecordArray(
    createdData["findings"],
    "data.findings",
    (item, path) => readString(item["kind"], `${path}.kind`),
  );
  expect(createdFindings).not.toContain("name-mismatch");
  expect(createdFindings).not.toContain("created-missing");

  const withDate = wikiFixture({
    "wiki/inbox/herdr-theming.md": [
      "---",
      'date: "2026-09-09"',
      'summary: "Herdr theming research summary."',
      "sources:",
      "  - qmd://vault/context/research/herdr-theming.md",
      "---",
      "",
      "# Herdr theming research",
      "",
      "Notes.",
      "",
    ].join("\n"),
  });
  const planDate = wiki(
    "filing",
    "plan",
    "--wiki",
    withDate,
    "--record",
    "wiki/inbox/herdr-theming.md",
    "--family",
    "research",
  );
  expect(planDate.exitCode).toBe(0);
  const dateData = envelopeData(planDate.envelope);
  expect(dateData["targetPath"]).toBe(
    "wiki/research/herdr-theming-research.md",
  );
  expect(readString(dateData["record"], "data.record")).toContain(
    'created: "2026-09-09"',
  );
  const dateFindings = readRecordArray(
    dateData["findings"],
    "data.findings",
    (item, path) => readString(item["kind"], `${path}.kind`),
  );
  expect(dateFindings).not.toContain("name-mismatch");
  expect(dateFindings).not.toContain("created-missing");

  const undated = wikiFixture({
    "wiki/inbox/herdr-theming.md": [
      "---",
      'summary: "Herdr theming research summary."',
      "sources:",
      "  - qmd://vault/context/research/herdr-theming.md",
      "---",
      "",
      "# Herdr theming research",
      "",
      "Notes.",
      "",
    ].join("\n"),
  });
  const planUndated = wiki(
    "filing",
    "plan",
    "--wiki",
    undated,
    "--record",
    "wiki/inbox/herdr-theming.md",
    "--family",
    "research",
  );
  expect(planUndated.exitCode).toBe(0);
  const undatedFindings = readRecordArray(
    envelopeData(planUndated.envelope)["findings"],
    "data.findings",
    (item, path) => readString(item["kind"], `${path}.kind`),
  );
  expect(undatedFindings).toContain("created-missing");
});

test("AC-08: real repository passes family check with 0 findings and flags unconformed note names", () => {
  expect(findingsOf(root)).toEqual([]);

  const unconformed = wikiFixture({
    "wiki/systems/old-name.md": [
      "---",
      "family: system",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Unconformed note."',
      "---",
      "",
      "# New Name",
      "",
    ].join("\n"),
  });
  expect(findingsOf(unconformed).map((f) => f.kind)).toEqual(["name-mismatch"]);
});

test("P1: family check ignores H1 headings inside HTML comments and uses the first rendered H1", () => {
  const folder = wikiFixture({
    "wiki/systems/real-title.md": [
      "---",
      "family: system",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Note with a commented H1 before the real H1."',
      "---",
      "",
      "<!--",
      "# Not Title",
      "-->",
      "",
      "# Real Title",
      "",
      "Body.",
      "",
    ].join("\n"),
  });
  expect(findingsOf(folder)).toEqual([]);
});

test("MAG-260: family check requires an ISO created date on every filed note and exempts inbox notes", () => {
  const missingSystem = wikiFixture({
    "wiki/systems/backup-routine.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "Nightly backup routine."',
      "---",
      "",
      "# Backup Routine",
      "",
      "Runs at 02:00.",
      "",
    ].join("\n"),
  });
  expect(findingsOf(missingSystem)).toEqual([
    {
      path: "wiki/systems/backup-routine.md",
      check: "base-fields",
      kind: "created-missing",
      detail: "Missing or invalid ISO created date (YYYY-MM-DD).",
    },
  ]);

  const missingPerson = wikiFixture({
    "wiki/people/sam-patel.md": [
      "---",
      'title: "Sam Patel"',
      "family: person",
      "tags: [vault-pilot]",
      'summary: "Invented neighbour who helps water the garden."',
      "---",
      "",
      "# Sam Patel",
      "",
      "## Context",
      "",
      "Sam Patel is an invented neighbour.",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/garden.txt)",
      "",
    ].join("\n"),
  });
  expect(findingsOf(missingPerson)).toEqual([
    {
      path: "wiki/people/sam-patel.md",
      check: "base-fields",
      kind: "created-missing",
      detail: "Missing or invalid ISO created date (YYYY-MM-DD).",
    },
  ]);

  const undatedInbox = wikiFixture({
    "wiki/inbox/raw-thought.md": [
      "---",
      'title: "Raw Thought"',
      "---",
      "",
      "# Raw Thought",
      "",
      "Unfiled note with no created date.",
      "",
    ].join("\n"),
  });
  expect(findingsOf(undatedInbox)).toEqual([]);

  const datedSystem = wikiFixture({
    "wiki/systems/backup-routine.md": [
      "---",
      "family: system",
      'created: "2026-09-02"',
      "tags: [vault-pilot]",
      'summary: "Nightly backup routine."',
      "---",
      "",
      "# Backup Routine",
      "",
      "Runs at 02:00.",
      "",
    ].join("\n"),
  });
  expect(findingsOf(datedSystem)).toEqual([]);
});
