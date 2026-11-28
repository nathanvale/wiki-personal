import { basename } from "node:path";
import type { FamilyTable } from "agent-wiki-core/family";
import { requireUnfiledFolder } from "../shared/unfiled-folder.ts";
import { contactSourcesOf } from "../shared/contact-note-sources.ts";
import { parseHeader, readFolderNotes } from "agent-wiki-core/notes";
import type { Note } from "agent-wiki-core/notes";
import type { Gog, GogRefusal } from "./gog.ts";
import {
  contactSourceOf,
  googleResourceOf,
  groupWithoutSource,
  groupWithSource,
  searchQuery,
} from "./rules.ts";
import type { ContactName, SourceGroup } from "./rules.ts";

type PersonNote = { readonly path: string; readonly title: string };

type SourceRow = PersonNote & {
  readonly contactSource: string;
  readonly googleName: string | null;
};

type Contact = { readonly contactSource: string; readonly name: string };

type NoteRows = {
  readonly withSource: readonly (SourceRow & { group: SourceGroup })[];
  readonly attach: readonly (PersonNote & { contact: Contact })[];
  readonly ask: readonly (PersonNote & { candidates: readonly Contact[] })[];
  readonly none: readonly PersonNote[];
};

export type ContactCheck = {
  readonly client: string;
  readonly notesChecked: number;
  readonly counts: Readonly<
    Record<SourceGroup | "attach" | "ask" | "none", number>
  >;
  readonly agree: readonly SourceRow[];
  readonly partly: readonly SourceRow[];
  readonly stale: readonly SourceRow[];
  readonly differs: readonly SourceRow[];
  readonly attach: NoteRows["attach"];
  readonly ask: NoteRows["ask"];
  readonly none: NoteRows["none"];
};

const emptyRows: NoteRows = { withSource: [], attach: [], ask: [], none: [] };

const lookupsAtOnce = 4;

function isPersonCard(note: Note): boolean {
  return parseHeader(note.text).properties["type"] === "person";
}

export function personNotes(
  wikiRoot: string,
  table: FamilyTable,
):
  | { readonly ok: true; readonly notes: Note[] }
  | { readonly ok: false; readonly message: string } {
  const unfiled = requireUnfiledFolder(table);
  if (!unfiled.ok) return unfiled;
  return {
    ok: true,
    notes: [
      ...readFolderNotes(wikiRoot, "wiki/people"),
      ...readFolderNotes(wikiRoot, unfiled.folder).filter(isPersonCard),
    ],
  };
}

const asContact = (contact: ContactName): Contact => ({
  contactSource: contactSourceOf(contact.id),
  name: contact.name,
});

type Lookup =
  | { readonly ok: true; readonly rows: NoteRows }
  | { readonly ok: false; readonly refusal: GogRefusal };

async function sourceRows(
  gog: Gog,
  person: PersonNote,
  resources: readonly string[],
): Promise<Lookup> {
  const rows = [];
  for (const resource of resources) {
    const answer = await gog.get(resource);
    if (!answer.ok) return answer;
    rows.push({
      ...person,
      contactSource: contactSourceOf(resource),
      googleName: answer.value,
      group: groupWithSource(person.title, answer.value),
    });
  }
  return { ok: true, rows: { ...emptyRows, withSource: rows } };
}

async function searchRows(gog: Gog, person: PersonNote): Promise<Lookup> {
  const query = searchQuery(person.title);
  const searched = query === null ? null : await gog.search(query);
  if (searched !== null && !searched.ok) return searched;
  const found = searched?.value ?? [];
  const answer = groupWithoutSource(person.title, found);
  if (answer.group === "attach")
    return {
      ok: true,
      rows: {
        ...emptyRows,
        attach: [{ ...person, contact: asContact(answer.contact) }],
      },
    };
  if (answer.group === "ask")
    return {
      ok: true,
      rows: {
        ...emptyRows,
        ask: [{ ...person, candidates: answer.candidates.map(asContact) }],
      },
    };
  return { ok: true, rows: { ...emptyRows, none: [person] } };
}

function lookUp(gog: Gog, note: Note): Promise<Lookup> {
  const person = {
    path: note.path,
    title: note.title ?? basename(note.path, ".md"),
  };
  const resources = contactSourcesOf(note).flatMap((source) => {
    const resource = googleResourceOf(source);
    return resource === null ? [] : [resource];
  });
  return resources.length > 0
    ? sourceRows(gog, person, resources)
    : searchRows(gog, person);
}

async function lookUpAll(gog: Gog, notes: readonly Note[]): Promise<Lookup[]> {
  const answers: Lookup[] = [];
  let next = 0;
  let refused = false;
  const worker = async () => {
    while (!refused && next < notes.length) {
      const index = next;
      next += 1;
      const note = notes[index];
      if (note === undefined) return;
      const answer = await lookUp(gog, note);
      answers[index] = answer;
      if (!answer.ok) refused = true;
    }
  };
  await Promise.all(Array.from({ length: lookupsAtOnce }, worker));
  return answers;
}

function bySource(rows: NoteRows["withSource"], group: SourceGroup) {
  return rows
    .filter((row) => row.group === group)
    .map(({ path, title, contactSource, googleName }) => ({
      path,
      title,
      contactSource,
      googleName,
    }));
}

export async function contactCheck(
  gog: Gog,
  client: string,
  notes: readonly Note[],
): Promise<
  | { readonly ok: true; readonly check: ContactCheck }
  | { readonly ok: false; readonly refusal: GogRefusal }
> {
  const answers = await lookUpAll(gog, notes);
  const refusal = answers.find((answer) => answer?.ok === false);
  if (refusal !== undefined && !refusal.ok) return refusal;
  const rows = answers.flatMap((answer) => (answer?.ok ? [answer.rows] : []));
  const withSource = rows.flatMap((row) => row.withSource);
  const groups = {
    agree: bySource(withSource, "agree"),
    partly: bySource(withSource, "partly"),
    stale: bySource(withSource, "stale"),
    differs: bySource(withSource, "differs"),
    attach: rows.flatMap((row) => row.attach),
    ask: rows.flatMap((row) => row.ask),
    none: rows.flatMap((row) => row.none),
  };
  return {
    ok: true,
    check: {
      client,
      notesChecked: notes.length,
      counts: {
        agree: groups.agree.length,
        partly: groups.partly.length,
        stale: groups.stale.length,
        differs: groups.differs.length,
        attach: groups.attach.length,
        ask: groups.ask.length,
        none: groups.none.length,
      },
      ...groups,
    },
  };
}
