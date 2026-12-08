import { posix } from "node:path";
import type { commonCauses } from "agent-cli-kernel";
import { readFamilyTable } from "agent-wiki-core/family";
import type { FamilyTable } from "agent-wiki-core/family";
import { requireUnfiledFolder } from "../shared/unfiled-folder.ts";
import {
  blockingParentPath,
  folderOf,
  parseHeader,
  parseNote,
  pathExistsInWiki,
  readRecords,
  readTextIfExists,
  readWikiMarkdownTexts,
} from "agent-wiki-core/notes";
import type { Note } from "agent-wiki-core/notes";
import {
  checkNoteNameBytes,
  expectedNotePath,
  noteTitle,
} from "agent-wiki-core/note-name";
import {
  findStartupRoutes,
  startupRoutePrefix,
} from "../shared/startup-routes.ts";
import { nonBlank } from "../shared/values.ts";
import { unrewritableInBody } from "./link-target.ts";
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
};

export type NoteNamePlanResult =
  | NoteNamePlanOk
  | {
      readonly kind: "refused";
      readonly causeCode:
        | "DOMAIN_PRECONDITION_UNMET"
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
): string | null {
  let replaced = false;
  const candidate = header.replace(
    /^(replaced_by[ \t]*:[ \t]*)([^\r\n]*)(\r?)$/m,
    (full, prefix: string, rest: string, lineEnding: string) => {
      if (parseYamlString(rest) !== oldBase) return full;
      const parts = splitYamlScalarAndTrailing(rest);
      if (parts === null) return full;
      if (parseYamlString(parts.rawScalar) !== oldBase) return full;
      replaced = true;
      return `${prefix}${parts.quote}${newBase}${parts.quote}${parts.trailing}${lineEnding}`;
    },
  );
  if (!replaced || candidate === header) return null;
  const parsed = parseHeader(candidate);
  return nonBlank(parsed.properties["replaced_by"]) === newBase
    ? candidate
    : null;
}

type CollectedTargets = {
  readonly emptyTitlePaths: readonly string[];
  readonly oversizedDetails: readonly string[];
  readonly plannedPaths: ReadonlyMap<string, readonly string[]>;
  readonly plannedBaseNames: ReadonlyMap<string, readonly string[]>;
  readonly moves: NoteMove[];
  readonly movedMap: ReadonlyMap<string, string>;
  readonly movedBaseNames: ReadonlyMap<string, string>;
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

function collectExpectedTargets(
  filedNotes: readonly Note[],
  table: FamilyTable,
): CollectedTargets {
  const emptyTitlePaths: string[] = [];
  const oversizedDetails: string[] = [];
  const plannedPaths = new Map<string, string[]>();
  const plannedBaseNames = new Map<string, string[]>();
  const moves: NoteMove[] = [];
  const movedMap = new Map<string, string>();
  const movedBaseNames = new Map<string, string>();

  for (const note of filedNotes) {
    const expectedPath = expectedNotePath(
      {
        family: note.family,
        title: noteTitle(note) ?? "",
        currentPath: note.path,
        created: note.created,
      },
      table,
    );
    if (expectedPath === null) {
      emptyTitlePaths.push(note.path);
      continue;
    }
    const sizeCheck = checkNoteNameBytes(expectedPath);
    if (!sizeCheck.ok) {
      oversizedDetails.push(`${note.path}: ${sizeCheck.repair}`);
      continue;
    }
    const expectedBase = posix.basename(expectedPath);
    pushGrouped(plannedPaths, expectedPath, note.path);
    pushGrouped(plannedBaseNames, expectedBase, note.path);
    if (note.path === expectedPath) continue;
    moves.push({ from: note.path, to: expectedPath });
    movedMap.set(note.path, expectedPath);
    const oldBase = posix.basename(note.path);
    if (oldBase !== expectedBase) {
      movedBaseNames.set(oldBase, expectedBase);
    }
  }
  moves.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return {
    emptyTitlePaths,
    oversizedDetails,
    plannedPaths,
    plannedBaseNames,
    moves,
    movedMap,
    movedBaseNames,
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
    const blocker = blockingParentPath(wikiRoot, move.to);
    if (blocker !== null) {
      collisions.push(`${blocker} is not a folder (blocks ${move.to})`);
      continue;
    }
    if (
      !collected.movedMap.has(move.to) &&
      pathExistsInWiki(wikiRoot, move.to)
    ) {
      collisions.push(`${move.to} already exists`);
    }
  }
  return collisions;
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
  const { header, body } = splitHeaderAndBody(rawText);
  const fromDir = posix.dirname(path);
  const nextPath = collected.movedMap.get(path) ?? path;
  const toDir = posix.dirname(nextPath);

  let nextHeader = header;
  if (note.replacedBy !== null) {
    const nextBase = collected.movedBaseNames.get(note.replacedBy);
    if (nextBase !== undefined) {
      const updatedHeader = rewriteReplacedByHeader(
        nextHeader,
        note.replacedBy,
        nextBase,
      );
      if (updatedHeader !== null) {
        nextHeader = updatedHeader;
        rewrites.push({
          path,
          kind: "replaced-by",
          from: note.replacedBy,
          to: nextBase,
        });
      } else {
        unrewritable.push({ path, target: `replaced_by: "${nextBase}"` });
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

function finishNoteNamePlan(
  moves: readonly NoteMove[],
  rewrites: readonly NoteRewrite[],
  unrewritable: readonly UnrewritableLink[],
  fileUpdates: ReadonlyMap<string, string>,
): NoteNamePlanResult {
  if (unrewritable.length > 0) {
    const replacedByItems = unrewritable.filter((item) =>
      item.target.startsWith("replaced_by: "),
    );
    const linkItems = unrewritable.filter(
      (item) => !item.target.startsWith("replaced_by: "),
    );
    const parts: string[] = [];
    if (linkItems.length > 0) {
      const detail = linkItems
        .map((item) => `${item.path}: ${item.target}`)
        .join("; ");
      parts.push(
        `Unrewritable links must be written as inline Markdown links before renaming: ${detail}.`,
      );
    }
    if (replacedByItems.length > 0) {
      const detail = replacedByItems
        .map((item) => `${item.path}: write ${item.target} on one line`)
        .join("; ");
      parts.push(`Unrewritable replaced_by property: ${detail}.`);
    }
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTE_NAME_LINK_UNREWRITABLE",
      message: parts.join(" "),
    };
  }
  return {
    kind: "ok",
    moves,
    rewrites,
    unrewritable,
    fileUpdates,
  };
}

export function planNoteNames(wikiRoot: string): NoteNamePlanResult {
  const preconditionCause =
    "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses;
  const loaded = readFamilyTable(wikiRoot);
  if (!loaded.ok) {
    return {
      kind: "refused",
      causeCode: preconditionCause,
      message: `${loaded.path}: ${loaded.detail}`,
    };
  }
  const table = loaded.table;
  const unfiled = requireUnfiledFolder(table);
  if (!unfiled.ok) {
    return {
      kind: "refused",
      causeCode: preconditionCause,
      message: unfiled.message,
    };
  }
  const unfiledFolder = unfiled.folder;
  const filedNotes = readRecords(wikiRoot).filter(
    (note) => folderOf(note.path) !== unfiledFolder,
  );
  const collected = collectExpectedTargets(filedNotes, table);
  if (collected.emptyTitlePaths.length > 0) {
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTE_NAME_TITLE_EMPTY",
      message: `Title gives an empty slug for: ${collected.emptyTitlePaths.join(", ")}.`,
    };
  }
  if (collected.oversizedDetails.length > 0) {
    return {
      kind: "refused",
      causeCode: preconditionCause,
      message: collected.oversizedDetails.join(" "),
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
    return finishNoteNamePlan(
      collected.moves,
      rewrites,
      unrewritable,
      fileUpdates,
    );
  }
  for (const [path, rawText] of readWikiMarkdownTexts(
    wikiRoot,
    unfiledFolder,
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
  return finishNoteNamePlan(
    collected.moves,
    rewrites,
    unrewritable,
    fileUpdates,
  );
}
