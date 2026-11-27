import { findDuplicates } from "../shared/duplicate-groups.ts";
import { readRecords } from "agent-wiki-core/shared/markdown-files";
import {
  wikiInput,
  wikiReadCommand,
} from "agent-wiki-core/shared/wiki-command";

export const duplicateCheck = wikiReadCommand(
  {
    identity: "wiki-personal.duplicate.check",
    route: ["duplicate", "check"],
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
