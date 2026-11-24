import { expect, test } from "bun:test";
import { contractFor, runInProcess } from "agent-cli-kernel";
import { filingCommandsFor } from "../src/filing/plan.ts";
import { readRecord } from "./support/json.ts";
import { envelopeData, wiki, wikiFixture } from "./support/wiki.ts";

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
  const recordText = String(envelopeData(envelope)["record"]);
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
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Melbourne",
  }).format(new Date());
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
  const recordText = String(envelopeData(envelope)["record"]);
  const expectedProvenance = provenanceText.replace(
    "](../../my-second-brain-vault-spike/",
    "](../../../my-second-brain-vault-spike/",
  );
  expect(recordText).toContain(
    `## Evidence\n\n${expectedProvenance}\n\n- Filed on ${today} from the [playground note](../../../my-second-brain-playground/people/morgan.md).`,
  );
});

test("filing plan preserves bullet continuation lines and free prose verbatim, lists unmapped text, and the record checks find no link on the first line", () => {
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
      "Preamble line before any heading.",
      "",
      "## Relationship Profile",
      "",
      "Morgan is an invented neighbour next door.",
      "",
      "## Nathan told us",
      "",
      "Free-standing context sentence under Nathan told us.",
      "",
      "- First line of a wrapped report",
      "  second line kept on its own line.",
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
  const data = envelopeData(envelope);
  const recordText = String(data["record"]);
  expect(recordText).toContain(
    [
      "## Current relationship context",
      "",
      "Free-standing context sentence under Nathan told us.",
      "",
      "- As of 2026-08-06, Nathan's report: First line of a wrapped report",
      "  second line kept on its own line. ([playground note](../../../my-second-brain-playground/people/morgan.md))",
    ].join("\n"),
  );
  expect(data["unmappedText"]).toEqual([
    {
      section: "(preamble)",
      text: "# Morgan\n\nPreamble line before any heading.",
    },
  ]);
  expect(data["findings"]).toEqual([
    {
      path: "wiki/people/morgan-reid.md",
      kind: "relationship-claim-without-link",
      detail: "- As of 2026-08-06, Nathan's report: First line of a wrapped",
    },
  ]);
});

test("filing plan appends mapped sections in source order instead of overwriting earlier content", () => {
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
      "### Relationship",
      "",
      "First paragraph from Relationship Profile.",
      "",
      "## Context",
      "",
      "Second paragraph from Context.",
      "",
      "## Provenance",
      "",
      "First provenance note.",
      "",
      "## Provenance",
      "",
      "Second provenance note.",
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
  const recordText = String(envelopeData(envelope)["record"]);
  expect(recordText).toContain(
    [
      "## Context",
      "",
      "First paragraph from Relationship Profile.",
      "",
      "Second paragraph from Context.",
    ].join("\n"),
  );
  expect(recordText).toContain(
    [
      "## Evidence",
      "",
      "First provenance note.",
      "",
      "Second provenance note.",
    ].join("\n"),
  );
});

test("filing plan stamps created, updated and Filed on with the Australia/Melbourne date", async () => {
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
    ].join("\n"),
  });

  const contract = contractFor({
    cli: "wiki-personal",
    commands: filingCommandsFor(() => new Date("2026-11-22T23:30:00Z")),
  });
  const ran = await runInProcess(contract)([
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
  ]);
  if (ran.kind !== "envelope")
    throw new Error(`Expected envelope, got ${ran.kind}.`);
  const data = readRecord(ran.envelope.result.data, "envelope.result.data");
  const recordText = String(data["record"]);
  expect(recordText).toContain('created: "2026-11-23"');
  expect(recordText).toContain('updated: "2026-11-23"');
  expect(recordText).toContain(
    "- Filed on 2026-11-23 from the [playground note](../../../my-second-brain-playground/people/morgan.md).",
  );
});
