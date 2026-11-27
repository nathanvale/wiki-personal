import {
  baseTag,
  discoveryTagLimit,
  discoveryTags,
  families,
  renames,
  reservedFamilies,
} from "./rules.ts";
import { noInputCommand } from "agent-wiki-core/shared/wiki-command";

export const familyList = noInputCommand(
  {
    identity: "wiki-personal.family.list",
    route: ["family", "list"],
    summary: "List the record families, their folders, headings and tags.",
  },
  () => ({
    message: `${families.length} defined families.`,
    data: {
      families,
      reservedFamilies,
      baseTag,
      discoveryTags,
      discoveryTagLimit,
      renames,
    },
  }),
);
