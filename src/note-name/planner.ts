import { posix } from "node:path";
import { familyTable } from "../families/rules.ts";
import { linkTargets } from "../shared/link-targets.ts";
import {
  bodyOf,
  folderOf,
  parseNote,
  pathExistsInWiki,
  readRecords,
  readTextIfExists,
  readWikiMarkdownTexts,
} from "../shared/markdown-files.ts";
import type { Note } from "../shared/markdown-files.ts";
import { expectedNotePath, noteTitle } from "../shared/note-name.ts";
import {
  findStartupRoutes,
  startupRoutePrefix,
} from "../shared/startup-routes.ts";
import {
  computeRewrittenTarget,
  rewriteMarkdownBodyLinks,
} from "./markdown-links.ts";

export type NoteMove = {
  readonly from: string;
  readonly to: string;
};

export type NoteRewrite = {
  readonly path: string;
  readonly kind: "link" | "startup-route" | "replaced-by";
  readonly from: string;
  readonly to: string;
};

export type UnrewritableLink = {
  readonly path: string;
  readonly target: string;
};

export type NoteNamePlanResult =
  | {
      readonly kind: "ok";
      readonly moves: readonly NoteMove[];
      readonly rewrites: readonly NoteRewrite[];
      readonly unrewritable: readonly UnrewritableLink[];
      readonly fileUpdates: ReadonlyMap<string, string>;
    }
  | {
      readonly kind: "refused";
      readonly causeCode:
        | "DOMAIN_NOTE_NAME_TITLE_EMPTY"
        | "DOMAIN_NOTE_NAME_COLLISION"
        | "DOMAIN_NOTE_NAME_LINK_UNREWRITABLE";
      readonly message: string;
    };

function splitHeaderAndBody(text: string): {
  readonly header: string;
  readonly body: string;
} {
  const match = /^---\n[\s\S]*?\n---(?:\n|$)/.exec(text);
  if (match === null) return { header: "", body: text };
  return { header: match[0], body: text.slice(match[0].length) };
}

function rewriteReplacedByHeader(
  header: string,
  oldBase: string,
  newBase: string,
): string {
  return header.replace(
    /^(replaced_by:[ \t]*)(["']?)([^"'\n]+?)\2([ \t]*)$/m,
    (full, prefix: string, quote: string, value: string, trailing: string) =>
      value.trim() === oldBase
        ? `${prefix}${quote}${newBase}${quote}${trailing}`
        : full,
  );
}

type CollectedTargets = {
  readonly emptyTitlePaths: readonly string[];
  readonly plannedPaths: ReadonlyMap<string, readonly string[]>;
  readonly plannedBaseNames: ReadonlyMap<string, readonly string[]>;
  readonly moves: NoteMove[];
  readonly movedMap: ReadonlyMap<string, string>;
  readonly movedResearchBases: ReadonlyMap<string, string>;
};

function pushGrouped(
  map: Map<string, string[]>,
  key: string,
  value: string,
): void {
  const list = map.get(key) ?? [];
  list.push(value);
  map.set(key, list);
}

function collectExpectedTargets(filedNotes: readonly Note[]): CollectedTargets {
  const emptyTitlePaths: string[] = [];
  const plannedPaths = new Map<string, string[]>();
  const plannedBaseNames = new Map<string, string[]>();
  const moves: NoteMove[] = [];
  const movedMap = new Map<string, string>();
  const movedResearchBases = new Map<string, string>();

  for (const note of filedNotes) {
    const expected = expectedNotePath(
      note.family,
      noteTitle(note),
      note.path,
      familyTable,
    );
    if (expected.kind === "empty-title") {
      emptyTitlePaths.push(note.path);
      continue;
    }
    pushGrouped(plannedPaths, expected.path, note.path);
    pushGrouped(plannedBaseNames, expected.baseName, note.path);
    if (note.path === expected.path) continue;
    moves.push({ from: note.path, to: expected.path });
    movedMap.set(note.path, expected.path);
    const oldBase = posix.basename(note.path);
    const isResearch =
      note.family === "research" || expected.folder === "wiki/research/";
    if (isResearch && oldBase !== expected.baseName) {
      movedResearchBases.set(oldBase, expected.baseName);
    }
  }
  moves.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return {
    emptyTitlePaths,
    plannedPaths,
    plannedBaseNames,
    moves,
    movedMap,
    movedResearchBases,
  };
}

function findCollisions(
  wikiRoot: string,
  collected: CollectedTargets,
): string[] {
  const collisions: string[] = [];
  const seenGroups = new Set<string>();
  for (const [targetPath, sources] of collected.plannedPaths) {
    if (sources.length <= 1) continue;
    const key = [...sources].sort().join("\0");
    seenGroups.add(key);
    collisions.push(`${targetPath} (${sources.join(", ")})`);
  }
  for (const [baseName, sources] of collected.plannedBaseNames) {
    if (sources.length <= 1) continue;
    const key = [...sources].sort().join("\0");
    if (!seenGroups.has(key)) {
      collisions.push(`shared note name ${baseName} (${sources.join(", ")})`);
    }
  }
  for (const move of collected.moves) {
    if (
      !collected.movedMap.has(move.to) &&
      pathExistsInWiki(wikiRoot, move.to)
    ) {
      collisions.push(`${move.to} already exists`);
    }
  }
  return collisions;
}

function unrewritableInBody(
  originalBody: string,
  rewrittenBody: string,
  fromDir: string,
  toDir: string,
  movedMap: ReadonlyMap<string, string>,
  producedTargets: ReadonlySet<string>,
): string[] {
  const afterTargets = new Set(
    linkTargets(rewrittenBody).map((item) => item.target),
  );
  const missing = new Set<string>();
  for (const item of linkTargets(originalBody)) {
    const rewritten = computeRewrittenTarget(
      item.target,
      fromDir,
      toDir,
      movedMap,
    );
    if (rewritten === null) continue;
    if (afterTargets.has(item.target) && !producedTargets.has(item.target)) {
      missing.add(item.target);
    }
  }
  return [...missing];
}

function rewriteStartupFile(
  wikiRoot: string,
  movedMap: ReadonlyMap<string, string>,
  rewrites: NoteRewrite[],
  fileUpdates: Map<string, string>,
): void {
  const original = readTextIfExists(wikiRoot, "startup.md");
  if (original === null) return;
  const matches = findStartupRoutes(original);
  let updated = "";
  let cursor = 0;
  let changed = false;
  for (const match of matches) {
    const nextPath = movedMap.get(match.relativePath);
    if (nextPath === undefined) continue;
    const anchor = match.anchor === null ? "" : `#${match.anchor}`;
    const replacement = `${startupRoutePrefix}${nextPath}${anchor}`;
    updated += original.slice(cursor, match.start) + replacement;
    cursor = match.end;
    changed = true;
    rewrites.push({
      path: "startup.md",
      kind: "startup-route",
      from: match.fullMatch,
      to: replacement,
    });
  }
  if (changed) {
    fileUpdates.set("startup.md", `${updated}${original.slice(cursor)}`);
  }
}

function planSingleFile(
  path: string,
  rawText: string,
  collected: CollectedTargets,
  rewrites: NoteRewrite[],
  unrewritable: UnrewritableLink[],
  fileUpdates: Map<string, string>,
): void {
  const note = parseNote(path, rawText);
  const { header, body } = splitHeaderAndBody(note.text);
  const fromDir = posix.dirname(path);
  const nextPath = collected.movedMap.get(path) ?? path;
  const toDir = posix.dirname(nextPath);

  let nextHeader = header;
  if (note.replacedBy !== null) {
    const nextBase = collected.movedResearchBases.get(note.replacedBy);
    if (nextBase !== undefined) {
      nextHeader = rewriteReplacedByHeader(
        nextHeader,
        note.replacedBy,
        nextBase,
      );
      rewrites.push({
        path,
        kind: "replaced-by",
        from: note.replacedBy,
        to: nextBase,
      });
    }
  }

  const bodyResult = rewriteMarkdownBodyLinks(
    body,
    fromDir,
    toDir,
    collected.movedMap,
  );
  const producedTargets = new Set<string>();
  for (const item of bodyResult.rewrites) {
    rewrites.push({ path, kind: "link", from: item.from, to: item.to });
    producedTargets.add(item.to);
  }
  for (const target of unrewritableInBody(
    bodyOf(note),
    bodyResult.text,
    fromDir,
    toDir,
    collected.movedMap,
    producedTargets,
  )) {
    unrewritable.push({ path, target });
  }

  const nextText = `${nextHeader}${bodyResult.text}`;
  if (nextText !== note.text) fileUpdates.set(nextPath, nextText);
}

export function planNoteNames(wikiRoot: string): NoteNamePlanResult {
  const filedNotes = readRecords(wikiRoot).filter(
    (note) => folderOf(note.path) !== familyTable.unfiledFolder,
  );
  const collected = collectExpectedTargets(filedNotes);
  if (collected.emptyTitlePaths.length > 0) {
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTE_NAME_TITLE_EMPTY",
      message: `Title gives an empty slug for: ${collected.emptyTitlePaths.join(", ")}.`,
    };
  }
  const collisions = findCollisions(wikiRoot, collected);
  if (collisions.length > 0) {
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTE_NAME_COLLISION",
      message: `Note name collision: ${collisions.join("; ")}.`,
    };
  }
  const rewrites: NoteRewrite[] = [];
  const unrewritable: UnrewritableLink[] = [];
  const fileUpdates = new Map<string, string>();
  if (collected.moves.length === 0) {
    return {
      kind: "ok",
      moves: collected.moves,
      rewrites,
      unrewritable,
      fileUpdates,
    };
  }
  for (const [path, rawText] of readWikiMarkdownTexts(
    wikiRoot,
    familyTable.unfiledFolder,
  )) {
    planSingleFile(
      path,
      rawText,
      collected,
      rewrites,
      unrewritable,
      fileUpdates,
    );
  }
  rewriteStartupFile(wikiRoot, collected.movedMap, rewrites, fileUpdates);
  if (unrewritable.length > 0) {
    const detail = unrewritable
      .map((item) => `${item.path}: ${item.target}`)
      .join("; ");
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTE_NAME_LINK_UNREWRITABLE",
      message: `Unrewritable links must be written as inline Markdown links before renaming: ${detail}.`,
    };
  }
  return {
    kind: "ok",
    moves: collected.moves,
    rewrites,
    unrewritable,
    fileUpdates,
  };
}
