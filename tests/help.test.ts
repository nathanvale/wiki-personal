import { expect, test } from "bun:test";
import {
  readObject,
  readObjectArray,
  readRecordArray,
  readString,
  readStringArray,
} from "./support/json.ts";
import { envelopeData, wiki, wikiFixture, wikiText } from "./support/wiki.ts";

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
  return readObject(value, path, (data, dataPath) => ({
    command: readObject(
      data["command"],
      `${dataPath}.command`,
      (command, commandPath) => ({
        commandIdentity: readString(
          command["commandIdentity"],
          `${commandPath}.commandIdentity`,
        ),
        route: readStringArray(command["route"], `${commandPath}.route`),
        summary: readString(command["summary"], `${commandPath}.summary`),
      }),
    ),
    input: readObject(
      data["input"],
      `${dataPath}.input`,
      (input, inputPath) => ({
        options: readObjectArray(
          input["options"],
          `${inputPath}.options`,
          (option, optionPath) => ({
            name: readString(option["name"], `${optionPath}.name`),
            summary: readString(option["summary"], `${optionPath}.summary`),
          }),
        ),
      }),
    ),
  }));
}

function described(): Described[] {
  const listed = readRecordArray(
    envelopeData(wiki("--discover").envelope)["commands"],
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
  expect(commands.length).toBe(27);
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
  expect(optionOf("wiki-personal.duplicate.check", "--wiki")).toContain(
    "wiki/ folder",
  );
  const notAWiki = wiki(
    "duplicate",
    "check",
    "--wiki",
    wikiFixture({ "notes/readme.md": "# Not a wiki\n" }),
  );
  expect([notAWiki.exitCode, notAWiki.envelope.message]).toEqual([
    3,
    "That path is not a wiki root: it has no wiki/ folder inside it.",
  ]);
});

const measuredHostedMaxMs = 4_949;
const helpTestLimitMs = Math.ceil((measuredHostedMaxMs * 3) / 1_000) * 1_000;

test(
  "help says how record find matches a name and what freshness report runs",
  () => {
    expect(optionOf("wiki-personal.record.find", "--query")).toContain(
      "part of a name",
    );
    expect(optionOf("wiki-personal.family.drift", "--gate-policy")).toContain(
      "Without it",
    );
    const freshness =
      described().find(
        (item) =>
          item.command.commandIdentity === "wiki-personal.freshness.report",
      )?.command.summary ?? "";
    expect(freshness).toContain("first failing day");
    expect(freshness).toContain("writes nothing");
  },
  helpTestLimitMs,
);
