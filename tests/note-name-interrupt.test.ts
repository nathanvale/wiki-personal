import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  watch,
} from "node:fs";
import { join, relative } from "node:path";
import { stopProcess } from "../scripts/test-run.ts";
import { parseJson, readNumber, readRecord } from "./support/json.ts";
import {
  fingerprint,
  readResultFields,
  root,
  wikiFixture,
} from "./support/wiki.ts";

function runNoteNameWithState(stateHome: string, ...args: string[]) {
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

function runNoteName(...args: string[]) {
  return runNoteNameWithState(wikiFixture({}), ...args);
}

type InterruptNote = {
  readonly from: string;
  readonly to: string;
  readonly content: string;
  readonly bytes: Buffer;
};

type KillTrigger =
  | { readonly kind: "delay"; readonly ms: number }
  | { readonly kind: "first-destination" }
  | { readonly kind: "first-source-removed" }
  | { readonly kind: "all-sources-removed" };

function buildInterruptNotes(count: number): readonly InterruptNote[] {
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

function buildInterruptFixtureFiles(
  notes: readonly InterruptNote[],
): Record<string, string> {
  const files: Record<string, string> = Object.fromEntries(
    notes.map((note) => [note.from, note.content]),
  );
  files["wiki/reference/peer-note.md"] = [
    "---",
    "family: reference",
    "tags: [vault-pilot]",
    'summary: "Peer note staying in reference."',
    "---",
    "",
    "# Peer note",
    "",
    "Durable reference fact.",
    "",
  ].join("\n");
  files["wiki/systems/runbook.md"] = [
    "---",
    "family: system",
    "tags: [vault-pilot]",
    'summary: "Runbook linking to moved notes."',
    "---",
    "",
    "# Runbook",
    "",
    "- First [old-01](../reference/old-01.md)",
    "- Middle [old-10](../reference/old-10.md)",
    "- Last [old-20](../reference/old-20.md)",
    "",
  ].join("\n");
  files["wiki/research/earlier-note.md"] = [
    "---",
    "family: research",
    'created: "2026-09-01"',
    'replaced_by: "old-01.md"',
    "tags: [vault-pilot]",
    'summary: "Earlier research note."',
    "---",
    "",
    "# Earlier note",
    "",
    "Superseded.",
    "",
  ].join("\n");
  files["startup.md"] = [
    "# Startup",
    "",
    "- Read `$HOME/code/wiki-personal/wiki/reference/old-01.md` first.",
    "- Also read `$HOME/code/wiki-personal/wiki/reference/old-20.md`.",
    "",
  ].join("\n");
  return files;
}

function wikiSnapshot(folder: string): readonly string[] {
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

function hasExactBytes(path: string, expected: Buffer): boolean {
  if (!existsSync(path)) return false;
  return readFileSync(path).equals(expected);
}

function triggerMatched(
  trigger: KillTrigger,
  fixture: string,
  notes: readonly InterruptNote[],
): boolean {
  if (trigger.kind === "first-destination") {
    return notes.some((note) => existsSync(join(fixture, note.to)));
  }
  if (trigger.kind === "first-source-removed") {
    return notes.some((note) => !existsSync(join(fixture, note.from)));
  }
  if (trigger.kind === "all-sources-removed") {
    return notes.every((note) => !existsSync(join(fixture, note.from)));
  }
  return false;
}

async function waitForTrigger(
  trigger: KillTrigger,
  fixture: string,
  notes: readonly InterruptNote[],
  child: ReturnType<typeof Bun.spawn>,
): Promise<void> {
  if (trigger.kind === "delay") {
    if (trigger.ms === 0) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, trigger.ms);
      void child.exited.then(done);
    });
    return;
  }
  if (triggerMatched(trigger, fixture, notes)) return;
  await new Promise<void>((resolve) => {
    const check = () => {
      if (triggerMatched(trigger, fixture, notes)) done();
    };
    const watcher = watch(join(fixture, "wiki"), { recursive: true }, check);
    const poll = setInterval(check, 1);
    const done = () => {
      clearInterval(poll);
      clearTimeout(limit);
      watcher.close();
      resolve();
    };
    const limit = setTimeout(done, 10_000);
    void child.exited.then(done);
    check();
  });
}

test("an apply killed at any moment loses no note and finishes on a rerun", async () => {
  const notes = buildInterruptNotes(20);
  const files = buildInterruptFixtureFiles(notes);

  const control = wikiFixture(files);
  const controlApplied = runNoteName("note-name", "apply", "--wiki", control);
  expect({
    exitCode: controlApplied.exitCode,
    causeCode: controlApplied.causeCode,
  }).toEqual({
    exitCode: 0,
    causeCode: "SUCCESS_COMPLETED",
  });
  const controlSnapshot = wikiSnapshot(control);
  const controlMovedBytes = new Map(
    notes.map((note) => [note.to, readFileSync(join(control, note.to))]),
  );
  const stationaryPaths = [
    "wiki/reference/peer-note.md",
    "wiki/systems/runbook.md",
    "wiki/research/earlier-note.md",
    "startup.md",
  ] as const;
  const stationaryBeforeBytes = new Map(
    stationaryPaths.map((path) => [
      path,
      Buffer.from(files[path] ?? "", "utf8"),
    ]),
  );
  const stationaryAfterBytes = new Map(
    stationaryPaths.map((path) => [path, readFileSync(join(control, path))]),
  );

  const triggers: readonly KillTrigger[] = [
    { kind: "delay", ms: 0 },
    { kind: "first-destination" },
    { kind: "first-source-removed" },
    { kind: "all-sources-removed" },
    { kind: "delay", ms: 40 },
    { kind: "delay", ms: 100 },
    { kind: "delay", ms: 180 },
    { kind: "delay", ms: 300 },
  ];

  for (const trigger of triggers) {
    const fixture = wikiFixture(files);
    const stateHome = wikiFixture({});
    const child = Bun.spawn(
      [
        "bun",
        "run",
        "start",
        "note-name",
        "apply",
        "--wiki",
        fixture,
        "--json",
      ],
      {
        cwd: root,
        env: { ...process.env, XDG_STATE_HOME: stateHome },
        stdout: "pipe",
        stderr: "pipe",
        detached: true,
      },
    );
    let killedExitCode: number | null;
    try {
      await waitForTrigger(trigger, fixture, notes, child);
      stopProcess(child.pid, true, "SIGKILL");
      killedExitCode = await child.exited;
    } finally {
      stopProcess(child.pid, true, "SIGKILL");
      await child.exited;
    }
    if (trigger.kind === "all-sources-removed") {
      expect(killedExitCode).not.toBe(0);
    }

    for (const note of notes) {
      const rewrittenBytes = controlMovedBytes.get(note.to);
      const preserved =
        hasExactBytes(join(fixture, note.from), note.bytes) ||
        hasExactBytes(join(fixture, note.to), note.bytes) ||
        (rewrittenBytes !== undefined &&
          hasExactBytes(join(fixture, note.to), rewrittenBytes));
      expect(preserved).toBe(true);
    }
    for (const path of stationaryPaths) {
      const beforeBytes = stationaryBeforeBytes.get(path);
      const afterBytes = stationaryAfterBytes.get(path);
      const preserved =
        (beforeBytes !== undefined &&
          hasExactBytes(join(fixture, path), beforeBytes)) ||
        (afterBytes !== undefined &&
          hasExactBytes(join(fixture, path), afterBytes));
      expect(preserved).toBe(true);
    }

    const rerun = runNoteNameWithState(
      stateHome,
      "note-name",
      "apply",
      "--wiki",
      fixture,
    );
    expect({
      exitCode: rerun.exitCode,
      causeCode: rerun.causeCode,
    }).toEqual({
      exitCode: 0,
      causeCode: "SUCCESS_COMPLETED",
    });
    expect(wikiSnapshot(fixture)).toEqual(controlSnapshot);

    const followUp = runNoteNameWithState(
      stateHome,
      "note-name",
      "apply",
      "--wiki",
      fixture,
    );
    expect({
      exitCode: followUp.exitCode,
      causeCode: followUp.causeCode,
      changeCount: readNumber(followUp.data?.["changeCount"], "changeCount"),
    }).toEqual({
      exitCode: 0,
      causeCode: "SUCCESS_COMPLETED",
      changeCount: 0,
    });
  }
}, 30_000);

test("destination with different bytes from its source still refuses with DOMAIN_NOTE_NAME_COLLISION and changes nothing", () => {
  const sourceNote = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "Source note moving to moved-note.md."',
    "---",
    "",
    "# Moved note",
    "",
    "Source body bytes.",
    "",
  ].join("\n");
  const differentDestinationNote = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "Existing note with different bytes."',
    "---",
    "",
    "# Moved note",
    "",
    "Different destination body bytes.",
    "",
  ].join("\n");

  const sameTitleDiffBytes = wikiFixture({
    "wiki/reference/old.md": sourceNote,
    "wiki/research/moved-note.md": differentDestinationNote,
  });
  const beforeSameTitle = fingerprint(sameTitleDiffBytes);
  for (const verb of ["plan", "apply"] as const) {
    const res = runNoteName("note-name", verb, "--wiki", sameTitleDiffBytes);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
    expect(fingerprint(sameTitleDiffBytes)).toBe(beforeSameTitle);
  }
});
