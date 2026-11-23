import { expect, test } from "bun:test";
import { wiki, wikiFixture } from "./support/wiki.ts";

const contactRuleRows: readonly {
  readonly written: string;
  readonly kinds: readonly string[];
}[] = [
  { written: "0412 345678", kinds: ["phone-in-body"] },
  { written: "04 1234 5678", kinds: ["phone-in-body"] },
  { written: "0412345678", kinds: ["phone-in-body"] },
  { written: "0412-345-678", kinds: ["phone-in-body"] },
  { written: "+61 412 345 678", kinds: ["phone-in-body"] },
  { written: "apple:+61412345678", kinds: ["phone-in-body"] },
  { written: "0412\u00a0345\u00a0678", kinds: ["phone-in-body"] },
  { written: "0412  345  678", kinds: ["phone-in-body"] },
  { written: "0412\t345\t678", kinds: ["phone-in-body"] },
  { written: "04 12-34 56.78", kinds: ["phone-in-body"] },
  { written: "(04) 1234 5678", kinds: ["phone-in-body"] },
  {
    written: "google:0412345678@example.com",
    kinds: ["phone-in-body", "email-in-body"],
  },
  { written: "my-google:0412345678", kinds: ["phone-in-body"] },
  { written: "outlook:jane@example.com", kinds: ["email-in-body"] },
  { written: "jane@example.com", kinds: ["email-in-body"] },
  { written: "2026-11-23", kinds: [] },
  { written: "23/11/2026", kinds: [] },
  { written: "23-11-2026", kinds: [] },
  { written: "23.11.2026", kinds: [] },
  { written: "2026/11/23", kinds: [] },
  { written: "04-08-2026 12", kinds: [] },
  { written: "ABN 51 824 753 556", kinds: [] },
  { written: "ACN 123 456 789", kinds: [] },
  { written: "426e5dbdb09fada8950f3aaea3b5204f1da40907", kinds: [] },
  { written: "57414e5", kinds: [] },
  { written: "9877816", kinds: [] },
  { written: "google:people/c123456789", kinds: [] },
  { written: "google:0412345678", kinds: [] },
  { written: "[notes](notes.md)", kinds: [] },
];

function personWith(written: string): string {
  return [
    "---",
    "type: entity",
    'title: "Sam Patel"',
    "status: active",
    'created: "2026-11-22"',
    'updated: "2026-11-22"',
    "tags: [vault-pilot]",
    "record_id: person_sam_patel",
    "family: person",
    "aliases: []",
    "contact_sources: []",
    'summary: "Invented neighbour who helps water the garden."',
    "---",
    "",
    "# Sam Patel",
    "",
    "## Context",
    "",
    `Sam Patel left this in the garden shed: ${written} for later.`,
    "",
    "## Evidence",
    "",
    "- [note](../../evidence/garden.txt)",
    "",
  ].join("\n");
}

test("families check flags common ways of writing a phone number or email in a person body, however it is spaced, and leaves dates, business numbers, commit IDs and whole contact IDs alone", () => {
  expect(contactRuleRows).toHaveLength(29);
  const folder = wikiFixture(
    Object.fromEntries(
      contactRuleRows.map((row, index) => [
        `wiki/people/row-${index}.md`,
        personWith(row.written),
      ]),
    ),
  );
  const { exitCode, envelope } = wiki("families", "check", "--wiki", folder);
  const findings = envelope.result.data["findings"] as {
    path: string;
    kind: string;
  }[];
  const outcomes = contactRuleRows.map((row, index) => ({
    written: row.written,
    kinds: findings
      .filter((finding) => finding.path === `wiki/people/row-${index}.md`)
      .map((finding) => finding.kind),
  }));
  expect({ exitCode, outcomes }).toEqual({
    exitCode: 0,
    outcomes: contactRuleRows.map((row) => ({
      written: row.written,
      kinds: [...row.kinds],
    })),
  });
});
