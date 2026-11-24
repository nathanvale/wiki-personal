import { contractFor, runProcess } from "agent-cli-kernel";
import { diagnosticsAddon } from "agent-cli-kernel/addons/diagnostics";
import { programsAddon } from "agent-cli-kernel/addons/programs";
import { commands } from "./commands.ts";
import { useContactsEnvironment } from "./contacts/gog.ts";
import { useNotesCheckEnvironment } from "./notes/check-environment.ts";
import { usePathParser } from "./shared/program-path.ts";
import { wikiCauses } from "./shared/causes.ts";

const argv = process.argv.slice(2);
const contract = contractFor({
  cli: "wiki-personal",
  commands,
  causes: wikiCauses,
  installedAddons: ["programs", "diagnostics"],
});
usePathParser(contract.boundary.path);
useNotesCheckEnvironment(process.env);
useContactsEnvironment(process.env);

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
