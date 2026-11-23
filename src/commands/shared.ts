import { resolve } from "node:path";
import { command, commonCauses, station } from "agent-cli-kernel";
import type { JsonValue } from "agent-cli-kernel";
import { familyTable } from "../families/family-table.ts";
import { checkRecord } from "../records/check-record.ts";
import type { FindingKind } from "../records/check-record.ts";
import { isWikiRoot, readRecords } from "../wiki/markdown-files.ts";

const unchanged = {
  completed: [],
  remaining: [],
  uncertain: [],
  inventoryComplete: true,
} as const;

export const noInput = {
  arguments: [],
  options: [],
  constraints: [],
  deadlineSupported: false,
  additionalArguments: false,
  additionalOptions: false,
} as const;

export function stringOption<
  const Name extends string,
  const Required extends boolean,
>(name: Name, summary: string, required: Required, maxLength = 4096) {
  return {
    name,
    aliases: [],
    summary,
    required,
    repeatable: false,
    value: {
      kind: "string",
      minLength: 1,
      maxLength,
      choices: null,
      pattern: null,
    },
  } as const;
}

export const wikiOption = stringOption(
  "--wiki",
  "Path to the wiki root: the folder that has the wiki/ folder inside it.",
  true,
);

export const wikiInput = { ...noInput, options: [wikiOption] } as const;

export function refused(message: string) {
  return { message, data: null, effects: unchanged } as const;
}

export const noWikiRoot = refused(
  "That path is not a wiki root: it has no wiki/ folder inside it.",
);

const stationWords = {
  retryDelayPolicy: { kind: "none" },
  reachability: "required",
  unreachableRationale: null,
} as const;

export function wikiStations<const Identity extends string>(
  commandIdentity: Identity,
) {
  return [
    station(commonCauses, {
      ...stationWords,
      commandIdentity,
      causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
      trigger: "The wiki was read.",
      repairAction: null,
      guidance: { next: { kind: "done" } },
      independentObservable: `${commandIdentity}:read`,
    }),
    station(commonCauses, {
      ...stationWords,
      commandIdentity,
      causeCode:
        "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
      trigger:
        "The wiki, or a file the command needs, cannot be used as given.",
      repairAction:
        "Read the message, correct the path or file it names, and run the command again.",
      guidance: {
        next: {
          kind: "instruction",
          text: "Correct what the message names, then run the command again.",
        },
      },
      independentObservable: `${commandIdentity}:precondition`,
    }),
  ] as const;
}

function json(value: unknown): JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (Array.isArray(value))
    return value.map((item: unknown) => json(item ?? null));
  if (typeof value !== "object") return null;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, field]) => field !== undefined && typeof field !== "function")
      .map(([key, field]) => [key, json(field)]),
  );
}

export function succeeded<const Identity extends string>(
  commandIdentity: Identity,
) {
  return {
    commandIdentity,
    causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
  } as const;
}

export function preconditionUnmet<const Identity extends string>(
  commandIdentity: Identity,
) {
  return {
    commandIdentity,
    causeCode: "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
  } as const;
}

export function report(message: string, data: unknown) {
  return { message, data: json(data), effects: unchanged } as const;
}

export function recordCheckCommand<const Identity extends string>(
  identity: Identity,
  route: readonly [string, ...string[]],
  summary: string,
  include: (kind: FindingKind) => boolean,
) {
  return command({
    identity,
    route,
    summary,
    input: wikiInput,
    capabilities: {},
    stations: wikiStations(identity),
    run: (input, context) => {
      const wikiRoot = resolve(input["--wiki"]);
      if (!isWikiRoot(wikiRoot))
        return context.result(preconditionUnmet(identity), noWikiRoot);
      const notes = readRecords(wikiRoot);
      const findings = notes.flatMap((note) =>
        checkRecord(note, familyTable).filter((finding) =>
          include(finding.kind),
        ),
      );
      return context.result(
        succeeded(identity),
        report(`${findings.length} findings in ${notes.length} notes.`, {
          notes: notes.length,
          findings,
        }),
      );
    },
  });
}
