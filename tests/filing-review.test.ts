import { expect, test } from "bun:test";
import { readList, readRecordArray, readString } from "./support/json.ts";
import { wiki, wikiFixture } from "./support/wiki.ts";

test("F1: filing plan rebases relative Markdown links in carried sections while leaving URLs, schemes and anchors intact", () => {
  const folder = wikiFixture({
    "wiki/inbox/morgan.md": [
      "---",
      'title: "Morgan"',
      "type: person",
      "status: active",
      "updated: 2026-08-06",
      'summary: "Invented neighbour."',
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
      "See [sibling](other.md), [web](https://example.com/a), [anchor](#top) and [qmd](qmd://vault/x).",
      "",
      "## Nathan told us",
      "",
      "- Referenced [old note](../../my-second-brain-vault-spike/people/ref.md).",
      "",
      "## Open Questions",
      "",
      "- Check [draft](../notes/q.md#open).",
      "",
      "## Provenance",
      "",
      "Promoted on 2026-09-30 from the [historical person note](../../my-second-brain-vault-spike/people/morgan.md) for the People dashboard.",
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
    "See [sibling](../../../my-second-brain-playground/people/other.md), [web](https://example.com/a), [anchor](#top) and [qmd](qmd://vault/x).",
  );
  expect(recordText).toContain(
    "[old note](../../../my-second-brain-vault-spike/people/ref.md)",
  );
  expect(recordText).toContain(
    "[draft](../../../my-second-brain-playground/notes/q.md#open)",
  );
  expect(recordText).toContain(
    "[historical person note](../../../my-second-brain-vault-spike/people/morgan.md)",
  );
  expect(recordText).not.toContain("](../../my-second-brain-vault-spike/");
});

test("F2: filing plan refuses a note that is not in playground source format instead of inventing a link", () => {
  const folder = wikiFixture({
    "wiki/inbox/legacy-friend.md": [
      "---",
      'title: "Jordan Legacy"',
      "type: person",
      "status: active",
      "updated: 2026-03-21",
      'summary: "Invented legacy profile with no playground source."',
      "person_id: person_jordan",
      "---",
      "",
      "# Jordan Legacy",
      "",
      "## Relationship Profile",
      "",
      "Old friend from university.",
      "",
    ].join("\n"),
  });

  const { exitCode, envelope } = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/legacy-friend.md",
    "--family",
    "person",
  );

  expect(exitCode).toBe(3);
  expect(envelope.result.outcome).toBe("refused");
  expect(envelope.message).toContain("playground source format");
  expect(envelope.message).toContain("qmd://vault/context/");
});

test("F3: filing plan lists bodies of unmapped sections and subsections in unmappedText", () => {
  const folder = wikiFixture({
    "wiki/inbox/morgan.md": [
      "---",
      'title: "Morgan"',
      "type: person",
      "status: active",
      "updated: 2026-08-06",
      'summary: "Invented neighbour."',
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
      "Morgan is an invented neighbour.",
      "",
      "### History",
      "",
      "Moved into the street in 2021.",
      "",
      "## Hobbies",
      "",
      "- Builds wooden kayaks.",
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
  expect(envelope.result.data["unmappedHeadings"]).toEqual([
    "Relationship Profile > History",
    "Hobbies",
  ]);
  expect(envelope.result.data["unmappedText"]).toEqual([
    { section: "(preamble)", text: "# Morgan" },
    {
      section: "Relationship Profile > History",
      text: "Moved into the street in 2021.",
    },
    {
      section: "Hobbies",
      text: "- Builds wooden kayaks.",
    },
  ]);
});

test("F4: filing plan reports unmapped front matter properties, dropped tags and unborrowed updated dates", () => {
  const folder = wikiFixture({
    "wiki/inbox/morgan.md": [
      "---",
      'title: "Morgan"',
      "type: person",
      "status: active",
      "updated: 2026-08-06",
      'summary: "Invented neighbour."',
      "person_id: person_morgan",
      "relationship_type: neighbour",
      "last_verified: 2026-03-26",
      "tags: [home, misc]",
      "sources:",
      "  - qmd://vault/context/people/morgan.md",
      "---",
      "",
      "# Morgan",
      "",
      "## Relationship Profile",
      "",
      "Morgan is an invented neighbour.",
      "",
    ].join("\n"),
    "wiki/inbox/borrowed.md": [
      "---",
      'title: "Taylor"',
      "type: person",
      "status: active",
      "updated: 2026-08-06",
      'summary: "Invented colleague."',
      "person_id: person_taylor",
      "relationship_type: colleague",
      "sources:",
      "  - qmd://vault/context/people/taylor.md",
      "---",
      "",
      "# Taylor",
      "",
      "## Relationship Profile",
      "",
      "Taylor is an invented colleague.",
      "",
      "## Nathan told us",
      "",
      "- Works on the coastal survey.",
      "",
    ].join("\n"),
  });

  const noClaims = wiki(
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
  expect(noClaims.exitCode).toBe(0);
  expect(noClaims.envelope.result.data["unmappedProperties"]).toEqual([
    { key: "type", value: "person" },
    { key: "updated", value: "2026-08-06" },
    { key: "relationship_type", value: "neighbour" },
    { key: "last_verified", value: "2026-03-26" },
    { key: "tags", value: "misc" },
  ]);

  const withClaim = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/borrowed.md",
    "--family",
    "person",
    "--title",
    "Taylor Brooks",
  );
  expect(withClaim.exitCode).toBe(0);
  expect(withClaim.envelope.result.data["unmappedProperties"]).toEqual([
    { key: "type", value: "person" },
    { key: "relationship_type", value: "colleague" },
  ]);
});

test("F5: filing plan keeps indented sub-bullets with their parent claim, and the record checks read each sub-bullet as its own claim", () => {
  const folder = wikiFixture({
    "wiki/inbox/morgan.md": [
      "---",
      'title: "Morgan"',
      "type: person",
      "status: active",
      "updated: 2026-08-06",
      'summary: "Invented neighbour."',
      "person_id: person_morgan",
      "sources:",
      "  - qmd://vault/context/people/morgan.md",
      "---",
      "",
      "# Morgan",
      "",
      "## Relationship Profile",
      "",
      "Morgan is an invented neighbour.",
      "",
      "## Nathan told us",
      "",
      "- Enjoys weekend rowing:",
      "  - Prefers early starts.",
      "  - Brings a thermos of tea.",
      "- Helps look after the garden:",
      "  - Waters the herbs.",
      "  - Collects parcels.",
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
  const data = envelope.result.data;
  const recordText = String(data["record"]);
  expect(recordText).toContain(
    [
      "## Current relationship context",
      "",
      "- As of 2026-08-06, Nathan's report: Enjoys weekend rowing:",
      "  - Prefers early starts.",
      "  - Brings a thermos of tea. ([playground note](../../../my-second-brain-playground/people/morgan.md))",
      "- As of 2026-08-06, Nathan's report: Helps look after the garden:",
      "  - Waters the herbs.",
      "  - Collects parcels. ([playground note](../../../my-second-brain-playground/people/morgan.md))",
    ].join("\n"),
  );
  expect(readList(data["borrowedDates"], "data.borrowedDates").length).toBe(2);
  const findingLine = (f: Record<string, unknown>, p: string) =>
    `${readString(f["kind"], `${p}.kind`)}: ${readString(f["detail"], `${p}.detail`)}`;
  expect(
    readRecordArray(data["findings"], "data.findings", findingLine),
  ).toEqual([
    "too-many-relationship-claims: 6 claims, limit 3",
    "relationship-claim-without-link: - As of 2026-08-06, Nathan's report: Enjoys weekend rowing:",
    "relationship-claim-without-date: - Prefers early starts.",
    "relationship-claim-without-provenance-label: - Prefers early starts.",
    "relationship-claim-without-link: - Prefers early starts.",
    "relationship-claim-without-date: - Brings a thermos of tea. ([playground note](../../../my-se",
    "relationship-claim-without-provenance-label: - Brings a thermos of tea. ([playground note](../../../my-se",
    "relationship-claim-without-link: - As of 2026-08-06, Nathan's report: Helps look after the ga",
    "relationship-claim-without-date: - Waters the herbs.",
    "relationship-claim-without-provenance-label: - Waters the herbs.",
    "relationship-claim-without-link: - Waters the herbs.",
    "relationship-claim-without-date: - Collects parcels. ([playground note](../../../my-second-br",
    "relationship-claim-without-provenance-label: - Collects parcels. ([playground note](../../../my-second-br",
  ]);
});

test("F6: filing plan normalizes --record and refuses path traversal outside wiki/inbox/", () => {
  const folder = wikiFixture({
    "wiki/inbox/.gitkeep": "",
    "outside.md": [
      "---",
      'title: "Secret Note"',
      "sources:",
      "  - qmd://vault/context/people/secret.md",
      "---",
      "",
      "# Secret Note",
      "",
    ].join("\n"),
  });

  const escaped = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/../../outside.md",
    "--family",
    "person",
  );
  expect([escaped.exitCode, escaped.envelope.result.outcome]).toEqual([
    3,
    "refused",
  ]);
  expect(escaped.envelope.message).toContain("wiki/inbox/");
});

test("F7: filing plan reports targetExists and duplicate groups the planned record would join", () => {
  const inboxNote = [
    "---",
    'title: "Morgan"',
    "type: person",
    "status: active",
    "updated: 2026-08-06",
    'summary: "Invented neighbour."',
    "person_id: person_morgan",
    "sources:",
    "  - qmd://vault/context/people/morgan.md",
    "---",
    "",
    "# Morgan",
    "",
    "## Relationship Profile",
    "",
    "Morgan is an invented neighbour.",
    "",
  ].join("\n");

  const existingTargetFolder = wikiFixture({
    "wiki/inbox/morgan.md": inboxNote,
    "wiki/people/morgan-reid.md": [
      "---",
      'title: "Morgan Reid"',
      "family: person",
      "tags: [vault-pilot]",
      "record_id: person_morgan",
      'summary: "Already filed."',
      "---",
      "",
      "# Morgan Reid",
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

  const existingTarget = wiki(
    "filing",
    "plan",
    "--wiki",
    existingTargetFolder,
    "--record",
    "wiki/inbox/morgan.md",
    "--family",
    "person",
    "--title",
    "Morgan Reid",
  );
  expect(existingTarget.exitCode).toBe(0);
  expect(existingTarget.envelope.result.data["targetExists"]).toBe(true);
  expect(existingTarget.envelope.result.data["duplicates"]).toEqual([]);
  expect(existingTarget.envelope.message).toContain(
    "The target already exists.",
  );

  const duplicateFolder = wikiFixture({
    "wiki/inbox/morgan.md": inboxNote,
    "wiki/people/m-reid.md": [
      "---",
      'title: "M Reid"',
      "family: person",
      "tags: [vault-pilot]",
      "record_id: person_morgan",
      'aliases: ["Morgan"]',
      'summary: "Existing record under another filename."',
      "---",
      "",
      "# M Reid",
      "",
      "## Context",
      "",
      "Existing record.",
      "",
      "## Evidence",
      "",
      "- [note](../../evidence/a.txt)",
      "",
    ].join("\n"),
  });

  const duplicatePlan = wiki(
    "filing",
    "plan",
    "--wiki",
    duplicateFolder,
    "--record",
    "wiki/inbox/morgan.md",
    "--family",
    "person",
    "--title",
    "Morgan Reid",
  );
  expect(duplicatePlan.exitCode).toBe(0);
  expect(duplicatePlan.envelope.result.data["targetExists"]).toBe(false);
  expect(duplicatePlan.envelope.result.data["duplicates"]).toEqual([
    {
      kind: "record-id",
      family: null,
      value: "person_morgan",
      paths: ["wiki/people/m-reid.md", "wiki/people/morgan-reid.md"],
    },
    {
      kind: "alias",
      family: "person",
      value: "morgan",
      paths: ["wiki/people/m-reid.md", "wiki/people/morgan-reid.md"],
    },
  ]);
  expect(duplicatePlan.envelope.message).toContain("duplicate");
});
