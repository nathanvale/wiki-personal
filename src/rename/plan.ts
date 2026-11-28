import { planRenames } from "./accepted-renames.ts";
import { renames } from "../family/rules.ts";
import { canonicalRoutes } from "../shared/routes.ts";
import { readRenameInputs } from "agent-wiki-core/notes";
import { wikiInput, wikiReadCommand } from "agent-wiki-core/commands";

export const renamePlan = wikiReadCommand(
  {
    identity: "wiki-personal.rename.plan",
    route: canonicalRoutes.renamePlan,
    summary:
      "Report every change the accepted renames would make. It changes nothing.",
  },
  wikiInput,
  (wikiRoot) => {
    const changes = planRenames(readRenameInputs(wikiRoot));
    return {
      message: `${changes.length} planned changes.`,
      data: { renames, changes },
    };
  },
);
