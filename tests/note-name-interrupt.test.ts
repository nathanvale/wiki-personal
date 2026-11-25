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

function snapshotFromFiles(
  files: Readonly<Record<string, string>>,
): readonly string[] {
  return Object.entries(files)
    .map(([path, content]) => {
      const hash = createHash("sha256").update(content, "utf8").digest("hex");
      return `${path}:${hash}`;
    })
    .sort();
}

function buildExpectedInterruptFiles(
  notes: readonly InterruptNote[],
): Record<string, string> {
  const files: Record<string, string> = {};
  for (const note of notes) {
    files[note.to] = note.content.replace(
      "[peer](./peer-note.md)",
      "[peer](../reference/peer-note.md)",
    );
  }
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
    "- First [old-01](../research/moved-note-01.md)",
    "- Middle [old-10](../research/moved-note-10.md)",
    "- Last [old-20](../research/moved-note-20.md)",
    "",
  ].join("\n");
  files["wiki/research/earlier-note.md"] = [
    "---",
    "family: research",
    'created: "2026-09-01"',
    'replaced_by: "moved-note-01.md"',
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
    "- Read `$HOME/code/wiki-personal/wiki/research/moved-note-01.md` first.",
    "- Also read `$HOME/code/wiki-personal/wiki/research/moved-note-20.md`.",
    "",
  ].join("\n");
  return files;
}

function allWikiFiles(folder: string): readonly string[] {
  const walk = (dir: string): string[] => {
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .sort()
      .flatMap((name) => {
        const child = join(dir, name);
        if (statSync(child).isDirectory()) return walk(child);
        return [child];
      });
  };
  return walk(join(folder, "wiki"));
}

function hasAnyBytesOnDisk(folder: string, expected: Buffer): boolean {
  return allWikiFiles(folder).some((file) =>
    readFileSync(file).equals(expected),
  );
}

function hasStageFile(folder: string): boolean {
  return allWikiFiles(folder).some((file) =>
    file.includes(".note-name-stage-"),
  );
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
    return (
      hasStageFile(fixture) ||
      notes.some((note) => hasExactBytes(join(fixture, note.to), note.bytes))
    );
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
): Promise<boolean> {
  if (trigger.kind === "delay") {
    if (trigger.ms === 0) return true;
    let exitedBeforeTimer = false;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, trigger.ms);
      void child.exited.then(() => {
        exitedBeforeTimer = true;
        done();
      });
    });
    return !exitedBeforeTimer;
  }
  if (triggerMatched(trigger, fixture, notes)) return true;
  let reached = false;
  await new Promise<void>((resolve) => {
    const check = () => {
      if (triggerMatched(trigger, fixture, notes)) {
        reached = true;
        done();
      }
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
  return reached;
}

test("an apply killed at any moment loses no note and finishes on a rerun", async () => {
  const notes = buildInterruptNotes(20);
  const files = buildInterruptFixtureFiles(notes);
  const expectedFiles = buildExpectedInterruptFiles(notes);
  const expectedSnapshot = snapshotFromFiles(expectedFiles);
  const expectedMovedBytes = new Map(
    notes.map((note) => [
      note.to,
      Buffer.from(expectedFiles[note.to] ?? "", "utf8"),
    ]),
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
    stationaryPaths.map((path) => [
      path,
      Buffer.from(expectedFiles[path] ?? "", "utf8"),
    ]),
  );

  const triggers: readonly KillTrigger[] = [
    { kind: "delay", ms: 0 },
    { kind: "first-destination" },
    { kind: "first-source-removed" },
    { kind: "all-sources-removed" },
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
    let reached = false;
    try {
      reached = await waitForTrigger(trigger, fixture, notes, child);
      stopProcess(child.pid, true, "SIGKILL");
      killedExitCode = await child.exited;
    } finally {
      stopProcess(child.pid, true, "SIGKILL");
      await child.exited;
    }
    expect(reached).toBe(true);
    if (trigger.kind !== "delay") {
      expect(killedExitCode).not.toBe(0);
    }

    for (const note of notes) {
      const rewrittenBytes = expectedMovedBytes.get(note.to);
      const preserved =
        hasAnyBytesOnDisk(fixture, note.bytes) ||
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
    expect(wikiSnapshot(fixture)).toEqual(expectedSnapshot);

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

function buildOverlapNote(
  title: string,
  marker: string,
  linkTarget: string,
): string {
  const padding = `${`Overlap padding for ${marker}.\n`.repeat(4000)}`;
  return [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    `summary: "Overlap note ${marker}."`,
    "---",
    "",
    `# ${title}`,
    "",
    `Unique marker ${marker}. See [next](${linkTarget}).`,
    "",
    padding,
  ].join("\n");
}

async function waitForOverlapKillPoint(
  fixture: string,
  watchPaths: readonly { readonly path: string; readonly bytes: Buffer }[],
  child: ReturnType<typeof Bun.spawn>,
): Promise<boolean> {
  const matched = () =>
    hasStageFile(fixture) ||
    watchPaths.some((entry) =>
      hasExactBytes(join(fixture, entry.path), entry.bytes),
    );
  if (matched()) return true;
  let reached = false;
  await new Promise<void>((resolve) => {
    const check = () => {
      if (matched()) {
        reached = true;
        done();
      }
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
  return reached;
}

test("R2 P0: overlapping moves (chain, swap, and 3-cycle) preserve every note on disk at confirmed kill points and finish to an independent oracle", async () => {
  const extraNotes = buildInterruptNotes(12);
  const extraFiles: Record<string, string> = Object.fromEntries(
    extraNotes.map((note) => [note.from, note.content]),
  );
  const extraExpected: Record<string, string> = Object.fromEntries(
    extraNotes.map((note) => [
      note.to,
      note.content.replace(
        "[peer](./peer-note.md)",
        "[peer](../reference/peer-note.md)",
      ),
    ]),
  );
  const peerFile = [
    "---",
    "family: reference",
    "tags: [vault-pilot]",
    'summary: "Peer note."',
    "---",
    "",
    "# Peer note",
    "",
    "Fact.",
    "",
  ].join("\n");

  const chainA = buildOverlapNote("Note B", "CHAIN-A", "./note-b.md");
  const chainB = buildOverlapNote("Note C", "CHAIN-B", "./note-c.md");
  const chainC = buildOverlapNote("Note D", "CHAIN-C", "./note-a.md");
  const swapA = buildOverlapNote("Swap B", "SWAP-A", "./swap-b.md");
  const swapB = buildOverlapNote("Swap A", "SWAP-B", "./swap-a.md");
  const cycleA = buildOverlapNote("Cycle B", "CYCLE-A", "./cycle-b.md");
  const cycleB = buildOverlapNote("Cycle C", "CYCLE-B", "./cycle-c.md");
  const cycleC = buildOverlapNote("Cycle A", "CYCLE-C", "./cycle-a.md");

  const scenarios = [
    {
      name: "chain",
      files: {
        ...extraFiles,
        "wiki/reference/peer-note.md": peerFile,
        "wiki/research/note-a.md": chainA,
        "wiki/research/note-b.md": chainB,
        "wiki/research/note-c.md": chainC,
      },
      expected: {
        ...extraExpected,
        "wiki/reference/peer-note.md": peerFile,
        "wiki/research/note-b.md": chainA.replace(
          "[next](./note-b.md)",
          "[next](./note-c.md)",
        ),
        "wiki/research/note-c.md": chainB.replace(
          "[next](./note-c.md)",
          "[next](./note-d.md)",
        ),
        "wiki/research/note-d.md": chainC.replace(
          "[next](./note-a.md)",
          "[next](./note-b.md)",
        ),
      },
      originals: [
        {
          to: "wiki/research/note-b.md",
          bytes: Buffer.from(chainA, "utf8"),
        },
        {
          to: "wiki/research/note-c.md",
          bytes: Buffer.from(chainB, "utf8"),
        },
        {
          to: "wiki/research/note-d.md",
          bytes: Buffer.from(chainC, "utf8"),
        },
      ],
      watchPoints: [
        {
          path: "wiki/research/note-b.md",
          bytes: Buffer.from(chainA, "utf8"),
        },
      ],
    },
    {
      name: "swap",
      files: {
        ...extraFiles,
        "wiki/reference/peer-note.md": peerFile,
        "wiki/research/swap-a.md": swapA,
        "wiki/research/swap-b.md": swapB,
      },
      expected: {
        ...extraExpected,
        "wiki/reference/peer-note.md": peerFile,
        "wiki/research/swap-b.md": swapA.replace(
          "[next](./swap-b.md)",
          "[next](./swap-a.md)",
        ),
        "wiki/research/swap-a.md": swapB.replace(
          "[next](./swap-a.md)",
          "[next](./swap-b.md)",
        ),
      },
      originals: [
        {
          to: "wiki/research/swap-b.md",
          bytes: Buffer.from(swapA, "utf8"),
        },
        {
          to: "wiki/research/swap-a.md",
          bytes: Buffer.from(swapB, "utf8"),
        },
      ],
      watchPoints: [
        {
          path: "wiki/research/swap-b.md",
          bytes: Buffer.from(swapA, "utf8"),
        },
      ],
    },
    {
      name: "3-cycle",
      files: {
        ...extraFiles,
        "wiki/reference/peer-note.md": peerFile,
        "wiki/research/cycle-a.md": cycleA,
        "wiki/research/cycle-b.md": cycleB,
        "wiki/research/cycle-c.md": cycleC,
      },
      expected: {
        ...extraExpected,
        "wiki/reference/peer-note.md": peerFile,
        "wiki/research/cycle-b.md": cycleA.replace(
          "[next](./cycle-b.md)",
          "[next](./cycle-c.md)",
        ),
        "wiki/research/cycle-c.md": cycleB.replace(
          "[next](./cycle-c.md)",
          "[next](./cycle-a.md)",
        ),
        "wiki/research/cycle-a.md": cycleC.replace(
          "[next](./cycle-a.md)",
          "[next](./cycle-b.md)",
        ),
      },
      originals: [
        {
          to: "wiki/research/cycle-b.md",
          bytes: Buffer.from(cycleA, "utf8"),
        },
        {
          to: "wiki/research/cycle-c.md",
          bytes: Buffer.from(cycleB, "utf8"),
        },
        {
          to: "wiki/research/cycle-a.md",
          bytes: Buffer.from(cycleC, "utf8"),
        },
      ],
      watchPoints: [
        {
          path: "wiki/research/cycle-b.md",
          bytes: Buffer.from(cycleA, "utf8"),
        },
      ],
    },
  ] as const;

  for (const scenario of scenarios) {
    const fixture = wikiFixture(scenario.files);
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
    let reached = false;
    let killedExitCode: number | null;
    try {
      reached = await waitForOverlapKillPoint(
        fixture,
        scenario.watchPoints,
        child,
      );
      stopProcess(child.pid, true, "SIGKILL");
      killedExitCode = await child.exited;
    } finally {
      stopProcess(child.pid, true, "SIGKILL");
      await child.exited;
    }
    expect({ scenario: scenario.name, reached }).toEqual({
      scenario: scenario.name,
      reached: true,
    });
    expect(killedExitCode).not.toBe(0);

    for (const orig of scenario.originals) {
      const expectedAfterBytes = Buffer.from(
        scenario.expected[orig.to] ?? "",
        "utf8",
      );
      const preserved =
        hasAnyBytesOnDisk(fixture, orig.bytes) ||
        hasExactBytes(join(fixture, orig.to), expectedAfterBytes);
      expect({ scenario: scenario.name, to: orig.to, preserved }).toEqual({
        scenario: scenario.name,
        to: orig.to,
        preserved: true,
      });
    }

    const rerun = runNoteNameWithState(
      stateHome,
      "note-name",
      "apply",
      "--wiki",
      fixture,
    );
    expect({
      scenario: scenario.name,
      exitCode: rerun.exitCode,
      causeCode: rerun.causeCode,
    }).toEqual({
      scenario: scenario.name,
      exitCode: 0,
      causeCode: "SUCCESS_COMPLETED",
    });
    expect(wikiSnapshot(fixture)).toEqual(snapshotFromFiles(scenario.expected));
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
