import { expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fakeGog } from "./support/contacts.ts";
import {
  parseJson,
  readNullableString,
  readNumber,
  readObject,
  readOptionalString,
  readRecord,
  readString,
} from "./support/json.ts";
import { testFolder } from "./support/test-folder.ts";
import { root, wikiFixture } from "./support/wiki.ts";

setDefaultTimeout(30_000);

const cliPath = join(root, "src/cli.ts");

function runCli(
  argv: readonly string[],
  extraEnv: Readonly<Record<string, string | undefined>> = {},
): {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
} {
  const ran = Bun.spawnSync([process.execPath, cliPath, ...argv], {
    cwd: root,
    env: {
      ...process.env,
      XDG_STATE_HOME: testFolder("route-alias-repair-state-"),
      ...extraEnv,
    },
    stdout: "pipe",
    stderr: "pipe",
    timeout: 20_000,
  });
  return {
    exitCode: ran.exitCode,
    stdout: ran.stdout.toString(),
    stderr: ran.stderr.toString(),
  };
}

function readRefusalRepairFields(stdout: string): {
  readonly message: string;
  readonly repairAction: string | null;
  readonly nextText: string;
} {
  return readObject(parseJson(stdout, "envelope"), "envelope", (envelope) => {
    const result = readObject(
      envelope["result"],
      "envelope.result",
      (record, path) => ({
        repairAction: readNullableString(
          record["repairAction"],
          `${path}.repairAction`,
        ),
        next: readObject(record["next"], `${path}.next`, (next, nextPath) => ({
          text: readString(next["text"], `${nextPath}.text`),
        })),
      }),
    );
    return {
      message: readString(envelope["message"], "envelope.message"),
      repairAction: result.repairAction,
      nextText: result.next.text,
    };
  });
}

test("repair text on contact check, contacts check, note check and notes check names the route that ran", () => {
  const wikiRoot = wikiFixture({
    "wiki/people/ada-lovelace.md": "# Ada\n",
  });
  const missingGog = join(testFolder("no-gog-"), "no-such-gog");

  const contactRoutes: readonly (readonly [
    readonly [string, string],
    string,
    string,
  ])[] = [
    [["contact", "check"], "contact check", "contacts check"],
    [["contacts", "check"], "contacts check", "contact check"],
  ];

  for (const [route, expectedRoute, otherRoute] of contactRoutes) {
    const ran = runCli([...route, "--wiki", wikiRoot, "--json"], {
      WIKI_GOG_PATH: missingGog,
    });
    expect(ran.exitCode).toBe(3);
    const fields = readRefusalRepairFields(ran.stdout);
    expect(fields.message).toContain(`then run ${expectedRoute} again.`);
    expect(fields.message).not.toContain(`then run ${otherRoute} again.`);
    expect(fields.repairAction).toContain(`then run ${expectedRoute} again.`);
    expect(fields.repairAction).not.toContain(`then run ${otherRoute} again.`);
    expect(fields.nextText).toContain(`then run ${expectedRoute} again.`);
    expect(fields.nextText).not.toContain(`then run ${otherRoute} again.`);
  }

  const symlinkWiki = wikiFixture({
    "wiki/people/ada-lovelace.md": "# Ada\n",
  });
  const linkedTemplatesTarget = testFolder("linked-templates-");
  symlinkSync(linkedTemplatesTarget, join(symlinkWiki, "templates"));

  const noteRoutes: readonly (readonly [
    readonly [string, string],
    string,
    string,
  ])[] = [
    [["note", "check"], "note check", "notes check"],
    [["notes", "check"], "notes check", "note check"],
  ];

  for (const [route, expectedRoute, otherRoute] of noteRoutes) {
    const envRefusal = runCli([...route, "--wiki", wikiRoot, "--json"], {
      WIKI_NOTES_CHECK_BUDGET_MS: "0",
    });
    expect(envRefusal.exitCode).toBe(3);
    const envFields = readRefusalRepairFields(envRefusal.stdout);
    expect(envFields.message).toContain(`then run ${expectedRoute} again.`);
    expect(envFields.message).not.toContain(`then run ${otherRoute} again.`);
    expect(envFields.repairAction).toContain(
      `then run ${expectedRoute} again.`,
    );
    expect(envFields.repairAction).not.toContain(
      `then run ${otherRoute} again.`,
    );
    expect(envFields.nextText).toContain(`then run ${expectedRoute} again.`);
    expect(envFields.nextText).not.toContain(`then run ${otherRoute} again.`);

    const symlinkRefusal = runCli([...route, "--wiki", symlinkWiki, "--json"]);
    expect(symlinkRefusal.exitCode).toBe(3);
    const symlinkFields = readRefusalRepairFields(symlinkRefusal.stdout);
    expect(symlinkFields.message).toContain(`then run ${expectedRoute} again.`);
    expect(symlinkFields.message).not.toContain(
      `then run ${otherRoute} again.`,
    );
  }
});

type CapturedRefusal = {
  readonly exitCode: number;
  readonly commandIdentity: string;
  readonly causeCode: string;
  readonly message: string;
  readonly repairAction: string | null;
  readonly nextKind: string;
  readonly nextText: string | null;
};

function readRefusalFixture(
  record: Record<string, unknown>,
  key: string,
): CapturedRefusal {
  const item = readRecord(record[key], key);
  return {
    exitCode: readNumber(item["exitCode"], `${key}.exitCode`),
    commandIdentity: readString(
      item["commandIdentity"],
      `${key}.commandIdentity`,
    ),
    causeCode: readString(item["causeCode"], `${key}.causeCode`),
    message: readString(item["message"], `${key}.message`),
    repairAction: readNullableString(
      item["repairAction"],
      `${key}.repairAction`,
    ),
    nextKind: readString(item["nextKind"], `${key}.nextKind`),
    nextText: readNullableString(item["nextText"], `${key}.nextText`),
  };
}

function readObservedRefusal(
  exitCode: number,
  stdout: string,
): CapturedRefusal {
  const envelope = readRecord(parseJson(stdout, "envelope"), "envelope");
  const result = readRecord(envelope["result"], "envelope.result");
  const next = readRecord(result["next"], "envelope.result.next");
  return {
    exitCode,
    commandIdentity: readString(
      result["commandIdentity"],
      "envelope.result.commandIdentity",
    ),
    causeCode: readString(result["causeCode"], "envelope.result.causeCode"),
    message: readString(envelope["message"], "envelope.message"),
    repairAction: readNullableString(
      result["repairAction"],
      "envelope.result.repairAction",
    ),
    nextKind: readString(next["kind"], "envelope.result.next.kind"),
    nextText:
      readOptionalString(next["text"], "envelope.result.next.text") ?? null,
  };
}

function toCanonicalNames(text: string): string {
  return text
    .replaceAll("notes check", "note check")
    .replaceAll("find record", "record find")
    .replaceAll("contacts check", "contact check");
}

function toCanonicalRefusal(
  fixture: CapturedRefusal,
  canonicalIdentity: string,
): CapturedRefusal {
  return {
    exitCode: fixture.exitCode,
    commandIdentity: canonicalIdentity,
    causeCode: fixture.causeCode,
    message: toCanonicalNames(fixture.message),
    repairAction:
      fixture.repairAction === null
        ? null
        : toCanonicalNames(fixture.repairAction),
    nextKind: fixture.nextKind,
    nextText:
      fixture.nextText === null ? null : toCanonicalNames(fixture.nextText),
  };
}

test("every alias refusal matches main text and canonical routes use new names throughout", () => {
  const rawFixtures = parseJson(
    readFileSync(join(root, "tests/fixtures/main-route-refusals.json"), "utf8"),
    "main-route-refusals.json",
  );
  const fixtures = readObject(
    rawFixtures,
    "main-route-refusals.json",
    (record) => record,
  );

  const cleanWiki = wikiFixture({ "wiki/people/ada.md": "# Ada\n" });
  const brokenLinkWiki = wikiFixture({
    "wiki/people/ada.md": "# Ada\n\n[Missing](missing.md)\n\n[Empty]()\n",
  });
  const headingWiki = wikiFixture({
    "wiki/people/ada.md": "# Ada\n\n### Skipped\n",
  });
  const listWiki = wikiFixture({
    "wiki/people/ada.md": "# Ada\n\n- one\n* two\n",
  });
  const codeWiki = wikiFixture({
    "wiki/people/ada.md": "# Ada\n\n```\ncode\n```\n",
  });
  const whitespaceWiki = wikiFixture({ "wiki/people/ada.md": "# Ada   \n" });

  const linkedTemplatesWiki = wikiFixture({ "wiki/people/ada.md": "# Ada\n" });
  symlinkSync(
    testFolder("linked-templates-target-"),
    join(linkedTemplatesWiki, "templates"),
  );

  const linkedNoteWiki = wikiFixture({ "wiki/people/ada.md": "# Ada\n" });
  const externalNote = join(testFolder("external-note-"), "external.md");
  writeFileSync(externalNote, "# External\n");
  symlinkSync(externalNote, join(linkedNoteWiki, "wiki/people/linked.md"));

  const notWikiRoot = testFolder("not-a-wiki-root-");
  const personWiki = wikiFixture({
    "wiki/people/ada.md":
      '---\nfamily: person\ntitle: "Ada Lovelace"\n---\n\n# Ada Lovelace\n',
  });
  const credGog = fakeGog([], {
    failure: {
      exitCode: 4,
      errorClass: "auth_required",
      message: "No stored credentials for client personal",
    },
  });
  const netGog = fakeGog([], {
    failure: {
      exitCode: 7,
      errorClass: "network",
      message: "dial tcp: i/o timeout",
    },
  });
  const lookupGog = fakeGog([], {
    failure: {
      exitCode: 1,
      errorClass: "internal",
      message: "unexpected gog failure",
    },
  });

  type RefusalCase = {
    readonly fixtureKey: string;
    readonly aliasRoute: readonly [string, string];
    readonly canonicalRoute: readonly [string, string];
    readonly canonicalIdentity: string;
    readonly args: readonly string[];
    readonly env?: Readonly<Record<string, string | undefined>>;
  };

  const cases: readonly RefusalCase[] = [
    {
      fixtureKey: "notes-check-broken-link",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", brokenLinkWiki],
    },
    {
      fixtureKey: "notes-check-invalid-env",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", cleanWiki],
      env: { WIKI_NOTES_CHECK_BUDGET_MS: "0" },
    },
    {
      fixtureKey: "notes-check-blank-env",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", cleanWiki],
      env: { WIKI_RUMDL_PATH: " " },
    },
    {
      fixtureKey: "notes-check-linked-templates",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", linkedTemplatesWiki],
    },
    {
      fixtureKey: "notes-check-linked-note",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", linkedNoteWiki],
    },
    {
      fixtureKey: "notes-check-linter-missing",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", cleanWiki],
      env: { WIKI_RUMDL_PATH: "/nonexistent/no-such-rumdl" },
    },
    {
      fixtureKey: "notes-check-heading-structure",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", headingWiki],
    },
    {
      fixtureKey: "notes-check-list-format",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", listWiki],
    },
    {
      fixtureKey: "notes-check-code-syntax",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", codeWiki],
    },
    {
      fixtureKey: "notes-check-whitespace",
      aliasRoute: ["notes", "check"],
      canonicalRoute: ["note", "check"],
      canonicalIdentity: "wiki-personal.note.check",
      args: ["--wiki", whitespaceWiki],
    },
    {
      fixtureKey: "contacts-check-not-wiki-root",
      aliasRoute: ["contacts", "check"],
      canonicalRoute: ["contact", "check"],
      canonicalIdentity: "wiki-personal.contact.check",
      args: ["--wiki", notWikiRoot],
    },
    {
      fixtureKey: "contacts-check-missing-gog",
      aliasRoute: ["contacts", "check"],
      canonicalRoute: ["contact", "check"],
      canonicalIdentity: "wiki-personal.contact.check",
      args: ["--wiki", personWiki],
      env: { WIKI_GOG_PATH: "/nonexistent/no-such-gog" },
    },
    {
      fixtureKey: "contacts-check-credentials-missing",
      aliasRoute: ["contacts", "check"],
      canonicalRoute: ["contact", "check"],
      canonicalIdentity: "wiki-personal.contact.check",
      args: ["--wiki", personWiki],
      env: { WIKI_GOG_PATH: credGog.path },
    },
    {
      fixtureKey: "contacts-check-network-failed",
      aliasRoute: ["contacts", "check"],
      canonicalRoute: ["contact", "check"],
      canonicalIdentity: "wiki-personal.contact.check",
      args: ["--wiki", personWiki],
      env: { WIKI_GOG_PATH: netGog.path },
    },
    {
      fixtureKey: "contacts-check-lookup-failed",
      aliasRoute: ["contacts", "check"],
      canonicalRoute: ["contact", "check"],
      canonicalIdentity: "wiki-personal.contact.check",
      args: ["--wiki", personWiki],
      env: { WIKI_GOG_PATH: lookupGog.path },
    },
  ];

  for (const item of cases) {
    const expectedMain = readRefusalFixture(fixtures, item.fixtureKey);

    const aliasRan = runCli(
      [...item.aliasRoute, ...item.args, "--json"],
      item.env,
    );
    expect({
      case: item.fixtureKey,
      stderr: aliasRan.stderr,
      observed: readObservedRefusal(aliasRan.exitCode, aliasRan.stdout),
    }).toEqual({
      case: item.fixtureKey,
      stderr: "",
      observed: expectedMain,
    });

    const canonicalRan = runCli(
      [...item.canonicalRoute, ...item.args, "--json"],
      item.env,
    );
    expect({
      case: item.fixtureKey,
      stderr: canonicalRan.stderr,
      observed: readObservedRefusal(canonicalRan.exitCode, canonicalRan.stdout),
    }).toEqual({
      case: item.fixtureKey,
      stderr: "",
      observed: toCanonicalRefusal(expectedMain, item.canonicalIdentity),
    });
  }
});
