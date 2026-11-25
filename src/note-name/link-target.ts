import { posix } from "node:path";
import { renderedLinkInspection } from "../shared/link-targets.ts";
import type { RenderedLinkInspection } from "../shared/link-targets.ts";

const schemePattern = /^[a-z][a-z0-9+.-]*:/i;

function decodeSafe(value: string): string {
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
      segment
        .replace(/%/g, "%25")
        .replace(/ /g, "%20")
        .replace(/\(/g, "%28")
        .replace(/\)/g, "%29")
        .replace(/#/g, "%23")
        .replace(/\?/g, "%3F")
        .replace(/</g, "%3C")
        .replace(/>/g, "%3E"),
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

type ResolvedLinkIdentity = {
  readonly resolvedPath: string;
  readonly suffix: string;
};

function resolveRelativeLinkIdentity(
  rawTarget: string,
  dir: string,
): ResolvedLinkIdentity | null {
  if (!isRelativeLinkTarget(rawTarget)) return null;
  const suffixIndex = rawTarget.search(/[?#]/);
  const rawPath =
    suffixIndex === -1 ? rawTarget : rawTarget.slice(0, suffixIndex);
  const suffix = suffixIndex === -1 ? "" : rawTarget.slice(suffixIndex);
  if (rawPath === "") return null;
  const decodedPath = decodeSafe(rawPath);
  const resolvedPath = posix.normalize(posix.join(dir, decodedPath));
  return { resolvedPath, suffix: decodeSafe(suffix) };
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
  const unchangedResolved = posix.normalize(posix.join(toDir, decodedPath));
  if (unchangedResolved === nextTarget) return null;
  const newRel = posix.relative(toDir, nextTarget);
  const encodedRel = encodePathSegments(newRel);
  const keepDotSlash = rawPath.startsWith("./") && !encodedRel.startsWith("..");
  const formatted = keepDotSlash ? `./${encodedRel}` : encodedRel;
  const nextDestination = `${formatted}${suffix}`;
  return nextDestination === rawDestination ? null : nextDestination;
}

export type CandidateLinkEdit = {
  readonly start: number;
  readonly end: number;
  readonly from: string;
  readonly to: string;
};

export function isVerifiedLinkEdit(
  body: string,
  before: RenderedLinkInspection,
  candidate: CandidateLinkEdit,
  fromDir: string,
  toDir: string,
  movedMap: ReadonlyMap<string, string>,
): boolean {
  const trial = `${body.slice(0, candidate.start)}${candidate.to}${body.slice(candidate.end)}`;
  const after = renderedLinkInspection(trial);
  if (after.skeleton !== before.skeleton) return false;
  if (after.targets.length !== before.targets.length) return false;
  for (let index = 0; index < before.targets.length; index += 1) {
    const prev = before.targets[index];
    const next = after.targets[index];
    if (prev === undefined || next === undefined || prev === next) continue;
    const beforeId = resolveRelativeLinkIdentity(prev, fromDir);
    const afterId = resolveRelativeLinkIdentity(next, toDir);
    if (beforeId === null || afterId === null) return false;
    const expectedPath =
      movedMap.get(beforeId.resolvedPath) ?? beforeId.resolvedPath;
    if (
      afterId.resolvedPath !== expectedPath ||
      afterId.suffix !== beforeId.suffix
    ) {
      return false;
    }
  }
  return true;
}

function isTargetUnrewritable(
  beforeTarget: string,
  afterTarget: string,
  fromDir: string,
  toDir: string,
  movedMap: ReadonlyMap<string, string>,
): boolean {
  const beforeId = resolveRelativeLinkIdentity(beforeTarget, fromDir);
  if (beforeId === null) return afterTarget !== beforeTarget;
  const expectedPath =
    movedMap.get(beforeId.resolvedPath) ?? beforeId.resolvedPath;
  const unchangedAtToDir = resolveRelativeLinkIdentity(beforeTarget, toDir);
  if (unchangedAtToDir?.resolvedPath === expectedPath) {
    return afterTarget !== beforeTarget;
  }
  const afterId = resolveRelativeLinkIdentity(afterTarget, toDir);
  return (
    afterId === null ||
    afterId.resolvedPath !== expectedPath ||
    afterId.suffix !== beforeId.suffix
  );
}

export function unrewritableInBody(
  originalBody: string,
  rewrittenBody: string,
  fromDir: string,
  toDir: string,
  movedMap: ReadonlyMap<string, string>,
): string[] {
  const before = renderedLinkInspection(originalBody);
  const after = renderedLinkInspection(rewrittenBody);
  if (
    before.skeleton !== after.skeleton ||
    before.targets.length !== after.targets.length
  ) {
    return ["rendered Markdown changed outside link targets"];
  }
  const missing = new Set<string>();
  for (let index = 0; index < before.targets.length; index += 1) {
    const beforeTarget = before.targets[index];
    const afterTarget = after.targets[index];
    if (beforeTarget === undefined || afterTarget === undefined) continue;
    if (
      isTargetUnrewritable(beforeTarget, afterTarget, fromDir, toDir, movedMap)
    ) {
      missing.add(beforeTarget);
    }
  }
  return [...missing];
}
