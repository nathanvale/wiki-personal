import { expect, test } from "bun:test";
import { join } from "node:path";
import { contactsCheck, fakeGog, gogCalls } from "./support/contacts.ts";
import { testFolder } from "./support/test-folder.ts";
import { fingerprint, wikiFixture } from "./support/wiki.ts";

function filed(title: string, contactSources: readonly string[]): string {
  return [
    "---",
    `title: "${title}"`,
    "family: person",
    `contact_sources: ${JSON.stringify(contactSources)}`,
    "---",
    "",
    `# ${title}`,
    "",
  ].join("\n");
}

function card(title: string, googleContacts: readonly string[] = []): string {
  const handles =
    googleContacts.length === 0
      ? []
      : [
          "source_handles:",
          "  google_contacts:",
          ...googleContacts.map((id) => `    - ${id}`),
        ];
  return [
    "---",
    "type: person",
    `title: ${title}`,
    ...handles,
    "---",
    "",
    `# ${title}`,
    "",
  ].join("\n");
}

const people = {
  "wiki/people/ada-lovelace.md": filed("Ada Lovelace", ["google:people/c1001"]),
  "wiki/people/charles-babbage.md": filed("Charles Babbage", [
    "google:people/c1002",
  ]),
  "wiki/people/mary-somerville.md": filed("Mary Somerville", [
    "google:people/c1003",
  ]),
  "wiki/people/hedy-lamarr.md": filed("Hedy Lamarr", ["google:not-a-contact"]),
  "wiki/inbox/old/grace.md": card("Grace Hopper"),
  "wiki/inbox/old/alan.md": card("Alan Turing"),
  "wiki/inbox/old/linus.md": card("Linus Pauling"),
  "wiki/inbox/old/zed.md": card("Zed Nobody"),
  "wiki/inbox/old/emmy.md": card("Emmy Noether", ["people/c1004"]),
  "wiki/inbox/old/kurt.md": card("Kurt Godel", ["people/c1005"]),
  "wiki/inbox/meeting.md": "---\ntype: meeting\ntitle: Alan Turing\n---\n",
};

const google = [
  { id: "people/c1001", name: "ada  LOVELACE" },
  { id: "people/c1002", name: "Charles Xavier Babbage" },
  { id: "people/c1004", name: "Emmy Noether" },
  { id: "people/c1005", name: "Someone Else" },
  { id: "people/c2001", name: "Grace Hopper" },
  { id: "people/c2002", name: "Alan Kay" },
  { id: "people/c2003", name: "Linus Pauling" },
  { id: "people/c2004", name: "Linus Pauling" },
  { id: "people/c2005", name: "Hedy Lamarr" },
];

const readOnlyPrefix = [
  "--readonly",
  "--enable-commands-exact",
  "contacts.get,contacts.search",
];

function expectOnlyReadOnlyCalls(calls: readonly string[][], client: string) {
  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) {
    expect(call.slice(0, 9)).toEqual([
      ...readOnlyPrefix,
      "--client",
      client,
      "--account",
      "auto",
      "--json",
      "contacts",
    ]);
    expect(call[9] ?? "").toMatch(/^(get|search)$/);
  }
}

test("groups each person note by its Google contact source, or by a first-word search when it has none, and changes nothing", () => {
  const wiki = wikiFixture(people);
  const before = fingerprint(wiki);
  const gog = fakeGog(google);
  const { exitCode, envelope } = contactsCheck(["--wiki", wiki], {
    WIKI_GOG_PATH: gog.path,
  });
  expect(exitCode).toBe(0);
  expect(envelope.result.causeCode).toBe("SUCCESS_UNCHANGED");
  const data = envelope.result.data ?? {};
  expect(data["client"]).toBe("personal");
  expect(data["notesChecked"]).toBe(10);
  expect(data["counts"]).toEqual({
    agree: 2,
    partly: 1,
    stale: 1,
    differs: 1,
    attach: 2,
    ask: 2,
    none: 1,
  });
  expect(data["agree"]).toEqual([
    {
      path: "wiki/people/ada-lovelace.md",
      title: "Ada Lovelace",
      contactSource: "google:people/c1001",
      googleName: "ada  LOVELACE",
    },
    {
      path: "wiki/inbox/old/emmy.md",
      title: "Emmy Noether",
      contactSource: "google:people/c1004",
      googleName: "Emmy Noether",
    },
  ]);
  expect(data["partly"]).toEqual([
    {
      path: "wiki/people/charles-babbage.md",
      title: "Charles Babbage",
      contactSource: "google:people/c1002",
      googleName: "Charles Xavier Babbage",
    },
  ]);
  expect(data["stale"]).toEqual([
    {
      path: "wiki/people/mary-somerville.md",
      title: "Mary Somerville",
      contactSource: "google:people/c1003",
      googleName: null,
    },
  ]);
  expect(data["differs"]).toEqual([
    {
      path: "wiki/inbox/old/kurt.md",
      title: "Kurt Godel",
      contactSource: "google:people/c1005",
      googleName: "Someone Else",
    },
  ]);
  expect(data["attach"]).toEqual([
    {
      path: "wiki/people/hedy-lamarr.md",
      title: "Hedy Lamarr",
      contact: { contactSource: "google:people/c2005", name: "Hedy Lamarr" },
    },
    {
      path: "wiki/inbox/old/grace.md",
      title: "Grace Hopper",
      contact: { contactSource: "google:people/c2001", name: "Grace Hopper" },
    },
  ]);
  expect(data["ask"]).toEqual([
    {
      path: "wiki/inbox/old/alan.md",
      title: "Alan Turing",
      candidates: [{ contactSource: "google:people/c2002", name: "Alan Kay" }],
    },
    {
      path: "wiki/inbox/old/linus.md",
      title: "Linus Pauling",
      candidates: [
        { contactSource: "google:people/c2003", name: "Linus Pauling" },
        { contactSource: "google:people/c2004", name: "Linus Pauling" },
      ],
    },
  ]);
  expect(data["none"]).toEqual([
    { path: "wiki/inbox/old/zed.md", title: "Zed Nobody" },
  ]);
  expect(envelope.message).toContain("Contact source");
  expect(fingerprint(wiki)).toBe(before);
});

test("calls gog only for contacts get and contacts search, read-only and allowlisted, one call per contact source or search", () => {
  const wiki = wikiFixture(people);
  const gog = fakeGog(google);
  contactsCheck(["--wiki", wiki, "--client", "work"], {
    WIKI_GOG_PATH: gog.path,
  });
  const calls = gogCalls(gog);
  expectOnlyReadOnlyCalls(calls, "work");
  const asked = calls.map((call) => call.slice(9).join(" ")).sort();
  expect(asked).toEqual([
    "get -- people/c1001",
    "get -- people/c1002",
    "get -- people/c1003",
    "get -- people/c1004",
    "get -- people/c1005",
    "search --max 30 -- Alan",
    "search --max 30 -- Grace",
    "search --max 30 -- Hedy",
    "search --max 30 -- Linus",
    "search --max 30 -- Zed",
  ]);
});

test("reads only filed people and inbox person cards: an empty wiki folder makes no gog call", () => {
  const wiki = wikiFixture({
    "wiki/inbox/meeting.md": people["wiki/inbox/meeting.md"],
  });
  const gog = fakeGog(google);
  const { exitCode, envelope } = contactsCheck(["--wiki", wiki], {
    WIKI_GOG_PATH: gog.path,
  });
  expect(exitCode).toBe(0);
  expect(envelope.result.data?.["notesChecked"]).toBe(0);
  expect(gogCalls(gog)).toEqual([]);
});

test("refuses a path that is not a wiki root before calling gog", () => {
  const notWiki = wikiFixture({ "notes.md": "# Not a wiki\n" });
  const gog = fakeGog(google);
  const { exitCode, envelope } = contactsCheck(["--wiki", notWiki], {
    WIKI_GOG_PATH: gog.path,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
  expect(gogCalls(gog)).toEqual([]);
});

test("refuses with DOMAIN_CONTACTS_GOG_MISSING when WIKI_GOG_PATH names no program", () => {
  const wiki = wikiFixture(people);
  const { exitCode, envelope } = contactsCheck(["--wiki", wiki], {
    WIKI_GOG_PATH: join(testFolder("no-gog-"), "no-such-gog"),
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_CONTACTS_GOG_MISSING");
  expect(envelope.message).toContain("WIKI_GOG_PATH");
  expect(envelope.result.repairAction).toContain("gog");
});

test("refuses with DOMAIN_CONTACTS_GOG_MISSING when PATH holds no gog and WIKI_GOG_PATH is unset", () => {
  const wiki = wikiFixture(people);
  const { exitCode, envelope } = contactsCheck(["--wiki", wiki], {
    WIKI_GOG_PATH: undefined,
    PATH: testFolder("no-gog-"),
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_CONTACTS_GOG_MISSING");
  expect(envelope.message).toContain("PATH");
});

const credentialAnswers = [
  [
    "no OAuth client credentials (gog code 10)",
    {
      exitCode: 10,
      errorClass: "config",
      message: "OAuth client credentials missing (OAuth client ID JSON).",
    },
  ],
  [
    "no stored login for the client (gog missing --account)",
    {
      exitCode: 2,
      errorClass: "usage",
      message:
        "missing --account (or set GOG_ACCOUNT, set default via `gog auth manage`, or store exactly one token)",
    },
  ],
] as const;

for (const [shape, failure] of credentialAnswers) {
  test(`refuses with DOMAIN_CONTACTS_CREDENTIALS_MISSING and a repair naming --client when gog reports ${shape}`, () => {
    const wiki = wikiFixture(people);
    const gog = fakeGog(google, { failure });
    const result = contactsCheck(["--wiki", wiki, "--client", "nobody"], {
      WIKI_GOG_PATH: gog.path,
    });
    expect(result.exitCode).toBe(3);
    expect(result.envelope.result.causeCode).toBe(
      "DOMAIN_CONTACTS_CREDENTIALS_MISSING",
    );
    expect(result.envelope.message).toContain("nobody");
    expect(result.envelope.result.repairAction).toContain("--client");
    expectOnlyReadOnlyCalls(gogCalls(gog), "nobody");
  });
}

test("refuses with TRANSIENT_NOT_STARTED and a retry when gog cannot reach Google", () => {
  const wiki = wikiFixture(people);
  const message =
    'Get "https://people.googleapis.com/v1/people:searchContacts": read-only transport: round trip: dial tcp: lookup people.googleapis.com: no such host';
  const gog = fakeGog(google, {
    failure: {
      exitCode: 1,
      errorClass: "error",
      message,
    },
  });
  const { exitCode, envelope } = contactsCheck(["--wiki", wiki], {
    WIKI_GOG_PATH: gog.path,
  });
  expect(exitCode).toBe(75);
  expect(envelope.result.causeCode).toBe("TRANSIENT_NOT_STARTED");
  expect(envelope.message).toContain("no such host");
  expect(envelope.result.repairAction).toContain("network");
});

test("refuses with DOMAIN_CONTACTS_LOOKUP_FAILED when gog answers with output that is not its JSON", () => {
  const wiki = wikiFixture(people);
  const gog = fakeGog(google, { stdout: "not json" });
  const { exitCode, envelope } = contactsCheck(["--wiki", wiki], {
    WIKI_GOG_PATH: gog.path,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_CONTACTS_LOOKUP_FAILED");
  expect(envelope.message).toContain("not the JSON");
});

test("refuses with DOMAIN_CONTACTS_LOOKUP_FAILED when gog refuses for another reason", () => {
  const wiki = wikiFixture(people);
  const message = "Google API error (403 forbidden): denied";
  const gog = fakeGog(google, {
    failure: {
      exitCode: 6,
      errorClass: "denied",
      message,
    },
  });
  const { exitCode, envelope } = contactsCheck(["--wiki", wiki], {
    WIKI_GOG_PATH: gog.path,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_CONTACTS_LOOKUP_FAILED");
  expect(envelope.message).toContain("403");
});
