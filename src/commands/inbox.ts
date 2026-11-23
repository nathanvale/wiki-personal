import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { familyTable } from "../families/family-table.ts";
import { inboxShortlist } from "../inbox/shortlist.ts";
import { isWikiRoot, readFolderNotes } from "../wiki/markdown-files.ts";
import {
  noWikiRoot,
  preconditionUnmet,
  report,
  succeeded,
  wikiInput,
  wikiStations,
} from "./shared.ts";

const identity = "wiki-personal.inbox.shortlist";

export const inboxShortlistCommand = command({
  identity,
  route: ["inbox", "shortlist"],
  summary:
    "Group inbox notes for review using filed people's names, aliases and record IDs. It writes nothing.",
  input: wikiInput,
  capabilities: {},
  stations: wikiStations(identity),
  run: (input, context) => {
    const root = resolve(input["--wiki"]);
    if (!isWikiRoot(root))
      return context.result(preconditionUnmet(identity), noWikiRoot);
    const shortlist = inboxShortlist(
      readFolderNotes(root, familyTable.unfiledFolder),
      readFolderNotes(root, "wiki/people"),
    );
    return context.result(
      succeeded(identity),
      report(
        `Ready for review: ${shortlist.readyForReview.length}. Hold: ${shortlist.hold.length}.`,
        shortlist,
      ),
    );
  },
});
