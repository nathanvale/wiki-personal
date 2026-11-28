import { expect, test } from "bun:test";
import {
  readNullableString,
  readString,
  readStringRecord,
} from "./support/json.ts";
import {
  frontMatterKeys,
  levelTwoHeadings,
  playgroundNote,
  runCliJson,
  runFilingPlan,
} from "./support/filing-plan.ts";
import { wikiFixture } from "./support/wiki.ts";

const afterVariantsFirstTable = JSON.stringify(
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
            name: "Evidence",
            hint: "Link the original evidence.",
            optional: false,
            afterVariants: true,
          },
          {
            name: "Context",
            hint: "What this event sets out to achieve.",
            optional: false,
          },
          {
            name: "Open questions",
            hint: "Unresolved questions after the event.",
            optional: true,
            afterVariants: true,
          },
          {
            name: "Plan",
            hint: "Planned details for the event.",
            optional: false,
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
    ],
  },
  null,
  2,
);

test("filing plan matches core family render heading order and variant line position for every variant when afterVariants headings appear first", () => {
  const folder = wikiFixture({
    "family-table.json": afterVariantsFirstTable,
    "wiki/inbox/workshop-note.md": playgroundNote("Tool Workshop", [
      "## Context",
      "",
      "Hands-on maintenance evening.",
      "",
      "## Materials",
      "",
      "Chisels and oil.",
      "",
      "## Exercises",
      "",
      "Sharpen one plane iron.",
      "",
      "## Open questions",
      "",
      "Need extra stones?",
    ]),
    "wiki/inbox/meetup-note.md": playgroundNote("Monthly Meetup", [
      "## Context",
      "",
      "Casual monthly catch-up.",
      "",
      "## Agenda",
      "",
      "Short demos.",
      "",
      "## Venue",
      "",
      "Library meeting room.",
      "",
      "## Open questions",
      "",
      "Confirm key pickup?",
    ]),
  });

  const rendered = runCliJson("family", "render", "--wiki", folder);
  expect(rendered.exitCode).toBe(0);
  if (rendered.data === null) throw new Error("Expected render data");
  const templates = readStringRecord(
    rendered.data["familyTemplates"],
    "data.familyTemplates",
  );

  const cases = [
    {
      variant: "workshop",
      recordPath: "wiki/inbox/workshop-note.md",
      templatePath: "templates/event-workshop.md",
    },
    {
      variant: "meetup",
      recordPath: "wiki/inbox/meetup-note.md",
      templatePath: "templates/event-meetup.md",
    },
  ] as const;

  for (const item of cases) {
    const template = templates[item.templatePath];
    if (template === undefined)
      throw new Error(`Missing rendered template ${item.templatePath}`);
    const ran = runFilingPlan(
      "--wiki",
      folder,
      "--record",
      item.recordPath,
      "--family",
      "event",
    );
    expect(ran.exitCode).toBe(0);
    if (ran.data === null) throw new Error("Expected plan data");
    const plannedRecord = readString(ran.data["record"], "data.record");

    const templateHeadings = levelTwoHeadings(template);
    expect(templateHeadings).toHaveLength(6);
    expect(levelTwoHeadings(plannedRecord)).toEqual(templateHeadings);

    const templateHeaderKeys = frontMatterKeys(template);
    const plannedHeaderKeys = frontMatterKeys(plannedRecord);
    const templateVariantIndex = templateHeaderKeys.indexOf("variant");
    expect(templateVariantIndex).toBeGreaterThan(0);
    expect(plannedHeaderKeys.indexOf("variant")).toBe(templateVariantIndex);
    expect(plannedHeaderKeys[templateVariantIndex - 1]).toBe(
      templateHeaderKeys[templateVariantIndex - 1],
    );
  }
});

test("filing plan places afterVariants headings last even when no variant matches", () => {
  const folder = wikiFixture({
    "family-table.json": afterVariantsFirstTable,
    "wiki/inbox/unmatched.md": playgroundNote("Unmatched Event", [
      "## Context",
      "",
      "General community gathering.",
      "",
      "## Open questions",
      "",
      "Which room?",
      "",
      "## Parking",
      "",
      "Behind the hall.",
    ]),
  });

  const ran = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/unmatched.md",
    "--family",
    "event",
  );

  expect(ran.exitCode).toBe(0);
  if (ran.data === null) throw new Error("Expected plan data");
  expect(
    readNullableString(ran.data["proposedVariant"], "data.proposedVariant"),
  ).toBeNull();
  const plannedRecord = readString(ran.data["record"], "data.record");
  expect(levelTwoHeadings(plannedRecord)).toEqual([
    "Context",
    "Plan",
    "Evidence",
    "Open questions",
  ]);
});

test("filing plan on a family without variants matches main 987acce byte-for-byte for Purpose, Facts, and Evidence headings", () => {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Melbourne",
  }).format(new Date());
  const folder = wikiFixture({
    "family-table.json": JSON.stringify(
      {
        baseTag: "vault-pilot",
        discoveryTags: ["community"],
        tagLimit: 2,
        unfiledFolder: "wiki/inbox/",
        families: [
          {
            family: "project",
            folder: "wiki/projects/",
            familyFields: [
              { name: "status", value: "active" },
              { name: "updated", value: '"{{date}}"' },
              { name: "record_id", value: '""' },
            ],
            headings: [
              { name: "Context", hint: "Context hint.", optional: false },
              { name: "Purpose", hint: "Purpose hint.", optional: false },
              { name: "Facts", hint: "Facts hint.", optional: true },
              { name: "Evidence", hint: "Evidence hint.", optional: false },
            ],
          },
        ],
      },
      null,
      2,
    ),
    "wiki/inbox/sample.md": [
      "---",
      'title: "Sample Project"',
      "status: active",
      "updated: 2026-08-06",
      'summary: "Sample summary."',
      "record_id: proj_sample",
      "sources:",
      "  - qmd://vault/context/projects/sample.md",
      "---",
      "",
      "# Sample Project",
      "",
      "## Context",
      "",
      "Project context body.",
      "",
      "## Purpose",
      "",
      "Project purpose body.",
      "",
      "## Facts",
      "",
      "- Fact one.",
      "",
      "## Evidence",
      "",
      "- Source link body.",
      "",
    ].join("\n"),
  });

  const ran = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/sample.md",
    "--family",
    "project",
  );

  expect(ran.exitCode).toBe(0);
  expect(ran.message).toBe(
    "Planned wiki/projects/sample-project.md (1 findings, 3 unmapped headings, 0 borrowed dates).",
  );
  if (ran.data === null) throw new Error("Expected plan data");
  expect(Object.hasOwn(ran.data, "proposedVariant")).toBe(false);
  expect(ran.data["unmappedHeadings"]).toEqual([
    "Purpose",
    "Facts",
    "Evidence",
  ]);
  expect(ran.data["unmappedText"]).toEqual([
    { section: "Purpose", text: "Project purpose body." },
    { section: "Facts", text: "- Fact one." },
    { section: "Evidence", text: "- Source link body." },
  ]);
  expect(ran.data["findings"]).toEqual([
    {
      path: "wiki/projects/sample-project.md",
      kind: "required-section-empty",
      detail: 'Required heading "## Purpose" is missing or empty.',
      check: "heading-rule",
    },
  ]);
  expect(ran.data["record"]).toBe(
    [
      "---",
      "family: project",
      'title: "Sample Project"',
      'summary: "Sample summary."',
      `created: "${today}"`,
      "tags: [vault-pilot]",
      "status: active",
      `updated: "${today}"`,
      "record_id: proj_sample",
      "---",
      "",
      "# Sample Project",
      "",
      "## Context",
      "",
      "Project context body.",
      "",
      "## Purpose",
      "",
      "<!-- Purpose hint. -->",
      "",
      "## Evidence",
      "",
      `- Filed on ${today} from the [playground note](../../../my-second-brain-playground/projects/sample.md).`,
      "",
    ].join("\n"),
  );
});

test("filing plan maps a chosen variant heading even when an explicit mapper with the same name returns false", () => {
  const folder = wikiFixture({
    "family-table.json": JSON.stringify(
      {
        baseTag: "vault-pilot",
        discoveryTags: ["community"],
        tagLimit: 2,
        unfiledFolder: "wiki/inbox/",
        families: [
          {
            family: "interview",
            folder: "wiki/interviews/",
            familyFields: [{ name: "status", value: "active" }],
            headings: [
              { name: "Context", hint: "Interview context.", optional: false },
              {
                name: "Evidence",
                hint: "Evidence links.",
                optional: false,
                afterVariants: true,
              },
            ],
            variants: [
              {
                name: "story",
                headings: [
                  { name: "Nathan told us", hint: "Direct notes from Nathan." },
                ],
              },
            ],
          },
        ],
      },
      null,
      2,
    ),
    "wiki/inbox/story.md": playgroundNote("Story Note", [
      "## Context",
      "",
      "Family story.",
      "",
      "## Nathan told us",
      "",
      "- Remembered the old jetty.",
    ]),
  });

  const ran = runFilingPlan(
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/story.md",
    "--family",
    "interview",
  );

  expect(ran.exitCode).toBe(0);
  if (ran.data === null) throw new Error("Expected plan data");
  expect(
    readNullableString(ran.data["proposedVariant"], "data.proposedVariant"),
  ).toBe("story");
  expect(ran.data["unmappedHeadings"]).toEqual([]);
  expect(ran.data["findings"]).toEqual([]);
  const record = readString(ran.data["record"], "data.record");
  expect(record).toContain("## Nathan told us\n\n- Remembered the old jetty.");
});
