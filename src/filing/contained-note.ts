import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { isFile } from "../shared/markdown-files.ts";

export type ContainedNote =
  | { readonly kind: "read"; readonly text: string }
  | { readonly kind: "missing" }
  | { readonly kind: "linked"; readonly linkedPath: string };

function firstLinkedPart(wikiRoot: string, path: string): string | null {
  const parts = path.split("/");
  for (let index = 1; index <= parts.length; index += 1) {
    const partial = parts.slice(0, index).join("/");
    const info = lstatSync(join(wikiRoot, partial), { throwIfNoEntry: false });
    if (info === undefined) return null;
    if (info.isSymbolicLink()) return partial;
  }
  return null;
}

export function readContainedNote(
  wikiRoot: string,
  path: string,
  folder: string,
): ContainedNote {
  const linkedPath = firstLinkedPart(wikiRoot, path);
  if (linkedPath !== null) return { kind: "linked", linkedPath };
  const full = join(wikiRoot, path);
  if (!isFile(full)) return { kind: "missing" };
  const realFolder = realpathSync.native(join(wikiRoot, folder));
  const relativeToFolder = relative(realFolder, realpathSync.native(full));
  const leavesFolder =
    relativeToFolder === ".." ||
    relativeToFolder.startsWith(`..${sep}`) ||
    isAbsolute(relativeToFolder);
  if (leavesFolder) return { kind: "linked", linkedPath: path };
  return { kind: "read", text: readFileSync(full, "utf8") };
}
