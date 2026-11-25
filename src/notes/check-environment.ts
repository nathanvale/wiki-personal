import { canonicalRouteNames } from "../shared/rules.ts";
import type { RenamedCommandNames } from "../shared/rules.ts";
import {
  defaultNotesBudgetMilliseconds,
  defaultNotesTimeoutMilliseconds,
} from "./check-run.ts";

type NotesEnvironment = Readonly<Record<string, string | undefined>>;

type ProblemFormatter = (names: RenamedCommandNames) => string;

type ParsedOverride<Value> = {
  readonly value: Value;
  readonly problem: ProblemFormatter | null;
};

type StoredOverrides = {
  readonly rumdlPath: string | undefined;
  readonly configPath: string | undefined;
  readonly budgetMilliseconds: number;
  readonly timeoutMilliseconds: number;
  readonly problemFormatters: readonly ProblemFormatter[];
};

type NotesOverrides = {
  readonly rumdlPath: string | undefined;
  readonly configPath: string | undefined;
  readonly budgetMilliseconds: number;
  readonly timeoutMilliseconds: number;
  readonly problems: readonly string[];
};

let overrides: StoredOverrides = {
  rumdlPath: undefined,
  configPath: undefined,
  budgetMilliseconds: defaultNotesBudgetMilliseconds,
  timeoutMilliseconds: defaultNotesTimeoutMilliseconds,
  problemFormatters: [],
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
    problem: (names) =>
      `${variable} is set to ${JSON.stringify(value)}, which is blank. Repair: Set ${variable} to a file path, or unset it to use ${unsetMeaning}, then run ${names.noteCheck} again.`,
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
    problem: (names) =>
      `${variable} is set to ${JSON.stringify(value)}, which is not a whole number of milliseconds above 0. Repair: Set ${variable} to a whole number of milliseconds above 0, or unset it to use the default ${String(fallback)} ms, then run ${names.noteCheck} again.`,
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
    problemFormatters: [rumdlPath, configPath, budget, timeout].flatMap(
      (parsed) => (parsed.problem === null ? [] : [parsed.problem]),
    ),
  };
}

export function notesCheckOverrides(
  names: RenamedCommandNames = canonicalRouteNames,
): NotesOverrides {
  return {
    rumdlPath: overrides.rumdlPath,
    configPath: overrides.configPath,
    budgetMilliseconds: overrides.budgetMilliseconds,
    timeoutMilliseconds: overrides.timeoutMilliseconds,
    problems: overrides.problemFormatters.map((format) => format(names)),
  };
}
