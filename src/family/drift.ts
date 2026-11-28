import { resolve } from "node:path";
import { driftFindings } from "./drift-findings.ts";
import { readHeadingRules } from "./gate-policy.ts";
import { canonicalRoutes } from "../shared/routes.ts";
import { readFamilyTemplates } from "agent-wiki-core/notes";
import {
  noInput,
  stringOption,
  wikiOption,
  wikiReadCommand,
} from "agent-wiki-core/commands";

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

export const familyDrift = wikiReadCommand(
  {
    identity: "wiki-personal.family.drift",
    route: canonicalRoutes.familyDrift,
    summary:
      "Report where installed family templates and gate heading rules differ from the family table.",
  },
  familyDriftInput,
  (wikiRoot, input) => {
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
  },
);
