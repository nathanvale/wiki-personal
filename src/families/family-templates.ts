import { baseTag, families } from "./rules.ts";
import type { Family } from "./rules.ts";

export type HeadingRule = {
  readonly family: string;
  readonly template: string;
  readonly optional: readonly string[];
};

export function familyTemplatePath(family: Family): string {
  return `templates/${family.family}.md`;
}

export function renderFamilyTemplate(family: Family): string {
  const properties = [
    "type: entity",
    'title: "{{title}}"',
    "status: active",
    'created: "{{date}}"',
    'updated: "{{date}}"',
    `tags: [${baseTag}]`,
    'record_id: ""',
    `family: ${family.family}`,
    ...family.extraProperties,
  ];
  const sections = family.headings.map(
    (heading) => `## ${heading.name}\n\n<!-- ${heading.hint} -->\n`,
  );
  const body =
    sections.length === 0
      ? "# {{title}}\n"
      : `# {{title}}\n\n${sections.join("\n")}`;
  return `---\n${properties.join("\n")}\n---\n\n${body}`;
}

export function renderHeadingRules(): Record<string, HeadingRule> {
  return Object.fromEntries(
    families.map((family) => [
      family.folder,
      {
        family: family.family,
        template: familyTemplatePath(family),
        optional: family.headings
          .filter((heading) => heading.optional)
          .map((heading) => heading.name),
      },
    ]),
  );
}
