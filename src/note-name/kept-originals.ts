import {
  entryExistsInWiki,
  readBytesInWiki,
  removeInWiki,
  sha256Bytes,
  sha256InWiki,
  writeBytesInWiki,
} from "agent-wiki-core/notes";
import { routeName } from "../shared/routes.ts";
import type { NoteMove } from "./planner.ts";

export function coreApplyMovesStagePath(from: string, to: string): string {
  const id = sha256Bytes(Buffer.from(`${from}\0${to}`, "utf8")).slice(0, 12);
  return `${from}.note-name-stage-${id}`;
}

const keptOriginalsFolder = ".note-name-originals";

const tempSuffix = ".note-name-tmp";

export type KeptFile = {
  readonly path: string;
  readonly kept: string;
  readonly hash: string;
};

export type ApplyRecord = {
  readonly files: readonly KeptFile[];
  readonly moves: readonly NoteMove[];
};

export type RecordDifference = {
  readonly path: string;
  readonly reason: "missing" | "changed" | "leftover";
};

export type NoteByteLocation = {
  readonly original: string;
  readonly location: string;
};

export type KeepResult =
  | { readonly kind: "kept"; readonly record: ApplyRecord }
  | { readonly kind: "failed"; readonly message: string };

function touchedPaths(
  moves: readonly NoteMove[],
  fileUpdates: ReadonlyMap<string, string>,
): readonly string[] {
  const sourceOf = new Map(moves.map((move) => [move.to, move.from]));
  const paths = new Set(moves.map((move) => move.from));
  for (const path of fileUpdates.keys()) paths.add(sourceOf.get(path) ?? path);
  return [...paths].sort();
}

function recordFolderName(
  moves: readonly NoteMove[],
  originals: readonly (readonly [string, Buffer])[],
): string {
  const digest = sha256Bytes(
    Buffer.from(
      JSON.stringify([
        moves.map((move) => [move.from, move.to]),
        originals.map(([path, bytes]) => [path, sha256Bytes(bytes)]),
      ]),
      "utf8",
    ),
  );
  return `${keptOriginalsFolder}/${digest.slice(0, 16)}`;
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function keepOriginals(
  wikiRoot: string,
  moves: readonly NoteMove[],
  fileUpdates: ReadonlyMap<string, string>,
): KeepResult {
  try {
    const originals = touchedPaths(moves, fileUpdates).map(
      (path) => [path, readBytesInWiki(wikiRoot, path)] as const,
    );
    const folder = recordFolderName(moves, originals);
    const files = originals.map(([path, bytes]) => {
      const kept = `${folder}/${path}`;
      writeBytesInWiki(wikiRoot, kept, bytes);
      const hash = sha256Bytes(bytes);
      if (
        sha256InWiki(wikiRoot, kept) !== hash ||
        sha256InWiki(wikiRoot, path) !== hash
      )
        throw new Error(`${path} changed while its original was kept.`);
      return { path, kept, hash };
    });
    return { kind: "kept", record: { files, moves } };
  } catch (error) {
    return {
      kind: "failed",
      message: `Could not keep a verified copy of every file ${routeName("noteNameApply")} would change, so nothing changed: ${reason(error)}`,
    };
  }
}

function leftoverCandidates(record: ApplyRecord): readonly string[] {
  const originals = new Set(record.files.map((file) => file.path));
  const targets = record.moves
    .map((move) => move.to)
    .filter((path) => !originals.has(path));
  return [
    ...new Set([
      ...record.moves.map((move) =>
        coreApplyMovesStagePath(move.from, move.to),
      ),
      ...targets,
      ...[...originals, ...targets].map((path) => `${path}${tempSuffix}`),
    ]),
  ];
}

export function compareWithRecord(
  wikiRoot: string,
  record: ApplyRecord,
): readonly RecordDifference[] {
  const differences: RecordDifference[] = [];
  for (const file of record.files) {
    const hash = sha256InWiki(wikiRoot, file.path);
    if (hash === null) differences.push({ path: file.path, reason: "missing" });
    else if (hash !== file.hash)
      differences.push({ path: file.path, reason: "changed" });
  }
  for (const path of leftoverCandidates(record)) {
    if (entryExistsInWiki(wikiRoot, path))
      differences.push({ path, reason: "leftover" });
  }
  return differences;
}

export function keptLocations(
  wikiRoot: string,
  record: ApplyRecord,
): readonly NoteByteLocation[] {
  return record.files.map((file) => ({
    original: file.path,
    location:
      sha256InWiki(wikiRoot, file.kept) === file.hash
        ? file.kept
        : `kept copy missing or changed: ${file.kept}`,
  }));
}

export function keptRecordHolds(
  wikiRoot: string,
  record: ApplyRecord,
): boolean {
  return (
    compareWithRecord(wikiRoot, record).length === 0 &&
    record.files.every(
      (file) => sha256InWiki(wikiRoot, file.kept) === file.hash,
    )
  );
}

export function restoreOriginals(
  wikiRoot: string,
  record: ApplyRecord,
  written: ReadonlySet<string>,
): boolean {
  try {
    const kept = record.files.map((file) => {
      const bytes = readBytesInWiki(wikiRoot, file.kept);
      if (sha256Bytes(bytes) !== file.hash)
        throw new Error(`Kept copy of ${file.path} changed.`);
      return { file, bytes };
    });
    for (const { file, bytes } of kept) {
      if (sha256InWiki(wikiRoot, file.path) === file.hash) continue;
      writeBytesInWiki(wikiRoot, file.path, bytes);
    }
    const ours = new Set([
      ...record.files.map((file) => file.hash),
      ...written,
    ]);
    for (const path of leftoverCandidates(record)) {
      const hash = sha256InWiki(wikiRoot, path);
      if (path.endsWith(tempSuffix) || (hash !== null && ours.has(hash)))
        removeInWiki(wikiRoot, path);
    }
    return compareWithRecord(wikiRoot, record).length === 0;
  } catch {
    return false;
  }
}

export function removeKeptOriginals(wikiRoot: string): boolean {
  try {
    removeInWiki(wikiRoot, keptOriginalsFolder);
    return true;
  } catch {
    return false;
  }
}

function stringTuples(
  raw: string | undefined,
  size: number,
): string[][] | null {
  if (raw === undefined) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const tuples: string[][] = [];
  for (const item of parsed) {
    if (!Array.isArray(item) || item.length !== size) return null;
    const strings = item.filter((value) => typeof value === "string");
    if (strings.length !== size) return null;
    tuples.push(strings.map(String));
  }
  return tuples;
}

export function encodeApplyRecord(
  record: ApplyRecord,
): Readonly<Record<string, string>> {
  return {
    keptFiles: JSON.stringify(
      record.files.map((file) => [file.path, file.kept, file.hash]),
    ),
    moves: JSON.stringify(record.moves.map((move) => [move.from, move.to])),
  };
}

export function decodeApplyRecord(
  revisions: Readonly<Record<string, string>>,
): ApplyRecord | null {
  const files = stringTuples(revisions["keptFiles"], 3);
  const moves = stringTuples(revisions["moves"], 2);
  if (files === null || moves === null) return null;
  return {
    files: files.map(([path = "", kept = "", hash = ""]) => ({
      path,
      kept,
      hash,
    })),
    moves: moves.map(([from = "", to = ""]) => ({ from, to })),
  };
}
