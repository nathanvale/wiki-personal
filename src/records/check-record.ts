import type { Family, FamilyTable } from "../families/family-table.ts";
import { isoDate } from "../wiki/ledgers.ts";
import {
  bodyOf,
  folderOf,
  rawSectionsOf,
  sectionsOf,
} from "../wiki/markdown-files.ts";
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

type RecordRuleFindingKind =
  | "summary-missing"
  | "summary-too-long"
  | "person-title-incomplete"
  | "required-section-empty"
  | "phone-in-body"
  | "email-in-body";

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
const emailPattern =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.([A-Za-z]{2,})(?![A-Za-z0-9_-])/g;
const nonEmailExtensions = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "pdf",
  "md",
  "txt",
  "json",
  "ts",
  "js",
  "css",
  "html",
]);
const phonePatterns: readonly RegExp[] = [
  /(?<![A-Za-z0-9+])\+[1-9](?:[ \t().-]*\d){7,14}(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9-])00(?:11)?[ .-][1-9](?:[ .-]*\d){7,14}(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9-])04\d{2}(?:[ .-]\d{3}[ .-]\d{3}|[ .-]\d{2}[ .-]\d{2}[ .-]\d{2}|\d{6})(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9-])04(?:(?: ?\d){8}|(?:-?\d){8}|(?:\.?\d){8})(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9-])04(?:[ .-]\d{4}[ .-]\d{4}|(?:[ .-]\d{2}){4})(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9-])(?:\(0[23478]\)[ .-]?|0[2378][ .-]?)\d{4}[ .-]?\d{4}(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9-])1[38]00(?:[ .-]\d{3}[ .-]\d{3}|\d{6})(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9-])07\d{3}[ .-]?\d{6}(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9])\([2-9]\d{2}\)[ .-]?\d{3}[ .-]\d{4}(?![A-Za-z0-9])/g,
  /(?<![A-Za-z0-9.-])[2-9]\d{2}([-.])\d{3}\1\d{4}(?![A-Za-z0-9.-])/g,
];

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
  const defined = effectiveFamily(note, folder, table) !== undefined;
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

type Span = {
  readonly start: number;
  readonly end: number;
  readonly text: string;
};

const contactSourceToken =
  /\b(?<![A-Za-z0-9-])google:(?:people\/c\d+|\d+)(?![A-Za-z0-9@])/gi;

function singleSpaced(text: string): string {
  return text.replace(/[\p{Zs}\t]+/gu, " ");
}

function blankTokens(text: string, pattern: RegExp): string {
  return text.replace(pattern, (token) => " ".repeat(token.length));
}

function phoneMatches(body: string): string[] {
  const cleaned = blankTokens(
    blankTokens(singleSpaced(body), /https?:\/\/[^\s)]+/g),
    contactSourceToken,
  );
  const raw: Span[] = [];
  for (const pattern of phonePatterns) {
    for (const match of cleaned.matchAll(pattern)) {
      const text = match[0];
      const start = match.index;
      if (
        text.startsWith("+") &&
        (/--|\.\./.test(text) ||
          (/\(\d*\)/.test(text) === false && /[()]/.test(text)))
      )
        continue;
      raw.push({ start, end: start + text.length, text });
    }
  }
  raw.sort((left, right) => left.start - right.start || right.end - left.end);
  const kept: Span[] = [];
  for (const span of raw) {
    const previous = kept.at(-1);
    if (previous === undefined || span.start >= previous.end) kept.push(span);
  }
  return kept.map((span) => span.text);
}

function emailMatches(body: string): string[] {
  const cleaned = blankTokens(body, contactSourceToken);
  const found: string[] = [];
  for (const match of cleaned.matchAll(emailPattern)) {
    const tld = (match[1] ?? "").toLowerCase();
    if (!nonEmailExtensions.has(tld)) found.push(match[0]);
  }
  return found;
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
  ];
}
