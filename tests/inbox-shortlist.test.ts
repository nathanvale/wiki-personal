import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readObjectArray, readString } from "./support/json.ts";
import {
  envelopeData,
  fingerprint,
  record,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

const notePath = "wiki/inbox/workshop-update.md";
const moss = "wiki/people/ari-moss.md";
const reed = "wiki/people/ari-reed.md";

function shortlist(folder: string) {
  const before = fingerprint(folder);
  const run = wiki("inbox", "shortlist", "--wiki", folder);
  expect(run.exitCode).toBe(0);
  expect(fingerprint(folder)).toBe(before);
  return envelopeData(run.envelope);
}

test("the unchanged workshop note moves from Ready for review to Hold when a second Ari is filed", () => {
  const folder = wikiFixture({
    [notePath]:
      "---\ntitle: Workshop update\n---\n\nAri will bring the spare key.\n",
    [moss]: record("person", "Ari Moss", "P-31", ["Ari"]),
    "wiki/organizations/ari.md": record("organization", "Ari", "O-1"),
  });
  const first = {
    name: "Ari Moss",
    path: moss,
    matchedOn: "alias",
    mention: "Ari",
  };
  expect(shortlist(folder)).toMatchObject({
    readyForReview: [
      {
        path: notePath,
        candidates: [first],
        reason: "“Ari” matches the alias of Ari Moss.",
      },
    ],
    hold: [],
  });

  writeFileSync(
    join(folder, reed),
    record("person", "Ari Reed", "P-72", ["Ari"]),
  );
  expect(shortlist(folder)).toMatchObject({
    readyForReview: [],
    hold: [
      {
        path: notePath,
        reason: "More than one filed person matches: Ari Moss, Ari Reed.",
        candidates: [
          first,
          { name: "Ari Reed", path: reed, matchedOn: "alias", mention: "Ari" },
        ],
      },
    ],
  });
});

test("a partial word, a source path or the inbox note itself cannot supply a person", () => {
  const folder = wikiFixture({
    [notePath]:
      "---\ntitle: Workshop update\nsources: [fictional/Ari.md]\n---\n\nMarigold will bring the spare key.\n",
    [moss]: record("person", "Ari Moss", "P-31", ["Ari"]),
  });
  expect(shortlist(folder)).toMatchObject({
    readyForReview: [],
    hold: [{ path: notePath, candidates: [] }],
  });
});

const may = {
  "wiki/people/may-bell.md": record("person", "May Bell", "P-7", ["May"]),
};

test.each([
  ["a modal verb", "The hall may reopen tomorrow."],
  [
    "an inline link destination",
    "See the [menu](https://juniper.example/May/menu).",
  ],
  [
    "a reference link destination",
    "See the [menu][lunch].\n\n[lunch]: https://juniper.example/May/menu",
  ],
])("holds a note with %s", (_, body) => {
  expect(shortlist(wikiFixture({ ...may, [notePath]: body }))).toMatchObject({
    readyForReview: [],
    hold: [{ path: notePath, candidates: [] }],
  });
});

test("reads a visible person name in a link after a heading", () => {
  expect(
    shortlist(
      wikiFixture({
        ...may,
        [notePath]:
          "# Visit\n\n[May Bell](https://juniper.example/menu) has the keys.",
      }),
    ),
  ).toMatchObject({
    readyForReview: [
      { candidates: [{ name: "May Bell", matchedOn: "title" }] },
    ],
    hold: [],
  });
});

test.each(["record_id", "person_id"])(
  "holds conflicting %s and name evidence together",
  (field) => {
    const folder = wikiFixture({
      [notePath]: `---\ntitle: Workshop visit\n${field}: P-72\n---\n\nAri Moss lent the key to the visitor.`,
      [moss]: record("person", "Ari Moss", "P-31"),
      "wiki/people/iona-fern.md": record("person", "Iona Fern", "P-72"),
    });
    expect(shortlist(folder)).toMatchObject({
      readyForReview: [],
      hold: [
        {
          candidates: [
            { name: "Ari Moss", matchedOn: "title" },
            { name: "Iona Fern", matchedOn: "record-id", mention: "P-72" },
          ],
          reason:
            "Record ID P-72 matches Iona Fern. The note also names Ari Moss.",
        },
      ],
    });
  },
);

test("holds an unmatched source ID even when a name matches", () => {
  expect(
    shortlist(
      wikiFixture({
        ...may,
        [notePath]:
          "---\nperson_id: P-unknown\n---\n\nMay Bell collected the key.",
      }),
    ),
  ).toMatchObject({
    readyForReview: [],
    hold: [
      {
        reason:
          "No filed person has record ID P-unknown. Check the source ID before choosing a person.",
      },
    ],
  });
});

test("can identify a filed person from the source ID alone", () => {
  expect(
    shortlist(
      wikiFixture({
        ...may,
        [notePath]: "---\nperson_id: P-7\n---\n\nCollected the key.",
      }),
    ),
  ).toMatchObject({
    readyForReview: [
      {
        candidates: [
          { name: "May Bell", matchedOn: "record-id", mention: "P-7" },
        ],
      },
    ],
    hold: [],
  });
});

type Row = { reason: string; candidates: { name: string }[] };

function readRows(value: unknown, path: string): Row[] {
  return readObjectArray(value, path, (row, rowPath) => ({
    reason: readString(row["reason"], `${rowPath}.reason`),
    candidates: readObjectArray(
      row["candidates"],
      `${rowPath}.candidates`,
      (candidate, candidatePath) => ({
        name: readString(candidate["name"], `${candidatePath}.name`),
      }),
    ),
  }));
}

function verdict(files: Record<string, string>) {
  const data = shortlist(wikiFixture(files));
  const readyForReview = readRows(
    data["readyForReview"],
    "data.readyForReview",
  );
  const hold = readRows(data["hold"], "data.hold");
  const names = (row: Row) => row.candidates.map(({ name }) => name);
  return {
    ready: readyForReview.map(names),
    hold: hold.map((row) => ({
      candidates: names(row),
      reason: row.reason,
    })),
  };
}

const bill = {
  "wiki/people/bill-hart.md": record("person", "Bill Hart", "P-9", ["Bill"]),
};
const unmatched = { ready: [], hold: [{ candidates: [] }] };
const readyFor = (name: string) => ({ ready: [[name]], hold: [] });

test.each([
  [
    "a wikilink label hides its target",
    "Due [[Calendar/May|next month]].",
    unmatched,
  ],
  [
    "a wikilink label hides a target that names someone else",
    "Paid [[Bills/Electricity Bill|the power]] today.",
    unmatched,
  ],
  [
    "a wikilink with no label shows its target",
    "Ask [[May Bell]] for the keys.",
    readyFor("May Bell"),
  ],
  [
    "an inline HTML attribute is hidden",
    'See <a href="https://juniper.example/May/menu">the menu</a>.',
    unmatched,
  ],
  [
    "an inline HTML comment is hidden",
    "Keys are in the hall. <!-- check the May roster -->",
    unmatched,
  ],
  [
    "an inline HTML tag does not hide the next word",
    "<u>May</u> Pike will collect the chairs.",
    { ready: [], hold: [{ candidates: ["May Bell"] }] },
  ],
  [
    "text inside a block HTML element is visible",
    "<div>\nMay Bell has the keys.\n</div>",
    readyFor("May Bell"),
  ],
  [
    "a block HTML attribute is hidden",
    '<div title="May">\nThe keys are in the hall.\n</div>',
    unmatched,
  ],
  [
    "a block HTML comment is hidden",
    "<!-- check the May roster -->\n\nThe keys are in the hall.",
    unmatched,
  ],
  [
    "escaped angle brackets are visible text",
    "Ask &lt;May Bell&gt; for the keys.",
    readyFor("May Bell"),
  ],
  [
    "a bare web address is not a name",
    "Menu: https://juniper.example/May/menu",
    unmatched,
  ],
])("searches only the visible text: %s", (_, body, expected) => {
  expect(verdict({ ...may, ...bill, [notePath]: body })).toMatchObject(
    expected,
  );
});

const ari = {
  [moss]: record("person", "Ari Moss", "P-31", ["Ari"]),
};
const pike =
  "“May” is followed by “Pike”, so the note may name someone other than May Bell.";

test.each([
  [
    "a capitalised pronoun",
    "Ari Moss told May I can collect the chairs.",
    {
      ready: [],
      hold: [
        {
          candidates: ["Ari Moss", "May Bell"],
          reason:
            "“May” is followed by “I”, so the note may name someone other than May Bell.",
        },
      ],
    },
  ],
  [
    "another person's surname",
    "May Pike will collect the chairs.",
    { ready: [], hold: [{ candidates: ["May Bell"], reason: pike }] },
  ],
  [
    "another person's surname on a wrapped line",
    "May\nPike will collect the chairs.",
    { ready: [], hold: [{ candidates: ["May Bell"], reason: pike }] },
  ],
  [
    "the filed person's own surname",
    "Ari Moss will bring the spare key.",
    readyFor("Ari Moss"),
  ],
  [
    "a sentence-start name",
    "Ari will bring the spare key.",
    readyFor("Ari Moss"),
  ],
])(
  "keeps a one-word name followed by a capitalised word as uncertain: %s",
  (_, body, expected) => {
    expect(verdict({ ...may, ...ari, [notePath]: body })).toMatchObject(
      expected,
    );
  },
);

test("a second filed Ari is not a candidate inside Ari Moss's full name", () => {
  expect(
    verdict({
      ...ari,
      [reed]: record("person", "Ari Reed", "P-72", ["Ari"]),
      [notePath]: "Ari Moss will bring the spare key.",
    }),
  ).toEqual(readyFor("Ari Moss"));
});

const iona = {
  "wiki/people/iona-fern.md": record("person", "Iona Fern", "P-72"),
};
const lent = "Ari Moss lent the key to the visitor.";
const withHeader = (header: string, body = lent) =>
  `---\ntitle: Workshop visit\n${header}\n---\n\n${body}`;
const ionaAndAri = {
  ready: [],
  hold: [
    {
      candidates: ["Ari Moss", "Iona Fern"],
      reason: "Record ID P-72 matches Iona Fern. The note also names Ari Moss.",
    },
  ],
};
const conflicting = {
  ready: [],
  hold: [
    {
      candidates: ["Ari Moss", "Iona Fern"],
      reason: "Conflicting IDs on the unfiled note: P-31, P-72.",
    },
  ],
};

test.each([
  ["a quoted key", withHeader('"person_id": P-72'), ionaAndAri],
  ["a list", withHeader("person_id:\n  - P-72"), ionaAndAri],
  ["a space before the colon", withHeader("person_id : P-72"), ionaAndAri],
  ["a record_id list", withHeader("record_id:\n  - P-72"), ionaAndAri],
  [
    "a filed record ID in the body",
    "Ari Moss lent the key to P-72.",
    ionaAndAri,
  ],
  [
    "an unknown ID in a list",
    withHeader("person_id:\n  - P-unknown"),
    {
      ready: [],
      hold: [
        {
          candidates: ["Ari Moss"],
          reason:
            "No filed person has record ID P-unknown. Check the source ID before choosing a person.",
        },
      ],
    },
  ],
  ["two IDs in one list", withHeader("person_id: [P-31, P-72]"), conflicting],
  [
    "two filed record IDs in the body",
    "Ari Moss lent P-31's key to P-72.",
    conflicting,
  ],
  [
    "a header ID and a different body ID",
    withHeader("person_id: P-31", "Ari Moss lent the key to P-72."),
    conflicting,
  ],
  [
    "a header that cannot be read",
    withHeader("aliases: [oops\nperson_id: P-72"),
    {
      ready: [],
      hold: [
        {
          candidates: ["Ari Moss"],
          reason:
            "The note's front matter could not be read, so its record IDs are unknown.",
        },
      ],
    },
  ],
  [
    "an agreeing ID in a list",
    withHeader("person_id:\n  - P-31"),
    readyFor("Ari Moss"),
  ],
  [
    "a longer token that contains a filed ID",
    "Ari Moss filed form P-720.",
    readyFor("Ari Moss"),
  ],
  [
    "a filed ID inside an HTML comment",
    "Ari Moss lent the key. <!-- P-72 -->",
    readyFor("Ari Moss"),
  ],
])("reads identity evidence in any form: %s", (_, note, expected) => {
  expect(verdict({ ...ari, ...iona, [notePath]: note })).toMatchObject(
    expected,
  );
});

test("person cards keep a trip participant out of the filing shortlist", () => {
  const card = "wiki/inbox/card.md";
  const folder = wikiFixture({
    [moss]: record("person", "Ari Moss", "P-31"),
    [notePath]: "---\ntype: project\n---\n\nAri Moss booked the crossing.",
    [card]: "---\ntype: person\nperson_id: P-31\n---\n\n# Ari Moss",
  });
  const before = fingerprint(folder);
  const run = wiki("inbox", "shortlist", "--wiki", folder, "--person-cards");
  expect(run.exitCode).toBe(0);
  expect(run.envelope.result.data).toMatchObject({
    readyForReview: [
      { path: card, candidates: [{ path: moss, matchedOn: "record-id" }] },
    ],
    hold: [{ path: notePath, candidates: [] }],
  });
  expect(fingerprint(folder)).toBe(before);
});
