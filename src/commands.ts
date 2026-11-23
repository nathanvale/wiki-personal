import type { commonCauses } from "agent-cli-kernel";
import { command } from "agent-cli-kernel";
import { evidenceCommands } from "./commands/evidence.ts";
import { familyCommands } from "./commands/families.ts";
import { filingCommands } from "./commands/filing.ts";
import { historyCommands } from "./commands/history.ts";
import { inboxShortlistCommand } from "./commands/inbox.ts";
import { notesCommands } from "./commands/notes.ts";
import { recordCommands } from "./commands/records.ts";

const noInput = {
  arguments: [],
  options: [],
  constraints: [],
  deadlineSupported: false,
  additionalArguments: false,
  additionalOptions: false,
} as const;

const noEffects = {
  completed: [],
  remaining: [],
  uncertain: [],
  inventoryComplete: true,
} as const;

const succeeded = "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses;

const status = command({
  identity: "wiki-personal.status",
  route: ["status"],
  summary: "Report that this command-line tool runs.",
  input: noInput,
  capabilities: {},
  run: (_input, context) =>
    context.result(
      {
        commandIdentity: "wiki-personal.status",
        causeCode: succeeded,
      },
      {
        message: "The command-line tool runs.",
        data: { ready: true },
        effects: noEffects,
      },
    ),
});

export const commands = [
  status,
  ...familyCommands,
  ...filingCommands,
  ...evidenceCommands,
  ...recordCommands,
  ...historyCommands,
  inboxShortlistCommand,
  ...notesCommands,
] as const;
