import { resolve } from "node:path";
import { command, commonCauses, station } from "agent-cli-kernel";
import type { stateAddon } from "agent-cli-kernel/addons/state";
import { contactCheckCommand } from "./contact/check.ts";
import { duplicateCheck } from "./duplicate/check.ts";
import { evidenceCheck } from "./evidence/check.ts";
import { filingCommands } from "./filing/plan.ts";
import { freshnessReport } from "./freshness/report.ts";
import { inboxShortlistCommand } from "./inbox/shortlist.ts";
import { wikiCoreFor } from "agent-wiki-core/commands";
import { noteNameApplyFor } from "./note-name/apply.ts";
import { noteNamePlanFor } from "./note-name/plan.ts";
import { unfinishedOperationForStatus } from "./note-name/unfinished.ts";
import type { UnfinishedWikiScope } from "./note-name/unfinished.ts";
import { recordFind } from "./record/record.ts";
import { renamePlan } from "./rename/plan.ts";
import { sectionHistoryCommand } from "./section/history.ts";
import { wikiCauses } from "./shared/causes.ts";
import { canonicalRoutes, routeName } from "./shared/routes.ts";
import { noteRules } from "./shared/wiki-rules.ts";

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
      text: "Check each unfinished operation's wiki root before applying another change to that wiki; a run for a wiki that no longer exists blocks nothing.",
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

function formatStatusMessage(scopes: readonly UnfinishedWikiScope[]): string {
  if (scopes.length === 0) return "The command-line tool runs.";
  let existing = 0;
  let missing = 0;
  let unscoped = 0;
  for (const scope of scopes) {
    switch (scope.kind) {
      case "existing":
        existing += 1;
        break;
      case "missing":
        missing += 1;
        break;
      case "unscoped":
        unscoped += 1;
        break;
      default: {
        const unhandled: never = scope;
        return unhandled;
      }
    }
  }
  const existingPart = `${existing} unfinished ${existing === 1 ? "operation" : "operations"} for ${existing === 1 ? "an existing wiki" : "existing wikis"}`;
  const missingPart = `${missing} for ${missing === 1 ? "a wiki that no longer exists" : "wikis that no longer exist"}`;
  const unscopedPart = unscoped > 0 ? `; ${unscoped} with no wiki scope` : "";
  return `The command-line tool runs (${existingPart}; ${missingPart}${unscopedPart}).`;
}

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
      const inspected =
        state !== undefined && report !== undefined && report.ok
          ? await Promise.all(
              report.unfinished.map(async (entry) => {
                const details = await unfinishedOperationForStatus(
                  state,
                  entry,
                );
                const wikiFields =
                  details.wikiScope.kind === "unscoped"
                    ? { wikiRoot: null, wikiExists: null }
                    : {
                        wikiRoot: details.wikiScope.wikiRoot,
                        wikiExists: details.wikiScope.kind === "existing",
                      };
                return {
                  wikiScope: details.wikiScope,
                  output: {
                    operationId: entry.operationId,
                    commandIdentity: entry.commandIdentity,
                    effects: entry.effects,
                    ...wikiFields,
                    ...(details.noteName === null
                      ? {}
                      : {
                          locations: details.noteName.locations,
                          differs: details.noteName.differs,
                        }),
                  },
                };
              }),
            )
          : [];
      const unfinished = inspected.map((item) => item.output);
      return context.result(
        {
          commandIdentity: "wiki-personal.status",
          causeCode: succeeded,
        },
        {
          message: formatStatusMessage(inspected.map((item) => item.wikiScope)),
          data: { ready: true, unfinished },
          effects: noEffects,
        },
      );
    },
  });
}

const repoRoot = resolve(import.meta.dirname, "..");

const coreOptions = {
  repoRoot,
  environment: process.env,
  noteRules,
} as const;

const localReadOnlyCommands = [
  renamePlan,
  ...filingCommands,
  evidenceCheck,
  freshnessReport,
  duplicateCheck,
  recordFind,
  sectionHistoryCommand,
  inboxShortlistCommand,
  contactCheckCommand,
] as const;

export const commands = [
  statusCommand(),
  ...localReadOnlyCommands,
  ...wikiCoreFor("wiki-personal", coreOptions),
  noteNamePlanFor(),
] as const;

export function commandsFor(state: StateAddon) {
  return [
    statusCommand(state),
    ...localReadOnlyCommands,
    ...wikiCoreFor("wiki-personal", {
      ...coreOptions,
      state,
    }),
    noteNamePlanFor(state),
    noteNameApplyFor(state),
  ] as const;
}
