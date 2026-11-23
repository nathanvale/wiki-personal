import { posix, resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { familyTable } from "../families/rules.ts";
import {
  isPlaygroundNote,
  planPlaygroundFiling,
} from "../filing/playground.ts";
import type { FilingPlan } from "../filing/playground.ts";
import { checkRecord } from "../shared/check-record.ts";
import { findDuplicates } from "../shared/duplicate-groups.ts";
import {
  folderOf,
  isWikiRoot,
  parseNote,
  readRecords,
} from "../shared/markdown-files.ts";
import { readContainedNote } from "../filing/contained-note.ts";
import { melbourneDay } from "../shared/values.ts";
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
} from "../shared/wiki-command.ts";

const planIdentity = "wiki-personal.filing.plan";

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
    route: ["filing", "plan"],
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
      const chosenFamily = familyTable.families.find(
        (family) => family.family === input["--family"],
      );
      if (chosenFamily === undefined) {
        const defined = familyTable.families
          .map((family) => family.family)
          .join(", ");
        return refuse(
          `Unknown or undefined family "${input["--family"]}". Choose one of: ${defined}.`,
        );
      }
      const sourcePath = posix.normalize(
        input["--record"].replaceAll("\\", "/").replace(/^\.\//, ""),
      );
      if (
        sourcePath.startsWith("/") ||
        folderOf(sourcePath) !== familyTable.unfiledFolder
      )
        return refuse(
          `The --record path must be an unfiled note inside ${familyTable.unfiledFolder}.`,
        );
      const note = readContainedNote(
        wikiRoot,
        sourcePath,
        familyTable.unfiledFolder,
      );
      if (note.kind === "linked")
        return refuse(
          `${note.linkedPath} is a symlink inside the wiki root, and filing plan reads only a real file inside ${familyTable.unfiledFolder}, so it would read a note from outside the wiki. Repair: Replace ${note.linkedPath} with the real file or folder it points at, or copy the note into ${familyTable.unfiledFolder}, then run filing plan again.`,
        );
      if (note.kind === "missing")
        return refuse("No note at the --record path inside the wiki root.");
      const sourceText = note.text;
      if (!isPlaygroundNote(sourceText))
        return refuse(
          "This note is not in playground source format: its sources name no qmd://vault/context/ note. Only the playground converter is built.",
        );
      const planned = planPlaygroundFiling(
        {
          sourcePath,
          sourceText,
          family: chosenFamily,
          explicitTitle: input["--title"] ?? null,
          today: melbourneDay(now()),
        },
        familyTable,
        (note) => checkRecord(note, familyTable),
      );
      const existing = readRecords(wikiRoot);
      const targetExists = existing.some(
        (note) => note.path === planned.targetPath,
      );
      const duplicates = findDuplicates([
        ...existing.filter(
          (note) =>
            note.path !== planned.targetPath &&
            folderOf(note.path) !== familyTable.unfiledFolder,
        ),
        parseNote(planned.targetPath, planned.record),
      ]).duplicates.filter((group) => group.paths.includes(planned.targetPath));
      const message = planMessage(planned, targetExists, duplicates.length);
      return context.result(
        succeeded(planIdentity),
        report(message, { ...planned, targetExists, duplicates }),
      );
    },
  });
  return [plan] as const;
}

export const filingCommands = filingCommandsFor();
