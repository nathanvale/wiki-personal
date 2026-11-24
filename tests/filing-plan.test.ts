import { expect, test } from "bun:test";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import {
  parseJsonRecord,
  readOptionalString,
  readRecord,
  readRecordArray,
  readString,
} from "./support/json.ts";
import {
  envelopeData,
  fingerprint,
  root,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

test("filing plan converts a playground-format person note, carries mapped sections and writes nothing", () => {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Melbourne",
  }).format(new Date());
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

  const data = envelopeData(envelope);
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
    "Promoted into the canonical playground on 2026-09-30 from the [historical person note](../../../my-second-brain-vault-spike/people/robin.md) for the People dashboard. The original source remains intact. This move does not reverify the source claims.",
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
  const data = envelopeData(envelope);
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
  const findingKinds = readRecordArray(
    data["findings"],
    "data.findings",
    (finding, path) => readString(finding["kind"], `${path}.kind`),
  ).sort();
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
      "sources:",
      "  - qmd://vault/context/organizations/harbour-press.md",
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
  const data = envelopeData(envelope);
  expect(data["targetPath"]).toBe("wiki/organizations/harbour-press.md");
  expect(data["unmappedHeadings"]).toEqual(["Nathan told us"]);
  expect(data["findings"]).toEqual([]);
});

const outsideSentinel = "Sentinel sentence from a note outside the wiki root.";

function outsideNoteFolder(): string {
  const outside = wikiFixture({
    "outside/note.md": [
      "---",
      'title: "Outside"',
      "sources:",
      "  - qmd://vault/context/people/outside.md",
      "---",
      "",
      "# Outside",
      "",
      "## Open Questions",
      "",
      `- ${outsideSentinel}`,
      "",
    ].join("\n"),
  });
  return join(outside, "outside");
}

const inboxLinkPlacements: readonly {
  readonly name: string;
  readonly record: string;
  readonly plant: (folder: string) => void;
}[] = [
  {
    name: "a symlinked note file",
    record: "wiki/inbox/note.md",
    plant: (folder) => {
      mkdirSync(join(folder, "wiki/inbox"), { recursive: true });
      symlinkSync(
        join(outsideNoteFolder(), "note.md"),
        join(folder, "wiki/inbox/note.md"),
      );
    },
  },
  {
    name: "a symlinked inbox folder",
    record: "wiki/inbox/note.md",
    plant: (folder) => {
      symlinkSync(outsideNoteFolder(), join(folder, "wiki/inbox"));
    },
  },
  {
    name: "a symlinked folder inside the inbox",
    record: "wiki/inbox/linked/note.md",
    plant: (folder) => {
      mkdirSync(join(folder, "wiki/inbox"), { recursive: true });
      symlinkSync(outsideNoteFolder(), join(folder, "wiki/inbox/linked"));
    },
  },
];

test("filing plan refuses a note reached through a symlink in the inbox path and shows none of its text", () => {
  expect(inboxLinkPlacements).toHaveLength(3);
  const outcomes = inboxLinkPlacements.map((placement) => {
    const folder = wikiFixture({ "wiki/people/.keep": "" });
    placement.plant(folder);
    const run = Bun.spawnSync(
      [
        "bun",
        "src/cli.ts",
        "filing",
        "plan",
        "--wiki",
        folder,
        "--record",
        placement.record,
        "--family",
        "person",
        "--json",
      ],
      { cwd: root, env: process.env },
    );
    const output = run.stdout.toString() + run.stderr.toString();
    const parsed = parseJsonRecord(run.stdout.toString(), "envelope");
    const result = readRecord(parsed["result"], "envelope.result");
    return {
      name: placement.name,
      exitCode: run.exitCode,
      causeCode: readOptionalString(
        result["causeCode"],
        "envelope.result.causeCode",
      ),
      namesRepair: output.includes("Repair:"),
      showsSentinel: output.includes(outsideSentinel),
    };
  });
  expect(outcomes).toEqual(
    inboxLinkPlacements.map((placement) => ({
      name: placement.name,
      exitCode: 3,
      causeCode: "DOMAIN_PRECONDITION_UNMET",
      namesRepair: true,
      showsSentinel: false,
    })),
  );
});
