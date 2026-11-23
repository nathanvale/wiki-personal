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

const identity = "wiki-personal.evidence.check";

export const evidenceCheck = command({
  identity,
  route: ["evidence", "check"],
  summary:
    "Report fact lines and relationship claims that lack a link, a date or a provenance label.",
  input: wikiInput,
  capabilities: {},
  stations: wikiStations(identity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(preconditionUnmet(identity), noWikiRoot);
    const found = recordFindings(wikiRoot, (kind) =>
      evidenceFindingKinds.has(kind),
    );
    return context.result(
      succeeded(identity),
      report(
        `${found.findings.length} findings in ${found.notes} notes.`,
        found,
      ),
    );
  },
});
