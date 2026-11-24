import { expect, test } from "bun:test";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileAccessIn, typedFileAccess } from "./support/file-access.ts";
import { testFolder } from "./support/test-folder.ts";
import { root } from "./support/wiki.ts";

function sourceFiles(folder: string): string[] {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap(
    (item) => {
      const path = `${folder}/${item.name}`;
      return item.isDirectory() ? sourceFiles(path) : [path];
    },
  );
}

const readsFiles = (source: string) => fileAccessIn(source).length > 0;

test.each([
  'import { existsSync } from "fs";',
  'import { readFile } from "node:fs/promises";',
  "import { readFile } from 'fs/promises';",
  'const fs = require("fs");',
  'const fs = require("node:fs");',
  'const fs = await import("node:fs");',
  "const size = Bun.file(path).size;",
  "void Bun.write(path, text);",
  'const glob = new Bun.Glob("**");',
  'import { file } from "bun";',
  'import { $ } from "bun";',
  'import { Database } from "bun:sqlite";',
  String.raw`import { readFileSync } from "node:\x66s";`,
  'export { readFileSync } from "node:fs";',
  'import fs = require("fs");',
  "const fs = await import(`node:${'fs'}`);",
  'const fs = import.meta.require("fs");',
  "const { file } = Bun;",
  "const { write } = Bun;",
  "const bun = Bun;",
  'void Bun["file"](path).size;',
  "const bun = globalThis.Bun;",
  "const size = Bun.resolveSync(path, root);",
  'const text = await fetch("file:///etc/hosts");',
  "const read = globalThis.fetch;",
  'const fs = process.getBuiltinModule("fs");',
  'const fs = process["getBuiltinModule"]("fs");',
  "const { getBuiltinModule } = process;",
  'const load = require; load("fs");',
  'const read = self["fetch"];',
  'const bun = self["Bun"];',
  'const sneaky = self["f" + "etch"];',
  'const fn = new Function("return Bun.file");',
  'const fs = await import("node:fs?cache=1");',
  'import { runInThisContext } from "node:vm";',
  'import { Worker as NodeWorker } from "node:worker_threads";',
  'import { DatabaseSync } from "node:sqlite";',
  'import { writeHeapSnapshot } from "node:v8";',
  'import proc from "node:process";',
  'import ts from "typescript";',
  'import packageText from "../../package.json" with { type: "text" };',
  'const mod = await import("./rules.ts", { with: { type: "text" } });',
  'const worker = new Worker("worker.ts");',
  'const bun = global["Bun"];',
  "const g = globalThis;",
])("the file access check sees %s", (line) => {
  expect(readsFiles(line)).toBe(true);
});

test.each([
  'import { join } from "node:path";',
  'import { command } from "agent-cli-kernel";',
  'import { programDetails } from "agent-cli-kernel/addons/programs";',
  'import { rules } from "./rules.ts";',
  "const profile = Bun.TOML.parse(text);",
  "const fields = Bun.YAML.parse(block);",
  "const html = Bun.markdown.html(text, {});",
  'const git = Bun.which("git");',
  "const home = process.env.HOME ?? process.argv[0];",
  "const target = `${process.platform}-${process.arch}`;",
  "const hex = count.toString(16);",
])("the file access check leaves %s alone", (line) => {
  expect(readsFiles(line)).toBe(false);
});

test("the type-aware file access pass catches Reflect, global, import.meta and constructor-chain routes while leaving honest code alone", () => {
  const probeFolder = testFolder("wiki-typed-access-");
  try {
    const probes: Record<string, string> = {
      "reflect-global.ts":
        'export const host: unknown = Reflect.get(global, "process");\n',
      "reflect-meta.ts":
        'export const req: unknown = Reflect.get(import.meta, "require");\n',
      "alias-meta.ts": "export const meta = import.meta;\n",
      "constructor-chain.ts":
        'export const make = []["constructor"]["constructor"];\n',
      "honest.ts":
        "export const dir = import.meta.dirname;\nexport const global = { a: 1 };\nexport const hex = global.a.toString(16);\n",
    };
    for (const [name, source] of Object.entries(probes))
      writeFileSync(join(probeFolder, name), source);
    const found = typedFileAccess(probeFolder, Object.keys(probes));
    expect(found.has("reflect-global.ts")).toBe(true);
    expect(found.has("reflect-meta.ts")).toBe(true);
    expect(found.has("alias-meta.ts")).toBe(true);
    expect(found.has("constructor-chain.ts")).toBe(true);
    expect(found.has("honest.ts")).toBe(false);
  } finally {
    rmSync(probeFolder, { recursive: true, force: true });
  }
});

test("only four reader files read from disk, so every rule can be judged on data alone", () => {
  const all = sourceFiles("src");
  const typed = typedFileAccess(
    root,
    all.filter((path) => path.endsWith(".ts")),
  );
  const readers = all.filter(
    (path) =>
      readsFiles(readFileSync(join(root, path), "utf8")) || typed.has(path),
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

const scannedFolders = ["src", "tests", "config", "templates", "change-notes"];

function wordsOf(path: string): string[] {
  return path
    .split(/[^A-Za-z]+/)
    .flatMap((part) =>
      part.split(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/),
    )
    .map((word) => word.toLowerCase())
    .flatMap((word) => [
      word,
      word.replace(/s$/, ""),
      word.replace(/es$/, ""),
      word.replace(/ies$/, "y"),
    ]);
}

test.each([
  ["src/find/contact-issues.ts", "issue"],
  ["src/find/contactIssue.ts", "issue"],
  ["src/find/contact_issue.ts", "issue"],
  ["src/find/contact.issue.ts", "issue"],
  ["src/find/ContactIssues.ts", "issue"],
  ["config/vaultRules.mjs", "vault"],
  ["src/find/lapses.ts", "lapse"],
  ["src/find/entries.ts", "entry"],
  ["src/find/contactCategories.ts", "category"],
  ["src/find/Taxonomies.ts", "taxonomy"],
  ["change-notes/sourceExpiries.json", "expiry"],
])("the name splitter finds the word in %s", (path, word) => {
  expect(wordsOf(path)).toContain(word);
});

test("no file or folder name uses a word the glossary says to avoid", () => {
  const avoided = avoidedEverywhere();
  expect(avoided).toContain("vault");
  const names = scannedFolders.flatMap(sourceFiles);
  expect(names).toContain("change-notes/README.md");
  expect(names).toContain("templates/person.md");
  const offending = names.filter((path) =>
    wordsOf(path).some((word) => avoided.includes(word)),
  );
  expect(offending).toEqual([]);
});
