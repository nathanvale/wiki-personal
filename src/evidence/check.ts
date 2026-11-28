import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import {
  evidenceFindingKinds,
  recordFindings,
} from "../shared/check-record.ts";
import { canonicalRoutes } from "../shared/routes.ts";
import { isWikiRoot } from "agent-wiki-core/notes";
import {
  noWikiRoot,
  preconditionUnmet,
  report,
  succeeded,
  wikiInput,
  wikiStations,
} from "agent-wiki-core/commands";

const evidenceCheckIdentity = "wiki-personal.evidence.check";

export const evidenceCheck = command({
  identity: evidenceCheckIdentity,
  route: canonicalRoutes.evidenceCheck,
  summary:
    "Report fact lines and relationship claims that lack a link, a date or a provenance label.",
  input: wikiInput,
  capabilities: {},
  stations: wikiStations(evidenceCheckIdentity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(
        preconditionUnmet(evidenceCheckIdentity),
        noWikiRoot,
      );
    const found = recordFindings(wikiRoot, (kind) =>
      evidenceFindingKinds.has(kind),
    );
    return context.result(
      succeeded(evidenceCheckIdentity),
      report(
        `${found.findings.length} findings in ${found.notes} notes.`,
        found,
      ),
    );
  },
});
