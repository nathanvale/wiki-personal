import { expect, test } from "bun:test";
import { familyTable } from "../src/families/rules.ts";
import { checkRecord } from "../src/shared/check-record.ts";
import { parseNote } from "../src/shared/markdown-files.ts";
import { readRecordArray, readString } from "./support/json.ts";
import { envelopeData, wiki, wikiFixture } from "./support/wiki.ts";

function filedPerson(options: {
  path?: string;
  title?: string | null;
  summary?: string | null;
  body?: string;
}) {
  const path = options.path ?? "wiki/people/sam-patel.md";
  const titleLine =
    options.title === null
      ? []
      : [`title: ${JSON.stringify(options.title ?? "Sam Patel")}`];
  const summaryLine =
    options.summary === null
      ? []
      : [
          `summary: ${JSON.stringify(options.summary ?? "Invented neighbour who helps water the garden.")}`,
        ];
  const body =
    options.body ??
    [
      "## Context",
      "",
      "Sam Patel is an invented neighbour who shares the garden hose.",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/garden.txt)",
      "",
    ].join("\n");
  return parseNote(
    path,
    [
      "---",
      "type: entity",
      ...titleLine,
      "status: active",
      'created: "2026-11-22"',
      'updated: "2026-11-22"',
      "tags: [vault-pilot]",
      "record_id: person_sam_patel",
      "family: person",
      "aliases: []",
      "contact_sources: []",
      ...summaryLine,
      "---",
      "",
      `# ${options.title ?? "Sam Patel"}`,
      "",
      body,
    ].join("\n"),
  );
}

test("summary rule requires a summary of at most 200 characters on every filed record, exempting wiki/inbox/", () => {
  const missing = filedPerson({ summary: null });
  const blank = filedPerson({ summary: "   " });
  const tooLong = filedPerson({ summary: "a".repeat(201) });
  const exactLimit = filedPerson({ summary: "a".repeat(200) });
  const archivedMissing = parseNote(
    "wiki/archive/old-lamp.md",
    [
      "---",
      'title: "Old Lamp"',
      "family: product",
      "tags: [vault-pilot]",
      "---",
      "",
      "# Old Lamp",
      "",
      "## Item",
      "",
      "A brass desk lamp.",
      "",
      "## Evidence",
      "",
      "- [receipt](../../evidence/lamp.pdf)",
      "",
    ].join("\n"),
  );
  const inboxMissing = parseNote(
    "wiki/inbox/raw-draft.md",
    [
      "---",
      'title: "Raw"',
      `summary: "${"x".repeat(300)}"`,
      "---",
      "",
      "# Raw",
      "",
    ].join("\n"),
  );

  expect(checkRecord(missing, familyTable).map((f) => f.kind)).toEqual([
    "summary-missing",
  ]);
  expect(checkRecord(blank, familyTable).map((f) => f.kind)).toEqual([
    "summary-missing",
  ]);
  expect(checkRecord(tooLong, familyTable).map((f) => f.kind)).toEqual([
    "summary-too-long",
  ]);
  expect(checkRecord(exactLimit, familyTable)).toEqual([]);
  expect(checkRecord(archivedMissing, familyTable).map((f) => f.kind)).toEqual([
    "summary-missing",
  ]);
  expect(checkRecord(inboxMissing, familyTable)).toEqual([]);
});

test("person title rule requires first and last name for person records only", () => {
  const badTitles: readonly [string | null, string][] = [
    [null, "wiki/people/sam-patel.md"],
    ["Sam", "wiki/people/sam.md"],
    ["{{title}}", "wiki/people/title.md"],
    ["123 456", "wiki/people/123-456.md"],
    ["Sam (work)", "wiki/people/sam-work.md"],
  ];
  for (const [title, path] of badTitles) {
    const kinds = checkRecord(filedPerson({ title, path }), familyTable).map(
      (f) => f.kind,
    );
    expect({ title, kinds }).toEqual({
      title,
      kinds: ["person-title-incomplete"],
    });
  }

  const goodTitles: readonly [string, string][] = [
    ["Sam Patel", "wiki/people/sam-patel.md"],
    ["Mary Jane Watson", "wiki/people/mary-jane-watson.md"],
    ["Anne-Marie O'Connor", "wiki/people/anne-marie-o-connor.md"],
    ["Jos\u00e9 Garc\u00eda", "wiki/people/jose-garcia.md"],
    ["Jean-Luc de la Cruz", "wiki/people/jean-luc-de-la-cruz.md"],
  ];
  for (const [title, path] of goodTitles) {
    expect({
      title,
      findings: checkRecord(filedPerson({ title, path }), familyTable),
    }).toEqual({ title, findings: [] });
  }

  const petSingleWord = parseNote(
    "wiki/pets/pip.md",
    [
      "---",
      'title: "Pip"',
      "family: pet",
      "tags: [vault-pilot]",
      'summary: "Invented household terrier."',
      "---",
      "",
      "# Pip",
      "",
      "## Context",
      "",
      "Pip is an invented household dog.",
      "",
      "## Evidence",
      "",
      "- [vet](../../evidence/vet.pdf)",
      "",
    ].join("\n"),
  );
  expect(checkRecord(petSingleWord, familyTable)).toEqual([]);
});

test("required section rule refuses missing, blank or hint-comment-only required sections", () => {
  const hintOnly = filedPerson({
    body: [
      "## Context",
      "",
      "<!-- Say who this person is to Nathan and why the record exists, in one or two sentences. -->",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/garden.txt)",
      "",
    ].join("\n"),
  });
  const missingContext = filedPerson({
    body: ["## Evidence", "", "- [note](../../evidence/garden.txt)", ""].join(
      "\n",
    ),
  });
  const headingInCode = filedPerson({
    body: [
      "```",
      "## Context",
      "",
      "Not a real section.",
      "```",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/garden.txt)",
      "",
    ].join("\n"),
  });
  const hintPlusContent = filedPerson({
    body: [
      "## Context",
      "",
      "<!-- Say who this person is to Nathan and why the record exists, in one or two sentences. -->",
      "",
      "Sam Patel is an invented neighbour.",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/garden.txt)",
      "",
    ].join("\n"),
  });
  const projectBlankPlan = parseNote(
    "wiki/projects/harbour-stop.md",
    [
      "---",
      'title: "Harbour Stop"',
      "family: project",
      "tags: [vault-pilot]",
      'summary: "Invented overnight stop."',
      "---",
      "",
      "# Harbour Stop",
      "",
      "## Purpose",
      "",
      "Break up the long drive.",
      "",
      "## Plan",
      "",
      "<!-- Keep planned and confirmed details clear. -->",
      "",
      "## Evidence",
      "",
      "- [booking](../../evidence/stop.pdf)",
      "",
    ].join("\n"),
  );

  expect(checkRecord(hintOnly, familyTable).map((f) => f.kind)).toEqual([
    "required-section-empty",
  ]);
  expect(checkRecord(missingContext, familyTable).map((f) => f.kind)).toEqual([
    "required-section-empty",
  ]);
  expect(checkRecord(headingInCode, familyTable).map((f) => f.kind)).toEqual([
    "required-section-empty",
  ]);
  expect(checkRecord(hintPlusContent, familyTable)).toEqual([]);
  expect(checkRecord(projectBlankPlan, familyTable).map((f) => f.kind)).toEqual(
    ["required-section-empty"],
  );
});

test("contact body rule catches invented Australian and international phone numbers in person, me and organization bodies", () => {
  const phones = [
    "0491 570 156",
    "0491-570-156",
    "0491.570.156",
    "0491570156",
    "0491 57 01 56",
    "(03) 7010 1234",
    "02 5550 1234",
    "07-5550-1234",
    "0870101234",
    "1300 975 707",
    "1800 160 401",
    "+61 491 570 156",
    "+61491570156",
    "+61 (0) 491 570 156",
    "+61 3 7010 1234",
    "tel:+61491570156",
    "+1 (555) 234-5678",
    "+1-555-234-5678",
    "(555) 234-5678",
    "555-234-5678",
    "555.234.5678",
    "+44 20 7946 0123",
    "+44 7700 900123",
    "07700 900123",
    "+64 21 123 4567",
    "+33 1 42 68 53 00",
    "+49 30 901820",
    "+81 3-1234-5678",
    "+65 6123 4567",
    "0011 44 20 7946 0123",
  ];

  for (const phone of phones) {
    const note = filedPerson({
      body: [
        "## Context",
        "",
        `Call Sam Patel on ${phone} for garden gate access.`,
        "",
        "## Evidence",
        "",
        "- [note](../../evidence/garden.txt)",
        "",
      ].join("\n"),
    });
    const kinds = checkRecord(note, familyTable).map((f) => f.kind);
    expect({ phone, kinds }).toEqual({ phone, kinds: ["phone-in-body"] });
  }

  const meWithPhone = parseNote(
    "wiki/me/nathan-invented.md",
    [
      "---",
      'title: "Nathan Invented"',
      "family: me",
      "tags: [vault-pilot]",
      'summary: "Invented me record."',
      "---",
      "",
      "# Nathan Invented",
      "",
      "## Context",
      "",
      "Reachable on 0491 570 156.",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/me.txt)",
      "",
    ].join("\n"),
  );
  const orgWithEmail = parseNote(
    "wiki/organizations/harbour-bakery.md",
    [
      "---",
      'title: "Harbour Bakery"',
      "family: organization",
      "tags: [vault-pilot]",
      'summary: "Invented local bakery."',
      "---",
      "",
      "# Harbour Bakery",
      "",
      "## Context",
      "",
      "Orders go to orders+bread@harbour-bakery.example.com.au.",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/bakery.txt)",
      "",
    ].join("\n"),
  );

  expect(checkRecord(meWithPhone, familyTable).map((f) => f.kind)).toEqual([
    "phone-in-body",
  ]);
  expect(checkRecord(orgWithEmail, familyTable).map((f) => f.kind)).toEqual([
    "email-in-body",
  ]);
});

test("contact body rule catches emails, avoids common false positives and skips non-contact families", () => {
  const emails = [
    "alex.river@example.com",
    "alex+tag@sub.example.com.au",
    "first_last@company.co.uk",
    "mailto:alex@example.com",
    "ALEX@EXAMPLE.ORG.",
  ];
  for (const email of emails) {
    const note = filedPerson({
      body: [
        "## Context",
        "",
        `Send notes to ${email}`,
        "",
        "## Evidence",
        "",
        "- [note](../../evidence/garden.txt)",
        "",
      ].join("\n"),
    });
    const kinds = checkRecord(note, familyTable).map((f) => f.kind);
    expect({ email, kinds }).toEqual({ email, kinds: ["email-in-body"] });
  }

  const benignText = [
    "Met on 2026-08-06 and 04-08-2026 (also 06/08/2026, 04-08-2026 12).",
    "Historic years 1800-1850 and 2020-2026 in Melbourne VIC 3000 and ZIP 90210.",
    "Budget $1,234,567 across 100,000 items.",
    "ABN 51 824 753 556, ACN 123 456 789, BSB 062-000, ISSN 1234-5678 and ISBN 978-0-14-312774-1.",
    "Time 10:30-11:45 and ref 1234 5678.",
    "Server 192.168.1.100 running bun@1.4.4 with photo@2x.png and @samhandle.",
    "Commit 426e5dbdb09fada8950f3aaea3b5204f1da40907, google:people/c1000000001, google:0412345678 and google:0398765432.",
    "Reference https://example.com/posts/0491570156 for background.",
  ].join("\n");
  const cleanPerson = filedPerson({
    body: [
      "## Context",
      "",
      benignText,
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/garden.txt)",
      "",
    ].join("\n"),
  });
  expect(checkRecord(cleanPerson, familyTable)).toEqual([]);

  const projectWithContact = parseNote(
    "wiki/projects/harbour-stop.md",
    [
      "---",
      'title: "Harbour Stop"',
      "family: project",
      "tags: [vault-pilot]",
      'summary: "Invented stop with support contact."',
      "---",
      "",
      "# Harbour Stop",
      "",
      "## Purpose",
      "",
      "Break up the drive.",
      "",
      "## Plan",
      "",
      "Helpdesk 0491 570 156 or desk@example.com.",
      "",
      "## Evidence",
      "",
      "- [booking](../../evidence/stop.pdf)",
      "",
    ].join("\n"),
  );
  expect(checkRecord(projectWithContact, familyTable)).toEqual([]);
});

test("families check reports all four record rules from the CLI", () => {
  const folder = wikiFixture({
    "wiki/people/sam.md": [
      "---",
      'title: "Sam"',
      "family: person",
      "tags: [vault-pilot]",
      "---",
      "",
      "# Sam",
      "",
      "## Context",
      "",
      "<!-- Say who this person is to Nathan and why the record exists, in one or two sentences. -->",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/sam.txt)",
      "",
    ].join("\n"),
    "wiki/organizations/harbour-bakery.md": [
      "---",
      'title: "Harbour Bakery"',
      "family: organization",
      "tags: [vault-pilot]",
      `summary: "${"b".repeat(201)}"`,
      "---",
      "",
      "# Harbour Bakery",
      "",
      "## Context",
      "",
      "Call 0491 570 156 or write orders@harbour-bakery.example.com.au.",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/bakery.txt)",
      "",
    ].join("\n"),
  });

  const { exitCode, envelope } = wiki("families", "check", "--wiki", folder);
  expect(exitCode).toBe(0);
  const findings = readRecordArray(
    envelopeData(envelope)["findings"],
    "data.findings",
    (finding, path) =>
      `${readString(finding["path"], `${path}.path`)} ${readString(finding["kind"], `${path}.kind`)}`,
  ).sort();
  expect(findings).toEqual([
    "wiki/organizations/harbour-bakery.md email-in-body",
    "wiki/organizations/harbour-bakery.md phone-in-body",
    "wiki/organizations/harbour-bakery.md summary-too-long",
    "wiki/people/sam.md person-title-incomplete",
    "wiki/people/sam.md required-section-empty",
    "wiki/people/sam.md summary-missing",
  ]);
});
