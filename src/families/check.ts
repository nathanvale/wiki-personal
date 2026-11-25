import {
  evidenceFindingKinds,
  recordFindings,
} from "../shared/check-record.ts";
import {
  aliasRoute,
  canonicalRoute,
  wikiReadCommand,
} from "../shared/route-alias.ts";
import { wikiInput } from "../shared/wiki-command.ts";

const familyCheckSummary =
  "Report notes whose folder, family, tags, summary, title, required sections or body disagree with the family table, or that cite with an absolute link.";

const familyCheckAnswer = (wikiRoot: string) => {
  const found = recordFindings(
    wikiRoot,
    (kind) => !evidenceFindingKinds.has(kind),
  );
  return {
    message: `${found.findings.length} findings in ${found.notes} notes.`,
    data: found,
  };
};

export const familyCheck = wikiReadCommand(
  canonicalRoute(
    "wiki-personal.family.check",
    ["family", "check"],
    familyCheckSummary,
  ),
  wikiInput,
  familyCheckAnswer,
);

export const familiesCheckAlias = wikiReadCommand(
  aliasRoute(
    "wiki-personal.families.check",
    ["families", "check"],
    ["family", "check"],
    familyCheckSummary,
  ),
  wikiInput,
  familyCheckAnswer,
);
