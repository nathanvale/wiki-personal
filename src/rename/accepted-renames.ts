import { renames } from "../family/rules.ts";
import type { Rename } from "../family/rules.ts";
import type {
  MarkdownFile,
  RenameInputs,
} from "agent-wiki-core/shared/markdown-files";

export type PlannedChange = {
  readonly path: string;
  readonly kind:
    | "family-property"
    | "move-note"
    | "move-template"
    | "heading"
    | "path-reference";
  readonly from: string;
  readonly to: string;
  readonly occurrences: number;
  readonly collision: boolean;
};

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function occurrences(text: string, pattern: RegExp): number {
  return [...text.matchAll(pattern)].length;
}

function familyChanges(inputs: RenameInputs, rename: Rename): PlannedChange[] {
  const properties = inputs.markdownFiles
    .filter((file) => file.family === rename.from)
    .map(
      (file): PlannedChange => ({
        path: file.path,
        kind: "family-property",
        from: rename.from,
        to: rename.to,
        occurrences: 1,
        collision: false,
      }),
    );
  const template = `templates/${rename.from}.md`;
  const target = `templates/${rename.to}.md`;
  const move: PlannedChange[] = inputs.paths.has(template)
    ? [
        {
          path: template,
          kind: "move-template",
          from: template,
          to: target,
          occurrences: 1,
          collision: inputs.paths.has(target),
        },
      ]
    : [];
  return [...properties, ...move];
}

function folderChanges(inputs: RenameInputs, rename: Rename): PlannedChange[] {
  const moves = [...inputs.paths]
    .filter((path) => path.startsWith(rename.from))
    .map((path): PlannedChange => {
      const to = path.replace(rename.from, rename.to);
      return {
        path,
        kind: "move-note",
        from: path,
        to,
        occurrences: 1,
        collision: inputs.paths.has(to),
      };
    });
  const short = rename.from.replace(/^wiki\//, "");
  const pattern = new RegExp(
    `${escaped(rename.from)}|(?<=\\[\\[|\\]\\()${escaped(short)}`,
    "g",
  );
  const references = [...inputs.texts].flatMap(
    ([path, text]): PlannedChange[] => {
      const count = occurrences(text, pattern);
      return count > 0
        ? [
            {
              path,
              kind: "path-reference",
              from: rename.from,
              to: rename.to,
              occurrences: count,
              collision: false,
            },
          ]
        : [];
    },
  );
  return [...moves, ...references];
}

function headingChanges(
  files: readonly MarkdownFile[],
  rename: Rename,
): PlannedChange[] {
  const pattern = new RegExp(`^## ${escaped(rename.from)}[ \\t]*$`, "gm");
  return files.flatMap((file): PlannedChange[] => {
    const count = occurrences(file.text, pattern);
    return count > 0
      ? [
          {
            path: file.path,
            kind: "heading",
            from: rename.from,
            to: rename.to,
            occurrences: count,
            collision: false,
          },
        ]
      : [];
  });
}

export function planRenames(inputs: RenameInputs): PlannedChange[] {
  return renames.flatMap((rename) => {
    if (rename.kind === "family") return familyChanges(inputs, rename);
    if (rename.kind === "folder") return folderChanges(inputs, rename);
    return headingChanges(inputs.markdownFiles, rename);
  });
}
