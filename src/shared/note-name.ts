import { posix } from "node:path";
import type { FamilyTable } from "../families/rules.ts";
import { decodeEntities, inertMarkup } from "./html-markup.ts";
import { bodyOf, folderOf, parseHeader } from "./markdown-files.ts";
import type { Note } from "./markdown-files.ts";

const inertPattern = new RegExp(inertMarkup.join("|"), "g");

export function headingAnchorsOf(markdown: string): ReadonlySet<string> {
  const { body } = parseHeader(markdown);
  const html = Bun.markdown
    .html(body, { headings: { ids: true } })
    .replace(inertPattern, "");
  const anchors = new Set<string>();
  for (const match of html.matchAll(/<h[1-6]\b([^>]*)>/gi)) {
    const idMatch = /\bid="([^"]+)"/i.exec(match[1] ?? "");
    if (idMatch?.[1]) {
      anchors.add(decodeEntities(idMatch[1]));
    }
  }
  return anchors;
}

export type ExpectedNotePath =
  | {
      readonly kind: "path";
      readonly slug: string;
      readonly baseName: string;
      readonly folder: string;
      readonly path: string;
    }
  | {
      readonly kind: "empty-title";
    };

export function slugFromTitle(title: string): string | null {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? null : slug;
}

export function firstHeading(body: string): string | null {
  const html = Bun.markdown.html(body).replace(inertPattern, "");
  const match = /<h1(?:\s[^>]*)?>([\s\S]*?)<\/h1>/i.exec(html);
  if (match === null) return null;
  const heading = decodeEntities(
    (match[1] ?? "").replace(/<[^>]+>/g, ""),
  ).trim();
  return heading === "" ? null : heading;
}

export function noteTitle(note: Note): string | null {
  return note.title ?? firstHeading(bodyOf(note));
}

function folderForFamily(
  familyName: string | null,
  currentPath: string | null,
  table: FamilyTable,
): string {
  if (currentPath !== null) {
    const currentFolder = folderOf(currentPath);
    if (
      currentFolder !== null &&
      currentFolder !== table.unfiledFolder &&
      table.familyFreeFolders.includes(currentFolder)
    ) {
      return currentFolder;
    }
  }
  if (familyName !== null) {
    const defined = table.families.find((item) => item.family === familyName);
    if (defined !== undefined) return defined.folder;
    const reserved = Object.entries(table.reservedFamilies).find(
      ([, name]) => name === familyName,
    );
    if (reserved !== undefined) return reserved[0];
  }
  if (currentPath === null) return "wiki/";
  const dir = posix.dirname(currentPath);
  return dir === "." ? "" : `${dir}/`;
}

export function expectedNotePath(
  familyName: string | null,
  title: string | null,
  currentPath: string | null,
  table: FamilyTable,
): ExpectedNotePath {
  if (title === null) return { kind: "empty-title" };
  const slug = slugFromTitle(title);
  if (slug === null) return { kind: "empty-title" };
  const baseName = `${slug}.md`;
  const folder = folderForFamily(familyName, currentPath, table);
  return {
    kind: "path",
    slug,
    baseName,
    folder,
    path: `${folder}${baseName}`,
  };
}

export type NoteNameFinding = {
  readonly path: string;
  readonly kind:
    | "name-mismatch"
    | "created-missing"
    | "shared-note-name"
    | "replaced-by-unresolved";
  readonly detail: string;
};

export function noteNameFindings(
  note: Note,
  folder: string | null,
  table: FamilyTable,
): NoteNameFinding[] {
  if (folder === null && note.family === null) return [];
  const expected = expectedNotePath(
    note.family,
    noteTitle(note),
    note.path,
    table,
  );
  if (expected.kind === "empty-title") {
    return [
      {
        path: note.path,
        kind: "name-mismatch",
        detail:
          "the title gives no name; retitle it with ASCII letters or digits",
      },
    ];
  }
  const actualBaseName = posix.basename(note.path);
  if (actualBaseName === expected.baseName) return [];
  return [
    {
      path: note.path,
      kind: "name-mismatch",
      detail: `expected ${expected.baseName}`,
    },
  ];
}

export function researchCreatedFindings(
  note: Note,
  familyName: string | undefined,
): NoteNameFinding[] {
  if (familyName !== "research" || note.created !== null) return [];
  return [
    {
      path: note.path,
      kind: "created-missing",
      detail: "research note has no ISO created date (YYYY-MM-DD)",
    },
  ];
}

function isResearchNote(note: Note, table: FamilyTable): boolean {
  if (note.family === "research") return true;
  if (note.family !== null) return false;
  const folder = folderOf(note.path);
  return (
    folder !== null &&
    table.families.some(
      (item) => item.family === "research" && item.folder === folder,
    )
  );
}

function sharedNameFindings(filed: readonly Note[]): NoteNameFinding[] {
  const byBaseName = new Map<string, string[]>();
  for (const note of filed) {
    const baseName = posix.basename(note.path);
    const paths = byBaseName.get(baseName) ?? [];
    paths.push(note.path);
    byBaseName.set(baseName, paths);
  }
  return [...byBaseName.entries()]
    .filter(([, paths]) => paths.length > 1)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([baseName, paths]): NoteNameFinding => {
      const sorted = [...paths].sort();
      return {
        path: sorted[0] ?? "",
        kind: "shared-note-name",
        detail: `shared note name ${baseName}: ${sorted.join(", ")}`,
      };
    });
}

function checkReplacedBy(
  note: Note,
  researchByBaseName: ReadonlyMap<string, readonly Note[]>,
): NoteNameFinding | null {
  if (note.replacedBy === null) return null;
  const target = (researchByBaseName.get(note.replacedBy) ?? []).find(
    (candidate) => candidate.path !== note.path,
  );
  if (target === undefined) {
    return {
      path: note.path,
      kind: "replaced-by-unresolved",
      detail: `replaced_by "${note.replacedBy}" names no research note`,
    };
  }
  const earlier =
    target.created === null ||
    (note.created !== null && target.created < note.created);
  if (!earlier) return null;
  return {
    path: note.path,
    kind: "replaced-by-unresolved",
    detail: `replaced_by "${note.replacedBy}" has created ${target.created ?? "missing"}, earlier than ${note.created ?? "unknown"}`,
  };
}

export function crossRecordNameFindings(
  notes: readonly Note[],
  table: FamilyTable,
): NoteNameFinding[] {
  const filed = notes.filter(
    (note) => folderOf(note.path) !== table.unfiledFolder,
  );
  const researchByBaseName = new Map<string, Note[]>();
  for (const note of filed) {
    if (!isResearchNote(note, table)) continue;
    const baseName = posix.basename(note.path);
    const list = researchByBaseName.get(baseName) ?? [];
    list.push(note);
    researchByBaseName.set(baseName, list);
  }
  const replacedBy = filed.flatMap((note) => {
    const finding = checkReplacedBy(note, researchByBaseName);
    return finding === null ? [] : [finding];
  });
  return [...sharedNameFindings(filed), ...replacedBy];
}
