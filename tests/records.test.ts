import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  readNullableString,
  readRecordArray,
  readString,
  readStringArray,
} from "./support/json.ts";
import {
  envelopeData,
  fingerprint,
  record,
  wikiFixture,
  wiki,
} from "./support/wiki.ts";

const ledger = (sources: Record<string, unknown>) =>
  JSON.stringify({ sources });
const stopSource = {
  origin: { kind: "manual", locator: "gmail-message:abc123" },
  content_sha256: "f00d",
  pages: ["wiki/projects/stop.md"],
};

const people = {
  "wiki/index.md": "# Index\n",
  "wiki/people/alex.md": record("person", "Alex River", "alex", ["Alex"]),
  "wiki/people/alex-r.md": record("person", "Alexander River", "alex-2", [
    "alex  river",
  ]),
  "wiki/projects/stop.md": record("project", "Holbrook stop", "trip-1"),
  "wiki/projects/stop-copy.md": record("project", "Holbrook  Stop", "trip-1"),
  "wiki/products/alex.md": record("product", "Alex River", "lamp-1"),
  "wiki/meta/ledgers/source-ledger.json": ledger({ s: stopSource }),
  "wiki/meta/ledgers/claim-ledger.json": JSON.stringify({ claims: {} }),
};

function duplicates(folder: string): string[] {
  const data = envelopeData(
    wiki("duplicates", "check", "--wiki", folder).envelope,
  );
  return readRecordArray(data["duplicates"], "data.duplicates", (d, path) => {
    const family = readNullableString(d["family"], `${path}.family`);
    const paths = readStringArray(d["paths"], `${path}.paths`);
    return `${readString(d["kind"], `${path}.kind`)} ${family ?? "-"} "${readString(d["value"], `${path}.value`)}": ${paths.join(",")}`;
  }).sort();
}

test("duplicates check groups a shared record ID, title or alias, and keeps families apart", () => {
  const folder = wikiFixture(people);
  const before = fingerprint(folder);
  expect(duplicates(folder)).toEqual([
    'alias person "alex river": wiki/people/alex-r.md,wiki/people/alex.md',
    'record-id - "trip-1": wiki/projects/stop-copy.md,wiki/projects/stop.md',
    'title project "holbrook stop": wiki/projects/stop-copy.md,wiki/projects/stop.md',
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("duplicates check ignores blank names and unrelated folders, and reads IDs and accents as written", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "wiki/people/blank-a.md": record("person", "Ana", "p1", [""]),
    "wiki/people/blank-b.md": record("person", "Ben", "p2", ["  "]),
    "wiki/concepts/overview.md": record(null, "Overview", "c1"),
    "wiki/sources/overview.md": record(null, "Overview", "s1"),
    "wiki/products/zero-a.md": record("product", "Kettle", "0042"),
    "wiki/products/zero-b.md": record("product", "Toaster", '"0042"'),
    "wiki/products/zero-c.md": record("product", "Lamp", "42"),
    "wiki/people/jose-a.md": record("person", "Jos\u00e9", "p3"),
    "wiki/people/jose-b.md": record("person", "Jose\u0301", "p4"),
  });
  expect(duplicates(folder)).toEqual([
    'record-id - "0042": wiki/products/zero-a.md,wiki/products/zero-b.md',
    'title person "jos\u00e9": wiki/people/jose-a.md,wiki/people/jose-b.md',
  ]);
});

function find(folder: string, query: string): string {
  const data = envelopeData(
    wiki("find", "record", "--wiki", folder, "--query", query).envelope,
  );
  const matches = readRecordArray(
    data["matches"],
    "data.matches",
    (m, path) =>
      `${readString(m["path"], `${path}.path`)}:${readStringArray(m["matchedOn"], `${path}.matchedOn`).join("+")}`,
  );
  return `${String(data["answer"])} ${matches.join(" ")}`.trim();
}

function filed(folder: string, query: string) {
  const result = wiki(
    "find",
    "record",
    "--wiki",
    folder,
    "--query",
    query,
    "--filed-only",
  );
  expect(result.exitCode).toBe(0);
  return envelopeData(result.envelope);
}

test("filed-only finds the new filed record while its inbox copy remains an exact match", () => {
  const folder = wikiFixture({
    "wiki/inbox/nested/alex.md": record("person", "Alex", "draft-alex"),
    "wiki/people/alex-copy.md": record("person", "Alex Stone", "filed-alex-2"),
    "wiki/inbox-only/alex.md": record("person", "Alex Orchard", "other-alex"),
  });
  expect(find(folder, "Alex")).toBe("one wiki/inbox/nested/alex.md:title");
  expect(filed(folder, "filed-alex")["answer"]).toBe("none");
  writeFileSync(
    join(folder, "wiki/people/alex.md"),
    record("person", "Alex River", "filed-alex"),
  );
  const before = fingerprint(folder);
  expect(find(folder, "Alex")).toBe("one wiki/inbox/nested/alex.md:title");
  expect(filed(folder, "Alex")).toEqual({
    query: "Alex",
    answer: "several",
    matches: [
      { path: "wiki/inbox-only/alex.md", matchedOn: ["partial-name"] },
      { path: "wiki/people/alex-copy.md", matchedOn: ["partial-name"] },
      { path: "wiki/people/alex.md", matchedOn: ["partial-name"] },
    ],
    missingNotes: [],
    sourceLedger: "missing",
  });
  expect(filed(folder, "draft-alex")["answer"]).toBe("none");
  expect(filed(folder, "filed-alex")["matches"]).toEqual([
    { path: "wiki/people/alex.md", matchedOn: ["record-id"] },
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("filed-only keeps filed exact matches ahead of partial names without requiring a source ledger", () => {
  const folder = wikiFixture({
    "wiki/inbox/alex.md": record("person", "Alex River", "draft-alex"),
    "wiki/people/alex.md": record("person", "Alex River", "filed-alex", [
      "Lex",
    ]),
    "wiki/archive/alex.md": record("person", "Alex River Junior", "older-alex"),
  });
  expect(filed(folder, "Alex River")["matches"]).toEqual([
    { path: "wiki/people/alex.md", matchedOn: ["title"] },
  ]);
  expect(filed(folder, "Lex")["matches"]).toEqual([
    { path: "wiki/people/alex.md", matchedOn: ["alias"] },
  ]);
  expect(filed(folder, "Junior")["matches"]).toEqual([
    { path: "wiki/archive/alex.md", matchedOn: ["partial-name"] },
  ]);
});

test("filed-only filters source paths while reporting missing filed notes", () => {
  const folder = wikiFixture({
    ...people,
    "wiki/inbox/stop.md": record("project", "Stop draft", "stop-draft"),
    "wiki/meta/ledgers/source-ledger.json": ledger({
      s: {
        ...stopSource,
        pages: [
          "wiki/inbox/stop.md",
          "wiki/inbox/gone.md",
          "wiki/projects/stop.md",
          "wiki/projects/gone.md",
        ],
      },
    }),
  });
  expect(filed(folder, "abc123")).toEqual({
    query: "abc123",
    answer: "one",
    matches: [{ path: "wiki/projects/stop.md", matchedOn: ["source"] }],
    missingNotes: ["wiki/projects/gone.md"],
    sourceLedger: "read",
  });
  expect(find(folder, "abc123")).toBe(
    "several wiki/inbox/stop.md:source wiki/projects/stop.md:source",
  );
});

test("filed-only returns none for an inbox-only source and survives a broken ledger", () => {
  const inboxOnly = wikiFixture({
    "wiki/inbox/alex.md": record("person", "Alex", "draft-alex"),
    "wiki/meta/ledgers/source-ledger.json": ledger({
      s: { ...stopSource, pages: ["wiki/inbox/alex.md"] },
    }),
    "wiki/meta/ledgers/claim-ledger.json": JSON.stringify({ claims: {} }),
  });
  expect(filed(inboxOnly, "abc123")).toEqual({
    query: "abc123",
    answer: "none",
    matches: [],
    missingNotes: [],
    sourceLedger: "read",
  });
  const broken = wikiFixture({
    ...people,
    "wiki/inbox/alex.md": record("person", "Alex", "draft-alex"),
    "wiki/meta/ledgers/source-ledger.json": "{not json",
  });
  expect(filed(broken, "Alex")["matches"]).toEqual([
    { path: "wiki/people/alex.md", matchedOn: ["alias"] },
  ]);
  expect(filed(broken, "Alex")["sourceLedger"]).toBe("invalid");
});

test("filed-only leaves out an inbox product card until a filed copy exists", () => {
  const inboxCard = "wiki/inbox/copper-whirler.md";
  const filedCard = "wiki/products/copper-whirler.md";
  const folder = wikiFixture({
    [inboxCard]: record("product", "Copper Whirler", "draft-whirler"),
  });
  expect(find(folder, "Copper Whirler")).toBe(`one ${inboxCard}:title`);
  expect(filed(folder, "Copper Whirler")).toMatchObject({
    answer: "none",
    matches: [],
  });
  mkdirSync(join(folder, "wiki/products"));
  writeFileSync(
    join(folder, filedCard),
    record("product", "Copper Whirler", "PR-WHIRLER"),
  );
  const before = fingerprint(folder);
  expect(find(folder, "Copper Whirler")).toBe(
    `several ${inboxCard}:title ${filedCard}:title`,
  );
  expect(filed(folder, "Copper Whirler")).toMatchObject({
    answer: "one",
    matches: [{ path: filedCard, matchedOn: ["title"] }],
  });
  expect(fingerprint(folder)).toBe(before);
});

test("find record answers one, several or none, and says what matched", () => {
  const folder = wikiFixture(people);
  expect(find(folder, "lamp-1")).toBe("one wiki/products/alex.md:record-id");
  expect(find(folder, "abc123")).toBe("one wiki/projects/stop.md:source");
  expect(find(folder, "f00d")).toBe("one wiki/projects/stop.md:source");
  expect(find(folder, "Alex")).toBe("one wiki/people/alex.md:alias");
  expect(find(folder, "ALEX RIVER")).toBe(
    "several wiki/people/alex-r.md:alias wiki/people/alex.md:title wiki/products/alex.md:title",
  );
  expect(find(folder, "alexander")).toBe(
    "one wiki/people/alex-r.md:partial-name",
  );
  expect(find(folder, "nobody")).toBe("none");
  expect(find(folder, "   ")).toBe("none");
  expect(find(folder, "123")).toBe("none");
});

test("find record reports a note the source ledger names that no longer exists and survives a broken ledger", () => {
  const gone = wikiFixture({
    ...people,
    "wiki/meta/ledgers/source-ledger.json": ledger({
      s: { ...stopSource, pages: ["wiki/projects/gone.md"] },
    }),
  });
  const data = envelopeData(
    wiki("find", "record", "--wiki", gone, "--query", "abc123").envelope,
  );
  expect([
    data["answer"],
    data["matches"],
    data["missingNotes"],
    data["sourceLedger"],
  ]).toEqual(["none", [], ["wiki/projects/gone.md"], "read"]);
  const broken = wikiFixture({
    ...people,
    "wiki/meta/ledgers/source-ledger.json": "{not json",
  });
  const { exitCode, envelope } = wiki(
    "find",
    "record",
    "--wiki",
    broken,
    "--query",
    "Alex",
  );
  const brokenData = envelopeData(envelope);
  expect([exitCode, brokenData["answer"], brokenData["sourceLedger"]]).toEqual([
    0,
    "one",
    "invalid",
  ]);
});
