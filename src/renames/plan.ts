import { planRenames } from "./accepted-renames.ts";
import { renames } from "../families/rules.ts";
import { readRenameInputs } from "../shared/markdown-files.ts";
import { wikiInput, wikiReadCommand } from "../shared/wiki-command.ts";

export const renamePlan = wikiReadCommand(
  {
    identity: "wiki-personal.rename.plan",
    route: ["rename", "plan"],
    renamedFrom: [["renames", "plan"]],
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
