import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parseJson, readRecord } from "./json.ts";
import { readResultFields, root, wikiFixture } from "./wiki.ts";

export type InterruptNote = {
  readonly from: string;
  readonly to: string;
  readonly content: string;
  readonly bytes: Buffer;
};

export function runNoteNameWithState(stateHome: string, ...args: string[]) {
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: root,
    env: { ...process.env, XDG_STATE_HOME: stateHome },
    stdout: "pipe",
    stderr: "pipe",
  });
  const parsed = readRecord(
    parseJson(run.stdout.toString(), "envelope"),
    "envelope",
  );
  const fields = readResultFields(
    readRecord(parsed["result"], "envelope.result"),
    "envelope.result",
  );
  return { exitCode: run.exitCode, ...fields };
}

export function runNoteName(...args: string[]) {
  return runNoteNameWithState(wikiFixture({}), ...args);
}

export function buildInterruptNotes(count: number): readonly InterruptNote[] {
  const padding = `${"Interrupt safety body line with deterministic filler text.\n".repeat(4000)}`;
  const notes: InterruptNote[] = [];
  for (let index = 1; index <= count; index += 1) {
    const label = String(index).padStart(2, "0");
    const from = `wiki/reference/old-${label}.md`;
    const to = `wiki/research/moved-note-${label}.md`;
    const content = [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      `summary: "Interrupt test note ${label}."`,
      "---",
      "",
      `# Moved note ${label}`,
      "",
      `Unique marker for note ${label}. See [peer](./peer-note.md).`,
      "",
      padding,
    ].join("\n");
    notes.push({ from, to, content, bytes: Buffer.from(content, "utf8") });
  }
  return notes;
}

export function wikiSnapshot(folder: string): readonly string[] {
  const walk = (dir: string): string[] => {
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .sort()
      .flatMap((name) => {
        const child = join(dir, name);
        if (statSync(child).isDirectory()) return walk(child);
        const rel = relative(folder, child).replaceAll("\\", "/");
        const hash = createHash("sha256")
          .update(readFileSync(child))
          .digest("hex");
        return [`${rel}:${hash}`];
      });
  };
  const entries = walk(join(folder, "wiki"));
  const startupPath = join(folder, "startup.md");
  if (existsSync(startupPath)) {
    const hash = createHash("sha256")
      .update(readFileSync(startupPath))
      .digest("hex");
    entries.push(`startup.md:${hash}`);
  }
  return entries.sort();
}

export function snapshotFromFiles(
  files: Readonly<Record<string, string>>,
): readonly string[] {
  return Object.entries(files)
    .map(([path, content]) => {
      const hash = createHash("sha256").update(content, "utf8").digest("hex");
      return `${path}:${hash}`;
    })
    .sort();
}

function allWikiFiles(folder: string): readonly string[] {
  const walk = (dir: string): string[] => {
    if (!existsSync(dir)) return [];
    let entries: string[];
    try {
      entries = readdirSync(dir).sort();
    } catch {
      return [];
    }
    return entries.flatMap((name) => {
      const child = join(dir, name);
      const info = statSync(child, { throwIfNoEntry: false });
      if (info === undefined) return [];
      if (info.isDirectory()) return walk(child);
      return [child];
    });
  };
  return walk(join(folder, "wiki"));
}

export function hasAnyBytesOnDisk(folder: string, expected: Buffer): boolean {
  return allWikiFiles(folder).some((file) => {
    try {
      return readFileSync(file).equals(expected);
    } catch {
      return false;
    }
  });
}

export function hasStageFile(folder: string): boolean {
  return allWikiFiles(folder).some((file) =>
    file.includes(".note-name-stage-"),
  );
}

export function hasExactBytes(path: string, expected: Buffer): boolean {
  try {
    return readFileSync(path).equals(expected);
  } catch {
    return false;
  }
}
