import { appendFileSync, readFileSync } from "node:fs";

type FakeContact = { readonly id: string; readonly name: string };
type FakeFailure = {
  readonly exitCode: number;
  readonly errorClass: string;
  readonly message: string;
  readonly output?:
    | "json"
    | "stdout-text"
    | "stderr-text"
    | "warning-then-stdout-text";
  readonly jsonCode?: number;
};
type FakeAnswers = {
  readonly contacts: readonly FakeContact[];
  readonly failure: FakeFailure | null;
  readonly stdout: string | null;
};

const argv = process.argv.slice(2);
appendFileSync(
  process.env["FAKE_GOG_ARGV_LOG"] ?? "",
  `${JSON.stringify(argv)}\n`,
);
const answers = JSON.parse(
  readFileSync(process.env["FAKE_GOG_ANSWERS"] ?? "", "utf8"),
) as FakeAnswers;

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
