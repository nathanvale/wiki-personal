import { resolve } from "node:path";
import type { commonCauses } from "agent-cli-kernel";
import { command, station } from "agent-cli-kernel";
import { wikiCauses } from "../shared/causes.ts";
import {
  defaultNotesBudgetMilliseconds,
  defaultNotesTimeoutMilliseconds,
  runNotesCheck,
} from "../notes/check.ts";
import { pinnedRumdlVersion } from "../notes/rules.ts";
import { canonicalWikiRoot } from "../shared/markdown-files.ts";
import { programPath } from "../shared/program-path.ts";
import { refused, report, wikiInput } from "../shared/wiki-command.ts";

const notesCheckIdentity = "wiki-personal.notes.check";
const defaultRepoRoot = resolve(import.meta.dirname, "../..");

type NotesEnvironment = Readonly<Record<string, string | undefined>>;

type ParsedOverride<Value> = {
  readonly value: Value;
  readonly problem: string | null;
};

type NotesOverrides = {
  readonly rumdlPath: string | undefined;
  readonly configPath: string | undefined;
  readonly budgetMilliseconds: number;
  readonly timeoutMilliseconds: number;
  readonly problems: readonly string[];
};

let overrides: NotesOverrides = {
  rumdlPath: undefined,
  configPath: undefined,
  budgetMilliseconds: defaultNotesBudgetMilliseconds,
  timeoutMilliseconds: defaultNotesTimeoutMilliseconds,
  problems: [],
};

const wholePositiveNumber = /^[1-9][0-9]*$/;

function pathOverride(
  environment: NotesEnvironment,
  variable: string,
  unsetMeaning: string,
): ParsedOverride<string | undefined> {
  const value = environment[variable];
  if (value === undefined || value.trim() !== "") {
    return { value, problem: null };
  }
  return {
    value: undefined,
    problem: `${variable} is set to ${JSON.stringify(value)}, which is blank. Repair: Set ${variable} to a file path, or unset it to use ${unsetMeaning}, then run notes check again.`,
  };
}

function millisecondsOverride(
  environment: NotesEnvironment,
  variable: string,
  fallback: number,
): ParsedOverride<number> {
  const value = environment[variable];
  if (value === undefined) return { value: fallback, problem: null };
  const parsed = wholePositiveNumber.test(value) ? Number(value) : Number.NaN;
  if (Number.isSafeInteger(parsed)) return { value: parsed, problem: null };
  return {
    value: fallback,
    problem: `${variable} is set to ${JSON.stringify(value)}, which is not a whole number of milliseconds above 0. Repair: Set ${variable} to a whole number of milliseconds above 0, or unset it to use the default ${String(fallback)} ms, then run notes check again.`,
  };
}

export function useNotesCheckEnvironment(environment: NotesEnvironment): void {
  const rumdlPath = pathOverride(
    environment,
    "WIKI_RUMDL_PATH",
    "the pinned rumdl",
  );
  const configPath = pathOverride(
    environment,
    "WIKI_RUMDL_CONFIG_PATH",
    "the repository .rumdl.toml",
  );
  const budget = millisecondsOverride(
    environment,
    "WIKI_NOTES_CHECK_BUDGET_MS",
    defaultNotesBudgetMilliseconds,
  );
  const timeout = millisecondsOverride(
    environment,
    "WIKI_NOTES_CHECK_TIMEOUT_MS",
    defaultNotesTimeoutMilliseconds,
  );
  overrides = {
    rumdlPath: rumdlPath.value,
    configPath: configPath.value,
    budgetMilliseconds: budget.value,
    timeoutMilliseconds: timeout.value,
    problems: [rumdlPath, configPath, budget, timeout].flatMap((parsed) =>
      parsed.problem === null ? [] : [parsed.problem],
    ),
  };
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
      trigger:
        "The wiki root, a symlink under wiki/ or templates/, the rumdl settings file or a notes check environment override cannot be used as given.",
      repairAction:
        "Check that the --wiki path contains a wiki/ folder, that neither templates/ nor anything under wiki/ or templates/ is a symlink, that .rumdl.toml exists in the repository root, and that each environment override named in the message is valid or unset, then run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Correct the wiki root path, replace the named symlink with what it points at, restore .rumdl.toml, or fix or unset the named environment override, then run notes check again.",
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
        "Inspect the diagnostics log for slow files, move generated Markdown out of wiki/ and templates/ (notes check reads every Markdown file there, whatever .gitignore says), and run notes check again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Inspect the diagnostics log for the cause of the slowdown, remove oversized non-wiki files or move them out of wiki/ and templates/, and run notes check again.",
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
    if (overrides.problems.length > 0) {
      return context.result(
        {
          commandIdentity: notesCheckIdentity,
          causeCode:
            "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
        },
        refused(overrides.problems.join("\n")),
      );
    }
    const outcome = await runNotesCheck({
      repoRoot: defaultRepoRoot,
      wikiRoot: canonicalWikiRoot(input["--wiki"]),
      rumdlOverride: overrides.rumdlPath,
      configOverride: overrides.configPath,
      budgetMilliseconds: overrides.budgetMilliseconds,
      timeoutMilliseconds: overrides.timeoutMilliseconds,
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
