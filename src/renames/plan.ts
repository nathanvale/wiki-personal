import { planRenames } from "./accepted-renames.ts";
import { renames } from "../families/rules.ts";
import { readRenameInputs } from "../shared/markdown-files.ts";
import {
  aliasRoute,
  canonicalRoute,
  wikiReadCommand,
} from "../shared/route-alias.ts";
import { wikiInput } from "../shared/wiki-command.ts";

const renamePlanSummary =
  "Report every change the accepted renames would make. It changes nothing.";

const renamePlanAnswer = (wikiRoot: string) => {
  const changes = planRenames(readRenameInputs(wikiRoot));
  return {
    message: `${changes.length} planned changes.`,
    data: { renames, changes },
  };
};

export const renamePlan = wikiReadCommand(
  canonicalRoute(
    "wiki-personal.rename.plan",
    ["rename", "plan"],
    renamePlanSummary,
  ),
  wikiInput,
  renamePlanAnswer,
);

export const renamesPlanAlias = wikiReadCommand(
  aliasRoute(
    "wiki-personal.renames.plan",
    ["renames", "plan"],
    ["rename", "plan"],
    renamePlanSummary,
  ),
  wikiInput,
  renamePlanAnswer,
);
