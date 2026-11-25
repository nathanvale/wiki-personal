import { expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fakeGog } from "./support/contacts.ts";
import { gitFixture } from "./support/git-fixture.ts";
import {
  parseJson,
  readObject,
  readObjectArray,
  readString,
  readStringArray,
} from "./support/json.ts";
import { testFolder } from "./support/test-folder.ts";
import { root, wikiFixture } from "./support/wiki.ts";

setDefaultTimeout(30_000);

type RoutePair = {
  readonly fixtureName: string;
  readonly oldRoute: readonly [string, string];
  readonly newRoute: readonly [string, string];
  readonly oldIdentity: string;
  readonly newIdentity: string;
};

const routePairs: readonly RoutePair[] = [
  {
    fixtureName: "families-check",
    oldRoute: ["families", "check"],
    newRoute: ["family", "check"],
    oldIdentity: "wiki-personal.families.check",
    newIdentity: "wiki-personal.family.check",
  },
  {
    fixtureName: "families-drift",
    oldRoute: ["families", "drift"],
    newRoute: ["family", "drift"],
    oldIdentity: "wiki-personal.families.drift",
    newIdentity: "wiki-personal.family.drift",
  },
  {
    fixtureName: "families-list",
    oldRoute: ["families", "list"],
    newRoute: ["family", "list"],
    oldIdentity: "wiki-personal.families.list",
    newIdentity: "wiki-personal.family.list",
  },
  {
    fixtureName: "families-render",
    oldRoute: ["families", "render"],
    newRoute: ["family", "render"],
    oldIdentity: "wiki-personal.families.render",
    newIdentity: "wiki-personal.family.render",
  },
  {
    fixtureName: "renames-plan",
    oldRoute: ["renames", "plan"],
    newRoute: ["rename", "plan"],
    oldIdentity: "wiki-personal.renames.plan",
    newIdentity: "wiki-personal.rename.plan",
  },
  {
    fixtureName: "notes-check",
    oldRoute: ["notes", "check"],
    newRoute: ["note", "check"],
    oldIdentity: "wiki-personal.notes.check",
    newIdentity: "wiki-personal.note.check",
  },
  {
    fixtureName: "find-record",
    oldRoute: ["find", "record"],
    newRoute: ["record", "find"],
    oldIdentity: "wiki-personal.find.record",
    newIdentity: "wiki-personal.record.find",
  },
  {
    fixtureName: "contacts-check",
    oldRoute: ["contacts", "check"],
    newRoute: ["contact", "check"],
    oldIdentity: "wiki-personal.contacts.check",
    newIdentity: "wiki-personal.contact.check",
  },
  {
    fixtureName: "duplicates-check",
    oldRoute: ["duplicates", "check"],
    newRoute: ["duplicate", "check"],
    oldIdentity: "wiki-personal.duplicates.check",
    newIdentity: "wiki-personal.duplicate.check",
  },
  {
    fixtureName: "sections-history",
    oldRoute: ["sections", "history"],
    newRoute: ["section", "history"],
    oldIdentity: "wiki-personal.sections.history",
    newIdentity: "wiki-personal.section.history",
  },
];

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
      XDG_STATE_HOME: testFolder("route-alias-state-"),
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

function expectedNotice(pair: RoutePair): string {
  return `Note: "${pair.oldRoute.join(" ")}" is now "${pair.newRoute.join(" ")}"; the old name still works for now.\n`;
}

function readEnvelopeIdentityAndRunId(stdout: string): {
  readonly commandIdentity: string;
  readonly runId: string;
} {
  return readObject(parseJson(stdout, "envelope"), "envelope", (envelope) =>
    readObject(envelope["result"], "envelope.result", (result, path) => ({
      commandIdentity: readString(
        result["commandIdentity"],
        `${path}.commandIdentity`,
      ),
      runId: readString(result["runId"], `${path}.runId`),
    })),
  );
}

function normalizeNoteCheckText(text: string): string {
  return text
    .replaceAll(/\d+ ms\)/g, "<ms> ms)")
    .replaceAll(/"durationMilliseconds":\s*\d+/g, '"durationMilliseconds":<ms>')
    .replaceAll(
      /Diagnostics: [^\n]+\.jsonl/g,
      "Diagnostics: <diagnostics-file>",
    );
}

function normalizeJsonStdout(
  stdout: string,
  commandIdentity: string,
  runId: string,
  isNoteCheck: boolean,
): string {
  const base = stdout
    .replaceAll(runId, "<run-id>")
    .replace(
      `"commandIdentity":"${commandIdentity}"`,
      '"commandIdentity":"<identity>"',
    );
  return isNoteCheck
    ? normalizeNoteCheckText(base).replaceAll(
        /"file":"[^"]+\.jsonl"/g,
        '"file":"<diagnostics-file>"',
      )
    : base;
}

type AliasFixtures = ReturnType<typeof makeFixtures>;

function makeFixtures() {
  const wikiRoot = wikiFixture({
    "wiki/people/ada-lovelace.md": [
      "---",
      "type: entity",
      'title: "Ada Lovelace"',
      "status: active",
      'created: "2026-11-23"',
      'updated: "2026-11-23"',
      "tags: [vault-pilot]",
      "record_id: ada-lovelace",
      "family: person",
      'aliases: ["Ada"]',
      'contact_sources: ["google-contacts:people/c100"]',
      "---",
      "",
      "# Ada Lovelace",
      "",
      "## Context",
      "",
      "Ada Lovelace is a clean fixture note.",
      "",
    ].join("\n"),
  });
  const historyRoot = gitFixture("route-alias-history-");
  const historyRecord = "wiki/me/robin.md";
  mkdirSync(join(historyRoot, "wiki/me"), { recursive: true });
  writeFileSync(
    join(historyRoot, historyRecord),
    '---\ntitle: "Robin"\nfamily: me\n---\n\n# Robin\n\n## Identity\n\nFirst.\n',
  );
  const commitEnv = {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "Fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    GIT_AUTHOR_DATE: "2026-11-23T00:00:00Z",
    GIT_COMMITTER_DATE: "2026-11-23T00:00:00Z",
  };
  for (const args of [
    ["add", "--", historyRecord],
    ["commit", "-q", "-m", "initial"],
  ]) {
    const ran = Bun.spawnSync(["git", ...args], {
      cwd: historyRoot,
      env: commitEnv,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (ran.exitCode !== 0)
      throw new Error(`git ${args.join(" ")} failed: ${ran.stderr.toString()}`);
  }
  const gog = fakeGog([{ id: "people/c100", name: "Ada Lovelace" }]);
  return { wikiRoot, historyRoot, historyRecord, gog };
}

function argsFor(
  pair: RoutePair,
  fixtures: AliasFixtures,
): {
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string | undefined>>;
} {
  switch (pair.newIdentity) {
    case "wiki-personal.family.list":
    case "wiki-personal.family.render":
      return { args: [] };
    case "wiki-personal.family.check":
    case "wiki-personal.family.drift":
    case "wiki-personal.rename.plan":
    case "wiki-personal.note.check":
    case "wiki-personal.duplicate.check":
      return { args: ["--wiki", fixtures.wikiRoot] };
    case "wiki-personal.record.find":
      return { args: ["--wiki", fixtures.wikiRoot, "--query", "Ada"] };
    case "wiki-personal.contact.check":
      return {
        args: ["--wiki", fixtures.wikiRoot],
        env: { WIKI_GOG_PATH: fixtures.gog.path },
      };
    case "wiki-personal.section.history":
      return {
        args: [
          "--wiki",
          fixtures.historyRoot,
          "--record",
          fixtures.historyRecord,
        ],
      };
    default:
      throw new Error(`Unexpected pair: ${pair.newIdentity}`);
  }
}

test("all 10 singular routes match their aliases on stdout and aliases print the stderr notice", () => {
  const fixtures = makeFixtures();

  for (const pair of routePairs) {
    const { args, env } = argsFor(pair, fixtures);
    const notice = expectedNotice(pair);

    const newHuman = runCli([...pair.newRoute, ...args], env);
    const oldHuman = runCli([...pair.oldRoute, ...args], env);

    expect({ route: pair.newRoute, exitCode: newHuman.exitCode }).toEqual({
      route: pair.newRoute,
      exitCode: 0,
    });
    expect({ route: pair.oldRoute, exitCode: oldHuman.exitCode }).toEqual({
      route: pair.oldRoute,
      exitCode: 0,
    });
    expect(newHuman.stderr).toBe("");
    expect(oldHuman.stderr).toBe(notice);
    expect(newHuman.stdout.length).toBeGreaterThan(0);
    const isNoteCheck = pair.newIdentity === "wiki-personal.note.check";
    expect(
      isNoteCheck ? normalizeNoteCheckText(oldHuman.stdout) : oldHuman.stdout,
    ).toBe(
      isNoteCheck ? normalizeNoteCheckText(newHuman.stdout) : newHuman.stdout,
    );

    const newJson = runCli([...pair.newRoute, ...args, "--json"], env);
    const oldJson = runCli([...pair.oldRoute, ...args, "--json"], env);

    expect(newJson.exitCode).toBe(0);
    expect(oldJson.exitCode).toBe(0);
    expect(newJson.stderr).toBe("");
    expect(oldJson.stderr).toBe(notice);

    const newMeta = readEnvelopeIdentityAndRunId(newJson.stdout);
    const oldMeta = readEnvelopeIdentityAndRunId(oldJson.stdout);
    expect(newMeta.commandIdentity).toBe(pair.newIdentity);
    expect(oldMeta.commandIdentity).toBe(pair.oldIdentity);
    expect(
      normalizeJsonStdout(
        oldJson.stdout,
        oldMeta.commandIdentity,
        oldMeta.runId,
        isNoteCheck,
      ),
    ).toBe(
      normalizeJsonStdout(
        newJson.stdout,
        newMeta.commandIdentity,
        newMeta.runId,
        isNoteCheck,
      ),
    );
  }
});

test("help and discovery list every singular route and every old route marked as an alias", () => {
  const help = runCli(["--help"]);
  expect(help.exitCode).toBe(0);
  expect(help.stderr).toBe("");

  const discover = runCli(["--discover", "--json"]);
  expect(discover.exitCode).toBe(0);
  const { commands } = readObject(
    parseJson(discover.stdout, "discover"),
    "discover",
    (envelope) =>
      readObject(envelope["result"], "discover.result", (result, path) =>
        readObject(result["data"], `${path}.data`, (data, dataPath) => ({
          commands: readObjectArray(
            data["commands"],
            `${dataPath}.commands`,
            (item, itemPath) => ({
              commandIdentity: readString(
                item["commandIdentity"],
                `${itemPath}.commandIdentity`,
              ),
              route: readStringArray(item["route"], `${itemPath}.route`),
              summary: readString(item["summary"], `${itemPath}.summary`),
            }),
          ),
        })),
      ),
  );

  for (const pair of routePairs) {
    const canonical = commands.find(
      (item) => item.commandIdentity === pair.newIdentity,
    );
    const alias = commands.find(
      (item) => item.commandIdentity === pair.oldIdentity,
    );
    expect(canonical?.route).toEqual([...pair.newRoute]);
    expect(alias?.route).toEqual([...pair.oldRoute]);
    expect(alias?.summary).toContain(`Alias of "${pair.newRoute.join(" ")}".`);
    expect(help.stdout).toContain(
      `${pair.newRoute.join(" ")} (${pair.newIdentity})`,
    );
    expect(help.stdout).toContain(
      `${pair.oldRoute.join(" ")} (${pair.oldIdentity})  Alias of "${pair.newRoute.join(" ")}".`,
    );
  }
});

test("package.json check:notes runs the singular note check route and passes", () => {
  const manifest = readObject(
    parseJson(readFileSync(join(root, "package.json"), "utf8"), "package.json"),
    "package.json",
    (pkg) =>
      readObject(pkg["scripts"], "package.json.scripts", (scripts, path) => ({
        checkNotes: readString(scripts["check:notes"], `${path}.check:notes`),
      })),
  );
  expect(manifest.checkNotes).toContain("note check");
  expect(manifest.checkNotes).not.toContain("notes check");

  const ran = Bun.spawnSync(
    [process.execPath, "run", "--silent", "check:notes"],
    {
      cwd: root,
      env: {
        ...process.env,
        XDG_STATE_HOME: testFolder("check-notes-state-"),
      },
      stdout: "pipe",
      stderr: "pipe",
      timeout: 20_000,
    },
  );
  expect(ran.exitCode).toBe(0);
  expect(ran.stderr.toString()).toBe("");
});

function stripRunIdAndAvailablePaths(
  stdout: string,
  isNoteCheck: boolean,
): string {
  const { runId } = readEnvelopeIdentityAndRunId(stdout);
  const stripped = stdout
    .replace(`"runId":"${runId}",`, "")
    .replace(/,"availablePaths":\[[^\]]*\]/, "");
  return isNoteCheck
    ? normalizeNoteCheckText(stripped).replaceAll(
        /"file":"[^"]+\.jsonl"/g,
        '"file":"<diagnostics-file>"',
      )
    : stripped;
}

test("every alias matches main's old route stdout byte for byte apart from runId and availablePaths", () => {
  const fixtures = makeFixtures();
  const fixturesDir = join(root, "tests/fixtures/main-route-envelopes");

  for (const pair of routePairs) {
    const { args, env } = argsFor(pair, fixtures);
    const ran = runCli([...pair.oldRoute, ...args, "--json"], env);
    expect({ route: pair.oldRoute, exitCode: ran.exitCode }).toEqual({
      route: pair.oldRoute,
      exitCode: 0,
    });
    expect(ran.stderr).toBe(expectedNotice(pair));
    const expectedMainStdout = readFileSync(
      join(fixturesDir, `${pair.fixtureName}.stdout.txt`),
      "utf8",
    );
    const isNoteCheck = pair.oldIdentity === "wiki-personal.notes.check";
    expect(stripRunIdAndAvailablePaths(ran.stdout, isNoteCheck)).toBe(
      stripRunIdAndAvailablePaths(expectedMainStdout, isNoteCheck),
    );
  }
});
