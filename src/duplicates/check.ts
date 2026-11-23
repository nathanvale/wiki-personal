import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { findDuplicates } from "../shared/duplicate-groups.ts";
import { isWikiRoot, readRecords } from "../shared/markdown-files.ts";
import {
  noWikiRoot,
  preconditionUnmet,
  report,
  succeeded,
  wikiInput,
  wikiStations,
} from "../shared/wiki-command.ts";

const duplicatesIdentity = "wiki-personal.duplicates.check";

export const duplicatesCheck = command({
  identity: duplicatesIdentity,
  route: ["duplicates", "check"],
  summary:
    "Report notes that share a record ID, or a title or alias within one family.",
  input: wikiInput,
  capabilities: {},
  stations: wikiStations(duplicatesIdentity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(preconditionUnmet(duplicatesIdentity), noWikiRoot);
    const found = findDuplicates(readRecords(wikiRoot));
    return context.result(
      succeeded(duplicatesIdentity),
      report(
        `${found.duplicates.length} duplicate groups in ${found.notes} notes.`,
        found,
      ),
    );
  },
});
