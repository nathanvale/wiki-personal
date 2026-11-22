import { expect, test } from "bun:test";
import { fingerprint, record, wikiFixture, wiki } from "./support/wiki.ts";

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
  const data = wiki("duplicates", "check", "--wiki", folder).envelope.result
    .data;
  return (
    data["duplicates"] as {
      kind: string;
      family: string | null;
      value: string;
      paths: string[];
    }[]
  )
    .map(
      (d) => `${d.kind} ${d.family ?? "-"} "${d.value}": ${d.paths.join(",")}`,
    )
    .sort();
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
  const data = wiki("find", "record", "--wiki", folder, "--query", query)
    .envelope.result.data;
  const matches = (
    data["matches"] as { path: string; matchedOn: string[] }[]
  ).map((m) => `${m.path}:${m.matchedOn.join("+")}`);
  return `${String(data["answer"])} ${matches.join(" ")}`.trim();
}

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
  const data = wiki("find", "record", "--wiki", gone, "--query", "abc123")
    .envelope.result.data;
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
  expect([
    exitCode,
    envelope.result.data["answer"],
    envelope.result.data["sourceLedger"],
  ]).toEqual([0, "one", "invalid"]);
});
