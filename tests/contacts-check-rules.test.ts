import { expect, test } from "bun:test";
import {
  googleResourceOf,
  groupWithoutSource,
  groupWithSource,
  searchQuery,
} from "../src/contacts/rules.ts";

const withSourceRows = [
  ["Ada Lovelace", "Ada Lovelace", "agree"],
  ["Ada Lovelace", "  ada   LOVELACE ", "agree"],
  ["Ada Lovelace", "Ada King", "partly"],
  ["Ada Lovelace", "Augusta Lovelace", "partly"],
  ["Ada Lovelace", "Ada Augusta Lovelace", "partly"],
  ["Melanie", "Melanie Strang", "partly"],
  ["Strang", "Melanie Strang", "partly"],
  ["Nora", "Tessa Nora", "partly"],
  ["O\u00b4Brien", "O\u00b4Brien", "agree"],
  ["Ada Lovelace", "Lovelace Ada", "differs"],
  ["Ada Lovelace", "Someone Else", "differs"],
  ["Ada Lovelace", "", "differs"],
  ["Ada Lovelace", null, "stale"],
] as const;

for (const [title, googleName, group] of withSourceRows) {
  test(`a note titled ${JSON.stringify(title)} whose contact source names ${JSON.stringify(googleName)} is ${group}`, () => {
    expect(groupWithSource(title, googleName)).toBe(group);
  });
}

const ada = { id: "people/c1", name: "Ada Lovelace" };
const adaAgain = { id: "people/c2", name: "ada lovelace" };
const adaKing = { id: "people/c3", name: "Ada King" };
const augusta = { id: "people/c4", name: "Augusta Lovelace" };
const stranger = { id: "people/c5", name: "Adam Smith" };

const withoutSourceRows = [
  ["one contact with the same name", [ada], { group: "attach", contact: ada }],
  [
    "one same name beside a contact sharing the first name",
    [adaKing, ada],
    { group: "attach", contact: ada },
  ],
  [
    "the same contact found twice",
    [ada, ada],
    { group: "attach", contact: ada },
  ],
  [
    "two contacts with the same name",
    [ada, adaAgain],
    { group: "ask", candidates: [ada, adaAgain] },
  ],
  [
    "contacts sharing the first or the last name",
    [adaKing, stranger, augusta],
    { group: "ask", candidates: [adaKing, augusta] },
  ],
  ["only a contact whose name starts the same", [stranger], { group: "none" }],
  ["no contact", [], { group: "none" }],
] as const;

for (const [found, contacts, answer] of withoutSourceRows) {
  test(`a note titled "Ada Lovelace" without a contact source, with ${found}, is ${answer.group}`, () => {
    expect(groupWithoutSource("Ada Lovelace", contacts)).toEqual(answer);
  });
}

const melanie = { id: "people/c11", name: "Melanie" };
const melanieStrang = { id: "people/c12", name: "Melanie Strang" };
const melanieAgain = { id: "people/c13", name: "melanie" };
const mel = { id: "people/c14", name: "Mel Strang" };
const nora = { id: "people/c15", name: "Nora" };
const tessaNora = { id: "people/c16", name: "Tessa Nora" };
const oBrien = { id: "people/c17", name: "O\u00b4Brien" };

const oneWordRows = [
  [
    "Melanie",
    "one contact with exactly that name",
    [melanie],
    { group: "ask", candidates: [melanie] },
  ],
  [
    "Melanie",
    "that name beside a longer name sharing it",
    [melanie, melanieStrang],
    { group: "ask", candidates: [melanie, melanieStrang] },
  ],
  [
    "Melanie",
    "two contacts with exactly that name",
    [melanie, melanieAgain],
    { group: "ask", candidates: [melanie, melanieAgain] },
  ],
  [
    "Melanie",
    "only a longer name sharing it",
    [melanieStrang],
    { group: "ask", candidates: [melanieStrang] },
  ],
  [
    "Melanie",
    "only a contact whose name starts the same",
    [mel],
    { group: "none" },
  ],
  [
    "O\u00b4Brien",
    "one contact with exactly that name, spelt with a spacing acute",
    [oBrien],
    { group: "ask", candidates: [oBrien] },
  ],
  [
    "Nora",
    "that name beside a longer name ending in it",
    [nora, tessaNora],
    { group: "ask", candidates: [nora, tessaNora] },
  ],
  [
    "Nora",
    "only a longer name ending in it",
    [tessaNora],
    { group: "ask", candidates: [tessaNora] },
  ],
  [
    "Strang",
    "contacts whose last name it is",
    [melanieStrang, mel, melanie],
    { group: "ask", candidates: [melanieStrang, mel] },
  ],
] as const;

for (const [title, found, contacts, answer] of oneWordRows) {
  test(`a one-word title ${JSON.stringify(title)} without a contact source, with ${found}, is ${answer.group}, never attach`, () => {
    expect(groupWithoutSource(title, contacts)).toEqual(answer);
  });
}

const sourceRows = [
  ["google:people/c123", "people/c123"],
  ["  google:people/c123 ", "people/c123"],
  ["google:people/123", null],
  ["google:people/c123/extra", null],
  ["apple:people/c123", null],
  ["google:--readonly=false", null],
] as const;

for (const [source, resource] of sourceRows) {
  test(`contact source ${JSON.stringify(source)} gives Google resource ${JSON.stringify(resource)}`, () => {
    expect(googleResourceOf(source)).toBe(resource);
  });
}

const queryRows = [
  ["Ada Lovelace", "Ada"],
  ["  Ada   Augusta Lovelace", "Ada"],
  ["Melanie", "Melanie"],
  ["   ", null],
] as const;

for (const [title, query] of queryRows) {
  test(`a note titled ${JSON.stringify(title)} is searched by ${JSON.stringify(query)}`, () => {
    expect(searchQuery(title)).toBe(query);
  });
}
