import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fieldsOf, nonBlank, unixLineEndings } from "./values.ts";

export type FamilyTemplateFile = {
  readonly path: string;
  readonly text: string | null;
};

export type RenameInputs = {
  readonly markdownFiles: readonly MarkdownFile[];
  readonly texts: ReadonlyMap<string, string>;
  readonly paths: ReadonlySet<string>;
};

export type MarkdownFile = {
  readonly path: string;
  readonly text: string;
  readonly family: string | null;
  readonly tags: readonly string[];
  readonly title: string | null;
  readonly summary: string | null;
  readonly aliases: readonly string[];
  readonly recordId: string | null;
  readonly contactSources: readonly string[];
};

export type Note = MarkdownFile;

const headerPattern = /^---\n([\s\S]*?)\n---(?:\n|$)/;

function filesUnder(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .sort((left, right) =>
      left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
    )
    .flatMap((item) => {
      const path = join(folder, item.name);
      if (item.isSymbolicLink()) return [];
      return item.isDirectory() ? filesUnder(path) : [path];
    });
}

function parsed(block: string): Record<string, unknown> {
  try {
    return fieldsOf(Bun.YAML.parse(block)) ?? {};
  } catch {
    return {};
  }
}

function texts(value: unknown): string[] {
  const items: unknown[] = Array.isArray(value) ? value : [value];
  return items.map(nonBlank).filter((item): item is string => item !== null);
}

function asWritten(block: string, key: string): string | null {
  const line =
    new RegExp(`^${key}:[ \\t]*(.*?)[ \\t]*$`, "m").exec(block)?.[1] ?? "";
  return nonBlank(line.replace(/^(["'])(.*)\1$/, "$2"));
}

export function normalized(name: string): string {
  return name.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}

export function isWikiRoot(wikiRoot: string): boolean {
  return (
    lstatSync(join(wikiRoot, "wiki"), {
      throwIfNoEntry: false,
    })?.isDirectory() ?? false
  );
}

export function isFile(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

function filesInWikiRoot(wikiRoot: string, folder: string): string[] {
  return filesUnder(join(wikiRoot, folder)).map((path) =>
    relative(wikiRoot, path),
  );
}

export function parseNote(path: string, text: string): Note {
  const content = unixLineEndings(text.replace(/^\uFEFF/, ""));
  const block = headerPattern.exec(content)?.[1] ?? "";
  const properties = parsed(block);
  return {
    path,
    text: content,
    family: nonBlank(properties["family"]),
    tags: texts(properties["tags"]),
    title: nonBlank(properties["title"]),
    summary: nonBlank(properties["summary"]),
    aliases: texts(properties["aliases"]),
    recordId: asWritten(block, "record_id"),
    contactSources: texts(properties["contact_sources"]),
  };
}

function readMarkdownFile(wikiRoot: string, path: string): MarkdownFile {
  return parseNote(path, readFileSync(join(wikiRoot, path), "utf8"));
}

export function folderOf(path: string): string | null {
  const parts = path.split("/");
  return parts.length > 2 ? `${parts.slice(0, 2).join("/")}/` : null;
}

function wikiNotes(wikiRoot: string): Note[] {
  return filesInWikiRoot(wikiRoot, "wiki")
    .filter((path) => path.endsWith(".md") && !path.startsWith("wiki/meta/"))
    .map((path) => readMarkdownFile(wikiRoot, path));
}

export function readRecords(wikiRoot: string): Note[] {
  return wikiNotes(wikiRoot).filter(
    (note) => folderOf(note.path) !== null || note.family !== null,
  );
}

export function readFamilyTemplates(wikiRoot: string): FamilyTemplateFile[] {
  const files = filesInWikiRoot(wikiRoot, "templates")
    .filter((path) => path.endsWith(".md"))
    .map((path) => ({
      path,
      text: readFileSync(join(wikiRoot, path), "utf8"),
    }));
  const folder = join(wikiRoot, "templates");
  const folders = existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((item) => item.isDirectory() && item.name.endsWith(".md"))
        .map((item) => ({ path: `templates/${item.name}`, text: null }))
    : [];
  return [...files, ...folders];
}

const configFile = ".claude-obsidian.json";

export function readRenameInputs(wikiRoot: string): RenameInputs {
  const wiki = filesInWikiRoot(wikiRoot, "wiki");
  const templates = filesInWikiRoot(wikiRoot, "templates");
  const referenced = [
    ...wiki.filter((path) => path.endsWith(".md") || path.endsWith(".json")),
    ...templates,
    ...filesInWikiRoot(wikiRoot, ".raw").filter((path) =>
      path.endsWith(".manifest.json"),
    ),
    ...(existsSync(join(wikiRoot, configFile)) ? [configFile] : []),
  ];
  return {
    markdownFiles: [
      ...wikiNotes(wikiRoot),
      ...templates
        .filter((path) => path.endsWith(".md"))
        .map((path) => readMarkdownFile(wikiRoot, path)),
    ],
    texts: new Map(
      referenced.map((path) => [
        path,
        readFileSync(join(wikiRoot, path), "utf8"),
      ]),
    ),
    paths: new Set([...wiki, ...templates]),
  };
}

function withoutCode(markdown: string): string {
  return markdown
    .replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, "")
    .replace(/`[^`\n]*`/g, "");
}

export function sectionBodies(text: string): Map<string, string> {
  const parts = withoutCode(
    unixLineEndings(text).replace(headerPattern, ""),
  ).split(/^## (.+?)[ \t]*$/m);
  const sections = new Map<string, string>();
  for (let index = 1; index < parts.length - 1; index += 2) {
    const name = parts[index] ?? "";
    sections.set(name, `${sections.get(name) ?? ""}${parts[index + 1] ?? ""}`);
  }
  return sections;
}

export function bodyOf(note: Note): string {
  return note.text.replace(headerPattern, "");
}

export function rawSectionsOf(note: Note): Map<string, string> {
  const sections = new Map<string, string>();
  let fence: string | null = null;
  let current: string | null = null;
  let buffer: string[] = [];
  const flush = () => {
    if (current === null) return;
    const content = `${buffer.join("\n")}\n`;
    sections.set(current, `${sections.get(current) ?? ""}${content}`);
  };
  for (const line of bodyOf(note).split("\n")) {
    const fenceMatch = /^(```|~~~)/.exec(line);
    if (fenceMatch !== null) {
      const marker = fenceMatch[1] ?? "";
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
    }
    const headingMatch = fence === null ? /^## (.+?)[ \t]*$/.exec(line) : null;
    if (headingMatch !== null) {
      flush();
      current = (headingMatch[1] ?? "").toLowerCase();
      buffer = [];
    } else if (current !== null) {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

export function sectionsOf(note: Note): Map<string, string> {
  const parts = withoutCode(note.text.replace(headerPattern, "")).split(
    /^## (.+?)[ \t]*$/m,
  );
  const sections = new Map<string, string>();
  for (let index = 1; index < parts.length - 1; index += 2) {
    const name = (parts[index] ?? "").toLowerCase();
    sections.set(name, `${sections.get(name) ?? ""}${parts[index + 1] ?? ""}`);
  }
  return sections;
}
