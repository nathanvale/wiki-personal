import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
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

function isDirectory(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

function isExecutableFile(path: string): boolean {
  const info = statSync(path, { throwIfNoEntry: false });
  if (info === undefined || !info.isFile()) return false;
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function excludeGlobsFromConfig(configPath: string | undefined): Bun.Glob[] {
  if (configPath === undefined || !isFile(configPath)) return [];
  try {
    const parsedConfig = fieldsOf(
      Bun.TOML.parse(readFileSync(configPath, "utf8")),
    );
    const globalSection = fieldsOf(parsedConfig?.["global"]);
    return texts(globalSection?.["exclude"]).map(
      (pattern) => new Bun.Glob(pattern),
    );
  } catch {
    return [];
  }
}

export function markdownTargets(
  wikiRoot: string,
  configPath?: string,
): {
  readonly targets: readonly string[];
  readonly filesChecked: number;
} {
  const targets = [join(wikiRoot, "wiki")];
  const templatesFolder = join(wikiRoot, "templates");
  if (isDirectory(templatesFolder)) targets.push(templatesFolder);
  const excludeGlobs = excludeGlobsFromConfig(configPath);
  const filesChecked = targets.reduce(
    (count, folder) =>
      count +
      filesUnder(folder).filter((filePath) => {
        if (!filePath.endsWith(".md")) return false;
        const rel = relative(wikiRoot, filePath).replaceAll("\\", "/");
        return !excludeGlobs.some((glob) => glob.match(rel));
      }).length,
    0,
  );
  return { targets, filesChecked };
}

const nativeRumdlPackages: Readonly<Record<string, readonly string[]>> = {
  "darwin-arm64": ["cli-darwin-arm64"],
  "darwin-x64": ["cli-darwin-x64"],
  "linux-x64": ["cli-linux-x64", "cli-linux-x64-musl"],
  "linux-arm64": ["cli-linux-arm64", "cli-linux-arm64-musl"],
};

function nativeRumdlBinary(repoRoot: string): string | null {
  const key = `${process.platform}-${process.arch}`;
  const packages = Object.hasOwn(nativeRumdlPackages, key)
    ? (nativeRumdlPackages[key] ?? [])
    : [];
  for (const name of packages) {
    const candidate = join(repoRoot, "node_modules/@rumdl", name, "rumdl");
    if (isExecutableFile(candidate)) return candidate;
  }
  return null;
}

export function resolvePinnedRumdl(
  repoRoot: string,
  overridePath: string | undefined,
): string | null {
  if (overridePath !== undefined && overridePath.trim() !== "") {
    const resolved = resolve(overridePath);
    return isExecutableFile(resolved) ? resolved : null;
  }
  const native = nativeRumdlBinary(repoRoot);
  if (native !== null) return native;
  const shim = join(repoRoot, "node_modules/.bin/rumdl");
  return isExecutableFile(shim) ? shim : null;
}

function filesInWikiRoot(wikiRoot: string, folder: string): string[] {
  return filesUnder(join(wikiRoot, folder)).map((path) =>
    relative(wikiRoot, path),
  );
}

function readMarkdownFile(wikiRoot: string, path: string): MarkdownFile {
  const content = unixLineEndings(
    readFileSync(join(wikiRoot, path), "utf8").replace(/^\uFEFF/, ""),
  );
  const block = headerPattern.exec(content)?.[1] ?? "";
  const properties = parsed(block);
  return {
    path,
    text: content,
    family: nonBlank(properties["family"]),
    tags: texts(properties["tags"]),
    title: nonBlank(properties["title"]),
    aliases: texts(properties["aliases"]),
    recordId: asWritten(block, "record_id"),
    contactSources: texts(properties["contact_sources"]),
  };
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
