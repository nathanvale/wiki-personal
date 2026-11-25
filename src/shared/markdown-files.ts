import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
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
import { matchesRecordedHash, sha256Bytes } from "./note-hashes.ts";
import type { MoveApplyOptions, MoveSnapshot } from "./note-hashes.ts";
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

export function filesHaveEqualBytes(
  wikiRoot: string,
  leftPath: string,
  rightPath: string,
): boolean {
  const leftFull = join(wikiRoot, leftPath);
  const rightFull = join(wikiRoot, rightPath);
  if (!isFile(leftFull) || !isFile(rightFull)) return false;
  return readFileSync(leftFull).equals(readFileSync(rightFull));
}

export function readBytesInWiki(
  wikiRoot: string,
  relativePath: string,
): Buffer {
  return readFileSync(join(wikiRoot, relativePath));
}

const atomicTempSuffix = ".note-name-tmp";

function tempPathFor(destination: string): string {
  return `${destination}${atomicTempSuffix}`;
}

function writeFileAtomicVerified(destination: string, bytes: Buffer): void {
  const temp = tempPathFor(destination);
  writeFileSync(temp, bytes);
  if (!readFileSync(temp).equals(bytes)) {
    rmSync(temp, { force: true });
    throw new Error(`Temporary read-back mismatch for ${destination}.`);
  }
  renameSync(temp, destination);
  if (!readFileSync(destination).equals(bytes)) {
    throw new Error(`Destination read-back mismatch for ${destination}.`);
  }
}

type PlannedMoveSnapshot = MoveSnapshot & {
  readonly alreadyWritten: boolean;
};

function snapshotForMove(
  wikiRoot: string,
  move: { readonly from: string; readonly to: string },
  options?: MoveApplyOptions,
): PlannedMoveSnapshot {
  const toFull = join(wikiRoot, move.to);
  if (isFile(toFull)) {
    const existingBytes = readFileSync(toFull);
    if (
      matchesRecordedHash(
        move.to,
        sha256Bytes(existingBytes),
        options?.moveHashes,
        options?.targetHashes,
      )
    ) {
      return {
        from: move.from,
        to: move.to,
        bytes: existingBytes,
        alreadyWritten: true,
      };
    }
  }
  const sourceBytes = readFileSync(join(wikiRoot, move.from));
  const alreadyWritten =
    isFile(toFull) && readFileSync(toFull).equals(sourceBytes);
  return {
    from: move.from,
    to: move.to,
    bytes: sourceBytes,
    alreadyWritten,
  };
}

export function applyMovesOnDisk(
  wikiRoot: string,
  moves: readonly { readonly from: string; readonly to: string }[],
  options?: MoveApplyOptions,
): readonly MoveSnapshot[] {
  const snapshots: PlannedMoveSnapshot[] = moves.map((move) =>
    snapshotForMove(wikiRoot, move, options),
  );
  const sources = new Set(moves.map((move) => move.from));
  const targets = new Set(moves.map((move) => move.to));
  for (const snapshot of snapshots) {
    mkdirSync(dirname(join(wikiRoot, snapshot.to)), { recursive: true });
  }
  const ordered = [
    ...snapshots.filter((snapshot) => !sources.has(snapshot.to)),
    ...snapshots.filter((snapshot) => sources.has(snapshot.to)),
  ];
  for (const snapshot of ordered) {
    const destination = join(wikiRoot, snapshot.to);
    if (snapshot.alreadyWritten) {
      rmSync(tempPathFor(destination), { force: true });
      continue;
    }
    writeFileAtomicVerified(destination, snapshot.bytes);
  }
  for (const snapshot of snapshots) {
    if (!targets.has(snapshot.from)) {
      const source = join(wikiRoot, snapshot.from);
      rmSync(source, { force: true });
      rmSync(tempPathFor(source), { force: true });
    }
  }
  return snapshots.map(({ from, to, bytes }) => ({ from, to, bytes }));
}

export function verifyMovesOnDisk(
  wikiRoot: string,
  snapshots: readonly MoveSnapshot[],
): boolean {
  const targets = new Set(snapshots.map((snapshot) => snapshot.to));
  for (const snapshot of snapshots) {
    const destination = join(wikiRoot, snapshot.to);
    if (!existsSync(destination)) return false;
    if (!readFileSync(destination).equals(snapshot.bytes)) return false;
    if (
      !targets.has(snapshot.from) &&
      existsSync(join(wikiRoot, snapshot.from))
    ) {
      return false;
    }
  }
  return true;
}

export function applyTextUpdatesOnDisk(
  wikiRoot: string,
  updates: ReadonlyMap<string, string>,
  staleTempPaths: readonly string[] = [],
): void {
  for (const [relativePath, content] of updates) {
    const full = join(wikiRoot, relativePath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileAtomicVerified(full, Buffer.from(content, "utf8"));
  }
  for (const relativePath of staleTempPaths) {
    rmSync(tempPathFor(join(wikiRoot, relativePath)), { force: true });
  }
}

export function verifyTextUpdatesOnDisk(
  wikiRoot: string,
  updates: ReadonlyMap<string, string>,
): boolean {
  for (const [relativePath, content] of updates) {
    const full = join(wikiRoot, relativePath);
    if (!existsSync(full)) return false;
    if (readFileSync(full, "utf8") !== content) return false;
  }
  return true;
}
