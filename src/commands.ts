import type { commonCauses } from "agent-cli-kernel";
import { command } from "agent-cli-kernel";
import { contactsCheckCommand } from "./contacts/check.ts";
import { duplicatesCheck } from "./duplicates/check.ts";
import { evidenceCheck } from "./evidence/check.ts";
import { familiesCheck } from "./families/check.ts";
import { familiesDrift } from "./families/drift.ts";
import { familiesList } from "./families/list.ts";
import { familiesRender } from "./families/render.ts";
import { filingCommands } from "./filing/plan.ts";
import { findRecord } from "./find/record.ts";
import { freshnessReport } from "./freshness/report.ts";
import { inboxShortlistCommand } from "./inbox/shortlist.ts";
import { noteNamePlan } from "./note-name/plan.ts";
import { notesCheck } from "./notes/check.ts";
import { renamesPlan } from "./renames/plan.ts";
import { sectionsHistory } from "./sections/history.ts";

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
  familiesList,
  familiesRender,
  familiesCheck,
  familiesDrift,
  renamesPlan,
  ...filingCommands,
  evidenceCheck,
  freshnessReport,
  duplicatesCheck,
  findRecord,
  sectionsHistory,
  inboxShortlistCommand,
  notesCheck,
  contactsCheckCommand,
  noteNamePlan,
] as const;
