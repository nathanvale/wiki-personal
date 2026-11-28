import { resolve } from "node:path";
import { command, commonCauses, station } from "agent-cli-kernel";
import type { stateAddon } from "agent-cli-kernel/addons/state";
import { contactCheckCommand } from "./contact/check.ts";
import { duplicateCheck } from "./duplicate/check.ts";
import { evidenceCheck } from "./evidence/check.ts";
import { familyCheck } from "./family/check.ts";
import { familyDrift } from "./family/drift.ts";
import { familyList } from "./family/list.ts";
import { familyRender } from "./family/render.ts";
import { filingCommands } from "./filing/plan.ts";
import { freshnessReport } from "./freshness/report.ts";
import { inboxShortlistCommand } from "./inbox/shortlist.ts";
import { wikiCoreFor } from "agent-wiki-core/commands";
import { noteNameApplyFor } from "./note-name/apply.ts";
import { noteNamePlanFor } from "./note-name/plan.ts";
import {
  noteNameApplyIdentity,
  unfinishedCaseForOperation,
} from "./note-name/unfinished.ts";
import { recordFind } from "./record/record.ts";
import { renamePlan } from "./rename/plan.ts";
import { sectionHistoryCommand } from "./section/history.ts";
import { wikiCauses } from "./shared/causes.ts";
import { canonicalRoutes, routeName } from "./shared/routes.ts";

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
      text: `Repair the state folder, then run ${routeName("status")} again.`,
    },
  },
  independentObservable: "wiki-personal.status:unreadable",
});

function statusCommand(state?: StateAddon) {
  return command({
    identity: "wiki-personal.status",
    route: canonicalRoutes.status,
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

const repoRoot = resolve(import.meta.dirname, "..");

const readOnlyCommands = [
  familyList,
  familyRender,
  familyCheck,
  familyDrift,
  renamePlan,
  ...filingCommands,
  evidenceCheck,
  freshnessReport,
  duplicateCheck,
  recordFind,
  sectionHistoryCommand,
  inboxShortlistCommand,
  ...wikiCoreFor("wiki-personal", { repoRoot, environment: process.env }),
  contactCheckCommand,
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
