export type RecordVersion = {
  readonly date: string;
  readonly sections: ReadonlyMap<string, string>;
};

export type SectionHistory = {
  readonly name: string;
  readonly added: string;
  readonly lastChanged: string;
  readonly edits: number;
  readonly renamedFrom: readonly string[];
};

export type RemovedSection = {
  readonly name: string;
  readonly lastChanged: string;
  readonly removedOn: string;
};

export type RecordHistory = {
  readonly commits: number;
  readonly firstCommit: string | null;
  readonly lastCommit: string | null;
  readonly enoughHistory: boolean;
  readonly sections: readonly SectionHistory[];
  readonly untouched: readonly string[];
  readonly removed: readonly RemovedSection[];
};

const fewestCommits = 3;
const fewestDays = 30;

const same = (left: string | undefined, right: string | undefined) =>
  (left ?? "").trim() === (right ?? "").trim();

function daysBetween(first: string, last: string): number {
  return Math.round(
    (Date.parse(last.slice(0, 10)) - Date.parse(first.slice(0, 10))) /
      86_400_000,
  );
}

function step(
  state: Map<string, SectionHistory>,
  removed: RemovedSection[],
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
  date: string,
): void {
  const gone = [...before.keys()].filter((name) => !after.has(name));
  for (const [name, body] of after) {
    const previous = state.get(name);
    if (previous !== undefined) {
      if (!same(before.get(name), body))
        state.set(name, {
          ...previous,
          lastChanged: date,
          edits: previous.edits + 1,
        });
      continue;
    }
    const oldName = gone.find((candidate) => same(before.get(candidate), body));
    const renamed = oldName === undefined ? undefined : state.get(oldName);
    if (oldName !== undefined && renamed !== undefined) {
      gone.splice(gone.indexOf(oldName), 1);
      state.delete(oldName);
      state.set(name, {
        ...renamed,
        name,
        lastChanged: date,
        edits: renamed.edits + 1,
        renamedFrom: [...renamed.renamedFrom, oldName],
      });
      continue;
    }
    state.set(name, {
      name,
      added: date,
      lastChanged: date,
      edits: 0,
      renamedFrom: [],
    });
  }
  for (const name of gone) {
    const last = state.get(name);
    if (last !== undefined)
      removed.push({ name, lastChanged: last.lastChanged, removedOn: date });
    state.delete(name);
  }
}

export function sectionHistory(
  oldestFirst: readonly RecordVersion[],
): RecordHistory {
  const state = new Map<string, SectionHistory>();
  const removed: RemovedSection[] = [];
  let before: ReadonlyMap<string, string> = new Map();
  for (const version of oldestFirst) {
    step(state, removed, before, version.sections, version.date);
    before = version.sections;
  }
  const first = oldestFirst.at(0)?.date ?? null;
  const last = oldestFirst.at(-1)?.date ?? null;
  const enoughHistory =
    first !== null &&
    last !== null &&
    oldestFirst.length >= fewestCommits &&
    daysBetween(first, last) >= fewestDays;
  const sections = [...before.keys()].flatMap((name) => {
    const history = state.get(name);
    return history === undefined ? [] : [history];
  });
  return {
    commits: oldestFirst.length,
    firstCommit: first,
    lastCommit: last,
    enoughHistory,
    sections,
    untouched: enoughHistory
      ? sections
          .filter((section) => section.edits === 0)
          .map((section) => section.name)
      : [],
    removed,
  };
}
