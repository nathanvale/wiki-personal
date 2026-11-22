import {
  baseTag,
  discoveryTagLimit,
  discoveryTags,
  families,
  renames,
  familyFreeFolders,
  unfiledFolder,
  reservedFamilies,
} from "./family-table.ts";
import { folderOf } from "../wiki/markdown-files.ts";
import type { Note } from "../wiki/markdown-files.ts";

export type FamilyFinding = {
  readonly path: string;
  readonly kind:
    | "outside-family-folder"
    | "unknown-folder"
    | "family-not-defined"
    | "family-missing"
    | "family-mismatch"
    | "base-tag-missing"
    | "unapproved-tag"
    | "too-many-tags";
  readonly detail: string;
};

function unknownFolder(note: Note, folder: string): FamilyFinding {
  const pending = renames.find(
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

function familyFindings(note: Note, folder: string): FamilyFinding[] {
  if (familyFreeFolders.includes(folder)) return [];
  const defined = families.find((family) => family.folder === folder);
  const expected = defined?.family ?? reservedFamilies[folder];
  if (expected === undefined) return [unknownFolder(note, folder)];
  const findings: FamilyFinding[] = [];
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

function tagFindings(note: Note): FamilyFinding[] {
  const discovery = note.tags.filter((tag) => tag !== baseTag);
  const findings: FamilyFinding[] = discovery
    .filter((tag) => !discoveryTags.includes(tag))
    .map((tag) => ({
      path: note.path,
      kind: "unapproved-tag",
      detail: `${tag} is not in the tag list`,
    }));
  if (!note.tags.includes(baseTag))
    findings.push({
      path: note.path,
      kind: "base-tag-missing",
      detail: `expected the tag ${baseTag}`,
    });
  if (discovery.length > discoveryTagLimit)
    findings.push({
      path: note.path,
      kind: "too-many-tags",
      detail: `${discovery.length} discovery tags, limit ${discoveryTagLimit}`,
    });
  return findings;
}

function noteFindings(note: Note): FamilyFinding[] {
  const folder = folderOf(note.path);
  if (folder === unfiledFolder) return [];
  if (folder !== null)
    return [...familyFindings(note, folder), ...tagFindings(note)];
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

export function checkFamilies(records: readonly Note[]): {
  notes: number;
  findings: FamilyFinding[];
} {
  return { notes: records.length, findings: records.flatMap(noteFindings) };
}
