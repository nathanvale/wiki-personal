import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./support/wiki.ts";

const copiedCoreExamples = [
  [".obsidian/app.json", "examples/obsidian/app.json"],
  [".obsidian/core-plugins.json", "examples/obsidian/core-plugins.json"],
  [".obsidian/templates.json", "examples/obsidian/templates.json"],
  [".obsidian/types.json", "examples/obsidian/types.json"],
  ["saved-views/research.base", "examples/saved-views/research.base"],
  [
    "saved-views/research-about-this.base",
    "examples/saved-views/research-about-this.base",
  ],
] as const;

test("committed Obsidian settings and saved views match the pinned agent-wiki-core examples byte for byte", () => {
  expect(copiedCoreExamples).toHaveLength(6);
  const differences = copiedCoreExamples.flatMap(
    ([committedPath, coreExamplePath]) => {
      const committed = readFileSync(join(root, committedPath));
      const coreExample = readFileSync(
        join(root, "node_modules", "agent-wiki-core", coreExamplePath),
      );
      return committed.equals(coreExample)
        ? []
        : [
            `${committedPath} differs from node_modules/agent-wiki-core/${coreExamplePath}`,
          ];
    },
  );
  expect(differences).toEqual([]);
});
