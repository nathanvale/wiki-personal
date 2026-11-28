import { parseHeader, readTextIfExists } from "agent-wiki-core/notes";
import { decodeEntities, inertMarkup } from "./html-markup.ts";

const inertPattern = new RegExp(inertMarkup.join("|"), "g");

function headingAnchorsOf(markdown: string): ReadonlySet<string> {
  const { body } = parseHeader(markdown);
  const html = Bun.markdown
    .html(body, { headings: { ids: true } })
    .replace(inertPattern, "");
  const anchors = new Set<string>();
  for (const match of html.matchAll(/<h[1-6]\b([^>]*)>/gi)) {
    const idMatch = /\bid="([^"]+)"/i.exec(match[1] ?? "");
    if (idMatch?.[1]) {
      anchors.add(decodeEntities(idMatch[1]));
    }
  }
  return anchors;
}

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
