import { contactSourcesOf } from "../shared/contact-note-sources.ts";
import { visibleText } from "./visible-text.ts";
import type { Note } from "agent-wiki-core/shared/markdown-files";

type Uncertain = { mention: string; word: string };

export type PersonMatch = {
  name: string;
  path: string;
  matchedOn: "title" | "alias" | "record-id" | "contact-source";
  mention: string;
  followedBy: Uncertain | null;
};

const wordCharacter = "[\\p{L}\\p{M}\\p{N}_]";
const capitalisedWord = /^[ \t]+([\p{Lu}\p{Lt}][\p{L}\p{M}\p{N}_]*)/u;

function namePattern(mention: string, matchedOn: "title" | "alias") {
  const name = mention.normalize("NFKC").trim().replace(/\s+/g, " ");
  const singleWord = !name.includes(" ");
  const pattern = new RegExp(
    `(?<!${wordCharacter})${RegExp.escape(name)}(?!${wordCharacter})`,
    singleWord ? "gu" : "giu",
  );
  return { mention, matchedOn, singleWord, pattern };
}

type NamePattern = ReturnType<typeof namePattern>;

function hitsOf(name: NamePattern, text: string) {
  return [...text.matchAll(name.pattern)].map(({ index, 0: found }) => {
    const end = index + found.length;
    const word = name.singleWord
      ? (capitalisedWord.exec(text.slice(end))?.[1] ?? null)
      : null;
    return { ...name, start: index, end, word };
  });
}

type Hit = ReturnType<typeof hitsOf>[number];

export function indexPeople(people: readonly Note[]) {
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
        recordId: person.recordId,
        contactSources: contactSourcesOf(person),
        names: [
          namePattern(person.title, "title"),
          ...person.aliases.map((alias) => namePattern(alias, "alias")),
        ],
      },
    ];
  });
}

export function mentionText(title: string | null, body: string): string {
  return [title, visibleText(body)]
    .join("\n")
    .normalize("NFKC")
    .replace(/[^\S\n]+/g, " ");
}

export function recordIdsIn(
  people: ReturnType<typeof indexPeople>,
  text: string,
): string[] {
  const token = "[\\p{L}\\p{M}\\p{N}_-]";
  return people.flatMap(({ recordId }) =>
    recordId !== null &&
    new RegExp(`(?<!${token})${RegExp.escape(recordId)}(?!${token})`, "u").test(
      text,
    )
      ? [recordId]
      : [],
  );
}

export function matchPeople(
  people: ReturnType<typeof indexPeople>,
  text: string,
  ids: readonly string[],
): PersonMatch[] {
  const found = people.map((person) => ({
    person,
    hits: person.names.flatMap((name) => hitsOf(name, text)),
  }));
  const fullNames = found.flatMap(({ hits }) =>
    hits.filter((hit) => !hit.singleWord),
  );
  const insideFullName = (hit: Hit) =>
    hit.singleWord &&
    fullNames.some((full) => full.start <= hit.start && hit.end <= full.end);
  return found.flatMap<PersonMatch>(({ person, hits }) => {
    const { name, path, recordId } = person;
    const own = hits.filter((hit) => !insideFullName(hit));
    const sure = own.find((hit) => hit.word === null);
    const unsure = own.find((hit) => hit.word !== null);
    const followedBy =
      unsure?.word == null
        ? null
        : { mention: unsure.mention, word: unsure.word };
    if (recordId !== null && ids.includes(recordId))
      return [
        { name, path, mention: recordId, matchedOn: "record-id", followedBy },
      ];
    const shown = sure ?? unsure;
    return shown === undefined
      ? []
      : [
          {
            name,
            path,
            mention: shown.mention,
            matchedOn: shown.matchedOn,
            followedBy,
          },
        ];
  });
}
