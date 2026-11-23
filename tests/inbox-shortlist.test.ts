import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fingerprint, record, wiki, wikiFixture } from "./support/wiki.ts";

const notePath = "wiki/inbox/workshop-update.md";
const moss = "wiki/people/ari-moss.md";
const reed = "wiki/people/ari-reed.md";

function shortlist(folder: string) {
  const before = fingerprint(folder);
  const run = wiki("inbox", "shortlist", "--wiki", folder);
  expect(run.exitCode).toBe(0);
  expect(fingerprint(folder)).toBe(before);
  return run.envelope.result.data;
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
