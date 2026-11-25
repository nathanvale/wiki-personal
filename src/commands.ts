import { command, commonCauses, station } from "agent-cli-kernel";
import type { stateAddon } from "agent-cli-kernel/addons/state";
import { contactCheckCommand, contactsCheckAlias } from "./contacts/check.ts";
import { duplicateCheck, duplicatesCheckAlias } from "./duplicates/check.ts";
import { evidenceCheck } from "./evidence/check.ts";
import { familiesCheckAlias, familyCheck } from "./families/check.ts";
import { familiesDriftAlias, familyDrift } from "./families/drift.ts";
import { familiesListAlias, familyList } from "./families/list.ts";
import { familiesRenderAlias, familyRender } from "./families/render.ts";
import { filingCommands } from "./filing/plan.ts";
import { findRecordAlias, recordFind } from "./find/record.ts";
import { freshnessReport } from "./freshness/report.ts";
import { inboxShortlistCommand } from "./inbox/shortlist.ts";
import { noteNameApplyFor } from "./note-name/apply.ts";
import { noteNamePlanFor } from "./note-name/plan.ts";
import {
  noteNameApplyIdentity,
  unfinishedCaseForOperation,
} from "./note-name/unfinished.ts";
import { noteCheck, notesCheckAlias } from "./notes/check.ts";
import { renamePlan, renamesPlanAlias } from "./renames/plan.ts";
import {
  sectionHistoryCommand,
  sectionsHistoryAlias,
} from "./sections/history.ts";
import { wikiCauses } from "./shared/causes.ts";

type StateAddon = ReturnType<typeof stateAddon>;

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

const stationWords = {
  retryDelayPolicy: { kind: "none" },
  reachability: "required",
  unreachableRationale: null,
} as const;

const statusStation = station(wikiCauses, {
  ...stationWords,
  commandIdentity: "wiki-personal.status",
  causeCode: succeeded,
  trigger: "The command-line tool ran and inspected state.",
  repairAction: null,
  guidance: {
    next: {
      kind: "instruction",
      text: "Check any unfinished operations before applying another change to the same wiki.",
    },
  },
  independentObservable: "wiki-personal.status:ready",
});

const statusUnreadableStation = station(wikiCauses, {
  ...stationWords,
  commandIdentity: "wiki-personal.status",
  causeCode: "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
  trigger: "The state store is unreadable or corrupt.",
  repairAction: "Read the message and repair the state folder.",
  guidance: {
    next: {
      kind: "instruction",
      text: "Repair the state folder, then run status again.",
    },
  },
  independentObservable: "wiki-personal.status:unreadable",
});

function statusCommand(state?: StateAddon) {
  return command({
    identity: "wiki-personal.status",
    route: ["status"],
    summary:
      "Report that this command-line tool runs and list any unfinished state operations.",
    input: noInput,
    capabilities: {},
    stations: [statusStation, statusUnreadableStation],
    run: async (_input, context) => {
      const report = state?.report();
      if (report !== undefined && !report.ok && report.reason !== "missing") {
        return context.result(
          {
            commandIdentity: "wiki-personal.status",
            causeCode:
              "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
          },
          {
            message: `The state store is ${report.reason}.`,
            data: null,
            effects: noEffects,
          },
        );
      }
      const unfinished =
        state !== undefined && report !== undefined && report.ok
          ? await Promise.all(
              report.unfinished.map(async (entry) => {
                const noteName =
                  entry.commandIdentity === noteNameApplyIdentity
                    ? await unfinishedCaseForOperation(state, entry.operationId)
                    : null;
                return {
                  operationId: entry.operationId,
                  commandIdentity: entry.commandIdentity,
                  effects: entry.effects,
                  ...(noteName === null
                    ? {}
                    : {
                        locations: noteName.locations,
                        differs: noteName.differs,
                      }),
                };
              }),
            )
          : [];
      return context.result(
        {
          commandIdentity: "wiki-personal.status",
          causeCode: succeeded,
        },
        {
          message:
            unfinished.length === 0
              ? "The command-line tool runs."
              : `The command-line tool runs (${unfinished.length} unfinished operations).`,
          data: { ready: true, unfinished },
          effects: noEffects,
        },
      );
    },
  });
}

const readOnlyCommands = [
  familyList,
  familiesListAlias,
  familyRender,
  familiesRenderAlias,
  familyCheck,
  familiesCheckAlias,
  familyDrift,
  familiesDriftAlias,
  renamePlan,
  renamesPlanAlias,
  ...filingCommands,
  evidenceCheck,
  freshnessReport,
  duplicateCheck,
  duplicatesCheckAlias,
  recordFind,
  findRecordAlias,
  sectionHistoryCommand,
  sectionsHistoryAlias,
  inboxShortlistCommand,
  noteCheck,
  notesCheckAlias,
  contactCheckCommand,
  contactsCheckAlias,
] as const;

export const commands = [
  statusCommand(),
  ...readOnlyCommands,
  noteNamePlanFor(),
] as const;

export function commandsFor(state: StateAddon) {
  return [
    statusCommand(state),
    ...readOnlyCommands,
    noteNamePlanFor(state),
    noteNameApplyFor(state),
  ] as const;
}
