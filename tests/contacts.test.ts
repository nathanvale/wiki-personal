import { expect, test } from "bun:test";
import {
  readObjectArray,
  readString,
  readStringRecord,
} from "./support/json.ts";
import { envelopeData, root, wiki, wikiFixture } from "./support/wiki.ts";

const contactBaseLines = ["aliases: []", "contact_sources: []"];

const personHeadings = [
  "Context",
  "Facts",
  "Current relationship context",
  "Open questions",
];

const meSections = [
  "Identity and roles",
  "Personality and humour",
  "Family and relationships",
  "Inner life",
  "Work and creative life",
  "What lights me up",
  "How I show up for others",
  "Health",
  "Working preferences",
  "Signals",
];

function templates(): Record<string, string> {
  return readStringRecord(
    envelopeData(wiki("family", "render", "--wiki", root).envelope)[
      "familyTemplates"
    ],
    "data.familyTemplates",
  );
}

const headingsOf = (template: string) =>
  [...template.matchAll(/^## (.+)$/gm)].map((match) => match[1]);

function record(
  family: string | null,
  title: string,
  extra: string[],
  tags = "[vault-pilot]",
  body = "",
): string {
  const familyLine = family === null ? [] : [`family: ${family}`];
  return [
    "---",
    `title: "${title}"`,
    ...familyLine,
    `tags: ${tags}`,
    ...extra,
    "---",
    "",
    `# ${title}`,
    "",
    body,
  ].join("\n");
}

test("person, me and organization templates omit reserved optional base fields while carrying family fields", () => {
  const rendered = templates();
  for (const family of ["person", "me", "organization"]) {
    const lines = (rendered[`templates/${family}.md`] ?? "").split("\n");
    for (const field of contactBaseLines)
      expect({ family, field, present: lines.includes(field) }).toEqual({
        family,
        field,
        present: false,
      });
    expect(lines).toContain("status: active");
    expect(lines).toContain('updated: "{{date}}"');
  }
});

test("the me template has every person heading, then the me sections, then Evidence", () => {
  expect(headingsOf(templates()["templates/me.md"] ?? "")).toEqual([
    ...personHeadings,
    ...meSections,
    "Evidence",
  ]);
});

test("record find finds a note by its contact source ID", () => {
  const folder = wikiFixture({
    "wiki/people/robin.md": record("person", "Robin Invented", [
      'contact_sources: ["google:people/c1000000001"]',
    ]),
    "wiki/organizations/lamp-co.md": record("organization", "Lamp Co", [
      'contact_sources: ["google:people/c1000000002"]',
    ]),
  });
  const data = envelopeData(
    wiki(
      "record",
      "find",
      "--wiki",
      folder,
      "--query",
      "google:people/c1000000001",
    ).envelope,
  );
  expect(data["answer"]).toBe("one");
  expect(data["matches"]).toEqual([
    { path: "wiki/people/robin.md", matchedOn: ["contact-source"] },
  ]);
});

test("two notes with one contact source ID are reported as duplicates", () => {
  const shared = 'contact_sources: ["google:people/c1000000003"]';
  const folder = wikiFixture({
    "wiki/people/robin.md": record("person", "Robin Invented", [shared]),
    "wiki/people/rob.md": record("person", "Rob Invented", [shared]),
  });
  const groups = envelopeData(
    wiki("duplicate", "check", "--wiki", folder).envelope,
  )["duplicates"];
  expect(groups).toEqual([
    {
      kind: "contact-source",
      family: null,
      value: "google:people/c1000000003",
      paths: ["wiki/people/rob.md", "wiki/people/robin.md"],
    },
  ]);
});

test("pet, place, inbox and archive notes pass the family check", () => {
  const contextBody =
    "## Context\n\nInvented context.\n\n## Evidence\n\n- [note](../../evidence/a.txt)\n";
  const projectBody =
    "## Purpose\n\nInvented purpose.\n\n## Plan\n\nInvented plan.\n\n## Evidence\n\n- [note](../../evidence/a.txt)\n";
  const folder = wikiFixture({
    "wiki/pets/pip-invented.md": record(
      "pet",
      "Pip Invented",
      ['created: "2026-11-22"', 'summary: "Invented pet."'],
      "[vault-pilot]",
      contextBody,
    ),
    "wiki/places/harbour-invented.md": record(
      "place",
      "Harbour Invented",
      ['created: "2026-11-22"', 'summary: "Invented place."'],
      "[vault-pilot]",
      contextBody,
    ),
    "wiki/inbox/copied.md": record(null, "Copied Invented", [], "[]"),
    "wiki/inbox/person.md": record("person", "Inbox Person Invented", [], "[]"),
    "wiki/archive/old-trip-invented.md": record(
      "project",
      "Old Trip Invented",
      ['created: "2026-11-22"', 'summary: "Invented archive project."'],
      "[vault-pilot]",
      projectBody,
    ),
  });
  const data = envelopeData(wiki("family", "check", "--wiki", folder).envelope);
  expect(data["findings"]).toEqual([]);
});

test("an archive note still needs the base tag, because only the inbox is unfiled", () => {
  const folder = wikiFixture({
    "wiki/archive/old-trip-invented.md": record(
      "project",
      "Old Trip Invented",
      ['created: "2026-11-22"', 'summary: "Invented archive project."'],
      "[]",
      "## Purpose\n\nInvented purpose.\n\n## Plan\n\nInvented plan.\n\n## Evidence\n\n- [note](../../evidence/a.txt)\n",
    ),
  });
  const findings = readObjectArray(
    envelopeData(wiki("family", "check", "--wiki", folder).envelope)[
      "findings"
    ],
    "data.findings",
    (finding, path) => ({
      kind: readString(finding["kind"], `${path}.kind`),
    }),
  );
  expect(findings.map((finding) => finding.kind)).toEqual(["base-tag-missing"]);
});
