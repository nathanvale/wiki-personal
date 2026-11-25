import {
  renderHeadingRules,
  renderFamilyTemplate,
  familyTemplatePath,
} from "./family-templates.ts";
import { families } from "./rules.ts";
import { noInputCommand } from "../shared/wiki-command.ts";

export const familyRender = noInputCommand(
  {
    identity: "wiki-personal.family.render",
    route: ["family", "render"],
    renamedFrom: [["families", "render"]],
    summary:
      "Render every family template and the gate heading rules from the family table.",
  },
  () => ({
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
  }),
);
