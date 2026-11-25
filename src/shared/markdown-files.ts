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
import { join, relative, resolve } from "node:path";
import {
  asWritten,
  bodyOf,
  folderOf,
  normalized,
  parseHeader,
  parseNote,
  rawSectionsOf,
  sectionBodies,
  sectionsOf,
  splitMarkdownSections,
} from "./markdown-sections.ts";
import type {
  MarkdownFile,
  MarkdownSection,
  Note,
} from "./markdown-sections.ts";
import {
  errorCode,
  errorReason,
  isRumdlMarkdownName,
  nativeRumdlPackageNames,
  parseRumdlExcludeGlobs,
} from "./rumdl-config.ts";
import type { ExcludeGlobsResult, OwnedFiles } from "./rumdl-config.ts";

export {
  asWritten,
  bodyOf,
  folderOf,
  normalized,
  parseHeader,
  parseNote,
  rawSectionsOf,
  sectionBodies,
  sectionsOf,
  splitMarkdownSections,
};
export type { MarkdownFile, MarkdownSection, Note };

export type FamilyTemplateFile = {
  readonly path: string;
  readonly text: string | null;
};

export type RenameInputs = {
  readonly markdownFiles: readonly MarkdownFile[];
  readonly texts: ReadonlyMap<string, string>;
  readonly paths: ReadonlySet<string>;
};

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

export function isExecutableFile(path: string): boolean {
  const info = statSync(path, { throwIfNoEntry: false });
  if (info === undefined || !info.isFile()) return false;
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export type { OwnedFiles };

const ownedFolders = ["wiki", "templates"] as const;

function excludeGlobsFromConfig(
  configPath: string | undefined,
): ExcludeGlobsResult {
  if (configPath === undefined) return { ok: true, globs: [] };
  let raw: string;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT") return { ok: true, globs: [] };
    return {
      ok: false,
      reason: `Could not read rumdl settings file at ${configPath}: ${errorReason(error)}`,
    };
  }
  return parseRumdlExcludeGlobs(configPath, raw);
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

function nativeRumdlBinary(repoRoot: string): string | null {
  for (const name of nativeRumdlPackageNames()) {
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

export function readTextIfExists(
  wikiRoot: string,
  relativePath: string,
): string | null {
  const full = join(wikiRoot, relativePath);
  return existsSync(full) ? readFileSync(full, "utf8") : null;
}

export function pathExistsInWiki(
  wikiRoot: string,
  relativePath: string,
): boolean {
  return existsSync(join(wikiRoot, relativePath));
}

export function blockingParentPath(
  wikiRoot: string,
  relativePath: string,
): string | null {
  const parts = relativePath.split("/");
  for (let index = 1; index < parts.length; index += 1) {
    const ancestor = parts.slice(0, index).join("/");
    const info = lstatSync(join(wikiRoot, ancestor), {
      throwIfNoEntry: false,
    });
    if (info !== undefined && !info.isDirectory()) return ancestor;
  }
  return null;
}

export function readWikiMarkdownTexts(
  wikiRoot: string,
  excludeFolder: string,
): ReadonlyMap<string, string> {
  const paths = ownedFolders.flatMap((folder) =>
    filesInWikiRoot(wikiRoot, folder).filter(
      (path) => isRumdlMarkdownName(path) && folderOf(path) !== excludeFolder,
    ),
  );
  return new Map(
    paths.map((path) => [path, readFileSync(join(wikiRoot, path), "utf8")]),
  );
}
