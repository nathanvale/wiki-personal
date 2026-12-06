import { statSync } from "node:fs";
import { isAbsolute } from "node:path";
import type {
  HistoryData,
  UnfinishedEntry,
  stateAddon,
} from "agent-cli-kernel/addons/state";
import { routeName } from "../shared/routes.ts";
import {
  compareWithRecord,
  decodeApplyRecord,
  keptLocations,
} from "./kept-originals.ts";
import type { NoteByteLocation, RecordDifference } from "./kept-originals.ts";

type StateAddon = ReturnType<typeof stateAddon>;

export const noteNameApplyIdentity = "wiki-personal.note-name.apply";

export const noteNameStationWords = {
  retryDelayPolicy: { kind: "none" },
  reachability: "required",
  unreachableRationale: null,
} as const;

export const statusInspectStep = {
  kind: "command",
  command: "wiki-personal.status",
  args: [],
} as const;

export type UnfinishedCase = {
  readonly operationId: string;
  readonly recorded: boolean;
  readonly locations: readonly NoteByteLocation[];
  readonly differs: readonly RecordDifference[];
};

export type UnfinishedNoteName = {
  readonly wikiRoot: string;
  readonly cases: readonly UnfinishedCase[];
  readonly restored: boolean;
};

export type UnfinishedWikiScope =
  | { readonly kind: "existing"; readonly wikiRoot: string }
  | { readonly kind: "missing"; readonly wikiRoot: string }
  | { readonly kind: "unscoped" };

export type UnfinishedOperationDetails = {
  readonly wikiScope: UnfinishedWikiScope;
  readonly noteName: UnfinishedCase | null;
};

const wikiScopeKeyPrefix = "key:";

function wikiRootFromScope(scope: HistoryData["scope"]): string | null {
  const wikiKey = scope.resources
    .find((resource) => resource.resource === "wiki")
    ?.keys.find((key) => key.startsWith(wikiScopeKeyPrefix));
  return wikiKey === undefined
    ? null
    : wikiKey.slice(wikiScopeKeyPrefix.length);
}

function wikiFolderExists(wikiRoot: string): boolean {
  if (!isAbsolute(wikiRoot)) return false;
  try {
    return statSync(wikiRoot).isDirectory();
  } catch {
    return false;
  }
}

function describeCase(
  operationId: string,
  wikiRoot: string,
  revisions: Readonly<Record<string, string>>,
): UnfinishedCase {
  const record = decodeApplyRecord(revisions);
  if (record === null)
    return { operationId, recorded: false, locations: [], differs: [] };
  return {
    operationId,
    recorded: true,
    locations: keptLocations(wikiRoot, record),
    differs: compareWithRecord(wikiRoot, record),
  };
}

export async function findUnfinishedNoteName(
  state: StateAddon,
  canonicalRoot: string,
): Promise<UnfinishedNoteName | null> {
  const report = state.report();
  if (!report.ok) return null;
  const expectedScopeKey = `${wikiScopeKeyPrefix}${canonicalRoot}`;
  const cases: UnfinishedCase[] = [];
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
    cases.push(
      describeCase(entry.operationId, canonicalRoot, item.history.revisions),
    );
  }
  if (cases.length === 0) return null;
  return {
    wikiRoot: canonicalRoot,
    cases,
    restored: cases.every((item) => item.recorded && item.differs.length === 0),
  };
}

export async function unfinishedOperationForStatus(
  state: StateAddon,
  entry: UnfinishedEntry,
): Promise<UnfinishedOperationDetails> {
  const item = await state.history(entry.operationId);
  if (!item.ok || item.history.status !== "unresolved")
    return { wikiScope: { kind: "unscoped" }, noteName: null };
  const wikiRoot = wikiRootFromScope(item.history.scope);
  if (wikiRoot === null)
    return { wikiScope: { kind: "unscoped" }, noteName: null };
  const exists = wikiFolderExists(wikiRoot);
  const wikiScope: UnfinishedWikiScope = exists
    ? { kind: "existing", wikiRoot }
    : { kind: "missing", wikiRoot };
  const noteName =
    entry.commandIdentity === noteNameApplyIdentity
      ? exists
        ? describeCase(entry.operationId, wikiRoot, item.history.revisions)
        : {
            operationId: entry.operationId,
            recorded: false,
            locations: [],
            differs: [],
          }
      : null;
  return { wikiScope, noteName };
}

const noteNameApplyRoute = routeName("noteNameApply");

const restoreRule = `Copy each kept original back to its path (or restore the wiki from git when git holds those exact bytes) and remove each leftover file; ${noteNameApplyRoute} then runs again.`;

export function formatUnresolvedMessage(
  unfinished: UnfinishedNoteName,
): string {
  const ids = unfinished.cases.map((item) => item.operationId).join(", ");
  const differs = unfinished.cases.flatMap((item) => item.differs);
  const locations = unfinished.cases.flatMap((item) => item.locations);
  const unrecorded = unfinished.cases.some((item) => !item.recorded);
  return [
    `An earlier ${noteNameApplyRoute} (${ids}) for this wiki did not finish.`,
    ...(differs.length > 0
      ? [
          `Paths that differ from its record: ${differs.map((item) => `${item.path} (${item.reason})`).join("; ")}.`,
        ]
      : []),
    ...(unrecorded ? ["Its record names no kept originals."] : []),
    restoreRule,
    ...(locations.length > 0
      ? [
          `Original note bytes are at: ${locations.map((item) => `${item.original} -> ${item.location}`).join("; ")}.`,
        ]
      : []),
  ].join(" ");
}
