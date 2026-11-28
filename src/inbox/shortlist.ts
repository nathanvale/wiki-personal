import { readFamilyTable } from "agent-wiki-core/family";
import { requireUnfiledFolder } from "../shared/unfiled-folder.ts";
import { inboxShortlist } from "./shortlist-groups.ts";
import { canonicalRoutes } from "../shared/routes.ts";
import { readFolderNotes } from "agent-wiki-core/notes";
import { wikiInput, wikiReadCommand } from "agent-wiki-core/commands";

export const inboxShortlistCommand = wikiReadCommand(
  {
    identity: "wiki-personal.inbox.shortlist",
    route: canonicalRoutes.inboxShortlist,
    summary:
      "Group inbox notes for review using filed people's names, aliases and record IDs. It writes nothing.",
  },
  {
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
  } as const,
  (wikiRoot, input) => {
    const loaded = readFamilyTable(wikiRoot);
    if (!loaded.ok)
      return { kind: "refused", message: `${loaded.path}: ${loaded.detail}` };
    const unfiled = requireUnfiledFolder(loaded.table);
    if (!unfiled.ok) return { kind: "refused", message: unfiled.message };
    const shortlist = inboxShortlist(
      readFolderNotes(wikiRoot, unfiled.folder),
      readFolderNotes(wikiRoot, "wiki/people"),
      input["--person-cards"] === true,
    );
    return {
      message: `Ready for review: ${shortlist.readyForReview.length}. Hold: ${shortlist.hold.length}.`,
      data: shortlist,
    };
  },
);
