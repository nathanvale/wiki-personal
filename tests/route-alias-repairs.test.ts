import { expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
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

  const makeFakeRumdl = (label: string, body: string): string => {
    const scriptPath = join(testFolder(`fake-rumdl-${label}-`), "rumdl");
    writeFileSync(scriptPath, `#!/bin/sh\n${body}\n`);
    chmodSync(scriptPath, 0o755);
    return scriptPath;
  };
  const wrongVersionRumdl = makeFakeRumdl("wrong-ver", 'echo "rumdl 0.1.0"');
  const failingRumdl = makeFakeRumdl(
    "failing",
    'if [ "$1" = "--version" ]; then echo "rumdl 0.3.5"; exit 0; fi\necho "simulated failure" >&2\nexit 2',
  );
  const slowRumdl = makeFakeRumdl(
    "slow",
    'if [ "$1" = "--version" ]; then echo "rumdl 0.3.5"; exit 0; fi\nsleep 0.05\necho "[]"',
  );
  const unmappedRumdl = makeFakeRumdl(
    "unmapped",
    'if [ "$1" = "--version" ]; then echo "rumdl 0.3.5"; exit 0; fi\necho \'[{"file":"wiki/people/ada.md","line":1,"column":1,"rule":"MD999","message":"Synthetic rule","severity":"warning","fixable":false}]\'\nexit 1',
  );

  type RefusalCase = {
    readonly fixtureKey: string;
    readonly aliasRoute: readonly [string, string];
    readonly canonicalRoute: readonly [string, string];
    readonly canonicalIdentity: string;
    readonly args: readonly string[];
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly normalizeDuration?: boolean;
  };

  const notesCase = (
    fixtureKey: string,
    wiki: string,
    env?: Readonly<Record<string, string | undefined>>,
    normalizeDuration?: boolean,
  ): RefusalCase => ({
    fixtureKey,
    aliasRoute: ["notes", "check"],
    canonicalRoute: ["note", "check"],
    canonicalIdentity: "wiki-personal.note.check",
    args: ["--wiki", wiki],
    ...(env === undefined ? {} : { env }),
    ...(normalizeDuration === undefined ? {} : { normalizeDuration }),
  });

  const contactsCase = (
    fixtureKey: string,
    wiki: string,
    env?: Readonly<Record<string, string | undefined>>,
  ): RefusalCase => ({
    fixtureKey,
    aliasRoute: ["contacts", "check"],
    canonicalRoute: ["contact", "check"],
    canonicalIdentity: "wiki-personal.contact.check",
    args: ["--wiki", wiki],
    ...(env === undefined ? {} : { env }),
  });

  const cases: readonly RefusalCase[] = [
    notesCase("notes-check-broken-link", brokenLinkWiki),
    notesCase("notes-check-invalid-env", cleanWiki, {
      WIKI_NOTES_CHECK_BUDGET_MS: "0",
    }),
    notesCase("notes-check-blank-env", cleanWiki, { WIKI_RUMDL_PATH: " " }),
    notesCase("notes-check-linked-templates", linkedTemplatesWiki),
    notesCase("notes-check-linked-note", linkedNoteWiki),
    notesCase("notes-check-linter-missing", cleanWiki, {
      WIKI_RUMDL_PATH: "/nonexistent/no-such-rumdl",
    }),
    notesCase("notes-check-heading-structure", headingWiki),
    notesCase("notes-check-list-format", listWiki),
    notesCase("notes-check-code-syntax", codeWiki),
    notesCase("notes-check-whitespace", whitespaceWiki),
    notesCase("notes-check-version-mismatch", cleanWiki, {
      WIKI_RUMDL_PATH: wrongVersionRumdl,
    }),
    notesCase("notes-check-linter-failed", cleanWiki, {
      WIKI_RUMDL_PATH: failingRumdl,
    }),
    notesCase(
      "notes-check-budget-exceeded",
      cleanWiki,
      { WIKI_RUMDL_PATH: slowRumdl, WIKI_NOTES_CHECK_BUDGET_MS: "1" },
      true,
    ),
    notesCase("notes-check-unmapped-rule", cleanWiki, {
      WIKI_RUMDL_PATH: unmappedRumdl,
    }),
    contactsCase("contacts-check-not-wiki-root", notWikiRoot),
    contactsCase("contacts-check-missing-gog", personWiki, {
      WIKI_GOG_PATH: "/nonexistent/no-such-gog",
    }),
    contactsCase("contacts-check-credentials-missing", personWiki, {
      WIKI_GOG_PATH: credGog.path,
    }),
    contactsCase("contacts-check-network-failed", personWiki, {
      WIKI_GOG_PATH: netGog.path,
    }),
    contactsCase("contacts-check-lookup-failed", personWiki, {
      WIKI_GOG_PATH: lookupGog.path,
    }),
  ];

  const normalizeObserved = (
    observed: CapturedRefusal,
    normalizeDuration: boolean,
  ): CapturedRefusal =>
    normalizeDuration
      ? {
          ...observed,
          message: observed.message.replace(/took \d+ ms/, "took <ms> ms"),
        }
      : observed;

  for (const item of cases) {
    const expectedMain = readRefusalFixture(fixtures, item.fixtureKey);
    const normalizeDuration = item.normalizeDuration === true;

    const aliasRan = runCli(
      [...item.aliasRoute, ...item.args, "--json"],
      item.env,
    );
    expect({
      case: item.fixtureKey,
      stderr: aliasRan.stderr,
      observed: normalizeObserved(
        readObservedRefusal(aliasRan.exitCode, aliasRan.stdout),
        normalizeDuration,
      ),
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
      observed: normalizeObserved(
        readObservedRefusal(canonicalRan.exitCode, canonicalRan.stdout),
        normalizeDuration,
      ),
    }).toEqual({
      case: item.fixtureKey,
      stderr: "",
      observed: toCanonicalRefusal(expectedMain, item.canonicalIdentity),
    });
  }
});
