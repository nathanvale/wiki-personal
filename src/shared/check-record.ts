import { checkNote } from "agent-wiki-core/family";
import type {
  Family,
  FamilyTable,
  Finding as CoreFinding,
} from "agent-wiki-core/family";
import { folderOf, sectionsOf } from "agent-wiki-core/notes";
import type { Note } from "agent-wiki-core/notes";
import { isoDate } from "./ledgers.ts";
import {
  assessmentWords,
  noteRules,
  provenanceLabels,
  relationshipClaimLimit,
} from "./wiki-rules.ts";

type EvidenceFindingKind =
  | "fact-without-link"
  | "too-many-relationship-claims"
  | "relationship-claim-without-date"
  | "relationship-claim-without-provenance-label"
  | "relationship-claim-without-link"
  | "assessment-wording"
  | "evidence-without-link";

export type EvidenceFinding = {
  readonly path: string;
  readonly kind: EvidenceFindingKind;
  readonly detail: string;
};

export type RecordFinding = CoreFinding | EvidenceFinding;

const link = /\]\([^)]+\)|\[\[[^\]]+\]\]/;
const guarded = ["context", "facts", "current relationship context"];

function effectiveFamily(
  note: Note,
  folder: string | null,
  table: FamilyTable,
): Family | undefined {
  return (
    table.families.find((family) => family.family === note.family) ??
    (folder === null
      ? undefined
      : table.families.find((family) => family.folder === folder))
  );
}

function bulletLines(section: string | undefined): string[] {
  return (section ?? "")
    .split("\n")
    .filter((line) => /^\s*[-*+]\s+/.test(line));
}

function dated(claim: string): boolean {
  const date = /as of (\d{4}-\d{2}-\d{2})/i.exec(claim)?.[1];
  return isoDate(date) !== null;
}

function labelCount(claim: string): number {
  const plain = claim.replaceAll("\u2019", "'");
  return provenanceLabels.reduce(
    (count, label) => count + plain.split(label).length - 1,
    0,
  );
}

function relationshipClaimFindings(
  note: Note,
  claims: readonly string[],
): EvidenceFinding[] {
  const finding = (
    kind: EvidenceFindingKind,
    claim: string,
  ): EvidenceFinding => ({
    path: note.path,
    kind,
    detail: claim.trim().slice(0, 60),
  });
  const perClaim = claims.flatMap((claim) => [
    ...(dated(claim)
      ? []
      : [finding("relationship-claim-without-date", claim)]),
    ...(labelCount(claim) === 1
      ? []
      : [finding("relationship-claim-without-provenance-label", claim)]),
    ...(link.test(claim)
      ? []
      : [finding("relationship-claim-without-link", claim)]),
  ]);
  const over: EvidenceFinding[] =
    claims.length > relationshipClaimLimit
      ? [
          {
            path: note.path,
            kind: "too-many-relationship-claims",
            detail: `${claims.length} claims, limit ${relationshipClaimLimit}`,
          },
        ]
      : [];
  return [...over, ...perClaim];
}

function wordingFindings(
  note: Note,
  sections: ReadonlyMap<string, string>,
): EvidenceFinding[] {
  if (assessmentWords.length === 0) return [];
  const wording = new RegExp(`\\b(${assessmentWords.join("|")})\\b`, "i");
  return guarded.flatMap((name) =>
    (sections.get(name) ?? "")
      .split("\n")
      .filter((line) => wording.test(line))
      .map(
        (line): EvidenceFinding => ({
          path: note.path,
          kind: "assessment-wording",
          detail: `${name}: ${line.trim().slice(0, 50)}`,
        }),
      ),
  );
}

function evidenceFindings(
  note: Note,
  evidence: string | undefined,
  folder: string | null,
  table: FamilyTable,
): EvidenceFinding[] {
  const family = effectiveFamily(note, folder, table);
  const requiresEvidence =
    family?.headings.some(
      (heading) =>
        !heading.optional && heading.name.toLowerCase() === "evidence",
    ) ?? false;
  if (
    (!requiresEvidence && evidence === undefined) ||
    link.test(evidence ?? "")
  )
    return [];
  const detail =
    evidence === undefined
      ? "no Evidence section"
      : "the Evidence section holds no link";
  return [{ path: note.path, kind: "evidence-without-link", detail }];
}

export function recordEvidenceFindings(
  note: Note,
  folder: string | null,
  table: FamilyTable,
): EvidenceFinding[] {
  const sections = sectionsOf(note);
  const factLines = bulletLines(sections.get("facts"))
    .filter((line) => !link.test(line))
    .map(
      (line): EvidenceFinding => ({
        path: note.path,
        kind: "fact-without-link",
        detail: line.trim().slice(0, 60),
      }),
    );
  return [
    ...factLines,
    ...relationshipClaimFindings(
      note,
      bulletLines(sections.get("current relationship context")),
    ),
    ...wordingFindings(note, sections),
    ...evidenceFindings(note, sections.get("evidence"), folder, table),
  ];
}

export function checkRecord(note: Note, table: FamilyTable): RecordFinding[] {
  const folder = folderOf(note.path);
  const evidence = recordEvidenceFindings(note, folder, table);
  if (table.unfiledFolder !== null && folder === table.unfiledFolder)
    return evidence;
  return [...checkNote(note, table, { noteRules }), ...evidence];
}
