import { posix, resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { readFamilyTable } from "agent-wiki-core/family";
import { requireUnfiledFolder } from "../shared/unfiled-folder.ts";
import { isPlaygroundNote, planPlaygroundFiling } from "./playground.ts";
import type { FilingPlan } from "./playground.ts";
import { checkRecord } from "../shared/check-record.ts";
import { findDuplicates } from "../shared/duplicate-groups.ts";
import {
  asWritten,
  folderOf,
  isWikiRoot,
  parseHeader,
  parseNote,
  readRecords,
} from "agent-wiki-core/notes";
import {
  fingerprintAt,
  outsideUnfiledFolder,
  readContainedNote,
  sha256Of,
} from "./contained-note.ts";
import { lookUpFiledSource, severalRecordsMessage } from "./filed-source.ts";
import type { FiledSource } from "./filed-source.ts";
import { readSourceLedger } from "../shared/ledgers.ts";
import { melbourneDay } from "../shared/melbourne-day.ts";
import { canonicalRoutes, routeName } from "../shared/routes.ts";
import {
  noInput,
  noWikiRoot,
  preconditionUnmet,
  refused,
  report,
  stringOption,
  succeeded,
  wikiOption,
  wikiStations,
} from "agent-wiki-core/commands";

const planIdentity = "wiki-personal.filing.plan";
const filingPlanRoute = routeName("filingPlan");

const recordOption = stringOption(
  "--record",
  "Path to one unfiled note in the inbox folder, relative to the wiki root, such as wiki/inbox/draft.md.",
  true,
);

const familyOption = stringOption(
  "--family",
  "Target record family from the family table, such as person or project. Required; never guessed.",
  true,
  64,
);

const titleOption = stringOption(
  "--title",
  "Full title for the filed record, such as First Last for a person. Defaults to the source note title.",
  false,
  256,
);

function filedMessage(filed: FiledSource): string {
  return `Already filed as ${filed.recordPath}, matched by ${filed.matchedBy.join(", ")}: this note's fingerprint equals a source that record already holds. Filing it again would add nothing, so the plan proposes zero edits.`;
}

function planMessage(
  planned: FilingPlan<unknown>,
  targetExists: boolean,
  duplicateCount: number,
): string {
  const base = `Planned ${planned.targetPath} (${planned.findings.length} findings, ${planned.unmappedHeadings.length} unmapped headings, ${planned.borrowedDates.length} borrowed dates).`;
  const existsNote = targetExists ? " The target already exists." : "";
  const dupNote =
    duplicateCount === 0
      ? ""
      : duplicateCount === 1
        ? " Joins 1 duplicate group."
        : ` Joins ${duplicateCount} duplicate groups.`;
  return `${base}${existsNote}${dupNote}`;
}

export function filingCommandsFor(now: () => Date = () => new Date()) {
  const plan = command({
    identity: planIdentity,
    route: canonicalRoutes.filingPlan,
    summary:
      "Show the filing plan for one unfiled note in playground source format, with its unmapped headings, borrowed dates and findings. It writes nothing.",
    input: {
      ...noInput,
      options: [wikiOption, recordOption, familyOption, titleOption],
    },
    capabilities: {},
    stations: wikiStations(planIdentity),
    run: (input, context) => {
      const refuse = (message: string) =>
        context.result(preconditionUnmet(planIdentity), refused(message));
      const wikiRoot = resolve(input["--wiki"]);
      if (!isWikiRoot(wikiRoot))
        return context.result(preconditionUnmet(planIdentity), noWikiRoot);
      const loaded = readFamilyTable(wikiRoot);
      if (!loaded.ok) return refuse(`${loaded.path}: ${loaded.detail}`);
      const table = loaded.table;
      const unfiled = requireUnfiledFolder(table);
      if (!unfiled.ok) return refuse(unfiled.message);
      const unfiledFolder = unfiled.folder;
      const chosenFamily = table.families.find(
        (family) => family.family === input["--family"],
      );
      if (chosenFamily === undefined) {
        const defined = table.families
          .map((family) => family.family)
          .join(", ");
        return refuse(
          `Unknown or undefined family "${input["--family"]}". Choose one of: ${defined}.`,
        );
      }
      const sourcePath = posix.normalize(
        input["--record"].replaceAll("\\", "/").replace(/^\.\//, ""),
      );
      if (sourcePath.startsWith("/") || folderOf(sourcePath) !== unfiledFolder)
        return refuse(
          `The --record path must be an unfiled note inside ${unfiledFolder}.`,
        );
      const note = readContainedNote(wikiRoot, sourcePath, unfiledFolder);
      if (note.kind === "linked")
        return refuse(
          `${note.linkedPath} is a symlink inside the wiki root, and ${filingPlanRoute} reads only a real file inside ${unfiledFolder}, so it would read a note from outside the wiki. Repair: Replace ${note.linkedPath} with the real file or folder it points at, or copy the note into ${unfiledFolder}, then run ${filingPlanRoute} again.`,
        );
      if (note.kind === "missing")
        return refuse("No note at the --record path inside the wiki root.");
      const sourceText = note.text;
      if (!isPlaygroundNote(sourceText))
        return refuse(
          "This note is not in playground source format: its sources name no qmd://vault/context/ note. Only the playground converter is built.",
        );
      const existing = readRecords(wikiRoot);
      const { block } = parseHeader(sourceText);
      const lookup = lookUpFiledSource({
        wikiRoot,
        contentSha256: sha256Of(note.bytes),
        fingerprintAt: (path) => fingerprintAt(path, note.bytes.byteLength),
        citable: outsideUnfiledFolder(wikiRoot, unfiledFolder, sourcePath),
        recordId:
          asWritten(block, "person_id") ?? asWritten(block, "record_id"),
        filedRecords: existing.filter(
          (record) => folderOf(record.path) !== unfiledFolder,
        ),
        ledgerSources: readSourceLedger(wikiRoot),
      });
      if (lookup.kind === "several")
        return refuse(severalRecordsMessage(lookup.pointers));
      const planned = planPlaygroundFiling(
        {
          sourcePath,
          sourceText,
          family: chosenFamily,
          explicitTitle: input["--title"] ?? null,
          canonicalPath: lookup.canonicalPath,
          today: melbourneDay(now()),
        },
        table,
        (note) => checkRecord(note, table),
      );
      const targetExists = existing.some(
        (note) => note.path === planned.targetPath,
      );
      const duplicates = findDuplicates([
        ...existing.filter(
          (note) =>
            note.path !== planned.targetPath &&
            folderOf(note.path) !== unfiledFolder,
        ),
        parseNote(planned.targetPath, planned.record),
      ]).duplicates.filter((group) => group.paths.includes(planned.targetPath));
      const { filedSource, targetFrom } = lookup;
      const message =
        filedSource === null
          ? planMessage(planned, targetExists, duplicates.length)
          : filedMessage(filedSource);
      return context.result(
        succeeded(planIdentity),
        report(message, {
          ...planned,
          targetExists,
          duplicates,
          targetFrom,
          filedSource,
        }),
      );
    },
  });
  return [plan] as const;
}

export const filingCommands = filingCommandsFor();
