import type { stateAddon } from "agent-cli-kernel/addons/state";
import { familyTable } from "../families/rules.ts";
import {
  blockingParentPath,
  filesHaveEqualBytes,
  pathExistsInWiki,
  readBytesInWiki,
  readTextIfExists,
  readWikiMarkdownTexts,
} from "../shared/markdown-files.ts";
import {
  matchesRecordedHash,
  sha256Bytes,
  sha256Text,
} from "../shared/note-hashes.ts";
import { fieldsOf } from "../shared/values.ts";
import {
  finishNoteNamePlan,
  planSingleFile,
  rewriteStartupFile,
} from "./planner.ts";
import type {
  CollectedTargets,
  NoteMove,
  NoteNamePlanOk,
  NoteNamePlanResult,
  NoteRewrite,
  UnrewritableLink,
} from "./planner.ts";

type StateAddon = ReturnType<typeof stateAddon>;

export type RecordedNoteNamePlan = {
  readonly moves: readonly NoteMove[];
  readonly movedResearchBases: ReadonlyMap<string, string>;
  readonly moveHashes: ReadonlyMap<string, string>;
  readonly targetHashes: ReadonlyMap<string, string>;
};

const planVersion = "1";

function parseJsonValue(raw: string | undefined): unknown {
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function parseStringPairs(
  raw: unknown,
): readonly (readonly [string, string])[] | null {
  if (!Array.isArray(raw)) return null;
  const pairs: [string, string][] = [];
  for (const item of raw) {
    if (!Array.isArray(item) || item.length !== 2) return null;
    const left: unknown = item[0];
    const right: unknown = item[1];
    if (typeof left !== "string" || typeof right !== "string") return null;
    pairs.push([left, right]);
  }
  return pairs;
}

function parseStringMap(raw: unknown): ReadonlyMap<string, string> | null {
  const fields = fieldsOf(raw);
  if (fields === null) return null;
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value !== "string") return null;
    map.set(key, value);
  }
  return map;
}

function decodePlanRevisions(
  revisions: Readonly<Record<string, string>>,
): RecordedNoteNamePlan | null {
  if (revisions["planVersion"] !== planVersion) return null;
  const movePairs = parseStringPairs(parseJsonValue(revisions["planMoves"]));
  const researchPairs = parseStringPairs(
    parseJsonValue(revisions["planResearchBases"]),
  );
  const moveHashes = parseStringMap(
    parseJsonValue(revisions["planMoveHashes"]),
  );
  const targetHashes = parseStringMap(
    parseJsonValue(revisions["planTargetHashes"]),
  );
  if (
    movePairs === null ||
    researchPairs === null ||
    moveHashes === null ||
    targetHashes === null
  ) {
    return null;
  }
  const moves: NoteMove[] = movePairs.map(([from, to]) => ({ from, to }));
  return {
    moves,
    movedResearchBases: new Map(researchPairs),
    moveHashes,
    targetHashes,
  };
}

export function encodeRecordedPlanRevisions(
  recorded: RecordedNoteNamePlan,
): Readonly<Record<string, string>> {
  if (recorded.moves.length === 0) return {};
  return {
    planVersion,
    planMoves: JSON.stringify(
      recorded.moves.map((move) => [move.from, move.to]),
    ),
    planResearchBases: JSON.stringify([
      ...recorded.movedResearchBases.entries(),
    ]),
    planMoveHashes: JSON.stringify(Object.fromEntries(recorded.moveHashes)),
    planTargetHashes: JSON.stringify(Object.fromEntries(recorded.targetHashes)),
  };
}

export function recordPlanFromFresh(
  wikiRoot: string,
  plan: NoteNamePlanOk,
): RecordedNoteNamePlan {
  const moveHashes = new Map<string, string>();
  for (const move of plan.moves) {
    moveHashes.set(move.to, sha256Bytes(readBytesInWiki(wikiRoot, move.from)));
  }
  const targetHashes = new Map<string, string>();
  for (const [path, content] of plan.fileUpdates) {
    targetHashes.set(path, sha256Text(content));
  }
  return {
    moves: plan.moves,
    movedResearchBases: plan.movedResearchBases,
    moveHashes,
    targetHashes,
  };
}

export async function findUnfinishedPlan(
  state: StateAddon,
  applyIdentity: string,
  canonicalRoot: string,
): Promise<RecordedNoteNamePlan | null> {
  const report = state.report();
  if (!report.ok) return null;
  const expectedScopeKey = `key:${canonicalRoot}`;
  let matched: RecordedNoteNamePlan | null = null;
  for (const entry of report.unfinished) {
    if (entry.commandIdentity !== applyIdentity) continue;
    const item = await state.history(entry.operationId);
    if (!item.ok) continue;
    if (item.history.status !== "unresolved") continue;
    const sameWiki = item.history.scope.resources.some(
      (resource) =>
        resource.resource === "wiki" &&
        resource.keys.includes(expectedScopeKey),
    );
    if (!sameWiki) continue;
    const decoded = decodePlanRevisions(item.history.revisions);
    if (decoded !== null && decoded.moves.length > 0) {
      matched = decoded;
    }
  }
  return matched;
}

function matchesRecordedDestination(
  wikiRoot: string,
  path: string,
  movedMap: ReadonlyMap<string, string>,
  recorded: RecordedNoteNamePlan,
): boolean {
  const text = readTextIfExists(wikiRoot, path);
  if (text === null) return false;
  const hash = sha256Text(text);
  if (
    matchesRecordedHash(path, hash, recorded.moveHashes, recorded.targetHashes)
  ) {
    return true;
  }
  const chainTarget = movedMap.get(path);
  return (
    chainTarget !== undefined && recorded.moveHashes.get(chainTarget) === hash
  );
}

function findRecordedCollisions(
  wikiRoot: string,
  movedMap: ReadonlyMap<string, string>,
  recorded: RecordedNoteNamePlan,
): string[] {
  const collisions: string[] = [];
  for (const move of recorded.moves) {
    const blocker = blockingParentPath(wikiRoot, move.to);
    if (blocker !== null) {
      collisions.push(`${blocker} is not a folder (blocks ${move.to})`);
      continue;
    }
    if (
      pathExistsInWiki(wikiRoot, move.from) &&
      pathExistsInWiki(wikiRoot, move.to) &&
      !filesHaveEqualBytes(wikiRoot, move.from, move.to) &&
      !matchesRecordedDestination(wikiRoot, move.to, movedMap, recorded)
    ) {
      collisions.push(`${move.to} already exists`);
    }
  }
  return collisions;
}

function logicalPathForRecorded(
  currentPath: string,
  rawText: string,
  movedMap: ReadonlyMap<string, string>,
  inverseMovedMap: ReadonlyMap<string, string>,
  recorded: RecordedNoteNamePlan,
): string {
  const sourcePath = inverseMovedMap.get(currentPath);
  if (sourcePath !== undefined && movedMap.has(currentPath)) {
    const alreadyReceived = matchesRecordedHash(
      currentPath,
      sha256Text(rawText),
      recorded.moveHashes,
      recorded.targetHashes,
    );
    return alreadyReceived ? sourcePath : currentPath;
  }
  if (movedMap.has(currentPath)) return currentPath;
  return sourcePath ?? currentPath;
}

export function planFromRecordedMoves(
  wikiRoot: string,
  recorded: RecordedNoteNamePlan,
): NoteNamePlanResult {
  const movedMap = new Map(recorded.moves.map((move) => [move.from, move.to]));
  const collisions = findRecordedCollisions(wikiRoot, movedMap, recorded);
  if (collisions.length > 0) {
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTE_NAME_COLLISION",
      message: `Note name collision: ${collisions.join("; ")}.`,
    };
  }
  const inverseMovedMap = new Map(
    recorded.moves.map((move) => [move.to, move.from]),
  );
  const collected: CollectedTargets = {
    emptyTitlePaths: [],
    plannedPaths: new Map(),
    plannedBaseNames: new Map(),
    moves: [...recorded.moves],
    movedMap,
    movedResearchBases: recorded.movedResearchBases,
  };
  const rewrites: NoteRewrite[] = [];
  const unrewritable: UnrewritableLink[] = [];
  const fileUpdates = new Map<string, string>();
  const alreadyRewrittenPaths: string[] = [];

  for (const [currentPath, rawText] of readWikiMarkdownTexts(
    wikiRoot,
    familyTable.unfiledFolder,
  )) {
    const sourcePath = inverseMovedMap.get(currentPath);
    if (
      sourcePath !== undefined &&
      !movedMap.has(currentPath) &&
      pathExistsInWiki(wikiRoot, sourcePath)
    ) {
      continue;
    }
    const logicalPath = logicalPathForRecorded(
      currentPath,
      rawText,
      movedMap,
      inverseMovedMap,
      recorded,
    );
    const finalPath = movedMap.get(logicalPath) ?? logicalPath;
    if (recorded.targetHashes.get(finalPath) === sha256Text(rawText)) {
      alreadyRewrittenPaths.push(finalPath);
      continue;
    }
    planSingleFile(
      logicalPath,
      rawText,
      collected,
      rewrites,
      unrewritable,
      fileUpdates,
    );
  }

  const startupText = readTextIfExists(wikiRoot, "startup.md");
  if (startupText !== null) {
    if (recorded.targetHashes.get("startup.md") === sha256Text(startupText)) {
      alreadyRewrittenPaths.push("startup.md");
    } else {
      rewriteStartupFile(wikiRoot, movedMap, rewrites, fileUpdates);
    }
  }

  return finishNoteNamePlan(
    recorded.moves,
    rewrites,
    unrewritable,
    fileUpdates,
    recorded.movedResearchBases,
    alreadyRewrittenPaths,
  );
}
