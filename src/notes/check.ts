import { resolve } from "node:path";
import type { commonCauses } from "agent-cli-kernel";
import { command, station } from "agent-cli-kernel";
import { wikiCauses } from "../shared/causes.ts";
import { defaultNotesBudgetMilliseconds, runNotesCheck } from "./check-run.ts";
import { notesCheckOverrides } from "./check-environment.ts";
import { pinnedRumdlVersion } from "./rules.ts";
import { canonicalWikiRoot } from "../shared/markdown-files.ts";
import { programPath } from "../shared/program-path.ts";
import { aliasRoute, canonicalRoute } from "../shared/route-alias.ts";
import type { RouteSpec } from "../shared/route-alias.ts";
import type { RenamedCommandNames } from "../shared/rules.ts";
import { refused, report, wikiInput } from "../shared/wiki-command.ts";

const defaultRepoRoot = resolve(import.meta.dirname, "../..");

const stationWords = {
  retryDelayPolicy: { kind: "none" },
  reachability: "required",
  unreachableRationale: null,
} as const;

function noteCheckStations<const Identity extends string>(
  identity: Identity,
  names: RenamedCommandNames,
) {
  return [
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
      trigger: "Every note and family template passed the Markdown check.",
      repairAction: null,
      guidance: { next: { kind: "done" } },
      independentObservable: `${identity}:clean`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode:
        "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
      trigger: `The wiki root, a symlink under wiki/ or templates/, the rumdl settings file or a ${names.noteCheck} environment override cannot be used as given.`,
      repairAction: `Check that the --wiki path contains a wiki/ folder, that neither templates/ nor anything under wiki/ or templates/ is a symlink, that .rumdl.toml exists in the repository root, and that each environment override named in the message is valid or unset, then run ${names.noteCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Correct the wiki root path, replace the named symlink with what it points at, restore .rumdl.toml, or fix or unset the named environment override, then run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:precondition`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_LINTER_MISSING",
      trigger: `Pinned rumdl ${pinnedRumdlVersion} is missing or not executable.`,
      repairAction: `Run bun install --frozen-lockfile in the repository root to install pinned rumdl ${pinnedRumdlVersion}.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Run bun install --frozen-lockfile to install pinned rumdl ${pinnedRumdlVersion}, then run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:linter-missing`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_LINTER_VERSION_MISMATCH",
      trigger: `The installed rumdl binary does not match pinned version ${pinnedRumdlVersion}.`,
      repairAction: `Run bun install --frozen-lockfile so the installed rumdl matches pinned version ${pinnedRumdlVersion}.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Reinstall dependencies with bun install --frozen-lockfile to restore rumdl ${pinnedRumdlVersion}, then run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:version-mismatch`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_LINTER_FAILED",
      trigger:
        "rumdl timed out, exited with an unexpected status, reported an unknown configured rule, produced unreadable JSON output, or .rumdl.toml could not be read or parsed.",
      repairAction: `Inspect the rumdl output in the message and verify .rumdl.toml syntax, then run ${names.noteCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Inspect the rumdl failure details and .rumdl.toml, fix the setup, and run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:linter-failed`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED",
      trigger: `rumdl check took longer than the ${String(defaultNotesBudgetMilliseconds)} ms duration budget.`,
      repairAction: `Inspect the diagnostics log for slow files, move generated Markdown out of wiki/ and templates/ (${names.noteCheck} reads every Markdown file there, whatever .gitignore says), and run ${names.noteCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Inspect the diagnostics log for the cause of the slowdown, remove oversized non-wiki files or move them out of wiki/ and templates/, and run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:budget-exceeded`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_BROKEN_LINKS",
      trigger: "One or more notes contain broken or malformed links.",
      repairAction: `Point each broken link at an existing record using ${names.recordFind}, fix malformed link syntax, or remove the link, then run ${names.noteCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Apply each link Repair named in the message (use ${names.recordFind} to locate an existing record), then run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:broken-links`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_HEADING_STRUCTURE",
      trigger:
        "One or more notes break heading level, spacing, or properties-block structure rules.",
      repairAction: `Apply each heading Repair named in the message so headings increment cleanly without skipping levels, then run ${names.noteCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Fix each heading finding named in the message, then run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:heading-structure`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_LIST_AND_TABLE_FORMAT",
      trigger:
        "One or more notes use inconsistent list markers, list spacing, blockquote spacing, or table columns.",
      repairAction: `Apply each list or table Repair named in the message (use '-' bullets consistently), then run ${names.noteCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Fix each list or table finding named in the message, then run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:list-and-table`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_CODE_AND_INLINE_SYNTAX",
      trigger:
        "One or more notes contain malformed code fences, emphasis markers, or inline HTML.",
      repairAction: `Apply each code-fence or inline Markdown Repair named in the message, then run ${names.noteCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Fix each code or inline syntax finding named in the message, then run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:code-and-inline`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_WHITESPACE_AND_ENCODING",
      trigger:
        "One or more notes contain trailing whitespace, tabs, encoding findings, or merge conflict markers.",
      repairAction: `Apply each whitespace or encoding Repair named in the message, then run ${names.noteCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Fix each whitespace or encoding finding named in the message, then run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:whitespace-and-encoding`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_NOTES_UNMAPPED_RULE",
      trigger:
        "rumdl reported a rule that does not yet have a wiki repair mapping.",
      repairAction: `Add a repair mapping for the reported rumdl rule in src/notes/rules.ts and fix the note, then run ${names.noteCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Add the missing rule mapping in src/notes/rules.ts, fix the finding, and run ${names.noteCheck} again.`,
        },
      },
      independentObservable: `${identity}:unmapped-rule`,
    }),
  ] as const;
}

const noteCheckSummary =
  "Check Markdown in the wiki folder and family templates with pinned rumdl, reporting findings with repairs. It writes nothing.";

function makeNoteCheck<const Identity extends string>(
  spec: RouteSpec<Identity>,
) {
  return command({
    identity: spec.identity,
    route: spec.route,
    summary: spec.summary,
    input: wikiInput,
    capabilities: { programs: true, diagnostics: true },
    stations: noteCheckStations(spec.identity, spec.names),
    run: async (input, context) => {
      await spec.beforeRun?.();
      const overrides = notesCheckOverrides(spec.names);
      if (overrides.problems.length > 0) {
        return context.result(
          {
            commandIdentity: spec.identity,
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
        routeNames: spec.names,
        programs: context.programs,
        diagnostics: context.diagnostics,
        parsePath: programPath,
      });
      if (outcome.kind === "passed") {
        return context.result(
          {
            commandIdentity: spec.identity,
            causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
          },
          report(outcome.message, outcome.data),
        );
      }
      return context.result(
        {
          commandIdentity: spec.identity,
          causeCode: outcome.causeCode,
        },
        refused(outcome.message),
      );
    },
  });
}

export const noteCheck = makeNoteCheck(
  canonicalRoute(
    "wiki-personal.note.check",
    ["note", "check"],
    noteCheckSummary,
  ),
);

export const notesCheckAlias = makeNoteCheck(
  aliasRoute(
    "wiki-personal.notes.check",
    ["notes", "check"],
    ["note", "check"],
    noteCheckSummary,
  ),
);
