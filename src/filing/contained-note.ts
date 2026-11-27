import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { isFile } from "agent-wiki-core/shared/markdown-files";

export type ContainedNote =
  | {
      readonly kind: "read";
      readonly text: string;
      readonly bytes: Uint8Array;
    }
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
  const bytes = readFileSync(full);
  return { kind: "read", text: bytes.toString("utf8"), bytes };
}

export function sha256Of(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function fingerprintAt(path: string, byteLength: number): string | null {
  try {
    const info = statSync(path, { throwIfNoEntry: false });
    return info?.isFile() === true && info.size === byteLength
      ? sha256Of(readFileSync(path))
      : null;
  } catch {
    return null;
  }
}

function realPathOf(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
}

export function outsideUnfiledFolder(
  wikiRoot: string,
  folder: string,
  notePath: string,
): (path: string) => boolean {
  const realFolder = realPathOf(join(wikiRoot, folder));
  const realNote = realPathOf(join(wikiRoot, notePath));
  return (path) => {
    const real = realPathOf(path);
    const fromFolder = relative(realFolder, real);
    const insideFolder =
      fromFolder === "" ||
      (fromFolder !== ".." &&
        !fromFolder.startsWith(`..${sep}`) &&
        !isAbsolute(fromFolder));
    return real !== realNote && !insideFolder;
  };
}
