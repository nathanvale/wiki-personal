import { expect, test } from "bun:test";
import { readFileSync, watch } from "node:fs";
import { join } from "node:path";
import { stopProcess } from "../scripts/test-run.ts";
import { readObjectArray, readString } from "./support/json.ts";
import {
  buildInterruptNotes,
  hasStageFile,
  parseLocationsFromMessage,
  runNoteNameWithState,
  wikiSnapshot,
} from "./support/note-name-interrupt.ts";
import { root, wikiFixture } from "./support/wiki.ts";

type OverlapScenario = {
  readonly name: string;
  readonly files: Readonly<Record<string, string>>;
  readonly originals: readonly {
    readonly from: string;
    readonly bytes: Buffer;
  }[];
};

function buildOverlapNote(title: string, marker: string): string {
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
    `Unique marker ${marker}.`,
    "",
    padding,
  ].join("\n");
}

function buildOverlapScenarios(): readonly OverlapScenario[] {
  const extraNotes = buildInterruptNotes(20);
  const extraFiles: Record<string, string> = Object.fromEntries(
    extraNotes.map((note) => [note.from, note.content]),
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

  const chainA = buildOverlapNote("Note B", "CHAIN-A");
  const chainB = buildOverlapNote("Note C", "CHAIN-B");
  const chainC = buildOverlapNote("Note D", "CHAIN-C");
  const swapA = buildOverlapNote("Swap B", "SWAP-A");
  const swapB = buildOverlapNote("Swap A", "SWAP-B");
  const cycleA = buildOverlapNote("Cycle B", "CYCLE-A");
  const cycleB = buildOverlapNote("Cycle C", "CYCLE-B");
  const cycleC = buildOverlapNote("Cycle A", "CYCLE-C");

  return [
    {
      name: "chain",
      files: {
        ...extraFiles,
        "wiki/reference/peer-note.md": peerFile,
        "wiki/research/note-a.md": chainA,
        "wiki/research/note-b.md": chainB,
        "wiki/research/note-c.md": chainC,
      },
      originals: [
        { from: "wiki/research/note-a.md", bytes: Buffer.from(chainA, "utf8") },
        { from: "wiki/research/note-b.md", bytes: Buffer.from(chainB, "utf8") },
        { from: "wiki/research/note-c.md", bytes: Buffer.from(chainC, "utf8") },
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
      originals: [
        { from: "wiki/research/swap-a.md", bytes: Buffer.from(swapA, "utf8") },
        { from: "wiki/research/swap-b.md", bytes: Buffer.from(swapB, "utf8") },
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
      originals: [
        {
          from: "wiki/research/cycle-a.md",
          bytes: Buffer.from(cycleA, "utf8"),
        },
        {
          from: "wiki/research/cycle-b.md",
          bytes: Buffer.from(cycleB, "utf8"),
        },
        {
          from: "wiki/research/cycle-c.md",
          bytes: Buffer.from(cycleC, "utf8"),
        },
      ],
    },
  ];
}

async function waitForStageKillPoint(
  fixture: string,
  child: ReturnType<typeof Bun.spawn>,
): Promise<boolean> {
  if (hasStageFile(fixture)) return true;
  let reached = false;
  await new Promise<void>((resolve) => {
    const check = () => {
      if (hasStageFile(fixture)) {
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

function assertNamedOriginals(
  fixture: string,
  scenario: OverlapScenario,
  locations: ReadonlyMap<string, string>,
  label: string,
): void {
  for (const orig of scenario.originals) {
    const namedLocation = locations.get(orig.from);
    expect({
      scenario: scenario.name,
      label,
      from: orig.from,
      hasLocation: namedLocation !== undefined,
    }).toEqual({
      scenario: scenario.name,
      label,
      from: orig.from,
      hasLocation: true,
    });
    if (namedLocation !== undefined) {
      expect(
        readFileSync(join(fixture, namedLocation)).equals(orig.bytes),
      ).toBe(true);
    }
  }
}

async function runOverlapScenario(scenario: OverlapScenario): Promise<void> {
  const fixture = wikiFixture(scenario.files);
  const stateHome = wikiFixture({});
  const child = Bun.spawn(
    ["bun", "run", "start", "note-name", "apply", "--wiki", fixture, "--json"],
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
    reached = await waitForStageKillPoint(fixture, child);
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

  const snapshotAfterKill = wikiSnapshot(fixture);

  for (const verb of ["plan", "apply"] as const) {
    const rerun = runNoteNameWithState(
      stateHome,
      "note-name",
      verb,
      "--wiki",
      fixture,
    );
    expect({
      scenario: scenario.name,
      verb,
      exitCode: rerun.exitCode,
      causeCode: rerun.causeCode,
    }).toEqual({
      scenario: scenario.name,
      verb,
      exitCode: 3,
      causeCode: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
    });
    expect(wikiSnapshot(fixture)).toEqual(snapshotAfterKill);
    assertNamedOriginals(
      fixture,
      scenario,
      parseLocationsFromMessage(rerun.message),
      verb,
    );
  }

  const status = runNoteNameWithState(stateHome, "status");
  expect(status.exitCode).toBe(0);
  const unfinished = readObjectArray(
    status.data?.["unfinished"],
    "status.data.unfinished",
    (item, path) => ({
      commandIdentity: readString(
        item["commandIdentity"],
        `${path}.commandIdentity`,
      ),
      locations: readObjectArray(
        item["locations"],
        `${path}.locations`,
        (loc, locPath) => ({
          original: readString(loc["original"], `${locPath}.original`),
          location: readString(loc["location"], `${locPath}.location`),
        }),
      ),
    }),
  );
  expect(unfinished).toHaveLength(1);
  const statusMap = new Map(
    (unfinished[0]?.locations ?? []).map((loc) => [loc.original, loc.location]),
  );
  assertNamedOriginals(fixture, scenario, statusMap, "status");
}

test("overlapping moves (chain a->b->c->d, swap, and 3-cycle) killed mid-run refuse rerun with DOMAIN_NOTE_NAME_APPLY_UNRESOLVED, change nothing, and name each original's location with original bytes", async () => {
  for (const scenario of buildOverlapScenarios()) {
    await runOverlapScenario(scenario);
  }
}, 30_000);
