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

const adaFiledWiki = () =>
  wikiFixture({
    "wiki/people/ada-lovelace.md": unfiled("Ada Lovelace").replace(
      "contact_sources: []",
      'contact_sources: ["google:people/c1001"]',
    ),
  });

const contactGot = (contact: unknown) => JSON.stringify({ contact });

const adaGot = (names: unknown) =>
  contactGot({ resourceName: "people/c1001", names });

const adaFound = (fields: Record<string, unknown>) =>
  JSON.stringify({ contacts: [{ resource: "people/c1001", ...fields }] });

const found = (contacts: unknown) => JSON.stringify({ contacts });

const answerShapes = [
  [
    "search",
    "an item without a resource",
    found([{ id: "people/c1", displayName: "Ada Lovelace" }]),
    null,
  ],
  ["search", "an item that is not an object", found(["people/c1"]), null],
  [
    "search",
    "a resource that is not a contact",
    found([{ resource: "--readonly=false", name: "Ada Lovelace" }]),
    null,
  ],
  [
    "search",
    "a resource without the c prefix",
    found([{ resource: "people/1001", name: "Ada Lovelace" }]),
    null,
  ],
  [
    "search",
    "one good item beside a bad one",
    found([
      { resource: "people/c1001", name: "Ada Lovelace" },
      { name: "Ada Lovelace" },
    ]),
    null,
  ],
  ["search", "contacts that are not a list", found(null), null],
  ["search", "a name that is an object", adaFound({ name: { a: 1 } }), null],
  ["search", "a name that is a number", adaFound({ name: 123 }), null],
  ["search", "a contact without a name", adaFound({}), "none"],
  ["get", "a contact that is not an object", contactGot("people/c1001"), null],
  ["get", "a contact without a resourceName", contactGot({}), null],
  [
    "get",
    "another contact's resourceName",
    contactGot({ resourceName: "people/c9999", names: [] }),
    null,
  ],
  ["get", "names that are text", adaGot("Ada Lovelace"), null],
  ["get", "a name that is a number", adaGot([123]), null],
  ["get", "a displayName that is a number", adaGot([{ displayName: 1 }]), null],
  [
    "get",
    "metadata that is text",
    adaGot([{ displayName: "Ada Lovelace", metadata: "primary" }]),
    null,
  ],
  [
    "get",
    "a primary flag that is text",
    adaGot([{ displayName: "Ada Lovelace", metadata: { primary: "yes" } }]),
    null,
  ],
  [
    "get",
    "a contact without names",
    contactGot({ resourceName: "people/c1001" }),
    "differs",
  ],
  [
    "get",
    "a name without a displayName",
    adaGot([{ metadata: {} }]),
    "differs",
  ],
] as const;

for (const [command, shape, stdout, group] of answerShapes) {
  const verdict =
    group === null
      ? "refuses with DOMAIN_CONTACTS_LOOKUP_FAILED"
      : `reads it as an unnamed contact, ${group}`;
  test(`${verdict} when ${command} answers with ${shape}`, () => {
    const gog = fakeGog(ada, { stdout });
    const wiki = command === "get" ? adaFiledWiki() : adaWiki();
    const { exitCode, envelope } = contactsCheck(["--wiki", wiki], {
      WIKI_GOG_PATH: gog.path,
    });
    if (group === null) {
      expect(exitCode).toBe(3);
      expect(envelope.result.causeCode).toBe("DOMAIN_CONTACTS_LOOKUP_FAILED");
      expect(envelope.message).toContain("not the JSON");
      expect(envelope.result.repairAction).not.toBeNull();
      return;
    }
    expect(exitCode).toBe(0);
    const counts = envelope.result.data?.["counts"] ?? {};
    expect(counts).toMatchObject({ [group]: 1 });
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
    "missing --account on stdout behind a warning on stderr, exit 2",
    {
      exitCode: 2,
      errorClass: "usage",
      message: "missing --account (or set GOG_ACCOUNT)",
      output: "warning-then-stdout-text",
    },
    "DOMAIN_CONTACTS_CREDENTIALS_MISSING",
    "--client",
  ],
  [
    "HTTP 401 in its error JSON, exit 1",
    {
      exitCode: 1,
      errorClass: "api",
      message: "Unauthorized",
      output: "json",
      jsonCode: 401,
    },
    "DOMAIN_CONTACTS_CREDENTIALS_MISSING",
    "--client",
  ],
  [
    "HTTP 429 in its error JSON, exit 7",
    {
      exitCode: 7,
      errorClass: "rate_limited",
      message: "Too Many Requests",
      output: "json",
      jsonCode: 429,
    },
    "TRANSIENT_NOT_STARTED",
    "network",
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
