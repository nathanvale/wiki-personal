import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./support/wiki.ts";

function sourceFiles(folder: string): string[] {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap(
    (item) => {
      const path = `${folder}/${item.name}`;
      return item.isDirectory() ? sourceFiles(path) : [path];
    },
  );
}

test("only four reader files read from disk, so every rule can be judged on data alone", () => {
  const readers = sourceFiles("src").filter((path) =>
    /from "node:fs"/.test(readFileSync(join(root, path), "utf8")),
  );
  expect(readers.sort()).toEqual([
    "src/families/gate-policy.ts",
    "src/filing/contained-note.ts",
    "src/shared/ledgers.ts",
    "src/shared/markdown-files.ts",
  ]);
});

function avoidedEverywhere(): string[] {
  const glossary = readFileSync(join(root, "GLOSSARY.md"), "utf8");
  return [...glossary.matchAll(/^_Avoid_: (.+)$/gm)]
    .flatMap((line) => (line[1] ?? "").split(/[,;]/))
    .map((word) => word.trim().toLowerCase())
    .filter(
      (word) =>
        word !== "" &&
        !word.includes("(") &&
        !word.includes(")") &&
        !word.includes(" "),
    );
}

test("no file or folder name uses a word the glossary says to avoid", () => {
  const avoided = avoidedEverywhere();
  expect(avoided).toContain("vault");
  const names = [...sourceFiles("src"), ...sourceFiles("tests")];
  const offending = names.filter((path) =>
    path
      .toLowerCase()
      .split(/[^a-z]+/)
      .some((word) => avoided.includes(word)),
  );
  expect(offending).toEqual([]);
});
