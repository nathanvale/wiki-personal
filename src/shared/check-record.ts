import { familyTable } from "../family/rules.ts";
import type { Family, FamilyTable } from "../family/rules.ts";
import { isoDate } from "./ledgers.ts";
import {
  bodyOf,
  folderOf,
  rawSectionsOf,
  readRecords,
  sectionsOf,
} from "agent-wiki-core/shared/markdown-files";
import type { Note } from "agent-wiki-core/shared/markdown-files";
import { emailMatches, phoneMatches } from "./contact-rule.ts";
import { absoluteLinkTargets } from "./link-targets.ts";
import {
  createdFindings,
  crossRecordNameFindings,
  noteNameFindings,
} from "./note-name.ts";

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

type RecordRuleFindingKind =
  | "summary-missing"
  | "summary-too-long"
  | "person-title-incomplete"
  | "required-section-empty"
  | "phone-in-body"
  | "email-in-body"
  | "absolute-link"
  | "name-mismatch"
  | "created-missing"
  | "shared-note-name"
  | "replaced-by-unresolved";

export type FindingKind =
  | FamilyFindingKind
  | EvidenceFindingKind
  | RecordRuleFindingKind;

export type Finding = {
  readonly path: string;
  readonly kind: FindingKind;
  readonly detail: string;
};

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
const nameWord = /^(?=.*\p{L})[\p{L}\p{M}'\u2019.-]+$/u;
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

function bulletLines(section: string | undefined): string[] {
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

function recordEvidenceFindings(
  note: Note,
  folder: string | null,
  table: FamilyTable,
): Finding[] {
  const sections = sectionsOf(note);
  const factLines = bulletLines(sections.get("facts"))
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
      bulletLines(sections.get("current relationship context")),
      table,
    ),
    ...wordingFindings(note, sections, table),
    ...evidenceFindings(note, sections.get("evidence"), folder, table),
  ];
}

function summaryFindings(
  note: Note,
  folder: string | null,
  table: FamilyTable,
): Finding[] {
  if (folder === null && note.family === null) return [];
  if (note.summary === null)
    return [
      {
        path: note.path,
        kind: "summary-missing",
        detail: `expected a summary of at most ${table.summaryMaxLength} characters`,
      },
    ];
  const length = note.summary.trim().length;
  return length > table.summaryMaxLength
    ? [
        {
          path: note.path,
          kind: "summary-too-long",
          detail: `${length} characters, limit ${table.summaryMaxLength}`,
        },
      ]
    : [];
}

function isFullPersonName(title: string | null): boolean {
  if (title === null) return false;
  const words = title.trim().split(/\s+/);
  return words.length >= 2 && words.every((word) => nameWord.test(word));
}

function personTitleFindings(
  note: Note,
  family: Family | undefined,
): Finding[] {
  if (family?.family !== "person") return [];
  if (isFullPersonName(note.title)) return [];
  const detail =
    note.title === null
      ? "person title is missing; expected first and last name"
      : `person title "${note.title}" needs first and last name`;
  return [{ path: note.path, kind: "person-title-incomplete", detail }];
}

function requiredSectionFindings(
  note: Note,
  family: Family | undefined,
): Finding[] {
  if (family === undefined) return [];
  const sections = rawSectionsOf(note);
  return family.headings
    .filter((heading) => !heading.optional)
    .flatMap((heading): Finding[] => {
      const content = sections.get(heading.name.toLowerCase());
      const meaningful = (content ?? "").replace(/<!--[\s\S]*?-->/g, "").trim();
      if (meaningful !== "") return [];
      const detail =
        content === undefined
          ? `required section "${heading.name}" is missing`
          : `required section "${heading.name}" holds nothing beyond its hint comment`;
      return [{ path: note.path, kind: "required-section-empty", detail }];
    });
}

function contactBodyFindings(
  note: Note,
  family: Family | undefined,
  table: FamilyTable,
): Finding[] {
  if (family === undefined || !table.contactFamilies.includes(family.family))
    return [];
  const body = bodyOf(note);
  const phones = phoneMatches(body).map(
    (phone): Finding => ({
      path: note.path,
      kind: "phone-in-body",
      detail: `phone number in body: ${phone}`,
    }),
  );
  const emails = emailMatches(body).map(
    (email): Finding => ({
      path: note.path,
      kind: "email-in-body",
      detail: `email address in body: ${email}`,
    }),
  );
  return [...phones, ...emails];
}

function absoluteLinkFindings(note: Note): Finding[] {
  const folder = note.path.slice(0, note.path.lastIndexOf("/") + 1);
  return absoluteLinkTargets(bodyOf(note)).map((target) => ({
    path: note.path,
    kind: "absolute-link",
    detail: `${target} is not a relative link; cite it with a path relative to ${folder}`,
  }));
}

export function checkRecord(note: Note, table: FamilyTable): Finding[] {
  const folder = folderOf(note.path);
  if (folder === table.unfiledFolder)
    return recordEvidenceFindings(note, folder, table);
  const family = effectiveFamily(note, folder, table);
  return [
    ...folderAndTagFindings(note, folder, table),
    ...recordEvidenceFindings(note, folder, table),
    ...summaryFindings(note, folder, table),
    ...personTitleFindings(note, family),
    ...requiredSectionFindings(note, family),
    ...contactBodyFindings(note, family, table),
    ...absoluteLinkFindings(note),
    ...noteNameFindings(note, folder, table),
    ...createdFindings(note),
  ];
}

export function recordFindings(
  wikiRoot: string,
  include: (kind: FindingKind) => boolean,
): { readonly notes: number; readonly findings: readonly Finding[] } {
  const notes = readRecords(wikiRoot);
  const perRecord = notes.flatMap((note) =>
    checkRecord(note, familyTable).filter((finding) => include(finding.kind)),
  );
  const crossRecord = crossRecordNameFindings(notes, familyTable).filter(
    (finding) => include(finding.kind),
  );
  return { notes: notes.length, findings: [...perRecord, ...crossRecord] };
}
