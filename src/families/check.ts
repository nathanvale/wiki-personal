import {
  evidenceFindingKinds,
  recordFindings,
} from "../shared/check-record.ts";
import { wikiInput, wikiReadCommand } from "../shared/wiki-command.ts";

export const familyCheck = wikiReadCommand(
  {
    identity: "wiki-personal.family.check",
    route: ["family", "check"],
    renamedFrom: [["families", "check"]],
    summary:
      "Report notes whose folder, family, tags, summary, title, required sections or body disagree with the family table, or that cite with an absolute link.",
  },
  wikiInput,
  (wikiRoot) => {
    const found = recordFindings(
      wikiRoot,
      (kind) => !evidenceFindingKinds.has(kind),
    );
    return {
      message: `${found.findings.length} findings in ${found.notes} notes.`,
      data: found,
    };
  },
);
