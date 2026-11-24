import { expect, test } from "bun:test";
import {
  envelopeData,
  fingerprint,
  record,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

const sourcePath = "playground/people/robin.md";
const citation = "../../playground/people/robin.md";

function card(
  personId: string | null,
  line = "Robin rows at the club.",
): string {
  return [
    "---",
    'title: "Robin"',
    "type: person",
    "status: active",
    "updated: 2026-08-06",
    ...(personId === null ? [] : [`person_id: ${personId}`]),
    "sources:",
    "  - qmd://vault/context/people/robin.md",
    "---",
    "",
    "# Robin",
    "",
    "## Nathan told us",
    "",
    `- ${line}`,
    "",
  ].join("\n");
}

function filedRecord(
  title: string,
  recordId: string,
  cites: readonly string[],
): string {
  const links = cites
    .map((target) => `- Filed from the [playground note](${target}).`)
    .join("\n");
  return `${record("person", title, recordId)}\n## Evidence\n\n${links}\n`;
}

const ledger = (pages: readonly string[], sha256: string) =>
  JSON.stringify({
    sources: {
      "source-robin": {
        title: "Robin card",
        origin: { kind: "manual", locator: "playground:people/robin" },
        content_sha256: sha256,
        pages,
      },
    },
  });

const sha256Of = (text: string) =>
  new Bun.CryptoHasher("sha256").update(text).digest("hex");

function plan(files: Record<string, string>, inboxPath: string) {
  const folder = wikiFixture({ "wiki/index.md": "# Index\n", ...files });
  const before = fingerprint(folder);
  const run = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    inboxPath,
    "--family",
    "person",
  );
  return {
    ...run,
    unchanged: fingerprint(folder) === before,
  };
}

function planned(files: Record<string, string>, inboxPath: string) {
  const run = plan(files, inboxPath);
  return {
    ...run,
    data: envelopeData(run.envelope),
  };
}

const filedRobin = {
  [sourcePath]: card("person_robin"),
  "wiki/people/robin-vance.md": filedRecord("Robin Vance", "person_robin", [
    citation,
  ]),
};

test("a byte-identical copy of a cited source is already filed: the plan names the record, the citation and zero edits", () => {
  const run = planned(
    { ...filedRobin, "wiki/inbox/robin.md": card("person_robin") },
    "wiki/inbox/robin.md",
  );

  expect(run.exitCode).toBe(0);
  expect(run.unchanged).toBe(true);
  expect(run.data["targetPath"]).toBe("wiki/people/robin-vance.md");
  expect(run.data["targetExists"]).toBe(true);
  expect(run.data["targetFrom"]).toBe("record ID");
  expect(run.data["duplicates"]).toEqual([]);
  expect(run.data["filedSource"]).toEqual({
    recordPath: "wiki/people/robin-vance.md",
    contentSha256: sha256Of(card("person_robin")),
    matchedBy: ["cited source", "record ID"],
    citations: [citation],
    ledgerSources: [],
  });
  expect(run.envelope.message).toContain(
    "Already filed as wiki/people/robin-vance.md",
  );
  expect(run.envelope.message).toContain("zero edits");
});

test("a renamed copy of a cited source is still recognised as the same filed source", () => {
  const run = planned(
    { ...filedRobin, "wiki/inbox/copy of robin (2).md": card("person_robin") },
    "wiki/inbox/copy of robin (2).md",
  );

  expect(run.exitCode).toBe(0);
  expect(run.unchanged).toBe(true);
  expect(run.data["targetPath"]).toBe("wiki/people/robin-vance.md");
  expect(run.data["filedSource"]).toMatchObject({
    recordPath: "wiki/people/robin-vance.md",
    matchedBy: ["cited source", "record ID"],
    citations: [citation],
  });
  expect(run.envelope.message).toContain("zero edits");
});

test("a person ID that matches a filed record with a different title targets that record, not a path from the title", () => {
  const run = planned(
    {
      "wiki/people/robin-vance.md": filedRecord(
        "Robin Vance",
        "person_robin",
        [],
      ),
      "wiki/inbox/robin.md": card("person_robin"),
    },
    "wiki/inbox/robin.md",
  );

  expect(run.exitCode).toBe(0);
  expect(run.unchanged).toBe(true);
  expect(run.data["targetPath"]).toBe("wiki/people/robin-vance.md");
  expect(run.data["targetExists"]).toBe(true);
  expect(run.data["targetFrom"]).toBe("record ID");
  expect(run.data["filedSource"]).toBeNull();
  expect(run.data["duplicates"]).toEqual([]);
});

test("a source ledger fingerprint that lists a filed record marks the note as already filed", () => {
  const run = planned(
    {
      "wiki/people/robin-vance.md": filedRecord(
        "Robin Vance",
        "person_robin",
        [],
      ),
      "wiki/meta/ledgers/source-ledger.json": ledger(
        ["wiki/people/robin-vance.md"],
        sha256Of(card(null)),
      ),
      "wiki/meta/ledgers/claim-ledger.json": JSON.stringify({ claims: {} }),
      "wiki/inbox/robin-card.md": card(null),
    },
    "wiki/inbox/robin-card.md",
  );

  expect(run.exitCode).toBe(0);
  expect(run.unchanged).toBe(true);
  expect(run.data["targetPath"]).toBe("wiki/people/robin-vance.md");
  expect(run.data["targetFrom"]).toBe("filed source");
  expect(run.data["filedSource"]).toEqual({
    recordPath: "wiki/people/robin-vance.md",
    contentSha256: sha256Of(card(null)),
    matchedBy: ["source ledger"],
    citations: [],
    ledgerSources: ["source-robin"],
  });
  expect(run.envelope.message).toContain("zero edits");
});

test("a copy with one changed word is not already filed, and its person ID still targets the filed record", () => {
  const run = planned(
    {
      ...filedRobin,
      "wiki/inbox/robin.md": card("person_robin", "Robin rows at the lake."),
    },
    "wiki/inbox/robin.md",
  );

  expect(run.exitCode).toBe(0);
  expect(run.unchanged).toBe(true);
  expect(run.data["filedSource"]).toBeNull();
  expect(run.data["targetPath"]).toBe("wiki/people/robin-vance.md");
  expect(run.data["targetFrom"]).toBe("record ID");
  expect(run.envelope.message).not.toContain("Already filed");
});

test("a copy whose line endings differ is not already filed: content is compared byte for byte", () => {
  const run = planned(
    {
      ...filedRobin,
      "wiki/inbox/robin.md": card("person_robin").replaceAll("\n", "\r\n"),
    },
    "wiki/inbox/robin.md",
  );

  expect(run.exitCode).toBe(0);
  expect(run.data["filedSource"]).toBeNull();
  expect(run.data["targetPath"]).toBe("wiki/people/robin-vance.md");
});

test("a note with no matching ID or content keeps its title path and reports no filed source", () => {
  const run = planned(
    { ...filedRobin, "wiki/inbox/sam.md": card("person_sam", "Sam sails.") },
    "wiki/inbox/sam.md",
  );

  expect(run.exitCode).toBe(0);
  expect(run.data["targetPath"]).toBe("wiki/people/robin.md");
  expect(run.data["targetFrom"]).toBe("title");
  expect(run.data["filedSource"]).toBeNull();
});

const twoRecordCases: readonly {
  readonly name: string;
  readonly files: Record<string, string>;
  readonly named: readonly string[];
}[] = [
  {
    name: "content cited by one record, person ID owned by another",
    files: {
      ...filedRobin,
      "wiki/people/sam.md": filedRecord("Sam Lee", "person_sam", []),
      "wiki/inbox/robin.md": card("person_sam"),
      [sourcePath]: card("person_sam"),
    },
    named: [
      "wiki/people/robin-vance.md (cited source)",
      "wiki/people/sam.md (record ID)",
    ],
  },
  {
    name: "the same source cited by two records",
    files: {
      [sourcePath]: card(null),
      "wiki/people/robin-vance.md": filedRecord("Robin Vance", "person_a", [
        citation,
      ]),
      "wiki/people/robin-v.md": filedRecord("Robin V", "person_b", [citation]),
      "wiki/inbox/robin.md": card(null),
    },
    named: [
      "wiki/people/robin-v.md (cited source)",
      "wiki/people/robin-vance.md (cited source)",
    ],
  },
  {
    name: "citation and source ledger naming different records",
    files: {
      ...filedRobin,
      [sourcePath]: card(null),
      "wiki/people/robin-v.md": filedRecord("Robin V", "person_b", []),
      "wiki/meta/ledgers/source-ledger.json": ledger(
        ["wiki/people/robin-v.md"],
        sha256Of(card(null)),
      ),
      "wiki/meta/ledgers/claim-ledger.json": JSON.stringify({ claims: {} }),
      "wiki/inbox/robin.md": card(null),
    },
    named: [
      "wiki/people/robin-v.md (source ledger)",
      "wiki/people/robin-vance.md (cited source)",
    ],
  },
];

test("evidence that points at two different filed records is refused and proposes nothing", () => {
  expect(twoRecordCases).toHaveLength(3);
  const outcomes = twoRecordCases.map((entry) => {
    const run = plan(entry.files, "wiki/inbox/robin.md");
    return {
      name: entry.name,
      exitCode: run.exitCode,
      unchanged: run.unchanged,
      namesEach: entry.named.every((part) =>
        run.envelope.message.includes(part),
      ),
      proposesNothing: run.envelope.result.data === null,
    };
  });
  expect(outcomes).toEqual(
    twoRecordCases.map((entry) => ({
      name: entry.name,
      exitCode: 3,
      unchanged: true,
      namesEach: true,
      proposesNothing: true,
    })),
  );
});

const playground = "../../playground/people";

function citingRecord(title: string, recordId: string, body: string): string {
  return `${record("person", title, recordId)}\n## Evidence\n\n${body}\n`;
}

const citedCases: readonly {
  readonly name: string;
  readonly source: string;
  readonly body: string;
}[] = [
  {
    name: "an angle-bracket destination with a space",
    source: "playground/people/robin vance.md",
    body: `- Filed from the [playground note](<${playground}/robin vance.md>).`,
  },
  {
    name: "a destination with a link title",
    source: sourcePath,
    body: `- Filed from the [playground note](${citation} "Robin card").`,
  },
  {
    name: "balanced parentheses in the file name",
    source: "playground/people/robin_(2).md",
    body: `- Filed from the [playground note](${playground}/robin_(2).md).`,
  },
  {
    name: "percent-encoded segments and an anchor",
    source: "playground/people/robin #1.md",
    body: `- Filed from the [playground note](${playground}/robin%20%231.md#card).`,
  },
  {
    name: "a reference-style link",
    source: sourcePath,
    body: `- Filed from the [playground note][src].\n\n[src]: ${citation}`,
  },
];

test.each(citedCases)(
  "a citation written as $name is read as the renderer reads it, so the copy is already filed",
  ({ source, body }) => {
    const run = planned(
      {
        [source]: card(null),
        "wiki/people/robin-vance.md": citingRecord(
          "Robin Vance",
          "person_robin",
          body,
        ),
        "wiki/inbox/robin.md": card(null),
      },
      "wiki/inbox/robin.md",
    );

    expect(run.exitCode).toBe(0);
    expect(run.unchanged).toBe(true);
    expect(run.data["targetPath"]).toBe("wiki/people/robin-vance.md");
    expect(run.data["filedSource"]).toMatchObject({
      recordPath: "wiki/people/robin-vance.md",
      matchedBy: ["cited source"],
    });
  },
);

const notCitedCases: readonly {
  readonly name: string;
  readonly files: Record<string, string>;
}[] = [
  {
    name: "a link inside a fenced code block",
    files: {
      [sourcePath]: card(null),
      "wiki/people/robin-vance.md": citingRecord(
        "Robin Vance",
        "person_robin",
        `\`\`\`\n[playground note](${citation})\n\`\`\``,
      ),
    },
  },
  {
    name: "a filed record citing the inbox note being planned",
    files: {
      "wiki/people/sam.md": filedRecord("Sam Lee", "person_sam", [
        "../inbox/robin.md",
      ]),
    },
  },
];

test.each(notCitedCases)(
  "$name is not a citation, so the note is not filed and nothing conflicts",
  ({ files }) => {
    const run = planned(
      { ...files, "wiki/inbox/robin.md": card(null) },
      "wiki/inbox/robin.md",
    );

    expect(run.exitCode).toBe(0);
    expect(run.unchanged).toBe(true);
    expect(run.data["filedSource"]).toBeNull();
    expect(run.data["targetFrom"]).toBe("title");
  },
);

test("a filed record citing another inbox copy is ignored, so the record citing the real source owns the note", () => {
  const run = planned(
    {
      [sourcePath]: card(null),
      "wiki/people/robin-vance.md": filedRecord("Robin Vance", "person_a", [
        citation,
      ]),
      "wiki/people/sam.md": filedRecord("Sam Lee", "person_sam", [
        "../inbox/robin%20copy.md",
      ]),
      "wiki/inbox/robin copy.md": card(null),
      "wiki/inbox/robin.md": card(null),
    },
    "wiki/inbox/robin.md",
  );

  expect(run.exitCode).toBe(0);
  expect(run.data["targetPath"]).toBe("wiki/people/robin-vance.md");
  expect(run.data["filedSource"]).toMatchObject({
    recordPath: "wiki/people/robin-vance.md",
    citations: [citation],
  });
});

const claimLedgerCases: readonly {
  readonly name: string;
  readonly claimLedger: Record<string, string>;
}[] = [
  { name: "no claim ledger", claimLedger: {} },
  {
    name: "a claim ledger that is not valid JSON",
    claimLedger: { "wiki/meta/ledgers/claim-ledger.json": "{ not json" },
  },
];

test.each(claimLedgerCases)(
  "a source ledger fingerprint still marks the note filed with $name",
  ({ claimLedger }) => {
    const run = planned(
      {
        "wiki/people/robin-vance.md": filedRecord(
          "Robin Vance",
          "person_robin",
          [],
        ),
        "wiki/meta/ledgers/source-ledger.json": ledger(
          ["wiki/people/robin-vance.md"],
          sha256Of(card(null)),
        ),
        ...claimLedger,
        "wiki/inbox/robin-card.md": card(null),
      },
      "wiki/inbox/robin-card.md",
    );

    expect(run.exitCode).toBe(0);
    expect(run.data["targetPath"]).toBe("wiki/people/robin-vance.md");
    expect(run.data["filedSource"]).toMatchObject({
      matchedBy: ["source ledger"],
      ledgerSources: ["source-robin"],
    });
  },
);
