import { planRenames } from "./accepted-renames.ts";
import { renames } from "../family/rules.ts";
import { readRenameInputs } from "agent-wiki-core/shared/markdown-files";
import {
  wikiInput,
  wikiReadCommand,
} from "agent-wiki-core/shared/wiki-command";

export const renamePlan = wikiReadCommand(
  {
    identity: "wiki-personal.rename.plan",
    route: ["rename", "plan"],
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
