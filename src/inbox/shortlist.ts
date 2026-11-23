import { normalized, parseHeader } from "../wiki/markdown-files.ts";
import type { Note } from "../wiki/markdown-files.ts";

type Name = {
  readonly mention: string;
  readonly matchedOn: "title" | "alias";
  readonly pattern: RegExp;
};

function namePattern(mention: string, matchedOn: Name["matchedOn"]): Name {
  const literal = RegExp.escape(normalized(mention));
  return {
    mention,
    matchedOn,
    pattern: new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}_])${literal}(?![\\p{L}\\p{M}\\p{N}_])`,
      "u",
    ),
  };
}

function personNames(people: readonly Note[]) {
  return people.flatMap((person) => {
    if (
      person.title === null ||
      (person.family !== null && person.family !== "person")
    )
      return [];
    return [
      {
        name: person.title,
        path: person.path,
        names: [
          namePattern(person.title, "title"),
          ...person.aliases.map((alias) => namePattern(alias, "alias")),
        ],
      },
    ];
  });
}

function reviewNote(note: Note, people: ReturnType<typeof personNames>) {
  const text = [note.title ?? "", parseHeader(note.text).body]
    .map(normalized)
    .join("\n");
  const candidates = people.flatMap(({ name, path, names }) => {
    const match = names.find(({ pattern }) => pattern.test(text));
    return match === undefined
      ? []
      : [{ name, path, mention: match.mention, matchedOn: match.matchedOn }];
  });
  return { path: note.path, title: note.title, candidates };
}

export function inboxShortlist(
  inbox: readonly Note[],
  filedPeople: readonly Note[],
) {
  const people = personNames(filedPeople);
  const readyForReview = [];
  const hold = [];
  for (const note of inbox) {
    const row = reviewNote(note, people);
    const [candidate] = row.candidates;
    if (candidate === undefined) {
      hold.push({
        ...row,
        reason: "No filed person's title or alias matched.",
      });
    } else if (row.candidates.length === 1) {
      readyForReview.push({
        ...row,
        reason: `“${candidate.mention}” matches the ${candidate.matchedOn} of ${candidate.name}.`,
      });
    } else {
      hold.push({
        ...row,
        reason: `More than one filed person matches: ${row.candidates.map((person) => person.name).join(", ")}.`,
      });
    }
  }
  return { readyForReview, hold };
}
