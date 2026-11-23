import { afterAll } from "bun:test";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { testFolder } from "./test-folder.ts";
import { root } from "./wiki.ts";

const trees: string[] = [];
afterAll(() => {
  for (const tree of trees) rmSync(tree, { recursive: true, force: true });
});

const skippedRootEntries = new Set([
  ".DS_Store",
  ".env",
  ".fallow",
  ".git",
  ".worktrees",
  "coverage",
  "dist",
  "node_modules",
  "wiki",
]);

function walkCodePaths(folder: string, prefix: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((item) => {
    if (prefix === "" && skippedRootEntries.has(item.name)) return [];
    if (item.name === ".DS_Store") return [];
    const relative = prefix === "" ? item.name : `${prefix}/${item.name}`;
    const full = join(folder, item.name);
    if (item.isSymbolicLink()) return [relative];
    return item.isDirectory() ? walkCodePaths(full, relative) : [relative];
  });
}

function repositoryCodePaths(): string[] {
  if (!existsSync(join(root, ".git"))) return walkCodePaths(root, "");
  const listing = Bun.spawnSync(
    ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root },
  );
  if (listing.exitCode !== 0)
    throw new Error(`git ls-files failed: ${listing.stderr.toString()}`);
  return listing.stdout
    .toString()
    .split("\0")
    .filter(
      (path) =>
        path !== "" &&
        path !== "node_modules" &&
        !path.startsWith("wiki/") &&
        existsSync(join(root, path)),
    );
}

export function applicationTree(): string {
  const tree = testFolder("wiki-app-test-");
  trees.push(tree);
  for (const path of repositoryCodePaths()) {
    const from = join(root, path);
    const to = join(tree, path);
    mkdirSync(dirname(to), { recursive: true });
    if (lstatSync(from).isSymbolicLink()) symlinkSync(readlinkSync(from), to);
    else copyFileSync(from, to);
  }
  symlinkSync(join(root, "node_modules"), join(tree, "node_modules"));
  return tree;
}
