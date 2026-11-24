import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ownedFolders } from "./owned-folders.ts";

export function testFolder(prefix: string): string {
  const folder = realpathSync.native(
    mkdtempSync(join(process.env.STATE_TEST_DIR || tmpdir(), prefix)),
  );
  ownedFolders.add(folder);
  return folder;
}
