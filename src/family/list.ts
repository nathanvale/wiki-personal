import {
  baseTag,
  discoveryTagLimit,
  discoveryTags,
  families,
  renames,
  reservedFamilies,
} from "./rules.ts";
import { canonicalRoutes } from "../shared/routes.ts";
import { noInputCommand } from "agent-wiki-core/commands";

export const familyList = noInputCommand(
  {
    identity: "wiki-personal.family.list",
    route: canonicalRoutes.familyList,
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
