import { expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fakeGog } from "./support/contacts.ts";
import { gitFixture } from "./support/git-fixture.ts";
import {
  parseJson,
  readNumber,
  readObject,
  readObjectArray,
  readString,
  readStringArray,
} from "./support/json.ts";
import { testFolder } from "./support/test-folder.ts";
import { root, wikiFixture } from "./support/wiki.ts";

setDefaultTimeout(30_000);

type RouteSpec = {
  readonly fixtureName: string;
  readonly removedRoute: readonly [string, string];
  readonly route: readonly [string, string];
  readonly identity: string;
};

const singularRoutes: readonly RouteSpec[] = [
  {
    fixtureName: "family-check",
    removedRoute: ["families", "check"],
    route: ["family", "check"],
    identity: "wiki-personal.family.check",
  },
  {
    fixtureName: "family-drift",
    removedRoute: ["families", "drift"],
    route: ["family", "drift"],
    identity: "wiki-personal.family.drift",
  },
  {
    fixtureName: "family-list",
    removedRoute: ["families", "list"],
    route: ["family", "list"],
    identity: "wiki-personal.family.list",
  },
  {
    fixtureName: "family-render",
    removedRoute: ["families", "render"],
    route: ["family", "render"],
    identity: "wiki-personal.family.render",
  },
  {
    fixtureName: "rename-plan",
    removedRoute: ["renames", "plan"],
    route: ["rename", "plan"],
    identity: "wiki-personal.rename.plan",
  },
  {
    fixtureName: "note-check",
    removedRoute: ["notes", "check"],
    route: ["note", "check"],
    identity: "wiki-personal.note.check",
  },
  {
    fixtureName: "record-find",
    removedRoute: ["find", "record"],
    route: ["record", "find"],
    identity: "wiki-personal.record.find",
  },
  {
    fixtureName: "contact-check",
    removedRoute: ["contacts", "check"],
    route: ["contact", "check"],
    identity: "wiki-personal.contact.check",
  },
  {
    fixtureName: "duplicate-check",
    removedRoute: ["duplicates", "check"],
    route: ["duplicate", "check"],
    identity: "wiki-personal.duplicate.check",
  },
  {
    fixtureName: "section-history",
    removedRoute: ["sections", "history"],
    route: ["section", "history"],
    identity: "wiki-personal.section.history",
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
      XDG_STATE_HOME: testFolder("singular-route-state-"),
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

function readEnvelopeResult(stdout: string): {
  readonly commandIdentity: string;
  readonly causeCode: string;
  readonly outcome: string;
  readonly exitCode: number;
  readonly runId: string;
} {
  return readObject(parseJson(stdout, "envelope"), "envelope", (envelope) =>
    readObject(envelope["result"], "envelope.result", (result, path) => ({
      commandIdentity: readString(
        result["commandIdentity"],
        `${path}.commandIdentity`,
      ),
      causeCode: readString(result["causeCode"], `${path}.causeCode`),
      outcome: readString(result["outcome"], `${path}.outcome`),
      exitCode: readNumber(result["exitCode"], `${path}.exitCode`),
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

type RouteFixtures = ReturnType<typeof makeFixtures>;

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
  const historyRoot = gitFixture("singular-route-history-");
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
  spec: RouteSpec,
  fixtures: RouteFixtures,
): {
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string | undefined>>;
} {
  switch (spec.identity) {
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
      throw new Error(`Unexpected route: ${spec.identity}`);
  }
}

test("all 10 singular routes succeed and all 10 removed routes are declined as unknown commands", () => {
  const fixtures = makeFixtures();

  for (const spec of singularRoutes) {
    const { args, env } = argsFor(spec, fixtures);

    const human = runCli([...spec.route, ...args], env);
    expect({ route: spec.route, exitCode: human.exitCode }).toEqual({
      route: spec.route,
      exitCode: 0,
    });
    expect(human.stderr).toBe("");
    expect(human.stdout.length).toBeGreaterThan(0);

    const json = runCli([...spec.route, ...args, "--json"], env);
    expect({ route: spec.route, exitCode: json.exitCode }).toEqual({
      route: spec.route,
      exitCode: 0,
    });
    expect(json.stderr).toBe("");
    const meta = readEnvelopeResult(json.stdout);
    expect(meta.commandIdentity).toBe(spec.identity);

    const removedHuman = runCli([...spec.removedRoute, ...args], env);
    expect({
      route: spec.removedRoute,
      exitCode: removedHuman.exitCode,
    }).toEqual({
      route: spec.removedRoute,
      exitCode: 2,
    });
    expect(removedHuman.stdout).toBe("");
    expect(removedHuman.stderr).toContain("USAGE_UNKNOWN_COMMAND");

    const removedJson = runCli([...spec.removedRoute, ...args, "--json"], env);
    expect({
      route: spec.removedRoute,
      exitCode: removedJson.exitCode,
    }).toEqual({
      route: spec.removedRoute,
      exitCode: 2,
    });
    expect(removedJson.stderr).toBe("");
    const removedMeta = readEnvelopeResult(removedJson.stdout);
    expect(removedMeta.commandIdentity).toBe("wiki-personal.dispatch");
    expect(removedMeta.causeCode).toBe("USAGE_UNKNOWN_COMMAND");
    expect(removedMeta.outcome).toBe("refused");
    expect(removedMeta.exitCode).toBe(2);
  }
});

test("help and discovery list 17 commands with no removed route or identity, and removed route --help has no Renamed to line", () => {
  const help = runCli(["--help"]);
  expect(help.exitCode).toBe(0);
  expect(help.stderr).toBe("");

  const discover = runCli(["--discover", "--json"]);
  expect(discover.exitCode).toBe(0);
  expect(discover.stderr).toBe("");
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
              hasRenamedFrom: Object.hasOwn(item, "renamedFrom"),
            }),
          ),
        })),
      ),
  );

  const declaredCommands = commands.filter(
    (item) => item.route.length > 0 && !item.route[0]?.startsWith("--"),
  );
  expect(declaredCommands).toHaveLength(17);

  for (const spec of singularRoutes) {
    const removedIdentity = `wiki-personal.${spec.removedRoute.join(".")}`;
    const canonical = commands.find(
      (item) => item.commandIdentity === spec.identity,
    );
    const removed = commands.find(
      (item) => item.commandIdentity === removedIdentity,
    );
    expect(canonical?.route).toEqual([...spec.route]);
    expect(canonical?.hasRenamedFrom).toBe(false);
    expect(removed).toBeUndefined();
    expect(help.stdout).toContain(`${spec.route.join(" ")} (${spec.identity})`);
    expect(help.stdout).not.toContain(removedIdentity);
    expect(help.stdout).not.toContain(spec.removedRoute.join(" "));

    const removedHelp = runCli([...spec.removedRoute, "--help"]);
    expect(removedHelp.stderr).toBe("");
    expect(removedHelp.stdout).not.toContain("Renamed to");
    expect(removedHelp.stdout).toBe(help.stdout);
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
  const { runId } = readEnvelopeResult(stdout);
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

test("every singular route matches its pinned envelope stdout byte for byte apart from runId and availablePaths", () => {
  const fixtures = makeFixtures();
  const fixturesDir = join(root, "tests/fixtures/main-route-envelopes");

  for (const spec of singularRoutes) {
    const { args, env } = argsFor(spec, fixtures);
    const expectedStdout = readFileSync(
      join(fixturesDir, `${spec.fixtureName}.stdout.txt`),
      "utf8",
    );
    const isNoteCheck = spec.identity === "wiki-personal.note.check";
    const expectedStripped = stripRunIdAndAvailablePaths(
      expectedStdout,
      isNoteCheck,
    );

    const ran = runCli([...spec.route, ...args, "--json"], env);
    expect({ route: spec.route, exitCode: ran.exitCode }).toEqual({
      route: spec.route,
      exitCode: 0,
    });
    expect(ran.stderr).toBe("");
    expect(stripRunIdAndAvailablePaths(ran.stdout, isNoteCheck)).toBe(
      expectedStripped,
    );
  }
});
