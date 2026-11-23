import { resolve } from "node:path";
import type { commonCauses } from "agent-cli-kernel";
import { command, station } from "agent-cli-kernel";
import { wikiCauses } from "../notes/causes.ts";
import {
  defaultNotesBudgetMilliseconds,
  defaultNotesTimeoutMilliseconds,
  runNotesCheck,
} from "../notes/check.ts";
import { pinnedRumdlVersion } from "../notes/rules.ts";
import { programPath } from "./program-path.ts";
import { refused, report, wikiInput } from "./shared.ts";

const notesCheckIdentity = "wiki-personal.notes.check";
const defaultRepoRoot = resolve(import.meta.dirname, "../..");

let rumdlOverride: string | undefined;
let configOverride: string | undefined;
let budgetOverride = defaultNotesBudgetMilliseconds;
let timeoutOverride = defaultNotesTimeoutMilliseconds;

function parsePositiveMilliseconds(
  value: string | undefined,
  fallback: number,
): number {
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function useRumdlOverride(value: string | undefined): void {
  rumdlOverride = value;
}

export function useRumdlConfigOverride(value: string | undefined): void {
  configOverride = value;
}

export function useNotesBudgetOverride(value: string | undefined): void {
  budgetOverride = parsePositiveMilliseconds(
    value,
    defaultNotesBudgetMilliseconds,
  );
}

export function useNotesTimeoutOverride(value: string | undefined): void {
  timeoutOverride = parsePositiveMilliseconds(
    value,
    defaultNotesTimeoutMilliseconds,
  );
}

const stationWords = {
  retryDelayPolicy: { kind: "none" },
  reachability: "required",
  unreachableRationale: null,
} as const;

const notesCheck = command({
  identity: notesCheckIdentity,
  route: ["notes", "check"],
  summary:
    "Check Markdown in the wiki folder and family templates with pinned rumdl, reporting findings with repairs. It writes nothing.",
  input: wikiInput,
  capabilities: { programs: true, diagnostics: true },
  stations: [
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
      trigger: "Every note and family template passed the Markdown check.",
      repairAction: null,
      guidance: { next: { kind: "done" } },
      independentObservable: `${notesCheckIdentity}:clean`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode:
        "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
      trigger: "The wiki root or rumdl settings file cannot be used as given.",
      repairAction:
        "Check that the --wiki path contains a wiki/ folder and that .rumdl.toml exists in the repository root, then run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Correct the wiki root path or restore .rumdl.toml, then run notes check again.",
        },
      },
      independentObservable: `${notesCheckIdentity}:precondition`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_LINTER_MISSING",
      trigger: `Pinned rumdl ${pinnedRumdlVersion} is missing or not executable.`,
      repairAction: `Run bun install --frozen-lockfile in the repository root to install pinned rumdl ${pinnedRumdlVersion}.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Run bun install --frozen-lockfile to install pinned rumdl ${pinnedRumdlVersion}, then run notes check again.`,
        },
      },
      independentObservable: `${notesCheckIdentity}:linter-missing`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_LINTER_VERSION_MISMATCH",
      trigger: `The installed rumdl binary does not match pinned version ${pinnedRumdlVersion}.`,
      repairAction: `Run bun install --frozen-lockfile so the installed rumdl matches pinned version ${pinnedRumdlVersion}.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Reinstall dependencies with bun install --frozen-lockfile to restore rumdl ${pinnedRumdlVersion}, then run notes check again.`,
        },
      },
      independentObservable: `${notesCheckIdentity}:version-mismatch`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_LINTER_FAILED",
      trigger:
        "rumdl timed out, exited with an unexpected status, reported an unknown configured rule, produced unreadable JSON output, or .rumdl.toml could not be read or parsed.",
      repairAction:
        "Inspect the rumdl output in the message and verify .rumdl.toml syntax, then run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Inspect the rumdl failure details and .rumdl.toml, fix the setup, and run notes check again.",
        },
      },
      independentObservable: `${notesCheckIdentity}:linter-failed`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED",
      trigger: `rumdl check took longer than the ${String(defaultNotesBudgetMilliseconds)} ms duration budget.`,
      repairAction:
        "Inspect the diagnostics log for slow files or oversized generated assets under wiki/ or templates/, exclude non-wiki outputs via .gitignore, and run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Inspect the diagnostics log for the cause of the slowdown, remove or ignore oversized non-wiki files, and run notes check again.",
        },
      },
      independentObservable: `${notesCheckIdentity}:budget-exceeded`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_BROKEN_LINKS",
      trigger: "One or more notes contain broken or malformed links.",
      repairAction:
        "Point each broken link at an existing record using find record, fix malformed link syntax, or remove the link, then run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Apply each link Repair named in the message (use find record to locate an existing record), then run notes check again.",
        },
      },
      independentObservable: `${notesCheckIdentity}:broken-links`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_HEADING_STRUCTURE",
      trigger:
        "One or more notes break heading level, spacing, or properties-block structure rules.",
      repairAction:
        "Apply each heading Repair named in the message so headings increment cleanly without skipping levels, then run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Fix each heading finding named in the message, then run notes check again.",
        },
      },
      independentObservable: `${notesCheckIdentity}:heading-structure`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_LIST_AND_TABLE_FORMAT",
      trigger:
        "One or more notes use inconsistent list markers, list spacing, blockquote spacing, or table columns.",
      repairAction:
        "Apply each list or table Repair named in the message (use '-' bullets consistently), then run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Fix each list or table finding named in the message, then run notes check again.",
        },
      },
      independentObservable: `${notesCheckIdentity}:list-and-table`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_CODE_AND_INLINE_SYNTAX",
      trigger:
        "One or more notes contain malformed code fences, emphasis markers, or inline HTML.",
      repairAction:
        "Apply each code-fence or inline Markdown Repair named in the message, then run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Fix each code or inline syntax finding named in the message, then run notes check again.",
        },
      },
      independentObservable: `${notesCheckIdentity}:code-and-inline`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_WHITESPACE_AND_ENCODING",
      trigger:
        "One or more notes contain trailing whitespace, tabs, encoding findings, or merge conflict markers.",
      repairAction:
        "Apply each whitespace or encoding Repair named in the message, then run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Fix each whitespace or encoding finding named in the message, then run notes check again.",
        },
      },
      independentObservable: `${notesCheckIdentity}:whitespace-and-encoding`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: notesCheckIdentity,
      causeCode: "DOMAIN_NOTES_UNMAPPED_RULE",
      trigger:
        "rumdl reported a rule that does not yet have a wiki repair mapping.",
      repairAction:
        "Add a repair mapping for the reported rumdl rule in src/notes/rules.ts and fix the note, then run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Add the missing rule mapping in src/notes/rules.ts, fix the finding, and run notes check again.",
        },
      },
      independentObservable: `${notesCheckIdentity}:unmapped-rule`,
    }),
  ],
  run: async (input, context) => {
    const outcome = await runNotesCheck({
      repoRoot: defaultRepoRoot,
      wikiRoot: resolve(input["--wiki"]),
      rumdlOverride,
      configOverride,
      budgetMilliseconds: budgetOverride,
      timeoutMilliseconds: timeoutOverride,
      programs: context.programs,
      diagnostics: context.diagnostics,
      parsePath: programPath,
    });
    if (outcome.kind === "passed") {
      return context.result(
        {
          commandIdentity: notesCheckIdentity,
          causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
        },
        report(outcome.message, outcome.data),
      );
    }
    return context.result(
      {
        commandIdentity: notesCheckIdentity,
        causeCode: outcome.causeCode,
      },
      refused(outcome.message),
    );
  },
});

export const notesCommands = [notesCheck] as const;
