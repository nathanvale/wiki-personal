import { expect, test } from "bun:test";
import {
  envelopeData,
  fingerprint,
  record,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

const lyra = "wiki/people/lyra-quill.md";
const orin = "wiki/people/orin-shade.md";
const card = "wiki/inbox/contradictory-card.md";
const lyraPointer = "google:people/lyra-new";
const orinPointer = "google:people/orin";

const filedPeople = {
  [lyra]: record("person", "Lyra Quill", "P-LYRA", ["Lyra"], [lyraPointer]),
  [orin]: record("person", "Orin Shade", "P-ORIN", ["Orin"], [orinPointer]),
};

function personCard(header: string, body: string): string {
  return `---\ntype: person\n${header}\n---\n\n${body}\n`;
}

function shortlist(files: Record<string, string>, ...flags: string[]) {
  const folder = wikiFixture({ ...filedPeople, ...files });
  const before = fingerprint(folder);
  const run = wiki("inbox", "shortlist", "--wiki", folder, ...flags);
  expect(run.exitCode).toBe(0);
  expect(fingerprint(folder)).toBe(before);
  return envelopeData(run.envelope);
}

test.each([[[]], [["--person-cards"]]])(
  "a card whose contact source belongs to another filed person than its ID is held, with flags %p",
  (flags) => {
    const contradictory = personCard(
      `title: Orin Shade\nperson_id: P-ORIN\ncontact_sources: ["${lyraPointer}"]`,
      "# Orin Shade\n\nThe directory pointer does not agree with the stable ID.",
    );
    expect(shortlist({ [card]: contradictory }, ...flags)).toEqual({
      readyForReview: [],
      hold: [
        {
          path: card,
          title: "Orin Shade",
          reason: `Contact source ${lyraPointer} belongs to Lyra Quill, but record ID P-ORIN belongs to Orin Shade.`,
          candidates: [
            {
              name: "Orin Shade",
              path: orin,
              matchedOn: "record-id",
              mention: "P-ORIN",
              followedBy: null,
            },
            {
              name: "Lyra Quill",
              path: lyra,
              matchedOn: "contact-source",
              mention: lyraPointer,
              followedBy: null,
            },
          ],
        },
      ],
    });
  },
);

const unknownPointer = "google:people/nobody";
const plainBody = "Met at the harbour market.";

function googleHandle(person: string): string {
  return `source_handles:\n  google_contacts:\n    - ${person}`;
}

function filedWithHandleOnly(title: string, id: string, handle: string) {
  return `---\ntitle: "${title}"\nfamily: person\nrecord_id: ${id}\n${googleHandle(handle)}\ntags: [vault-pilot]\n---\n\n# ${title}\n`;
}

type ContactRow = {
  readonly row: string;
  readonly header: string;
  readonly group: string;
  readonly candidates: readonly Record<string, string>[];
  readonly reason: string;
  readonly filed?: Record<string, string>;
};

const contactRows: ContactRow[] = [
  {
    row: "a contact source that agrees with the ID",
    header: `person_id: P-ORIN\ncontact_sources: ["${orinPointer}"]`,
    group: "readyForReview",
    candidates: [{ path: orin, matchedOn: "record-id" }],
    reason: "“P-ORIN” matches the record ID of Orin Shade.",
  },
  {
    row: "a contact source of another filed person than the ID",
    header: `person_id: P-ORIN\ncontact_sources: ["${lyraPointer}"]`,
    group: "hold",
    candidates: [
      { path: orin, matchedOn: "record-id" },
      { path: lyra, matchedOn: "contact-source" },
    ],
    reason: `Contact source ${lyraPointer} belongs to Lyra Quill, but record ID P-ORIN belongs to Orin Shade.`,
  },
  {
    row: "a contact source and name that agree with each other but not the ID",
    header: `title: Lyra Quill\nperson_id: P-ORIN\ncontact_sources: ["${lyraPointer}"]`,
    group: "hold",
    candidates: [
      { path: lyra, matchedOn: "title" },
      { path: orin, matchedOn: "record-id" },
    ],
    reason: `Contact source ${lyraPointer} belongs to Lyra Quill, but record ID P-ORIN belongs to Orin Shade.`,
  },
  {
    row: "a contact source no filed person has, with a matching ID",
    header: `person_id: P-LYRA\ncontact_sources: ${unknownPointer}`,
    group: "readyForReview",
    candidates: [{ path: lyra, matchedOn: "record-id" }],
    reason: "“P-LYRA” matches the record ID of Lyra Quill.",
  },
  {
    row: "two contact sources owned by two filed people",
    header: `contact_sources: ["${lyraPointer}", "${orinPointer}"]`,
    group: "hold",
    candidates: [
      { path: lyra, matchedOn: "contact-source" },
      { path: orin, matchedOn: "contact-source" },
    ],
    reason:
      "The note's contact sources belong to more than one filed person: Lyra Quill, Orin Shade.",
  },
  {
    row: "a contact source with no ID or name",
    header: `contact_sources: ${lyraPointer}`,
    group: "readyForReview",
    candidates: [{ path: lyra, matchedOn: "contact-source" }],
    reason: `“${lyraPointer}” matches the contact source of Lyra Quill.`,
  },
  {
    row: "a Google contact handle of another filed person than the ID",
    header: `person_id: P-ORIN\n${googleHandle("people/lyra-new")}`,
    group: "hold",
    candidates: [
      { path: orin, matchedOn: "record-id" },
      { path: lyra, matchedOn: "contact-source", mention: lyraPointer },
    ],
    reason: `Contact source ${lyraPointer} belongs to Lyra Quill, but record ID P-ORIN belongs to Orin Shade.`,
  },
  {
    row: "a Google contact handle that agrees with the ID",
    header: `person_id: P-ORIN\n${googleHandle("people/orin")}`,
    group: "readyForReview",
    candidates: [{ path: orin, matchedOn: "record-id" }],
    reason: "“P-ORIN” matches the record ID of Orin Shade.",
  },
  {
    row: "a contact source and a Google contact handle owned by two filed people",
    header: `contact_sources: ["${lyraPointer}"]\n${googleHandle("people/orin")}`,
    group: "hold",
    candidates: [
      { path: lyra, matchedOn: "contact-source" },
      { path: orin, matchedOn: "contact-source" },
    ],
    reason:
      "The note's contact sources belong to more than one filed person: Lyra Quill, Orin Shade.",
  },
  {
    row: "a contact source padded with spaces",
    header: `contact_sources: [" ${lyraPointer} "]`,
    group: "readyForReview",
    candidates: [{ path: lyra, matchedOn: "contact-source" }],
    reason: `“${lyraPointer}” matches the contact source of Lyra Quill.`,
  },
  {
    row: "a contact source of another filed person who keeps it only as a Google contact handle",
    filed: {
      [lyra]: filedWithHandleOnly("Lyra Quill", "P-LYRA", "people/lyra-new"),
    },
    header: `person_id: P-ORIN\ncontact_sources: ["${lyraPointer}"]`,
    group: "hold",
    candidates: [
      { path: orin, matchedOn: "record-id" },
      { path: lyra, matchedOn: "contact-source", mention: lyraPointer },
    ],
    reason: `Contact source ${lyraPointer} belongs to Lyra Quill, but record ID P-ORIN belongs to Orin Shade.`,
  },
  {
    row: "a contact source that agrees with the ID of a filed person who keeps it only as a Google contact handle",
    filed: {
      [orin]: filedWithHandleOnly("Orin Shade", "P-ORIN", "people/orin"),
    },
    header: `person_id: P-ORIN\ncontact_sources: ["${orinPointer}"]`,
    group: "readyForReview",
    candidates: [{ path: orin, matchedOn: "record-id" }],
    reason: "“P-ORIN” matches the record ID of Orin Shade.",
  },
  {
    row: "a bare Google contact handle padded with spaces of another filed person than the ID",
    header: `person_id: P-ORIN\n${googleHandle('" people/lyra-new "')}`,
    group: "hold",
    candidates: [
      { path: orin, matchedOn: "record-id" },
      { path: lyra, matchedOn: "contact-source", mention: lyraPointer },
    ],
    reason: `Contact source ${lyraPointer} belongs to Lyra Quill, but record ID P-ORIN belongs to Orin Shade.`,
  },
];

test.each(contactRows)(
  "$row puts the card in $group",
  ({ header, group, candidates, reason, filed }) => {
    for (const flags of [[], ["--person-cards"]]) {
      const result = shortlist(
        { ...filed, [card]: personCard(header, plainBody) },
        ...flags,
      );
      const other = group === "hold" ? "readyForReview" : "hold";
      expect(result[other]).toEqual([]);
      expect(result[group]).toMatchObject([{ path: card, candidates, reason }]);
    }
  },
);

test.each([[[]], [["--person-cards"]]])(
  "a filed contact source padded with spaces still holds a card that names it under another ID, with flags %p",
  (flags) => {
    const paddedLyra = record(
      "person",
      "Lyra Quill",
      "P-LYRA",
      ["Lyra"],
      [` ${lyraPointer} `],
    );
    const result = shortlist(
      {
        [lyra]: paddedLyra,
        [card]: personCard(
          `person_id: P-ORIN\n${googleHandle("people/lyra-new")}`,
          plainBody,
        ),
      },
      ...flags,
    );
    expect(result.readyForReview).toEqual([]);
    expect(result.hold).toMatchObject([
      {
        path: card,
        reason: `Contact source ${lyraPointer} belongs to Lyra Quill, but record ID P-ORIN belongs to Orin Shade.`,
      },
    ]);
  },
);
