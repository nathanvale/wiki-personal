import {
  baseTag,
  discoveryTagLimit,
  discoveryTags,
  families,
  renames,
  reservedFamilies,
} from "./rules.ts";
import {
  aliasRoute,
  canonicalRoute,
  noInputCommand,
} from "../shared/route-alias.ts";

const familyListSummary =
  "List the record families, their folders, headings and tags.";

const familyListAnswer = () => ({
  message: `${families.length} defined families.`,
  data: {
    families,
    reservedFamilies,
    baseTag,
    discoveryTags,
    discoveryTagLimit,
    renames,
  },
});

export const familyList = noInputCommand(
  canonicalRoute(
    "wiki-personal.family.list",
    ["family", "list"],
    familyListSummary,
  ),
  familyListAnswer,
);

export const familiesListAlias = noInputCommand(
  aliasRoute(
    "wiki-personal.families.list",
    ["families", "list"],
    ["family", "list"],
    familyListSummary,
  ),
  familyListAnswer,
);
