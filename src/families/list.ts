import { command } from "agent-cli-kernel";
import {
  baseTag,
  discoveryTagLimit,
  discoveryTags,
  families,
  renames,
  reservedFamilies,
} from "./rules.ts";
import { noInput, report, succeeded } from "../shared/wiki-command.ts";

const listIdentity = "wiki-personal.families.list";

export const familiesList = command({
  identity: listIdentity,
  route: ["families", "list"],
  summary: "List the record families, their folders, headings and tags.",
  input: noInput,
  capabilities: {},
  run: (_input, context) =>
    context.result(
      succeeded(listIdentity),
      report(`${families.length} defined families.`, {
        families,
        reservedFamilies,
        baseTag,
        discoveryTags,
        discoveryTagLimit,
        renames,
      }),
    ),
});
