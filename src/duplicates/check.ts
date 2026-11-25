import { findDuplicates } from "../shared/duplicate-groups.ts";
import { readRecords } from "../shared/markdown-files.ts";
import {
  aliasRoute,
  canonicalRoute,
  wikiReadCommand,
} from "../shared/route-alias.ts";
import { wikiInput } from "../shared/wiki-command.ts";

const duplicateCheckSummary =
  "Report notes that share a record ID, or a title or alias within one family.";

const duplicateCheckAnswer = (wikiRoot: string) => {
  const found = findDuplicates(readRecords(wikiRoot));
  return {
    message: `${found.duplicates.length} duplicate groups in ${found.notes} notes.`,
    data: found,
  };
};

export const duplicateCheck = wikiReadCommand(
  canonicalRoute(
    "wiki-personal.duplicate.check",
    ["duplicate", "check"],
    duplicateCheckSummary,
  ),
  wikiInput,
  duplicateCheckAnswer,
);

export const duplicatesCheckAlias = wikiReadCommand(
  aliasRoute(
    "wiki-personal.duplicates.check",
    ["duplicates", "check"],
    ["duplicate", "check"],
    duplicateCheckSummary,
  ),
  wikiInput,
  duplicateCheckAnswer,
);
