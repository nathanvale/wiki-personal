import { findDuplicates } from "../shared/duplicate-groups.ts";
import { canonicalRoutes } from "../shared/routes.ts";
import { readRecords } from "agent-wiki-core/notes";
import { wikiInput, wikiReadCommand } from "agent-wiki-core/commands";

export const duplicateCheck = wikiReadCommand(
  {
    identity: "wiki-personal.duplicate.check",
    route: canonicalRoutes.duplicateCheck,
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
