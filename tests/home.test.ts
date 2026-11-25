import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  families,
  familyFreeFolders,
  reservedFamilies,
} from "../src/families/rules.ts";
import { envelopeData, root, wiki } from "./support/wiki.ts";

const homeFolders = [
  "me",
  "people",
  "pets",
  "places",
  "organizations",
  "areas",
  "projects",
  "products",
  "systems",
  "reference",
  "research",
  "source-artifacts",
  "inbox",
  "archive",
];

const wikiFolders = () =>
  readdirSync(join(root, "wiki"), { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .sort();

test("the home has exactly the fourteen agreed wiki folders, each kept in git", () => {
  expect(wikiFolders()).toEqual([...homeFolders].sort());
  for (const folder of homeFolders)
    expect(existsSync(join(root, "wiki", folder, ".gitkeep"))).toBe(true);
});

test("the wiki map gives every folder one row that says what belongs there", () => {
  const map = readFileSync(join(root, "wiki/README.md"), "utf8");
  for (const folder of homeFolders) {
    const rows = map
      .split("\n")
      .filter((line) => new RegExp(`^\\|\\s*\`${folder}/\`\\s*\\|`).test(line));
    expect({ folder, rows: rows.length }).toEqual({ folder, rows: 1 });
  }
});

test("every folder the family table defines, reserves or leaves family-free is a home folder", () => {
  const tableFolders = [
    ...families.map((family) => family.folder),
    ...Object.keys(reservedFamilies),
    ...familyFreeFolders,
  ];
  for (const folder of tableFolders)
    expect(homeFolders.map((name) => `wiki/${name}/`)).toContain(folder);
});

test("the empty home passes every wiki check with no findings", () => {
  for (const command of [
    ["families", "check"],
    ["families", "drift"],
    ["evidence", "check"],
    ["duplicates", "check"],
    ["notes", "check"],
  ] as const) {
    const { exitCode, envelope } = wiki(...command, "--wiki", root);
    const data = envelopeData(envelope);
    const findings = data["findings"] ?? data["duplicates"];
    expect({ command, exitCode, findings }).toEqual({
      command,
      exitCode: 0,
      findings: [],
    });
  }
});
