import type { stateAddon } from "agent-cli-kernel/addons/state";
import { isFileInWiki, readBytesInWiki } from "../shared/markdown-files.ts";
import { sha256Bytes, stagePathForMove } from "../shared/note-hashes.ts";
import type { NoteMove } from "./planner.ts";

type StateAddon = ReturnType<typeof stateAddon>;

export const noteNameApplyIdentity = "wiki-personal.note-name.apply";

export type RecordedMove = {
  readonly from: string;
  readonly to: string;
  readonly stage: string;
  readonly originalHash: string;
};

export type NoteByteLocation = {
  readonly original: string;
  readonly location: string;
};

export type UnfinishedNoteName = {
  readonly operationId: string;
  readonly wikiRoot: string;
  readonly locations: readonly NoteByteLocation[];
};

function parseJsonValue(raw: string | undefined): unknown {
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function decodeMoveRevisions(
  revisions: Readonly<Record<string, string>>,
): readonly RecordedMove[] | null {
  const raw = parseJsonValue(revisions["planMoves"]);
  if (!Array.isArray(raw)) return null;
  const moves: RecordedMove[] = [];
  for (const item of raw) {
    if (!Array.isArray(item) || item.length !== 4) return null;
    const from: unknown = item[0];
    const to: unknown = item[1];
    const stage: unknown = item[2];
    const originalHash: unknown = item[3];
    if (
      typeof from !== "string" ||
      typeof to !== "string" ||
      typeof stage !== "string" ||
      typeof originalHash !== "string"
    ) {
      return null;
    }
    moves.push({ from, to, stage, originalHash });
  }
  return moves;
}

export function recordPlannedMoves(
  wikiRoot: string,
  moves: readonly NoteMove[],
): readonly RecordedMove[] {
  return moves.map((move) => ({
    from: move.from,
    to: move.to,
    stage: stagePathForMove(move.from, move.to),
    originalHash: sha256Bytes(readBytesInWiki(wikiRoot, move.from)),
  }));
}

export function encodeMoveRevisions(
  recorded: readonly RecordedMove[],
): Readonly<Record<string, string>> {
  if (recorded.length === 0) return {};
  return {
    planMoves: JSON.stringify(
      recorded.map((move) => [
        move.from,
        move.to,
        move.stage,
        move.originalHash,
      ]),
    ),
  };
}

function locateRecordedMove(
  wikiRoot: string,
  move: RecordedMove,
): NoteByteLocation {
  if (isFileInWiki(wikiRoot, move.stage)) {
    return { original: move.from, location: move.stage };
  }
  if (
    isFileInWiki(wikiRoot, move.from) &&
    sha256Bytes(readBytesInWiki(wikiRoot, move.from)) === move.originalHash
  ) {
    return { original: move.from, location: move.from };
  }
  if (
    isFileInWiki(wikiRoot, move.to) &&
    sha256Bytes(readBytesInWiki(wikiRoot, move.to)) === move.originalHash
  ) {
    return { original: move.from, location: move.to };
  }
  if (isFileInWiki(wikiRoot, move.to)) {
    return { original: move.from, location: move.to };
  }
  if (isFileInWiki(wikiRoot, move.from)) {
    return { original: move.from, location: move.from };
  }
  return { original: move.from, location: move.stage };
}

function locateRecordedMoves(
  wikiRoot: string,
  recorded: readonly RecordedMove[],
): readonly NoteByteLocation[] {
  return recorded.map((move) => locateRecordedMove(wikiRoot, move));
}

export async function findUnfinishedNoteName(
  state: StateAddon,
  canonicalRoot: string,
): Promise<UnfinishedNoteName | null> {
  const report = state.report();
  if (!report.ok) return null;
  const expectedScopeKey = `key:${canonicalRoot}`;
  let matched: UnfinishedNoteName | null = null;
  for (const entry of report.unfinished) {
    if (entry.commandIdentity !== noteNameApplyIdentity) continue;
    const item = await state.history(entry.operationId);
    if (!item.ok || item.history.status !== "unresolved") continue;
    const sameWiki = item.history.scope.resources.some(
      (resource) =>
        resource.resource === "wiki" &&
        resource.keys.includes(expectedScopeKey),
    );
    if (!sameWiki) continue;
    const decoded = decodeMoveRevisions(item.history.revisions);
    const locations =
      decoded !== null ? locateRecordedMoves(canonicalRoot, decoded) : [];
    matched = {
      operationId: entry.operationId,
      wikiRoot: canonicalRoot,
      locations,
    };
  }
  return matched;
}

export async function unfinishedLocationsForOperation(
  state: StateAddon,
  operationId: string,
): Promise<readonly NoteByteLocation[]> {
  const item = await state.history(operationId);
  if (!item.ok || item.history.status !== "unresolved") return [];
  const wikiKey = item.history.scope.resources
    .find((resource) => resource.resource === "wiki")
    ?.keys.find((key) => key.startsWith("key:"));
  if (wikiKey === undefined) return [];
  const decoded = decodeMoveRevisions(item.history.revisions);
  if (decoded === null) return [];
  return locateRecordedMoves(wikiKey.slice(4), decoded);
}

export function formatUnresolvedMessage(
  unfinished: UnfinishedNoteName,
): string {
  if (unfinished.locations.length === 0) {
    return `An earlier note-name apply (${unfinished.operationId}) for this wiki did not finish.`;
  }
  const summary = unfinished.locations
    .map((item) => `${item.original} -> ${item.location}`)
    .join("; ");
  return `An earlier note-name apply (${unfinished.operationId}) for this wiki did not finish. Original note bytes are at: ${summary}.`;
}
