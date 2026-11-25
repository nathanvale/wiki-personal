import {
  renderHeadingRules,
  renderFamilyTemplate,
  familyTemplatePath,
} from "./family-templates.ts";
import { families } from "./rules.ts";
import {
  aliasRoute,
  canonicalRoute,
  noInputCommand,
} from "../shared/route-alias.ts";

const familyRenderSummary =
  "Render every family template and the gate heading rules from the family table.";

const familyRenderAnswer = () => ({
  message: `Rendered ${families.length} family templates and their heading rules.`,
  data: {
    familyTemplates: Object.fromEntries(
      families.map((family) => [
        familyTemplatePath(family),
        renderFamilyTemplate(family),
      ]),
    ),
    heading_templates: renderHeadingRules(),
  },
});

export const familyRender = noInputCommand(
  canonicalRoute(
    "wiki-personal.family.render",
    ["family", "render"],
    familyRenderSummary,
  ),
  familyRenderAnswer,
);

export const familiesRenderAlias = noInputCommand(
  aliasRoute(
    "wiki-personal.families.render",
    ["families", "render"],
    ["family", "render"],
    familyRenderSummary,
  ),
  familyRenderAnswer,
);
