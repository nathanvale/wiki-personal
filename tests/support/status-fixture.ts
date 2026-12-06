import { expect } from "bun:test";
import { join } from "node:path";
import {
  changing,
  command,
  commonCauses,
  contractFor,
  runInProcess,
  station,
} from "agent-cli-kernel";
import type { CauseTable } from "agent-cli-kernel";
import { stateAddon } from "agent-cli-kernel/addons/state";
import type { ScopeDeclaration } from "agent-cli-kernel/addons/state";
import { parseJson, readObjectArray, readRecord, readString } from "./json.ts";
import { readResultFields, root } from "./wiki.ts";

export const cli = join(root, "src/cli.ts");

const noInput = {
  arguments: [],
  options: [],
  constraints: [],
  deadlineSupported: false,
  additionalArguments: false,
  additionalOptions: false,
} as const;

const noEffects = {
  completed: [],
  remaining: [],
  uncertain: [],
  inventoryComplete: true,
} as const;

const fixtureStationWords = {
  retryDelayPolicy: { kind: "none" },
  reachability: "required",
  unreachableRationale: null,
} as const;

const handoffRow = {
  outcome: "refused",
  transactionState: "unchanged",
  failureClass: "domain",
  exitCode: 3,
  retryable: false,
  guidance: "handoff",
} as const;

const fixtureCauses = {
  ...commonCauses,
  DOMAIN_FIXTURE_HELD: handoffRow,
  DOMAIN_FIXTURE_UNRESOLVED: handoffRow,
  DOMAIN_FIXTURE_UNAVAILABLE: handoffRow,
  DOMAIN_FIXTURE_UNCONFIRMED: {
    ...handoffRow,
    outcome: "failed",
    transactionState: "unknown",
  },
} as const satisfies CauseTable;

export type StatusUnfinishedEntry = {
  readonly operationId: string;
  readonly commandIdentity: string;
  readonly wikiRoot: string | null;
  readonly wikiExists: boolean | null;
  readonly locationsCount: number;
};

export type StatusEnvelope = {
  readonly exitCode: number;
  readonly causeCode: string;
  readonly message: string;
  readonly nextText: string;
  readonly unfinished: readonly StatusUnfinishedEntry[];
};

function readNullableString(value: unknown, path: string): string | null {
  if (value === null) return null;
  return readString(value, path);
}

function readNullableBoolean(value: unknown, path: string): boolean | null {
  if (value === null) return null;
  if (typeof value === "boolean") return value;
  throw new Error(`${path} must be a boolean or null.`);
}

export function runStatus(
  stateHome: string,
  envOverrides: Readonly<Record<string, string | undefined>> = {},
): StatusEnvelope {
  const child = Bun.spawnSync(
    [process.execPath, "run", cli, "status", "--json"],
    {
      cwd: root,
      env: { ...process.env, XDG_STATE_HOME: stateHome, ...envOverrides },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const parsed = readRecord(
    parseJson(child.stdout.toString(), "status.envelope"),
    "status.envelope",
  );
  const result = readRecord(parsed["result"], "status.envelope.result");
  const fields = readResultFields(result, "status.envelope.result");
  const next = readRecord(result["next"], "status.result.next");
  const unfinished = readObjectArray(
    fields.data?.["unfinished"],
    "status.data.unfinished",
    (entry, path) => ({
      operationId: readString(entry["operationId"], `${path}.operationId`),
      commandIdentity: readString(
        entry["commandIdentity"],
        `${path}.commandIdentity`,
      ),
      wikiRoot: readNullableString(entry["wikiRoot"], `${path}.wikiRoot`),
      wikiExists: readNullableBoolean(
        entry["wikiExists"],
        `${path}.wikiExists`,
      ),
      locationsCount: Array.isArray(entry["locations"])
        ? entry["locations"].length
        : 0,
    }),
  );
  return {
    exitCode: child.exitCode,
    causeCode: fields.causeCode,
    message: readString(parsed["message"], "status.envelope.message"),
    nextText: readString(next["text"], "status.result.next.text"),
    unfinished,
  };
}

export async function seedUnresolvedOperation(
  stateHome: string,
  scope: ScopeDeclaration,
  commandIdentity = "wiki-personal.note-name.apply",
): Promise<void> {
  const state = stateAddon({
    root: join(stateHome, "wiki-personal", "state"),
    report: "wiki-personal.status",
  });
  const inspectStep = {
    kind: "command",
    command: "wiki-personal.status",
    args: [],
  } as const;
  const statusStub = command({
    identity: "wiki-personal.status",
    route: ["status"],
    summary: "Report unfinished operations.",
    input: noInput,
    capabilities: {},
    stations: [
      station(fixtureCauses, {
        ...fixtureStationWords,
        commandIdentity: "wiki-personal.status",
        causeCode: "SUCCESS_UNCHANGED",
        trigger: "Inspected state.",
        repairAction: null,
        guidance: {
          next: {
            kind: "instruction",
            text: "Inspect unfinished operations.",
          },
        },
        independentObservable: "fixture:status",
      }),
    ],
    run: (_input, context) =>
      context.result(
        {
          commandIdentity: "wiki-personal.status",
          causeCode: "SUCCESS_UNCHANGED",
        },
        { message: "ok", data: null, effects: noEffects },
      ),
  });
  let seeded = false;
  const seedCommand = changing({
    identity: commandIdentity,
    route: ["seed"],
    summary: "Seed one unresolved operation.",
    input: noInput,
    capabilities: {},
    effectClass: "repository-local",
    effects: ["note.move", "note.rewrite"],
    ifNoResult: state.descriptor.ifNoResult,
    heldLockCause: "DOMAIN_FIXTURE_HELD",
    unresolvedCaseCause: "DOMAIN_FIXTURE_UNRESOLVED",
    stations: [
      station(fixtureCauses, {
        ...fixtureStationWords,
        commandIdentity,
        causeCode: "SUCCESS_COMPLETED",
        trigger: "Completed.",
        repairAction: null,
        guidance: { next: { kind: "done" } },
        independentObservable: "fixture:done",
      }),
      station(fixtureCauses, {
        ...fixtureStationWords,
        commandIdentity,
        causeCode: "DOMAIN_FIXTURE_HELD",
        trigger: "Held.",
        repairAction: "Wait.",
        guidance: {
          handoff: {
            owner: "operator",
            reason: "Held.",
            inspect: [inspectStep],
          },
        },
        independentObservable: "fixture:held",
      }),
      station(fixtureCauses, {
        ...fixtureStationWords,
        commandIdentity,
        causeCode: "DOMAIN_FIXTURE_UNRESOLVED",
        trigger: "Unresolved.",
        repairAction: "Inspect.",
        guidance: {
          handoff: {
            owner: "operator",
            reason: "Unresolved.",
            inspect: [inspectStep],
          },
        },
        independentObservable: "fixture:unresolved",
      }),
      station(fixtureCauses, {
        ...fixtureStationWords,
        commandIdentity,
        causeCode: "DOMAIN_FIXTURE_UNAVAILABLE",
        trigger: "Unavailable.",
        repairAction: "Inspect.",
        guidance: {
          handoff: {
            owner: "operator",
            reason: "Unavailable.",
            inspect: [inspectStep],
          },
        },
        independentObservable: "fixture:unavailable",
      }),
      station(fixtureCauses, {
        ...fixtureStationWords,
        commandIdentity,
        causeCode: "DOMAIN_FIXTURE_UNCONFIRMED",
        trigger: "Unconfirmed.",
        repairAction: "Inspect.",
        guidance: {
          handoff: {
            owner: "operator",
            reason: "Unconfirmed.",
            inspect: [inspectStep],
          },
        },
        independentObservable: "fixture:unconfirmed",
      }),
    ],
    run: async (_input, context) => {
      const outcome = await state.transaction(
        context.state,
        {
          command: commandIdentity,
          scope,
          revisions: {},
          facts: {},
        },
        async (transaction) => {
          await transaction.record(
            "note.move",
            () => Promise.resolve(),
            () => Promise.resolve(false),
          );
        },
      );
      if (outcome.kind !== "ran") {
        return context.result(
          { commandIdentity, causeCode: "DOMAIN_FIXTURE_UNAVAILABLE" },
          { message: "unavailable", data: null, effects: noEffects },
        );
      }
      seeded = true;
      return context.result(
        { commandIdentity, causeCode: "DOMAIN_FIXTURE_UNCONFIRMED" },
        {
          message: "unconfirmed",
          data: null,
          transaction: outcome.proof,
        },
      );
    },
  });
  const contract = contractFor({
    cli: "wiki-personal",
    commands: [statusStub, seedCommand],
    causes: fixtureCauses,
    state: state.descriptor,
    installedAddons: ["state"],
  });
  const ran = await runInProcess(contract, {
    emergencyRecord: state.emergencyRecord,
  })(["seed"]);
  expect(ran.kind).toBe("envelope");
  if (ran.kind === "envelope") expect(ran.exitCode).toBe(3);
  expect(seeded).toBe(true);
}
