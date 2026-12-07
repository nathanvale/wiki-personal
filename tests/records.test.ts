import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  readObjectArray,
  readRecordArray,
  readString,
  readStringArray,
} from "./support/json.ts";
import {
  envelopeData,
  fingerprint,
  record,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

const people = {
  "wiki/index.md": "# Index\n",
  "wiki/people/alex.md": record("person", "Alex River", "alex", ["Alex"]),
  "wiki/people/alex-r.md": record("person", "Alexander River", "alex-2", [
    "alex  river",
  ]),
  "wiki/projects/stop.md": record("project", "Holbrook stop", "trip-1"),
  "wiki/projects/stop-copy.md": record("project", "Holbrook  Stop", "trip-1"),
  "wiki/products/alex.md": record("product", "Alex River", "lamp-1"),
};

function duplicateFindings(folder: string): string[] {
  const data = envelopeData(wiki("family", "check", "--wiki", folder).envelope);
  return readObjectArray(data["findings"], "data.findings", (f, path) => ({
    path: readString(f["path"], `${path}.path`),
    kind: readString(f["kind"], `${path}.kind`),
    detail: readString(f["detail"], `${path}.detail`),
  }))
    .filter((f) => f.kind.startsWith("duplicate-"))
    .map((f) => `${f.path} ${f.kind}: ${f.detail}`)
    .sort();
}

test("family check flags a shared record ID, title or alias, keeps families apart, and skips inbox notes", () => {
  const folder = wikiFixture({
    ...people,
    "wiki/inbox/alex.md": record("person", "Alex River", "alex"),
  });
  const before = fingerprint(folder);
  expect(duplicateFindings(folder)).toEqual([
    'wiki/people/alex-r.md duplicate-alias: shares alias "alex river" in family person with wiki/people/alex.md',
    'wiki/people/alex.md duplicate-alias: shares alias "alex river" in family person with wiki/people/alex-r.md',
    'wiki/projects/stop-copy.md duplicate-record-id: shares record-id "trip-1" with wiki/projects/stop.md',
    'wiki/projects/stop-copy.md duplicate-title: shares title "holbrook stop" in family project with wiki/projects/stop.md',
    'wiki/projects/stop.md duplicate-record-id: shares record-id "trip-1" with wiki/projects/stop-copy.md',
    'wiki/projects/stop.md duplicate-title: shares title "holbrook stop" in family project with wiki/projects/stop-copy.md',
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("family check duplicate rules ignore blank names and unrelated folders, and read IDs and accents as written", () => {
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
  expect(duplicateFindings(folder)).toEqual([
    'wiki/people/jose-a.md duplicate-title: shares title "jos\u00e9" in family person with wiki/people/jose-b.md',
    'wiki/people/jose-b.md duplicate-title: shares title "jos\u00e9" in family person with wiki/people/jose-a.md',
    'wiki/products/zero-a.md duplicate-record-id: shares record-id "0042" with wiki/products/zero-b.md',
    'wiki/products/zero-b.md duplicate-record-id: shares record-id "0042" with wiki/products/zero-a.md',
  ]);
});

function find(folder: string, query: string): string {
  const data = envelopeData(
    wiki("record", "find", "--wiki", folder, "--query", query).envelope,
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
    "record",
    "find",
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
  });
  expect(filed(folder, "draft-alex")["answer"]).toBe("none");
  expect(filed(folder, "filed-alex")["matches"]).toEqual([
    { path: "wiki/people/alex.md", matchedOn: ["record-id"] },
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("filed-only keeps filed exact matches ahead of partial names", () => {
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

test("record find answers one, several or none, and says what matched", () => {
  const folder = wikiFixture(people);
  expect(find(folder, "lamp-1")).toBe("one wiki/products/alex.md:record-id");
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
