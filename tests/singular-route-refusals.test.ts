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
      XDG_STATE_HOME: testFolder("singular-route-refusal-state-"),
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

test("repair text on contact check and note check names the singular route", () => {
  const wikiRoot = wikiFixture({
    "wiki/people/ada-lovelace.md": "# Ada\n",
  });
  const missingGog = join(testFolder("no-gog-"), "no-such-gog");

  const contactRan = runCli(
    ["contact", "check", "--wiki", wikiRoot, "--json"],
    {
      WIKI_GOG_PATH: missingGog,
    },
  );
  expect(contactRan.exitCode).toBe(3);
  expect(contactRan.stderr).toBe("");
  const fields = readRefusalRepairFields(contactRan.stdout);
  expect(fields.message).toContain("then run contact check again.");
  expect(fields.repairAction).toContain("then run contact check again.");
  expect(fields.nextText).toContain("then run contact check again.");

  const symlinkWiki = wikiFixture({
    "wiki/people/ada-lovelace.md": "# Ada\n",
  });
  const linkedTemplatesTarget = testFolder("linked-templates-");
  symlinkSync(linkedTemplatesTarget, join(symlinkWiki, "templates"));

  const envRefusal = runCli(["note", "check", "--wiki", wikiRoot, "--json"], {
    WIKI_NOTES_CHECK_BUDGET_MS: "0",
  });
  expect(envRefusal.exitCode).toBe(3);
  expect(envRefusal.stderr).toBe("");
  const envFields = readRefusalRepairFields(envRefusal.stdout);
  expect(envFields.message).toContain("then run note check again.");
  expect(envFields.repairAction).toContain("then run note check again.");
  expect(envFields.nextText).toContain("then run note check again.");

  const symlinkRefusal = runCli([
    "note",
    "check",
    "--wiki",
    symlinkWiki,
    "--json",
  ]);
  expect(symlinkRefusal.exitCode).toBe(3);
  expect(symlinkRefusal.stderr).toBe("");
  const symlinkFields = readRefusalRepairFields(symlinkRefusal.stdout);
  expect(symlinkFields.repairAction).toContain("then run note check again.");
  expect(symlinkFields.nextText).toContain("then run note check again.");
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

test("every declined input on note check and contact check matches its pinned refusal text, while removed routes are declined as unknown", () => {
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
    readonly removedRoute: readonly [string, string];
    readonly route: readonly [string, string];
    readonly args: readonly string[];
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly normalizeDuration?: boolean;
  };

  const noteCase = (
    fixtureKey: string,
    wiki: string,
    env?: Readonly<Record<string, string | undefined>>,
    normalizeDuration?: boolean,
  ): RefusalCase => ({
    fixtureKey,
    removedRoute: ["notes", "check"],
    route: ["note", "check"],
    args: ["--wiki", wiki],
    ...(env === undefined ? {} : { env }),
    ...(normalizeDuration === undefined ? {} : { normalizeDuration }),
  });

  const contactCase = (
    fixtureKey: string,
    wiki: string,
    env?: Readonly<Record<string, string | undefined>>,
  ): RefusalCase => ({
    fixtureKey,
    removedRoute: ["contacts", "check"],
    route: ["contact", "check"],
    args: ["--wiki", wiki],
    ...(env === undefined ? {} : { env }),
  });

  const cases: readonly RefusalCase[] = [
    noteCase("note-check-broken-link", brokenLinkWiki),
    noteCase("note-check-invalid-env", cleanWiki, {
      WIKI_NOTES_CHECK_BUDGET_MS: "0",
    }),
    noteCase("note-check-blank-env", cleanWiki, { WIKI_RUMDL_PATH: " " }),
    noteCase("note-check-linked-templates", linkedTemplatesWiki),
    noteCase("note-check-linked-note", linkedNoteWiki),
    noteCase("note-check-linter-missing", cleanWiki, {
      WIKI_RUMDL_PATH: "/nonexistent/no-such-rumdl",
    }),
    noteCase("note-check-heading-structure", headingWiki),
    noteCase("note-check-list-format", listWiki),
    noteCase("note-check-code-syntax", codeWiki),
    noteCase("note-check-whitespace", whitespaceWiki),
    noteCase("note-check-version-mismatch", cleanWiki, {
      WIKI_RUMDL_PATH: wrongVersionRumdl,
    }),
    noteCase("note-check-linter-failed", cleanWiki, {
      WIKI_RUMDL_PATH: failingRumdl,
    }),
    noteCase(
      "note-check-budget-exceeded",
      cleanWiki,
      { WIKI_RUMDL_PATH: slowRumdl, WIKI_NOTES_CHECK_BUDGET_MS: "1" },
      true,
    ),
    noteCase("note-check-unmapped-rule", cleanWiki, {
      WIKI_RUMDL_PATH: unmappedRumdl,
    }),
    contactCase("contact-check-not-wiki-root", notWikiRoot),
    contactCase("contact-check-missing-gog", personWiki, {
      WIKI_GOG_PATH: "/nonexistent/no-such-gog",
    }),
    contactCase("contact-check-credentials-missing", personWiki, {
      WIKI_GOG_PATH: credGog.path,
    }),
    contactCase("contact-check-network-failed", personWiki, {
      WIKI_GOG_PATH: netGog.path,
    }),
    contactCase("contact-check-lookup-failed", personWiki, {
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
    const expected = readRefusalFixture(fixtures, item.fixtureKey);
    const normalizeDuration = item.normalizeDuration === true;

    const ran = runCli([...item.route, ...item.args, "--json"], item.env);
    expect({
      case: item.fixtureKey,
      stderr: ran.stderr,
      observed: normalizeObserved(
        readObservedRefusal(ran.exitCode, ran.stdout),
        normalizeDuration,
      ),
    }).toEqual({
      case: item.fixtureKey,
      stderr: "",
      observed: expected,
    });
  }

  for (const removed of [
    ["notes", "check"],
    ["contacts", "check"],
  ] as const) {
    const ran = runCli([...removed, "--wiki", cleanWiki, "--json"]);
    expect(ran.exitCode).toBe(2);
    expect(ran.stderr).toBe("");
    const observed = readObservedRefusal(ran.exitCode, ran.stdout);
    expect(observed.commandIdentity).toBe("wiki-personal.dispatch");
    expect(observed.causeCode).toBe("USAGE_UNKNOWN_COMMAND");
  }
});
