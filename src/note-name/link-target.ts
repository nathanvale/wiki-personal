import { posix } from "node:path";

const schemePattern = /^[a-z][a-z0-9+.-]*:/i;

export function decodeSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function encodePathSegments(path: string): string {
  return path
    .split("/")
    .map((segment) =>
      segment.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29"),
    )
    .join("/");
}

function isRelativeLinkTarget(target: string): boolean {
  if (target === "" || target.startsWith("#") || target.startsWith("/"))
    return false;
  if (target.startsWith("\\") || target.startsWith("~")) return false;
  if (/^[A-Za-z]:[\\/]/.test(target)) return false;
  return !schemePattern.test(target);
}

export function computeRewrittenTarget(
  rawDestination: string,
  fromDir: string,
  toDir: string,
  movedMap: ReadonlyMap<string, string>,
): string | null {
  if (!isRelativeLinkTarget(rawDestination)) return null;
  const suffixIndex = rawDestination.search(/[?#]/);
  const rawPath =
    suffixIndex === -1 ? rawDestination : rawDestination.slice(0, suffixIndex);
  const suffix = suffixIndex === -1 ? "" : rawDestination.slice(suffixIndex);
  if (rawPath === "") return null;
  const decodedPath = decodeSafe(rawPath);
  const resolved = posix.normalize(posix.join(fromDir, decodedPath));
  const movedTarget = movedMap.get(resolved);
  const nextTarget = movedTarget ?? resolved;
  const oldRel = posix.relative(fromDir, resolved);
  const newRel = posix.relative(toDir, nextTarget);
  if (movedTarget === undefined && oldRel === newRel) return null;
  const encodedRel =
    movedTarget === undefined
      ? posix.relative(
          encodePathSegments(toDir),
          posix.normalize(posix.join(encodePathSegments(fromDir), rawPath)),
        )
      : encodePathSegments(newRel);
  const keepDotSlash = rawPath.startsWith("./") && !encodedRel.startsWith("..");
  const formatted = keepDotSlash ? `./${encodedRel}` : encodedRel;
  const nextDestination = `${formatted}${suffix}`;
  return nextDestination === rawDestination ? null : nextDestination;
}
