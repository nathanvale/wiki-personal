import {
  assessmentWords,
  provenanceLabels,
  relationshipClaimLimit,
  families,
} from "../families/family-table.ts";
import { isoDate } from "../wiki/ledgers.ts";
import { folderOf, sectionsOf } from "../wiki/markdown-files.ts";
import type { Note } from "../wiki/markdown-files.ts";

export type EvidenceFinding = {
  readonly path: string;
  readonly kind:
    | "fact-without-link"
    | "too-many-relationship-claims"
    | "relationship-claim-without-date"
    | "relationship-claim-without-provenance-label"
    | "relationship-claim-without-link"
    | "assessment-wording"
    | "evidence-without-link";
  readonly detail: string;
};

const link = /\]\([^)]+\)|\[\[[^\]]+\]\]/;
const guarded = ["context", "facts", "current relationship context"];
const wording = new RegExp(`\\b(${assessmentWords.join("|")})\\b`, "i");

function bullets(section: string | undefined): string[] {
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
    kind: EvidenceFinding["kind"],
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
): EvidenceFinding[] {
  const defined = families.some(
    (family) =>
      family.family === note.family || family.folder === folderOf(note.path),
  );
  if ((!defined && evidence === undefined) || link.test(evidence ?? ""))
    return [];
  const detail =
    evidence === undefined
      ? "no Evidence section"
      : "the Evidence section holds no link";
  return [{ path: note.path, kind: "evidence-without-link", detail }];
}

function noteFindings(note: Note): EvidenceFinding[] {
  const sections = sectionsOf(note);
  const factLines = bullets(sections.get("facts"))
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
      bullets(sections.get("current relationship context")),
    ),
    ...wordingFindings(note, sections),
    ...evidenceFindings(note, sections.get("evidence")),
  ];
}

export function checkEvidence(notes: readonly Note[]): {
  notes: number;
  findings: EvidenceFinding[];
} {
  return { notes: notes.length, findings: notes.flatMap(noteFindings) };
}
