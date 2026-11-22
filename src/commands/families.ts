import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { checkFamilies } from "../families/check.ts";
import { familiesDrift } from "../families/drift.ts";
import { planRenames } from "../families/accepted-renames.ts";
import {
  renderHeadingRules,
  renderFamilyTemplate,
  familyTemplatePath,
} from "../families/family-templates.ts";
import {
  baseTag,
  discoveryTagLimit,
  discoveryTags,
  families,
  renames,
  reservedFamilies,
} from "../families/family-table.ts";
import {
  readRecords,
  readRenameInputs,
  readFamilyTemplates,
  isWikiRoot,
} from "../wiki/markdown-files.ts";
import { readHeadingRules } from "../wiki/gate-policy.ts";
import {
  noInput,
  noWikiRoot,
  preconditionUnmet,
  report,
  stringOption,
  succeeded,
  wikiInput,
  wikiOption,
  wikiStations,
} from "./shared.ts";

const listIdentity = "wiki-personal.families.list";
const renderIdentity = "wiki-personal.families.render";
const checkIdentity = "wiki-personal.families.check";
const driftIdentity = "wiki-personal.families.drift";
const planIdentity = "wiki-personal.renames.plan";

const list = command({
  identity: listIdentity,
  route: ["families", "list"],
  summary: "List the record families, their folders, headings and tags.",
  input: noInput,
  capabilities: {},
  run: (_input, context) =>
    context.result(
      succeeded(listIdentity),
      report(`${families.length} defined families.`, {
        families,
        reservedFamilies,
        baseTag,
        discoveryTags,
        discoveryTagLimit,
        renames,
      }),
    ),
});

const render = command({
  identity: renderIdentity,
  route: ["families", "render"],
  summary:
    "Render every family template and the gate heading rules from the family table.",
  input: noInput,
  capabilities: {},
  run: (_input, context) =>
    context.result(
      succeeded(renderIdentity),
      report(
        `Rendered ${families.length} family templates and their heading rules.`,
        {
          familyTemplates: Object.fromEntries(
            families.map((family) => [
              familyTemplatePath(family),
              renderFamilyTemplate(family),
            ]),
          ),
          heading_templates: renderHeadingRules(),
        },
      ),
    ),
});

const check = command({
  identity: checkIdentity,
  route: ["families", "check"],
  summary:
    "Report notes whose folder, family or tags disagree with the family table.",
  input: wikiInput,
  capabilities: {},
  stations: wikiStations(checkIdentity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(preconditionUnmet(checkIdentity), noWikiRoot);
    const found = checkFamilies(readRecords(wikiRoot));
    return context.result(
      succeeded(checkIdentity),
      report(
        `${found.findings.length} findings in ${found.notes} notes.`,
        found,
      ),
    );
  },
});

const drift = command({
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
    const found = familiesDrift(readFamilyTemplates(wikiRoot), gatePolicy);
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

const plan = command({
  identity: planIdentity,
  route: ["renames", "plan"],
  summary:
    "Report every change the accepted renames would make. It changes nothing.",
  input: wikiInput,
  capabilities: {},
  stations: wikiStations(planIdentity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(preconditionUnmet(planIdentity), noWikiRoot);
    const changes = planRenames(readRenameInputs(wikiRoot));
    return context.result(
      succeeded(planIdentity),
      report(`${changes.length} planned changes.`, { renames, changes }),
    );
  },
});

export const familyCommands = [list, render, check, drift, plan] as const;
