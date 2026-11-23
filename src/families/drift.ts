import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { driftFindings } from "./drift-findings.ts";
import { readHeadingRules } from "./gate-policy.ts";
import { isWikiRoot, readFamilyTemplates } from "../shared/markdown-files.ts";
import {
  noInput,
  noWikiRoot,
  preconditionUnmet,
  report,
  stringOption,
  succeeded,
  wikiOption,
  wikiStations,
} from "../shared/wiki-command.ts";

const driftIdentity = "wiki-personal.families.drift";

export const familiesDrift = command({
  identity: driftIdentity,
  route: ["families", "drift"],
  summary:
    "Report where installed family templates and gate heading rules differ from the family table.",
  input: {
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
      { kind: "requires", ifPresent: "--pilot", thenPresent: "--gate-policy" },
    ],
  },
  capabilities: {},
  stations: wikiStations(driftIdentity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(preconditionUnmet(driftIdentity), noWikiRoot);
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
    return context.result(
      succeeded(driftIdentity),
      report(
        `${found.findings.length} differences from the family table.${notCompared}`,
        found,
      ),
    );
  },
});
