import { posix, resolve } from "node:path";
import type { Source } from "../shared/ledgers.ts";
import { linkTargets } from "../shared/link-targets.ts";
import { routeName } from "../shared/routes.ts";
import { bodyOf } from "agent-wiki-core/notes";
import type { Note } from "agent-wiki-core/notes";

export type FiledEvidence = "cited source" | "source ledger" | "record ID";

export type FiledSource = {
  readonly recordPath: string;
  readonly contentSha256: string;
  readonly matchedBy: readonly FiledEvidence[];
  readonly citations: readonly string[];
  readonly ledgerSources: readonly string[];
};

export type TargetFrom = "record ID" | "filed source" | "title";

type Pointer = {
  readonly recordPath: string;
  readonly evidence: FiledEvidence;
  readonly detail: string;
};

export type FiledSourceLookup =
  | {
      readonly kind: "resolved";
      readonly canonicalPath: string | null;
      readonly targetFrom: TargetFrom;
      readonly filedSource: FiledSource | null;
    }
  | { readonly kind: "several"; readonly pointers: readonly Pointer[] };

type FiledSourceInput = {
  readonly wikiRoot: string;
  readonly recordId: string | null;
  readonly filedRecords: readonly Note[];
  readonly ledgerSources: readonly Source[];
  readonly contentSha256: string;
  readonly fingerprintAt: (path: string) => string | null;
  readonly citable: (path: string) => boolean;
};

const notRelative = /^(?:[a-z][a-z0-9+.-]*:|[/\\~])/i;

const evidenceOrder: readonly FiledEvidence[] = [
  "cited source",
  "source ledger",
  "record ID",
];

function citationPointers(input: FiledSourceInput, sha: string): Pointer[] {
  const hashes = new Map<string, string | null>();
  const hashOf = (path: string): string | null => {
    const known = hashes.get(path);
    if (known !== undefined) return known;
    const hash = input.fingerprintAt(path);
    hashes.set(path, hash);
    return hash;
  };
  return input.filedRecords.flatMap((note) =>
    linkTargets(bodyOf(note))
      .filter(({ pathBeforeAnchor }) => {
        if (pathBeforeAnchor === "" || notRelative.test(pathBeforeAnchor))
          return false;
        const cited = resolve(
          input.wikiRoot,
          posix.dirname(note.path),
          pathBeforeAnchor,
        );
        return input.citable(cited) && hashOf(cited) === sha;
      })
      .map(({ target }) => ({
        recordPath: note.path,
        evidence: "cited source" as const,
        detail: target,
      })),
  );
}

function ledgerPointers(input: FiledSourceInput, sha: string): Pointer[] {
  const filedPaths = new Set(input.filedRecords.map((note) => note.path));
  return input.ledgerSources
    .filter((source) => source.fingerprint?.toLowerCase() === sha)
    .flatMap((source) =>
      source.notePaths
        .filter((path) => filedPaths.has(path))
        .map((path) => ({
          recordPath: path,
          evidence: "source ledger" as const,
          detail: source.id,
        })),
    );
}

function recordIdPointers(input: FiledSourceInput): Pointer[] {
  const { recordId } = input;
  if (recordId === null) return [];
  return input.filedRecords
    .filter((note) => note.recordId === recordId)
    .map((note) => ({
      recordPath: note.path,
      evidence: "record ID" as const,
      detail: recordId,
    }));
}

function details(pointers: readonly Pointer[], evidence: FiledEvidence) {
  return [
    ...new Set(
      pointers
        .filter((pointer) => pointer.evidence === evidence)
        .map((pointer) => pointer.detail),
    ),
  ];
}

export function lookUpFiledSource(input: FiledSourceInput): FiledSourceLookup {
  const sha = input.contentSha256;
  const pointers = [
    ...citationPointers(input, sha),
    ...ledgerPointers(input, sha),
    ...recordIdPointers(input),
  ];
  const paths = [...new Set(pointers.map((pointer) => pointer.recordPath))];
  if (paths.length > 1) return { kind: "several", pointers };
  const recordPath = paths[0];
  if (recordPath === undefined)
    return {
      kind: "resolved",
      canonicalPath: null,
      targetFrom: "title",
      filedSource: null,
    };
  const matchedBy = evidenceOrder.filter((evidence) =>
    pointers.some((pointer) => pointer.evidence === evidence),
  );
  const byContent = matchedBy.some((evidence) => evidence !== "record ID");
  return {
    kind: "resolved",
    canonicalPath: recordPath,
    targetFrom: matchedBy.includes("record ID") ? "record ID" : "filed source",
    filedSource: byContent
      ? {
          recordPath,
          contentSha256: sha,
          matchedBy,
          citations: details(pointers, "cited source"),
          ledgerSources: details(pointers, "source ledger"),
        }
      : null,
  };
}

export function severalRecordsMessage(pointers: readonly Pointer[]): string {
  const filingPlanRoute = routeName("filingPlan");
  const named = [
    ...new Set(
      pointers.map((pointer) => `${pointer.recordPath} (${pointer.evidence})`),
    ),
  ].sort();
  return `This note's evidence points at more than one filed record, so ${filingPlanRoute} proposes nothing: ${named.join(", ")}. Repair: Decide which record owns this note, correct the other record's record ID, citation or source ledger entry, then run ${filingPlanRoute} again.`;
}
