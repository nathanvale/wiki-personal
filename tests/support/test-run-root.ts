import { afterAll } from "bun:test";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ownedFolders } from "./owned-folders.ts";
import { testFolder } from "./test-folder.ts";

const runRoot = testFolder("wiki-test-run-");
process.env.STATE_TEST_DIR = runRoot;
process.env.TMPDIR = runRoot;

afterAll(() => {
  const strays = readdirSync(runRoot)
    .map((name) => join(runRoot, name))
    .filter((path) => !ownedFolders.has(path));
  rmSync(runRoot, { recursive: true, force: true });
  if (strays.length > 0)
    throw new Error(
      `Tests left ${strays.length} folder(s) that testFolder did not make: ${strays.join(", ")}. Repair: create test folders with testFolder from tests/support/test-folder.ts.`,
    );
});
