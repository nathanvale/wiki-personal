import { expect, test } from "bun:test";
import { utcDay } from "../src/wiki/values.ts";
import { fingerprint, wiki, wikiFixture } from "./support/wiki.ts";

test("filing plan converts a playground-format person note, carries mapped sections and writes nothing", () => {
  const today = utcDay(new Date());
  const folder = wikiFixture({
    "wiki/inbox/robin.md": [
      "---",
      'title: "Robin"',
      "type: person",
      "status: active",
      "updated: 2026-08-06",
      'summary: "Invented friend; this pilot note keeps only context useful for staying in touch."',
      "person_id: person_robin",
      "slug: robin",
      "relationship_type: friend",
      "aliases:",
      "  - Rob",
      "source_handles:",
      "  google_contacts:",
      "    - people/c1000000099",
      "    - google:people/c1000000100",
      "  imessage:",
      "    - +61491570156",
      "    - robin@example.com",
      "sources:",
      '  - "../../my-second-brain-vault-spike/people/robin.md"',
      "  - qmd://vault/context/people/robin.md",
      "---",
      "",
      "# Robin",
      "",
      "## Relationship Profile",
      "",
      "### Relationship",
      "",
      "Robin is an invented friend from the rowing club. This note helps keep",
      "track of shared traditions.",
      "",
      "## Nathan told us",
      "",
      "- This friendship started at the bayside boatshed.",
      "",
      "## Open Questions",
      "",
      "- Which older stories from the source note are still worth keeping?",
      "",
      "## Provenance",
      "",
      "Promoted into the canonical playground on 2026-09-30 from the [historical person note](../../my-second-brain-vault-spike/people/robin.md) for the People dashboard. The original source remains intact. This move does not reverify the source claims.",
      "",
    ].join("\n"),
  });

  const before = fingerprint(folder);
  const { exitCode, envelope } = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/robin.md",
    "--family",
    "person",
    "--title",
    "Robin Vance",
  );

  expect(exitCode).toBe(0);
  expect(fingerprint(folder)).toBe(before);

  const data = envelope.result.data;
  expect(data["source"]).toBe("wiki/inbox/robin.md");
  expect(data["targetPath"]).toBe("wiki/people/robin-vance.md");
  expect(data["family"]).toBe("person");
  expect(data["sourceFormat"]).toBe("playground");
  expect(data["unmappedHeadings"]).toEqual([]);
  expect(data["droppedHandles"]).toEqual(["imessage"]);
  expect(data["findings"]).toEqual([]);
  expect(data["borrowedDates"]).toEqual([
    {
      section: "Current relationship context",
      date: "2026-08-06",
      from: "source front matter updated",
      detail: "This friendship started at the bayside boatshed.",
    },
  ]);

  const expectedRecord = [
    "---",
    "type: entity",
    'title: "Robin Vance"',
    "status: active",
    `created: "${today}"`,
    `updated: "${today}"`,
    "tags: [vault-pilot]",
    "record_id: person_robin",
    "family: person",
    'aliases: ["Robin", "Rob"]',
    'contact_sources: ["google:people/c1000000099", "google:people/c1000000100"]',
    'summary: "Invented friend; this pilot note keeps only context useful for staying in touch."',
    "---",
    "",
    "# Robin Vance",
    "",
    "## Context",
    "",
    "Robin is an invented friend from the rowing club. This note helps keep",
    "track of shared traditions.",
    "",
    "## Current relationship context",
    "",
    "- As of 2026-08-06, Nathan's report: This friendship started at the bayside boatshed. ([playground note](../../../my-second-brain-playground/people/robin.md))",
    "",
    "## Open questions",
    "",
    "- Which older stories from the source note are still worth keeping?",
    "",
    "## Evidence",
    "",
    "Promoted into the canonical playground on 2026-09-30 from the [historical person note](../../my-second-brain-vault-spike/people/robin.md) for the People dashboard. The original source remains intact. This move does not reverify the source claims.",
    "",
    `- Filed on ${today} from the [playground note](../../../my-second-brain-playground/people/robin.md).`,
    "",
  ].join("\n");

  expect(data["record"]).toBe(expectedRecord);
});

test("filing plan lists unmapped headings, skips flagging explicit dates and reports remaining record findings", () => {
  const folder = wikiFixture({
    "wiki/inbox/sam.md": [
      "---",
      'title: "Sam"',
      "type: person",
      "status: active",
      "updated: 2026-07-15",
      `summary: "${"s".repeat(205)}"`,
      "person_id: person_sam",
      "sources:",
      "  - qmd://vault/context/people/sam.md",
      "---",
      "",
      "# Sam",
      "",
      "## Relationship Profile",
      "",
      "### Relationship",
      "",
      "Sam is an invented colleague. Reach Sam on 0491 570 156.",
      "",
      "### Communication Style",
      "",
      "Prefers brief async messages.",
      "",
      "## Nathan told us",
      "",
      "- As of 2026-05-01, likes Friday coffee.",
      "- Prefers quiet cafes.",
      "",
      "## Gift Ideas",
      "",
      "- Ceramic mug.",
      "",
    ].join("\n"),
  });

  const { exitCode, envelope } = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/sam.md",
    "--family",
    "person",
  );

  expect(exitCode).toBe(0);
  const data = envelope.result.data;
  expect(data["targetPath"]).toBe("wiki/people/sam.md");
  expect(data["unmappedHeadings"]).toEqual([
    "Relationship Profile > Communication Style",
    "Gift Ideas",
  ]);
  expect(data["borrowedDates"]).toEqual([
    {
      section: "Current relationship context",
      date: "2026-07-15",
      from: "source front matter updated",
      detail: "Prefers quiet cafes.",
    },
  ]);
  const findingKinds = (data["findings"] as { kind: string }[])
    .map((finding) => finding.kind)
    .sort();
  expect(findingKinds).toEqual([
    "person-title-incomplete",
    "phone-in-body",
    "summary-too-long",
  ]);
});

test("filing plan never guesses the family and refuses unusable paths or unknown families", () => {
  const folder = wikiFixture({
    "wiki/inbox/casey.md": [
      "---",
      'title: "Casey"',
      "type: person",
      "updated: 2026-08-01",
      'summary: "Invented contact."',
      "---",
      "",
      "# Casey",
      "",
      "## Relationship Profile",
      "",
      "Invented note.",
      "",
    ].join("\n"),
    "wiki/people/casey-lane.md": [
      "---",
      'title: "Casey Lane"',
      "family: person",
      "tags: [vault-pilot]",
      'summary: "Already filed."',
      "---",
      "",
      "# Casey Lane",
      "",
      "## Context",
      "",
      "Already filed.",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/a.txt)",
      "",
    ].join("\n"),
  });

  const noFamily = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/casey.md",
  );
  expect(noFamily.exitCode).toBe(2);

  const reservedFamily = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/casey.md",
    "--family",
    "system",
  );
  expect([
    reservedFamily.exitCode,
    reservedFamily.envelope.result.outcome,
  ]).toEqual([3, "refused"]);

  const missingRecord = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/missing.md",
    "--family",
    "person",
  );
  expect([
    missingRecord.exitCode,
    missingRecord.envelope.result.outcome,
  ]).toEqual([3, "refused"]);

  const alreadyFiled = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/people/casey-lane.md",
    "--family",
    "person",
  );
  expect([alreadyFiled.exitCode, alreadyFiled.envelope.result.outcome]).toEqual(
    [3, "refused"],
  );
});

test("filing plan maps organization notes and reports sections that the chosen family does not hold", () => {
  const folder = wikiFixture({
    "wiki/inbox/harbour-press.md": [
      "---",
      'title: "Harbour Press"',
      "status: active",
      "updated: 2026-08-06",
      'summary: "Invented neighborhood print shop."',
      "person_id: org_harbour_press",
      "---",
      "",
      "# Harbour Press",
      "",
      "## Relationship Profile",
      "",
      "### Relationship",
      "",
      "Local print shop used for family photo books.",
      "",
      "## Nathan told us",
      "",
      "- Helpful with paper stock advice.",
      "",
    ].join("\n"),
  });

  const { exitCode, envelope } = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/harbour-press.md",
    "--family",
    "organization",
  );

  expect(exitCode).toBe(0);
  const data = envelope.result.data;
  expect(data["targetPath"]).toBe("wiki/organizations/harbour-press.md");
  expect(data["unmappedHeadings"]).toEqual(["Nathan told us"]);
  expect(data["findings"]).toEqual([]);
});

test("filing plan carries source summary and claim text across word for word without special-case rewrites", () => {
  const sourceSummary =
    "Invented neighbour; this pilot note keeps only context useful for sharing garden tools.";
  const folder = wikiFixture({
    "wiki/inbox/morgan.md": [
      "---",
      'title: "Morgan"',
      "type: person",
      "status: active",
      "updated: 2026-08-06",
      `summary: ${JSON.stringify(sourceSummary)}`,
      "person_id: person_morgan",
      "sources:",
      "  - qmd://vault/context/people/morgan.md",
      "---",
      "",
      "# Morgan",
      "",
      "## Relationship Profile",
      "",
      "### Relationship",
      "",
      "Morgan is an invented neighbour next door.",
      "",
      "## Nathan told us",
      "",
      "- This friendship started over a borrowed ladder.",
      "- Melbourne winters keep the shared shed busy.",
      "",
    ].join("\n"),
  });

  const { exitCode, envelope } = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/morgan.md",
    "--family",
    "person",
    "--title",
    "Morgan Reid",
  );

  expect(exitCode).toBe(0);
  const recordText = String(envelope.result.data["record"]);
  expect(recordText).toContain(`summary: ${JSON.stringify(sourceSummary)}`);
  expect(recordText).toContain(
    "- As of 2026-08-06, Nathan's report: This friendship started over a borrowed ladder. ([playground note](../../../my-second-brain-playground/people/morgan.md))",
  );
  expect(recordText).toContain(
    "- As of 2026-08-06, Nathan's report: Melbourne winters keep the shared shed busy. ([playground note](../../../my-second-brain-playground/people/morgan.md))",
  );
});

test("filing plan keeps source Provenance wording word for word under Evidence and adds the filing line after it", () => {
  const provenanceText =
    "Promoted into the canonical playground on 2026-09-30 from the [historical person note](../../my-second-brain-vault-spike/people/morgan.md) for the People dashboard. The original source remains intact. This move does not reverify the source claims.";
  const today = utcDay(new Date());
  const folder = wikiFixture({
    "wiki/inbox/morgan.md": [
      "---",
      'title: "Morgan"',
      "type: person",
      "status: active",
      "updated: 2026-08-06",
      'summary: "Invented neighbour next door."',
      "person_id: person_morgan",
      "sources:",
      "  - qmd://vault/context/people/morgan.md",
      "---",
      "",
      "# Morgan",
      "",
      "## Relationship Profile",
      "",
      "Morgan is an invented neighbour next door.",
      "",
      "## Provenance",
      "",
      provenanceText,
      "",
    ].join("\n"),
  });

  const { exitCode, envelope } = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/morgan.md",
    "--family",
    "person",
    "--title",
    "Morgan Reid",
  );

  expect(exitCode).toBe(0);
  const recordText = String(envelope.result.data["record"]);
  expect(recordText).toContain(
    `## Evidence\n\n${provenanceText}\n\n- Filed on ${today} from the [playground note](../../../my-second-brain-playground/people/morgan.md).`,
  );
});
