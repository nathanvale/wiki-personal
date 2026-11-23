import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { collectContactHandles } from "./contact-handles.ts";
import { fieldsOf, nonBlank, texts, unixLineEndings } from "./values.ts";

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

export function asWritten(block: string, key: string): string | null {
  const line =
    new RegExp(`^${key}:[ \\t]*(.*?)[ \\t]*$`, "m").exec(block)?.[1] ?? "";
  return nonBlank(line.replace(/^(["'])(.*)\1$/, "$2"));
}

export function parseHeader(text: string): {
  readonly block: string;
  readonly properties: Record<string, unknown>;
  readonly body: string;
} {
  const content = unixLineEndings(text.replace(/^\uFEFF/, ""));
  const matched = headerPattern.exec(content);
  const block = matched?.[1] ?? "";
  return {
    block,
    properties: parsed(block),
    body: matched === null ? content : content.slice(matched[0].length),
  };
}

export function normalized(name: string): string {
  return name.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}

export function canonicalWikiRoot(path: string): string {
  const absolute = resolve(path);
  try {
    return realpathSync.native(absolute);
  } catch {
    return absolute;
  }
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

export function hasLinkedTemplatesFolder(wikiRoot: string): boolean {
  return (
    lstatSync(join(wikiRoot, "templates"), {
      throwIfNoEntry: false,
    })?.isSymbolicLink() ?? false
  );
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

const rumdlFolderScanExtensions: ReadonlySet<string> = new Set([
  ".md",
  ".markdown",
  ".mdx",
  ".mkd",
  ".mkdn",
  ".mdown",
  ".mdwn",
  ".qmd",
  ".rmd",
]);

const ownedFolders = ["wiki", "templates"] as const;

export type OwnedFiles =
  | { readonly kind: "listed"; readonly files: readonly string[] }
  | { readonly kind: "unreadable-settings"; readonly reason: string }
  | { readonly kind: "linked"; readonly linkedPath: string };

type ExcludeGlobsResult =
  | { readonly ok: true; readonly globs: readonly Bun.Glob[] }
  | { readonly ok: false; readonly reason: string };

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  if (!Object.hasOwn(error, "code")) return undefined;
  const code: unknown = Reflect.get(error, "code");
  return typeof code === "string" ? code : undefined;
}

function errorReason(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== "") {
    return error.message.trim();
  }
  return String(error);
}

export type SettingsRead =
  | { readonly ok: true; readonly settings: unknown }
  | { readonly ok: false; readonly reason: string };

export function readRumdlSettings(configPath: string): SettingsRead {
  let raw: string;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT") return { ok: true, settings: {} };
    return {
      ok: false,
      reason: `Could not read rumdl settings file at ${configPath}: ${errorReason(error)}`,
    };
  }
  try {
    return { ok: true, settings: Bun.TOML.parse(raw) };
  } catch (error) {
    return {
      ok: false,
      reason: `Could not parse rumdl settings file at ${configPath}: ${errorReason(error)}`,
    };
  }
}

function excludeGlobsFromConfig(
  configPath: string | undefined,
): ExcludeGlobsResult {
  if (configPath === undefined) return { ok: true, globs: [] };
  const read = readRumdlSettings(configPath);
  if (!read.ok) return read;
  const globalSection = fieldsOf(fieldsOf(read.settings)?.["global"]);
  return {
    ok: true,
    globs: texts(globalSection?.["exclude"]).map(
      (pattern) => new Bun.Glob(pattern),
    ),
  };
}

export function filesMatching(
  files: readonly string[],
  pattern: RegExp,
): string[] {
  return files.filter((path) => pattern.test(readFileSync(path, "utf8")));
}

function isRumdlMarkdownName(name: string): boolean {
  return rumdlFolderScanExtensions.has(extname(name).toLowerCase());
}

type Walk = {
  readonly wikiRoot: string;
  readonly isExcluded: (wikiRelativePath: string) => boolean;
  readonly files: string[];
};

function walkFolder(walk: Walk, folder: string): string | null {
  const entries = readdirSync(folder, { withFileTypes: true }).sort(
    (left, right) =>
      left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
  for (const entry of entries) {
    const path = join(folder, entry.name);
    const wikiRelativePath = relative(walk.wikiRoot, path).replaceAll(
      "\\",
      "/",
    );
    if (entry.isSymbolicLink()) return wikiRelativePath;
    if (entry.isDirectory()) {
      const linked = walkFolder(walk, path);
      if (linked !== null) return linked;
    } else if (
      entry.isFile() &&
      isRumdlMarkdownName(entry.name) &&
      !walk.isExcluded(wikiRelativePath)
    ) {
      walk.files.push(path);
    }
  }
  return null;
}

function isRealFolder(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

export function ownedMarkdownFiles(
  wikiRoot: string,
  configPath?: string,
): OwnedFiles {
  const excluded = excludeGlobsFromConfig(configPath);
  if (!excluded.ok) {
    return { kind: "unreadable-settings", reason: excluded.reason };
  }
  const walk: Walk = {
    wikiRoot,
    isExcluded: (wikiRelativePath) =>
      excluded.globs.some((glob) => glob.match(wikiRelativePath)),
    files: [],
  };
  for (const folder of ownedFolders) {
    const path = join(wikiRoot, folder);
    if (!isRealFolder(path)) continue;
    const linked = walkFolder(walk, path);
    if (linked !== null) return { kind: "linked", linkedPath: linked };
  }
  return { kind: "listed", files: walk.files };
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
  if (overridePath !== undefined) {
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
    contactSources: collectContactHandles(properties).contactSources,
  };
}

function readMarkdownFile(wikiRoot: string, path: string): MarkdownFile {
  return parseNote(path, readFileSync(join(wikiRoot, path), "utf8"));
}

export function readFolderNotes(wikiRoot: string, folder: string): Note[] {
  const directory = resolve(wikiRoot, folder);
  if (!lstatSync(directory, { throwIfNoEntry: false })?.isDirectory())
    return [];
  return filesInWikiRoot(wikiRoot, folder)
    .filter((path) => path.endsWith(".md"))
    .map((path) => readMarkdownFile(wikiRoot, path));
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

export type MarkdownSection = {
  readonly name: string;
  readonly key: string;
  readonly body: string;
};

function nextFence(fence: string | null, line: string): string | null {
  const match = /^(```|~~~)/.exec(line);
  if (match === null) return fence;
  const marker = match[1] ?? "";
  if (fence === null) return marker;
  return fence === marker ? null : fence;
}

export function splitMarkdownSections(
  body: string,
  level: 2 | 3,
): { readonly preamble: string; readonly sections: MarkdownSection[] } {
  const prefix = level === 2 ? /^## (.+?)[ \t]*$/ : /^### (.+?)[ \t]*$/;
  const sections: MarkdownSection[] = [];
  const preambleLines: string[] = [];
  let fence: string | null = null;
  let current: string | null = null;
  let buffer: string[] = [];
  const flush = () => {
    if (current === null) return;
    sections.push({
      name: current,
      key: current.toLowerCase(),
      body: buffer.join("\n").trim(),
    });
  };
  for (const line of body.split("\n")) {
    fence = nextFence(fence, line);
    const heading = fence === null ? prefix.exec(line)?.[1]?.trim() : undefined;
    if (heading !== undefined) {
      flush();
      current = heading;
      buffer = [];
    } else {
      (current === null ? preambleLines : buffer).push(line);
    }
  }
  flush();
  return { preamble: preambleLines.join("\n").trim(), sections };
}

export function rawSectionsOf(note: Note): Map<string, string> {
  const sections = new Map<string, string>();
  for (const section of splitMarkdownSections(bodyOf(note), 2).sections) {
    const existing = sections.get(section.key);
    sections.set(
      section.key,
      existing === undefined ? section.body : `${existing}\n${section.body}`,
    );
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
