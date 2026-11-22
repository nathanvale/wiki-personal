import type { FamilyTable } from "../families/family-table.ts";
import { isoDate } from "../wiki/ledgers.ts";
import { folderOf, sectionsOf } from "../wiki/markdown-files.ts";
import type { Note } from "../wiki/markdown-files.ts";

type FamilyFindingKind =
  | "outside-family-folder"
  | "unknown-folder"
  | "family-not-defined"
  | "family-missing"
  | "family-mismatch"
  | "base-tag-missing"
  | "unapproved-tag"
  | "too-many-tags";

type EvidenceFindingKind =
  | "fact-without-link"
  | "too-many-relationship-claims"
  | "relationship-claim-without-date"
  | "relationship-claim-without-provenance-label"
  | "relationship-claim-without-link"
  | "assessment-wording"
  | "evidence-without-link";

export type FindingKind = FamilyFindingKind | EvidenceFindingKind;

export type Finding = {
  readonly path: string;
  readonly kind: FindingKind;
  readonly detail: string;
};

export const familyFindingKinds: ReadonlySet<FindingKind> = new Set([
  "outside-family-folder",
  "unknown-folder",
  "family-not-defined",
  "family-missing",
  "family-mismatch",
  "base-tag-missing",
  "unapproved-tag",
  "too-many-tags",
]);

export const evidenceFindingKinds: ReadonlySet<FindingKind> = new Set([
  "fact-without-link",
  "too-many-relationship-claims",
  "relationship-claim-without-date",
  "relationship-claim-without-provenance-label",
  "relationship-claim-without-link",
  "assessment-wording",
  "evidence-without-link",
]);

const link = /\]\([^)]+\)|\[\[[^\]]+\]\]/;
const guarded = ["context", "facts", "current relationship context"];

function unknownFolder(
  note: Note,
  folder: string,
  table: FamilyTable,
): Finding {
  const pending = table.renames.find(
    (rename) => rename.kind === "folder" && rename.from === folder,
  );
  return {
    path: note.path,
    kind: "unknown-folder",
    detail:
      pending === undefined
        ? `${folder} is not a family folder`
        : `${folder} is renamed to ${pending.to}`,
  };
}

function familyFindings(
  note: Note,
  folder: string,
  table: FamilyTable,
): Finding[] {
  if (table.familyFreeFolders.includes(folder)) return [];
  const defined = table.families.find((family) => family.folder === folder);
  const expected = defined?.family ?? table.reservedFamilies[folder];
  if (expected === undefined) return [unknownFolder(note, folder, table)];
  const findings: Finding[] = [];
  if (defined === undefined)
    findings.push({
      path: note.path,
      kind: "family-not-defined",
      detail: `${expected} is a reserved family: the family table defines no family template for it`,
    });
  if (note.family === null)
    findings.push({
      path: note.path,
      kind: "family-missing",
      detail: `expected family ${expected}`,
    });
  else if (note.family !== expected)
    findings.push({
      path: note.path,
      kind: "family-mismatch",
      detail: `found ${note.family}, expected ${expected}`,
    });
  return findings;
}

function tagFindings(note: Note, table: FamilyTable): Finding[] {
  const discovery = note.tags.filter((tag) => tag !== table.baseTag);
  const findings: Finding[] = discovery
    .filter((tag) => !table.discoveryTags.includes(tag))
    .map((tag) => ({
      path: note.path,
      kind: "unapproved-tag",
      detail: `${tag} is not in the tag list`,
    }));
  if (!note.tags.includes(table.baseTag))
    findings.push({
      path: note.path,
      kind: "base-tag-missing",
      detail: `expected the tag ${table.baseTag}`,
    });
  if (discovery.length > table.discoveryTagLimit)
    findings.push({
      path: note.path,
      kind: "too-many-tags",
      detail: `${discovery.length} discovery tags, limit ${table.discoveryTagLimit}`,
    });
  return findings;
}

function folderAndTagFindings(
  note: Note,
  folder: string | null,
  table: FamilyTable,
): Finding[] {
  if (folder !== null)
    return [
      ...familyFindings(note, folder, table),
      ...tagFindings(note, table),
    ];
  return note.family === null
    ? []
    : [
        {
          path: note.path,
          kind: "outside-family-folder",
          detail: `family ${note.family} sits directly under wiki/`,
        },
      ];
}

function bullets(section: string | undefined): string[] {
  return (section ?? "")
    .split("\n")
    .filter((line) => /^\s*[-*+]\s+/.test(line));
}

function dated(claim: string): boolean {
  const date = /as of (\d{4}-\d{2}-\d{2})/i.exec(claim)?.[1];
  return isoDate(date) !== null;
}

function labelCount(claim: string, table: FamilyTable): number {
  const plain = claim.replaceAll("\u2019", "'");
  return table.provenanceLabels.reduce(
    (count, label) => count + plain.split(label).length - 1,
    0,
  );
}

function relationshipClaimFindings(
  note: Note,
  claims: readonly string[],
  table: FamilyTable,
): Finding[] {
  const finding = (kind: EvidenceFindingKind, claim: string): Finding => ({
    path: note.path,
    kind,
    detail: claim.trim().slice(0, 60),
  });
  const perClaim = claims.flatMap((claim) => [
    ...(dated(claim)
      ? []
      : [finding("relationship-claim-without-date", claim)]),
    ...(labelCount(claim, table) === 1
      ? []
      : [finding("relationship-claim-without-provenance-label", claim)]),
    ...(link.test(claim)
      ? []
      : [finding("relationship-claim-without-link", claim)]),
  ]);
  const over: Finding[] =
    claims.length > table.relationshipClaimLimit
      ? [
          {
            path: note.path,
            kind: "too-many-relationship-claims",
            detail: `${claims.length} claims, limit ${table.relationshipClaimLimit}`,
          },
        ]
      : [];
  return [...over, ...perClaim];
}

function wordingFindings(
  note: Note,
  sections: ReadonlyMap<string, string>,
  table: FamilyTable,
): Finding[] {
  if (table.assessmentWords.length === 0) return [];
  const wording = new RegExp(`\\b(${table.assessmentWords.join("|")})\\b`, "i");
  return guarded.flatMap((name) =>
    (sections.get(name) ?? "")
      .split("\n")
      .filter((line) => wording.test(line))
      .map(
        (line): Finding => ({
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
): Finding[] {
  const defined = table.families.some(
    (family) => family.family === note.family || family.folder === folder,
  );
  if ((!defined && evidence === undefined) || link.test(evidence ?? ""))
    return [];
  const detail =
    evidence === undefined
      ? "no Evidence section"
      : "the Evidence section holds no link";
  return [{ path: note.path, kind: "evidence-without-link", detail }];
}

function recordEvidenceFindings(
  note: Note,
  folder: string | null,
  table: FamilyTable,
): Finding[] {
  const sections = sectionsOf(note);
  const factLines = bullets(sections.get("facts"))
    .filter((line) => !link.test(line))
    .map(
      (line): Finding => ({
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
      table,
    ),
    ...wordingFindings(note, sections, table),
    ...evidenceFindings(note, sections.get("evidence"), folder, table),
  ];
}

export function checkRecord(note: Note, table: FamilyTable): Finding[] {
  const folder = folderOf(note.path);
  if (folder === table.unfiledFolder) return [];
  return [
    ...folderAndTagFindings(note, folder, table),
    ...recordEvidenceFindings(note, folder, table),
  ];
}
