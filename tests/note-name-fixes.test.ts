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
import {
  applyMovesOnDisk,
  verifyMovesOnDisk,
} from "../src/shared/markdown-files.ts";
import { parseJson, readNumber, readRecord } from "./support/json.ts";
import { runNotesCheck } from "./support/notes-check.ts";
import {
  envelopeData,
  fingerprint,
  readResultFields,
  root,
  wiki,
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

test("P0: note-name plan refuses a blocking non-folder parent and applyMovesOnDisk preserves sources on destination failure", () => {
  const originalContent = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "A note whose destination parent is blocked by a regular file."',
    "---",
    "",
    "# Moved note",
    "",
    "Original bytes.",
    "",
  ].join("\n");
  const fixture = wikiFixture({
    "wiki/reference/old.md": originalContent,
    "wiki/research": "blocking-file",
  });
  const before = fingerprint(fixture);

  const planned = runNoteName("note-name", "plan", "--wiki", fixture);
  expect(planned.exitCode).toBe(3);
  expect(planned.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
  expect(fingerprint(fixture)).toBe(before);

  const applied = runNoteName("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(3);
  expect(applied.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
  expect(existsSync(join(fixture, "wiki/reference/old.md"))).toBe(true);
  expect(readFileSync(join(fixture, "wiki/reference/old.md"), "utf8")).toBe(
    originalContent,
  );

  expect(() =>
    applyMovesOnDisk(fixture, [
      { from: "wiki/reference/old.md", to: "wiki/research/moved-note.md" },
    ]),
  ).toThrow(/EEXIST|ENOTDIR/);
  expect(existsSync(join(fixture, "wiki/reference/old.md"))).toBe(true);
  expect(readFileSync(join(fixture, "wiki/reference/old.md"), "utf8")).toBe(
    originalContent,
  );
});

test("P1: move confirmation compares destination bytes against source snapshots", () => {
  const fixture = wikiFixture({
    "wiki/research/moved-note.md": "corrupted destination bytes\n",
  });
  const mismatched = [
    {
      from: "wiki/reference/old.md",
      to: "wiki/research/moved-note.md",
      bytes: Buffer.from("original source bytes\n"),
    },
  ];
  expect(verifyMovesOnDisk(fixture, mismatched)).toBe(false);

  const matching = [
    {
      from: "wiki/reference/old.md",
      to: "wiki/research/moved-note.md",
      bytes: Buffer.from("corrupted destination bytes\n"),
    },
  ];
  expect(verifyMovesOnDisk(fixture, matching)).toBe(true);
});

test("P1: note-name apply preserves percent-encoding, indented code blocks, CRLF line endings, and rewrites multiline and blockquoted reference definitions", () => {
  const crlfNote = [
    "---",
    "family: research",
    'created: "2026-09-09"',
    "tags: [vault-pilot]",
    'summary: "CRLF note with encoded asset, indented code, and reference definitions."',
    "---",
    "",
    "# Moved note",
    "",
    "Asset link: [Asset](./my%20image.png)",
    "",
    "    [literal](./peer-note.md)",
    "",
    "```markdown",
    "[fenced](./peer-note.md)",
    "```",
    "",
    "<!--",
    "[commented](./peer-note.md)",
    "-->",
    "",
    "Multiline ref: [multi][multi-ref]",
    "",
    "> Quoted ref: [quoted][bq-ref]",
    ">",
    "> [bq-ref]: ./peer-note.md",
    "",
    "[multi-ref]:",
    "  ./peer-note.md",
    '  "Multi title"',
    "",
  ].join("\r\n");

  const fixture = wikiFixture({
    "wiki/reference/old.md": crlfNote,
    "wiki/reference/peer-note.md": [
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
    ].join("\n"),
    "wiki/reference/my image.png": "png-bytes",
    "wiki/systems/runbook.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "Runbook with indented code and multiline/blockquoted refs."',
      "---",
      "",
      "# Runbook",
      "",
      "    [example](../reference/old.md)",
      "",
      "Use [multi][old-multi].",
      "",
      "> Use [quoted][old-bq].",
      ">",
      "> [old-bq]: ../reference/old.md",
      "",
      "[old-multi]:",
      "  ../reference/old.md",
      "",
    ].join("\n"),
  });

  const applied = runNoteName("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(0);
  expect(applied.causeCode).toBe("SUCCESS_COMPLETED");

  const movedAfter = readFileSync(
    join(fixture, "wiki/research/moved-note.md"),
    "utf8",
  );
  expect(movedAfter).toContain("[Asset](../reference/my%20image.png)");
  expect(movedAfter).toContain("    [literal](./peer-note.md)");
  expect(movedAfter).toContain("> [bq-ref]: ../reference/peer-note.md");
  expect(movedAfter).toContain(
    '[multi-ref]:\r\n  ../reference/peer-note.md\r\n  "Multi title"',
  );
  expect(movedAfter.replaceAll("\r\n", "")).not.toContain("\n");

  const runbookAfter = readFileSync(
    join(fixture, "wiki/systems/runbook.md"),
    "utf8",
  );
  expect(runbookAfter).toContain("    [example](../reference/old.md)");
  expect(runbookAfter).toContain("> [old-bq]: ../research/moved-note.md");
  expect(runbookAfter).toContain("[old-multi]:\n  ../research/moved-note.md");

  expect(Bun.markdown.html(movedAfter)).toContain(
    '<a href="../reference/my%20image.png">Asset</a>',
  );
  const notesAfter = runNotesCheck(["--wiki", fixture]);
  expect(notesAfter.envelope.result.causeCode).not.toBe(
    "DOMAIN_NOTES_BROKEN_LINKS",
  );
});

test("P1: note-name plan and apply refuse an untouched raw HTML link even when another Markdown rewrite produces the same destination text", () => {
  const nested = wikiFixture({
    "wiki/asset.png": "root-asset",
    "wiki/reference/asset.png": "ref-asset",
    "wiki/reference/nested/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Nested note with Markdown rewrite matching untouched HTML destination."',
      "---",
      "",
      "# Moved note",
      "",
      'Markdown [root](../../asset.png) and HTML <a href="../asset.png">ref</a>.',
      "",
    ].join("\n"),
  });
  const nestedBefore = fingerprint(nested);
  for (const verb of ["plan", "apply"] as const) {
    const res = runNoteName("note-name", verb, "--wiki", nested);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
    expect(fingerprint(nested)).toBe(nestedBefore);
  }

  const chain = wikiFixture({
    "wiki/research/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Renames to new.md."',
      "---",
      "",
      "# New",
      "",
    ].join("\n"),
    "wiki/research/previous.md": [
      "---",
      "family: research",
      'created: "2026-09-08"',
      "tags: [vault-pilot]",
      'summary: "Renames to old.md."',
      "---",
      "",
      "# Old",
      "",
    ].join("\n"),
    "wiki/systems/chain.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "Rename chain with HTML link masked by Markdown rewrite."',
      "---",
      "",
      "# Chain",
      "",
      'Markdown [prev](../research/previous.md) and HTML <a href="../research/old.md">old</a>.',
      "",
    ].join("\n"),
  });
  const chainBefore = fingerprint(chain);
  for (const verb of ["plan", "apply"] as const) {
    const res = runNoteName("note-name", verb, "--wiki", chain);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
    expect(fingerprint(chain)).toBe(chainBefore);
  }
});

test("P1: note-name apply rewrites replaced_by with an inline YAML comment", () => {
  const fixture = wikiFixture({
    "wiki/reference/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Moved research note."',
      "---",
      "",
      "# Moved note",
      "",
    ].join("\n"),
    "wiki/research/earlier-note.md": [
      "---",
      "family: research",
      'created: "2026-09-01"',
      'replaced_by: "old.md" # successor',
      "tags: [vault-pilot]",
      'summary: "Earlier note with inline YAML comment on replaced_by."',
      "---",
      "",
      "# Earlier note",
      "",
      "Superseded.",
      "",
    ].join("\n"),
  });

  const applied = runNoteName("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(0);
  const earlierAfter = readFileSync(
    join(fixture, "wiki/research/earlier-note.md"),
    "utf8",
  );
  expect(earlierAfter).toContain('replaced_by: "moved-note.md" # successor');
  expect(
    envelopeData(wiki("families", "check", "--wiki", fixture).envelope)[
      "findings"
    ],
  ).toEqual([]);
});

test("P1: note-name apply rewrites links in wiki/meta and templates so notes check passes", () => {
  const fixture = wikiFixture({
    "wiki/reference/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Moved research note."',
      "---",
      "",
      "# Moved note",
      "",
      "Body.",
      "",
    ].join("\n"),
    "wiki/meta/routes.md": [
      "# Routes",
      "",
      "See [moved](../reference/old.md).",
      "",
    ].join("\n"),
  });

  const applied = runNoteName("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(0);
  const metaAfter = readFileSync(join(fixture, "wiki/meta/routes.md"), "utf8");
  expect(metaAfter).toContain("[moved](../research/moved-note.md)");
  const notesAfter = runNotesCheck(["--wiki", fixture]);
  expect(notesAfter.exitCode).toBe(0);
});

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
    const watcher = watch(join(fixture, "wiki"), { recursive: true }, () => {
      if (triggerMatched(trigger, fixture, notes)) done();
    });
    const done = () => {
      clearTimeout(limit);
      watcher.close();
      resolve();
    };
    const limit = setTimeout(done, 10_000);
    void child.exited.then(done);
    if (triggerMatched(trigger, fixture, notes)) done();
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
    try {
      await waitForTrigger(trigger, fixture, notes, child);
      stopProcess(child.pid, true, "SIGKILL");
      await child.exited;
    } finally {
      stopProcess(child.pid, true, "SIGKILL");
      await child.exited;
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
