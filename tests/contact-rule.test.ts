import { expect, test } from "bun:test";
import { readObjectArray, readString } from "./support/json.ts";
import { envelopeData, wiki, wikiFixture } from "./support/wiki.ts";

const phone = ["phone-in-body"];
const email = ["email-in-body"];
const phoneAndEmail = ["phone-in-body", "email-in-body"];
const none: readonly string[] = [];

const contactRuleRows: readonly {
  readonly written: string;
  readonly kinds: readonly string[];
}[] = [
  { written: "0412 345678", kinds: phone },
  { written: "04 1234 5678", kinds: phone },
  { written: "0412345678", kinds: phone },
  { written: "0412-345-678", kinds: phone },
  { written: "+61 412 345 678", kinds: phone },
  { written: "0412 345 678", kinds: phone },
  { written: "0412 345 678", kinds: phone },
  { written: "0412 345 678", kinds: phone },
  { written: "0412  345  678", kinds: phone },
  { written: "0412\t345\t678", kinds: phone },
  { written: "04 12-34 56.78", kinds: phone },
  { written: "(04) 1234 5678", kinds: phone },
  { written: "(04) 12 345 678", kinds: phone },
  { written: "04 12 345-678", kinds: phone },
  { written: "0412\n345 678", kinds: phone },
  { written: "0061 412 345 678", kinds: phone },
  { written: "0011 61 412 345 678", kinds: phone },
  { written: "(03) 9876 5432", kinds: phone },
  { written: "1300 123 456", kinds: phone },
  { written: "1800 123 456", kinds: phone },
  { written: "07700 900123", kinds: phone },
  { written: "(212) 555-1234", kinds: phone },
  { written: "212-555-1234", kinds: phone },
  { written: "apple:+61412345678", kinds: phone },
  { written: "[call](tel:0412345678)", kinds: phone },
  { written: "my-google:0412345678", kinds: phone },
  { written: "google:0412-345-678", kinds: phone },
  { written: "google:0412 345 678", kinds: phone },
  { written: "google:0412345678@example.com", kinds: phoneAndEmail },
  { written: "google:0412345678.smith@example.com", kinds: phoneAndEmail },
  { written: "outlook:jane@example.com", kinds: email },
  { written: "jane@example.com", kinds: email },
  { written: "2026-11-23", kinds: none },
  { written: "23/11/2026", kinds: none },
  { written: "23-11-2026", kinds: none },
  { written: "23.11.2026", kinds: none },
  { written: "2026/11/23", kinds: none },
  { written: "04-08-2026 12", kinds: none },
  { written: "04 08 2026 10:30", kinds: none },
  { written: "10:30", kinds: none },
  { written: "ABN 51 824 753 556", kinds: none },
  { written: "ACN 123 456 789", kinds: none },
  { written: "426e5dbdb09fada8950f3aaea3b5204f1da40907", kinds: none },
  { written: "57414e5", kinds: none },
  { written: "9877816", kinds: none },
  { written: "google:people/c123456789", kinds: none },
  { written: "google:0412345678", kinds: none },
  { written: "google:0412345678.", kinds: none },
  { written: "[link](google:0412345678)", kinds: none },
  { written: "[notes](notes.md)", kinds: none },
  { written: "[receipt](../../evidence/2026-11-23-receipt.pdf)", kinds: none },
  { written: "https://example.com/orders/0412345678", kinds: none },
];

const contactFamilies: readonly {
  readonly family: string;
  readonly folder: string;
  readonly title: string;
}[] = [
  { family: "person", folder: "wiki/people", title: "Sam Patel" },
  { family: "me", folder: "wiki/me", title: "Alex Invented" },
  {
    family: "organization",
    folder: "wiki/organizations",
    title: "Garden Club",
  },
];

function recordWith(family: string, title: string, written: string): string {
  const recordId = `${family}_${title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
  return [
    "---",
    `family: ${family}`,
    `title: "${title}"`,
    'summary: "Invented record that helps water the garden."',
    'created: "2026-11-22"',
    "tags: [vault-pilot]",
    "status: active",
    'updated: "2026-11-22"',
    `record_id: ${recordId}`,
    "aliases: []",
    "contact_sources: []",
    "---",
    "",
    `# ${title}`,
    "",
    "## Context",
    "",
    `${title} left this in the garden shed: ${written} for later.`,
    "",
    "## Evidence",
    "",
    "- [note](../../evidence/garden.txt)",
    "",
  ].join("\n");
}

function rowLabel(index: number): string {
  const first = String.fromCharCode(97 + Math.floor(index / 26));
  const second = String.fromCharCode(97 + (index % 26));
  return `${first}${second}`;
}

test("family check flags a phone number or email in a person, me or organization body however its digits are separated, and leaves dates, times, business numbers, commit IDs, file links, plain URLs and whole Google contact IDs alone", () => {
  expect(contactRuleRows).toHaveLength(52);
  const paths = contactFamilies.flatMap(({ family, folder, title }) =>
    contactRuleRows.map((row, index) => {
      const label = rowLabel(index);
      const rowTitle = `${title} ${label}`;
      const slug = rowTitle.toLowerCase().replace(/\s+/g, "-");
      return {
        path: `${folder}/${slug}.md`,
        family,
        text: recordWith(family, rowTitle, row.written),
        row,
      };
    }),
  );
  const folder = wikiFixture(
    Object.fromEntries(paths.map(({ path, text }) => [path, text])),
  );
  const { exitCode, envelope } = wiki("family", "check", "--wiki", folder);
  const findings = readObjectArray(
    envelopeData(envelope)["findings"],
    "data.findings",
    (finding, path) => ({
      path: readString(finding["path"], `${path}.path`),
      kind: readString(finding["kind"], `${path}.kind`),
    }),
  );
  const outcomes = paths.map(({ path, family, row }) => ({
    family,
    written: row.written,
    kinds: findings
      .filter((finding) => finding.path === path)
      .map((finding) => finding.kind),
  }));
  expect({ exitCode, outcomes }).toEqual({
    exitCode: 0,
    outcomes: paths.map(({ family, row }) => ({
      family,
      written: row.written,
      kinds: [...row.kinds],
    })),
  });
});
