import { expect, test } from "bun:test";
import { join } from "node:path";
import {
  readNullableString,
  readRecordArray,
  readString,
} from "./support/json.ts";
import {
  envelopeData,
  fingerprint,
  root,
  wikiFixture,
  wiki,
} from "./support/wiki.ts";

const engine = join(root, "tests/fixtures/fake-engine.py");

const source = (due: string) => ({
  origin: { kind: "file", locator: "evidence/x.txt" },
  title: "t",
  ingested_at: "2026-11-19",
  retrieved_at: "2026-11-19",
  refresh_due: due,
  pages: ["wiki/projects/stop.md"],
});
const claim = (assessment: string) => ({
  location: { path: "wiki/projects/stop.md", anchor: "Plan" },
  assessment,
  reviewed_at: "2026-11-19",
});

const ledgers = {
  "wiki/index.md": "# Index\n",
  "wiki/meta/ledgers/source-ledger.json": JSON.stringify({
    sources: { a: source("2027-01-18"), b: source("2026-12-03") },
  }),
  "wiki/meta/ledgers/claim-ledger.json": JSON.stringify({
    claims: {
      c1: claim("accepted"),
      c2: claim("accepted"),
      c3: claim("provisional"),
    },
  }),
  "fake-engine.json": JSON.stringify({ fails_from: { c1: "2027-01-19" } }),
};

function report(folder: string, asOf: string, within: string) {
  const { exitCode, envelope } = wiki(
    "freshness",
    "report",
    "--wiki",
    folder,
    "--engine",
    engine,
    "--as-of",
    asOf,
    "--within",
    within,
  );
  const data = envelopeData(envelope);
  return {
    exitCode,
    asked: data["datesAsked"],
    first: data["firstFailingDay"],
    message: envelope.message,
    sources: readRecordArray(
      data["sources"],
      "data.sources",
      (s, path) =>
        `${readString(s["id"], `${path}.id`)} ${readString(s["due"], `${path}.due`)}`,
    ).sort(),
    claims: readRecordArray(
      data["ledgerClaims"],
      "data.ledgerClaims",
      (c, path) =>
        `${readString(c["id"], `${path}.id`)} ${readString(c["state"], `${path}.state`)} ${readNullableString(c["firstFailingDay"], `${path}.firstFailingDay`)}`,
    ).sort(),
  };
}

test("freshness report asks the engine on each date a ledger names and reports the first failing day", () => {
  const folder = wikiFixture(ledgers);
  const before = fingerprint(folder);
  expect(report(folder, "2026-12-10", "45")).toEqual({
    exitCode: 0,
    asked: ["2026-12-10", "2027-01-18", "2027-01-19"],
    first: "2027-01-19",
    message:
      "The engine fails 1 of 2 accepted ledger claims on or within 45 days of 2026-12-10. First failing day: 2027-01-19.",
    sources: ["a soon", "b past"],
    claims: ["c1 fails-soon 2027-01-19", "c2 holds null"],
  });
  expect(report(folder, "2027-01-18", "0").claims).toEqual([
    "c1 holds null",
    "c2 holds null",
  ]);
  expect(report(folder, "2027-01-18", "0").first).toBeNull();
  expect(report(folder, "2027-01-18", "0").message).toBe(
    "The engine fails 0 of 2 accepted ledger claims on or within 0 days of 2027-01-18. No first failing day in that time.",
  );
  expect(report(folder, "2027-01-19", "0").claims).toEqual([
    "c1 failing 2027-01-19",
    "c2 holds null",
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("freshness report refuses when it cannot get a trustworthy answer", () => {
  const refusal = (files: Record<string, string>, ...extra: string[]) => {
    const args = [
      "freshness",
      "report",
      "--wiki",
      wikiFixture(files),
      "--engine",
      engine,
      ...extra,
    ];
    const { exitCode, envelope } = wiki(...args);
    return `${exitCode} ${envelope.result.outcome} ${envelope.message}`;
  };
  const noClaims = Object.fromEntries(
    Object.entries(ledgers).filter(
      ([path]) => path !== "wiki/meta/ledgers/claim-ledger.json",
    ),
  );
  expect(refusal(ledgers, "--as-of", "2026-13-45")).toBe(
    "3 refused --as-of is not a calendar date.",
  );
  expect(refusal(noClaims)).toBe(
    "3 refused The ledgers cannot be read: wiki/meta/ledgers/claim-ledger.json is not a file.",
  );
  expect(
    refusal({ ...ledgers, "wiki/meta/ledgers/source-ledger.json": "{oops" }),
  ).toBe(
    "3 refused The ledgers cannot be read: wiki/meta/ledgers/source-ledger.json is not valid JSON.",
  );
  expect(
    refusal(
      { ...ledgers, "fake-engine.json": JSON.stringify({ garbage: true }) },
      "--as-of",
      "2026-12-10",
    ),
  ).toBe("3 refused The engine gave no usable answer for 2026-12-10.");
  const missing = wiki(
    "freshness",
    "report",
    "--wiki",
    wikiFixture(ledgers),
    "--engine",
    join(root, "no-such-engine.py"),
  );
  expect([missing.exitCode, missing.envelope.message]).toEqual([
    3,
    "No engine script at the --engine path.",
  ]);
});

const head = (family: string) =>
  `---\ntitle: "T"\nfamily: ${family}\ntags: [vault-pilot]\n---\n\n# T\n\n`;

function evidence(folder: string): string[] {
  const data = envelopeData(
    wiki("evidence", "check", "--wiki", folder).envelope,
  );
  return readRecordArray(
    data["findings"],
    "data.findings",
    (f, path) =>
      `${readString(f["path"], `${path}.path`)} ${readString(f["kind"], `${path}.kind`)}`,
  ).sort();
}

test("evidence check reports unlinked fact lines, malformed relationship claims and assessment wording", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "wiki/people/good.md":
      `${head("person")}## Context\n\nWorks with Ms Myers on the disagreeable fence dispute.\n\n## Facts\n\n- Likes tea. [note](../../evidence/a.txt)\n\n` +
      "## Current relationship context\n\n- Prefers text. As of 2026-11-18. Nathan\u2019s report. [review](../../evidence/r.txt)\n\n" +
      "## Evidence\n\n- [[evidence/a|Note]]\n",
    "wiki/people/bad.md":
      `${head("person")}## Context\n\nScores high on Openness in the Big Five.\n\n## Facts\n\n- Lives nearby.\n\n` +
      "## Current relationship context\n\n" +
      "- Prefers text. As of 2026-11-18. Approved interpretation. [r](x)\n" +
      "- Likes calls. Approved interpretation. [r](x)\n" +
      "- Busy in May. As of 2026-11-18. [r](x)\n" +
      "- Moving soon. As of 2026-11-18. Nathan's report.\n\n" +
      "## Evidence\n\nSee the email.\n",
    "wiki/projects/no-evidence.md": `${head("project")}## Purpose\n\nA stop.\n\n## Plan\n\nBooked.\n`,
  });
  const before = fingerprint(folder);
  expect(evidence(folder)).toEqual([
    "wiki/people/bad.md assessment-wording",
    "wiki/people/bad.md evidence-without-link",
    "wiki/people/bad.md fact-without-link",
    "wiki/people/bad.md relationship-claim-without-date",
    "wiki/people/bad.md relationship-claim-without-link",
    "wiki/people/bad.md relationship-claim-without-provenance-label",
    "wiki/people/bad.md too-many-relationship-claims",
    "wiki/projects/no-evidence.md evidence-without-link",
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("evidence check is not fooled by other bullet styles, code, repeated labels or heading case", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "wiki/people/star.md": `${head("person")}## facts\n\n* Lives nearby.\n  - Owns a dog.\n\n## Evidence\n\n- [a](b)\n`,
    "wiki/people/code.md": `${head("person")}## Facts\n\n- Likes tea. \`[note](x)\`\n\n\`\`\`\n## Evidence\n\n- [a](b)\n\`\`\`\n`,
    "wiki/people/labels.md":
      `${head("person")}## Current relationship context\n\n` +
      "- Calm. As of 2026-11-18. Confirmed fact. Confirmed fact. [r](x)\n" +
      "- Busy. As of 2026-99-99. Confirmed fact. [r](x)\n\n## Evidence\n\n- [a](b)\n",
    "wiki/entities/old.md": `${head("person")}## Context\n\nA neighbour.\n`,
  });
  expect(evidence(folder)).toEqual([
    "wiki/entities/old.md evidence-without-link",
    "wiki/people/code.md evidence-without-link",
    "wiki/people/code.md fact-without-link",
    "wiki/people/labels.md relationship-claim-without-date",
    "wiki/people/labels.md relationship-claim-without-provenance-label",
    "wiki/people/star.md fact-without-link",
    "wiki/people/star.md fact-without-link",
  ]);
});
