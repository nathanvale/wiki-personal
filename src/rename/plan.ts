import { wikiInput, wikiReadCommand } from "agent-wiki-core/commands";
import { readFamilyTable } from "agent-wiki-core/family";
import { readRenameInputs } from "agent-wiki-core/notes";
import { canonicalRoutes } from "../shared/routes.ts";
import { planRenames } from "./accepted-renames.ts";

export const renamePlan = wikiReadCommand(
  {
    identity: "wiki-personal.rename.plan",
    route: canonicalRoutes.renamePlan,
    summary:
      "Report every change the accepted renames would make. It changes nothing.",
  },
  wikiInput,
  (wikiRoot) => {
    const loaded = readFamilyTable(wikiRoot);
    if (!loaded.ok)
      return { kind: "refused", message: `${loaded.path}: ${loaded.detail}` };
    const { renames } = loaded.table;
    const changes = planRenames(readRenameInputs(wikiRoot), renames);
    return {
      message: `${changes.length} planned changes.`,
      data: { renames, changes },
    };
  },
);
