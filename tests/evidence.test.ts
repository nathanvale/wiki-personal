import { expect, test } from "bun:test";
import { readObjectArray, readString } from "./support/json.ts";
import {
  envelopeData,
  fingerprint,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

const head = (family: string, title: string, recordId: string) =>
  `---\ntitle: "${title}"\nfamily: ${family}\ncreated: "2026-11-18"\nsummary: "Invented evidence fixture."\ntags: [vault-pilot]\nrecord_id: ${recordId}\n---\n\n# ${title}\n\n`;

const evidenceKinds = new Set([
  "fact-without-link",
  "too-many-relationship-claims",
  "relationship-claim-without-date",
  "relationship-claim-without-provenance-label",
  "relationship-claim-without-link",
  "assessment-wording",
  "evidence-without-link",
]);

function evidenceFindings(folder: string): string[] {
  const data = envelopeData(wiki("family", "check", "--wiki", folder).envelope);
  return readObjectArray(data["findings"], "data.findings", (f, path) => ({
    path: readString(f["path"], `${path}.path`),
    kind: readString(f["kind"], `${path}.kind`),
  }))
    .filter((f) => evidenceKinds.has(f.kind))
    .map((f) => `${f.path} ${f.kind}`)
    .sort();
}

test("family check reports unlinked fact lines, malformed relationship claims and assessment wording", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "wiki/people/good-person.md":
      `${head("person", "Good Person", "person_good")}## Context\n\nWorks with Ms Myers on the disagreeable fence dispute.\n\n## Facts\n\n- Likes tea. [note](../../evidence/a.txt)\n\n` +
      "## Current relationship context\n\n- Prefers text. As of 2026-11-18. Nathan\u2019s report. [review](../../evidence/r.txt)\n\n" +
      "## Evidence\n\n- [[evidence/a|Note]]\n",
    "wiki/people/bad-person.md":
      `${head("person", "Bad Person", "person_bad")}## Context\n\nScores high on Openness in the Big Five.\n\n## Facts\n\n- Lives nearby.\n\n` +
      "## Current relationship context\n\n" +
      "- Prefers text. As of 2026-11-18. Approved interpretation. [r](x)\n" +
      "- Likes calls. Approved interpretation. [r](x)\n" +
      "- Busy in May. As of 2026-11-18. [r](x)\n" +
      "- Moving soon. As of 2026-11-18. Nathan's report.\n\n" +
      "## Evidence\n\nSee the email.\n",
    "wiki/projects/no-evidence.md": `${head("project", "No Evidence", "project_none")}## Purpose\n\nA stop.\n\n## Plan\n\nBooked.\n`,
    "wiki/inbox/unfiled-person.md": `${head("person", "Unfiled Person", "person_unfiled")}## Facts\n\n- Unlinked inbox draft.\n`,
  });
  const before = fingerprint(folder);
  expect(evidenceFindings(folder)).toEqual([
    "wiki/people/bad-person.md assessment-wording",
    "wiki/people/bad-person.md evidence-without-link",
    "wiki/people/bad-person.md fact-without-link",
    "wiki/people/bad-person.md relationship-claim-without-date",
    "wiki/people/bad-person.md relationship-claim-without-link",
    "wiki/people/bad-person.md relationship-claim-without-provenance-label",
    "wiki/people/bad-person.md too-many-relationship-claims",
    "wiki/projects/no-evidence.md evidence-without-link",
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("family check evidence rules are not fooled by other bullet styles, code, repeated labels or heading case", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "wiki/people/star-person.md": `${head("person", "Star Person", "person_star")}## facts\n\n* Lives nearby.\n  - Owns a dog.\n\n## Evidence\n\n- [a](b)\n`,
    "wiki/people/code-person.md": `${head("person", "Code Person", "person_code")}## Facts\n\n- Likes tea. \`[note](x)\`\n\n\`\`\`\n## Evidence\n\n- [a](b)\n\`\`\`\n`,
    "wiki/people/labels-person.md":
      `${head("person", "Labels Person", "person_labels")}## Current relationship context\n\n` +
      "- Calm. As of 2026-11-18. Confirmed fact. Confirmed fact. [r](x)\n" +
      "- Busy. As of 2026-99-99. Confirmed fact. [r](x)\n\n## Evidence\n\n- [a](b)\n",
    "wiki/entities/old-person.md": `${head("person", "Old Person", "person_old")}## Context\n\nA neighbour.\n`,
  });
  expect(evidenceFindings(folder)).toEqual([
    "wiki/entities/old-person.md evidence-without-link",
    "wiki/people/code-person.md evidence-without-link",
    "wiki/people/code-person.md fact-without-link",
    "wiki/people/labels-person.md relationship-claim-without-date",
    "wiki/people/labels-person.md relationship-claim-without-provenance-label",
    "wiki/people/star-person.md fact-without-link",
    "wiki/people/star-person.md fact-without-link",
  ]);
});
