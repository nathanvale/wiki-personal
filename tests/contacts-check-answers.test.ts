import { expect, test } from "bun:test";
import { contactsCheck, fakeGog, gogCalls } from "./support/contacts.ts";
import { wikiFixture } from "./support/wiki.ts";

function unfiled(title: string): string {
  return [
    "---",
    `title: "${title}"`,
    "family: person",
    "contact_sources: []",
    "---",
    "",
    `# ${title}`,
    "",
  ].join("\n");
}

const adaWiki = () =>
  wikiFixture({ "wiki/people/ada-lovelace.md": unfiled("Ada Lovelace") });

const ada = [{ id: "people/c1001", name: "Ada Lovelace" }];

const flagLikeClients = ["--readonly=false", "-x", "a b", ".hidden"];

for (const client of flagLikeClients) {
  test(`refuses --client ${JSON.stringify(client)} as a usage fault with a repair, before any gog call`, () => {
    const gog = fakeGog(ada);
    const { exitCode, envelope } = contactsCheck(
      ["--wiki", adaWiki(), "--client", client],
      { WIKI_GOG_PATH: gog.path },
    );
    expect(exitCode).toBe(2);
    expect(envelope.result.causeCode).toBe("USAGE_INVALID_INVOCATION");
    expect(envelope.message).toContain("--client");
    expect(envelope.result.repairAction).not.toBeNull();
    expect(gogCalls(gog)).toEqual([]);
  });
}

test("accepts a --client name of letters, digits, dots, underscores and hyphens", () => {
  const gog = fakeGog(ada);
  const { exitCode } = contactsCheck(
    ["--wiki", adaWiki(), "--client", "work_2.alt-b"],
    { WIKI_GOG_PATH: gog.path },
  );
  expect(exitCode).toBe(0);
  expect(gogCalls(gog)[0]?.slice(3, 5)).toEqual(["--client", "work_2.alt-b"]);
});

test("asks about a one-word title with every candidate, even when one contact has exactly that name", () => {
  const wiki = wikiFixture({ "wiki/people/melanie.md": unfiled("Melanie") });
  const gog = fakeGog([
    { id: "people/c11", name: "Melanie" },
    { id: "people/c12", name: "Melanie Strang" },
  ]);
  const { exitCode, envelope } = contactsCheck(["--wiki", wiki], {
    WIKI_GOG_PATH: gog.path,
  });
  expect(exitCode).toBe(0);
  const data = envelope.result.data ?? {};
  expect(data["attach"]).toEqual([]);
  expect(data["ask"]).toEqual([
    {
      path: "wiki/people/melanie.md",
      title: "Melanie",
      candidates: [
        { contactSource: "google:people/c11", name: "Melanie" },
        { contactSource: "google:people/c12", name: "Melanie Strang" },
      ],
    },
  ]);
});

const malformedSearches = [
  [
    "an item without a resource",
    { contacts: [{ id: "people/c1", displayName: "Ada Lovelace" }] },
  ],
  ["an item that is not an object", { contacts: ["people/c1"] }],
  [
    "a resource that is not a contact",
    { contacts: [{ resource: "--readonly=false", name: "Ada Lovelace" }] },
  ],
  [
    "a resource without the c prefix",
    { contacts: [{ resource: "people/1001", name: "Ada Lovelace" }] },
  ],
  [
    "one good item beside a bad one",
    {
      contacts: [
        { resource: "people/c1001", name: "Ada Lovelace" },
        { name: "Ada Lovelace" },
      ],
    },
  ],
] as const;

for (const [shape, answer] of malformedSearches) {
  test(`refuses with DOMAIN_CONTACTS_LOOKUP_FAILED when a search answers with ${shape}`, () => {
    const gog = fakeGog(ada, { stdout: JSON.stringify(answer) });
    const { exitCode, envelope } = contactsCheck(["--wiki", adaWiki()], {
      WIKI_GOG_PATH: gog.path,
    });
    expect(exitCode).toBe(3);
    expect(envelope.result.causeCode).toBe("DOMAIN_CONTACTS_LOOKUP_FAILED");
    expect(envelope.message).toContain("not the JSON");
  });
}

const plainTextFailures = [
  [
    "missing --account on stdout only, exit 2",
    {
      exitCode: 2,
      errorClass: "usage",
      message: "missing --account (or set GOG_ACCOUNT)",
      output: "stdout-text",
    },
    "DOMAIN_CONTACTS_CREDENTIALS_MISSING",
    "--client",
  ],
  [
    "missing OAuth credentials on stderr as plain text, exit 10",
    {
      exitCode: 10,
      errorClass: "config",
      message: "OAuth client credentials missing",
      output: "stderr-text",
    },
    "DOMAIN_CONTACTS_CREDENTIALS_MISSING",
    "--client",
  ],
  [
    "no stored login on stdout only, exit 4",
    {
      exitCode: 4,
      errorClass: "auth",
      message: "no token stored for this account",
      output: "stdout-text",
    },
    "DOMAIN_CONTACTS_CREDENTIALS_MISSING",
    "--client",
  ],
  [
    "a rate limit on stderr as plain text, exit 7",
    {
      exitCode: 7,
      errorClass: "rate_limited",
      message: "quota exceeded, slow down",
      output: "stderr-text",
    },
    "TRANSIENT_NOT_STARTED",
    "network",
  ],
] as const;

for (const [shape, failure, cause, repairWord] of plainTextFailures) {
  test(`refuses with ${cause} when gog reports ${shape}, quoting gog's words`, () => {
    const gog = fakeGog(ada, { failure });
    const { envelope } = contactsCheck(["--wiki", adaWiki()], {
      WIKI_GOG_PATH: gog.path,
    });
    expect(envelope.result.causeCode).toBe(cause);
    expect(envelope.message).toContain(failure.message);
    expect(envelope.result.repairAction).toContain(repairWord);
  });
}
