import { expect, test } from "bun:test";
import { readdirSync, renameSync } from "node:fs";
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

  let renameCalls = 0;
  expect(() =>
    applyMovesOnDisk(wikiRoot, [{ from, to }], {
      rename(oldPath, newPath) {
        renameCalls += 1;
        if (renameCalls === 1) {
          renameSync(oldPath, newPath);
          return;
        }
        throw new Error("Simulated destination rename failure.");
      },
    }),
  ).toThrow("Simulated destination rename failure.");

  const remaining = readdirSync(join(wikiRoot, "wiki/people")).map(
    (entry) => `wiki/people/${entry}`,
  );
  const expectedStagePath = coreApplyMovesStagePath(from, to);
  expect(remaining).toEqual([expectedStagePath]);

  const differences = compareWithRecord(wikiRoot, kept.record);
  expect(differences).toContainEqual({
    path: expectedStagePath,
    reason: "leftover",
  });
});
