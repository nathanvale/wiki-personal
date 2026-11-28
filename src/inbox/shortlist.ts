import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { familyTable } from "../family/rules.ts";
import { inboxShortlist } from "./shortlist-groups.ts";
import { canonicalRoutes } from "../shared/routes.ts";
import { isWikiRoot, readFolderNotes } from "agent-wiki-core/notes";
import {
  noWikiRoot,
  preconditionUnmet,
  report,
  succeeded,
  wikiInput,
  wikiStations,
} from "agent-wiki-core/commands";

const identity = "wiki-personal.inbox.shortlist";

export const inboxShortlistCommand = command({
  identity,
  route: canonicalRoutes.inboxShortlist,
  summary:
    "Group inbox notes for review using filed people's names, aliases and record IDs. It writes nothing.",
  input: {
    ...wikiInput,
    options: [
      ...wikiInput.options,
      {
        name: "--person-cards",
        aliases: [],
        summary:
          "Match only source notes with type: person. Hold all other notes for family review.",
        required: false,
        repeatable: false,
        value: null,
      },
    ],
  },
  capabilities: {},
  stations: wikiStations(identity),
  run: (input, context) => {
    const root = resolve(input["--wiki"]);
    if (!isWikiRoot(root))
      return context.result(preconditionUnmet(identity), noWikiRoot);
    const shortlist = inboxShortlist(
      readFolderNotes(root, familyTable.unfiledFolder),
      readFolderNotes(root, "wiki/people"),
      input["--person-cards"] === true,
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
