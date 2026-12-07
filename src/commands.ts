import { resolve } from "node:path";
import type { stateAddon } from "agent-cli-kernel/addons/state";
import { wikiCoreFor } from "agent-wiki-core/commands";
import { contactCheckCommand } from "./contact/check.ts";
import { inboxShortlistCommand } from "./inbox/shortlist.ts";
import { noteNameApplyFor } from "./note-name/apply.ts";
import { noteNamePlanFor } from "./note-name/plan.ts";
import { recordFind } from "./record/record.ts";
import { crossRecordRules, noteRules } from "./shared/wiki-rules.ts";

type StateAddon = ReturnType<typeof stateAddon>;

const repoRoot = resolve(import.meta.dirname, "..");

const coreOptions = {
  repoRoot,
  environment: process.env,
  calendar: { timeZone: "Australia/Melbourne" },
  noteRules,
  crossRecordRules,
} as const;

const localReadOnlyCommands = [
  recordFind,
  inboxShortlistCommand,
  contactCheckCommand,
] as const;

export const commands = [
  ...localReadOnlyCommands,
  ...wikiCoreFor("wiki-personal", coreOptions),
] as const;

export function commandsFor(state: StateAddon) {
  return [
    ...localReadOnlyCommands,
    ...wikiCoreFor("wiki-personal", {
      ...coreOptions,
      state,
    }),
    noteNamePlanFor(state),
    noteNameApplyFor(state),
  ] as const;
}
