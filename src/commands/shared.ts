import { commonCauses, station } from "agent-cli-kernel";
import type { JsonValue } from "agent-cli-kernel";

const unchanged = { completed: [], remaining: [], uncertain: [], inventoryComplete: true } as const;

export const noInput = {
  arguments: [],
  options: [],
  constraints: [],
  deadlineSupported: false,
  additionalArguments: false,
  additionalOptions: false,
} as const;

export function stringOption<const Name extends string, const Required extends boolean>(
  name: Name,
  summary: string,
  required: Required,
  maxLength = 4096,
) {
  return {
    name,
    aliases: [],
    summary,
    required,
    repeatable: false,
    value: { kind: "string", minLength: 1, maxLength, choices: null, pattern: null },
  } as const;
}

export const wikiOption = stringOption("--wiki", "Path to the wiki root: the folder that has the wiki/ folder inside it.", true);

export const wikiInput = { ...noInput, options: [wikiOption] } as const;

export function refused(message: string) {
  return { message, data: null, effects: unchanged } as const;
}

export const noWikiRoot = refused("That path is not a wiki root: it has no wiki/ folder inside it.");

const stationWords = {
  retryDelayPolicy: { kind: "none" },
  reachability: "required",
  unreachableRationale: null,
} as const;

export function wikiStations<const Identity extends string>(commandIdentity: Identity) {
  return [
    station(commonCauses, {
      ...stationWords,
      commandIdentity,
      causeCode: "SUCCESS_UNCHANGED",
      trigger: "The wiki was read.",
      repairAction: null,
      guidance: { next: { kind: "done" } },
      independentObservable: `${commandIdentity}:read`,
    }),
    station(commonCauses, {
      ...stationWords,
      commandIdentity,
      causeCode: "DOMAIN_PRECONDITION_UNMET",
      trigger: "The wiki, or a file the command needs, cannot be used as given.",
      repairAction: "Read the message, correct the path or file it names, and run the command again.",
      guidance: { next: { kind: "instruction", text: "Correct what the message names, then run the command again." } },
      independentObservable: `${commandIdentity}:precondition`,
    }),
  ] as const;
}

// A report holds readonly domain objects. One trip through JSON turns it into the
// plain JsonValue the kernel accepts and drops any undefined field.
function json(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

export function succeeded<const Identity extends string>(commandIdentity: Identity) {
  return { commandIdentity, causeCode: "SUCCESS_UNCHANGED" } as const;
}

export function preconditionUnmet<const Identity extends string>(commandIdentity: Identity) {
  return { commandIdentity, causeCode: "DOMAIN_PRECONDITION_UNMET" } as const;
}

export function report(message: string, data: unknown) {
  return { message, data: json(data), effects: unchanged } as const;
}
