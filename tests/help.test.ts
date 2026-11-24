import { expect, test } from "bun:test";
import {
  readRecord,
  readRecordArray,
  readString,
  readStringArray,
} from "./support/json.ts";
import { wiki, wikiFixture, wikiText } from "./support/wiki.ts";

type Option = { readonly name: string; readonly summary: string };
type Described = {
  readonly command: {
    readonly commandIdentity: string;
    readonly route: readonly string[];
    readonly summary: string;
  };
  readonly input: { readonly options: readonly Option[] };
};

const kernelOwned = [
  "wiki-personal.command-discovery",
  "wiki-personal.discovery",
  "wiki-personal.dispatch",
  "wiki-personal.help",
];

function readDescribed(value: unknown, path: string): Described {
  const data = readRecord(value, path);
  const command = readRecord(data["command"], `${path}.command`);
  const input = readRecord(data["input"], `${path}.input`);
  return {
    command: {
      commandIdentity: readString(
        command["commandIdentity"],
        `${path}.command.commandIdentity`,
      ),
      route: readStringArray(command["route"], `${path}.command.route`),
      summary: readString(command["summary"], `${path}.command.summary`),
    },
    input: {
      options: readRecordArray(
        input["options"],
        `${path}.input.options`,
        (option, optionPath) => ({
          name: readString(option["name"], `${optionPath}.name`),
          summary: readString(option["summary"], `${optionPath}.summary`),
        }),
      ),
    },
  };
}

function described(): Described[] {
  const listed = readRecordArray(
    wiki("--discover").envelope.result.data["commands"],
    "data.commands",
    (command, path) =>
      readString(command["commandIdentity"], `${path}.commandIdentity`),
  );
  return listed
    .filter((identity) => !kernelOwned.includes(identity))
    .map((identity) =>
      readDescribed(
        wiki("--discover-command", identity).envelope.result.data,
        `discoverCommand(${identity})`,
      ),
    );
}

const optionOf = (identity: string, name: string) =>
  described()
    .find((item) => item.command.commandIdentity === identity)
    ?.input.options.find((option) => option.name === name)?.summary ?? "";

test("help lists every command with its route and summary", () => {
  const commands = described();
  const help = wikiText("--help");
  expect(help.exitCode).toBe(0);
  expect(commands.length).toBe(14);
  for (const { command } of commands)
    expect(help.text).toContain(
      `${command.route.join(" ")} (${command.commandIdentity})  ${command.summary}`,
    );
});

test("every option is described, and no help text says the table without saying which", () => {
  const commands = described();
  const texts = commands.flatMap((item) => [
    item.command.summary,
    ...item.input.options.map((option) => option.summary),
  ]);
  const options = commands.flatMap((item) => item.input.options);
  expect(options.length).toBeGreaterThan(9);
  expect(
    options
      .filter(
        (option) => option.summary.length < 25 || !option.summary.endsWith("."),
      )
      .map((option) => option.name),
  ).toEqual([]);
  expect(texts.filter((text) => /(?<!family )\btable\b/.test(text))).toEqual(
    [],
  );
});

test("help says what a wiki root looks like, and a wrong path is refused with the same words", () => {
  expect(optionOf("wiki-personal.duplicates.check", "--wiki")).toContain(
    "wiki/ folder",
  );
  const notAWiki = wiki(
    "duplicates",
    "check",
    "--wiki",
    wikiFixture({ "notes/readme.md": "# Not a wiki\n" }),
  );
  expect([notAWiki.exitCode, notAWiki.envelope.message]).toEqual([
    3,
    "That path is not a wiki root: it has no wiki/ folder inside it.",
  ]);
});

test("help says how find record matches a name and what freshness report runs", () => {
  expect(optionOf("wiki-personal.find.record", "--query")).toContain(
    "part of a name",
  );
  expect(optionOf("wiki-personal.families.drift", "--gate-policy")).toContain(
    "Without it",
  );
  const freshness =
    described().find(
      (item) =>
        item.command.commandIdentity === "wiki-personal.freshness.report",
    )?.command.summary ?? "";
  expect(freshness).toContain("first failing day");
  expect(freshness).toContain("writes nothing");
});
