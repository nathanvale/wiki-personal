import { expect, test } from "bun:test";
import { watch } from "node:fs";
import { join } from "node:path";
import { stopProcess } from "../scripts/test-run.ts";
import {
  buildInterruptNotes,
  hasAnyBytesOnDisk,
  hasExactBytes,
  hasStageFile,
  runNoteNameWithState,
  snapshotFromFiles,
  wikiSnapshot,
} from "./support/note-name-interrupt.ts";
import { root, wikiFixture } from "./support/wiki.ts";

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
  watchPaths: readonly {
    readonly path: string;
    readonly beforeBytes: Buffer;
  }[],
  child: ReturnType<typeof Bun.spawn>,
): Promise<boolean> {
  const matched = () =>
    hasStageFile(fixture) ||
    watchPaths.some(
      (entry) => !hasExactBytes(join(fixture, entry.path), entry.beforeBytes),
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
  const extraNotes = buildInterruptNotes(20);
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

  const scenarios: readonly {
    readonly name: string;
    readonly files: Readonly<Record<string, string>>;
    readonly expected: Readonly<Record<string, string>>;
    readonly originals: readonly {
      readonly to: string;
      readonly bytes: Buffer;
    }[];
    readonly watchPoints: readonly {
      readonly path: string;
      readonly beforeBytes: Buffer;
    }[];
  }[] = [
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
          beforeBytes: Buffer.from(chainB, "utf8"),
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
          beforeBytes: Buffer.from(swapB, "utf8"),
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
          beforeBytes: Buffer.from(cycleB, "utf8"),
        },
      ],
    },
  ];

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
    let reached: boolean;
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
