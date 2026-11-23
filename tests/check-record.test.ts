import { expect, test } from "bun:test";
import { familyTable } from "../src/families/family-table.ts";
import { checkRecord } from "../src/records/check-record.ts";
import { parseNote } from "../src/wiki/markdown-files.ts";

test("checkRecord reports family, tag and evidence findings together for one record", () => {
  const note = parseNote(
    "wiki/people/alex-river.md",
    [
      "---",
      'title: "Alex River"',
      "family: project",
      "tags: [home, rogue]",
      'summary: "Invented neighbour for combined check."',
      "---",
      "",
      "# Alex River",
      "",
      "## Context",
      "",
      "High score on Openness in the Big Five.",
      "",
      "## Facts",
      "",
      "- Lives near the harbour.",
      "",
      "## Current relationship context",
      "",
      "- Prefers morning calls.",
      "",
      "## Evidence",
      "",
      "See the old notebook.",
      "",
    ].join("\n"),
  );

  const kinds = checkRecord(note, familyTable)
    .map((finding) => finding.kind)
    .sort();

  expect(kinds).toEqual([
    "assessment-wording",
    "base-tag-missing",
    "evidence-without-link",
    "fact-without-link",
    "family-mismatch",
    "relationship-claim-without-date",
    "relationship-claim-without-link",
    "relationship-claim-without-provenance-label",
    "required-section-empty",
    "required-section-empty",
    "unapproved-tag",
  ]);
});

test("checkRecord gives unfiled inbox notes only the evidence checks and passes a valid filed record", () => {
  const unfiled = parseNote(
    "wiki/inbox/draft-alex.md",
    [
      "---",
      'title: "Alex"',
      "family: person",
      "tags: []",
      "---",
      "",
      "# Alex",
      "",
      "## Facts",
      "",
      "- Unlinked note in inbox.",
      "",
    ].join("\n"),
  );
  const filed = parseNote(
    "wiki/people/alex-river.md",
    [
      "---",
      'title: "Alex River"',
      "family: person",
      "tags: [vault-pilot]",
      'summary: "Invented neighbour who shares the garden shed."',
      "---",
      "",
      "# Alex River",
      "",
      "## Context",
      "",
      "A neighbour who shares the garden shed.",
      "",
      "## Facts",
      "",
      "- Shares the shed key. [note](../../evidence/shed.txt)",
      "",
      "## Current relationship context",
      "",
      "- As of 2026-10-01, Nathan's report: helpful with deliveries. [note](../../evidence/shed.txt)",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/shed.txt)",
      "",
    ].join("\n"),
  );

  expect(
    checkRecord(unfiled, familyTable).map((finding) => finding.kind),
  ).toEqual(["fact-without-link", "evidence-without-link"]);
  expect(checkRecord(filed, familyTable)).toEqual([]);
});

test("checkRecord judges a record against the family table it receives", () => {
  const note = parseNote(
    "wiki/people/alex-river.md",
    [
      "---",
      'title: "Alex River"',
      "family: person",
      "tags: [custom-base, garden]",
      'summary: "Invented neighbour for table check."',
      "---",
      "",
      "# Alex River",
      "",
      "## Context",
      "",
      "A neighbour.",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/a.txt)",
      "",
    ].join("\n"),
  );

  expect(
    checkRecord(note, familyTable)
      .map((finding) => finding.kind)
      .sort(),
  ).toEqual(["base-tag-missing", "unapproved-tag", "unapproved-tag"]);

  const customTable = {
    ...familyTable,
    baseTag: "custom-base",
    discoveryTags: ["garden"],
  };
  expect(checkRecord(note, customTable)).toEqual([]);
});
