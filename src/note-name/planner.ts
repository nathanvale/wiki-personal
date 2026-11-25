import { posix } from "node:path";
import { familyTable } from "../families/rules.ts";
import { linkTargets } from "../shared/link-targets.ts";
import {
  blockingParentPath,
  filesHaveEqualBytes,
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
import { computeRewrittenTarget, decodeSafe } from "./link-target.ts";
import { rewriteMarkdownBodyLinks } from "./markdown-links.ts";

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

export type NoteNamePlanOk = {
  readonly kind: "ok";
  readonly moves: readonly NoteMove[];
  readonly rewrites: readonly NoteRewrite[];
  readonly unrewritable: readonly UnrewritableLink[];
  readonly fileUpdates: ReadonlyMap<string, string>;
  readonly movedResearchBases: ReadonlyMap<string, string>;
  readonly alreadyRewrittenPaths: readonly string[];
};

export type NoteNamePlanResult =
  | NoteNamePlanOk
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
  const match = /^(?:\uFEFF)?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text);
  if (match === null) return { header: "", body: text };
  return { header: match[0], body: text.slice(match[0].length) };
}

function parseYamlString(snippet: string): string | null {
  try {
    const parsed: unknown = Bun.YAML.parse(snippet);
    return typeof parsed === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function scanDoubleQuotedYaml(rest: string): number | null {
  for (let cursor = 1; cursor < rest.length; cursor += 1) {
    if (rest[cursor] === "\\") {
      cursor += 1;
      continue;
    }
    if (rest[cursor] === '"') return cursor + 1;
  }
  return null;
}

function scanSingleQuotedYaml(rest: string): number | null {
  for (let cursor = 1; cursor < rest.length; cursor += 1) {
    if (rest[cursor] === "'" && rest[cursor + 1] === "'") {
      cursor += 1;
      continue;
    }
    if (rest[cursor] === "'") return cursor + 1;
  }
  return null;
}

function splitYamlScalarAndTrailing(rest: string): {
  readonly rawScalar: string;
  readonly quote: '"' | "'" | "";
  readonly trailing: string;
} | null {
  if (rest.startsWith('"')) {
    const end = scanDoubleQuotedYaml(rest);
    if (end === null) return null;
    return {
      rawScalar: rest.slice(0, end),
      quote: '"',
      trailing: rest.slice(end),
    };
  }
  if (rest.startsWith("'")) {
    const end = scanSingleQuotedYaml(rest);
    if (end === null) return null;
    return {
      rawScalar: rest.slice(0, end),
      quote: "'",
      trailing: rest.slice(end),
    };
  }
  const commentIndex = rest.search(/[ \t]+#/);
  const scalarPart =
    commentIndex === -1
      ? rest.trimEnd()
      : rest.slice(0, commentIndex).trimEnd();
  return {
    rawScalar: scalarPart,
    quote: "",
    trailing: rest.slice(scalarPart.length),
  };
}

function rewriteReplacedByHeader(
  header: string,
  oldBase: string,
  newBase: string,
): string {
  return header.replace(
    /^(replaced_by:[ \t]*)([^\r\n]*)(\r?)$/m,
    (full, prefix: string, rest: string, lineEnding: string) => {
      if (parseYamlString(rest) !== oldBase) return full;
      const parts = splitYamlScalarAndTrailing(rest);
      if (parts === null) return full;
      if (parseYamlString(parts.rawScalar) !== oldBase) return full;
      return `${prefix}${parts.quote}${newBase}${parts.quote}${parts.trailing}${lineEnding}`;
    },
  );
}

export type CollectedTargets = {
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

function findWrittenMoveTargets(
  wikiRoot: string,
  filedNotes: readonly Note[],
): ReadonlySet<string> {
  const moversByTarget = new Map<string, string[]>();
  const atTarget = new Set<string>();
  for (const note of filedNotes) {
    const expected = expectedNotePath(
      note.family,
      noteTitle(note),
      note.path,
      familyTable,
    );
    if (expected.kind === "empty-title") continue;
    if (note.path === expected.path) {
      atTarget.add(note.path);
    } else {
      pushGrouped(moversByTarget, expected.path, note.path);
    }
  }
  const written = new Set<string>();
  for (const [targetPath, sources] of moversByTarget) {
    if (sources.length !== 1) continue;
    const sourcePath = sources[0];
    if (sourcePath === undefined || !atTarget.has(targetPath)) continue;
    if (filesHaveEqualBytes(wikiRoot, sourcePath, targetPath)) {
      written.add(targetPath);
    }
  }
  return written;
}

function findCollisions(
  wikiRoot: string,
  collected: CollectedTargets,
  writtenMoveTargets: ReadonlySet<string>,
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
    const blocker = blockingParentPath(wikiRoot, move.to);
    if (blocker !== null) {
      collisions.push(`${blocker} is not a folder (blocks ${move.to})`);
      continue;
    }
    if (
      !collected.movedMap.has(move.to) &&
      !writtenMoveTargets.has(move.to) &&
      pathExistsInWiki(wikiRoot, move.to) &&
      !filesHaveEqualBytes(wikiRoot, move.from, move.to)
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
): string[] {
  const beforeTargets = linkTargets(originalBody);
  const afterTargets = linkTargets(rewrittenBody);
  const missing = new Set<string>();
  for (let index = 0; index < beforeTargets.length; index += 1) {
    const item = beforeTargets[index];
    if (item === undefined) continue;
    const rewritten = computeRewrittenTarget(
      item.target,
      fromDir,
      toDir,
      movedMap,
    );
    if (rewritten === null) continue;
    const expected = decodeSafe(rewritten);
    if (afterTargets[index]?.target !== expected) {
      missing.add(item.target);
    }
  }
  return [...missing];
}

export function rewriteStartupFile(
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

export function planSingleFile(
  path: string,
  rawText: string,
  collected: CollectedTargets,
  rewrites: NoteRewrite[],
  unrewritable: UnrewritableLink[],
  fileUpdates: Map<string, string>,
): void {
  const note = parseNote(path, rawText);
  const { header, body } = splitHeaderAndBody(rawText);
  const fromDir = posix.dirname(path);
  const nextPath = collected.movedMap.get(path) ?? path;
  const toDir = posix.dirname(nextPath);

  let nextHeader = header;
  if (note.replacedBy !== null) {
    const nextBase = collected.movedResearchBases.get(note.replacedBy);
    if (nextBase !== undefined) {
      const updatedHeader = rewriteReplacedByHeader(
        nextHeader,
        note.replacedBy,
        nextBase,
      );
      if (updatedHeader !== nextHeader) {
        nextHeader = updatedHeader;
        rewrites.push({
          path,
          kind: "replaced-by",
          from: note.replacedBy,
          to: nextBase,
        });
      }
    }
  }

  const bodyResult = rewriteMarkdownBodyLinks(
    body,
    fromDir,
    toDir,
    collected.movedMap,
  );
  for (const item of bodyResult.rewrites) {
    rewrites.push({ path, kind: "link", from: item.from, to: item.to });
  }
  for (const target of unrewritableInBody(
    body,
    bodyResult.text,
    fromDir,
    toDir,
    collected.movedMap,
  )) {
    unrewritable.push({ path, target });
  }

  const nextText = `${nextHeader}${bodyResult.text}`;
  if (nextText !== rawText) fileUpdates.set(nextPath, nextText);
}

export function finishNoteNamePlan(
  moves: readonly NoteMove[],
  rewrites: readonly NoteRewrite[],
  unrewritable: readonly UnrewritableLink[],
  fileUpdates: ReadonlyMap<string, string>,
  movedResearchBases: ReadonlyMap<string, string>,
  alreadyRewrittenPaths: readonly string[],
): NoteNamePlanResult {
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
    moves,
    rewrites,
    unrewritable,
    fileUpdates,
    movedResearchBases,
    alreadyRewrittenPaths,
  };
}

export function planNoteNames(wikiRoot: string): NoteNamePlanResult {
  const filedNotes = readRecords(wikiRoot).filter(
    (note) => folderOf(note.path) !== familyTable.unfiledFolder,
  );
  const writtenMoveTargets = findWrittenMoveTargets(wikiRoot, filedNotes);
  const effectiveNotes =
    writtenMoveTargets.size === 0
      ? filedNotes
      : filedNotes.filter((note) => !writtenMoveTargets.has(note.path));
  const collected = collectExpectedTargets(effectiveNotes);
  if (collected.emptyTitlePaths.length > 0) {
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTE_NAME_TITLE_EMPTY",
      message: `Title gives an empty slug for: ${collected.emptyTitlePaths.join(", ")}.`,
    };
  }
  const collisions = findCollisions(wikiRoot, collected, writtenMoveTargets);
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
    return finishNoteNamePlan(
      collected.moves,
      rewrites,
      unrewritable,
      fileUpdates,
      collected.movedResearchBases,
      [],
    );
  }
  for (const [path, rawText] of readWikiMarkdownTexts(
    wikiRoot,
    familyTable.unfiledFolder,
  )) {
    if (writtenMoveTargets.has(path)) continue;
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
  return finishNoteNamePlan(
    collected.moves,
    rewrites,
    unrewritable,
    fileUpdates,
    collected.movedResearchBases,
    [],
  );
}
