import { expect, test } from "bun:test";
import {
  readObject,
  readObjectArray,
  readString,
  readStringArray,
} from "./support/json.ts";
import { envelopeData, wiki, wikiFixture, wikiText } from "./support/wiki.ts";

type CommandSummary = {
  readonly commandIdentity: string;
  readonly route: readonly string[];
  readonly summary: string;
};
type Option = { readonly name: string; readonly summary: string };
type Described = {
  readonly command: CommandSummary;
  readonly input: { readonly options: readonly Option[] };
};

const kernelOwned = [
  "wiki-personal.command-discovery",
  "wiki-personal.discovery",
  "wiki-personal.dispatch",
  "wiki-personal.full-discovery",
  "wiki-personal.help",
  "wiki-personal.version",
];

function readCommandSummary(
  command: Record<string, unknown>,
  commandPath: string,
): CommandSummary {
  return {
    commandIdentity: readString(
      command["commandIdentity"],
      `${commandPath}.commandIdentity`,
    ),
    route: readStringArray(command["route"], `${commandPath}.route`),
    summary: readString(command["summary"], `${commandPath}.summary`),
  };
}

function readDescribed(value: unknown, path: string): Described {
  return readObject(value, path, (data, dataPath) => ({
    command: readObject(
      data["command"],
      `${dataPath}.command`,
      readCommandSummary,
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

let cachedListed: readonly CommandSummary[] | undefined;
const cachedDescribedByIdentity = new Map<string, Described>();

function listed(): readonly CommandSummary[] {
  if (cachedListed === undefined) {
    cachedListed = readObjectArray(
      envelopeData(wiki("--discover").envelope)["commands"],
      "data.commands",
      readCommandSummary,
    ).filter((command) => !kernelOwned.includes(command.commandIdentity));
  }
  return cachedListed;
}

function describeCommand(identity: string): Described {
  const existing = cachedDescribedByIdentity.get(identity);
  if (existing !== undefined) return existing;
  const result = readDescribed(
    wiki("--discover-command", identity).envelope.result.data,
    `discoverCommand(${identity})`,
  );
  cachedDescribedByIdentity.set(identity, result);
  return result;
}

function described(): readonly Described[] {
  return listed().map((command) => describeCommand(command.commandIdentity));
}

const optionOf = (identity: string, name: string) =>
  describeCommand(identity).input.options.find((option) => option.name === name)
    ?.summary ?? "";

test("help lists every command with its route and summary", () => {
  const commands = listed();
  const help = wikiText("--help");
  expect(help.exitCode).toBe(0);
  expect(commands.length).toBe(17);
  for (const command of commands)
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
      listed().find(
        (command) =>
          command.commandIdentity === "wiki-personal.freshness.report",
      )?.summary ?? "";
    expect(freshness).toContain("first failing day");
    expect(freshness).toContain("writes nothing");
  },
  helpTestLimitMs,
);
