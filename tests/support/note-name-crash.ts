import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fsStepPreload } from "./fs-step.ts";
import {
  parseJson,
  readList,
  readObjectArray,
  readRecord,
  readString,
} from "./json.ts";
import { testFolder } from "./test-folder.ts";
import { readResultFields, root } from "./wiki.ts";

export type CrashScenario = {
  readonly name: string;
  readonly files: Readonly<Record<string, string>>;
};

function research(title: string, body: string, extra = ""): string {
  return `---\nfamily: research\ncreated: "2026-09-09"\ntags: [vault-pilot]\nsummary: "About ${title}."\n${extra}---\n\n# ${title}\n\n${body}\n`;
}

function plain(family: string, title: string, body: string): string {
  return `---\nfamily: ${family}\ntags: [vault-pilot]\nsummary: "About ${title}."\n---\n\n# ${title}\n\n${body}\n`;
}

export const rewriteHeavyScenario: CrashScenario = {
  name: "rewrite-heavy",
  files: {
    "wiki/reference/old.md": research(
      "Moved note",
      '## Anchor here\n\nSee [stay](./stay.md), [second](./old-two.md "t"), <a-not-link> and [chain](../research/link-a.md#top).',
    ),
    "wiki/reference/old-two.md": research(
      "Second moved",
      "Back to [old](<./old.md>) and ![img](./stay.md).\n\n[ref]: ./old.md",
    ),
    "wiki/research/link-a.md": research(
      "Link B",
      "Mutual [b](./link-b.md) and [old](../reference/old.md#anchor-here).",
    ),
    "wiki/research/link-b.md": research(
      "Link C",
      "Mutual [a](./link-a.md) and [two](../reference/old-two.md).",
    ),
    "wiki/research/older.md": research(
      "Older",
      "Superseded.",
      'replaced_by: "old.md"\n',
    ).replace('created: "2026-09-09"', 'created: "2026-01-01"'),
    "wiki/reference/stay.md": plain(
      "reference",
      "Stay",
      "Links in: [old](./old.md), [two](./old-two.md), [a](../research/link-a.md), [b](../research/link-b.md).",
    ),
    "wiki/systems/hub.md": plain(
      "system",
      "Hub",
      'Hub links: [old](../reference/old.md), [a](../research/link-a.md "A"), [b](<../research/link-b.md>).\n\n[two]: ../reference/old-two.md',
    ),
    "startup.md":
      "# Startup\n\n- Read `$HOME/code/wiki-personal/wiki/reference/old.md#anchor-here` first.\n- Then `$HOME/code/wiki-personal/wiki/research/link-a.md`.\n",
  },
};

export const crashScenarios: readonly CrashScenario[] = [
  {
    name: "chain",
    files: {
      "wiki/research/note-a.md": research("Note B", "Unique body CHAIN-A."),
      "wiki/research/note-b.md": research("Note C", "Unique body CHAIN-B."),
      "wiki/research/note-c.md": research("Note D", "Unique body CHAIN-C."),
      "wiki/reference/stay.md": plain("reference", "Stay", "Unmoved."),
    },
  },
  {
    name: "swap",
    files: {
      "wiki/research/swap-a.md": research("Swap B", "Unique body SWAP-A."),
      "wiki/research/swap-b.md": research("Swap A", "Unique body SWAP-B."),
      "wiki/reference/stay.md": plain("reference", "Stay", "Unmoved."),
    },
  },
  rewriteHeavyScenario,
];

export type FsStep = {
  readonly log: string;
  readonly killAfter?: number;
  readonly killOnPath?: string;
};

export type CrashRun = {
  readonly exitCode: number | null;
  readonly killed: boolean;
  readonly causeCode: string;
  readonly message: string;
  readonly data: Record<string, unknown> | null;
};

export type CrashCase = {
  readonly folder: string;
  readonly fixture: string;
  readonly stateHome: string;
};

export function crashCase(scenario: CrashScenario): CrashCase {
  const folder = testFolder("note-name-crash-");
  const fixture = join(folder, "fx");
  for (const [path, text] of Object.entries(scenario.files)) {
    mkdirSync(dirname(join(fixture, path)), { recursive: true });
    writeFileSync(join(fixture, path), text);
  }
  return { folder, fixture, stateHome: join(folder, "state") };
}

function fsStepEnv(
  folder: string,
  step: FsStep | undefined,
): Record<string, string> {
  if (step === undefined) return {};
  return {
    FS_STEP_PREFIX: folder,
    FS_STEP_LOG: step.log,
    ...(step.killAfter === undefined
      ? {}
      : { FS_STEP_KILL_AFTER: String(step.killAfter) }),
    ...(step.killOnPath === undefined
      ? {}
      : { FS_STEP_KILL_ON_PATH: step.killOnPath }),
  };
}

export async function crashCli(
  run: CrashCase,
  args: readonly string[],
  step?: FsStep,
): Promise<CrashRun> {
  const preload = step === undefined ? [] : ["--preload", fsStepPreload];
  const child = Bun.spawn(
    ["bun", ...preload, "src/cli.ts", ...args, "--json"],
    {
      cwd: root,
      env: {
        ...process.env,
        XDG_STATE_HOME: run.stateHome,
        ...fsStepEnv(run.folder, step),
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const stdout = await new Response(child.stdout).text();
  await child.exited;
  if (child.signalCode !== null || stdout.trim() === "") {
    return {
      exitCode: child.exitCode,
      killed: child.signalCode === "SIGKILL",
      causeCode: "(no result)",
      message: "",
      data: null,
    };
  }
  const envelope = readRecord(parseJson(stdout, "envelope"), "envelope");
  const fields = readResultFields(
    readRecord(envelope["result"], "envelope.result"),
    "envelope.result",
  );
  return {
    exitCode: child.exitCode,
    killed: false,
    causeCode: fields.causeCode,
    message: readString(envelope["message"], "envelope.message"),
    data: fields.data,
  };
}

export function applyArgs(run: CrashCase): readonly string[] {
  return ["note-name", "apply", "--wiki", run.fixture];
}

export function planArgs(run: CrashCase): readonly string[] {
  return ["note-name", "plan", "--wiki", run.fixture];
}

export function sha256(bytes: Buffer | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function treeSnapshot(folder: string): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir).sort()) {
      const child = join(dir, name);
      if (statSync(child).isDirectory()) walk(child);
      else
        out.set(
          relative(folder, child).replaceAll("\\", "/"),
          sha256(readFileSync(child)),
        );
    }
  };
  walk(folder);
  return out;
}

export function sameTree(
  left: ReadonlyMap<string, string>,
  right: ReadonlyMap<string, string>,
): boolean {
  return (
    left.size === right.size &&
    [...left].every(([path, hash]) => right.get(path) === hash)
  );
}

export function treeDifference(
  left: ReadonlyMap<string, string>,
  right: ReadonlyMap<string, string>,
): readonly string[] {
  const paths = new Set([...left.keys(), ...right.keys()]);
  return [...paths].filter((path) => left.get(path) !== right.get(path)).sort();
}

export function originalHashes(
  scenario: CrashScenario,
): ReadonlyMap<string, string> {
  return new Map(
    Object.entries(scenario.files).map(([path, text]) => [path, sha256(text)]),
  );
}

export function touchedPaths(
  scenario: CrashScenario,
  final: ReadonlyMap<string, string>,
): readonly string[] {
  return [...originalHashes(scenario)]
    .filter(([path, hash]) => final.get(path) !== hash)
    .map(([path]) => path)
    .sort();
}

export function namedLocations(message: string): ReadonlyMap<string, string> {
  const locations = new Map<string, string>();
  const marker = "Original note bytes are at: ";
  const start = message.indexOf(marker);
  if (start === -1) return locations;
  for (const part of message
    .slice(start + marker.length)
    .replace(/\.$/, "")
    .split("; ")) {
    const arrow = part.indexOf(" -> ");
    if (arrow !== -1)
      locations.set(part.slice(0, arrow), part.slice(arrow + 4));
  }
  return locations;
}

export type UnfinishedReport = {
  readonly locations: readonly {
    readonly original: string;
    readonly location: string;
  }[];
  readonly differs: readonly {
    readonly path: string;
    readonly reason: string;
  }[];
};

export function unfinishedReports(
  status: CrashRun,
): readonly UnfinishedReport[] {
  return readObjectArray(
    status.data?.["unfinished"],
    "status.data.unfinished",
    (item, path) => ({
      locations: readObjectArray(
        item["locations"] ?? [],
        `${path}.locations`,
        (location, locationPath) => ({
          original: readString(
            location["original"],
            `${locationPath}.original`,
          ),
          location: readString(
            location["location"],
            `${locationPath}.location`,
          ),
        }),
      ),
      differs: readObjectArray(
        item["differs"] ?? [],
        `${path}.differs`,
        (differ, differPath) => ({
          path: readString(differ["path"], `${differPath}.path`),
          reason: readString(differ["reason"], `${differPath}.reason`),
        }),
      ),
    }),
  );
}

export function restoreFromReport(
  fixture: string,
  reports: readonly UnfinishedReport[],
  keepOut: ReadonlySet<string> = new Set(),
): void {
  for (const report of reports) {
    for (const item of report.locations) {
      if (keepOut.has(item.original)) continue;
      const target = join(fixture, item.original);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(fixture, item.location), target);
    }
    for (const item of report.differs) {
      if (item.reason !== "leftover" || keepOut.has(item.path)) continue;
      rmSync(join(fixture, item.path), { force: true });
    }
  }
}

export function stepCount(log: string): number {
  if (!existsSync(log)) return 0;
  return readFileSync(log, "utf8")
    .split("\n")
    .filter((line) => /^\d+\t/.test(line)).length;
}

export function lastStep(log: string): string {
  if (!existsSync(log)) return "(none)";
  const lines = readFileSync(log, "utf8")
    .split("\n")
    .filter((line) => /^\d+\t/.test(line));
  return lines.at(-1) ?? "(none)";
}

export type ScenarioControl = {
  readonly final: ReadonlyMap<string, string>;
  readonly steps: number;
  readonly touched: readonly string[];
  readonly applyCause: string;
  readonly secondApplyCause: string;
  readonly secondChangeCount: unknown;
};

export async function controlRun(
  scenario: CrashScenario,
): Promise<ScenarioControl> {
  const run = crashCase(scenario);
  const log = join(run.folder, "control.log");
  const applied = await crashCli(run, applyArgs(run), { log });
  const final = treeSnapshot(run.fixture);
  const second = await crashCli(run, applyArgs(run));
  return {
    final,
    steps: stepCount(log),
    touched: touchedPaths(scenario, final),
    applyCause: applied.causeCode,
    secondApplyCause: second.causeCode,
    secondChangeCount: second.data?.["changeCount"],
  };
}

export type HarnessRow = {
  readonly k: number;
  readonly step: string;
  readonly problems: readonly string[];
};

function tornFiles(
  after: ReadonlyMap<string, string>,
  known: ReadonlySet<string>,
): readonly string[] {
  return [...after]
    .filter(
      ([path, hash]) =>
        (path.endsWith(".md") || path.includes(".note-name-stage-")) &&
        !known.has(hash),
    )
    .map(([path]) => path);
}

async function checkRefusedRerun(
  scenario: CrashScenario,
  run: CrashCase,
  control: ScenarioControl,
  rerun: CrashRun,
  after: ReadonlyMap<string, string>,
): Promise<readonly string[]> {
  const problems: string[] = [];
  const original = originalHashes(scenario);
  const named = namedLocations(rerun.message);
  for (const path of control.touched) {
    const location = named.get(path);
    if (location === undefined) problems.push(`${path}: not named`);
    else if (after.get(location) !== original.get(path))
      problems.push(`${path}: named ${location}, which is not its original`);
  }
  if (!sameTree(treeSnapshot(run.fixture), after))
    problems.push("refused rerun changed files");
  const status = await crashCli(run, ["status"]);
  restoreFromReport(run.fixture, unfinishedReports(status));
  const restored = await crashCli(run, applyArgs(run));
  if (restored.causeCode !== "SUCCESS_COMPLETED")
    problems.push(`restore then rerun: ${restored.causeCode}`);
  return problems;
}

async function checkFinalState(
  run: CrashCase,
  control: ScenarioControl,
): Promise<readonly string[]> {
  const problems: string[] = [];
  const tree = treeSnapshot(run.fixture);
  if (!sameTree(tree, control.final))
    problems.push(
      `tree differs from control: ${treeDifference(tree, control.final).join(", ")}`,
    );
  const second = await crashCli(run, applyArgs(run));
  if (
    second.causeCode !== "SUCCESS_COMPLETED" ||
    second.data?.["changeCount"] !== 0
  )
    problems.push(`second apply: ${second.causeCode}`);
  const status = await crashCli(run, ["status"]);
  if (readList(status.data?.["unfinished"], "status.data.unfinished").length)
    problems.push("status still lists an unfinished operation");
  return problems;
}

export async function harnessRow(
  scenario: CrashScenario,
  control: ScenarioControl,
  k: number,
): Promise<HarnessRow> {
  const run = crashCase(scenario);
  const log = join(run.folder, `k${String(k)}.log`);
  const killed = await crashCli(run, applyArgs(run), { log, killAfter: k });
  const problems: string[] = [];
  if (!killed.killed) problems.push("apply was not stopped");
  const after = treeSnapshot(run.fixture);
  const original = originalHashes(scenario);
  const present = new Set(after.values());
  const lost = [...original].filter(([, hash]) => !present.has(hash));
  const finished = sameTree(
    new Map(
      [...after].filter(([path]) => !path.startsWith(".note-name-originals/")),
    ),
    control.final,
  );
  if (lost.length > 0 && !finished)
    problems.push(`lost originals: ${lost.map(([path]) => path).join(", ")}`);
  const torn = tornFiles(
    after,
    new Set([...original.values(), ...control.final.values()]),
  );
  if (torn.length > 0) problems.push(`torn: ${torn.join(", ")}`);
  const plan = await crashCli(run, planArgs(run));
  if (!sameTree(treeSnapshot(run.fixture), after))
    problems.push(`plan (${plan.causeCode}) changed files`);
  const rerun = await crashCli(run, applyArgs(run));
  if (rerun.causeCode === "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED")
    problems.push(
      ...(await checkRefusedRerun(scenario, run, control, rerun, after)),
    );
  else if (rerun.causeCode !== "SUCCESS_COMPLETED")
    problems.push(`rerun: ${rerun.causeCode}`);
  problems.push(...(await checkFinalState(run, control)));
  return { k, step: lastStep(log), problems };
}

export type ScenarioResult = {
  readonly name: string;
  readonly control: ScenarioControl;
  readonly rows: readonly HarnessRow[];
};

export async function runScenarioHarness(
  scenario: CrashScenario,
  parallel = 6,
): Promise<ScenarioResult> {
  const control = await controlRun(scenario);
  const ks = Array.from({ length: control.steps }, (_, index) => index + 1);
  const rows: HarnessRow[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let k = ks[next++]; k !== undefined; k = ks[next++])
        rows.push(await harnessRow(scenario, control, k));
    }),
  );
  rows.sort((left, right) => left.k - right.k);
  return { name: scenario.name, control, rows };
}
