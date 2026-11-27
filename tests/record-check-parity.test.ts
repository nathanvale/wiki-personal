import { expect, test } from "bun:test";
import { readObjectArray, readString } from "./support/json.ts";
import { envelopeData, wiki, wikiFixture } from "./support/wiki.ts";

type Finding = { path: string; kind: string; detail: string };

type PlantedFault = {
  readonly fault: string;
  readonly path: string;
  readonly facts: readonly string[];
  readonly claims: readonly string[];
  readonly evidence: readonly Finding[];
  readonly families: readonly Finding[];
};

const linkedClaim = (topic: string) =>
  `- As of 2026-10-01, Nathan's report: ${topic}. [note](../../evidence/shed.txt)`;

function plantedRecord(fault: PlantedFault): string {
  return [
    "---",
    'title: "Alex River"',
    'created: "2026-11-22"',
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
    ...fault.facts,
    "",
    "## Current relationship context",
    "",
    ...fault.claims,
    "",
    "## Evidence",
    "",
    "- [note](../../evidence/shed.txt)",
    "",
  ].join("\n");
}

const filed = "wiki/people/alex-river.md";
const unfiled = "wiki/inbox/alex-river.md";
const linkedFact = "- Shares the shed key. [note](../../evidence/shed.txt)";

const plantedFaults: readonly PlantedFault[] = [
  {
    fault: "a fourth claim nested under a parent claim",
    path: filed,
    facts: [linkedFact],
    claims: [
      linkedClaim("helpful with deliveries"),
      `  ${linkedClaim("waters the herbs")}`,
      linkedClaim("borrows the ladder"),
      linkedClaim("feeds the cat"),
    ],
    evidence: [
      {
        path: filed,
        kind: "too-many-relationship-claims",
        detail: "4 claims, limit 3",
      },
    ],
    families: [],
  },
  {
    fault: "a nested claim with no date, label or link",
    path: filed,
    facts: [linkedFact],
    claims: [linkedClaim("helpful with deliveries"), "  - Brings a thermos."],
    evidence: [
      {
        path: filed,
        kind: "relationship-claim-without-date",
        detail: "- Brings a thermos.",
      },
      {
        path: filed,
        kind: "relationship-claim-without-provenance-label",
        detail: "- Brings a thermos.",
      },
      {
        path: filed,
        kind: "relationship-claim-without-link",
        detail: "- Brings a thermos.",
      },
    ],
    families: [],
  },
  {
    fault: "a fact whose link sits on a continuation line",
    path: filed,
    facts: ["- Shares the shed key.", "  [note](../../evidence/shed.txt)"],
    claims: [linkedClaim("helpful with deliveries")],
    evidence: [
      {
        path: filed,
        kind: "fact-without-link",
        detail: "- Shares the shed key.",
      },
    ],
    families: [],
  },
  {
    fault: "an unlinked fact in an unfiled inbox note",
    path: unfiled,
    facts: ["- Shares the shed key."],
    claims: [linkedClaim("helpful with deliveries")],
    evidence: [
      {
        path: unfiled,
        kind: "fact-without-link",
        detail: "- Shares the shed key.",
      },
    ],
    families: [],
  },
];

function findings(check: string, folder: string): Finding[] {
  const data = envelopeData(wiki(check, "check", "--wiki", folder).envelope);
  return readObjectArray(data["findings"], "data.findings", (item, path) => ({
    path: readString(item["path"], `${path}.path`),
    kind: readString(item["kind"], `${path}.kind`),
    detail: readString(item["detail"], `${path}.detail`),
  }));
}

test("the record checks give the finding main gave for every planted evidence fault", () => {
  expect(plantedFaults.map((row) => row.fault)).toEqual([
    "a fourth claim nested under a parent claim",
    "a nested claim with no date, label or link",
    "a fact whose link sits on a continuation line",
    "an unlinked fact in an unfiled inbox note",
  ]);
  for (const row of plantedFaults) {
    const folder = wikiFixture({
      "wiki/index.md": "# Index\n",
      [row.path]: plantedRecord(row),
    });
    expect({
      fault: row.fault,
      evidence: findings("evidence", folder),
      families: findings("family", folder),
    }).toEqual({
      fault: row.fault,
      evidence: [...row.evidence],
      families: [...row.families],
    });
  }
});
