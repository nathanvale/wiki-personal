import { resolve } from "node:path";
import { driftFindings } from "./drift-findings.ts";
import { readHeadingRules } from "./gate-policy.ts";
import { readFamilyTemplates } from "../shared/markdown-files.ts";
import {
  aliasRoute,
  canonicalRoute,
  wikiReadCommand,
} from "../shared/route-alias.ts";
import { noInput, stringOption, wikiOption } from "../shared/wiki-command.ts";

const familyDriftSummary =
  "Report where installed family templates and gate heading rules differ from the family table.";

const familyDriftInput = {
  ...noInput,
  options: [
    wikiOption,
    stringOption(
      "--gate-policy",
      "Path to the gate policy file. Without it, only the installed family templates are compared.",
      false,
    ),
    stringOption(
      "--pilot",
      "The name to read in the gate policy file, which calls a registered wiki a pilot. Defaults to personal.",
      false,
      64,
    ),
  ],
  constraints: [
    {
      kind: "requires",
      ifPresent: "--pilot",
      thenPresent: "--gate-policy",
    },
  ],
} as const;

const familyDriftAnswer = (
  wikiRoot: string,
  input: {
    readonly "--gate-policy"?: string;
    readonly "--pilot"?: string;
  },
) => {
  const gatePolicyPath =
    input["--gate-policy"] === undefined
      ? null
      : resolve(input["--gate-policy"]);
  const gatePolicy =
    gatePolicyPath === null
      ? null
      : {
          path: gatePolicyPath,
          headingRules: readHeadingRules(
            gatePolicyPath,
            input["--pilot"] ?? "personal",
          ),
        };
  const found = driftFindings(readFamilyTemplates(wikiRoot), gatePolicy);
  const notCompared =
    gatePolicy === null
      ? " The gate policy was not compared: pass --gate-policy to compare its heading rules."
      : "";
  return {
    message: `${found.findings.length} differences from the family table.${notCompared}`,
    data: found,
  };
};

export const familyDrift = wikiReadCommand(
  canonicalRoute(
    "wiki-personal.family.drift",
    ["family", "drift"],
    familyDriftSummary,
  ),
  familyDriftInput,
  familyDriftAnswer,
);

export const familiesDriftAlias = wikiReadCommand(
  aliasRoute(
    "wiki-personal.families.drift",
    ["families", "drift"],
    ["family", "drift"],
    familyDriftSummary,
  ),
  familyDriftInput,
  familyDriftAnswer,
);
