import { contractFor, runProcess } from "agent-cli-kernel";
import { diagnosticsAddon } from "agent-cli-kernel/addons/diagnostics";
import { programsAddon } from "agent-cli-kernel/addons/programs";
import { commands } from "./commands.ts";
import { useNotesBudgetOverride, useRumdlOverride } from "./commands/notes.ts";
import { usePathParser } from "./commands/program-path.ts";
import { wikiCauses } from "./notes/causes.ts";

const argv = process.argv.slice(2);
const contract = contractFor({
  cli: "wiki-personal",
  commands,
  causes: wikiCauses,
  installedAddons: ["programs", "diagnostics"],
});
usePathParser(contract.boundary.path);
useRumdlOverride(process.env["WIKI_RUMDL_PATH"]);
useNotesBudgetOverride(process.env["WIKI_NOTES_CHECK_BUDGET_MS"]);

await runProcess(contract, {
  addons: {
    programs: programsAddon(),
    diagnostics: diagnosticsAddon({
      cli: "wiki-personal",
      environment: process.env,
      argv,
    }),
  },
})(argv);
