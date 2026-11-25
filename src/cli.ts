import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { contractFor, runProcess } from "agent-cli-kernel";
import { diagnosticsAddon } from "agent-cli-kernel/addons/diagnostics";
import { programsAddon } from "agent-cli-kernel/addons/programs";
import { stateAddon } from "agent-cli-kernel/addons/state";
import { commandsFor } from "./commands.ts";
import { useContactsEnvironment } from "./contacts/gog.ts";
import { useNotesCheckEnvironment } from "./notes/check-environment.ts";
import { wikiCauses } from "./shared/causes.ts";
import { usePathParser } from "./shared/program-path.ts";
import { useAliasNoticeForArgv } from "./shared/route-alias.ts";

function resolveStateRoot(): string {
  const xdg = process.env.XDG_STATE_HOME;
  if (xdg && isAbsolute(xdg)) return join(xdg, "wiki-personal", "state");
  const testDir = process.env.STATE_TEST_DIR;
  if (testDir && isAbsolute(testDir))
    return join(testDir, "wiki-personal-state");
  return join(homedir(), ".local", "state", "my-agent-dojo", "wiki-personal");
}

const argv = process.argv.slice(2);
const state = stateAddon({
  root: resolveStateRoot(),
  report: "wiki-personal.status",
});
const contract = contractFor({
  cli: "wiki-personal",
  commands: commandsFor(state),
  causes: wikiCauses,
  state: state.descriptor,
  installedAddons: ["state", "programs", "diagnostics"],
});
usePathParser(contract.boundary.path);
useAliasNoticeForArgv(argv);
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
  emergencyRecord: state.emergencyRecord,
})(argv);
