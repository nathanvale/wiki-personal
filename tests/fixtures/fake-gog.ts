import { appendFileSync, readFileSync } from "node:fs";
import {
  parseJson,
  readNullableString,
  readNumber,
  readObject,
  readObjectArray,
  readOptionalString,
  readString,
} from "../support/json.ts";

type FakeContact = { readonly id: string; readonly name: string };
type FakeFailureOutput =
  | "json"
  | "stdout-text"
  | "stderr-text"
  | "warning-then-stdout-text";
type FakeFailure = {
  readonly exitCode: number;
  readonly errorClass: string;
  readonly message: string;
  readonly output?: FakeFailureOutput;
  readonly jsonCode?: number;
};
type FakeAnswers = {
  readonly contacts: readonly FakeContact[];
  readonly failure: FakeFailure | null;
  readonly stdout: string | null;
};

function readFailureOutput(
  value: unknown,
  path: string,
): FakeFailureOutput | undefined {
  const output = readOptionalString(value, path);
  if (
    output === undefined ||
    output === "json" ||
    output === "stdout-text" ||
    output === "stderr-text" ||
    output === "warning-then-stdout-text"
  )
    return output;
  throw new Error(`Unexpected failure output at ${path}: ${output}`);
}

function readFailure(value: unknown, path: string): FakeFailure | null {
  if (value === null) return null;
  return readObject(value, path, (record, recordPath) => {
    const output = readFailureOutput(record["output"], `${recordPath}.output`);
    const jsonCode =
      record["jsonCode"] === undefined
        ? undefined
        : readNumber(record["jsonCode"], `${recordPath}.jsonCode`);
    return {
      exitCode: readNumber(record["exitCode"], `${recordPath}.exitCode`),
      errorClass: readString(record["errorClass"], `${recordPath}.errorClass`),
      message: readString(record["message"], `${recordPath}.message`),
      ...(output === undefined ? {} : { output }),
      ...(jsonCode === undefined ? {} : { jsonCode }),
    };
  });
}

const argv = process.argv.slice(2);
appendFileSync(
  process.env["FAKE_GOG_ARGV_LOG"] ?? "",
  `${JSON.stringify(argv)}\n`,
);
const answers: FakeAnswers = readObject(
  parseJson(
    readFileSync(process.env["FAKE_GOG_ANSWERS"] ?? "", "utf8"),
    "answers",
  ),
  "answers",
  (record, path) => ({
    contacts: readObjectArray(
      record["contacts"],
      `${path}.contacts`,
      (contact, contactPath) => ({
        id: readString(contact["id"], `${contactPath}.id`),
        name: readString(contact["name"], `${contactPath}.name`),
      }),
    ),
    failure: readFailure(record["failure"], `${path}.failure`),
    stdout: readNullableString(record["stdout"], `${path}.stdout`),
  }),
);

function finish(exitCode: number, stdout: string, stderr = ""): never {
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exit(exitCode);
}

function refuse(failure: FakeFailure): never {
  if (failure.output === "stdout-text")
    finish(failure.exitCode, `${failure.message}\n`);
  if (failure.output === "stderr-text")
    finish(failure.exitCode, "", `${failure.message}\n`);
  if (failure.output === "warning-then-stdout-text")
    finish(
      failure.exitCode,
      `${failure.message}\n`,
      "WARN: falling back to the default config\n",
    );
  const error = {
    class: failure.errorClass,
    code: failure.jsonCode ?? failure.exitCode,
    message: failure.message,
  };
  finish(
    failure.exitCode,
    `${JSON.stringify({ error })}\n`,
    `${failure.message}\n`,
  );
}

if (answers.failure !== null) refuse(answers.failure);

const [subcommand] = argv.slice(argv.indexOf("contacts") + 1);
const value = argv.at(-1) ?? "";

if (answers.stdout !== null) finish(0, answers.stdout);

const nameWords = (name: string) => name.toLowerCase().split(/\s+/);

if (subcommand === "get") {
  const contact = answers.contacts.find((item) => item.id === value);
  if (contact === undefined)
    refuse({
      exitCode: 5,
      errorClass: "not_found",
      message:
        "Google API error (404 notFound): Requested entity was not found.",
    });
  finish(
    0,
    JSON.stringify({
      contact: {
        resourceName: contact.id,
        names: [
          {
            displayName: `${contact.name} (other)`,
            metadata: { primary: false },
          },
          { displayName: contact.name, metadata: { primary: true } },
        ],
      },
    }),
  );
}

if (subcommand === "search") {
  const query = value.toLowerCase();
  const found = answers.contacts.filter((item) =>
    nameWords(item.name).some((word) => word.startsWith(query)),
  );
  finish(
    0,
    JSON.stringify({
      contacts: found.map((item) => ({
        resource: item.id,
        name: item.name,
        email: "",
        phone: "",
      })),
    }),
  );
}

finish(2, "", `fake gog does not answer ${subcommand ?? "nothing"}\n`);
