import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import {
  noWikiRoot,
  preconditionUnmet,
  refused,
  report,
  succeeded,
  wikiInput,
  wikiStations,
} from "agent-wiki-core/commands";
import { readFamilyTable } from "agent-wiki-core/family";
import { folderOf, isWikiRoot, readRecords } from "agent-wiki-core/notes";
import { recordEvidenceFindings } from "../shared/check-record.ts";
import { canonicalRoutes } from "../shared/routes.ts";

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
    const loaded = readFamilyTable(wikiRoot);
    if (!loaded.ok)
      return context.result(
        preconditionUnmet(evidenceCheckIdentity),
        refused(`${loaded.path}: ${loaded.detail}`),
      );
    const notes = readRecords(wikiRoot);
    const findings = notes.flatMap((note) =>
      recordEvidenceFindings(note, folderOf(note.path), loaded.table),
    );
    return context.result(
      succeeded(evidenceCheckIdentity),
      report(`${findings.length} findings in ${notes.length} notes.`, {
        notes: notes.length,
        findings,
      }),
    );
  },
});
