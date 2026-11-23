import { command } from "agent-cli-kernel";
import {
  renderHeadingRules,
  renderFamilyTemplate,
  familyTemplatePath,
} from "./family-templates.ts";
import { families } from "./rules.ts";
import { noInput, report, succeeded } from "../shared/wiki-command.ts";

const renderIdentity = "wiki-personal.families.render";

export const familiesRender = command({
  identity: renderIdentity,
  route: ["families", "render"],
  summary:
    "Render every family template and the gate heading rules from the family table.",
  input: noInput,
  capabilities: {},
  run: (_input, context) =>
    context.result(
      succeeded(renderIdentity),
      report(
        `Rendered ${families.length} family templates and their heading rules.`,
        {
          familyTemplates: Object.fromEntries(
            families.map((family) => [
              familyTemplatePath(family),
              renderFamilyTemplate(family),
            ]),
          ),
          heading_templates: renderHeadingRules(),
        },
      ),
    ),
});
