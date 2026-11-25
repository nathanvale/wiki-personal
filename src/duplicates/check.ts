import { findDuplicates } from "../shared/duplicate-groups.ts";
import { readRecords } from "../shared/markdown-files.ts";
import { wikiInput, wikiReadCommand } from "../shared/wiki-command.ts";

export const duplicateCheck = wikiReadCommand(
  {
    identity: "wiki-personal.duplicate.check",
    route: ["duplicate", "check"],
    renamedFrom: [["duplicates", "check"]],
    summary:
      "Report notes that share a record ID, or a title or alias within one family.",
  },
  wikiInput,
  (wikiRoot) => {
    const found = findDuplicates(readRecords(wikiRoot));
    return {
      message: `${found.duplicates.length} duplicate groups in ${found.notes} notes.`,
      data: found,
    };
  },
);
