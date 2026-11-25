import type { stateAddon } from "agent-cli-kernel/addons/state";
import { familyTable } from "../families/rules.ts";
import {
  blockingParentPath,
  moveDiskState,
  pathExistsInWiki,
  readBytesInWiki,
  readTextIfExists,
  readWikiMarkdownTexts,
} from "../shared/markdown-files.ts";
import {
  matchesRecordedHash,
  sha256Bytes,
  sha256Text,
  stagePathForMove,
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
  readonly stagePaths: ReadonlyMap<string, string>;
};

const planVersion = "2";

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
  const stagePaths = parseStringMap(
    parseJsonValue(revisions["planStagePaths"]),
  );
  if (
    movePairs === null ||
    researchPairs === null ||
    moveHashes === null ||
    targetHashes === null ||
    stagePaths === null
  ) {
    return null;
  }
  const moves: NoteMove[] = movePairs.map(([from, to]) => ({ from, to }));
  return {
    moves,
    movedResearchBases: new Map(researchPairs),
    moveHashes,
    targetHashes,
    stagePaths,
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
    planStagePaths: JSON.stringify(Object.fromEntries(recorded.stagePaths)),
  };
}

export function recordPlanFromFresh(
  wikiRoot: string,
  plan: NoteNamePlanOk,
): RecordedNoteNamePlan {
  const moveHashes = new Map<string, string>();
  const stagePaths = new Map<string, string>();
  for (const move of plan.moves) {
    moveHashes.set(move.to, sha256Bytes(readBytesInWiki(wikiRoot, move.from)));
    stagePaths.set(move.from, stagePathForMove(move.from, move.to));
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
    stagePaths,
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

function findRecordedCollisions(
  wikiRoot: string,
  movedMap: ReadonlyMap<string, string>,
  targets: ReadonlySet<string>,
  recorded: RecordedNoteNamePlan,
): string[] {
  const collisions: string[] = [];
  const moveOptions = {
    moveHashes: recorded.moveHashes,
    targetHashes: recorded.targetHashes,
    stagePaths: recorded.stagePaths,
  };
  for (const move of recorded.moves) {
    const blocker = blockingParentPath(wikiRoot, move.to);
    if (blocker !== null) {
      collisions.push(`${blocker} is not a folder (blocks ${move.to})`);
      continue;
    }
    const stage =
      recorded.stagePaths.get(move.from) ??
      stagePathForMove(move.from, move.to);
    const state = moveDiskState(wikiRoot, move, targets, stage, moveOptions);
    if (
      state !== "placed" &&
      !movedMap.has(move.to) &&
      pathExistsInWiki(wikiRoot, move.to)
    ) {
      const existingHash = sha256Bytes(readBytesInWiki(wikiRoot, move.to));
      if (
        !matchesRecordedHash(
          move.to,
          existingHash,
          recorded.moveHashes,
          recorded.targetHashes,
        )
      ) {
        collisions.push(`${move.to} already exists`);
      }
    }
  }
  return collisions;
}

type RecordedPlanBuffers = {
  readonly rewrites: NoteRewrite[];
  readonly unrewritable: UnrewritableLink[];
  readonly fileUpdates: Map<string, string>;
  readonly alreadyRewrittenPaths: string[];
};

function planRecordedMovedNotes(
  wikiRoot: string,
  recorded: RecordedNoteNamePlan,
  targets: ReadonlySet<string>,
  collected: CollectedTargets,
  buffers: RecordedPlanBuffers,
): void {
  const moveOptions = {
    moveHashes: recorded.moveHashes,
    targetHashes: recorded.targetHashes,
    stagePaths: recorded.stagePaths,
  };
  for (const move of recorded.moves) {
    const stage =
      recorded.stagePaths.get(move.from) ??
      stagePathForMove(move.from, move.to);
    const state = moveDiskState(wikiRoot, move, targets, stage, moveOptions);
    const currentPath =
      state === "staged" ? stage : state === "placed" ? move.to : move.from;
    const rawText = readTextIfExists(wikiRoot, currentPath);
    if (rawText === null) continue;
    if (recorded.targetHashes.get(move.to) === sha256Text(rawText)) {
      buffers.alreadyRewrittenPaths.push(move.to);
      continue;
    }
    planSingleFile(
      move.from,
      rawText,
      collected,
      buffers.rewrites,
      buffers.unrewritable,
      buffers.fileUpdates,
    );
  }
}

function planRecordedStationaryNotes(
  wikiRoot: string,
  recorded: RecordedNoteNamePlan,
  movedMap: ReadonlyMap<string, string>,
  targets: ReadonlySet<string>,
  collected: CollectedTargets,
  buffers: RecordedPlanBuffers,
): void {
  for (const [currentPath, rawText] of readWikiMarkdownTexts(
    wikiRoot,
    familyTable.unfiledFolder,
  )) {
    if (movedMap.has(currentPath) || targets.has(currentPath)) continue;
    if (recorded.targetHashes.get(currentPath) === sha256Text(rawText)) {
      buffers.alreadyRewrittenPaths.push(currentPath);
      continue;
    }
    planSingleFile(
      currentPath,
      rawText,
      collected,
      buffers.rewrites,
      buffers.unrewritable,
      buffers.fileUpdates,
    );
  }
}

export function planFromRecordedMoves(
  wikiRoot: string,
  recorded: RecordedNoteNamePlan,
): NoteNamePlanResult {
  const movedMap = new Map(recorded.moves.map((move) => [move.from, move.to]));
  const targets = new Set(recorded.moves.map((move) => move.to));
  const collisions = findRecordedCollisions(
    wikiRoot,
    movedMap,
    targets,
    recorded,
  );
  if (collisions.length > 0) {
    return {
      kind: "refused",
      causeCode: "DOMAIN_NOTE_NAME_COLLISION",
      message: `Note name collision: ${collisions.join("; ")}.`,
    };
  }
  const collected: CollectedTargets = {
    emptyTitlePaths: [],
    plannedPaths: new Map(),
    plannedBaseNames: new Map(),
    moves: [...recorded.moves],
    movedMap,
    movedResearchBases: recorded.movedResearchBases,
  };
  const buffers: RecordedPlanBuffers = {
    rewrites: [],
    unrewritable: [],
    fileUpdates: new Map<string, string>(),
    alreadyRewrittenPaths: [],
  };
  planRecordedMovedNotes(wikiRoot, recorded, targets, collected, buffers);
  planRecordedStationaryNotes(
    wikiRoot,
    recorded,
    movedMap,
    targets,
    collected,
    buffers,
  );

  const startupText = readTextIfExists(wikiRoot, "startup.md");
  if (startupText !== null) {
    if (recorded.targetHashes.get("startup.md") === sha256Text(startupText)) {
      buffers.alreadyRewrittenPaths.push("startup.md");
    } else {
      rewriteStartupFile(
        wikiRoot,
        movedMap,
        buffers.rewrites,
        buffers.fileUpdates,
      );
    }
  }

  return finishNoteNamePlan(
    recorded.moves,
    buffers.rewrites,
    buffers.unrewritable,
    buffers.fileUpdates,
    recorded.movedResearchBases,
    buffers.alreadyRewrittenPaths,
  );
}
