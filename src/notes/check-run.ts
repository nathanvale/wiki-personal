import { join, relative, resolve } from "node:path";
import type {
  commonCauses,
  DiagnosticsCapability,
  JsonValue,
  ParsedPath,
  ProgramsCapability,
} from "agent-cli-kernel";
import {
  filesMatching,
  hasLinkedTemplatesFolder,
  isFile,
  isWikiRoot,
  ownedMarkdownFiles,
  readRumdlSettings,
  resolvePinnedRumdl,
} from "../shared/markdown-files.ts";
import type { NotesFindingGroupCause } from "./rules.ts";
import {
  countFindingsByLabel,
  formatGroupedRefusal,
  groupFindings,
  inlineControlComment,
  partitionExternalRelativeLinks,
  pinnedRumdlVersion,
  settingsShapeFault,
} from "./rules.ts";
import type { RawRumdlFinding, SkippedExternalLink } from "./rules.ts";
import { runRumdlCheck, verifyRumdlVersion } from "./rumdl-runs.ts";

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

function buildCheckOutcome(options: {
  readonly request: NotesCheckContext;
  readonly rawFindings: readonly RawRumdlFinding[];
  readonly configPath: string;
  readonly filesChecked: number;
  readonly rumdlRuns: number;
  readonly rumdlVersion: string;
  readonly durationMilliseconds: number;
}): NotesCheckOutcome {
  const {
    request,
    rawFindings,
    configPath,
    filesChecked,
    rumdlRuns,
    rumdlVersion,
    durationMilliseconds,
  } = options;
  const { inWikiFindings, skippedExternalLinks } =
    partitionExternalRelativeLinks(rawFindings, request.wikiRoot);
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
      rumdlRuns,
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

  const budgetMessage = `Markdown check took ${String(durationMilliseconds)} ms for ${String(filesChecked)} file${filesChecked === 1 ? "" : "s"}, exceeding the ${String(request.budgetMilliseconds)} ms budget. Repair: Inspect the diagnostics log for slow files, move generated Markdown out of wiki/ and templates/ (notes check reads every Markdown file there, whatever .gitignore says), and run notes check again.`;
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

function preconditionUnmet(message: string): NotesCheckOutcome {
  return {
    kind: "refused",
    causeCode: "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
    message,
  };
}

function unreadableSettings(
  request: NotesCheckContext,
  configPath: string,
  failure: { readonly reason: string },
): NotesCheckOutcome {
  request.diagnostics.record(
    "notes.check.config-failed",
    { configPath, reason: failure.reason },
    "error",
  );
  return {
    kind: "refused",
    causeCode: "DOMAIN_NOTES_LINTER_FAILED",
    message: `${failure.reason}. Repair: Inspect .rumdl.toml permissions and TOML syntax, then run notes check again.`,
  };
}

function inlineControlMessage(
  wikiRoot: string,
  files: readonly string[],
): string {
  const named = files
    .map((path) => relative(wikiRoot, path).replaceAll("\\", "/"))
    .join(", ");
  return `${named} ${files.length === 1 ? "holds" : "hold"} an inline rumdl or markdownlint control comment (<!-- rumdl-... --> or <!-- markdownlint-... -->), which would hide Markdown findings from notes check. Repair: Remove each such comment, fix the findings it hid, then run notes check again.`;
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
  const versionCheck = await verifyRumdlVersion({
    programs: request.programs,
    diagnostics: request.diagnostics,
    executable,
  });
  if (!versionCheck.ok) return versionCheck.outcome;

  const settings = readRumdlSettings(configPath);
  if (!settings.ok) return unreadableSettings(request, configPath, settings);
  const shapeFault = settingsShapeFault(settings.settings, {
    configPath,
    repoRoot: request.repoRoot,
  });
  if (shapeFault !== null) return preconditionUnmet(shapeFault);
  const owned = ownedMarkdownFiles(request.wikiRoot, configPath);
  if (owned.kind === "unreadable-settings") {
    return unreadableSettings(request, configPath, owned);
  }
  if (owned.kind === "linked") {
    return {
      kind: "refused",
      causeCode:
        "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
      message: `${owned.linkedPath} is a symlink inside the wiki root, and notes check does not follow a link under wiki/ or templates/, so what it points at would go unchecked. Repair: Replace ${owned.linkedPath} with the real file or folder it points at, or remove it, then run notes check again.`,
    };
  }
  const controlled = filesMatching(owned.files, inlineControlComment);
  if (controlled.length > 0) {
    return preconditionUnmet(
      inlineControlMessage(request.wikiRoot, controlled),
    );
  }
  const executed = await runRumdlCheck({
    programs: request.programs,
    diagnostics: request.diagnostics,
    executable,
    configPath,
    files: owned.files,
    rumdlVersion: versionCheck.version,
    timeoutMilliseconds:
      request.timeoutMilliseconds ?? defaultNotesTimeoutMilliseconds,
  });
  if (!executed.ok) return executed.outcome;

  return buildCheckOutcome({
    request,
    rawFindings: executed.findings,
    configPath,
    filesChecked: owned.files.length,
    rumdlRuns: executed.rumdlRuns,
    rumdlVersion: versionCheck.version,
    durationMilliseconds: executed.durationMilliseconds,
  });
}
