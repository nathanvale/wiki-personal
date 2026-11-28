import type { FamilyTable } from "agent-wiki-core/family";
import { requireUnfiledFolder } from "../shared/unfiled-folder.ts";
import { contactSourcesOf } from "../shared/contact-note-sources.ts";
import type { Ledgers, Source } from "../shared/ledgers.ts";
import { normalized } from "agent-wiki-core/notes";
import type { Note } from "agent-wiki-core/notes";

export type MatchedOn =
  | "source"
  | "contact-source"
  | "record-id"
  | "title"
  | "alias"
  | "partial-name";
export type Match = {
  readonly path: string;
  readonly matchedOn: readonly MatchedOn[];
};
export type Found = {
  readonly query: string;
  readonly answer: "none" | "one" | "several";
  readonly matches: readonly Match[];
  readonly missingNotes: readonly string[];
  readonly sourceLedger: "read" | "missing" | "invalid";
};

type Hit = readonly [path: string, on: MatchedOn];

function names(source: Source, query: string): boolean {
  return (
    source.locator === query ||
    source.locator === `gmail-message:${query}` ||
    source.fingerprint === query
  );
}

function exactHits(note: Note, query: string, wanted: string): Hit[] {
  const hits: Hit[] = [];
  if (note.recordId === query) hits.push([note.path, "record-id"]);
  if (contactSourcesOf(note).includes(query))
    hits.push([note.path, "contact-source"]);
  if (note.title !== null && normalized(note.title) === wanted)
    hits.push([note.path, "title"]);
  if (note.aliases.some((alias) => normalized(alias) === wanted))
    hits.push([note.path, "alias"]);
  return hits;
}

function partialHits(notes: readonly Note[], wanted: string): Hit[] {
  return notes
    .filter((note) =>
      [note.title ?? "", ...note.aliases].some((name) =>
        normalized(name).includes(wanted),
      ),
    )
    .map((note) => [note.path, "partial-name"]);
}

function answerOf(matches: number): Found["answer"] {
  if (matches === 0) return "none";
  return matches === 1 ? "one" : "several";
}

export function findMatches(
  notes: readonly Note[],
  ledgers: Ledgers,
  query: string,
  table: FamilyTable,
  filedOnly = false,
):
  | { readonly ok: true; readonly found: Found }
  | { readonly ok: false; readonly message: string } {
  const unfiled = requireUnfiledFolder(table);
  if (!unfiled.ok) return unfiled;
  const asTyped = query.trim();
  const wanted = normalized(query);
  const inScope = (path: string) =>
    !filedOnly || !path.startsWith(unfiled.folder);
  const candidates = notes.filter((note) => inScope(note.path));
  const existing = new Set(candidates.map((note) => note.path));
  const listed =
    ledgers.status === "read"
      ? ledgers.sources
          .filter((source) => names(source, asTyped))
          .flatMap((source) => source.notePaths)
          .filter(inScope)
      : [];
  const exact: Hit[] = [
    ...listed
      .filter((path) => existing.has(path))
      .map((path): Hit => [path, "source"]),
    ...(wanted === ""
      ? []
      : candidates.flatMap((note) => exactHits(note, asTyped, wanted))),
  ];
  const hits =
    exact.length > 0 || wanted === "" ? exact : partialHits(candidates, wanted);
  const paths = [...new Set(hits.map(([path]) => path))].sort();
  return {
    ok: true,
    found: {
      query,
      answer: answerOf(paths.length),
      matches: paths.map((path) => ({
        path,
        matchedOn: [
          ...new Set(hits.filter(([hit]) => hit === path).map(([, on]) => on)),
        ],
      })),
      missingNotes: [
        ...new Set(listed.filter((path) => !existing.has(path))),
      ].sort(),
      sourceLedger: ledgers.status,
    },
  };
}
