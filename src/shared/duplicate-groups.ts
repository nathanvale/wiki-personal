import { contactSourcesOf } from "./contact-note-sources.ts";
import { folderOf, normalized } from "agent-wiki-core/shared/markdown-files";
import type { Note } from "agent-wiki-core/shared/markdown-files";

export type DuplicateGroup = {
  readonly kind: "record-id" | "contact-source" | "title" | "alias";
  readonly family: string | null;
  readonly value: string;
  readonly paths: readonly string[];
};

type Name = {
  readonly group: string;
  readonly family: string | null;
  readonly name: string;
  readonly path: string;
  readonly isTitle: boolean;
};

function shared<Item>(
  items: readonly Item[],
  key: (item: Item) => string,
): Item[][] {
  return [...Map.groupBy(items, key).values()].filter(
    (group) => group.length > 1,
  );
}

function namesOf(note: Note): Name[] {
  const title = note.title === null ? null : normalized(note.title);
  const own = new Set([
    ...(title === null ? [] : [title]),
    ...note.aliases.map(normalized),
  ]);
  const group = note.family ?? folderOf(note.path) ?? note.path;
  return [...own].map((name) => ({
    group,
    family: note.family,
    name,
    path: note.path,
    isTitle: name === title,
  }));
}

function recordIdDuplicates(notes: readonly Note[]): DuplicateGroup[] {
  const withId = notes.filter((note) => note.recordId !== null);
  return shared(withId, (note) => note.recordId ?? "").map((group) => ({
    kind: "record-id",
    family: null,
    value: group[0]?.recordId ?? "",
    paths: group.map((note) => note.path).sort(),
  }));
}

function contactSourceDuplicates(notes: readonly Note[]): DuplicateGroup[] {
  const claims = notes.flatMap((note) =>
    [...new Set(contactSourcesOf(note))].map((source) => ({
      source,
      path: note.path,
    })),
  );
  return shared(claims, (claim) => claim.source).map((group) => ({
    kind: "contact-source",
    family: null,
    value: group[0]?.source ?? "",
    paths: group.map((claim) => claim.path).sort(),
  }));
}

function nameDuplicates(notes: readonly Note[]): DuplicateGroup[] {
  return shared(
    notes.flatMap(namesOf),
    (name) => `${name.group}\n${name.name}`,
  ).map((group) => ({
    kind: group.every((name) => name.isTitle) ? "title" : "alias",
    family: group[0]?.family ?? null,
    value: group[0]?.name ?? "",
    paths: group.map((name) => name.path).sort(),
  }));
}

export function findDuplicates(notes: readonly Note[]): {
  notes: number;
  duplicates: DuplicateGroup[];
} {
  return {
    notes: notes.length,
    duplicates: [
      ...recordIdDuplicates(notes),
      ...contactSourceDuplicates(notes),
      ...nameDuplicates(notes),
    ],
  };
}
