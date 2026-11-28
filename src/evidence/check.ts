import { wikiInput, wikiReadCommand } from "agent-wiki-core/commands";
import { readFamilyTable } from "agent-wiki-core/family";
import { folderOf, readRecords } from "agent-wiki-core/notes";
import { recordEvidenceFindings } from "../shared/check-record.ts";
import { canonicalRoutes } from "../shared/routes.ts";

export const evidenceCheck = wikiReadCommand(
  {
    identity: "wiki-personal.evidence.check",
    route: canonicalRoutes.evidenceCheck,
    summary:
      "Report fact lines and relationship claims that lack a link, a date or a provenance label.",
  },
  wikiInput,
  (wikiRoot) => {
    const loaded = readFamilyTable(wikiRoot);
    if (!loaded.ok)
      return { kind: "refused", message: `${loaded.path}: ${loaded.detail}` };
    const notes = readRecords(wikiRoot);
    const findings = notes.flatMap((note) =>
      recordEvidenceFindings(note, folderOf(note.path), loaded.table),
    );
    return {
      message: `${findings.length} findings in ${notes.length} notes.`,
      data: {
        notes: notes.length,
        findings,
      },
    };
  },
);
