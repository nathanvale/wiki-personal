import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { root } from "./support/wiki.ts";

function filesOnDisk(folder: string): string[] {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap(
    (item) => {
      const path = `${folder}/${item.name}`;
      return item.isDirectory() ? filesOnDisk(path) : [path];
    },
  );
}

function trackedWikiPaths(): string[] {
  const listed = Bun.spawnSync(["git", "ls-files", "wiki"], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (listed.exitCode !== 0) return filesOnDisk("wiki");
  return listed.stdout.toString().split("\n").filter(Boolean);
}

const skeletonPath = /^wiki\/(README\.md|(.+\/)?\.gitkeep)$/;

test("git carries only the wiki's folder skeleton, never a note, so every clone and worktree is note-free", () => {
  const tracked = trackedWikiPaths();
  expect(tracked).toContain("wiki/README.md");
  expect(tracked.filter((path) => !skeletonPath.test(path))).toEqual([]);
});
