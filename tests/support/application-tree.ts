import { afterAll } from "bun:test";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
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

function repositoryCodePaths(): string[] {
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
