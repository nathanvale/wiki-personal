import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  cleanTargetNote,
  makeFakeRumdl,
  readDiagnosticsEvents,
  runNotesCheck,
} from "./support/notes-check.ts";
import { root, wikiFixture } from "./support/wiki.ts";

test("refuses an unmapped rumdl rule with DOMAIN_NOTES_UNMAPPED_RULE, rumdl's own message, and a repair to add a mapping", () => {
  const folder = wikiFixture({
    "wiki/people/unmapped.md": cleanTargetNote,
  });
  const notePath = join(folder, "wiki/people/unmapped.md");
  const fakeRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.3.5"
  exit 0
fi
printf '[{"file":%s,"line":12,"column":1,"rule":"MD999","message":"Future rule triggered","severity":"warning","fixable":false}]\\n' '${JSON.stringify(notePath)}'
exit 1
`);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: fakeRumdl,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_UNMAPPED_RULE");
  expect(envelope.message).toContain("[note] wiki/people/unmapped.md:12");
  expect(envelope.message).toContain("MD999");
  expect(envelope.message).toContain("Future rule triggered");
  expect(envelope.message).toContain("mapping");
});

test("refuses when rumdl is missing with DOMAIN_NOTES_LINTER_MISSING and a repair", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const missingPath = join(folder, "no-such-rumdl");
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: missingPath,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_LINTER_MISSING");
  expect(envelope.message).toContain("0.3.5");
  expect(envelope.result.repairAction).toContain("bun install");
});

test("refuses when rumdl is at the wrong version with DOMAIN_NOTES_LINTER_VERSION_MISMATCH and a repair", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const wrongRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.4.0"
  exit 0
fi
exit 0
`);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: wrongRumdl,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe(
    "DOMAIN_NOTES_LINTER_VERSION_MISMATCH",
  );
  expect(envelope.message).toContain("0.4.0");
  expect(envelope.message).toContain("0.3.5");
  expect(envelope.result.repairAction).toContain("0.3.5");
});

test("refuses when rumdl fails unexpectedly with DOMAIN_NOTES_LINTER_FAILED", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const failingRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.3.5"
  exit 0
fi
echo "config parse error" >&2
exit 2
`);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: failingRumdl,
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_LINTER_FAILED");
  expect(envelope.message).toContain("config parse error");
});

test("refuses a path that is not a wiki root with DOMAIN_PRECONDITION_UNMET", () => {
  const notAWiki = wikiFixture({ "notes/readme.md": "# Not a wiki\n" });
  const { exitCode, envelope } = runNotesCheck(["--wiki", notAWiki]);
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
  expect(envelope.message).toBe(
    "That path is not a wiki root: it has no wiki/ folder inside it.",
  );
});

test("effective rumdl configuration from .rumdl.toml inherits the pinned agent-gates notes profile", () => {
  const effective = Bun.spawnSync(
    [
      join(root, "node_modules/.bin/rumdl"),
      "config",
      "--config",
      join(root, ".rumdl.toml"),
    ],
    { cwd: root, stdout: "pipe", stderr: "pipe" },
  );
  expect(effective.exitCode).toBe(0);
  const stdout = effective.stdout.toString();
  expect(stdout).toContain('flavor = "obsidian"');
  expect(stdout).toContain("cache = false");
  expect(stdout).toContain("respect_gitignore = true");
  expect(stdout).toContain('include = ["wiki/**/*.md", "templates/**/*.md"]');
  expect(stdout).toContain("front-matter-title = false");
  expect(stdout).toContain('front-matter-title = ""');
  expect(stdout).toContain('"MD001"');
  expect(stdout).toContain('"MD004"');
  expect(stdout).toContain('"MD025"');
  expect(stdout).toContain('"MD057"');
  expect(stdout).not.toContain('"MD013"');
  expect(stdout).not.toContain('"MD041"');
  expect(stdout).not.toContain('"MD043"');
  expect(stdout).not.toContain('"MD051"');
  expect(stdout).not.toContain('"MD071"');
  expect(stdout).not.toContain('"MD072"');
});

test("always invokes rumdl with --output-format json and --no-cache, and never passes --fix or another output format", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const argsFile = join(folder, "rumdl-args.txt");
  const spyRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.3.5"
  exit 0
fi
printf '%s\\n' "$@" > '${argsFile}'
printf '[]\\n'
exit 0
`);
  const { exitCode } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: spyRumdl,
  });
  expect(exitCode).toBe(0);
  const passedArgs = readFileSync(argsFile, "utf8")
    .trim()
    .split("\n")
    .filter((entry) => entry !== "");
  const formatIndices = passedArgs.flatMap((arg, index) =>
    arg === "--output-format" || arg.startsWith("--output-format=")
      ? [index]
      : [],
  );
  expect(formatIndices).toHaveLength(1);
  const formatIndex = formatIndices[0];
  expect(formatIndex).toBeDefined();
  if (formatIndex !== undefined) {
    expect(passedArgs[formatIndex]).toBe("--output-format");
    expect(passedArgs[formatIndex + 1]).toBe("json");
  }
  expect(passedArgs).toContain("--no-cache");
  expect(passedArgs).not.toContain("--fix");
  expect(passedArgs).not.toContain("--fix-only");
});

test("refuses with DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED and a repair when rumdl exceeds the duration budget", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const slowRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.3.5"
  exit 0
fi
bun -e 'const end = Date.now() + 25; while (Date.now() < end) {}'
printf '[]\\n'
exit 0
`);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: slowRumdl,
    WIKI_NOTES_CHECK_BUDGET_MS: "1",
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED");
  expect(envelope.result.data).toBeNull();
  expect(envelope.message).toContain("exceeding the 1 ms budget");
  expect(envelope.message).toContain("Repair:");

  const events = readDiagnosticsEvents(envelope);
  const completed = events.find(
    (entry) => entry["event"] === "notes.check.completed",
  );
  expect(completed?.["facts"]).toMatchObject({
    budgetMilliseconds: 1,
    budgetExceeded: true,
  });
});

test("still reports DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED when both Markdown findings and a budget overrun occur", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const notePath = join(folder, "wiki/people/ada-lovelace.md");
  const slowFindingRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.3.5"
  exit 0
fi
bun -e 'const end = Date.now() + 25; while (Date.now() < end) {}'
printf '[{"file":%s,"line":1,"column":1,"rule":"MD009","message":"Trailing spaces","severity":"warning","fixable":true}]\\n' '${JSON.stringify(notePath)}'
exit 1
`);
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: slowFindingRumdl,
    WIKI_NOTES_CHECK_BUDGET_MS: "1",
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe(
    "DOMAIN_NOTES_WHITESPACE_AND_ENCODING",
  );
  expect(envelope.message).toContain("MD009");
  expect(envelope.message).toContain("DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED");
  expect(envelope.message).toContain("exceeding the 1 ms budget");
});
