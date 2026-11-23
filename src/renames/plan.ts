import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { planRenames } from "./accepted-renames.ts";
import { renames } from "../families/rules.ts";
import { isWikiRoot, readRenameInputs } from "../shared/markdown-files.ts";
import {
  noWikiRoot,
  preconditionUnmet,
  report,
  succeeded,
  wikiInput,
  wikiStations,
} from "../shared/wiki-command.ts";

const planIdentity = "wiki-personal.renames.plan";

export const renamesPlan = command({
  identity: planIdentity,
  route: ["renames", "plan"],
  summary:
    "Report every change the accepted renames would make. It changes nothing.",
  input: wikiInput,
  capabilities: {},
  stations: wikiStations(planIdentity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(preconditionUnmet(planIdentity), noWikiRoot);
    const changes = planRenames(readRenameInputs(wikiRoot));
    return context.result(
      succeeded(planIdentity),
      report(`${changes.length} planned changes.`, { renames, changes }),
    );
  },
});
