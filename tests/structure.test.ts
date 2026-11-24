import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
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

function childProcessCalls(path: string): { place: string; hasEnv: boolean }[] {
  const source = ts.createSourceFile(
    path,
    readFileSync(join(root, path), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const calls: { place: string; hasEnv: boolean }[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "Bun" &&
      ["spawn", "spawnSync"].includes(node.expression.name.text)
    ) {
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line;
      calls.push({
        place: `${path}:${String(line + 1)}`,
        hasEnv: node.arguments.some(
          (argument) =>
            ts.isObjectLiteralExpression(argument) &&
            argument.properties.some(
              (property) => property.name?.getText(source) === "env",
            ),
        ),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return calls;
}

test("every child process a test starts is given env, so it writes inside the test run folder", () => {
  const calls = sourceFiles("tests")
    .filter((path) => path.endsWith(".ts"))
    .flatMap(childProcessCalls);
  expect(calls.length).toBeGreaterThan(0);
  expect(
    calls.filter((call) => !call.hasEnv).map((call) => call.place),
  ).toEqual([]);
});
