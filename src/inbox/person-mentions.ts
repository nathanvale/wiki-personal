import type { Note } from "../wiki/markdown-files.ts";

export type PersonMatch = {
  name: string;
  path: string;
  matchedOn: "title" | "alias" | "record-id";
  mention: string;
};

function namePattern(mention: string, matchedOn: "title" | "alias") {
  const name = mention.normalize("NFKC").trim().replace(/\s+/g, " ");
  const singleWord = !name.includes(" ");
  const literal = RegExp.escape(name);
  const boundary = "[\\p{L}\\p{M}\\p{N}_]";
  const followingName = singleWord ? "(?![ \\t]+[\\p{Lu}\\p{Lt}])" : "";
  const pattern = new RegExp(
    `(?<!${boundary})${literal}(?!${boundary})${followingName}`,
    singleWord ? "u" : "iu",
  );
  return { mention, matchedOn, pattern };
}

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
        names: [
          namePattern(person.title, "title"),
          ...person.aliases.map((alias) => namePattern(alias, "alias")),
        ],
      },
    ];
  });
}

const endBlock = (text: string) => `${text.replace(/\s+/g, " ")}\n`;

export function mentionText(title: string | null, body: string): string {
  const visible = Bun.markdown.render(
    body,
    {
      paragraph: endBlock,
      heading: endBlock,
      listItem: endBlock,
      th: endBlock,
      td: endBlock,
      html: () => " ",
      link: (label, { href }) => (label === href ? " " : label),
    },
    { autolinks: true },
  );
  return [title, visible]
    .join("\n")
    .normalize("NFKC")
    .replace(/[^\S\n]+/g, " ");
}

export function matchPeople(
  people: ReturnType<typeof indexPeople>,
  text: string,
  ids: readonly string[],
): PersonMatch[] {
  return people.flatMap<PersonMatch>(({ name, path, recordId, names }) => {
    if (recordId !== null && ids.includes(recordId))
      return [{ name, path, mention: recordId, matchedOn: "record-id" }];
    const match = names.find(({ pattern }) => pattern.test(text));
    return match === undefined
      ? []
      : [{ name, path, mention: match.mention, matchedOn: match.matchedOn }];
  });
}
