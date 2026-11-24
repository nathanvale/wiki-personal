import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import {
  evidenceFindingKinds,
  recordFindings,
} from "../shared/check-record.ts";
import { isWikiRoot } from "../shared/markdown-files.ts";
import {
  noWikiRoot,
  preconditionUnmet,
  report,
  succeeded,
  wikiInput,
  wikiStations,
} from "../shared/wiki-command.ts";

const familiesCheckIdentity = "wiki-personal.families.check";

export const familiesCheck = command({
  identity: familiesCheckIdentity,
  route: ["families", "check"],
  summary:
    "Report notes whose folder, family, tags, summary, title, required sections or body disagree with the family table, or that cite with an absolute link.",
  input: wikiInput,
  capabilities: {},
  stations: wikiStations(familiesCheckIdentity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(
        preconditionUnmet(familiesCheckIdentity),
        noWikiRoot,
      );
    const found = recordFindings(
      wikiRoot,
      (kind) => !evidenceFindingKinds.has(kind),
    );
    return context.result(
      succeeded(familiesCheckIdentity),
      report(
        `${found.findings.length} findings in ${found.notes} notes.`,
        found,
      ),
    );
  },
});
