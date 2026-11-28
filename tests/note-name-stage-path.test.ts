import { expect, test } from "bun:test";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { applyMovesOnDisk } from "agent-wiki-core/notes";
import {
  compareWithRecord,
  coreApplyMovesStagePath,
  keepOriginals,
} from "../src/note-name/kept-originals.ts";
import { wikiFixture } from "./support/wiki.ts";

test("coreApplyMovesStagePath matches the real stage file created on disk by core applyMovesOnDisk", () => {
  const from = "wiki/people/old-name.md";
  const to = "wiki/people/new-name.md";
  const wikiRoot = wikiFixture({
    [from]: "# Ada Lovelace\n",
  });
  const kept = keepOriginals(wikiRoot, [{ from, to }], new Map());
  expect(kept.kind).toBe("kept");
  if (kept.kind !== "kept") return;

  const blockerDir = join(wikiRoot, to);
  mkdirSync(blockerDir, { recursive: true });
  writeFileSync(join(blockerDir, "blocker.txt"), "blocks rename\n");

  expect(() => applyMovesOnDisk(wikiRoot, [{ from, to }])).toThrow(
    /EISDIR|ENOTEMPTY|EEXIST/,
  );

  const remaining = readdirSync(join(wikiRoot, "wiki/people"))
    .filter((entry) => entry !== "new-name.md")
    .map((entry) => `wiki/people/${entry}`);
  const expectedStagePath = coreApplyMovesStagePath(from, to);
  expect(remaining).toEqual([expectedStagePath]);

  const differences = compareWithRecord(wikiRoot, kept.record);
  expect(differences).toContainEqual({
    path: expectedStagePath,
    reason: "leftover",
  });
});
