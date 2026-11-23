import { join, relative, resolve } from "node:path";
import type {
  commonCauses,
  DiagnosticsCapability,
  JsonValue,
  ParsedPath,
  ProgramsCapability,
} from "agent-cli-kernel";
import { programDetails } from "agent-cli-kernel/addons/programs";
import {
  hasLinkedTemplatesFolder,
  isFile,
  isWikiRoot,
  markdownTargets,
  resolvePinnedRumdl,
} from "../wiki/markdown-files.ts";
import type { NotesFindingGroupCause } from "./causes.ts";
import {
  countFindingsByLabel,
  formatGroupedRefusal,
  groupFindings,
  parseRumdlFindings,
  parseRumdlVersion,
  partitionExternalRelativeLinks,
  pinnedRumdlVersion,
  relativeNotePath,
} from "./rules.ts";
import type { RawRumdlFinding, SkippedExternalLink } from "./rules.ts";

export const defaultNotesBudgetMilliseconds = 10_000;
export const defaultNotesTimeoutMilliseconds = 30_000;

export type NotesCheckOutcome =
  | {
      readonly kind: "passed";
      readonly message: string;
      readonly data: {
        readonly rumdlVersion: string;
        readonly configPath: string;
        readonly filesChecked: number;
        readonly durationMilliseconds: number;
        readonly budgetMilliseconds: number;
        readonly findingCount: 0;
        readonly findings: readonly [];
        readonly externalLinksSkipped: readonly SkippedExternalLink[];
      };
    }
  | {
      readonly kind: "refused";
      readonly causeCode:
        | "DOMAIN_PRECONDITION_UNMET"
        | "DOMAIN_NOTES_LINTER_MISSING"
        | "DOMAIN_NOTES_LINTER_VERSION_MISMATCH"
        | "DOMAIN_NOTES_LINTER_FAILED"
        | "DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED"
        | NotesFindingGroupCause;
      readonly message: string;
    };

export type NotesCheckContext = {
  readonly repoRoot: string;
  readonly wikiRoot: string;
  readonly rumdlOverride: string | undefined;
  readonly configOverride?: string | undefined;
  readonly budgetMilliseconds: number;
  readonly timeoutMilliseconds?: number;
  readonly programs: ProgramsCapability;
  readonly diagnostics: DiagnosticsCapability;
  readonly parsePath: (value: string) => ParsedPath;
};

const rumdlOutputLimitBytes = 8_000_000;
const rumdlShutdownMilliseconds = 2_000;
const messageDetailCharacters = 1_000;

function boundedDetail(text: string): string {
  if (text.length <= messageDetailCharacters) return text;
  const cut = text.length - messageDetailCharacters;
  return `${text.slice(0, messageDetailCharacters)}... [${String(cut)} more characters cut; the diagnostics log holds the run facts]`;
}

const unknownRuleWarningPattern =
  /^\[config warning\]\s+Unknown rule in .+?:[ \t]+([^\s(]+)/;

function parseUnknownRuleWarnings(stderr: string): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const line of stderr.split(/\r?\n/)) {
    const code = unknownRuleWarningPattern.exec(line.trim())?.[1];
    if (code !== undefined && !seen.has(code)) {
      seen.add(code);
      codes.push(code);
    }
  }
  return codes;
}

function unknownRuleRefusal(
  unknownRules: readonly string[],
  stderr: string,
): { readonly ok: false; readonly outcome: NotesCheckOutcome } {
  const codeList = unknownRules.join(", ");
  const plural = unknownRules.length === 1 ? "" : "s";
  return {
    ok: false,
    outcome: {
      kind: "refused",
      causeCode: "DOMAIN_NOTES_LINTER_FAILED",
      message: `rumdl reported unknown configured rule${plural} (${codeList}): ${boundedDetail(stderr.trim())}. Repair: Remove or rename ${codeList} in .rumdl.toml or the inherited agent-gates profile (or update pinned rumdl ${pinnedRumdlVersion}), then run notes check again.`,
    },
  };
}

async function verifyRumdlVersion(
  request: NotesCheckContext,
  executable: ParsedPath,
): Promise<
  | { readonly ok: true; readonly version: string }
  | { readonly ok: false; readonly outcome: NotesCheckOutcome }
> {
  const versionRun = await request.programs.inspect({
    executable,
    args: ["--version"],
    timeoutMilliseconds: 10_000,
    outputLimitBytes: 65_536,
    shutdownMilliseconds: rumdlShutdownMilliseconds,
  });
  const timedOut = programDetails(versionRun)?.timedOut === true;
  const observed =
    !timedOut && versionRun.exitCode === 0 && !versionRun.outputTruncated
      ? parseRumdlVersion(versionRun.stdout)
      : null;

  if (observed === null) {
    request.diagnostics.record(
      "notes.check.version-failed",
      {
        expectedVersion: pinnedRumdlVersion,
        exitCode: versionRun.exitCode,
        timedOut,
      },
      "error",
    );
    const detail = timedOut
      ? "timed out"
      : versionRun.stderr.trim() || versionRun.stdout.trim() || "no output";
    return {
      ok: false,
      outcome: {
        kind: "refused",
        causeCode: "DOMAIN_NOTES_LINTER_FAILED",
        message: `Could not read rumdl version (exit ${String(versionRun.exitCode)}): ${detail}. Repair: Inspect the rumdl installation and run bun install --frozen-lockfile, then run notes check again.`,
      },
    };
  }

  if (observed !== pinnedRumdlVersion) {
    request.diagnostics.record(
      "notes.check.version-mismatch",
      { expectedVersion: pinnedRumdlVersion, observedVersion: observed },
      "error",
    );
    return {
      ok: false,
      outcome: {
        kind: "refused",
        causeCode: "DOMAIN_NOTES_LINTER_VERSION_MISMATCH",
        message: `Found rumdl ${observed}, but this repository pins rumdl ${pinnedRumdlVersion}. Repair: Run bun install --frozen-lockfile so the installed rumdl matches ${pinnedRumdlVersion}.`,
      },
    };
  }
  return { ok: true, version: observed };
}

function unexpectedRunDetail(
  stderr: string,
  stdout: string,
  exitCode: number | null,
  parsedFindings: readonly RawRumdlFinding[] | null,
): string {
  const trimmedStderr = stderr.trim();
  if (trimmedStderr !== "") return trimmedStderr;
  if (
    exitCode === 1 &&
    parsedFindings !== null &&
    parsedFindings.length === 0
  ) {
    return "exited 1 with no JSON findings";
  }
  if (exitCode === 0 && parsedFindings !== null && parsedFindings.length > 0) {
    return "exited 0 despite reporting JSON findings";
  }
  return stdout.trim() || `exit ${String(exitCode)}`;
}

async function executeRumdlCheck(
  request: NotesCheckContext,
  executable: ParsedPath,
  configPath: string,
  targets: readonly string[],
  filesChecked: number,
  rumdlVersion: string,
): Promise<
  | {
      readonly ok: true;
      readonly findings: readonly RawRumdlFinding[];
      readonly durationMilliseconds: number;
    }
  | { readonly ok: false; readonly outcome: NotesCheckOutcome }
> {
  const timeoutMilliseconds =
    request.timeoutMilliseconds ?? defaultNotesTimeoutMilliseconds;
  const started = performance.now();
  const checkRun = await request.programs.inspect({
    executable,
    args: [
      "check",
      "--config",
      configPath,
      "--no-cache",
      "--deny-config-warnings",
      "--show-full-path",
      "--no-exclude",
      "--output-format",
      "json",
      ...targets,
    ],
    timeoutMilliseconds,
    outputLimitBytes: rumdlOutputLimitBytes,
    shutdownMilliseconds: rumdlShutdownMilliseconds,
  });
  const durationMilliseconds = Math.round(performance.now() - started);
  const timedOut = programDetails(checkRun)?.timedOut === true;
  const unknownRules = timedOut
    ? []
    : parseUnknownRuleWarnings(checkRun.stderr);
  const parsedFindings =
    checkRun.outputTruncated || timedOut || unknownRules.length > 0
      ? null
      : parseRumdlFindings(checkRun.stdout);
  const validRun =
    !timedOut &&
    unknownRules.length === 0 &&
    parsedFindings !== null &&
    ((checkRun.exitCode === 0 && parsedFindings.length === 0) ||
      (checkRun.exitCode === 1 && parsedFindings.length > 0));

  if (validRun) {
    return { ok: true, findings: parsedFindings, durationMilliseconds };
  }

  request.diagnostics.record(
    "notes.check.failed",
    {
      command: "rumdl check",
      rumdlVersion,
      durationMilliseconds,
      filesChecked,
      exitCode: checkRun.exitCode,
      outputTruncated: checkRun.outputTruncated,
      timedOut,
      ...(unknownRules.length > 0 ? { unknownRules } : {}),
    },
    "error",
  );
  if (timedOut) {
    return {
      ok: false,
      outcome: {
        kind: "refused",
        causeCode: "DOMAIN_NOTES_LINTER_FAILED",
        message: `rumdl check timed out after ${String(timeoutMilliseconds)} ms (exit ${String(checkRun.exitCode)}). Repair: Inspect the diagnostics log for slow files or a stuck rumdl process and .rumdl.toml syntax, then run notes check again.`,
      },
    };
  }
  if (unknownRules.length > 0) {
    return unknownRuleRefusal(unknownRules, checkRun.stderr);
  }
  if (checkRun.outputTruncated) {
    const start = boundedDetail(
      checkRun.stderr.trim() || checkRun.stdout.trim(),
    );
    return {
      ok: false,
      outcome: {
        kind: "refused",
        causeCode: "DOMAIN_NOTES_LINTER_FAILED",
        message: `rumdl check output exceeded the ${String(rumdlOutputLimitBytes)}-byte limit and was cut, so its findings could not be read (exit ${String(checkRun.exitCode)}). Start of the output: ${start}. Repair: Run rumdl check on the wiki/ and templates/ folders directly to see the full output, fix the notes that produce the most findings, then run notes check again.`,
      },
    };
  }
  const detail = boundedDetail(
    unexpectedRunDetail(
      checkRun.stderr,
      checkRun.stdout,
      checkRun.exitCode,
      parsedFindings,
    ),
  );
  return {
    ok: false,
    outcome: {
      kind: "refused",
      causeCode: "DOMAIN_NOTES_LINTER_FAILED",
      message: `rumdl check failed unexpectedly (exit ${String(checkRun.exitCode)}): ${detail}. Repair: Inspect the rumdl output and .rumdl.toml syntax, then run notes check again.`,
    },
  };
}

function buildCheckOutcome(options: {
  readonly request: NotesCheckContext;
  readonly rawFindings: readonly RawRumdlFinding[];
  readonly configPath: string;
  readonly targets: readonly string[];
  readonly filesChecked: number;
  readonly isExcluded: (wikiRelativePath: string) => boolean;
  readonly rumdlVersion: string;
  readonly durationMilliseconds: number;
}): NotesCheckOutcome {
  const {
    request,
    rawFindings,
    configPath,
    targets,
    filesChecked,
    isExcluded,
    rumdlVersion,
    durationMilliseconds,
  } = options;
  const checkedFindings = rawFindings.filter(
    (finding) => !isExcluded(relativeNotePath(request.wikiRoot, finding.file)),
  );
  const { inWikiFindings, skippedExternalLinks } =
    partitionExternalRelativeLinks(checkedFindings, request.wikiRoot);
  const groups = groupFindings(inWikiFindings, request.wikiRoot);
  const findingsByLabel = countFindingsByLabel(groups);
  const groupSummary: JsonValue = groups.map((group) => ({
    causeCode: group.causeCode,
    count: group.findings.length,
    rules: [...new Set(group.findings.map((item) => item.rule))],
  }));
  const relativeConfig =
    relative(request.repoRoot, configPath) || ".rumdl.toml";
  const budgetExceeded = durationMilliseconds > request.budgetMilliseconds;

  request.diagnostics.record(
    "notes.check.completed",
    {
      command: "rumdl check",
      rumdlVersion,
      configPath: relativeConfig,
      targets: targets.map((target) => relative(request.wikiRoot, target)),
      durationMilliseconds,
      budgetMilliseconds: request.budgetMilliseconds,
      budgetExceeded,
      filesChecked,
      findingCount: inWikiFindings.length,
      findingsByLabel,
      externalLinksSkippedCount: skippedExternalLinks.length,
      groups: groupSummary,
    },
    budgetExceeded ? "error" : "info",
  );

  const budgetMessage = `Markdown check took ${String(durationMilliseconds)} ms for ${String(filesChecked)} file${filesChecked === 1 ? "" : "s"}, exceeding the ${String(request.budgetMilliseconds)} ms budget. Repair: Inspect the diagnostics log for slow files or oversized generated assets under wiki/ or templates/, exclude non-wiki outputs via .gitignore, and run notes check again.`;
  const primary = groups[0];
  if (primary === undefined) {
    if (budgetExceeded) {
      return {
        kind: "refused",
        causeCode: "DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED",
        message: budgetMessage,
      };
    }
    return {
      kind: "passed",
      message: `0 Markdown findings in ${String(filesChecked)} file${filesChecked === 1 ? "" : "s"} (rumdl ${rumdlVersion}, ${String(durationMilliseconds)} ms).`,
      data: {
        rumdlVersion,
        configPath: relativeConfig,
        filesChecked,
        durationMilliseconds,
        budgetMilliseconds: request.budgetMilliseconds,
        findingCount: 0,
        findings: [],
        externalLinksSkipped: skippedExternalLinks,
      },
    };
  }
  const findingsMessage = formatGroupedRefusal(
    groups,
    filesChecked,
    inWikiFindings.length,
  );
  return {
    kind: "refused",
    causeCode: primary.causeCode,
    message: budgetExceeded
      ? `${findingsMessage}\n[DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED] ${budgetMessage}`
      : findingsMessage,
  };
}

export async function runNotesCheck(
  request: NotesCheckContext,
): Promise<NotesCheckOutcome> {
  if (!isWikiRoot(request.wikiRoot)) {
    return {
      kind: "refused",
      causeCode:
        "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
      message:
        "That path is not a wiki root: it has no wiki/ folder inside it.",
    };
  }
  if (hasLinkedTemplatesFolder(request.wikiRoot)) {
    return {
      kind: "refused",
      causeCode:
        "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
      message:
        "The templates/ folder in that wiki root is a symlink, and notes check does not follow a linked folder, just as it refuses a linked wiki/ folder. Repair: Replace templates/ with a real folder that holds the family templates, then run notes check again.",
    };
  }
  const configPath =
    request.configOverride === undefined
      ? join(request.repoRoot, ".rumdl.toml")
      : resolve(request.configOverride);
  if (!isFile(configPath)) {
    return {
      kind: "refused",
      causeCode:
        "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
      message: `Missing rumdl settings file at ${configPath}.`,
    };
  }
  const rumdlBinary = resolvePinnedRumdl(
    request.repoRoot,
    request.rumdlOverride,
  );
  if (rumdlBinary === null) {
    request.diagnostics.record(
      "notes.check.linter-missing",
      {
        expectedVersion: pinnedRumdlVersion,
        overrideSet: request.rumdlOverride !== undefined,
      },
      "error",
    );
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTES_LINTER_MISSING",
      message: `Pinned rumdl ${pinnedRumdlVersion} is missing or not executable. Repair: Run bun install --frozen-lockfile in the repository root to install pinned rumdl ${pinnedRumdlVersion}.`,
    };
  }

  const executable = request.parsePath(rumdlBinary);
  const versionCheck = await verifyRumdlVersion(request, executable);
  if (!versionCheck.ok) return versionCheck.outcome;

  const targetResult = markdownTargets(request.wikiRoot, configPath);
  if (!targetResult.ok) {
    request.diagnostics.record(
      "notes.check.config-failed",
      {
        configPath,
        reason: targetResult.reason,
      },
      "error",
    );
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTES_LINTER_FAILED",
      message: `${targetResult.reason}. Repair: Inspect .rumdl.toml permissions and TOML syntax, then run notes check again.`,
    };
  }
  const { targets, filesChecked, isExcluded } = targetResult;
  const executed = await executeRumdlCheck(
    request,
    executable,
    configPath,
    targets,
    filesChecked,
    versionCheck.version,
  );
  if (!executed.ok) return executed.outcome;

  return buildCheckOutcome({
    request,
    rawFindings: executed.findings,
    configPath,
    targets,
    filesChecked,
    isExcluded,
    rumdlVersion: versionCheck.version,
    durationMilliseconds: executed.durationMilliseconds,
  });
}
