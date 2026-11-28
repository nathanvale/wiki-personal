import { expect, test } from "bun:test";
import {
  parseJsonRecord,
  readNullableString,
  readObjectArray,
  readRecord,
  readString,
} from "./support/json.ts";
import { root, wikiFixture } from "./support/wiki.ts";

function runFilingPlan(...args: string[]) {
  const run = Bun.spawnSync(
    ["bun", "src/cli.ts", "filing", "plan", ...args, "--json"],
    {
      cwd: root,
      env: process.env,
      timeout: 10_000,
      killSignal: "SIGKILL",
    },
  );
  const envelope = parseJsonRecord(run.stdout.toString(), "envelope");
  const result = readRecord(envelope["result"], "envelope.result");
  return {
    exitCode: run.exitCode,
    message: readString(envelope["message"], "envelope.message"),
    outcome: readString(result["outcome"], "envelope.result.outcome"),
    causeCode: readString(result["causeCode"], "envelope.result.causeCode"),
    data:
      result["data"] === null
        ? null
        : readRecord(result["data"], "envelope.result.data"),
  };
}

const twoVariantFamilyTable = JSON.stringify(
  {
    baseTag: "vault-pilot",
    discoveryTags: ["community"],
    tagLimit: 2,
    unfiledFolder: "wiki/inbox/",
    families: [
      {
        family: "event",
        folder: "wiki/events/",
        familyFields: [{ name: "status", value: "active" }],
        headings: [
          {
            name: "Goal",
            hint: "What this event sets out to achieve.",
            optional: false,
          },
          {
            name: "Follow-up",
            hint: "Actions after the event.",
            optional: true,
            afterVariants: true,
          },
          {
            name: "Evidence",
            hint: "Link the original evidence.",
            optional: false,
            afterVariants: true,
          },
        ],
        variants: [
          {
            name: "workshop",
            headings: [
              { name: "Materials", hint: "Slides or tools to prepare." },
              { name: "Exercises", hint: "Hands-on steps." },
            ],
          },
          {
            name: "meetup",
            headings: [
              { name: "Agenda", hint: "Topics and speakers." },
              { name: "Venue", hint: "Where to meet." },
            ],
          },
        ],
      },
      {
        family: "reference",
        folder: "wiki/references/",
        familyFields: [{ name: "status", value: "active" }],
        headings: [
          {
            name: "Context",
            hint: "What this reference covers.",
            optional: false,
          },
          {
            name: "Evidence",
            hint: "Link the original evidence.",
            optional: false,
          },
        ],
      },
    ],
  },
  null,
  2,
);

function playgroundNote(title: string, sections: readonly string[]): string {
  return [
    "---",
    `title: ${JSON.stringify(title)}`,
    "status: active",
    `summary: ${JSON.stringify(`Summary for ${title}.`)}`,
    "sources:",
    "  - qmd://vault/context/events/source.md",
    "---",
    "",
    `# ${title}`,
    "",
    ...sections,
    "",
  ].join("\n");
}

test("filing plan proposes the variant sharing the most headings, sets variant after tags, orders headings in D4 render order, and lists other variants", () => {
  const folder = wikiFixture({
    "family-table.json": twoVariantFamilyTable,
    "wiki/inbox/autumn-meetup.md": playgroundNote("Autumn Meetup", [
      "## Follow-up",
      "",
      "Send notes to attendees.",
      "",
      "## Materials",
      "",
      "Spare markers.",
      "",
      "## Agenda",
      "",
      "Lightning talks on tool care.",
      "",
      "## Venue",
      "",
      "Community hall back room.",
      "",
      "## Goal",
      "",
      "Gather neighbours for seasonal talks.",
    ]),
  });

  const ran = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/autumn-meetup.md",
    "--family",
    "event",
  );

  expect(ran.exitCode).toBe(0);
  expect(ran.message).toContain(
    "Proposed variant: meetup (other variants: workshop).",
  );
  if (ran.data === null) throw new Error("Expected data object");
  expect(
    readNullableString(ran.data["proposedVariant"], "data.proposedVariant"),
  ).toBe("meetup");
  expect(ran.data["unmappedHeadings"]).toEqual(["Materials"]);
  expect(ran.data["findings"]).toEqual([]);

  const record = readString(ran.data["record"], "data.record");
  expect(record).toContain(
    "tags: [vault-pilot]\nvariant: meetup\nstatus: active",
  );
  const goalPos = record.indexOf("## Goal");
  const agendaPos = record.indexOf("## Agenda");
  const venuePos = record.indexOf("## Venue");
  const followUpPos = record.indexOf("## Follow-up");
  const evidencePos = record.indexOf("## Evidence");
  expect(goalPos).toBeGreaterThan(-1);
  expect(agendaPos).toBeGreaterThan(goalPos);
  expect(venuePos).toBeGreaterThan(agendaPos);
  expect(followUpPos).toBeGreaterThan(venuePos);
  expect(evidencePos).toBeGreaterThan(followUpPos);
});

test("filing plan breaks variant heading ties in favour of the first variant in family-table order", () => {
  const folder = wikiFixture({
    "family-table.json": twoVariantFamilyTable,
    "wiki/inbox/shared-session.md": playgroundNote("Shared Session", [
      "## Goal",
      "",
      "Share a joint evening.",
      "",
      "## Agenda",
      "",
      "Welcome remarks.",
      "",
      "## Materials",
      "",
      "Printed checklists.",
    ]),
  });

  const ran = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/shared-session.md",
    "--family",
    "event",
  );

  expect(ran.exitCode).toBe(0);
  expect(ran.message).toContain(
    "Proposed variant: workshop (other variants: meetup).",
  );
  if (ran.data === null) throw new Error("Expected data object");
  expect(
    readNullableString(ran.data["proposedVariant"], "data.proposedVariant"),
  ).toBe("workshop");
  expect(ran.data["unmappedHeadings"]).toEqual(["Agenda"]);
  expect(ran.data["findings"]).toEqual([]);
  const record = readString(ran.data["record"], "data.record");
  expect(record).toContain(
    "tags: [vault-pilot]\nvariant: workshop\nstatus: active",
  );
});

test("filing plan proposes no variant and reports variant-missing when no variant shares a heading", () => {
  const folder = wikiFixture({
    "family-table.json": twoVariantFamilyTable,
    "wiki/inbox/open-house.md": playgroundNote("Open House", [
      "## Goal",
      "",
      "Keep doors open on Saturday.",
      "",
      "## Parking",
      "",
      "Street parking on Oak Street.",
    ]),
  });

  const ran = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/open-house.md",
    "--family",
    "event",
  );

  expect(ran.exitCode).toBe(0);
  expect(ran.message).toContain(
    "No variant proposed (available variants: workshop, meetup).",
  );
  if (ran.data === null) throw new Error("Expected data object");
  expect(
    readNullableString(ran.data["proposedVariant"], "data.proposedVariant"),
  ).toBeNull();
  const record = readString(ran.data["record"], "data.record");
  expect(record).not.toContain("\nvariant:");
  const findings = readObjectArray(
    ran.data["findings"],
    "data.findings",
    (entry, path) => ({
      path: readString(entry["path"], `${path}.path`),
      check: readString(entry["check"], `${path}.check`),
      kind: readString(entry["kind"], `${path}.kind`),
      detail: readString(entry["detail"], `${path}.detail`),
    }),
  );
  expect(findings).toEqual([
    {
      path: "wiki/events/open-house.md",
      check: "variant",
      kind: "variant-missing",
      detail: 'Missing variant header field for family "event".',
    },
  ]);
});

test("filing plan uses --variant when given, overriding heading-match proposal", () => {
  const folder = wikiFixture({
    "family-table.json": twoVariantFamilyTable,
    "wiki/inbox/override.md": playgroundNote("Override Event", [
      "## Goal",
      "",
      "Run a focused workshop.",
      "",
      "## Agenda",
      "",
      "Intro block.",
      "",
      "## Venue",
      "",
      "Studio 2.",
      "",
      "## Follow-up",
      "",
      "Share slides.",
    ]),
  });

  const ran = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/override.md",
    "--family",
    "event",
    "--variant",
    "workshop",
  );

  expect(ran.exitCode).toBe(0);
  expect(ran.message).toContain("Variant: workshop.");
  if (ran.data === null) throw new Error("Expected data object");
  expect(
    readNullableString(ran.data["proposedVariant"], "data.proposedVariant"),
  ).toBeNull();
  expect(ran.data["unmappedHeadings"]).toEqual(["Agenda", "Venue"]);
  expect(ran.data["findings"]).toEqual([]);
  const record = readString(ran.data["record"], "data.record");
  expect(record).toContain(
    "tags: [vault-pilot]\nvariant: workshop\nstatus: active",
  );
});

test("filing plan refuses --variant with an unknown name or on a family without variants with exit 3 and DOMAIN_PRECONDITION_UNMET", () => {
  const folder = wikiFixture({
    "family-table.json": twoVariantFamilyTable,
    "wiki/inbox/note.md": playgroundNote("Plain Note", [
      "## Context",
      "",
      "Reference context.",
    ]),
  });

  const unknownVariant = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/note.md",
    "--family",
    "event",
    "--variant",
    "seminar",
  );
  expect([
    unknownVariant.exitCode,
    unknownVariant.outcome,
    unknownVariant.causeCode,
  ]).toEqual([3, "refused", "DOMAIN_PRECONDITION_UNMET"]);
  expect(unknownVariant.message).toContain("seminar");
  expect(unknownVariant.message).toContain("workshop, meetup");

  const familyWithoutVariants = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/note.md",
    "--family",
    "reference",
    "--variant",
    "workshop",
  );
  expect([
    familyWithoutVariants.exitCode,
    familyWithoutVariants.outcome,
    familyWithoutVariants.causeCode,
  ]).toEqual([3, "refused", "DOMAIN_PRECONDITION_UNMET"]);
  expect(familyWithoutVariants.message).toContain("reference");
  expect(familyWithoutVariants.message).toContain("workshop");

  const plainPlan = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/note.md",
    "--family",
    "reference",
  );
  expect(plainPlan.exitCode).toBe(0);
  if (plainPlan.data === null) throw new Error("Expected data object");
  expect(Object.hasOwn(plainPlan.data, "proposedVariant")).toBe(false);
  expect(readString(plainPlan.data["record"], "data.record")).not.toContain(
    "\nvariant:",
  );
});

test("filing plan --help lists --variant", () => {
  const run = Bun.spawnSync(["bun", "src/cli.ts", "filing", "plan", "--help"], {
    cwd: root,
    env: process.env,
    timeout: 10_000,
    killSignal: "SIGKILL",
  });
  expect(run.exitCode).toBe(0);
  expect(run.stdout.toString()).toContain("--variant");
});
