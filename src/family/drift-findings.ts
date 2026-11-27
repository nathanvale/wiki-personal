import {
  renderHeadingRules,
  renderFamilyTemplate,
  familyTemplatePath,
} from "./family-templates.ts";
import type { HeadingRule } from "./family-templates.ts";
import { families } from "./rules.ts";
import type { FamilyTemplateFile } from "agent-wiki-core/shared/markdown-files";
import type { InstalledHeadingRules } from "./gate-policy.ts";
import { fieldsOf, unixLineEndings } from "agent-wiki-core/shared/values";

export type DriftFinding = {
  readonly path: string;
  readonly kind:
    | "template-missing"
    | "template-differs"
    | "template-unexpected"
    | "gate-policy-unreadable"
    | "rule-missing"
    | "rule-differs"
    | "rule-unexpected";
  readonly detail: string;
};

export type InstalledGatePolicy = {
  readonly path: string;
  readonly headingRules: InstalledHeadingRules;
};

function plain(text: string): string {
  return unixLineEndings(text).trimEnd();
}

function templateFinding(
  path: string,
  expected: string,
  found: FamilyTemplateFile | undefined,
): DriftFinding[] {
  if (found === undefined)
    return [
      {
        path,
        kind: "template-missing",
        detail:
          "the family table defines this family template and the wiki has no file",
      },
    ];
  if (found.text === null)
    return [
      { path, kind: "template-differs", detail: "the path is not a file" },
    ];
  if (found.text === expected) return [];
  const detail =
    plain(found.text) === plain(expected)
      ? "only line endings or the final newline differ"
      : "the content differs from what the family table renders";
  return [{ path, kind: "template-differs", detail }];
}

function templateDrift(
  templates: readonly FamilyTemplateFile[],
): DriftFinding[] {
  const expected = new Map(
    families.map((family) => [
      familyTemplatePath(family),
      renderFamilyTemplate(family),
    ]),
  );
  const extra = templates
    .filter(
      (template) => template.text !== null && !expected.has(template.path),
    )
    .map(
      (template): DriftFinding => ({
        path: template.path,
        kind: "template-unexpected",
        detail: "no family in the family table owns this family template",
      }),
    );
  const fromTable = [...expected].flatMap(([path, text]) =>
    templateFinding(
      path,
      text,
      templates.find((template) => template.path === path),
    ),
  );
  return [...fromTable, ...extra];
}

function sameRule(installed: unknown, expected: HeadingRule): boolean {
  const rule = fieldsOf(installed);
  const optional: unknown = rule?.["optional"];
  return (
    rule?.["family"] === expected.family &&
    rule["template"] === expected.template &&
    Array.isArray(optional) &&
    optional.length === expected.optional.length &&
    expected.optional.every((heading, index) => optional[index] === heading)
  );
}

function ruleDrift(gatePolicy: InstalledGatePolicy): DriftFinding[] {
  const installed = gatePolicy.headingRules;
  if (!installed.ok)
    return [
      {
        path: gatePolicy.path,
        kind: "gate-policy-unreadable",
        detail: installed.detail,
      },
    ];
  const expected = new Map(Object.entries(renderHeadingRules()));
  const fromTable = [...expected].flatMap(([folder, rule]): DriftFinding[] => {
    if (!installed.rules.has(folder))
      return [
        {
          path: folder,
          kind: "rule-missing",
          detail: `the gate policy has no heading rule for ${rule.family}`,
        },
      ];
    return sameRule(installed.rules.get(folder), rule)
      ? []
      : [
          {
            path: folder,
            kind: "rule-differs",
            detail: `installed ${JSON.stringify(installed.rules.get(folder))}`,
          },
        ];
  });
  const extra = [...installed.rules.keys()]
    .filter((folder) => !expected.has(folder))
    .map(
      (folder): DriftFinding => ({
        path: folder,
        kind: "rule-unexpected",
        detail: "no family in the family table owns this folder",
      }),
    );
  return [...fromTable, ...extra];
}

export function driftFindings(
  templates: readonly FamilyTemplateFile[],
  gatePolicy: InstalledGatePolicy | null,
): { gatePolicyCompared: boolean; findings: DriftFinding[] } {
  return {
    gatePolicyCompared: gatePolicy?.headingRules.ok ?? false,
    findings: [
      ...templateDrift(templates),
      ...(gatePolicy === null ? [] : ruleDrift(gatePolicy)),
    ],
  };
}
