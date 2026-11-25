import { readTextIfExists } from "./markdown-files.ts";
import { nonFencedLines } from "./markdown-sections.ts";

export const startupRoutePrefix = "$HOME/code/wiki-personal/";

const routePattern =
  /\$HOME\/code\/wiki-personal\/([A-Za-z0-9._/-]+)(?:#([A-Za-z0-9._-]+))?/g;

export type StartupRouteMatch = {
  readonly fullMatch: string;
  readonly start: number;
  readonly end: number;
  readonly relativePath: string;
  readonly anchor: string | null;
};

export type BrokenStartupRoute = {
  readonly route: string;
  readonly reason: string;
};

export function findStartupRoutes(text: string): StartupRouteMatch[] {
  return [...text.matchAll(routePattern)].map((match) => ({
    fullMatch: match[0],
    start: match.index,
    end: match.index + match[0].length,
    relativePath: match[1] ?? "",
    anchor: match[2] ?? null,
  }));
}

function headingSlug(headingText: string): string {
  return headingText
    .trim()
    .toLowerCase()
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

function headingAnchorsOf(markdown: string): ReadonlySet<string> {
  const counts = new Map<string, number>();
  const anchors = new Set<string>();
  for (const line of nonFencedLines(markdown)) {
    const headingMatch = /^#{1,6}[ \t]+(.+?)[ \t]*$/.exec(line);
    if (headingMatch === null) continue;
    const raw = (headingMatch[1] ?? "").replace(/[ \t]+#+[ \t]*$/, "");
    const base = headingSlug(raw);
    if (base === "") continue;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    anchors.add(seen === 0 ? base : `${base}-${seen}`);
  }
  return anchors;
}

export function checkStartupRoutes(
  wikiRoot: string,
): readonly BrokenStartupRoute[] {
  const text = readTextIfExists(wikiRoot, "startup.md");
  if (text === null) return [];
  const broken: BrokenStartupRoute[] = [];
  for (const route of findStartupRoutes(text)) {
    const targetText = readTextIfExists(wikiRoot, route.relativePath);
    if (targetText === null) {
      broken.push({
        route: route.fullMatch,
        reason: `file ${route.relativePath} does not exist`,
      });
      continue;
    }
    if (
      route.anchor !== null &&
      !headingAnchorsOf(targetText).has(route.anchor)
    ) {
      broken.push({
        route: route.fullMatch,
        reason: `anchor #${route.anchor} does not exist in ${route.relativePath}`,
      });
    }
  }
  return broken;
}
